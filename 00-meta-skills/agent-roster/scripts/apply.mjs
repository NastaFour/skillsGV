#!/usr/bin/env node
/**
 * apply.mjs — Per-runtime generator for the portable agent roster.
 *
 * One declarative source of truth (_shared/agent-roster/roster.json +
 * profiles.json) feeds every runtime adapter. This script never writes
 * anything without --apply; the default is a dry-run plan.
 *
 * Usage:
 *   node apply.mjs --runtime opencode    [--config <path>] [--profiles <path>] [--roster <path>] [--dry-run|--apply] [--json]
 *   node apply.mjs --runtime dsh         [--profiles <path>] [--roster <path>] [--dry-run|--apply] [--json]
 *   node apply.mjs --runtime claude-code [--config <agents-dir>] [--profiles <path>] [--roster <path>] [--dry-run|--apply] [--json]
 *   node apply.mjs --runtime list
 *   node apply.mjs --runtime opencode --apply --config "<temp-copy>"   # test-only rule
 *
 * Custom providers (declared in profiles.json under "providers"): the opencode
 * adapter merges a surgical `"<id>": { options: { baseURL, apiKey: "{env:VAR}" },
 * models: {…} }` entry into the config's `"provider"` block (creating the
 * section when absent, timestamped backup first, no write when in sync). The
 * key NEVER appears in clear text: the config stores the `{env:VAR}` literal.
 * dsh has no provider block: it reports the limitation without failing.
 *
 * Overrides (internal, used by set-models.mjs):
 *   --override '{"strong":"provider/model","flash":"provider/model","overrides":{"frontend-builder":"..."}}'
 *   --profiles <path>   profiles.json override for tests/fixtures
 *   --roster <path>     roster.json override for tests/fixtures
 *
 * Exit codes: 0 = ok, 2 = invalid arguments.
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = resolve(__dirname, "..");
const CATALOG_ROOT = resolve(SKILL_DIR, "../..");
const ROSTER_PATH = join(CATALOG_ROOT, "_shared", "agent-roster", "roster.json");
const PROFILES_PATH = join(CATALOG_ROOT, "_shared", "agent-roster", "profiles.json");
const DSH_PRESET_PATH = join(CATALOG_ROOT, "gentle-ai-dsh", "preset", "agent.cordis.yml");
const CANONICAL_ROUTING_PATH = join(
  CATALOG_ROOT,
  "00-meta-skills",
  "agent-roster",
  "preset",
  "roster.routing.json"
);
const DSH_ROUTING_PATH = join(CATALOG_ROOT, "gentle-ai-dsh", "preset", "roster.routing.json");

const DEFAULT_OPENCODE_CONFIG = join(
  homedir(),
  ".config",
  "opencode",
  "opencode.json"
);

function defaultClaudeAgentsDir() {
  const localDir = join(process.cwd(), ".claude", "agents");
  if (existsSync(localDir)) return localDir;
  return join(homedir(), ".claude", "agents");
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    runtime: "list",
    config: null,
    profilesPath: null,
    rosterPath: null,
    dryRun: false,
    apply: false,
    json: false,
    override: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--runtime") { const v = argv[++i]; if (!v) { console.error("--runtime requires a value"); process.exit(2); } opts.runtime = v; }
    else if (a === "--config") { const v = argv[++i]; if (!v) { console.error("--config requires a path"); process.exit(2); } opts.config = resolve(v); }
    else if (a === "--profiles") { const v = argv[++i]; if (!v) { console.error("--profiles requires a path"); process.exit(2); } opts.profilesPath = resolve(v); }
    else if (a === "--roster") { const v = argv[++i]; if (!v) { console.error("--roster requires a path"); process.exit(2); } opts.rosterPath = resolve(v); }
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--apply") opts.apply = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--override") opts.override = argv[++i];
    else if (a === "--help" || a === "-h") {
      printHelp();
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  if (!["opencode", "dsh", "claude-code", "list"].includes(opts.runtime)) {
    console.error(`--runtime must be one of: opencode, dsh, claude-code, list (got "${opts.runtime}")`);
    process.exit(2);
  }
  if (!opts.dryRun && !opts.apply) opts.dryRun = true; // never write without --apply
  return opts;
}

function printHelp() {
  console.log(`apply.mjs — per-runtime generator for the agent roster

Usage:
  node apply.mjs --runtime <opencode|dsh|claude-code|list> [options]

Options:
  --runtime <id>   opencode | dsh | claude-code | list (default: list)
  --config <path>  Target config file (opencode.json) or agents dir (.claude/agents)
  --profiles <p>   profiles.json override (custom providers & overrides live there)
  --roster <p>     roster.json override for tests/fixtures
  --dry-run        Print the plan without writing (DEFAULT)
  --apply          Write changes (timestamped backup first)
  --json           Emit the computed patch as JSON (opencode/dsh/claude-code)
  --override <j>   Internal: inline {"strong","flash","frontend","overrides"} for set-models.mjs

Rules:
  - Never writes without --apply; dry-run is the default.
  - Custom providers store only the "{env:VAR}" literal in the config; the key
    is never persisted in clear text.
  - Test-only rule: do NOT --apply against the real global opencode.json;
    functional tests must use a temp copy via --config.
`);
}

function readUtf8(p) {
  const buf = readFileSync(p);
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString("utf8");
  }
  return buf.toString("utf8");
}

function loadJson(p) {
  try {
    return JSON.parse(readUtf8(p));
  } catch {
    return null;
  }
}

function backupStamp() {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
    `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}` +
    `-${p(d.getMilliseconds(), 3)}`
  );
}

// ---------------------------------------------------------------------------
// Roster / profile resolution
// ---------------------------------------------------------------------------

import { normalizeTier } from "../../../_shared/agent-roster/normalize-tier.mjs";
export { normalizeTier };

function resolveProfile(profiles, override, profilesPath = PROFILES_PATH) {
  if (override) {
    let o = null;
    try {
      o = JSON.parse(override);
    } catch {
      console.error(`--override is not valid JSON: ${override}`);
      process.exit(2);
    }
    const strong = o["sdd-strong"] || o.strong;
    const flash = o.flash || o["sdd-cheap"] || o.cheap;
    const mid = o["sdd-mid"] || o.mid || flash;
    const cheap = o["sdd-cheap"] || o.cheap || flash;
    if (typeof strong !== "string" || (typeof flash !== "string" && typeof cheap !== "string")) {
      console.error("--override must include strong and flash/mid/cheap models");
      process.exit(2);
    }
    return {
      name: "(override)",
      strong,
      mid,
      cheap: cheap || flash,
      flash: flash || cheap,
      frontend: typeof o.frontend === "string" ? o.frontend : null,
      overrides: o.overrides && typeof o.overrides === "object" && !Array.isArray(o.overrides) ? o.overrides : {},
      "sdd-strong": strong,
      "sdd-mid": mid,
      "sdd-cheap": cheap || flash,
    };
  }
  if (!profiles || !profiles.profiles || typeof profiles.current !== "string") {
    console.error(`profiles.json is malformed or missing: ${profilesPath}`);
    process.exit(2);
  }
  const current = profiles.profiles[profiles.current];
  if (!current) {
    console.error(`profiles.json: profile "${profiles.current}" is missing or malformed`);
    process.exit(2);
  }
  const strong = current["sdd-strong"] || current.strong;
  const flash = current.flash || current["sdd-cheap"] || current.cheap;
  const mid = current["sdd-mid"] || current.mid || flash;
  const cheap = current["sdd-cheap"] || current.cheap || flash;
  if (typeof strong !== "string" || (typeof flash !== "string" && typeof cheap !== "string")) {
    console.error(`profiles.json: profile "${profiles.current}" is missing or malformed`);
    process.exit(2);
  }
  const topOverrides = profiles.overrides && typeof profiles.overrides === "object" && !Array.isArray(profiles.overrides) ? profiles.overrides : {};
  const profileOverrides = current.overrides && typeof current.overrides === "object" && !Array.isArray(current.overrides) ? current.overrides : {};
  return {
    name: profiles.current,
    strong,
    mid,
    cheap: cheap || flash,
    flash: flash || cheap,
    frontend: typeof current.frontend === "string" ? current.frontend : null,
    overrides: { ...topOverrides, ...profileOverrides },
    "sdd-strong": strong,
    "sdd-mid": mid,
    "sdd-cheap": cheap || flash,
  };
}

function desiredModelFor(agent, profile) {
  if (profile.overrides && typeof profile.overrides[agent.name] === "string" && profile.overrides[agent.name].trim()) {
    return profile.overrides[agent.name];
  }
  const norm = normalizeTier(agent.tier);
  if (norm === "frontend" || agent.group === "frontend") return profile.frontend || profile["sdd-strong"] || profile.strong;
  if (norm === "strong") return profile["sdd-strong"] || profile.strong;
  if (norm === "mid") return profile["sdd-mid"] || profile.mid || profile["sdd-cheap"] || profile.flash || profile.cheap;
  if (norm === "cheap") return profile["sdd-cheap"] || profile.cheap || profile.flash || profile["sdd-mid"] || profile.mid;
  // Never silently downgrade unknown/specialized tiers to cheap: default safely to strong.
  return profile["sdd-strong"] || profile.strong;
}

function splitProviderModel(full) {
  const i = full.indexOf("/");
  if (i === -1) return { provider: null, model: full };
  return { provider: full.slice(0, i), model: full.slice(i + 1) };
}

// ---------------------------------------------------------------------------
// OpenCode adapter (surgical text merge of agent.<name>.model)
// ---------------------------------------------------------------------------

/**
 * Find the byte range of the JSON object opened by `{` at openIdx.
 * Returns { open, close } or null when unbalanced.
 */
