/**
 * test/harness-config.test.mjs — Unit & CLI tests for opt-in Claude Code local harness hardening
 * and installer strict exit codes / quiet dry-run hygiene.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  emitHarnessConfig,
  removeHarnessConfig,
  rollbackHarnessConfig,
  HARNESS_SETTINGS_REL,
  UNIVERSAL_DENY_RULES,
} from "../_shared/harness-config.mjs";

const INSTALLER = resolve("00-meta-skills/skill-sync/scripts/install-skills.mjs");

function makeDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "harness-cfg-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("emitHarnessConfig creates .claude/settings.local.json with universal deny rules only and is idempotent", (t) => {
  const root = makeDir(t);
  const res1 = emitHarnessConfig({ target: root, agentIds: ["claude-code"] });
  assert.equal(res1.status, "created");
  assert.ok(res1.record);
  const settingsPath = join(root, HARNESS_SETTINGS_REL);
  assert.equal(existsSync(settingsPath), true);
  const parsed = JSON.parse(readFileSync(settingsPath, "utf8"));
  assert.deepEqual(parsed.permissions.deny, [...UNIVERSAL_DENY_RULES]);
  assert.ok(!parsed.permissions.deny.some((r) => r.includes("npm")));
  assert.ok(!parsed.permissions.deny.some((r) => r.includes(".env")));

  const res2 = emitHarnessConfig({ target: root, agentIds: ["claude-code"] });
  assert.equal(res2.status, "unchanged");
  assert.deepEqual(res2.record.managedDeny, []);
});

test("emitHarnessConfig preserves user keys and removeHarnessConfig strips only managed rules", (t) => {
  const root = makeDir(t);
  const settingsPath = join(root, HARNESS_SETTINGS_REL);
  mkdirSync(join(root, ".claude"), { recursive: true });
  writeFileSync(
    settingsPath,
    JSON.stringify({ model: "custom", permissions: { allow: ["Bash(git status)"], deny: ["Read(secrets.txt)"] } }, null, 2),
    "utf8"
  );
  const metaDir = makeDir(t);
  const backupFn = (abs) => {
    const dest = join(metaDir, "prev.json");
    writeFileSync(dest, readFileSync(abs));
    return "prev.json";
  };

  const emitRes = emitHarnessConfig({ target: root, agentIds: ["claude-code"], backupFn });
  assert.equal(emitRes.status, "updated");

  // Simulate user editing after install (rollback must degrade to surgical strip).
  const afterEmit = JSON.parse(readFileSync(settingsPath, "utf8"));
  afterEmit.userAdded = true;
  writeFileSync(settingsPath, JSON.stringify(afterEmit, null, 2) + "\n", "utf8");

  const rbRes = rollbackHarnessConfig({ target: root, record: emitRes.record, metaDir });
  assert.equal(rbRes.status, "stripped");
  const finalObj = JSON.parse(readFileSync(settingsPath, "utf8"));
  assert.equal(finalObj.model, "custom");
  assert.equal(finalObj.userAdded, true);
  assert.deepEqual(finalObj.permissions.allow, ["Bash(git status)"]);
  assert.deepEqual(finalObj.permissions.deny, ["Read(secrets.txt)"]);
});

test("rollbackHarnessConfig restores exact backup when file is untouched", (t) => {
  const root = makeDir(t);
  const metaDir = makeDir(t);
  const settingsPath = join(root, HARNESS_SETTINGS_REL);
  mkdirSync(join(root, ".claude"), { recursive: true });
  const original = JSON.stringify({ permissions: { allow: ["Read(**)"] } }, null, 2) + "\n";
  writeFileSync(settingsPath, original, "utf8");

  const emitRes = emitHarnessConfig({
    target: root,
    agentIds: ["claude-code"],
    backupFn: (abs) => {
      writeFileSync(join(metaDir, "orig.json"), readFileSync(abs));
      return "orig.json";
    },
  });
  assert.equal(emitRes.status, "updated");

  const rbRes = rollbackHarnessConfig({ target: root, record: emitRes.record, metaDir });
  assert.equal(rbRes.status, "restored");
  assert.equal(readFileSync(settingsPath, "utf8"), original);
});

test("emitHarnessConfig fails closed on JSONC/invalid JSON without touching file", (t) => {
  const root = makeDir(t);
  const settingsPath = join(root, HARNESS_SETTINGS_REL);
  mkdirSync(join(root, ".claude"), { recursive: true });
  const jsonc = `{ // user comment\n  "permissions": { "deny": [] }\n}\n`;
  writeFileSync(settingsPath, jsonc, "utf8");

  const res = emitHarnessConfig({ target: root, agentIds: ["claude-code"] });
  assert.equal(res.status, "skipped-invalid-json");
  assert.equal(res.record, null);
  assert.equal(readFileSync(settingsPath, "utf8"), jsonc);

  const rmRes = removeHarnessConfig({
    target: root,
    record: { file: HARNESS_SETTINGS_REL, createdFile: false, managedDeny: ["Read(**/*id_rsa*)"] },
  });
  assert.equal(rmRes.failed, true);
  assert.equal(rmRes.status, "retained-invalid-json");
  assert.equal(readFileSync(settingsPath, "utf8"), jsonc);
});

test("install-skills.mjs exits 2 on unknown --tool and summarizes --dry-run quietly", () => {
  assert.throws(
    () =>
      execFileSync(process.execPath, [INSTALLER, "--tool", "nonexistent-agent", "--dry-run"], {
        encoding: "utf8",
        stdio: "pipe",
      }),
    (err) => err.status === 2 && /Unknown --tool id/i.test(err.stderr)
  );

  const out = execFileSync(process.execPath, [INSTALLER, "--dry-run", "--all-tools", "--tier", "core"], {
    encoding: "utf8",
  });
  assert.match(out, /\[dry-run\] planned: \d+ skill\(s\)/);
  assert.ok(!out.includes("[dry-run] create "), "default --dry-run must be quiet without --verbose");
});
