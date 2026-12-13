#!/usr/bin/env node
/**
 * Pre-publish Redaction Safety Checker
 * Scans Markdown content (and optionally built HTML) for accidental unredacted
 * secrets, private/non-doc IPs, real email addresses, and user-blocked terms.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RULES_PATH = path.join(ROOT, "redaction.rules.json");

const defaultRules = {
  blockedTerms: [],
  allowedEmailDomains: ["example.com", "example.org", "example.net", "users.noreply.github.com"],
  allowedIps: ["127.0.0.1", "0.0.0.0"],
  allowedCidrsOrPrefixes: ["192.0.2.", "198.51.100.", "203.0.113."]
};

function loadRules() {
  if (!fs.existsSync(RULES_PATH)) return defaultRules;
  const parsed = JSON.parse(fs.readFileSync(RULES_PATH, "utf8"));
  return {
    blockedTerms: Array.isArray(parsed.blockedTerms) ? parsed.blockedTerms : defaultRules.blockedTerms,
    allowedEmailDomains: Array.isArray(parsed.allowedEmailDomains) ? parsed.allowedEmailDomains : defaultRules.allowedEmailDomains,
    allowedIps: Array.isArray(parsed.allowedIps) ? parsed.allowedIps : defaultRules.allowedIps,
    allowedCidrsOrPrefixes: Array.isArray(parsed.allowedCidrsOrPrefixes) ? parsed.allowedCidrsOrPrefixes : defaultRules.allowedCidrsOrPrefixes
  };
}

function walkFiles(dir, extensions) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, extensions));
    } else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

const SECRET_PATTERNS = [
  { name: "AWS Access Key", regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "GitHub Token", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: "GitHub Fine-Grained PAT", regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { name: "Private Key Header", regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g },
  { name: "Slack Token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: "Generic API Secret", regex: /\bsk-[A-Za-z0-9]{24,}\b/g }
];

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
const IPV4_REGEX = /\b((?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})\b/g;

function isAllowedIp(ip, rules) {
  if (rules.allowedIps.includes(ip)) return true;
  return rules.allowedCidrsOrPrefixes.some((prefix) => ip.startsWith(prefix));
}

function scanFile(filePath, rules) {
  const raw = fs.readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/);
  const findings = [];
  const relPath = path.relative(ROOT, filePath);

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (line.includes("redaction-allow")) return;

    for (const pattern of SECRET_PATTERNS) {
      pattern.regex.lastIndex = 0;
      if (pattern.regex.test(line)) {
        findings.push({ file: relPath, line: lineNo, kind: pattern.name, detail: "Potential credential/secret pattern detected" });
      }
    }

    EMAIL_REGEX.lastIndex = 0;
    let emailMatch;
    while ((emailMatch = EMAIL_REGEX.exec(line)) !== null) {
      const domain = emailMatch[1].toLowerCase();
      if (!rules.allowedEmailDomains.includes(domain)) {
        findings.push({ file: relPath, line: lineNo, kind: "Email Address", detail: `Unredacted email domain (${domain})` });
      }
    }

    IPV4_REGEX.lastIndex = 0;
    let ipMatch;
    while ((ipMatch = IPV4_REGEX.exec(line)) !== null) {
      const ip = ipMatch[1];
      if (!isAllowedIp(ip, rules)) {
        findings.push({ file: relPath, line: lineNo, kind: "IPv4 Address", detail: `Unredacted IPv4 (${ip})` });
      }
    }

    for (const term of rules.blockedTerms) {
      if (!term) continue;
      if (line.toLowerCase().includes(term.toLowerCase())) {
        findings.push({ file: relPath, line: lineNo, kind: "Blocked Term", detail: `Matched blocked term "${term}"` });
      }
    }
  });

  return findings;
}

const rules = loadRules();
const targets = walkFiles(path.join(ROOT, "content"), [".md", ".markdown", ".html"]);
const allFindings = targets.flatMap((file) => scanFile(file, rules));

if (allFindings.length > 0) {
  console.error(`\n[REDACTION CHECK FAILED] Found ${allFindings.length} potential leak(s):\n`);
  for (const f of allFindings) {
    console.error(`  - ${f.file}:${f.line} [${f.kind}] ${f.detail}`);
  }
  console.error("\nReplace sensitive values with [REDACTED: REASON] or {{< redact \"LABEL\" >}} before committing/publishing.\n");
  process.exit(1);
}

console.log(`[REDACTION CHECK PASSED] Scanned ${targets.length} content file(s) with 0 leaks.`);
