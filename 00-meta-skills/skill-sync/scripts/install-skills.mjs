#!/usr/bin/env node
/**
 * install-skills.mjs — Cross-tool skill installer
 *
 * Usage:
 *   node install-skills.mjs                                          # Install globally for detected tools
 *   node install-skills.mjs --target <path>                          # Install into a specific project
 *   node install-skills.mjs --target <path> --tool claude-code       # Install for one tool only
 *   node install-skills.mjs --symlink                                # Symlink instead of copy
 *   node install-skills.mjs --dry-run                                # Preview only
 *   node install-skills.mjs --only "04-backend,05-frontend"          # Filter by category
 *   node install-skills.mjs --skills "odd-workflow,design-driven"    # Filter exact skill names
 *   node install-skills.mjs [--target <path>] --uninstall            # Remove only manifest-owned files
 *   node install-skills.mjs [--target <path>] --rollback             # Revert the last install generation
 *
 * Detects which agents are installed and creates the right folder structure for each.
 * Cross-platform: Windows uses junctions, macOS/Linux use symlinks.
 *
 * Ownership lifecycle: every install records what it created/overwrote in
 * `<target>/.skills-install/manifest.json`. Uninstall and rollback only ever touch
 * files whose current content still matches the manifest (user edits are retained),
 * and never touch foreign files planted alongside installed skills.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  symlinkSync,
  lstatSync,
  copyFileSync,
  readFileSync,
  cpSync,
  writeFileSync,
  renameSync,
  rmSync,
  rmdirSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep, basename } from "node:path";
import { homedir, platform } from "node:os";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const CATALOG_ROOT = resolve(__dirname, "../../..");

import { injectKernel, removeKernel, guardGitignore, unguardGitignore, detectVariant, summarizeKernel, collectKernelOwned } from "../../../_shared/kernel-inject.mjs";
import { emitHarnessConfig, removeHarnessConfig, rollbackHarnessConfig, HARNESS_SETTINGS_REL } from "../../../_shared/harness-config.mjs";
import { walkSkillPaths } from "../../../_shared/catalog-manifest.mjs";
import { resolveInstallOptions } from "../../../_shared/install-prompt.mjs";

const args = process.argv.slice(2);
let target = null;
const tools = [];
let useSymlink = false;
let dryRun = false;
let onlyCategories = null;
let onlySkills = null;
let skipDetect = false;
let doUninstall = false;
let doRollback = false;
let noKernel = false;
let emitHarness = false;
let verbose = false;
let modelTier = "frontier";
let modelTierExplicit = false;
let yesFlag = false;
let skipDeprecated = true;
let pruneDeprecated = true;
let selectedTier = "full";
let tierExplicit = false;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--target") {
    const val = args[++i];
    if (!val || val.startsWith("-")) { console.error("--target requires a directory path."); process.exit(2); }
    target = resolve(val);
  } else if (a === "--tool") {
    const val = args[++i];
    if (!val || val.startsWith("-")) { console.error("--tool requires a tool id."); process.exit(2); }
    tools.push(val);
  } else if (a === "--symlink") useSymlink = true;
  else if (a === "--dry-run") dryRun = true;
  else if (a === "--only") {
    const val = args[++i];
    if (!val || val.startsWith("-")) { console.error("--only requires a comma-separated list of categories."); process.exit(2); }
    onlyCategories = val.split(",").map((s) => s.trim());
  }
  else if (a === "--skills") {
    const raw = args[++i];
    if (!raw || !raw.trim() || raw.startsWith("-")) {
      console.error("--skills requires a comma-separated list of skill names.");
      process.exit(2);
    }
    const items = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (items.length === 0) {
      console.error("--skills requires at least one skill name.");
      process.exit(2);
    }
    onlySkills = new Set(items);
  } else if (a === "--all-tools") skipDetect = true;
  else if (a === "--uninstall") doUninstall = true;
  else if (a === "--rollback") doRollback = true;
  else if (a === "--no-kernel") noKernel = true;
  else if (a === "--emit-harness-config") emitHarness = true;
  else if (a === "--yes" || a === "-y") yesFlag = true;
  else if (a === "--verbose" || a === "-v") verbose = true;
  else if (a === "--model-tier") {
    const val = args[++i]?.toLowerCase();
    if (!["frontier", "small"].includes(val)) {
      console.error(`Invalid --model-tier: ${val}. Must be one of: frontier, small`);
      process.exit(2);
    }
    modelTier = val;
    modelTierExplicit = true;
  } else if (a === "--include-deprecated") skipDeprecated = false;
  else if (a === "--skip-deprecated") skipDeprecated = true;
  else if (a === "--prune-deprecated") pruneDeprecated = true;
  else if (a === "--keep-deprecated") pruneDeprecated = false;
  else if (a === "--tier") {
    const val = args[++i]?.toLowerCase();
    if (!["core", "extended", "full"].includes(val)) {
      console.error(`Invalid --tier: ${val}. Must be one of: core, extended, full`);
      process.exit(2);
    }
    selectedTier = val;
    tierExplicit = true;
  } else if (a === "--help" || a === "-h") {
    printHelp();
    process.exit(0);
  } else {
    console.error(`Unknown argument: ${a}`);
    process.exit(2);
  }
}

if (doUninstall && doRollback) {
  console.error("--uninstall and --rollback are mutually exclusive.");
  process.exit(2);
}

const isWindows = platform() === "win32";

const AGENT_TARGETS = [
  {
    id: "claude-code",
    name: "Claude Code",
    detect: (h) => existsSync(join(h, ".claude")) || hasBinary("claude"),
    globalInstallPath: (h) => join(h, ".claude", "skills"),
    projectInstallPath: (target) => join(target, ".claude", "skills"),
  },
  {
    id: "opencode",
    name: "OpenCode",
    detect: (h) => existsSync(join(h, ".config", "opencode")) || hasBinary("opencode"),
    globalInstallPath: (h) => join(h, ".config", "opencode", "skills"),
    projectInstallPath: (target) => join(target, ".opencode", "skills"),
  },
  {
    id: "cursor",
    name: "Cursor",
    detect: (h) => existsSync(join(h, ".cursor")),
    globalInstallPath: (h) => join(h, ".cursor", "skills"),
    projectInstallPath: (target) => join(target, ".cursor", "skills"),
  },
  {
    id: "copilot",
    name: "GitHub Copilot (VS Code)",
    detect: (h) => existsSync(join(h, ".copilot")),
    globalInstallPath: (h) => join(h, ".copilot", "skills"),
    projectInstallPath: (target) => join(target, ".copilot", "skills"),
  },
  {
    id: "codex",
    name: "OpenAI Codex",
    detect: (h) => existsSync(join(h, ".codex")) || hasBinary("codex"),
    globalInstallPath: (h) => join(h, ".codex", "skills"),
    projectInstallPath: (target) => join(target, ".codex", "skills"),
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    detect: (h) => existsSync(join(h, ".gemini")) || hasBinary("gemini"),
    globalInstallPath: (h) => join(h, ".gemini", "skills"),
    projectInstallPath: (target) => join(target, ".gemini", "skills"),
  },
  {
    id: "antigravity",
    name: "Antigravity",
    detect: (h) => existsSync(join(h, ".gemini", "antigravity-cli")) || existsSync(join(h, ".gemini", "antigravity")) || existsSync(join(h, ".agents")) || hasBinary("antigravity") || hasBinary("agy"),
    globalInstallPath: (h) => existsSync(join(h, ".gemini", "antigravity")) ? join(h, ".gemini", "antigravity", "skills") : join(h, ".agents", "skills"),
    projectInstallPath: (target) => existsSync(join(target, ".gemini", "antigravity")) ? join(target, ".gemini", "antigravity", "skills") : join(target, ".agents", "skills"),
  },
  {
    id: "kiro",
    name: "Kiro IDE",
    detect: (h) => existsSync(join(h, ".kiro")) || hasBinary("kiro"),
    globalInstallPath: (h) => join(h, ".kiro", "skills"),
    projectInstallPath: (target) => join(target, ".kiro", "skills"),
  },
  {
    id: "windsurf",
    name: "Windsurf",
    detect: (h) => existsSync(join(h, ".codeium", "windsurf")),
    globalInstallPath: (h) => join(h, ".codeium", "windsurf", "skills"),
    projectInstallPath: (target) => join(target, ".codeium", "windsurf", "skills"),
  },
  {
    id: "deepseek",
    name: "DeepSeek IDE (TUI)",
    detect: (h) => existsSync(join(h, ".deepseek")) || hasBinary("deepseek"),
    globalInstallPath: (h) => join(h, ".deepseek", "skills"),
    projectInstallPath: (target) => join(target, ".deepseek", "skills"),
  },
  {
    id: "dsh",
    name: "DeepSeek Harness",
    detect: (h) => existsSync(join(h, ".dsh")),
    globalInstallPath: (h) => join(h, ".agents", "skills"),
    projectInstallPath: (target) => join(target, ".agents", "skills"),
  },
];

function hasBinary(name) {
  const pathSep = isWindows ? ";" : ":";
  const dirs = (process.env.PATH || "").split(pathSep);
  const exts = isWindows ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const d of dirs) {
    if (!d) continue; // empty PATH entry resolves against cwd — never a signal
    for (const ext of exts) {
      const p = join(d, name + ext);
      try {
        if (existsSync(p) && statSync(p).isFile()) return true;
      } catch {}
    }
  }
  return false;
}

function printHelp() {
  console.log(`install-skills.mjs — Cross-tool skill installer

Usage:
  node install-skills.mjs [options]

Options:
  --target <path>      Install into a specific project directory (default: global install for detected tools)
  --tool <id>          Install for specific tool(s) only; repeatable, e.g.
                       --tool claude-code --tool cursor
                       (claude-code, opencode, cursor, copilot, codex, gemini-cli, antigravity, kiro, windsurf, deepseek, dsh)
  --symlink            Use symlinks (junctions on Windows) instead of copy
  --dry-run            Preview changes without writing
  --only <list>        Comma-separated list of categories to install (e.g. "04-backend,05-frontend")
  --skills <list>      Comma-separated list of individual skill names to install (e.g. "odd-workflow,design-driven")
  --all-tools          Skip detection; install for all known tools
  --uninstall          Remove only files recorded as owned in the manifest (foreign,
                        user-edited, and symlinked entries are retained and listed;
                        symlinks/junctions are never followed or deleted). Also strips
                        the activation kernel blocks and the guarded .gitignore block.
                        Requires a manifest.
  --rollback           Revert the last install generation (restores overwritten previous
                        state, removes files that were new). Registered in manifest history.
  --no-kernel          Skip the activation layer (kernel injection + .gitignore guard)
                        on project installs.
  --emit-harness-config Opt-in: merge universal destructive deny rules into
                        .claude/settings.local.json (project + claude-code only).
  --model-tier <name>  Kernel preset: frontier or small (default: frontier)
                        frontier: concise invariants, evidence-gated [Beyond-Baseline]
                        small: explicit checklists, <=3 skills/turn, strict floor (no overrides)
  --yes, -y            Skip interactive TTY prompts and accept resolved defaults
  --verbose, -v        Print per-file details during --dry-run.
  --include-deprecated Include deprecated skills (default: skip deprecated skills)
  --skip-deprecated    Skip deprecated skills during installation (default)
  --prune-deprecated   Remove previously owned skills that are now deprecated (default)
  --keep-deprecated    Retain previously installed deprecated skills on disk
  --tier <name>        Install tier: full, extended, or core (default: full; small model-tier defaults to core)
                        full: all active entries in catalog
                        extended: core + dev roles, frameworks & extra tools
                        core: essential foundation only (ODD harness, quality, testing, UI/backend gates)
                        Tier-0 kernel skills always install, regardless of the tier.
  --help, -h           Show this help

Examples:
  # Install globally for all detected tools
  node install-skills.mjs

  # Install into a project for Claude Code and Cursor only
  node install-skills.mjs --target "/path/to/my-app" --tool claude-code --tool cursor

  # Use symlinks for live editing
  node install-skills.mjs --target "/path/to/my-app" --symlink

  # Preview what would happen
  node install-skills.mjs --dry-run
`);
}

function collectSkills(root) {
  const skills = [];
  const tierMap = new Map();
  const tier0Set = new Set();
  const deprecatedSet = new Set();
  const catalogPath = join(root, "catalog.json");
  if (existsSync(catalogPath)) {
    try {
      const cat = JSON.parse(readFileSync(catalogPath, "utf8"));
      for (const s of cat.skills || []) {
        tierMap.set(s.name, s.tier || "full");
        if (s.tier0 === true) tier0Set.add(s.name);
        if (s.deprecated === true) deprecatedSet.add(s.name);
      }
    } catch {}
  }
  const tierRank = { core: 1, extended: 2, full: 3 };
  const maxRank = tierRank[selectedTier] || 3;

  function isCategoryDir(relPath) {
    if (!onlyCategories) return true;
    const topFolder = relPath.split("/")[0];
    return onlyCategories.includes(topFolder);
  }
  const allRelPaths = walkSkillPaths(root);
  if (onlySkills) {
    const available = new Set(allRelPaths.map((r) => basename(dirname(join(root, r)))));
    const missing = [...onlySkills].filter((name) => !available.has(name));
    if (missing.length > 0) {
      console.error(`Unknown skill(s) in --skills: ${missing.join(", ")}`);
      process.exit(2);
    }
  }
  for (const rel of allRelPaths) {
    if (!isCategoryDir(rel)) continue;
    const skillFile = join(root, rel);
    const dir = dirname(skillFile);
    let fmMatch = null;
    if (skipDeprecated || selectedTier !== "full") {
      try {
        const content = readFileSync(skillFile, "utf8");
        fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      } catch {}
    }
    const skillName = basename(dir);
    if (onlySkills && !onlySkills.has(skillName) && !(tierExplicit && tier0Set.has(skillName))) {
      continue;
    }
    // Deprecated skills are excluded from every install plan (unless the
    // user passes --include-deprecated). The catalog.json `deprecated`
    // flag and the SKILL.md frontmatter are the two sources; both are
    // honored so a drift between them cannot resurrect a deprecated skill.
    if (skipDeprecated && (deprecatedSet.has(skillName) || (fmMatch && /\bdeprecated:\s*"?true"?/i.test(fmMatch[1])))) {
      continue;
    }
    if (selectedTier !== "full" && (!onlySkills || tierExplicit)) {
      // Tier-0 kernel skills always install, regardless of the --tier rank
      // filter: the bootstrap kernel must never be silently omitted.
      if (!tier0Set.has(skillName)) {
        let skillTier = tierMap.get(skillName);
        if (!skillTier && fmMatch) {
          const tm = fmMatch[1].match(/\btier:\s*"?([a-z0-9-]+)"?/i);
          if (tm) skillTier = tm[1].toLowerCase();
        }
        const rank = tierRank[skillTier || "full"] || 3;
        if (rank > maxRank) continue;
      }
    }
    skills.push(dir);
  }
  return skills;
}

function copyDirSync(src, dest) {
  if (!existsSync(dest)) mkdirSync(dest, { recursive: true });
  const entries = readdirSync(src, { withFileTypes: true });
  for (const e of entries) {
    const s = join(src, e.name);
    const d = join(dest, e.name);
    if (e.isDirectory()) {
      copyDirSync(s, d);
    } else if (e.isFile()) {
      copyFileSync(s, d);
    }
  }
}

// ---------------------------------------------------------------------------
// Ownership lifecycle (manifest, dry-run plan, uninstall, rollback)
// ---------------------------------------------------------------------------

const LIFECYCLE_ROOT = target || homedir();
const INSTALL_META_DIR = join(LIFECYCLE_ROOT, ".skills-install");
const MANIFEST_PATH = join(INSTALL_META_DIR, "manifest.json");
const BACKUPS_DIR = join(INSTALL_META_DIR, "backups");

function sha256File(p) {
  return createHash("sha256").update(readFileSync(p)).digest("hex");
}

function walkFiles(dir, rel = "") {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? join(rel, e.name) : e.name;
    if (e.isSymbolicLink()) {
      // Listed (so uninstall discovery can report it) but NEVER recursed into
      // (cycle safety) and NEVER dereferenced into an owned copy.
      out.push({ abs: join(dir, e.name), rel: r, symlink: true });
    } else if (e.isDirectory()) out.push(...walkFiles(join(dir, e.name), r));
    else if (e.isFile()) out.push({ abs: join(dir, e.name), rel: r });
  }
  return out.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
}

function loadManifest() {
  if (!existsSync(MANIFEST_PATH)) return null;
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  } catch (err) {
    console.error(`❌ Manifest at ${MANIFEST_PATH} is unreadable (${err.message}); refusing to act.`);
    process.exit(1);
  }
}

function saveManifest(mf) {
  // Atomic replace: write sibling tmp then rename over the manifest.
  const tmp = `${MANIFEST_PATH}.tmp-${process.pid}`;
  mkdirSync(INSTALL_META_DIR, { recursive: true });
  writeFileSync(tmp, JSON.stringify(mf, null, 2) + "\n", "utf8");
  renameSync(tmp, MANIFEST_PATH);
}

function backupPrevFile(absDest, generation, idx) {
  const dir = join(BACKUPS_DIR, `g${generation}`);
  mkdirSync(dir, { recursive: true });
  const name = `${idx}-${basename(absDest)}`;
  const dest = join(dir, name);
  copyFileSync(absDest, dest);
  return relative(INSTALL_META_DIR, dest);
}

function emptyManifest(mode) {
  return {
    version: 1,
    generation: 0,
    ts: null,
    tool: null,
    mode,
    entries: [],
    kernel: null,
    harnessConfig: null,
    previousGenerations: [],
    history: [],
  };
}

/**
 * Copy one skill directory file-by-file, recording ownership entries.
 * Never wholesale-deletes the destination: pre-existing foreign files are left
 * untouched and never recorded as owned. Overwritten files get their previous
 * content backed up so --rollback can restore it.
 */
