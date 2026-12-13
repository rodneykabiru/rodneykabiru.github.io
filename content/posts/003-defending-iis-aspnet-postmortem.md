---
title: "Incident Review: Defending IIS & ASP.NET Clusters Against Unauthenticated Worker-Process Abuse"
description: "A defensive breakdown of a remediated IIS/ASP.NET incident: what telemetry caught it, why in-process key exposure evades process monitoring, and why patching must be paired with machine-key rotation."
date: 2026-12-13T15:00:00Z
draft: false
case_id: "CASE-2026-022"
clearance: "TLP:CLEAR"
redaction_level: "HIGH"
scope: "Incident Response / IIS & ASP.NET Defense"
tags: ["incident-response", "iis", "aspnet", "detection-engineering", "redacted-logs"]
categories: ["Field Reports"]
---

{{< redacted-note title="DEFENSIVE DISCLOSURE & SANITIZATION NOTICE" >}}
This writeup is an anonymized, defensive case review based on a remediated incident (`CVE-2026-142748` / `[REDACTED: CASE_NAME]`). All IP addresses, hostnames, timestamps, and actionable request payloads have been permanently redacted. No exploit strings or offensive scripts are included.
{{< /redacted-note >}}

When an internet-facing web server is compromised through a single unauthenticated HTTP request, the hardest part for defenders isn't just stopping the obvious shell—it's noticing what happened **quietly inside memory** before endpoint protection ever fires.

This review walks through a remediated incident affecting a cluster of Windows IIS servers hosting Dynamics 365 and custom ASP.NET Framework applications on port `80` in `[REDACTED: CLOUD_REGION]`, breaking down what telemetry worked, where monitoring blind spots appeared, and what controls ultimately neutralized the risk.

## 1. Environment & Scope

The exposed cluster consisted of multiple Windows IIS hosts:

- **Application servers (6 hosts):** IIS with ASP.NET Framework enabled, serving Dynamics 365 and custom `.aspx` endpoints over HTTP (`80`).
- **Static/non-ASP.NET host (1 server):** IIS without ASP.NET Framework installed. Repeated probing against this host produced continuous `404 Not Found` responses because the vulnerable request-handling path only exists when ASP.NET Framework is loaded inside `w3wp.exe`.

{{< redact-block title="REDACTED TELEMETRY: ANOMALOUS IIS REQUEST SEQUENCE" tag="REQUEST_ARTIFACTS_OMITTED" lines="3" reason="Malformed path probes and request strings are omitted to prevent weaponization." >}}

## 2. Why In-Process Key Exposure Was the Quietest Risk

During incident reconstruction, the most consequential finding was not a dropped file or an interactive shell—it was **in-process access to ASP.NET machine keys** (`ValidationKey` and `DecryptionKey`) inside the IIS worker process (`w3wp.exe`).

Because reading configuration objects already loaded in memory requires **no child process** and **no disk writes** inside `wwwroot`:

- File-integrity monitoring (FIM) saw zero changes.
- Process-creation rules in EDR did not trigger on those requests.
- Each request returned only ~`1.3 KB` of response data within `1–3 seconds`.

> **Defender takeaway:** If an adversary extracts `ValidationKey` and `DecryptionKey`, simply patching the underlying web vulnerability is **not enough**. Those keys can still be used to forge `ViewState` payloads or session cookies until the keys themselves are regenerated.

## 3. How Endpoint Telemetry Stopped Shell & Loader Attempts

Once activity shifted from in-memory reads to OS command execution, host visibility caught it immediately. When `w3wp.exe` attempted to spawn `cmd.exe` and encoded `powershell.exe` commands, **Sysmon** recorded the exact process ancestry chain:

```text
ParentImage : C:\Windows\System32\inetsrv\w3wp.exe
Image       : C:\Windows\System32\cmd.exe
CommandLine : cmd /c powershell -enc [REDACTED: BASE64_COMMAND]
```

On a second host, an attempt was made to redirect command output to a temporary file and stage a batch script in `ProgramData`:

```text
[REDACTED: TEMP_OUTPUT_PATH]   -> redirected command output
[REDACTED: STAGED_BATCH_PATH]  -> blocked secondary script
```