function findObjectRange(text, openIdx) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") { inBlockComment = false; i++; }
      continue;
    }
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === "/" && next === "/") { inLineComment = true; i++; continue; }
    if (ch === "/" && next === "*") { inBlockComment = true; i++; continue; }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return { open: openIdx, close: i };
    }
  }
  return null;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Leading whitespace of the line containing `index` (empty for compact,
 * single-line configs). Never returns non-whitespace characters, unlike a raw
 * slice from the previous newline.
 */
function lineIndentAt(text, index) {
  const lineStart = text.lastIndexOf("\n", index - 1) + 1;
  return (text.slice(lineStart, index).match(/^[ \t]*/) || [""])[0];
}

/**
 * Index of the root object's opening brace, skipping leading whitespace and
 * JSONC comments (line and block comments). Returns -1 when the first
 * significant character is not `{` — never guess: a brace inside a leading
 * comment used to be mistaken for the root and the provider block was then
 * injected into the comment.
 */
function findRootObjectOpen(text) {
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i++;
    } else if (ch === "/" && text[i + 1] === "/") {
      const nl = text.indexOf("\n", i + 2);
      if (nl === -1) return -1;
      i = nl + 1;
    } else if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end === -1) return -1;
      i = end + 2;
    } else {
      return ch === "{" ? i : -1;
    }
  }
  return -1;
}

/**
 * Return the object range of `"name": { ... }` at depth 1 inside the object
 * bounded by (sectionOpen, sectionClose). Keys nested deeper (e.g. an agent's
 * own `"provider"` block) are ignored, so merges stay anchored to the section
 * they intend to edit. `nameIdx` is the position of the key's opening quote,
 * so callers can recover the entry's original line indentation.
 * Returns { nameIdx, open, close } or null.
 */