const EXCLUDED_SHARED_FILES = new Set(["sdd-phase-common.md", "sdd-status-contract.md"]);

function installSkillTracked(srcSkillDir, destSkillsDir, generation, entriesAcc) {
  const skillName = basename(srcSkillDir);
  const isShared = skillName === "_shared";
  const dest = join(destSkillsDir, skillName);
  if (dryRun) {
    if (verbose) {
      for (const f of walkFiles(srcSkillDir)) {
        if (f.symlink || (isShared && EXCLUDED_SHARED_FILES.has(f.rel))) continue; // source symlinks are never dereferenced into owned copies
        const d = join(dest, f.rel);
        console.log(`  [dry-run] ${existsSync(d) ? "overwrite" : "create"} ${d}`);
      }
    }
    return;
  }
  if (linkExists(dest)) {
    const stat = lstatSync(dest);
    if (stat.isSymbolicLink()) rmSync(dest, { force: true, recursive: true }); // swap old link; real dirs are copied over
  }
  const files = walkFiles(srcSkillDir).filter((f) => !f.symlink && (!isShared || !EXCLUDED_SHARED_FILES.has(f.rel))); // never dereference source symlinks into owned copies
  const firstOwn = entriesAcc.length;
  for (const f of files) {
    const d = join(dest, f.rel);
    mkdirSync(dirname(d), { recursive: true });
    let prevState = "new";
    let prevSha256;
    let prevBackup;
    if (existsSync(d) || linkExists(d)) {
      if (isSymlinkPath(d)) {
        rmSync(d, { force: true });
      } else {
        prevState = "overwritten";
        prevSha256 = sha256File(d);
        prevBackup = backupPrevFile(d, generation, entriesAcc.length + 1);
      }
    }
    copyFileSync(f.abs, d);
    entriesAcc.push({
      dest: d,
      src: f.abs,
      sha256: null, // hashed after post-copy fixups below
      prevState,
      ...(prevSha256 ? { prevSha256 } : {}),
      ...(prevBackup ? { prevBackup } : {}),
    });
  }
  fixSharedImports(dest);
  fixCrossSkillRefs(dest);
  for (let i = firstOwn; i < entriesAcc.length; i++) {
    const e = entriesAcc[i];
    if (existsSync(e.dest)) e.sha256 = sha256File(e.dest);
  }
  console.log(`  ✅ copied: ${skillName} (${files.length} files owned)`);
}