In both cases, **endpoint protection (Sophos)** terminated the process chain within milliseconds under public-facing application exploitation rules (MITRE ATT&CK `T1190`). No interactive shell or staged script succeeded.

### Defensive Detection Rule (Process Ancestry)

If you manage IIS or Dynamics 365 servers, treat any command interpreter spawned directly by `w3wp.exe` as a **critical alert**, not low-priority noise. Below is a baseline Sigma-style detection pattern for SIEM/EDR hunting:

```yaml
title: IIS Worker Process Spawning Command Shell
status: stable
logsource:
  category: process_creation
  product: windows
detection:
  selection_parent:
    ParentImage|endswith: '\inetsrv\w3wp.exe'
  selection_child:
    Image|endswith:
      - '\cmd.exe'
      - '\powershell.exe'
      - '\pwsh.exe'
      - '\wscript.exe'
      - '\cscript.exe'
  condition: selection_parent and selection_child
level: critical
tags:
  - attack.initial_access
  - attack.t1190
```

### Hunting IIS Logs for Probing Noise

Because source IPs were rotated across `10+` addresses and some probes hit non-ASP.NET servers repeatedly, IP-only blocking became reactive. Correlating IIS logs for anomalous path segments and repeated `404` bursts alongside `200 OK` responses on built-in framework paths is far more reliable:

```kusto
// Example Log Analytics / Sentinel hunting query for anomalous IIS worker probing
W3CIISLog
| where TimeGenerated > ago(7d)
| where csMethod == "GET"
| where csUriStem has_any ("aspnet_webadmin", "WinSxS") or csUserAgent has "[REDACTED: SCANNER_UA]"
| summarize RequestCount = count(), StatusCodes = make_set(scStatus), SourceIPs = make_set(cIP)
  by Computer, csUriStem
| order by RequestCount desc
```

## 4. Controls That Worked vs. Gaps Identified

| Layer | Outcome | Defensive Lesson |
| :--- | :--- | :--- |
| **EDR / Endpoint Protection** | **Blocked execution** | Killed `w3wp.exe -> cmd.exe -> powershell.exe` chains (`T1190`) in milliseconds. |
| **Rapid .NET Patching** | **Closed entry vector** | Deployed by Day 3; subsequent probes failed to trigger execution. |
| **Machine-Key Regeneration** | **Invalidated stolen keys** | Regenerating keys across all 6 affected servers neutralized long-term cookie/`ViewState` forgery risk. |
| **Credential Rotation** | **Prevented lateral movement** | Rotating local administrator accounts removed reuse value from any exposed local secrets. |
| **Egress Filtering** | **Blocked staging & callbacks** | Restricting outbound connections from web-tier hosts stopped external staging lookups on non-standard ports. |
| **In-Memory Inspection Gap** | **Initially missed** | In-process reads spawned no child processes, underscoring why web-tier WAF/IIS log telemetry matters. |

## 5. Remediation Checklist for IIS / ASP.NET Teams

When responding to or hardening against unauthenticated ASP.NET framework flaws, apply all four steps—not just the patch:

1. **Patch ASP.NET / .NET Framework immediately** across all IIS hosts, even those thought to be segmented.
2. **Regenerate `machineKey` values** in IIS / `web.config` for every server that was reachable before patching. Never assume patching invalidates previously read keys.

```powershell
# Defensive audit: inspect whether explicit machineKey overrides exist in IIS config
Import-Module WebAdministration
Get-WebConfigurationProperty -PSPath "MACHINE/WEBROOT/APPHOST" `
  -Filter "system.web/machineKey" -Name "." |
  Select-Object validation, decryption, compatibilityMode
```

3. **Rotate service and local administrative credentials** on exposed web hosts.
4. **Enforce strict web-tier egress rules** so `w3wp.exe` servers cannot initiate arbitrary outbound connections to untrusted external ports.

## Bottom Line

Process-ancestry EDR rules saved the hosts from interactive compromise, and fast patching closed the front door—but **machine-key regeneration** was what truly finished the remediation. Without rotating keys after an in-process IIS incident, an attacker who only touched memory once can still hold the keys to your session integrity long after the patch lands.