function findNamedObjectAtDepth(text, sectionOpen, sectionClose, name) {
  const keyRe = new RegExp(`"${escapeRe(name)}"\\s*:\\s*\\{`, "y");
  let depth = 0;
  let inStr = false;
  let esc = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = sectionOpen; i <= sectionClose; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") { inBlockComment = false; i++; }
      continue;
    }
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === "/" && next === "/") { inLineComment = true; i++; continue; }
    if (ch === "/" && next === "*") { inBlockComment = true; i++; continue; }
    if (ch === '"') {
      if (depth === 1) {
        keyRe.lastIndex = i;
        const m = keyRe.exec(text);
        if (m) {
          const open = i + m[0].length - 1; // position of `{`
          const range = findObjectRange(text, open);
          if (range && range.close <= sectionClose) {
            return { nameIdx: i, open: range.open, close: range.close };
          }
        }
      }
      inStr = true;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
  }
  return null;
}

/**
 * Locate the JSON object for `"name": { ... }` inside a bounded section.
 * Returns { nameIdx, open, close } or null.
 */
function findNamedObject(text, sectionStart, sectionEnd, name) {
  const re = new RegExp(`"${escapeRe(name)}"\\s*:\\s*\\{`, "g");
  re.lastIndex = sectionStart;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index >= sectionEnd) break;
    const range = findObjectRange(text, text.indexOf("{", m.index));
    if (range && range.close <= sectionEnd) {
      return { nameIdx: m.index, open: range.open, close: range.close };
    }
  }
  return null;
}

/**
 * Compute the surgical change for one agent block.
 * Returns { kind: "replace"|"insert", start, end, text, current, desired } or
 * { kind: "none", current, desired }.
 */
function computeAgentEdit(text, block, desired) {
  const content = text.slice(block.open + 1, block.close);
  const modelRe = /("model"[ \t]*:[ \t]*)("[^"]*")([ \t]*,?)/;
  const m = content.match(modelRe);
  if (m) {
    const current = m[2].slice(1, -1);
    if (current === desired) return { kind: "none", current, desired };
    const absStart = block.open + 1 + m.index + m[1].length;
    const absEnd = absStart + m[2].length;
    return {
      kind: "replace",
      start: absStart,
      end: absEnd,
      text: `"${desired}"`,
      current,
      desired,
    };
  }
  // model key missing: insert a line right after the opening brace.
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const indent = lineIndentAt(text, block.nameIdx);
  const insertAt = block.open + 1;
  const isEmpty = content.trim() === "";
  return {
    kind: "insert",
    start: insertAt,
    end: insertAt,
    text: isEmpty ? `${eol}${indent}  "model": "${desired}"${eol}${indent}` : `${eol}${indent}  "model": "${desired}",`,
    current: null,
    desired,
  };
}

function applySegments(text, segments) {
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  let out = "";
  let last = 0;
  for (const s of sorted) {
    out += text.slice(last, s.start) + s.text;
    last = s.end;
  }
  out += text.slice(last);
  return out;
}

function computeOpenCodePlan(text, roster, profile) {
  const rootOpen = findRootObjectOpen(text);
  const rootRange = rootOpen >= 0 ? findObjectRange(text, rootOpen) : null;
  const changes = [];
  if (!rootRange) return { sectionFound: false, noRoot: true, changes };
  const agentBlock = findNamedObjectAtDepth(text, rootOpen, rootRange.close, "agent");
  if (!agentBlock) return { sectionFound: false, changes };
  const sectionOpen = agentBlock.open;
  const sectionRange = { open: agentBlock.open, close: agentBlock.close };

  for (const agent of roster.agents) {
    const desired = desiredModelFor(agent, profile);
    const block = findNamedObjectAtDepth(
      text,
      sectionOpen,
      sectionRange.close,
      agent.name
    );
    if (!block) {
      changes.push({
        agent: agent.name,
        kind: "missing-block",
        current: null,
        desired,
        edit: null,
      });
      continue;
    }
    const edit = computeAgentEdit(text, block, desired);
    changes.push({ agent: agent.name, kind: edit.kind, current: edit.current, desired, edit });
  }
  return { sectionFound: true, changes };
}

// ---------------------------------------------------------------------------
// Custom providers (declared in profiles.json "providers"; key by env-var name)
// ---------------------------------------------------------------------------

function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

function loadProviders(profiles) {
  const raw = profiles ? profiles.providers : undefined;
  if (raw === undefined) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    console.error('❌ profiles.json: "providers" must be an object keyed by provider id');
    process.exit(2);
  }
  for (const [id, entry] of Object.entries(raw)) {
    const ok =
      entry &&
      typeof entry === "object" &&
      typeof entry.baseURL === "string" &&
      entry.baseURL.length > 0 &&
      typeof entry.apiKeyEnv === "string" &&
      entry.apiKeyEnv.length > 0 &&
      Array.isArray(entry.models) &&
      entry.models.length > 0 &&
      entry.models.every((m) => typeof m === "string" && m.length > 0);
    if (!ok) {
      console.error(`❌ profiles.json: provider "${id}" is malformed (expected baseURL, apiKeyEnv, models[])`);
      process.exit(2);
    }
  }
  return raw;
}

/** Desired opencode entry: the apiKey is the documented "{env:VAR}" literal. */
function desiredProviderEntry(entry) {
  return {
    options: { baseURL: entry.baseURL, apiKey: `{env:${entry.apiKeyEnv}}` },
    models: Object.fromEntries(entry.models.map((m) => [m, {}])),
  };
}