function collectDeprecatedNames(root) {
  const deprecatedNames = new Set();
  const catalogPath = join(root, "catalog.json");
  if (existsSync(catalogPath)) {
    try {
      const cat = JSON.parse(readFileSync(catalogPath, "utf8"));
      for (const s of cat.skills || []) {
        if (s.deprecated === true) deprecatedNames.add(s.name);
      }
    } catch {}
  }
  for (const rel of walkSkillPaths(root)) {
    try {
      const content = readFileSync(join(root, rel), "utf8");
      const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (fmMatch && /\bdeprecated:\s*"?true"?/i.test(fmMatch[1])) {
        deprecatedNames.add(basename(dirname(join(root, rel))));
      }
    } catch {}
  }
  return deprecatedNames;
}

function pruneOwnedDeprecated(installPath, mf, deprecatedNames) {
  if (!mf || deprecatedNames.size === 0) return;
  const owned = collectOwned(mf);
  const stats = { removed: 0, retained: [] };
  const removedPaths = [];
  const norm = (p) => (isWindows ? p.toLowerCase() : p);
  const prefix = norm(installPath + sep);
  for (const entry of owned) {
    if (!entry.dest || !norm(entry.dest).startsWith(prefix)) continue;
    const relSkill = entry.dest.slice((installPath + sep).length).split(sep)[0];
    if (!deprecatedNames.has(relSkill)) continue;
    if (dryRun) {
      console.log(`  [dry-run] prune deprecated owned entry: ${entry.dest}`);
    } else {
      removeFileOwned(entry, stats, "pruned-deprecated");
      removedPaths.push(entry.dest);
    }
  }
  if (!dryRun && removedPaths.length > 0) {
    pruneEmptyDirs(parentDirsOf(removedPaths, installPath));
  }
}

