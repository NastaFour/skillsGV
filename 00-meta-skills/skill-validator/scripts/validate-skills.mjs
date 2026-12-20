#!/usr/bin/env node
/**
 * Skill Validator — agentskills.io spec compliance checker
 *
 * Usage:
 *   node validate-skills.mjs [path] [--json] [--strict] [--skip-index-sync] [--check-deps]
 *
 * Default path: current working directory (recursive)
 *
 * Exit codes:
 *   0 = pass (only warnings or clean)
 *   1 = errors found
 *   2 = invalid arguments
 */

import { readFileSync, readdirSync, statSync, lstatSync, existsSync } from "node:fs";
import { join, basename, relative, resolve, sep, dirname, delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT, checkCatalog, readTier0Set, walkSkillPaths } from "../../../_shared/catalog-manifest.mjs";
import { splitFrontmatter as parseFrontmatter, getField, getNestedField, parseList, parseTriggers } from "../../../_shared/frontmatter.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = fileURLToPath(new URL(".", import.meta.url));

const args = process.argv.slice(2);
let jsonOutput = false;
let strictMode = false;
let skipIndexSync = false;
let checkDeps = false;
let harnessCheck = false;
let qualityScore = false;
let promptAudit = false;
let verbose = false;
let forceCatalogRoot = false;
let targetPath = process.cwd();

for (const arg of args) {
  if (arg === "--json") jsonOutput = true;
  else if (arg === "--strict") strictMode = true;
  else if (arg === "--skip-index-sync") skipIndexSync = true;
  else if (arg === "--check-deps") checkDeps = true;
  else if (arg === "--harness-check") harnessCheck = true;
  else if (arg === "--quality-score" || arg === "--lint-score") qualityScore = true;
  else if (arg === "--prompt-audit") promptAudit = true;
  else if (arg === "--verbose" || arg === "-v") verbose = true;
  else if (arg === "--catalog-root") forceCatalogRoot = true;
  else if (arg === "--help" || arg === "-h") {
    printHelp();
    process.exit(0);
  } else if (!arg.startsWith("-")) {
    targetPath = resolve(arg);
  }
}

const samePath = (a, b) =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

function isCatalogTarget(target) {
  return (
    samePath(resolve(target), REPO_ROOT) ||
    forceCatalogRoot ||
    process.env.SKILLS_CATALOG_OVERRIDE === "1"
  );
}

const isCliEntry = Boolean(process.argv[1] && samePath(resolve(process.argv[1]), resolve(__filename)));
if (isCliEntry && !statSafe(targetPath)) {
  console.error(`Path not found: ${targetPath}`);
  process.exit(2);
}

const results = [];
let totalErrors = 0;
let totalWarnings = 0;
let totalInfo = 0;

function statSafe(p) {
  try {
    return statSync(p);
  } catch {
    return null;
  }
}

// Directories that are never part of the skill catalog, with the reason:
// - gentle-ai-dsh: the DeepSeek Harness addon vendors a duplicate copy of the
//   catalog under gentle-ai-dsh/skills/ (206 bundle SKILL.md files). The main
//   catalog is the single source of truth; the bundle is a snapshot consumed
//   by the addon's own installer, not by catalog tooling. Walking it doubled
//   every index-sync/agents-sync finding.
// - _shared: shared resources (scripts, references, conventions). Some bundles
//   carry a SKILL.md marker there, but it is not a skill (name "_shared" is
//   invalid by spec) — the registry protocol already excludes it; the walker
//   must not even treat it as a skill candidate.
function walkSkills(dir) {
  const stat = statSafe(dir);
  if (!stat) return [];
  if (stat.isFile() && basename(dir) === "SKILL.md") return [dir];
  if (!stat.isDirectory()) return [];
  return walkSkillPaths(dir).map((rel) => join(dir, rel));
}


/**
 * Validates YAML 1.2 strict syntax on the frontmatter block (`frontmatter-strict-yaml`),
 * catching constructs that break strict YAML parsers such as Go yaml.v3 (Antigravity):
 *   (a) Tab indentation (`^\t` or leading whitespace containing tabs)
 *   (b) Single-line quoted scalars (`"..."` or `'...'`) with unclosed quotes or
 *       trailing non-comment text after the closing quote
 *   (c) Unquoted plain scalar values (not starting with `"`, `'`, `[`, `{`, `>`, `|`)
 *       that contain `: ` (colon followed by space), which YAML 1.2 rejects as
 *       "mapping values are not allowed in this context".
 */
function findClosingQuote(str, quoteChar, startIndex = 0) {
  for (let i = startIndex; i < str.length; i++) {
    if (quoteChar === '"' && str[i] === "\\") {
      i++;
      continue;
    }
    if (quoteChar === "'" && str[i] === "'" && str[i + 1] === "'") {
      i++;
      continue;
    }
    if (str[i] === quoteChar) {
      return i;
    }
  }
  return -1;
}