function serializeEntry(desired, indent, eol = "\n") {
  return JSON.stringify(desired, null, 2)
    .split("\n")
    .map((line, i) => (i === 0 ? line : indent + line))
    .join(eol);
}

/**
 * Compute the surgical plan for the config's top-level "provider" block.
 * Returns { changes: [{id, kind: none|replace|insert, desired}], segments }.
 * Segments apply to the original text (brace-matching, same as "agent").
 */
function computeProviderPlan(text, providers) {
  const ids = Object.keys(providers);
  const changes = [];
  const segments = [];
  if (ids.length === 0) return { changes, segments };
  const eol = text.includes("\r\n") ? "\r\n" : "\n";

  let sectionOpen = -1;
  let sectionClose = -1;
  // Root-anchored lookup: a nested `"provider"` object (e.g. inside an agent
  // block) is never mistaken for the config's top-level provider section, and
  // the root scan is JSONC-aware (braces inside leading comments/strings are
  // skipped, so a `{` in a comment is never taken for the root object).
  const rootOpen = findRootObjectOpen(text);
  const rootRange = rootOpen === -1 ? null : findObjectRange(text, rootOpen);
  const providerRange = rootRange
    ? findNamedObjectAtDepth(text, rootRange.open, rootRange.close, "provider")
    : null;
  if (providerRange) {
    sectionOpen = providerRange.open;
    sectionClose = providerRange.close;
  }

  const missing = [];
  for (const id of ids) {
    const desired = desiredProviderEntry(providers[id]);
    if (sectionOpen === -1) {
      missing.push({ id, desired });
      continue;
    }
    const block = findNamedObjectAtDepth(text, sectionOpen, sectionClose, id);
    if (!block) {
      missing.push({ id, desired });
      continue;
    }
    let existing = null;
    try {
      existing = JSON.parse(text.slice(block.open, block.close + 1));
    } catch {
      existing = null;
    }
    if (existing && deepEqual(existing, desired)) {
      changes.push({ id, kind: "none", desired });
      continue;
    }
    const indent = lineIndentAt(text, block.nameIdx);
    segments.push({ start: block.open, end: block.close + 1, text: serializeEntry(desired, indent, eol) });
    changes.push({ id, kind: "replace", desired });
  }

  if (missing.length === 0) return { changes, segments };

  if (sectionOpen !== -1) {
    // Append the missing entries to the existing section (comma-aware).
    const content = text.slice(sectionOpen + 1, sectionClose);
    const closeLineStart = text.lastIndexOf("\n", sectionClose - 1) + 1;
    const closeIndent = (text.slice(closeLineStart, sectionClose).match(/^[ \t]*/) || [""])[0];
    const entryIndent = closeIndent + "  ";
    const joined = missing
      .map(({ id, desired }) => `"${id}": ${serializeEntry(desired, entryIndent, eol)}`)
      .join(`,${eol}${entryIndent}`);
    // JSONC-aware forward scan for the last real token inside the provider section,
    // so trailing inline comments and standalone comment lines never misplace the comma.
    let lastTokenIdx = sectionOpen;
    let inStr = false;
    let esc = false;
    let inLine = false;
    let inBlock = false;
    for (let i = sectionOpen + 1; i < sectionClose; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inLine) {
        if (ch === "\n") inLine = false;
        continue;
      }
      if (inBlock) {
        if (ch === "*" && next === "/") { inBlock = false; i++; }
        continue;
      }
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        lastTokenIdx = i;
        continue;
      }
      if (ch === "/" && next === "/") { inLine = true; i++; continue; }
      if (ch === "/" && next === "*") { inBlock = true; i++; continue; }
      if (ch === '"') { inStr = true; lastTokenIdx = i; continue; }
      if (!/\s/.test(ch)) lastTokenIdx = i;
    }
    if (lastTokenIdx === sectionOpen && content.trim() === "") {
      segments.push({ start: sectionOpen + 1, end: sectionClose, text: `${eol}${entryIndent}${joined}${eol}${closeIndent}` });
    } else if (lastTokenIdx === sectionOpen) {
      // Comment-only section: preserve comments and append entries before closing brace.
      const precededByNl = /\r?\n[ \t]*$/.test(content);
      segments.push(
        precededByNl
          ? { start: closeLineStart, end: closeLineStart, text: `${entryIndent}${joined}${eol}` }
          : { start: sectionClose, end: sectionClose, text: `${eol}${entryIndent}${joined}${eol}${closeIndent}` }
      );
    } else {
      if (text[lastTokenIdx] !== ",") {
        segments.push({ start: lastTokenIdx + 1, end: lastTokenIdx + 1, text: "," });
      }
      const precededByNl = /\r?\n[ \t]*$/.test(text.slice(lastTokenIdx + 1, sectionClose));
      segments.push(
        precededByNl
          ? { start: closeLineStart, end: closeLineStart, text: `${entryIndent}${joined}${eol}` }
          : { start: sectionClose, end: sectionClose, text: `${eol}${entryIndent}${joined}${eol}${closeIndent}` }
      );
    }
  } else {
    // No provider section yet: create it at the top level of the root object.
    if (!rootRange) {
      console.error("❌ Cannot locate the root JSON object; the provider block was not injected.");
      process.exit(1);
    }
    const sectionIndent = "  ";
    const entryIndent = "    ";
    const joined = missing
      .map(({ id, desired }) => `"${id}": ${serializeEntry(desired, entryIndent, eol)}`)
      .join(`,${eol}${entryIndent}`);
    const sectionText = `"provider": {${eol}${entryIndent}${joined}${eol}${sectionIndent}}`;
    const rootContent = text.slice(rootOpen + 1, rootRange.close);
    if (rootContent.trim() === "") {
      segments.push({ start: rootOpen + 1, end: rootRange.close, text: `${eol}${sectionIndent}${sectionText}${eol}` });
    } else {
      segments.push({ start: rootOpen + 1, end: rootOpen + 1, text: `${eol}${sectionIndent}${sectionText},` });
    }
  }
  for (const { id, desired } of missing) changes.push({ id, kind: "insert", desired });
  return { changes, segments };
}