/** Record a completed run as a new generation in the manifest. */
function commitGeneration(toolIds, mode, entries, nextGen, kernelRecord = null, harnessConfigRecord = null) {
  if (dryRun || (entries.length === 0 && !kernelRecord && !harnessConfigRecord)) return;
  const mf = loadManifest() || emptyManifest(mode);
  if (mf.generation > 0 && ((Array.isArray(mf.entries) && mf.entries.length > 0) || mf.kernel || mf.harnessConfig)) {
    mf.previousGenerations.push({
      generation: mf.generation,
      ts: mf.ts,
      tool: mf.tool,
      mode: mf.mode,
      ...(mf.tier ? { tier: mf.tier } : {}),
      entries: mf.entries,
      ...(mf.kernel ? { kernel: mf.kernel } : {}),
      ...(mf.harnessConfig ? { harnessConfig: mf.harnessConfig } : {}),
    });
  }
  mf.generation = nextGen;
  mf.ts = new Date().toISOString();
  mf.tool = toolIds.join("+");
  mf.mode = mode;
  mf.tier = selectedTier;
  mf.entries = entries;
  mf.kernel = kernelRecord;
  mf.harnessConfig = harnessConfigRecord;
  saveManifest(mf);
  console.log(`\n🗂️  generation ${mf.generation} recorded in ${MANIFEST_PATH} (${entries.length} files owned)`);
}

/** All files ever owned, keyed by normalized dest; latest record wins. */
function collectOwned(mf) {
  const byDest = new Map();
  const keyOf = (p) => (isWindows ? String(p).toLowerCase() : String(p));
  for (const gen of mf.previousGenerations || []) {
    for (const e of gen.entries) byDest.set(keyOf(e.dest), e);
  }
  for (const e of mf.entries || []) byDest.set(keyOf(e.dest), e);
  return [...byDest.values()];
}

/** Merge harnessConfig records across all manifest generations so uninstall cleans everything it owned. */
function collectHarnessOwned(mf) {
  const records = [...(mf.previousGenerations || []).map((g) => g.harnessConfig), mf.harnessConfig].filter(Boolean);
  if (records.length === 0) return null;
  const file = records[records.length - 1].file;
  const createdFile = records.some((r) => Boolean(r.createdFile));
  const managedDeny = [...new Set(records.flatMap((r) => Array.isArray(r.managedDeny) ? r.managedDeny : []))];
  const backup = [...records].reverse().find((r) => r.backup)?.backup || null;
  return { file, createdFile, managedDeny, backup };
}

