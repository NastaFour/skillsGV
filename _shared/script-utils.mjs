/**
 * Shared utilities for skill scripts.
 * Used by: audit-auth.mjs, check-limiters.mjs, check-id-consistency.mjs,
 *          generate-frontend-types.mjs, check-env-loading.mjs,
 *          check-module-level-loads.mjs, validate-build-config.mjs
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve, dirname } from "node:path";
import { splitFrontmatter, getField, getNestedField, parseList, parseTriggers } from "./frontmatter.mjs";

/**
 * Derive the workspace-scoped turn cache file path.
 * Uses a 12-char SHA256 hex digest of resolved cwd, or returns overridePath if given.
 * @param {string} [cwd]
 * @param {string | null} [overridePath]
 * @returns {string}
 */
export function getTurnCachePath(cwd = process.cwd(), overridePath = null) {
  if (overridePath) return resolve(overridePath);
  const cwdHash = createHash("sha256").update(resolve(cwd)).digest("hex").slice(0, 12);
  return join(homedir(), `.skill-router-turn-${cwdHash}.json`);
}

/**
 * @typedef {Object} Issue
 * @property {"error"|"warning"|"info"} severity
 * @property {string} check
 * @property {string} msg
 * @property {string} [file]
 * @property {number} [line]
 */

/**
 * @typedef {Object} ScriptResult
 * @property {Issue[]} issues
 * @property {number} errors
 * @property {number} warnings
 * @property {number} info
 * @property {boolean} ok
 */

/**
 * Walk all files matching a filter (recursive).
 * @param {string} dir
 * @param {(name: string) => boolean} filter
 * @returns {string[]}
 */
export function walkFiles(dir, filter) {
  const out = [];
  const stat = statSafe(dir);
  if (!stat || !stat.isDirectory()) return out;
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === ".git" || e.name === "dist" || e.name === "build") continue;
      out.push(...walkFiles(full, filter));
    } else if (e.isFile() && filter(e.name)) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Read file as UTF-8 string, stripping BOM if present.
 * @param {string} filePath
 * @returns {string}
 */
export function readFileUtf8(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString("utf8");
  }
  return buf.toString("utf8");
}

/**
 * Parse frontmatter from a markdown file.
 * Delegates to `_shared/frontmatter.mjs` (`splitFrontmatter`).
 * @param {string} content
 * @returns {{ front: string, body: string } | null}
 */
export function parseFrontmatter(content) {
  return splitFrontmatter(content);
}

export { splitFrontmatter, getField, getNestedField, parseList, parseTriggers };

/**
 * @param {string} p
 * @returns {import("node:fs").Stats | null}
 */
function statSafe(p) {
  try {
    return statSync(p);
  } catch {
    return null;
  }
}

/**
 * Format and print a ScriptResult to console (or JSON when --json is passed).
 * @param {ScriptResult} result
 * @param {string} scriptName
 * @param {{ json?: boolean }} [opts]
 */
export function printResult(result, scriptName, opts = {}) {
  const useJson = opts.json ?? process.argv.includes("--json");
  if (useJson) {
    console.log(JSON.stringify({ script: scriptName, ...result }));
    return;
  }
  const cwd = process.cwd();
  console.log(`\n📋 ${scriptName} — ${result.issues.length} issue(s)\n`);
  if (result.issues.length === 0) {
    console.log("  ✅ No issues found\n");
    return;
  }
  for (const i of result.issues) {
    const icon = i.severity === "error" ? "🔴" : i.severity === "warning" ? "🟡" : "🔵";
    const fileStr = i.file ? ` ${relative(cwd, i.file)}${i.line ? `:${i.line}` : ""}` : "";
    console.log(`  ${icon} [${i.check}]${fileStr}`);
    console.log(`     ${i.msg}`);
  }
  console.log(`\n📊 ${result.errors} errors · ${result.warnings} warnings · ${result.info} info\n`);
}

/**
 * Exit with code based on result (0 if ok, 1 if errors).
 * @param {ScriptResult} result
 */
export function exitFromResult(result) {
  process.exit(result.errors > 0 ? 1 : 0);
}

/**
 * Build a ScriptResult from an array of Issues.
 * @param {Issue[]} issues
 * @returns {ScriptResult}
 */
export function buildResult(issues) {
  let errors = 0, warnings = 0, info = 0;
  for (const i of issues) {
    if (i.severity === "error") errors++;
    else if (i.severity === "warning") warnings++;
    else info++;
  }
  return { issues, errors, warnings, info, ok: errors === 0 };
}

/**
 * Find the project root by walking up from a start dir looking for a marker file.
 * Prioritizes monorepo-specific markers (pnpm-workspace.yaml, turbo.json) over
 * package.json, which can appear in subdirectories like .opencode/.
 * @param {string} [startDir]
 * @param {string[]} [markers]
 * @returns {string | null}
 */