function backupAndWrite(target, content) {
  const backup = `${target}.roster.bak-${backupStamp()}`;
  copyFileSync(target, backup);
  writeFileSync(target, content);
  return backup;
}

function runOpenCode(opts, roster, profile, providers) {
  const target = opts.config || DEFAULT_OPENCODE_CONFIG;
  if (!existsSync(target)) {
    console.error(`❌ OpenCode config not found: ${target}`);
    process.exit(1);
  }
  const text = readUtf8(target);
  const plan = computeOpenCodePlan(text, roster, profile);
  if (!plan.sectionFound) {
    if (plan.noRoot) {
      console.error(`❌ Cannot locate the root JSON object in ${target}; nothing to patch.`);
    } else {
      console.error(`❌ No "agent" section found in ${target}; nothing to patch.`);
    }
    process.exit(1);
  }
  const providerPlan = computeProviderPlan(text, providers);

  const patch = {};
  const providerPatch = {};
  const segments = [];
  const lines = [];
  for (const c of plan.changes) {
    if (c.kind === "none") {
      lines.push({ agent: c.agent, status: "ok", current: c.current, desired: c.desired });
      continue;
    }
    if (c.kind === "missing-block") {
      lines.push({ agent: c.agent, status: "missing-block", current: null, desired: c.desired });
      continue;
    }
    lines.push({ agent: c.agent, status: "changed", current: c.current, desired: c.desired });
    patch[c.agent] = { model: c.desired };
    segments.push({ start: c.edit.start, end: c.edit.end, text: c.edit.text });
  }
  for (const c of providerPlan.changes) {
    if (c.kind !== "none") providerPatch[c.id] = c.desired;
  }
  segments.push(...providerPlan.segments);
  const providerChanged = providerPlan.changes.filter((c) => c.kind !== "none").length;
  const changedCount = lines.filter((l) => l.status === "changed").length;
  const missingCount = lines.filter((l) => l.status === "missing-block").length;
  const totalChanged = changedCount + providerChanged;

  if (opts.apply && totalChanged > 0) {
    const newText = applySegments(text, segments);
    const backup = backupAndWrite(target, newText);
    if (opts.json) {
      console.log(
        JSON.stringify(
          { runtime: "opencode", config: target, profile: profile.name, applied: true, totalChanged, backup, patch: { agent: patch, provider: providerPatch } },
          null,
          2
        )
      );
      return;
    }
    console.log(`✅ Applied ${totalChanged} change(s) to ${target}`);
    console.log(`💾 Backup created: ${backup}`);
    return;
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        { runtime: "opencode", config: target, profile: profile.name, applied: false, patch: { agent: patch, provider: providerPatch } },
        null,
        2
      )
    );
    return;
  }

  console.log(`\nRuntime: opencode`);
  console.log(`Target:   ${target}`);
  console.log(`Profile:  ${profile.name} (strong=${profile.strong}, flash=${profile.flash})`);
  console.log(`Mode:     ${opts.apply ? "apply" : "dry-run"}\n`);
  console.log(`Agents (${roster.agents.length}):`);
  for (const l of lines) {
    if (l.status === "changed") {
      console.log(`  [CHANGED] ${l.agent}: ${l.current} -> ${l.desired}`);
    } else if (l.status === "missing-block") {
      console.log(`  [MISSING-BLOCK] ${l.agent}: (no agent block in config) -> ${l.desired} (skipped)`);
    } else {
      console.log(`  [OK] ${l.agent}: ${l.current}`);
    }
  }

  console.log(
    `\n${changedCount} agent model(s) would change${missingCount ? `, ${missingCount} agent block(s) missing` : ""}.`
  );

  if (providerPlan.changes.length > 0) {
    console.log(`\nCustom providers (${providerPlan.changes.length} declared in profiles.json):`);
    for (const c of providerPlan.changes) {
      if (c.kind === "none") {
        console.log(`  [OK] ${c.id}: in sync`);
      } else if (c.kind === "replace") {
        console.log(`  [CHANGED] ${c.id}: options/models merged surgically`);
      } else {
        console.log(`  [INSERT] ${c.id}: added to the "provider" block`);
      }
    }
    console.log(`\n${providerChanged} provider entr${providerChanged === 1 ? "y" : "ies"} would change.`);
  }

  if (!opts.apply) {
    console.log("✨ Dry-run complete. No changes written (use --apply to write).");
  } else {
    console.log("✅ Already in sync — nothing written, no backup created.");
  }
}

// ---------------------------------------------------------------------------
// Claude Code adapter (.claude/agents/<name>.md YAML frontmatter model:)
// ---------------------------------------------------------------------------