function linkExists(p) {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function isSymlinkPath(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function removeFileOwned(entry, stats, action) {
  if (entry.kind === "symlink") {
    if (!linkExists(entry.dest)) return;
    if (!isSymlinkPath(entry.dest)) {
      stats.retained.push(entry.dest);
      console.log(`  🔒 retained (symlink replaced by real file/directory): ${entry.dest}`);
      return;
    }
    rmSync(entry.dest, { force: true, recursive: true });
    stats.removed++;
    console.log(`  🗑️  ${action} symlink: ${entry.dest}`);
    return;
  }
  if (!existsSync(entry.dest)) return;
  if (sha256File(entry.dest) !== entry.sha256) {
    stats.retained.push(entry.dest);
    console.log(`  🔒 retained (edited since install): ${entry.dest}`);
    return;
  }
  rmSync(entry.dest, { force: true });
  stats.removed++;
  console.log(`  🗑️  ${action}: ${entry.dest}`);
}

/** Remove directories that became empty under the skills roots we cleaned. */
function pruneEmptyDirs(dirs) {
  const sorted = [...new Set(dirs)].sort((a, b) => b.length - a.length); // deepest first
  for (const d of sorted) {
    try {
      rmdirSync(d); // only succeeds when empty
    } catch {}
  }
}

function parentDirsOf(filePaths, stopAt) {
  const norm = (p) => (isWindows ? p.toLowerCase() : p);
  const stopNorm = norm(stopAt);
  const dirs = [];
  for (const p of filePaths) {
    let d = dirname(p);
    while (norm(d).startsWith(stopNorm) && norm(d) !== stopNorm && d.length > stopAt.length) {
      dirs.push(d);
      d = dirname(d);
    }
  }
  return dirs;
}

/**
 * Entries currently living under the installed skills roots that the manifest
 * never owned (foreign skills planted by the user, stray files inside the
 * skills tree, or symlink/junction entries). Read-only discovery: uninstall
 * lists them so the operator can decide, but never deletes them — that is the
 * ownership-lifecycle promise. Symlinks are listed with a "(symlink)" marker
 * and are neither followed nor deleted.
 */
function discoverForeignFiles(ownedDests) {
  const foreign = [];
  const roots = new Set();
  for (const agent of AGENT_TARGETS) {
    const root = target ? agent.projectInstallPath(target) : agent.globalInstallPath(homedir());
    if (existsSync(root)) roots.add(root);
  }
  const normKey = (p) => (isWindows ? String(p).toLowerCase() : String(p));
  const ownedKeySet = new Set([...ownedDests].map(normKey));
  for (const root of roots) {
    for (const f of walkFiles(root)) {
      if (ownedKeySet.has(normKey(f.abs))) continue;
      foreign.push(f.symlink ? `${f.abs} (symlink)` : f.abs);
    }
  }
  return foreign;
}

// collectKernelOwned lives in _shared/kernel-inject.mjs (exported + unit-tested).

function cmdUninstall() {
  const mf = loadManifest();
  if (!mf) {
    console.error(`❌ No manifest at ${MANIFEST_PATH}; nothing identifiable to uninstall. Aborting without deleting anything.`);
    process.exit(1);
  }
  console.log("🧹 Uninstall (manifest-owned files only)\n");
  const owned = collectOwned(mf);
  const ownedDests = new Set(owned.map((o) => o.dest));
  const stats = { removed: 0, retained: [], foreign: [] };
  if (dryRun) {
    for (const e of owned) {
      const gone = e.kind === "symlink" ? !linkExists(e.dest) : !existsSync(e.dest);
      const keep = !gone && e.kind !== "symlink" && sha256File(e.dest) !== e.sha256;
      console.log(`  [dry-run] ${gone ? "already absent" : keep ? "retain (edited)" : "delete"} ${e.dest}`);
    }
    for (const p of discoverForeignFiles(ownedDests)) {
      console.log(`  [dry-run] retain (foreign) ${p}`);
    }
    const dryUnion = collectKernelOwned(mf);
    if (dryUnion.length || (mf.kernel && mf.kernel.gitignore)) {
      for (const f of dryUnion) console.log(`  [dry-run] strip kernel block from ${f.file}`);
      console.log(`  [dry-run] unguard .gitignore block; remove ${INSTALL_META_DIR}`);
    }
    console.log(`\n✨ Dry-run complete. No changes written.`);
    return;
  }
  for (const e of owned) removeFileOwned(e, stats, "uninstalled");
  stats.foreign = discoverForeignFiles(ownedDests);
  pruneEmptyDirs(parentDirsOf(stats.removed ? owned.map((o) => o.dest) : [], LIFECYCLE_ROOT));
  let kernelRemoved = 0;
  let kernelCleanupFailed = false;
  let harnessCleanupFailed = false;
  const kernelUnion = collectKernelOwned(mf);
  const harnessOwned = collectHarnessOwned(mf);
  const hadGitignoreAny = [...(mf.previousGenerations || []), mf].some(
    (g) => g && ((g.kernel && g.kernel.gitignore) || (g.harnessConfig && g.harnessConfig.gitignore))
  );
  if (kernelUnion.length || hadGitignoreAny) {
    const kStats = removeKernel(LIFECYCLE_ROOT, { files: kernelUnion });
    const giCreatedAny = [...(mf.previousGenerations || []), mf].some(
      (g) => g && ((g.kernel && g.kernel.gitignore && g.kernel.gitignore.created) || (g.harnessConfig && g.harnessConfig.gitignore && g.harnessConfig.gitignore.created))
    );
    const gi = unguardGitignore(LIFECYCLE_ROOT, { created: giCreatedAny });
    kernelRemoved = kStats.removed;
    kernelCleanupFailed =
      kStats.retained.length > 0 || String(gi.status).startsWith("error") || gi.status === "skipped-corrupt-block";
    console.log(
      `\n🧠 kernel: ${kStats.removed} block(s) removed, ${kStats.retained.length} retained (edited inside markers), ${kStats.restoredBackups} backup(s) restored; .gitignore: ${gi.status}`
    );
    if (kStats.retained.length) for (const f of kStats.retained) console.log(`   🔒 retained kernel block: ${f}`);
  }
  if (harnessOwned) {
    const hRes = removeHarnessConfig({ target: LIFECYCLE_ROOT, record: harnessOwned });
    harnessCleanupFailed = Boolean(hRes.failed);
    console.log(`🛡️  harness config: ${hRes.status} — ${hRes.message}`);
  }
  mf.history.push({
    type: "uninstall",
    ts: new Date().toISOString(),
    removed: stats.removed,
    retained: stats.retained.length,
    foreign: stats.foreign.length,
    ...(kernelRemoved ? { kernelRemoved } : {}),
  });
  // Uninstall is terminal: drop the install metadata (the manifest and backups
  // contain copies of the user's pre-install files and must not be left behind
  // unguarded once the .gitignore block is gone).
  if (!kernelCleanupFailed && !harnessCleanupFailed) {
    try {
      rmSync(INSTALL_META_DIR, { recursive: true, force: true });
      console.log(`\n🧹 removed install metadata: ${INSTALL_META_DIR}`);
    } catch {
      saveManifest(mf); // keep the history record if cleanup is impossible
      console.log(`\n⚠️  could not remove ${INSTALL_META_DIR}; manifest kept.`);
    }
  } else {
    saveManifest(mf);
    console.log(`\n⚠️  install metadata kept: kernel or harness cleanup retained/errored entries — resolve them and re-run --uninstall.`);
  }
  if (stats.retained.length || stats.foreign.length) {
    console.log(`\n🔒 Retained foreign/user-edited files (${stats.retained.length + stats.foreign.length}):`);
    for (const p of [...stats.retained, ...stats.foreign]) console.log(`   - ${p}`);
  }
  console.log(`\n✨ Uninstalled ${stats.removed} owned file(s)/link(s).`);
}

function cmdRollback() {
  const mf = loadManifest();
  if (!mf) {
    console.error(`❌ No manifest at ${MANIFEST_PATH}; no generation to roll back. Aborting without deleting anything.`);
    process.exit(1);
  }
  if ((!mf.entries || mf.entries.length === 0) && !mf.kernel && !mf.harnessConfig) {
    console.log("Nothing to roll back: no active generation in the manifest.");
    return;
  }
  const rolledGeneration = mf.generation;
  console.log(`⏪ Rollback of generation ${rolledGeneration}\n`);
  const stats = { restored: 0, removed: 0, retained: [] };
  for (const e of mf.entries) {
    if (dryRun) {
      console.log(`  [dry-run] ${e.prevState === "overwritten" ? "restore previous content of" : "delete"} ${e.dest}`);
      continue;
    }
    if (e.kind === "symlink") {
      if (e.prevState !== "new") {
        // An overwritten symlink points to a previously existing link; re-create it to src if missing/replaced.
        if (linkExists(e.dest) && !isSymlinkPath(e.dest)) {
          stats.retained.push(e.dest);
          console.log(`  🔒 retained (symlink replaced by real file/directory): ${e.dest}`);
        } else {
          stats.restored++;
        }
        continue;
      }
      if (!linkExists(e.dest)) continue;
      if (!isSymlinkPath(e.dest)) {
        stats.retained.push(e.dest);
        console.log(`  🔒 retained (symlink replaced by real file/directory): ${e.dest}`);
        continue;
      }
      rmSync(e.dest, { force: true, recursive: true });
      stats.removed++;
      continue;
    }
    if (e.prevState === "new") {
      removeFileOwned(e, stats, "rollback-removed");
      continue;
    }
    // overwritten: restore previous content from backup when untouched.
    if (!existsSync(e.dest)) continue;
    if (sha256File(e.dest) !== e.sha256) {
      stats.retained.push(e.dest);
      console.log(`  🔒 retained (edited since install): ${e.dest}`);
      continue;
    }
    const backupPath = join(INSTALL_META_DIR, e.prevBackup);
    if (!existsSync(backupPath)) {
      console.warn(`  ⚠️  backup missing, kept as-is: ${e.dest}`);
      continue;
    }
    copyFileSync(backupPath, e.dest);
    rmSync(backupPath, { force: true });
    stats.restored++;
    console.log(`  ♻️  restored previous content: ${e.dest}`);
  }
  if (dryRun) {
    if (mf.kernel) {
      const reguard = (mf.previousGenerations || []).length > 0 ? ", then re-guard the restored generation's entries" : "";
      console.log(`  [dry-run] kernel: restore/strip ${mf.kernel.files.length} channel file(s), unguard .gitignore${reguard}`);
    }
    if (mf.harnessConfig) {
      console.log(`  [dry-run] harness config: rollback ${mf.harnessConfig.file}`);
    }
    console.log(`\n✨ Dry-run complete. No changes written.`);
    return;
  }
  // Activation layer inverse: force semantics live in removeKernel (restores a
  // whole file only when it is byte-identical to what we last wrote).
  let kernelRestored = 0;
  if (mf.kernel) {
    const willRestoreGeneration = (mf.previousGenerations || []).length > 0;
    const kStats = removeKernel(LIFECYCLE_ROOT, mf.kernel, { force: true, restoringPreviousGeneration: willRestoreGeneration });
    const gi = unguardGitignore(LIFECYCLE_ROOT, mf.kernel.gitignore);
    kernelRestored = kStats.removed;
    console.log(`\n🧠 kernel rollback: ${kStats.restoredBackups} file(s) restored from backup, ${kStats.removed} block(s) cleared; .gitignore: ${gi.status}`);
    if (kStats.retained.length) for (const f of kStats.retained) console.log(`   🔒 retained kernel block: ${f}`);
  } else if (mf.harnessConfig && mf.harnessConfig.gitignore) {
    const gi = unguardGitignore(LIFECYCLE_ROOT, mf.harnessConfig.gitignore);
    console.log(`\n🛡️  harness .gitignore rollback: ${gi.status}`);
  }
  if (mf.harnessConfig) {
    const hRes = rollbackHarnessConfig({ target: LIFECYCLE_ROOT, record: mf.harnessConfig, metaDir: INSTALL_META_DIR });
    console.log(`🛡️  harness config rollback: ${hRes.status} — ${hRes.message}`);
  }
  mf.history.push({
    type: "rollback",
    ts: new Date().toISOString(),
    generation: rolledGeneration,
    restored: stats.restored,
    removed: stats.removed,
    retained: stats.retained.length,
    ...(kernelRestored ? { kernelRestored } : {}),
  });
  const prev = (mf.previousGenerations || []).pop();
  if (prev) {
    mf.generation = prev.generation;
    mf.ts = prev.ts;
    mf.tool = prev.tool;
    if (prev.mode) mf.mode = prev.mode; // restored generation keeps its own install mode
    if (prev.tier) mf.tier = prev.tier;
    else delete mf.tier;
    mf.entries = prev.entries;
    mf.kernel = prev.kernel || null;
    mf.harnessConfig = prev.harnessConfig || null;
  } else {
    mf.generation = 0;
    mf.ts = null;
    mf.tool = null;
    delete mf.tier;
    mf.entries = [];
    mf.kernel = null;
    mf.harnessConfig = null;
  }
  // Re-guard the .gitignore to the restored generation's entries (judgment-day
  // round 2: round 1 announced this re-guard but never shipped it — the guard was
  // simply removed, reopening the 540-file commit risk).
  if (prev) {
    const giDirs = [];
    const giFiles = [];
    const addEntry = (raw) => {
      if (!raw || raw.startsWith(".skills-install")) return;
      if (raw.endsWith("/")) giDirs.push(raw.replace(/\/+$/, ""));
      else giFiles.push(raw);
    };
    if (prev.kernel && prev.kernel.gitignore && Array.isArray(prev.kernel.gitignore.entries)) {
      prev.kernel.gitignore.entries.forEach(addEntry);
    }
    if (prev.harnessConfig && prev.harnessConfig.file) {
      addEntry(prev.harnessConfig.file);
    }
    if (giDirs.length > 0 || giFiles.length > 0) {
      const re = guardGitignore({ root: LIFECYCLE_ROOT, skillDirs: [...new Set(giDirs)], fileEntries: [...new Set(giFiles)] });
      console.log(`🛡️  .gitignore re-guarded to generation ${prev.generation} entries [${re.status}]`);
    }
  }
  saveManifest(mf);
  console.log(
    `\n✨ Rollback done: ${stats.restored} restored, ${stats.removed} removed, ${stats.retained.length} retained. Manifest back to generation ${mf.generation}.`
  );
}

function fixSharedImports(skillDestDir) {
  const scriptsDir = join(skillDestDir, "scripts");
  if (!existsSync(scriptsDir)) return;
  let changed = 0;
  function walk(dir, depth) {
    const fromPrefix = "../".repeat(3 + depth) + "_shared/";
    const toPrefix = "../".repeat(2 + depth) + "_shared/";
    const escapedFrom = fromPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const specRe = new RegExp(`((?:from\\s+|import\\s+|import\\s*\\(\\s*|require\\s*\\(\\s*)(["']))${escapedFrom}`, "g");
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        walk(p, depth + 1);
      } else if (e.isFile() && /\.(?:mjs|js|cjs)$/i.test(e.name)) {
        const src = readFileSync(p, "utf8");
        const rewritten = src.replace(specRe, `$1${toPrefix}`);
        if (rewritten !== src) {
          writeFileSync(p, rewritten);
          changed++;
        }
      }
    }
  }
  walk(scriptsDir, 0);
  if (changed) console.log(`  🔧 rewrote _shared imports in ${changed} script(s)`);
}

