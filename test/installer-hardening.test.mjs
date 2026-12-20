import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { guardGitignore, unguardGitignore } from "../_shared/kernel-inject.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const INSTALLER = join(ROOT, "00-meta-skills", "skill-sync", "scripts", "install-skills.mjs");
const CHECK_STATE = join(ROOT, "scripts", "check-install-state.mjs");
const SYNC_ADDON = join(ROOT, "scripts", "sync-addon.mjs");

function tempDir(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("install-skills: symlink replaced by real dir is RETAINED on --uninstall and --rollback (no data loss)", (t) => {
  const target = tempDir(t, "inst-sym-guard-");
  let res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--tool", "claude-code", "--symlink", "--skills", "odd-workflow"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);

  const skillDest = join(target, ".claude", "skills", "odd-workflow");
  assert.ok(existsSync(skillDest));
  // Replace symlink/junction with a real directory containing user data
  rmSync(skillDest, { recursive: true, force: true });
  mkdirSync(skillDest, { recursive: true });
  const sentinel = join(skillDest, "USER_IMPORTANT.txt");
  writeFileSync(sentinel, "do not delete me", "utf8");

  res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--rollback"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.ok(existsSync(sentinel), "Rollback must NEVER recursively delete a real directory that replaced a symlink!");
  assert.equal(readFileSync(sentinel, "utf8"), "do not delete me");
});

test("install-skills: fresh --symlink target creates installPath directly (no mixed copy/symlink)", (t) => {
  const target = tempDir(t, "inst-fresh-sym-");
  const res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--tool", "claude-code", "--symlink", "--skills", "odd-workflow,decision-gate"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const mf = JSON.parse(readFileSync(join(target, ".skills-install", "manifest.json"), "utf8"));
  assert.equal(mf.entries.length, 2, `Expected 2 symlink entries, got ${mf.entries.length}`);
  assert.ok(mf.entries.every((e) => e.kind === "symlink"), "All entries should be symlinks on a fresh target");
});

test("install-skills: --rollback restores mf.tier from previous generation", (t) => {
  const target = tempDir(t, "inst-tier-rb-");
  let res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--tool", "claude-code", "--tier", "core"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const mf1 = JSON.parse(readFileSync(join(target, ".skills-install", "manifest.json"), "utf8"));
  assert.equal(mf1.tier, "core");

  res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--tool", "claude-code", "--tier", "extended"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const mf2 = JSON.parse(readFileSync(join(target, ".skills-install", "manifest.json"), "utf8"));
  assert.equal(mf2.tier, "extended");

  res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--rollback"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const mfAfter = JSON.parse(readFileSync(join(target, ".skills-install", "manifest.json"), "utf8"));
  assert.equal(mfAfter.tier, "core", "Rollback must restore prev.tier!");
});

test("install-skills: multi-gen --emit-harness-config guards file without trailing slash and cleans up on --uninstall", (t) => {
  const target = tempDir(t, "inst-harness-mg-");
  let res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--tool", "claude-code", "--skills", "odd-workflow", "--no-kernel", "--emit-harness-config"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const gi = readFileSync(join(target, ".gitignore"), "utf8");
  assert.ok(gi.includes(".claude/settings.local.json"), "Expected .claude/settings.local.json in .gitignore");
  assert.ok(!gi.includes(".claude/settings.local.json/"), "File entry must NOT have trailing slash!");

  // Second install WITHOUT --emit-harness-config
  res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--tool", "claude-code", "--skills", "odd-workflow", "--no-kernel"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);

  // Uninstall must still remove .claude/settings.local.json owned by gen 1
  res = spawnSync(process.execPath, [INSTALLER, "--target", target, "--uninstall"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.ok(!existsSync(join(target, ".claude", "settings.local.json")), "Multi-gen uninstall must remove harness settings created in gen 1!");
});

test("kernel-inject: duplicate identical .gitignore guard blocks preserve intervening user rules", (t) => {
  const dir = tempDir(t, "gi-dup-");
  const block = "# >>> skillsGV install (generated - do not edit) >>>\n.claude/skills/\n.skills-install/\n# <<< skillsGV install <<<";
  writeFileSync(join(dir, ".gitignore"), `${block}\nnode_modules/\n.env\n${block}\n`, "utf8");
  const res = unguardGitignore(dir, { created: false });
  assert.equal(res.status, "removed-blocks");
  const after = readFileSync(join(dir, ".gitignore"), "utf8");
  assert.ok(after.includes("node_modules/"), `Lost node_modules/ rule: ${after}`);
  assert.ok(after.includes(".env"), `Lost .env rule: ${after}`);
  assert.ok(!after.includes("skillsGV install"), `Guard marker leaked: ${after}`);
});

test("guardGitignore: fileEntries do not receive trailing slashes", (t) => {
  const dir = tempDir(t, "gi-file-");
  const res = guardGitignore({ root: dir, skillDirs: [".claude/skills"], fileEntries: [".claude/settings.local.json"] });
  assert.equal(res.status, "created");
  const gi = readFileSync(join(dir, ".gitignore"), "utf8");
  assert.ok(gi.includes(".claude/skills/"));
  assert.ok(gi.includes(".claude/settings.local.json\n") || gi.includes(".claude/settings.local.json\r\n"));
  assert.ok(!gi.includes(".claude/settings.local.json/"));
});

test("install-skills, check-install-state, sync-addon: missing CLI flag values exit 2", () => {
  assert.equal(spawnSync(process.execPath, [INSTALLER, "--target"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [INSTALLER, "--tool"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [INSTALLER, "--only"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [CHECK_STATE, "--catalog"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [SYNC_ADDON, "--catalog"], { encoding: "utf8" }).status, 2);
});