function patchFrontmatterModel(text, desired) {
  const fmMatch = text.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)/);
  if (!fmMatch) return { kind: "no-frontmatter", current: null, nextText: text };
  const eol = fmMatch[1].includes("\r\n") ? "\r\n" : "\n";
  const body = fmMatch[2];
  const modelRe = /^([ \t]*model:[ \t]*)([^\r\n]*)$/m;
  const m = body.match(modelRe);
  if (m) {
    const current = m[2].trim().replace(/^["']|["']$/g, "");
    if (current === desired) return { kind: "none", current, nextText: text };
    const updatedBody = body.replace(modelRe, `$1${desired}`);
    const nextText = fmMatch[1] + updatedBody + fmMatch[3] + text.slice(fmMatch[0].length);
    return { kind: "replace", current, nextText };
  }
  const updatedBody = `${body}${eol}model: ${desired}`;
  const nextText = fmMatch[1] + updatedBody + fmMatch[3] + text.slice(fmMatch[0].length);
  return { kind: "insert", current: null, nextText };
}

function runClaudeCode(opts, roster, profile) {
  const agentsDir = opts.config || defaultClaudeAgentsDir();
  if (!existsSync(agentsDir)) {
    console.error(`❌ Claude Code agents directory not found: ${agentsDir}`);
    process.exit(1);
  }
  const results = [];
  for (const agent of roster.agents) {
    const desired = desiredModelFor(agent, profile);
    const mdPath = join(agentsDir, `${agent.name}.md`);
    if (!existsSync(mdPath)) {
      results.push({ agent: agent.name, file: mdPath, status: "missing-file", current: null, desired, nextText: null });
      continue;
    }
    const raw = readUtf8(mdPath);
    const patch = patchFrontmatterModel(raw, desired);
    if (patch.kind === "none") {
      results.push({ agent: agent.name, file: mdPath, status: "ok", current: patch.current, desired, nextText: null });
    } else if (patch.kind === "no-frontmatter") {
      results.push({ agent: agent.name, file: mdPath, status: "no-frontmatter", current: null, desired, nextText: null });
    } else {
      results.push({ agent: agent.name, file: mdPath, status: "changed", current: patch.current, desired, nextText: patch.nextText });
    }
  }

  const changed = results.filter((r) => r.status === "changed");
  if (opts.apply && changed.length > 0 && opts.json) {
    for (const r of changed) {
      backupAndWrite(r.file, r.nextText);
    }
  }
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          runtime: "claude-code",
          agentsDir,
          profile: profile.name,
          applied: Boolean(opts.apply),
          changes: results.map(({ nextText: _drop, ...rest }) => rest),
        },
        null,
        2
      )
    );
    return;
  }

  console.log(`\nRuntime: claude-code`);
  console.log(`Target:  ${agentsDir}`);
  console.log(`Profile: ${profile.name} (strong=${profile.strong}, flash=${profile.flash})`);
  console.log(`Mode:    ${opts.apply ? "apply" : "dry-run"}\n`);
  for (const r of results) {
    if (r.status === "changed") console.log(`  [CHANGED] ${r.agent}: ${r.current ?? "(unset)"} -> ${r.desired}`);
    else if (r.status === "ok") console.log(`  [OK] ${r.agent}: ${r.current}`);
  }
  console.log(`\n${changed.length} agent markdown file(s) would change.`);

  if (opts.apply && changed.length > 0) {
    for (const r of changed) {
      const backup = backupAndWrite(r.file, r.nextText);
      console.log(`✅ Updated ${r.file} (backup: ${backup})`);
    }
  } else if (opts.apply) {
    console.log("✅ Already in sync — nothing written, no backup created.");
  } else {
    console.log("✨ Dry-run complete. No changes written (use --apply to write).");
  }
}

// ---------------------------------------------------------------------------
// dsh adapter (subagent vs subagent_strong semantics)
// ---------------------------------------------------------------------------

function dshRoutingFor(agent) {
  let tool = "main";
  if (agent.delegate_only) {
    const norm = normalizeTier(agent.tier);
    tool = (norm === "strong" || norm === "frontend" || agent.group === "frontend")
      ? "subagent_strong"
      : "subagent";
  }
  return {
    tier: agent.tier,
    effort: agent.effort,
    delegate_only: agent.delegate_only,
    tool,
  };
}

function buildRoutingJson(roster) {
  const routing = {};
  for (const a of roster.agents) routing[a.name] = dshRoutingFor(a);
  return {
    version: 1,
    source: "_shared/agent-roster/roster.json",
    generatedAt: new Date().toISOString(),
    routing,
  };
}

/**
 * The preset routes delegated work through env-var fallbacks
 * (DSH_FLASH_PROVIDER/MODEL, DSH_STRONG_PROVIDER/MODEL). Only those literal
 * defaults are trivially safe to patch; everything else stays untouched.
 */
function extractFallback(text, varName) {
  const re = new RegExp(`DSH_${varName} \\|\\| '([^']*)'`);
  const m = text.match(re);
  return m ? m[1] : null;
}

function computeDshPresetChanges(text, profile) {
  const strong = splitProviderModel(profile.strong);
  const flash = splitProviderModel(profile.cheap || profile.flash);
  const current = {
    strongProvider: extractFallback(text, "STRONG_PROVIDER"),
    strongModel: extractFallback(text, "STRONG_MODEL"),
    flashProvider: extractFallback(text, "FLASH_PROVIDER"),
    flashModel: extractFallback(text, "FLASH_MODEL"),
  };
  const changes = [];
  const pairs = [
    { label: "DSH_STRONG_PROVIDER", current: current.strongProvider, desired: strong.provider ?? current.strongProvider },
    { label: "DSH_STRONG_MODEL", current: current.strongModel, desired: strong.model },
    { label: "DSH_FLASH_PROVIDER", current: current.flashProvider, desired: flash.provider ?? current.flashProvider },
    { label: "DSH_FLASH_MODEL", current: current.flashModel, desired: flash.model },
  ];
  for (const p of pairs) {
    if (p.current === null) {
      changes.push({ label: p.label, current: null, desired: p.desired, note: "fallback literal not found in preset (skipped)" });
    } else if (p.current !== p.desired) {
      changes.push({ label: p.label, current: p.current, desired: p.desired });
    }
  }
  return { current, changes };
}

