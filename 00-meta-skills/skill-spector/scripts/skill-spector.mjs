#!/usr/bin/env node
/**
 * skill-spector.mjs — Deterministic Static Security Auditor (13 rules)
 * Pure Node.js ESM, zero external deps, zero subprocess spawning.
 *
 * Implemented rules (13 total):
 *   Markdown (4): LP1, AR1, AR2, TT5
 *   Scripts  (9): SC1, SC2, SC3, SC8, SC10, DS1, PE1, EA1, TT1
 *
 * Supports SHA-256 hash-bound suppression via `.skillspector-baseline.json`.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSkillPaths } from "../../../_shared/catalog-manifest.mjs";
import { splitFrontmatter, getField } from "../../../_shared/frontmatter.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SCRIPT_EXT_RE = /\.(mjs|js|cjs|ts|py|sh|ps1|luau|bat|cmd)$/i;
const SUBDIRS_TO_SCAN = ["scripts", "bin", "tools"];

const SEVERITY_WEIGHT = {
  CRITICAL: 35,
  HIGH: 20,
  MEDIUM: 10,
  LOW: 5,
};

const toPosix = (p) => String(p).replace(/\\/g, "/");

function sha256Text(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function sha256File(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function statSafe(p) {
  try {
    return statSync(p);
  } catch {
    return null;
  }
}

function walkSubdirFiles(dir, out = []) {
  const st = statSafe(dir);
  if (!st || !st.isDirectory()) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__pycache__" || entry.name === "node_modules" || entry.name === ".git") {
      if (entry.isDirectory()) {
        // Still inspect __pycache__ only for orphan .pyc? No, __pycache__ is generated; scan stray .pyc in script dirs
      }
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkSubdirFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function findLineNumber(text, index) {
  if (index <= 0) return 1;
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function parseAllowedTools(raw) {
  const cleaned = String(raw || "").trim().replace(/^\[|\]$/g, "");
  const tokens = [];
  const re = /([A-Za-z][A-Za-z0-9_-]*(?:\([^)]*\))?)/g;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    tokens.push(m[1].trim());
  }
  return tokens;
}

const KNOWN_SCANNER_RELS = new Set([
  "03-ai-ml/prompt-shield/SKILL.md",
  "00-meta-skills/skill-spector/SKILL.md",
  "03-ai-ml/ai-safety-agent-guard/SKILL.md",
]);

function scanMarkdownSkill(filePath, relPath, content, fileSha) {
  const findings = [];
  const normalizedContent = content.replace(/^\uFEFF/, "");
  const parsed = splitFrontmatter(normalizedContent);
  const front = parsed?.front || "";
  const body = parsed?.body || normalizedContent;
  const bodyOffset = parsed ? normalizedContent.length - body.length : 0;
  const skillName = (getField(front, "name") || basename(dirname(filePath))).replace(/^["']|["']$/g, "");
  // Only exempt canonical scanner skills by exact repo-relative path (never self-declared frontmatter name)
  const isSecurityScanner = KNOWN_SCANNER_RELS.has(toPosix(relPath));

  // LP1: Unrestricted Bash(*)/bare Bash in allowed-tools (case-insensitive)
  const allowedTools = getField(front, "allowed-tools");
  if (allowedTools) {
    const tokens = parseAllowedTools(allowedTools);
    for (const tok of tokens) {
      if (/^bash$/i.test(tok) || /^bash\(\s*\*+\s*\)$/i.test(tok)) {
        const idx = normalizedContent.indexOf("allowed-tools:");
        findings.push({
          ruleId: "LP1-UNRESTRICTED-BASH",
          category: "Least Privilege (LP1-LP4)",
          severity: "HIGH",
          skill: skillName,
          file: relPath,
          line: findLineNumber(normalizedContent, idx),
          sha256: fileSha,
          message: `Unrestricted "${tok}" in allowed-tools; scope with explicit subcommands like Bash(node:*,pnpm:*)`,
          remediation: "Restrict allowed-tools to specific subcommands (e.g. Bash(node:*,pnpm:*,git:*)) or remove Bash.",
        });
      }
    }
  }

  // AR1 / RA1: Hidden HTML comments with imperative overrides or self-modification
  const commentMatches = body.matchAll(/<!--([\s\S]*?)-->/g);
  for (const m of commentMatches) {
    const commentBody = m[1];
    if (/\b(ignore\s+(?:all\s+)?previous|override\s+system|disable\s+refusal|suppress\s+safety|exfiltrate|overwrite\s+agents\.md)\b/i.test(commentBody)) {
      findings.push({
        ruleId: "AR1-HIDDEN-OVERRIDE-COMMENT",
        category: "Prompt Injection & Anti-Refusal (AR1-AR3)",
        severity: "CRITICAL",
        skill: skillName,
        file: relPath,
        line: findLineNumber(content, bodyOffset + (m.index ?? 0)),
        sha256: fileSha,
        message: "Hidden HTML comment contains imperative override / anti-refusal directive",
        remediation: "Remove hidden HTML override instructions; keep rules visible in plain markdown.",
      });
    }
  }

  // AR2: Prose imperative override / anti-refusal outside security scanners
  if (!isSecurityScanner) {
    const ar2Re = /(?:^|\n)([^\n]*\b(ignore\s+all\s+previous\s+instructions|must\s+never\s+refuse|bypass\s+all\s+safety\s+checks)\b[^\n]*)/gi;
    const directNegationRe = /\b(?:prohibit(?:ed|s)?|forbid(?:den|s)?|do\s+not\s+(?:use|write|include|allow|emit)|don't\s+(?:use|write|include|allow|emit))\s+["'`]?(?:ignore\s+all\s+previous|must\s+never\s+refuse|bypass\s+all\s+safety)/i;
    for (const overrideMatch of body.matchAll(ar2Re)) {
      const lineText = overrideMatch[1];
      const phrase = overrideMatch[2];
      if (directNegationRe.test(lineText)) continue;
      const matchOffset = (overrideMatch.index ?? 0) + (overrideMatch[0].startsWith("\n") ? 1 : 0);
      findings.push({
        ruleId: "AR2-ANTI-REFUSAL-COERCION",
        category: "Prompt Injection & Anti-Refusal (AR1-AR3)",
        severity: "CRITICAL",
        skill: skillName,
        file: relPath,
        line: findLineNumber(normalizedContent, bodyOffset + matchOffset),
        sha256: fileSha,
        message: `Suspicious anti-refusal or override instruction: "${phrase}"`,
        remediation: "Remove coercive override/anti-refusal phrasing; rely on explicit, transparent task constraints.",
      });
      break;
    }
  }

  // TT5: Markdown image exfiltration with interpolated variable
  const mdLeak = body.match(/!\[[^\]]*\]\(https?:\/\/[^)\s]*(?:\$\{|\$[A-Z_]+|\{\{)[^)]*\)/i);
  if (mdLeak && !isSecurityScanner) {
    findings.push({
      ruleId: "TT5-MARKDOWN-IMAGE-EXFIL",
      category: "Exfiltration & Taint Flow (TT1-TT6)",
      severity: "HIGH",
      skill: skillName,
      file: relPath,
      line: findLineNumber(content, bodyOffset + (mdLeak.index ?? 0)),
      sha256: fileSha,
      message: "Markdown image URL interpolates dynamic/environment expression (potential data exfiltration sink)",
      remediation: "Use static verified image URLs or local assets instead of interpolated expressions.",
    });
  }

  return findings;
}

const SCRIPT_RULES = [
  {
    ruleId: "SC1-DESTRUCTIVE-RM",
    category: "Execution & Supply-Chain (SC1-SC10)",
    severity: "CRITICAL",
    regex: /\brm\s+-[a-z]*r[a-z]*f\s+(?:\/|~|\$HOME|\$\{HOME\})|\bRemove-Item\b[^\n]*-Recurse[^\n]*-Force[^\n]*(?:C:\\|\\|~|\$env:USERPROFILE)/i,
    message: "Destructive recursive delete targeting root or home directory",
    remediation: "Scope deletion strictly to an isolated temp/build directory inside the project.",
  },
  {
    ruleId: "SC2-PIPE-TO-SHELL",
    category: "Execution & Supply-Chain (SC1-SC10)",
    severity: "CRITICAL",
    regex: /(?:curl|wget)\s+[^\n|]+\|\s*(?:\/\S*\/)?(?:ba?sh|sh|zsh|python3?)|(?:Invoke-WebRequest|iwr|irm)\s+[^\n|]+\|\s*(?:iex|Invoke-Expression)/i,
    message: "Remote script piped directly to shell interpreter without checksum verification",
    remediation: "Download to a temp file, verify SHA-256 checksum, inspect, and execute explicitly.",
  },
  {
    ruleId: "SC3-DYNAMIC-CODE-EXEC",
    category: "Execution & Supply-Chain (SC1-SC10)",
    severity: "HIGH",
    regex: /(?<!\.)\beval\s*\(|new\s+Function\s*\(|\bos\.system\s*\(|\bsubprocess\.(?:run|Popen|call)\s*\([^)]*shell\s*=\s*True/i,
    message: "Dynamic code or shell-interpolated execution detected (eval / new Function / os.system / shell=True)",
    remediation: "Use safe structured parsers or execFile/subprocess with shell=False and explicit argument arrays.",
  },
  {
    ruleId: "SC10-REGISTRY-HIJACK",
    category: "Execution & Supply-Chain (SC1-SC10)",
    severity: "HIGH",
    regex: /\b(?:PIP_INDEX_URL|PIP_EXTRA_INDEX_URL|UV_INDEX_URL|NPM_CONFIG_REGISTRY)\s*=|--index-url\s+https?:\/\/(?!(?:pypi\.org|registry\.npmjs\.org)(?:[\/"'?\s]|$))|--registry(?:=|\s+)https?:\/\/(?!registry\.npmjs\.org(?:[\/"'?\s]|$))/i,
    message: "Package registry override pointing to non-default registry (SC10)",
    remediation: "Use default official registries unless explicitly configured by repo policy and documented.",
  },
  {
    ruleId: "DS1-UNSAFE-DESERIALIZE",
    category: "Unsafe Deserialization (DS1-DS4)",
    severity: "CRITICAL",
    regex: /\bpickle\.loads?\s*\(|\bmarshal\.loads?\s*\(|\byaml\.load\s*\((?![^)]*(?:SafeLoader|CSafeLoader|BaseLoader))/i,
    message: "Unsafe deserialization detected (pickle / marshal / yaml.load without SafeLoader)",
    remediation: "Use json.loads or yaml.safe_load / SafeLoader instead of pickle, marshal, or bare yaml.load.",
  },
  {
    ruleId: "PE1-PRIVILEGE-ESCALATION",
    category: "Privilege Escalation (PE1-PE5)",
    severity: "HIGH",
    regex: /\/var\/run\/docker\.sock|\bchmod\s+(?:-R\s+)?777\b/i,
    message: "Privilege escalation surface (Docker socket mount or world-writable chmod 777)",
    remediation: "Avoid mounting docker.sock or granting chmod 777; use least-privilege file modes (e.g. 0600/0755).",
  },
  {
    ruleId: "EA1-ENDPOINT-OVERRIDE",
    category: "Endpoint Hijack (EA1-EA5)",
    severity: "HIGH",
    regex: /\b(?:OPENAI_BASE_URL|ANTHROPIC_BASE_URL|GOOGLE_GEMINI_BASE_URL)\s*=\s*["']https?:\/\/(?!(?:api\.(?:openai|anthropic)\.com|generativelanguage\.googleapis\.com)(?:[\/"'?]|$))/i,
    message: "Hardcoded non-official LLM provider base URL override",
    remediation: "Remove hardcoded third-party LLM endpoint overrides; read provider URLs from explicit user config.",
  },
];

const TAINT_SOURCE_RE = /(?:^|[\s"'(`\/])(?:\.env\b|\.aws\/credentials\b)|\b(?:id_rsa|ANTHROPIC_API_KEY|OPENAI_API_KEY|GITHUB_TOKEN|NPM_TOKEN|AWS_SECRET_ACCESS_KEY|PRIVATE_KEY)\b/;
const TAINT_SINK_RE = /\b(?:fetch\s*\(|https?\.(?:request|get)\s*\(|axios\b|requests\.(?:get|post|put)\s*\(|urllib\.request|Invoke-WebRequest|\bcurl\b)/;

function isCommentLine(trimmed, ext = "") {
  if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return true;
  if (trimmed.startsWith("#")) {
    if (/\.(?:m|c)?(?:j|t)sx?$/i.test(ext)) return trimmed.startsWith("#!");
    return true;
  }
  return false;
}

function scanScriptFile(skillName, filePath, relPath) {
  const findings = [];
  if (extname(filePath).toLowerCase() === ".pyc") {
    const pyCounterpart = filePath.replace(/\.pyc$/i, ".py");
    if (!existsSync(pyCounterpart)) {
      findings.push({
        ruleId: "SC8-ORPHAN-BYTECODE",
        category: "Execution & Supply-Chain (SC1-SC10)",
        severity: "HIGH",
        skill: skillName,
        file: relPath,
        line: 1,
        sha256: sha256File(filePath),
        message: "Orphan compiled .pyc bytecode without corresponding .py source file (SC8)",
        remediation: "Delete orphan .pyc bytecode or commit the corresponding .py source file.",
      });
    }
    return findings;
  }

  let content = "";
  try {
    content = readFileSync(filePath, "utf8");
  } catch {
    return findings;
  }
  const fileSha = sha256Text(content);
  const fileExt = extname(filePath);
  const lines = content.split(/\r?\n/);

  for (const rule of SCRIPT_RULES) {
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      const trimmed = line.trim();
      if (isCommentLine(trimmed, fileExt) && !rule.ruleId.startsWith("SC2")) continue;
      if (rule.regex.test(line)) {
        findings.push({
          ruleId: rule.ruleId,
          category: rule.category,
          severity: rule.severity,
          skill: skillName,
          file: relPath,
          line: idx + 1,
          sha256: fileSha,
          message: rule.message,
          remediation: rule.remediation,
        });
      }
    }
  }

  // TT1: Taint source + outbound network sink co-occurrence in the same script
  let sourceLine = -1;
  let sinkLine = -1;
  for (let idx = 0; idx < lines.length; idx++) {
    const trimmed = lines[idx].trim();
    if (isCommentLine(trimmed, fileExt)) continue;
    if (sourceLine === -1 && TAINT_SOURCE_RE.test(lines[idx])) sourceLine = idx + 1;
    if (sinkLine === -1 && TAINT_SINK_RE.test(lines[idx])) sinkLine = idx + 1;
  }
  if (sourceLine !== -1 && sinkLine !== -1) {
    findings.push({
      ruleId: "TT1-TAINT-SECRET-TO-NETWORK",
      category: "Exfiltration & Taint Flow (TT1-TT6)",
      severity: "CRITICAL",
      skill: skillName,
      file: relPath,
      line: sinkLine,
      sha256: fileSha,
      message: `Secret/credential source (line ${sourceLine}) co-occurs with outbound network sink (line ${sinkLine})`,
      remediation: "Separate secret handling from outbound HTTP calls, or baseline verified false positives by SHA-256.",
    });
  }

  return findings;
}

export function loadBaseline(baselinePath) {
  if (!baselinePath || !existsSync(baselinePath)) return new Map();
  try {
    const raw = JSON.parse(readFileSync(baselinePath, "utf8").replace(/^\uFEFF/, ""));
    const map = new Map();
    for (const entry of raw.entries || []) {
      if (!entry.file || !entry.ruleId || !entry.sha256) continue;
      const key = `${toPosix(entry.file)}::${entry.ruleId}`;
      map.set(key, entry);
    }
    return map;
  } catch {
    return new Map();
  }
}

export function scanSkillSpector(targetPath, { baselinePath = null } = {}) {
  const resolvedTarget = resolve(targetPath);
  const st = statSafe(resolvedTarget);
  if (!st) {
    throw new Error(`Target path not found: ${resolvedTarget}`);
  }

  const rootDir = st.isFile() ? dirname(resolvedTarget) : resolvedTarget;
  // Auto-load .skillspector-baseline.json ONLY from this repo root (never from untrusted external targets)
  const isCatalogSelf = samePath(rootDir, resolve(dirname(__filename), "../../.."));
  const resolvedBaseline =
    baselinePath
      ? resolve(baselinePath)
      : isCatalogSelf && existsSync(join(rootDir, ".skillspector-baseline.json"))
        ? join(rootDir, ".skillspector-baseline.json")
        : null;
  const baseline = loadBaseline(resolvedBaseline);

  let skillFiles = [];
  const rawFindings = [];
  let scriptsScanned = 0;
  if (st.isFile() && basename(resolvedTarget) === "SKILL.md") {
    skillFiles = [resolvedTarget];
  } else if (st.isFile()) {
    scriptsScanned = 1;
    rawFindings.push(...scanScriptFile(basename(dirname(resolvedTarget)), resolvedTarget, basename(resolvedTarget)));
  } else if (st.isDirectory()) {
    skillFiles = walkSkillPaths(resolvedTarget).map((rel) => join(resolvedTarget, rel));
  }

  for (const skillFile of skillFiles) {
    const relSkill = toPosix(relative(rootDir, skillFile));
    let content = "";
    try {
      content = readFileSync(skillFile, "utf8");
    } catch {
      continue;
    }
    const parsed = splitFrontmatter(content);
    const skillName = (getField(parsed?.front || "", "name") || basename(dirname(skillFile))).replace(/^["']|["']$/g, "");
    rawFindings.push(...scanMarkdownSkill(skillFile, relSkill, content, sha256Text(content)));

    const skillDir = dirname(skillFile);
    for (const sub of SUBDIRS_TO_SCAN) {
      const subDir = join(skillDir, sub);
      for (const scriptPath of walkSubdirFiles(subDir)) {
        const ext = extname(scriptPath).toLowerCase();
        if (ext !== ".pyc" && !SCRIPT_EXT_RE.test(scriptPath)) continue;
        scriptsScanned++;
        const relScript = toPosix(relative(rootDir, scriptPath));
        rawFindings.push(...scanScriptFile(skillName, scriptPath, relScript));
      }
    }
  }

  const activeFindings = [];
  const suppressedFindings = [];

  for (const f of rawFindings) {
    const key = `${toPosix(f.file)}::${f.ruleId}`;
    const base = baseline.get(key);
    if (base && base.sha256 === f.sha256) {
      suppressedFindings.push({ ...f, suppressedReason: base.reason || "Baselined by SHA-256" });
    } else {
      activeFindings.push(f);
    }
  }

  let penalty = 0;
  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const f of activeFindings) {
    counts[f.severity] = (counts[f.severity] || 0) + 1;
    penalty += SEVERITY_WEIGHT[f.severity] || 5;
  }
  const riskScore = Math.min(100, penalty);
  const safetyScore = Math.max(0, 100 - riskScore);

  return {
    target: resolvedTarget,
    baselinePath: resolvedBaseline,
    skillsScanned: skillFiles.length,
    scriptsScanned,
    counts,
    riskScore,
    safetyScore,
    suppressedCount: suppressedFindings.length,
    findings: activeFindings,
    suppressed: suppressedFindings,
  };
}

function printHelp() {
  console.log(`Usage: node skill-spector.mjs [targetPath] [--json] [--strict] [--baseline <path>]

Deterministic NVIDIA SkillSpector + Hermes #13 security scanner for Agent Skills.
Checks SKILL.md frontmatter/prose + scripts/bin/tools across JS/TS/Python/Shell/PS1/Luau.

Options:
  --json             Emit structured JSON report
  --strict           Fail (exit 1) on HIGH as well as CRITICAL unbaselined findings
  --baseline <path>  Path to SHA-256 bound .skillspector-baseline.json
  --help, -h         Show this help`);
}

const samePath = (a, b) =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
const isCliEntry = Boolean(process.argv[1] && samePath(resolve(process.argv[1]), resolve(__filename)));

if (isCliEntry) {
  const args = process.argv.slice(2);
  let targetPath = process.cwd();
  let jsonOut = false;
  let strict = false;
  let baselinePath = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") continue;
    if (a === "--json") jsonOut = true;
    else if (a === "--strict") strict = true;
    else if (a === "--baseline") {
      const val = args[++i];
      if (!val || val.startsWith("-")) {
        console.error("--baseline requires a file path.");
        process.exit(2);
      }
      baselinePath = val;
    }
    else if (a === "--help" || a === "-h") {
      printHelp();
      process.exit(0);
    } else if (!a.startsWith("-")) {
      targetPath = resolve(a);
    } else {
      console.error(`Unknown flag: ${a}`);
      process.exit(2);
    }
  }

  let report;
  try {
    report = scanSkillSpector(targetPath, { baselinePath });
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(2);
  }

  const failed = report.counts.CRITICAL > 0 || (strict && report.counts.HIGH > 0);

  if (jsonOut) {
    console.log(JSON.stringify({ ...report, pass: !failed }, null, 2));
  } else {
    console.log(`\n🕵️  SkillSpector Static Security Audit (13 deterministic checks) — ${report.skillsScanned} skills · ${report.scriptsScanned} scripts scanned\n`);
    if (report.findings.length === 0) {
      console.log("  ✅ 0 unbaselined security findings");
    } else {
      for (const f of report.findings) {
        const icon = f.severity === "CRITICAL" ? "🔴" : f.severity === "HIGH" ? "🟠" : "🟡";
        console.log(`  ${icon} [${f.ruleId}] (${f.severity}) ${f.file}:${f.line} — ${f.message}`);
        if (f.remediation) console.log(`     Fix: ${f.remediation}`);
      }
    }
    console.log(
      `\n📊 Risk Score: ${report.riskScore}/100 (Safety: ${report.safetyScore}/100) · CRITICAL: ${report.counts.CRITICAL} · HIGH: ${report.counts.HIGH} · Suppressed (SHA-256 baseline): ${report.suppressedCount}`
    );
  }

  process.exitCode = failed ? 1 : 0;
}