export function validateStrictYamlFrontmatter(front) {
  const issues = [];
  const lines = front.split(/\r?\n/);
  let inBlockScalar = false;
  let blockScalarIndent = -1;
  let openQuote = null; // { quoteChar, key, lineNum, baseIndent }

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const lineNum = idx + 2; // line 1 is opening ---

    // (a) Tab indentation in YAML frontmatter lines
    if (/^[ \t]*\t/.test(line)) {
      issues.push({
        severity: "error",
        check: "frontmatter-strict-yaml",
        msg: `Line ${lineNum}: tab indentation is not allowed in YAML 1.2 frontmatter (use spaces)`,
      });
    }

    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const indentMatch = line.match(/^[ \t]*/);
    const indent = indentMatch ? indentMatch[0].length : 0;

    if (openQuote) {
      // If a new key appears at or outer to the opening key's indent before closing quote, it is unclosed
      if (indent <= openQuote.baseIndent && /^[ \t]*[A-Za-z0-9_-]+:(?:[ \t]|$)/.test(line)) {
        const qLabel = openQuote.quoteChar === '"' ? "double" : "single";
        issues.push({
          severity: "error",
          check: "frontmatter-strict-yaml",
          msg: `Line ${openQuote.lineNum} (${openQuote.key}): unclosed ${qLabel}-quoted scalar in YAML frontmatter`,
        });
        openQuote = null;
      } else {
        const closeIdx = findClosingQuote(trimmed, openQuote.quoteChar, 0);
        if (closeIdx !== -1) {
          const qLabel = openQuote.quoteChar === '"' ? "double" : "single";
          const trailing = trimmed.slice(closeIdx + 1).trim();
          if (trailing !== "" && !trailing.startsWith("#")) {
            issues.push({
              severity: "error",
              check: "frontmatter-strict-yaml",
              msg: `Line ${lineNum} (${openQuote.key}): trailing text after closing ${qLabel} quote (${trailing}) breaks strict YAML 1.2 parsers`,
            });
          }
          openQuote = null;
        }
        continue;
      }
    }

    if (inBlockScalar) {
      if (indent > blockScalarIndent) {
        continue;
      }
      inBlockScalar = false;
      blockScalarIndent = -1;
    }

    const kvMatch = line.match(/^([ \t]*)([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/);
    if (kvMatch) {
      const key = kvMatch[2];
      const val = (kvMatch[3] ?? "").trim();
      if (!val) continue;

      // Block scalar header (> or |, with optional chomping/indentation indicators in either order per YAML 1.2 §8.1.1)
      if (/^[>|](?:[-+]?\d*|\d+[-+]?)(?:\s+#.*)?$/.test(val)) {
        inBlockScalar = true;
        blockScalarIndent = indent;
        continue;
      }

      // (b) Double-quoted or single-quoted scalar
      if (val.startsWith('"') || val.startsWith("'")) {
        const quoteChar = val[0];
        const qLabel = quoteChar === '"' ? "double" : "single";
        const closeIdx = findClosingQuote(val, quoteChar, 1);
        if (closeIdx === -1) {
          openQuote = { quoteChar, key, lineNum, baseIndent: indent };
        } else {
          const trailing = val.slice(closeIdx + 1).trim();
          if (trailing !== "" && !trailing.startsWith("#")) {
            issues.push({
              severity: "error",
              check: "frontmatter-strict-yaml",
              msg: `Line ${lineNum} (${key}): trailing text after closing ${qLabel} quote (${trailing}) breaks strict YAML 1.2 parsers`,
            });
          }
        }
        continue;
      }

      // (c) Unquoted plain scalar (not starting with ", ', [, {, >, |)
      if (!val.startsWith("[") && !val.startsWith("{")) {
        const plainVal = val.replace(/\s+#.*$/, "");
        if (/:\s/.test(plainVal) || plainVal.endsWith(":")) {
          issues.push({
            severity: "error",
            check: "frontmatter-strict-yaml",
            msg: `Line ${lineNum} (${key}): unquoted ": " in plain scalar value ("mapping values are not allowed in this context" in YAML 1.2; wrap the value in quotes)`,
          });
        }
      }
      continue;
    }

    // (d) Block sequence list item (- item)
    if (trimmed.startsWith("-")) {
      const itemVal = trimmed.slice(1).trim();
      if (itemVal && !itemVal.startsWith('"') && !itemVal.startsWith("'") && !itemVal.startsWith("[") && !itemVal.startsWith("{")) {
        const plainItem = itemVal.replace(/\s+#.*$/, "");
        if (/:\s/.test(plainItem) || plainItem.endsWith(":")) {
          issues.push({
            severity: "error",
            check: "frontmatter-strict-yaml",
            msg: `Line ${lineNum}: unquoted ": " in list item scalar (wrap the list item in quotes)`,
          });
        }
      }
      continue;
    }

    // Indented continuation line outside block scalars
    if (!trimmed.startsWith("[") && !trimmed.startsWith("{") && !trimmed.startsWith('"') && !trimmed.startsWith("'")) {
      const plainCont = trimmed.replace(/\s+#.*$/, "");
      if (/:\s/.test(plainCont) || plainCont.endsWith(":")) {
        issues.push({
          severity: "error",
          check: "frontmatter-strict-yaml",
          msg: `Line ${lineNum}: unquoted ": " in multiline plain scalar continuation (use ">" or "|" block scalar or wrap in quotes)`,
        });
      }
    }
  }

  if (openQuote) {
    const qLabel = openQuote.quoteChar === '"' ? "double" : "single";
    issues.push({
      severity: "error",
      check: "frontmatter-strict-yaml",
      msg: `Line ${openQuote.lineNum} (${openQuote.key}): unclosed ${qLabel}-quoted scalar in YAML frontmatter`,
    });
  }

  return issues;
}

function validate(file, catalogNames) {
  const issues = [];
  let content;
  try {
    content = readFileSync(file, "utf8");
  } catch (err) {
    return [{ severity: "error", check: "read", msg: `Cannot read file: ${err.message}` }];
  }

  const parsed = parseFrontmatter(content);
  if (!parsed) {
    issues.push({ severity: "error", check: "frontmatter", msg: "Missing or malformed YAML frontmatter (must start with --- and end with ---)" });
    return issues;
  }
  const { front, body } = parsed;

  issues.push(...validateStrictYamlFrontmatter(front));

  // Duplicate key check in YAML frontmatter (e.g. repeated keys or "compatibility: compatibility:")
  const seenFrontmatterKeys = new Set();
  for (const line of front.split(/\r?\n/)) {
    const inlineDup = line.match(/^([a-z0-9_-]+):\s*\1:/i);
    if (inlineDup) {
      issues.push({ severity: "error", check: "frontmatter-duplicate-key", msg: `Duplicate inline key prefix detected: "${inlineDup[1]}: ${inlineDup[1]}:"` });
    }
    const topKeyMatch = line.match(/^([a-z0-9_-]+):/);
    if (topKeyMatch) {
      const k = topKeyMatch[1].toLowerCase();
      if (seenFrontmatterKeys.has(k)) {
        issues.push({ severity: "error", check: "frontmatter-duplicate-key", msg: `Duplicate frontmatter key: "${k}"` });
      } else {
        seenFrontmatterKeys.add(k);
      }
    }
  }

  const name = getField(front, "name");
  if (!name) {
    issues.push({ severity: "error", check: "name-present", msg: "Missing required field: name" });
  } else {
    if (name.length < 1 || name.length > 64) {
      issues.push({ severity: "error", check: "name-length", msg: `name length ${name.length} not in 1-64` });
    }
    if (!/^[a-z0-9-]+$/.test(name)) {
      issues.push({ severity: "error", check: "name-regex", msg: `name "${name}" must be lowercase letters, digits, and hyphens only` });
    }
    if (name.startsWith("-") || name.endsWith("-")) {
      issues.push({ severity: "error", check: "name-hyphen", msg: `name "${name}" cannot start or end with hyphen` });
    }
    if (name.includes("--")) {
      issues.push({ severity: "error", check: "name-double-hyphen", msg: `name "${name}" cannot contain consecutive hyphens` });
    }
    const parentName = basename(resolve(file, ".."));
    if (name !== parentName) {
      issues.push({ severity: "error", check: "name-folder-match", msg: `name "${name}" does not match parent folder "${parentName}"` });
    }
  }

  const desc = getField(front, "description");
  if (!desc) {
    issues.push({ severity: "error", check: "desc-present", msg: "Missing required field: description" });
  } else {
    if (desc.length < 1 || desc.length > 1024) {
      issues.push({ severity: "error", check: "desc-length", msg: `description length ${desc.length} not in 1-1024` });
    }
    const hasWhat = /[A-Za-z]/.test(desc);
    const hasWhen = /(when|use|if|trigger|úsala|usala|cuando usar)/i.test(desc);
    if (hasWhat && !hasWhen) {
      issues.push({ severity: "warning", check: "desc-when", msg: "description should mention when to use the skill (e.g. 'Use when...', 'Triggers on...')" });
    }
  }

  const compat = getField(front, "compatibility");
  if (compat && compat.length > 500) {
    issues.push({ severity: "error", check: "compatibility-length", msg: `compatibility length ${compat.length} > 500` });
  }

  const meta = getField(front, "metadata");
  if (!meta) {
    issues.push({ severity: "info", check: "metadata-missing", msg: "metadata field recommended (include trigger, scope, version)" });
  }

  if (!getField(front, "license")) {
    issues.push({ severity: "info", check: "license-missing", msg: "license field recommended (e.g. MIT)" });
  }

  // pnpm-only rule (STRICT): npm/npx are rejected catalog-wide. A skill that
  // legitimately needs to mention npm (e.g. migration docs, config detection)
  // must document the reason in frontmatter `allows-npm: <reason>`; the check
  // then demotes to info instead of failing the catalog.
  const npmJustified = Boolean(getField(front, "allows-npm"));
  const npmHits = (body.match(/\bnpm\s/g) || []).length;
  const npxHits = (body.match(/\bnpx\s/g) || []).length;
  const npmSeverity = npmJustified ? "info" : "error";
  if (npmHits > 0) {
    issues.push({ severity: npmSeverity, check: "no-npm", msg: `Found ${npmHits} mention(s) of 'npm' — use 'pnpm' instead${npmJustified ? " (justified via allows-npm)" : ""}` });
  }
  if (npxHits > 0) {
    issues.push({ severity: npmSeverity, check: "no-npx", msg: `Found ${npxHits} mention(s) of 'npx' — use 'pnpm dlx' instead${npmJustified ? " (justified via allows-npm)" : ""}` });
  }

  if (/\bany\b(?!\w)/.test(body) && /typescript/i.test(body)) {
    const codeBlocks = body.match(/```[\s\S]*?```/g) || [];
    const codeText = codeBlocks.join("\n");
    if (/\bany\b/.test(codeText)) {
      issues.push({ severity: "warning", check: "no-any", msg: "Found 'any' in code blocks — use 'unknown' + narrowing with Zod for TS code" });
    }
  }

  const storesTokenLocally = /(?:use|store|save|persist)\s+(?:in\s+)?(?:localStorage|AsyncStorage)/i.test(body) && /(token|jwt)/i.test(body);
  const recommendsCookieInstead = /(?:never|no|nunca|prohibid)\s+.*(?:localStorage|AsyncStorage)/i.test(body) || /HTTP-Only\s+cookie/i.test(body);
  if (storesTokenLocally && !recommendsCookieInstead) {
    issues.push({ severity: "warning", check: "no-localstorage-tokens", msg: "Storing tokens in LocalStorage/AsyncStorage detected — use in-memory + HTTP-only cookies" });
  }

  // Reference checking: verify [text](path) links point to existing files
  // Skip references inside code blocks (templates, examples)
  const bodyWithoutCode = body.replace(/```[\s\S]*?```/g, "").replace(/`[^`]+`/g, "");
  const refMatches = bodyWithoutCode.matchAll(/\[([^\]]*)\]\(([^)]+)\)/g);
  const fileDir = dirname(file);
  for (const match of refMatches) {
    const rawTarget = match[2].trim();
    // Strip optional markdown link title ("title"), query (?foo=bar), and #anchor before checking disk
    const refPath = rawTarget
      .replace(/\s+(?:"[^"]*"|'[^']*'|\([^)]*\))\s*$/, "")
      .split(/[?#]/)[0]
      .trim();
    if (!refPath) continue;
    // Skip external URLs, anchors, mailto, and template placeholders
    if (refPath.match(/^(https?:|mailto:|#|<)/)) continue;
    if (refPath.includes("<") || refPath.includes(">")) continue;
    // Resolve relative path from the SKILL.md location
    const resolved = resolve(fileDir, refPath);
    if (!existsSync(resolved)) {
      issues.push({ severity: "warning", check: "broken-reference", msg: `Reference "${match[1]}" points to non-existent file: ${match[2]}` });
    }
  }

  // License file check: if license references a file, verify it exists
  const licenseVal = getField(front, "license");
  if (licenseVal && licenseVal.match(/\.(txt|md|LICENSE)/i)) {
    const licPath = resolve(fileDir, licenseVal.replace(/^.*?(\S+\.(txt|md))$/i, "$1"));
    if (!existsSync(licPath)) {
      issues.push({ severity: "error", check: "license-file-missing", msg: `License references file "${licenseVal}" but file does not exist` });
    }
  }

  // === Strict schema rules (Blinding hardening, Bloque 3) ===
  // allowed-tools required (error, not warning) — open tool surface risk
  const allowedTools = getField(front, "allowed-tools");
  if (!allowedTools) {
    issues.push({ severity: "error", check: "allowed-tools-required", msg: "Missing required field: allowed-tools (open tool surface is a security risk)" });
  }
  // version must be a quoted semver string "X.Y.Z"
  const versionField = getField(front, "version");
  if (versionField) {
    const v = versionField.trim().replace(/^["']|["']$/g, "");
    if (!/^\d+\.\d+\.\d+$/.test(v)) {
      issues.push({ severity: "error", check: "version-semver", msg: `version "${versionField}" must be a quoted semver string like "1.0.0"` });
    }
  }

  // === Router-relevant metadata schema (F7) ===
  // Fields that the skill-router and skills-loader depend on having a
  // strict shape. Each check fails loud (error) — silent acceptance is
  // what produced the "metadata custom sin contrato" risk that F7 closes.

  // min_diff_lines (metadata.min_diff_lines) must be a positive integer.
  const minDiffLines = getNestedField(front, "metadata", "min_diff_lines");
  if (minDiffLines !== null) {
    const raw = String(minDiffLines).replace(/^["']|["']$/g, "").trim();
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || String(n) !== raw || n <= 0) {
      issues.push({ severity: "error", check: "min-diff-lines-int", msg: `metadata.min_diff_lines "${minDiffLines}" must be a positive integer` });
    }
  }

  // time_budget_sec (metadata.time_budget_sec) must be a positive integer.
  const timeBudget = getNestedField(front, "metadata", "time_budget_sec");
  if (timeBudget !== null) {
    const raw = String(timeBudget).replace(/^["']|["']$/g, "").trim();
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || String(n) !== raw || n <= 0) {
      issues.push({ severity: "error", check: "time-budget-sec-int", msg: `metadata.time_budget_sec "${timeBudget}" must be a positive integer` });
    }
  }

  // critical_markers (metadata.critical_markers) must be a non-empty array of
  // non-empty strings.
  const criticalMarkers = getNestedField(front, "metadata", "critical_markers");
  if (criticalMarkers !== null) {
    // Strip leading [ and trailing ]
    const inner = criticalMarkers.replace(/^\[/, "").replace(/\]$/, "").trim();
    if (!inner) {
      issues.push({ severity: "error", check: "critical-markers-empty", msg: "metadata.critical_markers must be a non-empty array" });
    } else {
      const items = inner.split(",").map((s) => s.trim().replace(/^["']|["']$/g, ""));
      const bad = items.filter((s) => !s);
      if (bad.length > 0) {
        issues.push({ severity: "error", check: "critical-markers-empty-strings", msg: `metadata.critical_markers contains empty string(s)` });
      }
    }
  }

  // deprecated: true requires redirect: pointing to a known skill (supported top-level or inside metadata).
  const deprecatedFlag = getField(front, "deprecated") || getNestedField(front, "metadata", "deprecated");
  if (deprecatedFlag === "true") {
    const redirectTarget = getField(front, "redirect") || getNestedField(front, "metadata", "redirect");
    if (!redirectTarget) {
      issues.push({ severity: "error", check: "deprecated-redirect-required", msg: "deprecated: true requires a non-empty redirect: field" });
    } else if (catalogNames && !catalogNames.has(redirectTarget)) {
      issues.push({ severity: "error", check: "deprecated-redirect-unknown", msg: `redirect "${redirectTarget}" does not match any skill in the catalog` });
    }
  }

  return issues;
}

// === Quality gates (change skills-25-upgrade, WU3a; spec skill-quality-gates) ===
// Thresholds ratified by the change design. Severity policy under the existing
// strict escalation (warnings count as errors): checks that must never block a
// strict run on the current catalog are reported as `info` advisories
// (desc-exclusion, skill-token-guidance), exactly like metadata/license hints.
const SKILL_BODY_LINE_BUDGET = 500;
const TIER0_TOKEN_BUDGET = 2048;
const SKILL_TOKEN_GUIDANCE = 5120;
const TIER0_CONTEXT_MD = "00-meta-skills/skill-loader/tier0-context.md";
const DESC_EXCLUSION_RE = /(do not use|don't use|not for|no usar|no para|not intended for|not meant for)/i;
const AUDIT_EXTENSION_RE = /\.(mjs|js|cjs|ts|py|sh|ps1|bat|cmd)$/i;
const estTokens = (text) => Math.ceil(String(text).length / 4);

/** Recursively collect auditable script files (by extension) under a directory. */
function walkAuditFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkAuditFiles(full, out);
    else if (entry.isFile() && AUDIT_EXTENSION_RE.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * script-audit: scans only <skill>/scripts/** and <skill>/bin/** by extension;
 * docs and references/ are fences, not code. `curl`, `eval(`/`new Function(`
 * and `child_process` are errors unless the skill frontmatter justifies them
 * with `allows-curl: <reason>` / `allows-script-exec: <reason>` (demoted to info).
 */
function auditScripts(file, front) {
  const issues = [];
  const skillDir = dirname(file);
  const allowsCurl = Boolean(getField(front, "allows-curl"));
  const allowsExec = Boolean(getField(front, "allows-script-exec"));
  for (const sub of ["scripts", "bin"]) {
    const dir = join(skillDir, sub);
    const stat = statSafe(dir);
    if (!stat || !stat.isDirectory()) continue;
    for (const scriptPath of walkAuditFiles(dir)) {
      let text;
      try { text = readFileSync(scriptPath, "utf8"); } catch { continue; }
      const rel = relative(process.cwd(), scriptPath);
      const findings = [];
      if (/\bcurl\b/.test(text)) findings.push({ pattern: "curl", allowed: allowsCurl });
      if (/\beval\s*\(/.test(text) || /new\s+Function\s*\(/.test(text)) findings.push({ pattern: "eval/Function", allowed: allowsExec });
      if (/\bchild_process\b/.test(text)) findings.push({ pattern: "child_process", allowed: allowsExec });
      for (const finding of findings) {
        issues.push({
          severity: finding.allowed ? "info" : "error",
          check: "script-audit",
          msg: `${rel} uses ${finding.pattern}${finding.allowed ? " (justified in the skill frontmatter)" : " — declare allows-curl/allows-script-exec with the reason"}`,
        });
      }
    }
  }
  return issues;
}

/** Inline (`[a, b]`) or block (`- a`) YAML list values -> trimmed string array. */
const parseListValue = parseList;

/**
 * requires-mcp: top-level declarations are rejected (the agentskills.io
 * frontmatter allows them only inside metadata); a metadata declaration needs
 * `metadata.mcp-fallback`; each declared server must be in mcp-manifest.json
 * and list this skill in `servers[].requiredBy`.
 */
function validateRequiresMcp(front, skillName, mcpServers) {
  const issues = [];
  if (/^requires-mcp:/m.test(front)) {
    issues.push({ severity: "error", check: "requires-mcp-top-level", msg: "requires-mcp must live inside metadata (agentskills.io frontmatter), not as a top-level field" });
  }
  const declared = parseListValue(getNestedField(front, "metadata", "requires-mcp"));
  if (declared.length === 0) return { issues, declared };
  if (!getNestedField(front, "metadata", "mcp-fallback")) {
    issues.push({ severity: "error", check: "requires-mcp-fallback-missing", msg: "metadata.requires-mcp declared without metadata.mcp-fallback (the degradation path must be documented)" });
  }
  for (const serverId of declared) {
    const requiredBy = mcpServers?.get(serverId);
    if (!requiredBy) {
      issues.push({ severity: "error", check: "requires-mcp-parity", msg: `server "${serverId}" is not in mcp-manifest.json` });
    } else if (!requiredBy.includes(skillName)) {
      issues.push({ severity: "error", check: "requires-mcp-parity", msg: `mcp-manifest.json server "${serverId}" does not list "${skillName}" in requiredBy` });
    }
  }
  return { issues, declared };
}

/** mcp-manifest.json -> Map<serverId, requiredBy[]>; null when absent; "invalid" when unparsable. */
function loadMcpManifest(root) {
  const manifestPath = join(root, "mcp-manifest.json");
  if (!existsSync(manifestPath)) return null;
  try {
    const servers = JSON.parse(readFileSync(manifestPath, "utf8"))?.servers;
    const map = new Map();
    if (Array.isArray(servers)) {
      for (const server of servers) {
        if (server && server.id) map.set(String(server.id), Array.isArray(server.requiredBy) ? server.requiredBy.map(String) : []);
      }
    } else if (servers && typeof servers === "object") {
      for (const [id, server] of Object.entries(servers)) {
        map.set(id, Array.isArray(server?.requiredBy) ? server.requiredBy.map(String) : []);
      }
    }
    return map;
  } catch {
    return "invalid";
  }
}

/** Bidirectional parity: manifest requiredBy entries must exist and declare the server. */
function checkMcpParity(mcpServers, catalogNames, declaredMcp) {
  const issues = [];
  for (const [serverId, requiredBy] of mcpServers) {
    for (const skillName of requiredBy) {
      if (!catalogNames.has(skillName)) {
        issues.push({ severity: "error", check: "requires-mcp-parity", msg: `mcp-manifest.json server "${serverId}" lists unknown skill "${skillName}" in requiredBy` });
      } else if (!(declaredMcp.get(skillName) ?? []).includes(serverId)) {
        issues.push({ severity: "error", check: "requires-mcp-parity", msg: `skill "${skillName}" is listed in requiredBy of "${serverId}" but does not declare metadata.requires-mcp: ["${serverId}"]` });
      }
    }
  }
  return issues;
}

/** Per-skill quality gates: body line budget, token guidance, description, scripts. */
function validateQualityGates(file, mcpServers) {
  const issues = [];
  let content;
  try { content = readFileSync(file, "utf8"); } catch { return { issues, name: null, mcp: [] }; }
  const parsed = parseFrontmatter(content);
  if (!parsed) return { issues, name: null, mcp: [] };
  const { front, body } = parsed;

  const bodyLines = body.replace(/\r?\n$/, "").split(/\r?\n/).length;
  if (bodyLines > SKILL_BODY_LINE_BUDGET) {
    issues.push({ severity: "warning", check: "skill-lines-budget", msg: `Body has ${bodyLines} lines > ${SKILL_BODY_LINE_BUDGET} budget (frontmatter excluded)` });
  }

  const tokens = estTokens(front + body);
  if (tokens > SKILL_TOKEN_GUIDANCE) {
    issues.push({ severity: "info", check: "skill-token-guidance", msg: `SKILL.md is ~${tokens} estimated tokens > ${SKILL_TOKEN_GUIDANCE} guidance — consider moving depth into references/` });
  }

  const desc = getField(front, "description");
  if (desc && !DESC_EXCLUSION_RE.test(desc.replace(/^["']|["']$/g, ""))) {
    issues.push({ severity: "info", check: "desc-exclusion", msg: "description has no exclusion clause (e.g. 'Do NOT use for...')" });
  }

  issues.push(...auditScripts(file, front));
  const name = getField(front, "name");
  const mcp = validateRequiresMcp(front, name, mcpServers);
  issues.push(...mcp.issues);
  return { issues, name, mcp: mcp.declared };
}

/**
 * Estimated Tier 0 context tokens: `tier0-context.md` when present, else the
 * TIER0_SKILLS set rebuilt with the loader formula (`## name\n description`).
 */
export function estimateTier0Tokens(root) {
  const contextPath = join(root, TIER0_CONTEXT_MD);
  if (existsSync(contextPath)) {
    const raw = readFileSync(contextPath, "utf8");
    const perSkill = [];
    const sections = raw.split(/^## /m).filter(Boolean);
    for (const sec of sections) {
      const [name, ...rest] = sec.split("\n");
      const trimmedName = name.trim();
      const body = rest.join("\n").trim();
      const tokens = estTokens(`## ${trimmedName}\n${body}`);
      perSkill.push({ name: trimmedName, tokens });
    }
    return { tokens: estTokens(raw), source: TIER0_CONTEXT_MD, perSkill };
  }
  const tier0 = readTier0Set(root);
  if (!tier0.ok || tier0.names.size === 0) return null;
  const descriptions = new Map();
  for (const rel of walkSkillPaths(root)) {
    let parsed;
    try { parsed = parseFrontmatter(readFileSync(join(root, rel), "utf8")); } catch { continue; }
    if (!parsed) continue;
    const name = getField(parsed.front, "name");
    if (name && !descriptions.has(name)) descriptions.set(name, getField(parsed.front, "description") || "");
  }
  const perSkill = [];
  for (const name of tier0.names) {
    if (descriptions.has(name)) {
      const desc = descriptions.get(name);
      perSkill.push({ name, tokens: estTokens(`## ${name}\n${desc}`) });
    }
  }
  const plainText = perSkill.map((s) => `## ${s.name}\n${descriptions.get(s.name)}`).join("\n\n");
  if (!plainText) return null;
  return { tokens: estTokens(plainText), source: "TIER0_SKILLS set", perSkill };
}

export function runTier0TokenCheck(root) {
  const issues = [];
  const tier0 = estimateTier0Tokens(root);
  if (tier0 && tier0.tokens > TIER0_TOKEN_BUDGET) {
    const countsMsg = tier0.perSkill && tier0.perSkill.length > 0
      ? `\nToken breakdown per Tier 0 skill:\n${tier0.perSkill.map((s) => `  - ${s.name}: ~${s.tokens} tokens`).join("\n")}`
      : "";
    const remediation = "\nActionable remediation: Demote candidate skills to Tier 1 on-demand (e.g., decision-gate, dod-checker) or shorten skill descriptions to bring Tier 0 context under 2048 tokens.";
    issues.push({
      severity: "warning",
      check: "tier0-token-budget",
      msg: `Tier 0 context is ~${tier0.tokens} estimated tokens > ${TIER0_TOKEN_BUDGET} budget (${tier0.source}).${countsMsg}${remediation}`,
    });
  }
  return issues;
}
export const checkTier0TokenBudget = runTier0TokenCheck;

// Prose totals (change design, WU3a): a declared catalog total that does not
// match the manifest is drift. Counts below PROSE_TOTAL_MIN are tier/wave
// numbers (e.g. "14 skills" Tier 0), not catalog totals.
const PROSE_TOTAL_MIN = 50;
const PROSE_COUNT_DOCS = [
  "SKILLS.md",
  "AGENTS.md",
  "README.md",
  "00-meta-skills/harness-map.md",
  "00-meta-skills/skill-loader/tier0-context.md",
  "gentle-ai-dsh/AGENTS.md",
  "gentle-ai-dsh/README.md",
  "gentle-ai-dsh/ISSUES.md",
];
const PROSE_COUNT_RE = /(?<![\d-])(\d{2,4})(?!\d)\s*(?:\*\*)?\s*skills/gi;

function runProseCountChecks(root, total) {
  const issues = [];
  for (const rel of PROSE_COUNT_DOCS) {
    const docPath = join(root, rel);
    if (!existsSync(docPath)) continue;
    const text = readFileSync(docPath, "utf8");
    const reported = new Set();
    for (const match of text.matchAll(PROSE_COUNT_RE)) {
      const declared = Number(match[1]);
      if (declared < PROSE_TOTAL_MIN || declared === total || reported.has(declared)) continue;
      reported.add(declared);
      issues.push({ severity: "error", check: "manifest-prose-count", msg: `${rel}: declares ${declared} skills but the manifest has ${total}` });
    }
  }
  return issues;
}

const MANIFEST_CHECK_NAMES = {
  "skill-missing-from-manifest": "manifest-skill-missing",
  "index-drift": "manifest-index-drift",
  "index-orphan-section": "manifest-index-orphan-section",
  "auto-invoke-unknown": "manifest-auto-invoke-unknown",
  "skills-index-missing": "manifest-skills-index-missing",
  "agents-index-missing": "manifest-agents-index-missing",
  "agents-table-missing": "manifest-agents-table-missing",
  "tier0-source-missing": "manifest-tier0-source-missing",
  "tier0-unknown": "manifest-tier0-unknown",
};
const mapManifestCheck = (code) => MANIFEST_CHECK_NAMES[code] ?? (code.startsWith("manifest-") ? code : `manifest-${code}`);

/** manifest-*: tree<->catalog.json, generated indexes, Auto-Invoke, prose totals. */
function runManifestChecks(root) {
  if (!isCatalogTarget(root)) {
    return [];
  }
  const issues = [];
  const result = checkCatalog(root);
  for (const issue of result.issues) {
    issues.push({ severity: "error", check: mapManifestCheck(issue.code), msg: `${issue.code}: ${issue.detail}` });
  }
  if (Number.isFinite(result.skills)) issues.push(...runProseCountChecks(root, result.skills));
  return issues;
}

// --check-deps (change design, WU3a): resolves `metadata.requires` entries
// (`bin:<name>`, `env:<NAME>`, `node:>=N`) with a best-effort fallback over
// `compatibility` ("Node 20+", "pnpm 9+"). Runs only under the flag; it never
// blocks a normal validation run.
const NODE_REQUIREMENT_RE = /Node(?:\.js)?\s+(\d+)\s*\+/i;
const PNPM_REQUIREMENT_RE = /pnpm\s+(\d+)\s*\+/i;

function findBinaryOnPath(name) {
  const extensions = process.platform === "win32" ? ["", ".cmd", ".exe", ".bat", ".ps1"] : [""];
  for (const dir of (process.env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    for (const ext of extensions) {
      const candidate = join(dir, name + ext);
      const stat = statSafe(candidate);
      if (stat && stat.isFile()) return candidate;
    }
  }
  return null;
}

function resolveDependency(dep) {
  if (dep.startsWith("bin:")) {
    const name = dep.slice(4);
    return findBinaryOnPath(name) ? null : `binary "${name}" not found on PATH`;
  }
  if (dep.startsWith("env:")) {
    const name = dep.slice(4);
    return process.env[name] ? null : `environment variable ${name} is not set`;
  }
  if (dep.startsWith("node:")) {
    const required = parseInt(dep.slice(5).replace(/^>=?\s*/, "").split(".")[0], 10);
    const actual = parseInt(process.versions.node.split(".")[0], 10);
    return Number.isFinite(required) && actual < required ? `node ${process.versions.node} does not satisfy ${dep.slice(5)}` : null;
  }
  if (dep.startsWith("pnpm:")) {
    const required = parseInt(dep.slice(5).replace(/^>=?\s*/, "").split(".")[0], 10);
    const match = (process.env.npm_config_user_agent || "").match(/pnpm\/(\d+)\./);
    if (!match || !Number.isFinite(required)) return null; // best effort: undetectable outside pnpm
    return Number(match[1]) >= required ? null : `pnpm ${match[1]} does not satisfy ${dep.slice(5)}`;
  }
  return null; // unknown namespace: best effort, never a false failure
}

function declaredDependencies(front) {
  const explicit = getNestedField(front, "metadata", "requires");
  if (explicit !== null) return parseListValue(explicit);
  const compatibility = getField(front, "compatibility") || "";
  const fallback = [];
  const node = compatibility.match(NODE_REQUIREMENT_RE);
  if (node) fallback.push(`node:>=${node[1]}`);
  const pnpm = compatibility.match(PNPM_REQUIREMENT_RE);
  if (pnpm) fallback.push(`pnpm:>=${pnpm[1]}`);
  return fallback;
}

function runCheckDeps(skillFiles) {
  const issues = [];
  for (const file of skillFiles) {
    let parsed;
    try { parsed = parseFrontmatter(readFileSync(file, "utf8")); } catch { continue; }
    if (!parsed) continue;
    const name = getField(parsed.front, "name") || basename(dirname(file));
    for (const dep of declaredDependencies(parsed.front)) {
      const cause = resolveDependency(dep);
      if (cause) issues.push({ severity: "error", check: "check-deps", msg: `skill "${name}" declares "${dep}": ${cause}` });
    }
  }
  return issues;
}

function printHelp() {
  console.log(`Skill Validator — agentskills.io compliance checker

Usage:
  node validate-skills.mjs [path] [--json] [--strict] [--skip-index-sync] [--check-deps] [--harness-check] [--quality-score] [--catalog-root]

Options:
  path                 Directory to scan (default: cwd)
  --json               Output JSON for CI
  --strict             Treat warnings as errors
  --skip-index-sync    Skip catalog checks against SKILLS.md, AGENTS.md, catalog.json, prose docs and the registry
  --check-deps         Resolve metadata.requires (bin:/env:/node:) with a compatibility fallback; exit 1 on unsatisfied deps
  --harness-check      Check 7-harness portability (UTF-16 description cap, OpenClaw 15k, OpenCode 51.2k, $ARGUMENTS/slash metadata)
  --quality-score      Compute NVIDIA SkillEvaluator Tier-1 Quality Score (0-100, >= 70 threshold)
  --catalog-root       Enforce catalog manifest and index checks on the target directory (default: auto-detected if target is REPO_ROOT)
  --help               Show this help

Quality gates (change skills-25-upgrade):
  skill-lines-budget   SKILL.md body > 500 lines -> warning (strict error)
  tier0-token-budget   Tier 0 context > ~2048 estimated tokens -> warning
  skill-token-guidance SKILL.md > ~5120 estimated tokens -> info guidance
  desc-exclusion       description without an exclusion clause -> info advisory
  script-audit         curl / eval / Function / child_process in <skill>/scripts|bin/** -> error
                       unless justified via frontmatter allows-curl / allows-script-exec
  requires-mcp-*       metadata.requires-mcp rules + mcp-manifest.json parity -> error
  manifest-*           catalog.json <-> tree/indexes/prose totals -> error (catalog root only; skipped on external targets or with --skip-index-sync)

Scope:
  Directories named gentle-ai-dsh (vendored addon bundle) and _shared (shared
  resources) are excluded from the walk; they are not part of the catalog.

Pnpm-only rule:
  'npm'/'npx' mentions are errors. A skill that must mention them documents
  the reason in frontmatter 'allows-npm: <reason>' (check demoted to info).

Exit codes:
  0  pass
  1  errors found
  2  invalid arguments
`);
}

function runIndexSyncChecks(catalogNames, skills, targetPath) {
  const issues = [];
  const skillsMdPath = join(targetPath, "SKILLS.md");
  const agentsMdPath = join(targetPath, "AGENTS.md");

  // Verify SKILLS.md exists
  if (!existsSync(skillsMdPath)) {
    issues.push({ severity: "error", check: "index-sync-skills-missing", msg: "SKILLS.md file not found in target path" });
    return issues;
  }
  // Verify AGENTS.md exists
  if (!existsSync(agentsMdPath)) {
    issues.push({ severity: "error", check: "index-sync-agents-missing", msg: "AGENTS.md file not found in target path" });
    return issues;
  }

  const skillsMdContent = readFileSync(skillsMdPath, "utf8");
  const agentsMdContent = readFileSync(agentsMdPath, "utf8");

  // Find all skill files
  const relativeSkillPaths = skills.map(f => relative(targetPath, f).replace(/\\/g, "/"));

  // Check 1: Every skill in the catalog must be in SKILLS.md
  for (const relPath of relativeSkillPaths) {
    const escaped = relPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped);
    if (!re.test(skillsMdContent)) {
      issues.push({ severity: "error", check: "index-sync-missing-skill", msg: `Skill ${relPath} is present in catalog but missing in SKILLS.md` });
    }
  }

  // Check 2: Every skill name in catalog must be in catalog.json (when present)
  const catalogJsonPath = join(targetPath, "catalog.json");
  if (existsSync(catalogJsonPath)) {
    try {
      const catalogData = JSON.parse(readFileSync(catalogJsonPath, "utf8"));
      const manifestNames = new Set((catalogData.skills || []).map(s => s.name));
      for (const name of catalogNames) {
        if (!manifestNames.has(name)) {
          issues.push({ severity: "error", check: "catalog-sync-missing-skill", msg: `Skill name "${name}" is present in catalog but missing in catalog.json` });
        }
      }
    } catch {
      issues.push({ severity: "error", check: "catalog-sync-invalid-json", msg: "catalog.json is unparseable" });
    }
  }

  // Check 3: Every SKILL.md link in SKILLS.md must exist in catalog (orphan check)
  const linkMatches = skillsMdContent.matchAll(/\[([^\]]*)\]\(([^)]+SKILL\.md)\)/g);
  for (const match of linkMatches) {
    const relLink = match[2];
    if (relLink.startsWith("http")) continue;
    const resolvedPath = resolve(targetPath, relLink);
    if (!existsSync(resolvedPath)) {
      issues.push({ severity: "error", check: "index-sync-orphan", msg: `SKILLS.md references orphan skill link: ${relLink}` });
    }
  }

  return issues;
}

/**
 * Skills excluded from the registry index (skill-registry-protocol):
 * _shared, skill-registry and sdd-*.
 */
function isRegistryExcluded(name) {
  return name === "_shared" || name === "skill-registry" || name.startsWith("sdd-");
}

/**
 * Parse SKILLS.md into a Map of skill name → relative SKILL.md path.
 * Rows look like: | skill-name | [00-meta-skills/foo/SKILL.md](...) | ...
 */
function parseSkillsMdEntries(content) {
  const entries = new Map();
  const rows = content.matchAll(/^\|\s*([a-z0-9-]+)\s*\| \[([^\]]+SKILL\.md)\]/gm);
  for (const m of rows) {
    entries.set(m[1], m[2].trim().replace(/\\/g, "/"));
  }
  return entries;
}

/**
 * Parse .atl/skill-registry.md into a Map of skill name → relative SKILL.md path.
 * Rows look like: | `skill-name` | <description> | `scope` | `00-meta-skills/foo/SKILL.md` |
 * (legacy 3-column rows without scope are also accepted).
 */
function parseRegistryEntries(content) {
  const entries = new Map();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const nameMatch = trimmed.match(/^\|\s*`([a-z0-9-]+)`\s*\|/);
    if (!nameMatch) continue;
    const pathMatches = [...trimmed.matchAll(/`([^`]+SKILL\.md)`/g)];
    if (pathMatches.length === 0) continue;
    const path = pathMatches[pathMatches.length - 1][1].trim().replace(/\\/g, "/");
    entries.set(nameMatch[1], path);
  }
  return entries;
}

/**
 * Consistency check SKILLS.md ↔ .atl/skill-registry.md (skill-registry-protocol).
 * Both indexes must agree on name and path per skill. Skills excluded from the
 * registry (_shared, skill-registry, sdd-*) are not expected in the registry.
 */
function runRegistryConsistencyCheck(skills, targetPath) {
  const issues = [];
  const skillsMdPath = join(targetPath, "SKILLS.md");
  const registryPath = join(targetPath, ".atl", "skill-registry.md");

  if (!existsSync(registryPath)) {
    issues.push({ severity: "error", check: "registry-missing", msg: ".atl/skill-registry.md not found in target path" });
    return issues;
  }

  if (!existsSync(skillsMdPath)) return issues;
  const skillsMdEntries = parseSkillsMdEntries(readFileSync(skillsMdPath, "utf8"));
  const registryEntries = parseRegistryEntries(readFileSync(registryPath, "utf8"));
  const deprecatedNames = new Set();
  for (const skillFile of skills) {
    try {
      const parsed = parseFrontmatter(readFileSync(skillFile, "utf8"));
      if (!parsed) continue;
      const skillName = (getField(parsed.front, "name") || basename(dirname(skillFile))).replace(/^["']|["']$/g, "");
      const isDep =
        getField(parsed.front, "deprecated") === "true" ||
        getNestedField(parsed.front, "metadata", "deprecated") === "true";
      if (isDep && skillName) deprecatedNames.add(skillName);
    } catch {}
  }

  const ABSOLUTE_PATH_RE = /^[A-Za-z]:[\\/]|^\\\\|^\/(?:home|Users)/i;

  // 1. Every registry entry must exist in SKILLS.md with the same path and be repo-relative.
  for (const [name, path] of registryEntries) {
    if (ABSOLUTE_PATH_RE.test(path)) {
      issues.push({
        severity: "error",
        check: "registry-entry-absolute-path",
        msg: `Registry entry "${name}" contains absolute path "${path}"; all paths in .atl/skill-registry.md must be repo-relative`,
      });
    }
    const skillsPath = skillsMdEntries.get(name);
    if (skillsPath === undefined) {
      issues.push({ severity: "error", check: "registry-entry-missing-in-skills", msg: `Registry entry "${name}" is missing in SKILLS.md` });
    } else if (skillsPath !== path) {
      issues.push({ severity: "error", check: "registry-entry-path-mismatch", msg: `Registry path for "${name}" (${path}) does not match SKILLS.md (${skillsPath})` });
    }
  }

  // 2. Every non-excluded active skill in SKILLS.md must exist in the registry.
  for (const [name, path] of skillsMdEntries) {
    if (isRegistryExcluded(name) || deprecatedNames.has(name)) continue;
    const registryPath2 = registryEntries.get(name);
    if (registryPath2 === undefined) {
      issues.push({ severity: "error", check: "registry-entry-missing", msg: `Skill "${name}" is in SKILLS.md but missing in .atl/skill-registry.md` });
    } else if (registryPath2 !== path) {
      issues.push({ severity: "error", check: "registry-entry-path-mismatch", msg: `SKILLS.md path for "${name}" (${path}) does not match registry (${registryPath2})` });
    }
  }

  return issues;
}

const DESC_WHEN_RE = /(when|use|if|trigger|úsala|usala|cuando usar)/i;
const CLAUDE_PLACEHOLDER_RE = /\$ARGUMENTS\b|\$\{CLAUDE_SKILL_DIR\}/;

/**
 * Portable 7-harness compatibility check inspired by NVIDIA SkillEvaluator harness-check
 * (claude-code, codex, copilot-cli, hermes, openclaw, opencode, antigravity).
 */
export function runHarnessCheck(file, content, parsed) {
  const issues = [];
  if (!parsed) {
    return { issues, compatible: false };
  }
  const { front, body } = parsed;
  const desc = (getField(front, "description") || "").replace(/^["']|["']$/g, "");
  // UTF-16 code units check (Copilot CLI / Codex drop > 1024)
  if (desc.length > 1024) {
    issues.push({
      severity: "error",
      check: "harness-desc-utf16",
      msg: `description UTF-16 length (${desc.length}) exceeds 1024-unit Copilot/Codex cap`,
    });
  }
  if (CLAUDE_PLACEHOLDER_RE.test(body)) {
    issues.push({
      severity: "info",
      check: "harness-claude-placeholder",
      msg: "Contains $ARGUMENTS or ${CLAUDE_SKILL_DIR} placeholder (not natively substituted in Codex/Hermes/Antigravity)",
    });
  }
  const argHint = getField(front, "argument-hint");
  const disableModel = getField(front, "disable-model-invocation");
  if (argHint || disableModel === "true") {
    issues.push({
      severity: "info",
      check: "harness-slash-metadata",
      msg: "Declares slash-invocation frontmatter (argument-hint / disable-model-invocation) optimized for Claude Code",
    });
  }
  let openclawTruncated = false;
  if (content.length > 15000) {
    openclawTruncated = true;
    issues.push({
      severity: "info",
      check: "harness-openclaw-size",
      msg: `SKILL.md is ${content.length} chars (> 15,000 char OpenClaw truncation threshold)`,
    });
  }
  const byteLen = Buffer.byteLength(content, "utf8");
  const totalLines = content.split(/\r?\n/).length;
  if (byteLen > 51200 || totalLines > 2000) {
    issues.push({
      severity: "warning",
      check: "harness-opencode-size",
      msg: `SKILL.md (${byteLen} bytes, ${totalLines} lines) exceeds OpenCode 51,200-byte or 2,000-line ceiling`,
    });
  }
  try {
    if (lstatSync(file).isSymbolicLink()) {
      issues.push({
        severity: "info",
        check: "harness-symlink",
        msg: "SKILL.md is a symlink (ignored by Codex/Hermes/OpenClaw)",
      });
    }
  } catch {}
  const compatible = !issues.some((i) => i.severity === "error" || i.severity === "warning");
  return { issues, compatible, openclawTruncated };
}

/**
 * Static Lint & Structure Score (Tier-1, non-empirical, 0-100, >= 70 threshold):
 * 0.35 * Correctness + 0.25 * Discoverability + 0.25 * Reliability + 0.15 * Efficiency.
 * Measures YAML/frontmatter/tooling hygiene only — NOT live LLM task lift.
 */
export function computeSkillQualityScore(file, content, parsed, existingIssues = []) {
  const front = parsed?.front || "";
  const body = parsed?.body || "";
  const name = (getField(front, "name") || basename(dirname(file))).replace(/^["']|["']$/g, "");
  const desc = (getField(front, "description") || "").replace(/^["']|["']$/g, "");
  const isDeprecated =
    getField(front, "deprecated") === "true" ||
    getNestedField(front, "metadata", "deprecated") === "true";

  let correctness = 100;
  for (const iss of existingIssues) {
    if (iss.severity === "error") correctness -= 25;
    else if (iss.severity === "warning") correctness -= 10;
  }
  correctness = Math.max(0, Math.min(100, correctness));

  let discoverability = 100;
  const hasWhenIssue = existingIssues.some((i) => i.check === "desc-when");
  if (!desc || hasWhenIssue || (!isDeprecated && /[A-Za-z]/.test(desc) && !DESC_WHEN_RE.test(desc))) {
    discoverability -= 15;
  }
  if (!isDeprecated) {
    if (!desc || !DESC_EXCLUSION_RE.test(desc)) discoverability -= 10;
    const triggers = parseTriggers(front);
    if (!triggers || triggers.length === 0) discoverability -= 15;
  }
  discoverability = Math.max(0, Math.min(100, discoverability));

  let reliability = 100;
  const allowedTools = getField(front, "allowed-tools");
  if (!allowedTools) {
    reliability -= 20;
  } else {
    const cleanedTools = allowedTools.trim().replace(/^\[|\]$/g, "");
    const toolTokens = [];
    const toolRe = /([A-Za-z][A-Za-z0-9_-]*(?:\([^)]*\))?)/g;
    let tm;
    while ((tm = toolRe.exec(cleanedTools)) !== null) toolTokens.push(tm[1].trim());
    if (toolTokens.some((tok) => tok === "Bash" || /^Bash\(\s*\*\s*\)$/i.test(tok))) {
      reliability -= 20;
    }
  }
  const semver = (
    getField(front, "version") ||
    getNestedField(front, "metadata", "version") ||
    ""
  ).replace(/^["']|["']$/g, "");
  if (!/^\d+\.\d+\.\d+$/.test(semver)) reliability -= 15;
  if (existingIssues.some((i) => i.check === "script-audit" && i.severity === "error")) {
    reliability -= 10;
  }
  reliability = Math.max(0, Math.min(100, reliability));

  let efficiency = 100;
  const bodyLines = body ? body.replace(/\r?\n$/, "").split(/\r?\n/).length : 0;
  const tokens = estTokens(front + body);
  if (bodyLines > SKILL_BODY_LINE_BUDGET) efficiency -= 20;
  if (tokens > SKILL_TOKEN_GUIDANCE) efficiency -= 10;
  if (tokens > 3500 && !existsSync(join(dirname(file), "references"))) efficiency -= 10;
  efficiency = Math.max(0, Math.min(100, efficiency));

  const overall = Math.round((0.35 * correctness + 0.25 * discoverability + 0.25 * reliability + 0.15 * efficiency) * 10) / 10;
  return {
    name,
    deprecated: isDeprecated,
    correctness,
    discoverability,
    reliability,
    efficiency,
    overall,
    passed: overall >= 70,
  };
}

if (isCliEntry) {
const skills = walkSkills(targetPath);

function countIssues(issues) {
  for (const issue of issues) {
    if (issue.severity === "error") totalErrors++;
    else if (issue.severity === "warning") totalWarnings++;
    else totalInfo++;
  }
}

// First pass: collect all skill names so redirect targets can be validated
// against the catalog. Done before any per-skill validation so redirects
// can point forward to skills defined later in the walk.
const catalogNames = new Set();
for (const file of skills) {
  try {
    const content = readFileSync(file, "utf8");
    const parsed = parseFrontmatter(content);
    if (parsed) {
      const n = getField(parsed.front, "name");
      if (n) catalogNames.add(n);
    }
  } catch {}
}

const mcpServers = loadMcpManifest(targetPath);
const declaredMcp = new Map(); // skill name -> declared server ids (MCP parity)
const qualityScores = [];
let harnessCompatibleCount = 0;
const openclawTruncated = [];

for (const file of skills) {
  const rel = relative(process.cwd(), file);
  const issues = validate(file, catalogNames);
  const gates = validateQualityGates(file, mcpServers === "invalid" ? null : mcpServers);
  issues.push(...gates.issues);
  if (gates.name && gates.mcp.length > 0) declaredMcp.set(gates.name, gates.mcp);

  let qEntry = null;
  if (harnessCheck || qualityScore) {
    let rawContent = "";
    let parsedDoc = null;
    try {
      rawContent = readFileSync(file, "utf8");
      parsedDoc = parseFrontmatter(rawContent);
    } catch {}
    if (harnessCheck) {
      const hRes = runHarnessCheck(file, rawContent, parsedDoc);
      issues.push(...hRes.issues);
      if (hRes.compatible) harnessCompatibleCount++;
      if (hRes.openclawTruncated) openclawTruncated.push(rel);
    }
    if (qualityScore) {
      qEntry = computeSkillQualityScore(file, rawContent, parsedDoc, issues);
      if (strictMode && !qEntry.deprecated && !qEntry.passed) {
        issues.push({
          severity: "error",
          check: "quality-score-threshold",
          msg: `Quality score ${qEntry.overall}/100 is below the 70/100 NVIDIA Tier-1 threshold`,
        });
      }
      qualityScores.push(qEntry);
    }
  }

  countIssues(issues);
  results.push(qEntry ? { file: rel, qualityScore: qEntry, issues } : { file: rel, issues });
}

// --prompt-audit: detect stale versions, hardcoded local paths, registry bloat, and shouting density.
function stripFencedBlocks(text) {
  return String(text || "").replace(/```[\s\S]*?```/g, "");
}

function runPromptAudit(rootPath, skillFiles) {
  const issues = [];
  const LOCAL_USER_PATH_RE = /(?:[A-Za-z]:\\Users\\(?!<)[A-Za-z0-9._-]+|C:\\trabajos|\/Users\/(?!<)[A-Za-z0-9._-]+)/i;
  const STALE_VERSION_RE = /\b(?:Gentle-AI\s+5\.0\.0|gentle-ai\s+2\.5\.0)\b/i;
  const SHOUT_RE = /\b(?:MUST|NEVER|CRITICAL|FORBIDDEN|MANDATORY|OBLIGATORIO|NO NEGOCIABLE)\b/g;
  const SECURITY_EXEMPT = new Set(["prompt-shield", "skill-spector", "ai-safety-agent-guard"]);

  const checkDoc = (absFile, relLabel, { checkShouts = true } = {}) => {
    if (!existsSync(absFile)) return;
    let raw = "";
    try { raw = readFileSync(absFile, "utf8"); } catch { return; }
    const parsed = parseFrontmatter(raw);
    const isDeprecated =
      parsed &&
      (getField(parsed.front, "deprecated") === "true" ||
        getNestedField(parsed.front, "metadata", "deprecated") === "true");
    if (isDeprecated) return;
    const skillName = (parsed && getField(parsed.front, "name")) || basename(dirname(absFile));
    const prose = stripFencedBlocks(raw);
    if (LOCAL_USER_PATH_RE.test(prose)) {
      const m = prose.match(LOCAL_USER_PATH_RE);
      issues.push({
        file: relLabel,
        severity: "error",
        check: "prompt-audit-local-path",
        msg: `Hardcoded local user path found ("${m[0]}"); use repo-relative or placeholder paths`,
      });
    }
    if (STALE_VERSION_RE.test(prose)) {
      const m = prose.match(STALE_VERSION_RE);
      issues.push({
        file: relLabel,
        severity: "warning",
        check: "prompt-audit-version-drift",
        msg: `Stale version reference "${m[0]}" found; align to Gentle-AI 5.3.0`,
      });
    }
    if (checkShouts && !SECURITY_EXEMPT.has(skillName)) {
      const shouts = prose.match(SHOUT_RE) || [];
      if (shouts.length >= 15) {
        issues.push({
          file: relLabel,
          severity: "info",
          check: "prompt-audit-shouting-density",
          msg: `High shouting-imperative density (${shouts.length} ALL-CAPS imperatives); consider calmer phrasing or deterministic gates`,
        });
      }
    }
  };

  checkDoc(join(rootPath, "AGENTS.md"), "AGENTS.md");
  for (const name of ["bootstrap-kernel-full.md", "bootstrap-kernel-minimal.md", "bootstrap-kernel-small.md"]) {
    checkDoc(join(rootPath, "_shared", name), `_shared/${name}`);
  }
  const regPath = join(rootPath, ".atl", "skill-registry.md");
  if (existsSync(regPath)) {
    try {
      const regText = readFileSync(regPath, "utf8");
      const tok = estTokens(regText);
      if (tok > 15000) {
        issues.push({
          file: ".atl/skill-registry.md",
          severity: "info",
          check: "prompt-audit-registry-weight",
          msg: `Registry is ~${tok} est. tokens (>15k advisory); resolve skills via skill-router.mjs instead of loading full registry`,
        });
      }
    } catch {}
  }
  for (const sf of skillFiles) {
    checkDoc(sf, relative(rootPath, sf).replace(/\\/g, "/"));
  }
  return issues;
}

if (promptAudit) {
  const paIssues = runPromptAudit(targetPath, skills);
  const byFile = new Map();
  for (const iss of paIssues) {
    const key = iss.file;
    if (!byFile.has(key)) byFile.set(key, []);
    byFile.get(key).push({ severity: iss.severity, check: iss.check, msg: iss.msg });
  }
  for (const [f, list] of byFile) {
    countIssues(list);
    results.push({ file: `prompt-audit: ${f}`, issues: list });
  }
}

// Tier 0 token budget: catalog-level advisory (warning; strict escalates it).
const tier0Issues = runTier0TokenCheck(targetPath);
if (tier0Issues.length > 0) {
  countIssues(tier0Issues);
  results.push({ file: `Tier 0 context (${TIER0_CONTEXT_MD})`, issues: tier0Issues });
}

// MCP manifest parity: mcp-manifest.json is born in WU5b; absent means clean.
if (mcpServers === "invalid") {
  const invalidIssue = { severity: "error", check: "requires-mcp-parity", msg: "mcp-manifest.json exists but is not valid JSON" };
  countIssues([invalidIssue]);
  results.push({ file: "mcp-manifest.json", issues: [invalidIssue] });
} else if (mcpServers) {
  const parityIssues = checkMcpParity(mcpServers, catalogNames, declaredMcp);
  if (parityIssues.length > 0) {
    countIssues(parityIssues);
    results.push({ file: "mcp-manifest.json", issues: parityIssues });
  }
}

// --check-deps never runs outside the flag (design WU3a).
if (checkDeps) {
  const depIssues = runCheckDeps(skills);
  if (depIssues.length > 0) {
    countIssues(depIssues);
    results.push({ file: "dependency check (--check-deps)", issues: depIssues });
  }
}

if (!skipIndexSync && !statSync(targetPath).isFile()) {
  const syncIssues = runIndexSyncChecks(catalogNames, skills, targetPath);
  if (syncIssues.length > 0) {
    countIssues(syncIssues);
    results.push({ file: "SKILLS.md / AGENTS.md", issues: syncIssues });
  }

  // Consistency check SKILLS.md ↔ .atl/skill-registry.md (skill-registry-protocol)
  const registryIssues = runRegistryConsistencyCheck(skills, targetPath);
  if (registryIssues.length > 0) {
    countIssues(registryIssues);
    results.push({ file: "SKILLS.md / .atl/skill-registry.md", issues: registryIssues });
  }

  // manifest-*: catalog.json ↔ tree/indexes/prose docs (change skills-25-upgrade, WU3a).
  const manifestIssues = runManifestChecks(targetPath);
  if (manifestIssues.length > 0) {
    countIssues(manifestIssues);
    results.push({ file: "catalog.json / indexes / prose counts", issues: manifestIssues });
  }
}

const effectiveErrors = strictMode ? totalErrors + totalWarnings : totalErrors;
const activeQualityScores = qualityScores.filter((q) => !q.deprecated);
const qualitySummary = qualityScore && qualityScores.length > 0
  ? {
      averageScore: Number((qualityScores.reduce((acc, q) => acc + q.overall, 0) / qualityScores.length).toFixed(1)),
      minScore: Math.min(...qualityScores.map((q) => q.overall)),
      maxScore: Math.max(...qualityScores.map((q) => q.overall)),
      activeAverageScore: activeQualityScores.length > 0
        ? Number((activeQualityScores.reduce((acc, q) => acc + q.overall, 0) / activeQualityScores.length).toFixed(1))
        : 0,
      activeMinScore: activeQualityScores.length > 0 ? Math.min(...activeQualityScores.map((q) => q.overall)) : 0,
      deprecatedCount: qualityScores.length - activeQualityScores.length,
      passedCount: qualityScores.filter((q) => q.passed).length,
      totalSkills: qualityScores.length,
      below70: qualityScores.filter((q) => !q.passed).map((q) => ({ name: q.name, overall: q.overall })),
    }
  : null;
const harnessSummary = harnessCheck
  ? {
      compatibleCount: harnessCompatibleCount,
      totalSkills: skills.length,
      openclawTruncatedCount: openclawTruncated.length,
      openclawTruncated,
    }
  : null;

if (jsonOutput) {
  const jsonPayload = { errors: totalErrors, warnings: totalWarnings, info: totalInfo, results };
  if (qualitySummary) jsonPayload.qualitySummary = qualitySummary;
  if (harnessSummary) jsonPayload.harnessSummary = harnessSummary;
  console.log(JSON.stringify(jsonPayload, null, 2));
} else {
  // A file "passes" when it has no error/warning; info-only advisories do not
  // break the pass count (they are hints, not gate failures).
  const blocking = (r) => r.issues.some((i) => i.severity !== "info");
  const ok = results.filter((r) => !blocking(r));
  const bad = results.filter((r) => blocking(r));
  console.log(`\n📋 Skill Validator — ${skills.length} SKILL.md files scanned\n`);
  for (const r of results) {
    if (r.issues.length === 0) {
      if (verbose) console.log(`  ✅ ${r.file}`);
    } else if (!blocking(r)) {
      if (verbose) {
        console.log(`  🔵 ${r.file}`);
        for (const i of r.issues) {
          console.log(`     🔵 [${i.check}] ${i.msg}`);
        }
      }
    } else {
      console.log(`  ❌ ${r.file}`);
      for (const i of r.issues) {
        const icon = i.severity === "error" ? "🔴" : i.severity === "warning" ? "🟡" : "🔵";
        console.log(`     ${icon} [${i.check}] ${i.msg}`);
      }
    }
  }
  console.log(`\n📊 Summary: ${ok.length} pass · ${bad.length} with issues`);
  console.log(`   ${totalErrors} errors · ${totalWarnings} warnings · ${totalInfo} info${!verbose && totalInfo > 0 ? " (pass --verbose to list)" : ""}`);
  if (strictMode) console.log("   (strict mode: warnings counted as errors)");
  if (qualitySummary || harnessSummary) {
    const parts = [];
    if (qualitySummary) {
      const avg = qualitySummary.deprecatedCount > 0 ? qualitySummary.activeAverageScore : qualitySummary.averageScore;
      const min = qualitySummary.deprecatedCount > 0 ? qualitySummary.activeMinScore : qualitySummary.minScore;
      parts.push(`Lint Score: active avg ${avg}/100 (min ${min}, ${qualitySummary.passedCount}/${qualitySummary.totalSkills} >= 70 threshold, ${qualitySummary.deprecatedCount} deprecated)`);
    }
    if (harnessSummary) {
      parts.push(
        `Harness compatibility: ${harnessSummary.compatibleCount}/${harnessSummary.totalSkills} load cleanly across all 7 harnesses (OpenClaw >15k chars: ${harnessSummary.openclawTruncatedCount})`
      );
    }
    console.log(`📊 Static Lint & Structure Score (Tier-1, non-empirical) · ${parts.join(" · ")}`);
  }
}

process.exitCode = effectiveErrors > 0 ? 1 : 0;
}