function fixCrossSkillRefs(skillDestDir) {
  const skillFile = join(skillDestDir, "SKILL.md");
  if (!existsSync(skillFile)) return;
  const src = readFileSync(skillFile, "utf8");
  const rewritten = src
    .replace(
      /\.\.\/\.\.\/\d{2}-[a-z-]+\/([a-z0-9-]+)\/SKILL\.md/g,
      "../$1/SKILL.md"
    )
    .replace(
      /\.\.\/\.\.\/professional-planner\/SKILL\.md/g,
      "../professional-planner/SKILL.md"
    )
    .replace(/\.\.\/\.\.\/_shared\//g, "../_shared/");
  if (rewritten !== src) {
    writeFileSync(skillFile, rewritten);
    console.log(`  🔧 flattened cross-skill references in SKILL.md`);
  }
}

function installSkill(srcSkillDir, destSkillsDir, generation, entriesAcc) {
  const skillName = basename(srcSkillDir);
  const dest = join(destSkillsDir, skillName);
  if (useSymlink) {
    if (dryRun) {
      if (verbose) console.log(`  [dry-run] ${srcSkillDir} -> ${dest}`);
      return;
    }
    let prevState = "new";
    if (linkExists(dest)) {
      const stat = lstatSync(dest);
      if (stat.isSymbolicLink()) {
        prevState = "overwritten";
        rmSync(dest, { force: true, recursive: true });
      } else {
        // Never wipe a real directory just to place a link: owned files must be
        // uninstalled through the manifest first.
        console.warn(`  ⚠️  ${skillName}: destination exists as a real directory; skipped. Run --uninstall first.`);
        return;
      }
    }
    try {
      symlinkSync(srcSkillDir, dest, isWindows ? "junction" : "dir");
      entriesAcc.push({ dest, src: srcSkillDir, sha256: null, kind: "symlink", prevState });
      console.log(`  ✅ symlink: ${skillName}`);
    } catch (err) {
      console.warn(`  ⚠️  symlink failed for ${skillName}, falling back to copy: ${err.message}`);
      installSkillTracked(srcSkillDir, destSkillsDir, generation, entriesAcc);
      return;
    }
  } else {
    installSkillTracked(srcSkillDir, destSkillsDir, generation, entriesAcc);
  }
}

async function main() {
  if (doUninstall) {
    cmdUninstall();
    return;
  }
  if (doRollback) {
    cmdRollback();
    return;
  }

  const home = homedir();
  const detected = skipDetect
    ? AGENT_TARGETS
    : AGENT_TARGETS.filter((t) => {
        try {
          return t.detect(home);
        } catch {
          return false;
        }
      });

  const validToolIds = new Set(AGENT_TARGETS.map((t) => t.id));
  const unknownTools = tools.filter((id) => !validToolIds.has(id));
  if (unknownTools.length > 0) {
    console.error(`❌ Unknown --tool id(s): ${unknownTools.join(", ")}. Valid ids: ${[...validToolIds].join(", ")}`);
    process.exit(2);
  }
  const filtered = tools.length ? AGENT_TARGETS.filter((t) => tools.includes(t.id)) : detected;
  if (filtered.length === 0) {
    console.error("❌ No matching tools detected.");
    if (tools.length === 0) {
      console.error("   Use --all-tools to install for all known tools.");
      console.error("   Or specify --tool <id> for a specific tool.");
    }
    process.exit(1);
  }

  const resolvedOpts = await resolveInstallOptions({
    flags: {
      tier: selectedTier,
      tierExplicit,
      modelTier,
      modelTierExplicit,
      yes: yesFlag,
      dryRun,
      uninstall: doUninstall,
      rollback: doRollback,
      only: Boolean(onlyCategories),
      skills: Boolean(onlySkills),
    },
  });
  if (!resolvedOpts.ok) {
    console.error(`\n❌ ${resolvedOpts.error}`);
    process.exit(resolvedOpts.exitCode ?? 2);
  }
  selectedTier = resolvedOpts.tier;
  modelTier = resolvedOpts.modelTier;

  const tierLabel = onlySkills && !tierExplicit ? `${selectedTier} (not applied with --skills)` : selectedTier;
  console.log("📦 Skill Installer (Cross-Tool Distribution)\n");
  console.log(`Catalog: ${CATALOG_ROOT}`);
  console.log(`Platform: ${platform()}`);
  console.log(`Mode: ${useSymlink ? "symlink" : "copy"}${dryRun ? " (dry-run)" : ""} · tier: ${tierLabel} · model-tier: ${modelTier}\n`);

  const currentMf = loadManifest();
  const nextGen = (currentMf && currentMf.generation ? currentMf.generation : 0) + 1;
  const entriesAcc = [];

  console.log(`🔍 Detected ${filtered.length} tool(s): ${filtered.map((t) => t.name).join(", ")}\n`);

  const skills = collectSkills(CATALOG_ROOT);
  const showTierNote = selectedTier !== "full" && (!onlySkills || tierExplicit);
  console.log(`📚 Found ${skills.length} skills in catalog${showTierNote ? ` (tier: ${selectedTier})` : ""}${onlyCategories ? ` (filtered to: ${onlyCategories.join(", ")})` : ""}\n`);

  const deprecatedNames = skipDeprecated && pruneDeprecated ? collectDeprecatedNames(CATALOG_ROOT) : new Set();

  const seenInstallPaths = new Set();
  for (const agent of filtered) {
    const installPath = target ? agent.projectInstallPath(target) : agent.globalInstallPath(home);
    const normInstallPath = isWindows ? installPath.toLowerCase() : installPath;
    if (seenInstallPaths.has(normInstallPath)) {
      console.log(`\n→ ${agent.name}${target ? ` (project: ${target})` : " (global)"} — shares ${installPath} (already handled)`);
      continue;
    }
    seenInstallPaths.add(normInstallPath);
    console.log(`\n→ ${agent.name}${target ? ` (project: ${target})` : " (global)"}`);
    console.log(`  target: ${installPath}`);

    if (skipDeprecated && pruneDeprecated && currentMf) {
      pruneOwnedDeprecated(installPath, currentMf, deprecatedNames);
    }

    if (!dryRun && !existsSync(installPath)) {
      try {
        mkdirSync(installPath, { recursive: true });
        console.log(`  📁 created dir: ${installPath}`);
      } catch (err) {
        console.error(`  ❌ cannot create dir: ${err.message}`);
        continue;
      }
    }

    let copiedAny = !useSymlink;
    const beforeLen = entriesAcc.length;
    for (const skillDir of skills) {
      try {
        installSkill(skillDir, installPath, nextGen, entriesAcc);
      } catch (err) {
        console.error(`  ❌ ${basename(skillDir)}: ${err.message}`);
      }
    }
    for (let k = beforeLen; k < entriesAcc.length; k++) {
      if (entriesAcc[k].kind !== "symlink") {
        copiedAny = true;
        break;
      }
    }

    if (dryRun && !verbose) {
      console.log(`  [dry-run] planned: ${skills.length} skill(s) (${useSymlink ? "symlink" : "copy"})${!useSymlink ? " + _shared" : ""}`);
    }

    if (copiedAny) {
      const sharedSrc = join(CATALOG_ROOT, "_shared");
      if (existsSync(sharedSrc)) {
        const sharedDest = join(installPath, "_shared");
        if (dryRun) {
          if (verbose) {
            for (const f of walkFiles(sharedSrc)) {
              if (f.symlink || EXCLUDED_SHARED_FILES.has(f.rel)) continue;
              const d = join(sharedDest, f.rel);
              console.log(`  [dry-run] ${existsSync(d) ? "overwrite" : "create"} ${d}`);
            }
          }
        } else {
          installSkillTracked(sharedSrc, installPath, nextGen, entriesAcc);
          console.log(`  ✅ copied: _shared (shared script resources)`);
        }
      }
    }
  }

function injectActivationLayer({ target, filtered, home, nextGen, dryRun }) {
  const variant = detectVariant({ home, target, hasBinaryFn: hasBinary });
  const skillDirs = [...new Set(filtered.map((a) => relative(target, a.projectInstallPath(target)).split(sep).join("/")))];
  let kernelIdx = 0;
  const backupFn = (f) => backupPrevFile(f, nextGen, "kernel-" + ++kernelIdx);
  try {
    const injectResults = injectKernel({
      root: target,
      agentIds: filtered.map((a) => a.id),
      variant,
      modelTier,
      catalogRoot: CATALOG_ROOT,
      dryRun,
      backupFn,
    });
    const giResult = guardGitignore({ root: target, skillDirs, dryRun });
    const kernelRecord = dryRun ? null : summarizeKernel(variant, injectResults, giResult, modelTier);
    console.log(`\n🧠 Activation kernel (${variant}, model-tier: ${modelTier})${dryRun ? " — dry-run preview" : " →"}`);
    for (const r of injectResults) {
      const icon =
        r.status === "injected" || r.status === "create" ? "✨" : r.status === "updated" || r.status === "update" ? "♻️" : r.status === "error" ? "❌" : "✔️";
      console.log(`  ${icon} ${join(target, r.file)} [${r.status}]${r.message ? ` — ${r.message}` : ""}`);
    }
    console.log(`🛡️  .gitignore guard [${giResult.status}]: ${(giResult.entries || []).join(", ")}`);
    return { injectResults, giResult, kernelRecord };
  } catch (err) {
    // Skills are already copied; a channel problem must not orphan the install.
    console.warn(`\n⚠️  activation kernel skipped (error): ${err.message}`);
    return { injectResults: [], giResult: null, kernelRecord: null };
  }
}

function verifyActivation(target, injectResults, dryRun) {
  if (dryRun) {
    for (const r of injectResults) {
      if (r.status !== "error" && !r.status?.startsWith("skipped")) {
        console.log(`  [dry-run] verify planned for ${r.file}`);
      }
    }
    return;
  }
  for (const r of injectResults) {
    if (["injected", "updated", "unchanged"].includes(r.status)) {
      const filePath = join(target, r.file);
      try {
        const content = existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
        if (content.includes("skillsGV:kernel")) {
          console.log(`  [verify] ${r.file}: kernel marker verified`);
        } else {
          console.warn(`  [verify] ${r.file}: kernel marker missing`);
        }
      } catch (err) {
        console.warn(`  [verify] ${r.file}: error reading file (${err.message})`);
      }
    }
  }
  console.log(`    verify activation: run "node install.mjs --dry-run" or "pnpm doctor"`);
}

  // Activation layer (project installs): always-on kernel + .gitignore guard.
  // Runs BEFORE the dry-run early return so --dry-run previews it (judgment-day F:
  // the docs promise "dry-run shows what would happen" — that includes activation).
  // Bench lesson 2026-09-18: guidelines that only live in files an agent must
  // choose to read are never read — the kernel goes where the harness already
  // injects context (AGENTS.md / GEMINI.md / CLAUDE.md).
  let kernelRecord = null;
  if (!noKernel && target) {
    const activation = injectActivationLayer({ target, filtered, home, nextGen, dryRun });
    kernelRecord = activation.kernelRecord;
    verifyActivation(target, activation.injectResults, dryRun);
  } else if (noKernel) {
    console.log(`\n🧠 Activation kernel skipped (--no-kernel).`);
  }

  let harnessConfigRecord = null;
  if (emitHarness && target) {
    const hBackup = (f) => backupPrevFile(f, nextGen, "harness-config");
    const hRes = emitHarnessConfig({
      target,
      agentIds: filtered.map((a) => a.id),
      dryRun,
      backupFn: hBackup,
    });
    harnessConfigRecord = dryRun ? null : hRes.record;
    console.log(`\n🛡️  Harness config [${hRes.status}]${dryRun ? " (dry-run)" : ""}: ${hRes.message}`);
    if (!dryRun && (hRes.status === "created" || hRes.status === "updated")) {
      const giH = guardGitignore({ root: target, skillDirs: [], fileEntries: [HARNESS_SETTINGS_REL], dryRun: false });
      if (harnessConfigRecord) harnessConfigRecord.gitignore = giH;
    }
  } else if (emitHarness && !target) {
    console.log(`\n🛡️  Harness config skipped (global install; pass --target <dir> to apply locally).`);
  }

  if (dryRun) {
    console.log(`\n✨ Dry-run plan complete${verbose ? "" : " (pass --verbose for per-file lines)"}. Resolved: --tier ${selectedTier} --model-tier ${modelTier} (add --yes to skip prompts). No changes written.`);
    return;
  }

  commitGeneration(
    filtered.map((t) => t.id),
    useSymlink ? "symlink" : "copy",
    entriesAcc,
    nextGen,
    kernelRecord,
    harnessConfigRecord
  );
  console.log(`\n✨ Done. Restart your AI tools to load the new skills.`);
}

main().catch((err) => {
  console.error(`❌ Installer fatal error: ${err?.message || err}`);
  process.exit(1);
});
