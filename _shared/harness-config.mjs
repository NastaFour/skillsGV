/**
 * harness-config.mjs — Opt-in Claude Code local harness hardening (`.claude/settings.local.json`).
 *
 * Emits ONLY universally destructive deny rules (never bans `npm`, `npx`, or `.env` globally).
 * Targets `.claude/settings.local.json` (gitignored) instead of team-tracked `.claude/settings.json`.
 * Mirrors `kernel-inject.mjs` fail-closed guards: symlinks, UTF-16/NUL buffers, non-object JSON,
 * and JSONC/invalid JSON are skipped without modifying user files.
 */

import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  renameSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";

export const HARNESS_SETTINGS_REL = ".claude/settings.local.json";

export const UNIVERSAL_DENY_RULES = Object.freeze([
  "Bash(rm -rf /*)",
  "Bash(curl * | *sh)",
  "Bash(wget * | *sh)",
  "Read(**/*id_rsa*)",
  "Read(**/*id_ed25519*)",
]);

function sha256Buffer(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function isSymlink(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function isBinaryOrUtf16(buf) {
  if (buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff))) {
    return true;
  }
  return buf.includes(0);
}

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

function writeFileAtomic(filePath, content) {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  writeFileSync(tmp, content, "utf8");
  renameSync(tmp, filePath);
}