function patchPresetFallbacks(text, changes) {
  let out = text;
  for (const c of changes) {
    if (c.current === null) continue;
    const anchoredRe = new RegExp(`(${escapeRe(c.label)}\\s*\\|\\|\\s*)'${escapeRe(c.current)}'`, "g");
    if (anchoredRe.test(out)) {
      anchoredRe.lastIndex = 0;
      out = out.replace(anchoredRe, (_, prefix) => `${prefix}'${c.desired}'`);
    }
  }
  return out;
}

function runDsh(opts, roster, profile, providers) {
  if (!existsSync(DSH_PRESET_PATH)) {
    console.error(`❌ dsh preset not found: ${DSH_PRESET_PATH}`);
    process.exit(1);
  }
  const presetText = readUtf8(DSH_PRESET_PATH);
  const routing = buildRoutingJson(roster);
  const presetPlan = computeDshPresetChanges(presetText, profile);
  const providerLimitations = Object.keys(providers).map((id) => ({
    id,
    reason:
      "dsh has no provider block; model routing flows through DSH_* env literals in the preset, so baseURL/apiKeyEnv are not injected (limitation reported, pipeline continues)",
  }));

  // Sync state of an existing routing file.
  let routingState = "missing";
  // Canonical preset is the source of truth; the dsh mirror copy is consulted
  // only as a legacy fallback and is kept byte-identical after every write.
  const routingReadPath = existsSync(CANONICAL_ROUTING_PATH) ? CANONICAL_ROUTING_PATH : DSH_ROUTING_PATH;
  let routingExists = existsSync(routingReadPath);
  if (routingExists) {
    const existing = loadJson(routingReadPath);
    if (existing && existing.version === 1 && existing.routing) {
      const existingKeys = Object.keys(existing.routing).sort();
      const wantKeys = Object.keys(routing.routing).sort();
      let same = existingKeys.length === wantKeys.length && existingKeys.every((k, idx) => k === wantKeys[idx]);
      if (same) {
        for (const a of roster.agents) {
          const got = existing.routing[a.name];
          const want = dshRoutingFor(a);
          if (!got || got.tier !== want.tier || got.tool !== want.tool || got.effort !== want.effort || Boolean(got.delegate_only) !== Boolean(want.delegate_only)) {
            same = false;
            break;
          }
        }
      }
      if (same && existsSync(CANONICAL_ROUTING_PATH)) {
        const mirrorOk = existsSync(DSH_ROUTING_PATH) && readUtf8(DSH_ROUTING_PATH) === readUtf8(CANONICAL_ROUTING_PATH);
        if (!mirrorOk) same = false;
      }
      routingState = same ? "in-sync" : "stale";
    } else {
      routingState = "stale";
    }
  }

  const routingDiffers = routingState !== "in-sync";
  const changedLiterals = presetPlan.changes.filter((c) => c.current !== null);
  const presetChanged = changedLiterals.length;

  if (opts.apply) {
    let wroteRouting = false;
    let backup = null;
    if (routingDiffers) {
      mkdirSync(dirname(CANONICAL_ROUTING_PATH), { recursive: true });
      const routingBytes = JSON.stringify(routing, null, 2) + "\n";
      writeFileSync(CANONICAL_ROUTING_PATH, routingBytes);
      mkdirSync(dirname(DSH_ROUTING_PATH), { recursive: true });
      writeFileSync(DSH_ROUTING_PATH, routingBytes);
      wroteRouting = true;
    }
    if (changedLiterals.length > 0) {
      const patched = patchPresetFallbacks(presetText, changedLiterals);
      backup = backupAndWrite(DSH_PRESET_PATH, patched);
    }
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            runtime: "dsh",
            preset: DSH_PRESET_PATH,
            routing: DSH_ROUTING_PATH,
            profile: profile.name,
            applied: wroteRouting || changedLiterals.length > 0,
            wroteRouting,
            backup,
            routingState,
            presetChanges: presetPlan.changes,
            providerLimitations,
          },
          null,
          2
        )
      );
      return;
    }
  } else if (opts.json) {
    console.log(
      JSON.stringify(
        {
          runtime: "dsh",
          preset: DSH_PRESET_PATH,
          routing: DSH_ROUTING_PATH,
          profile: profile.name,
          applied: false,
          routingState,
          presetChanges: presetPlan.changes,
          providerLimitations,
        },
        null,
        2
      )
    );
    return;
  }

  console.log(`\nRuntime: dsh (DeepSeek Harness)`);
  console.log(`Preset:  ${DSH_PRESET_PATH}`);
  console.log(`Profile: ${profile.name} (strong=${profile.strong}, flash=${profile.flash})`);
  console.log(`Mode:    ${opts.apply ? "apply" : "dry-run"}\n`);

  console.log(`Routing file (${DSH_ROUTING_PATH}):`);
  if (routingState === "in-sync") {
    console.log(`  [OK] already in sync with roster.json (no write needed)`);
  } else {
    console.log(`  [${routingState === "missing" ? "CREATE" : "OVERWRITE"}] agent → tier/effort/tool for the ${roster.agents.length} agents`);
  }

  console.log("\nPreset fallback defaults (trivially-safe literal updates only):");
  if (changedLiterals.length === 0) {
    console.log("  [OK] fallback defaults already match the current profile");
  }
  for (const c of presetPlan.changes) {
    if (c.current === null) {
      console.log(`  [WARN] ${c.label}: ${c.note}`);
    } else {
      console.log(`  [CHANGED] ${c.label}: '${c.current}' -> '${c.desired}'`);
    }
  }

  if (providerLimitations.length > 0) {
    console.log("\nCustom providers (unsupported on dsh — limitation reported, not fatal):");
    for (const l of providerLimitations) {
      console.log(`  [LIMITATION] "${l.id}": ${l.reason}`);
    }
  }

  if (opts.apply) {
    console.log(routingDiffers ? `\n✅ Wrote ${CANONICAL_ROUTING_PATH} (+ dsh mirror copy)` : `\n✅ ${CANONICAL_ROUTING_PATH} already in sync.`);
    console.log(changedLiterals.length > 0 ? `✅ Updated ${changedLiterals.length} fallback literal(s) in ${DSH_PRESET_PATH}` : "✅ Preset unchanged.");
  } else {
    console.log("\n✨ Dry-run complete. No changes written (use --apply to write).");
  }
}