export function findProjectRoot(startDir, markers) {
  // Default: prioritize monorepo root markers, then package.json with apps/ dir
  const checks = markers || ["pnpm-workspace.yaml", "turbo.json"];
  let dir = resolve(startDir || process.cwd());
  for (let i = 0; i < 20; i++) {
    // Check specific markers first
    if (checks.some((m) => existsSync(join(dir, m)))) return dir;
    // Fallback: package.json + apps/ directory (workspace root heuristic)
    if (existsSync(join(dir, "package.json")) && existsSync(join(dir, "apps"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

const WIN_SHELL_META_RE = /[&|<>^%!"\r\n]/;

/**
 * Run a command safely with a hard timeout (default 15s).
 * Preferred form: `runScriptGuarded(bin, argsArray, opts)` — executes with
 * `shell: false` on all platforms so arguments can never be interpreted by a shell.
 * On Windows, `pnpm` is a `.cmd` shim (Node 20+ throws EINVAL with `shell: false`),
 * so `cmd.exe /d /s /c pnpm ...args` is used ONLY after rejecting any shell metacharacters.
 *
 * Legacy single-string form `runScriptGuarded(cmdString, opts)` is retained for
 * backward compatibility, splitting via shell only on Windows.
 *
 * @param {string} binOrCmd
 * @param {string[] | { timeoutMs?: number, cwd?: string }} [argsOrOpts]
 * @param {{ timeoutMs?: number, cwd?: string }} [maybeOpts]
 * @returns {Promise<{ stdout: string, stderr: string, timedOut: boolean, code: number | null }>}
 */
export async function runScriptGuarded(binOrCmd, argsOrOpts = [], maybeOpts = {}) {
  const { spawn } = await import("node:child_process");
  const isArrayMode = Array.isArray(argsOrOpts);
  const args = isArrayMode ? argsOrOpts.map((a) => String(a)) : [];
  const opts = isArrayMode ? (maybeOpts || {}) : (argsOrOpts || {});
  const timeoutMs = opts.timeoutMs ?? 15000;

  return new Promise((resolveP) => {
    let child;
    try {
      const spawnOpts = { cwd: opts.cwd, stdio: ["ignore", "pipe", "pipe"] };
      if (isArrayMode) {
        const isWinCmdShim = process.platform === "win32" && /^(?:pnpm|npm|npx)(?:\.cmd)?$/i.test(binOrCmd);
        if (isWinCmdShim) {
          if (args.some((a) => WIN_SHELL_META_RE.test(a))) {
            resolveP({ stdout: "", stderr: "Rejected unsafe shell metacharacter in Windows cmd shim argument", timedOut: false, code: 2 });
            return;
          }
          child = spawn("cmd.exe", ["/d", "/s", "/c", binOrCmd, ...args], { ...spawnOpts, shell: false });
        } else {
          child = spawn(binOrCmd, args, { ...spawnOpts, shell: false });
        }
      } else {
        child = spawn(binOrCmd, { ...spawnOpts, shell: process.platform === "win32" });
      }
    } catch (err) {
      resolveP({ stdout: "", stderr: String(err), timedOut: false, code: 1 });
      return;
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill("SIGKILL"); } catch {}
    }, timeoutMs);
    child.stdout.on("data", (d) => { stdout += d.toString(); });
    child.stderr.on("data", (d) => { stderr += d.toString(); });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolveP({ stdout, stderr, timedOut, code });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolveP({ stdout, stderr: stderr + String(err), timedOut, code: 1 });
    });
  });
}

/**
 * Normalize raw script output into a ScriptResult. Use after runScriptGuarded
 * when the child's stdout might not be valid JSON / might be plain text.
 * @param {{ stdout: string, stderr: string, timedOut: boolean, code: number | null }} raw
 * @returns {import("./script-utils").ScriptResult}
 */
export function normalizeScriptOutput(raw) {
  if (raw.timedOut) {
    return { issues: [{ severity: "error", check: "timeout", msg: "script exceeded timeout and was killed" }], errors: 1, warnings: 0, info: 0, ok: false };
  }
  // Try parse stdout as ScriptResult JSON
  try {
    const parsed = JSON.parse(raw.stdout);
    if (parsed && "issues" in parsed && "errors" in parsed) return parsed;
  } catch {}
  // Synthesize wrapper from raw stderr/stdout tail
  const tail = (raw.stderr || raw.stdout).slice(-500);
  return { issues: [{ severity: "error", check: "raw-output", msg: tail }], errors: 1, warnings: 0, info: 0, ok: false };
}

/**
 * Exit guarded: like exitFromResult but never hangs. Wraps exit in a try/catch.
 * Use in scripts that may hang on I/O.
 * @param {import("./script-utils").ScriptResult} result
 * @param {number} [timeoutMs]
 */
export function exitFromResultGuarded(result, timeoutMs = 15000) {
  const timer = setTimeout(() => process.exit(2), timeoutMs);
  try {
    process.exit(result.errors > 0 ? 1 : 0);
  } catch {
    clearTimeout(timer);
    process.exit(1);
  }
}