function detectEol(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function formatJson(obj, eol) {
  const body = JSON.stringify(obj, null, 2) + "\n";
  return eol === "\r\n" ? body.replace(/\n/g, "\r\n") : body;
}

/**
 * Safely merge universal destructive deny rules into `.claude/settings.local.json`.
 * Returns `{ status, record, message }`.
 */
export function emitHarnessConfig({
  target,
  agentIds = [],
  dryRun = false,
  backupFn = null,
  denyRules = UNIVERSAL_DENY_RULES,
}) {
  if (!target || !agentIds.includes("claude-code")) {
    return { status: "not-applicable", record: null, message: "claude-code not selected" };
  }

  const absPath = join(target, HARNESS_SETTINGS_REL);
  if (isSymlink(absPath)) {
    return { status: "skipped-symlink", record: null, message: "refusing to modify symlinked settings file" };
  }

  let createdFile = true;
  let eol = "\n";
  let existingObj = {};
  let rawBuf = null;

  if (existsSync(absPath)) {
    createdFile = false;
    try {
      rawBuf = readFileSync(absPath);
    } catch (err) {
      return { status: "error", record: null, message: `failed reading settings file: ${err.message}` };
    }
    if (isBinaryOrUtf16(rawBuf)) {
      return { status: "skipped-encoding", record: null, message: "refusing to modify UTF-16/binary file" };
    }
    const rawText = rawBuf.toString("utf8");
    eol = detectEol(rawText);
    const cleaned = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
    try {
      const parsed = JSON.parse(cleaned);
      if (!isPlainObject(parsed)) {
        return { status: "skipped-invalid-json", record: null, message: "existing JSON root is not an object" };
      }
      existingObj = parsed;
    } catch {
      return {
        status: "skipped-invalid-json",
        record: null,
        message: "existing settings file is invalid JSON or JSONC; left untouched",
      };
    }
  }

  const permissions = isPlainObject(existingObj.permissions) ? { ...existingObj.permissions } : {};
  const currentDeny = Array.isArray(permissions.deny) ? [...permissions.deny] : [];
  const currentSet = new Set(currentDeny);
  const addedDeny = [];

  for (const rule of denyRules) {
    if (!currentSet.has(rule)) {
      currentDeny.push(rule);
      currentSet.add(rule);
      addedDeny.push(rule);
    }
  }

  if (!createdFile && addedDeny.length === 0) {
    return {
      status: "unchanged",
      record: {
        file: HARNESS_SETTINGS_REL,
        createdFile: false,
        prevBackup: null,
        wroteSha256: sha256Buffer(rawBuf),
        managedDeny: [],
      },
      message: "all universal deny rules already present",
    };
  }

  const mergedObj = {
    ...existingObj,
    permissions: {
      ...permissions,
      deny: currentDeny,
    },
  };
  const nextText = formatJson(mergedObj, eol);
  const nextBuf = Buffer.from(nextText, "utf8");

  if (dryRun) {
    return {
      status: createdFile ? "create" : "update",
      record: null,
      message: `${addedDeny.length} deny rule(s) planned in ${HARNESS_SETTINGS_REL}`,
    };
  }

  let prevBackup = null;
  if (!createdFile && typeof backupFn === "function") {
    try {
      prevBackup = backupFn(absPath);
    } catch (err) {
      return { status: "error", record: null, message: `backup failed: ${err.message}` };
    }
  }

  try {
    writeFileAtomic(absPath, nextText);
  } catch (err) {
    return { status: "error", record: null, message: `write failed: ${err.message}` };
  }

  return {
    status: createdFile ? "created" : "updated",
    record: {
      file: HARNESS_SETTINGS_REL,
      createdFile,
      prevBackup,
      wroteSha256: sha256Buffer(nextBuf),
      managedDeny: addedDeny,
    },
    message: `${addedDeny.length} deny rule(s) applied to ${HARNESS_SETTINGS_REL}`,
  };
}

/**
 * Surgically remove ONLY skillsGV-managed deny rules from `.claude/settings.local.json`.
 */
export function removeHarnessConfig({ target, record, dryRun = false }) {
  if (!record || !record.file) {
    return { status: "noop", failed: false, removedCount: 0, message: "no harness config recorded" };
  }
  const absPath = join(target, record.file);
  if (!existsSync(absPath)) {
    return { status: "already-absent", failed: false, removedCount: 0, message: "file already absent" };
  }
  if (isSymlink(absPath)) {
    return { status: "retained-symlink", failed: true, removedCount: 0, message: "refusing to modify symlink" };
  }

  let rawBuf;
  try {
    rawBuf = readFileSync(absPath);
  } catch (err) {
    return { status: "error", failed: true, removedCount: 0, message: err.message };
  }
  if (isBinaryOrUtf16(rawBuf)) {
    return { status: "retained-encoding", failed: true, removedCount: 0, message: "encoding changed to UTF-16/binary" };
  }

  const rawText = rawBuf.toString("utf8");
  const eol = detectEol(rawText);
  const cleaned = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  let obj;
  try {
    obj = JSON.parse(cleaned);
    if (!isPlainObject(obj)) throw new Error("root not object");
  } catch {
    return {
      status: "retained-invalid-json",
      failed: true,
      removedCount: 0,
      message: "settings file became invalid JSON/JSONC; retained for manual review",
    };
  }

  const managed = new Set(Array.isArray(record.managedDeny) ? record.managedDeny : []);
  let removedCount = 0;

  if (managed.size > 0 && isPlainObject(obj.permissions) && Array.isArray(obj.permissions.deny)) {
    const filteredDeny = obj.permissions.deny.filter((entry) => {
      if (managed.has(entry)) {
        removedCount++;
        return false;
      }
      return true;
    });
    if (filteredDeny.length === 0) {
      delete obj.permissions.deny;
    } else {
      obj.permissions.deny = filteredDeny;
    }
    if (Object.keys(obj.permissions).length === 0) {
      delete obj.permissions;
    }
  }

  if (record.createdFile && Object.keys(obj).length === 0) {
    if (dryRun) {
      return { status: "delete", failed: false, removedCount, message: `would delete ${record.file}` };
    }
    rmSync(absPath, { force: true });
    return { status: "deleted", failed: false, removedCount, message: `deleted empty ${record.file}` };
  }

  if (removedCount === 0) {
    return { status: "unchanged", failed: false, removedCount: 0, message: "no managed deny rules remained" };
  }

  if (dryRun) {
    return { status: "strip", failed: false, removedCount, message: `would strip ${removedCount} deny rule(s)` };
  }

  writeFileAtomic(absPath, formatJson(obj, eol));
  return { status: "stripped", failed: false, removedCount, message: `stripped ${removedCount} managed deny rule(s)` };
}

/**
 * Roll back `.claude/settings.local.json`:
 * - If byte-identical to what skillsGV wrote: restore backup or delete newly created file.
 * - Otherwise (user edited post-install): degrade safely to surgical removal of managed rules.
 */
export function rollbackHarnessConfig({ target, record, metaDir, dryRun = false }) {
  if (!record || !record.file) {
    return { status: "noop", failed: false, removedCount: 0, message: "no harness config recorded" };
  }
  const absPath = join(target, record.file);
  if (!existsSync(absPath)) {
    return { status: "already-absent", failed: false, removedCount: 0, message: "file already absent" };
  }
  if (isSymlink(absPath)) {
    return { status: "retained-symlink", failed: true, removedCount: 0, message: "refusing to modify symlink" };
  }

  const curBuf = readFileSync(absPath);
  const unchanged = Boolean(record.wroteSha256 && sha256Buffer(curBuf) === record.wroteSha256);

  if (unchanged && record.createdFile) {
    if (dryRun) {
      return { status: "delete", failed: false, removedCount: (record.managedDeny || []).length, message: `would delete ${record.file}` };
    }
    rmSync(absPath, { force: true });
    return { status: "deleted", failed: false, removedCount: (record.managedDeny || []).length, message: `deleted ${record.file}` };
  }

  if (unchanged && record.prevBackup && metaDir) {
    const backupAbs = resolve(metaDir, record.prevBackup);
    if (existsSync(backupAbs)) {
      if (dryRun) {
        return { status: "restore", failed: false, removedCount: (record.managedDeny || []).length, message: `would restore ${record.file}` };
      }
      writeFileAtomic(absPath, readFileSync(backupAbs, "utf8"));
      rmSync(backupAbs, { force: true });
      return { status: "restored", failed: false, removedCount: (record.managedDeny || []).length, message: `restored ${record.file}` };
    }
  }

  return removeHarnessConfig({ target, record, dryRun });
}