// ---------------------------------------------------------------------------
// list mode (detected runtimes + current vs roster mapping)
// ---------------------------------------------------------------------------

function runList(opts, roster, profile) {
  const opencodeExists = existsSync(opts.config || DEFAULT_OPENCODE_CONFIG);
  const dshExists = existsSync(DSH_PRESET_PATH);
  const claudeDir = defaultClaudeAgentsDir();
  const claudeExists = existsSync(claudeDir);

  console.log("\nDetected runtimes:");
  console.log(
    `  opencode:    ${opencodeExists ? "config found" : "not detected"} (${opts.config || DEFAULT_OPENCODE_CONFIG})`
  );
  console.log(`  dsh:         ${dshExists ? "preset found" : "not detected"} (${DSH_PRESET_PATH})`);
  console.log(`  claude-code: ${claudeExists ? "agents dir found" : "not detected"} (${claudeDir})`);
  console.log(`\nCurrent profile: ${profile.name} (strong=${profile.strong}, flash=${profile.flash})\n`);

  if (opencodeExists) {
    const text = readUtf8(opts.config || DEFAULT_OPENCODE_CONFIG);
    const plan = computeOpenCodePlan(text, roster, profile);
    if (!plan.sectionFound) {
      console.log("opencode: no \"agent\" section in config — nothing to map.");
    } else {
      console.log("opencode — current vs roster (agent → model):");
      for (const c of plan.changes) {
        if (c.kind === "missing-block") {
          console.log(`  ${c.agent}: (no block) -> ${c.desired} [MISSING]`);
        } else {
          const mark = c.kind === "none" ? "OK" : "DIFF";
          console.log(`  ${c.agent}: ${c.current ?? "(unset)"} -> ${c.desired} [${mark}]`);
        }
      }
      const pending = plan.changes.filter((c) => c.kind !== "none" && c.kind !== "missing-block").length;
      console.log(`  → ${pending} pending model change(s).\n`);
    }
  }

  if (dshExists) {
    const presetText = readUtf8(DSH_PRESET_PATH);
    const presetPlan = computeDshPresetChanges(presetText, profile);
    console.log("dsh — preset fallback defaults (env-var routing: DSH_* wins over defaults):");
    const pairs = [
      { label: "DSH_STRONG_PROVIDER", current: presetPlan.current.strongProvider, desired: splitProviderModel(profile.strong).provider ?? presetPlan.current.strongProvider },
      { label: "DSH_STRONG_MODEL", current: presetPlan.current.strongModel, desired: splitProviderModel(profile.strong).model },
      { label: "DSH_FLASH_PROVIDER", current: presetPlan.current.flashProvider, desired: splitProviderModel(profile.flash).provider ?? presetPlan.current.flashProvider },
      { label: "DSH_FLASH_MODEL", current: presetPlan.current.flashModel, desired: splitProviderModel(profile.flash).model },
    ];
    for (const p of pairs) {
      const mark = p.current === p.desired ? "OK" : "DIFF";
      console.log(`  ${p.label}: '${p.current}' -> '${p.desired}' [${mark}]`);
    }
    console.log(
      `  roster.routing.json: ${existsSync(DSH_ROUTING_PATH) ? "present" : "missing (generate with --runtime dsh --apply)"}`
    );
  }
  console.log("");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function validateRoster(roster, rosterPath) {
  if (!roster || !Array.isArray(roster.agents) || roster.agents.length === 0) {
    console.error(`❌ roster.json is missing or declares 0 agents: ${rosterPath}`);
    process.exit(1);
  }
  const seen = new Set();
  for (const a of roster.agents) {
    if (!a || typeof a.name !== "string" || !a.name.trim()) {
      console.error(`❌ roster.json contains an agent without a valid name: ${rosterPath}`);
      process.exit(1);
    }
    if (seen.has(a.name)) {
      console.error(`❌ roster.json declares duplicate agent "${a.name}": ${rosterPath}`);
      process.exit(1);
    }
    seen.add(a.name);
    if (typeof a.tier !== "string" || !a.tier.trim() || typeof a.effort !== "string" || typeof a.delegate_only !== "boolean") {
      console.error(`❌ roster.json agent "${a.name}" has invalid tier/effort/delegate_only metadata: ${rosterPath}`);
      process.exit(1);
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rosterPath = opts.rosterPath || ROSTER_PATH;
  const roster = loadJson(rosterPath);
  validateRoster(roster, rosterPath);
  const profilesPath = opts.profilesPath || PROFILES_PATH;
  const profiles = loadJson(profilesPath);
  const profile = resolveProfile(profiles, opts.override, profilesPath);
  const providers = loadProviders(profiles);

  if (opts.runtime === "opencode") runOpenCode(opts, roster, profile, providers);
  else if (opts.runtime === "claude-code") runClaudeCode(opts, roster, profile);
  else if (opts.runtime === "dsh") runDsh(opts, roster, profile, providers);
  else runList(opts, roster, profile);
}

const isMainEntry =
  Boolean(process.argv[1]) &&
  (process.platform === "win32"
    ? resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()
    : resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url)));
if (isMainEntry) {
  main();
}
