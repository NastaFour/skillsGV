import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { scanMobileAntipatterns } from "../05-frontend/expo-production-auditor/scripts/check-mobile-antipatterns.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const APPLY_JOURNAL = join(ROOT, "00-meta-skills", "sdd-apply", "scripts", "apply-journal.mjs");
const UI_DIFF = join(ROOT, "05-frontend", "ui-diff", "scripts", "ui-diff.mjs");
const VERIFY_FE = join(ROOT, "05-frontend", "design-driven", "scripts", "verify-frontend-gates.mjs");
const TOKEN_AUDIT = join(ROOT, "05-frontend", "design-driven", "scripts", "token-audit.mjs");
const CHECK_LIMITERS = join(ROOT, "04-backend", "rate-limiting-design", "scripts", "check-limiters.mjs");
const CHECK_MOD_LOADS = join(ROOT, "05-frontend", "lazy-loading-patterns", "scripts", "check-module-level-loads.mjs");
const CHECK_NOTIF = join(ROOT, "04-backend", "notifications-multichannel", "scripts", "check-notifications.mjs");
const GEN_TYPES = join(ROOT, "04-backend", "prisma-frontend-types", "scripts", "generate-frontend-types.mjs");
const CHECK_MOTION = join(ROOT, "05-frontend", "motion-framer", "scripts", "check-motion.mjs");
const ROSTER_APPLY = join(ROOT, "00-meta-skills", "agent-roster", "scripts", "apply.mjs");
const SET_MODELS = join(ROOT, "00-meta-skills", "agent-roster", "scripts", "set-models.mjs");

function tempDir(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("apply-journal: rejects NaN --wait, missing @evidence exits 2 without creating journal, verify is read-only", (t) => {
  const repo = tempDir(t, "aj-hard-");
  const badWait = spawnSync(process.execPath, [APPLY_JOURNAL, "status", "--repo-root", repo, "--change", "x", "--wait", "abc"], { encoding: "utf8" });
  assert.equal(badWait.status, 2);

  const missingEv = spawnSync(process.execPath, [APPLY_JOURNAL, "record", "--repo-root", repo, "--change", "x", "--unit", "u1", "--evidence", `@${join(repo, "nope.json")}`], { encoding: "utf8" });
  assert.equal(missingEv.status, 2);
  assert.ok(!existsSync(join(repo, "openspec")), "Failed --evidence must NOT create journal dir");

  const verifyMissing = spawnSync(process.execPath, [APPLY_JOURNAL, "verify", "--repo-root", repo, "--change", "x"], { encoding: "utf8" });
  assert.ok(verifyMissing.stdout.includes("journal-dir-missing"), `Expected journal-dir-missing report: ${verifyMissing.stdout}`);
  assert.ok(!existsSync(join(repo, "openspec")), "verify must NOT create dirs or lockfiles on missing journal");
});

test("ui-diff: process.exit happens AFTER finally block and missing flags exit 2", () => {
  const src = readFileSync(UI_DIFF, "utf8");
  const finallyIdx = src.lastIndexOf("} finally {");
  const exitAfterIdx = src.indexOf("process.exit(exitCode);", finallyIdx);
  assert.ok(finallyIdx > 0 && exitAfterIdx > finallyIdx, "process.exit must execute AFTER finally cleanup!");
  assert.equal(spawnSync(process.execPath, [UI_DIFF, "--viewports"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [UI_DIFF, "--themes"], { encoding: "utf8" }).status, 2);
});

test("verify-frontend-gates: scans root index.html for zoom-disabled viewport meta tag", (t) => {
  const web = tempDir(t, "fe-html-");
  mkdirSync(join(web, "src"), { recursive: true });
  writeFileSync(join(web, "src", "main.ts"), "export const ok = 1;\n", "utf8");
  writeFileSync(join(web, "index.html"), '<!doctype html><html><head><meta name="viewport" content="width=device-width, maximum-scale=1, user-scalable=no"></head><body></body></html>\n', "utf8");
  const res = spawnSync(process.execPath, [VERIFY_FE, "--srcDir", join(web, "src"), "--webDir", web, "--skip-build-config", "--json"], { encoding: "utf8" });
  assert.equal(res.status, 1, res.stdout);
  assert.ok(res.stdout.includes("zoom-disabled-viewport"), `Expected zoom-disabled-viewport in: ${res.stdout}`);
});

test("token-audit: respects data-token-audit-ignore placed on a line ABOVE className=", (t) => {
  const src = tempDir(t, "ta-back-");
  writeFileSync(join(src, "Card.tsx"), 'export const Card = () => (\n  <div\n    data-token-audit-ignore\n    className="bg-white"\n  />\n);\n', "utf8");
  const res = spawnSync(process.execPath, [TOKEN_AUDIT, "--srcDir", src], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout || res.stderr);
});

test("check-limiters: allows compliant separate authLimiter and sessionLimiter in one route file", (t) => {
  const dir = tempDir(t, "lim-ok-");
  writeFileSync(
    join(dir, "auth.routes.ts"),
    [
      'router.post("/login", authLimiter, loginHandler);',
      'router.get("/me", sessionLimiter, meHandler);',
    ].join("\n"),
    "utf8"
  );
  const res = spawnSync(process.execPath, [CHECK_LIMITERS, "--srcDir", dir], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout || res.stderr);
});

test("check-module-level-loads: flags export const loadStripe and allows loadStripe inside function", (t) => {
  const src = tempDir(t, "modload-");
  writeFileSync(
    join(src, "stripe.ts"),
    [
      'export const stripe = loadStripe("pk_test_123");',
      "export function getStripe() {",
      '  const s = loadStripe("pk_test_123");',
      "  return s;",
      "}",
    ].join("\n"),
    "utf8"
  );
  const res = spawnSync(process.execPath, [CHECK_MOD_LOADS, "--srcDir", src], { encoding: "utf8" });
  assert.equal(res.status, 1, res.stdout);
  assert.ok(res.stdout.includes("line 1"), `Expected line 1 flagged: ${res.stdout}`);
  assert.ok(!res.stdout.includes("line 3"), `Did not expect line 3 inside function flagged: ${res.stdout}`);
});

test("check-notifications: skips providers\\ files on Windows and POSIX", (t) => {
  const src = tempDir(t, "notif-");
  mkdirSync(join(src, "providers"), { recursive: true });
  writeFileSync(join(src, "providers", "email.ts"), "resend.emails.send({ to: 'a' });\n", "utf8");
  const res = spawnSync(process.execPath, [CHECK_NOTIF, "--srcDir", src], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout || res.stderr);
  assert.ok(!res.stdout.includes("direct-provider-call"), res.stdout);
});

test("generate-frontend-types: emits Prisma array fields (String[], Post[])", (t) => {
  const dir = tempDir(t, "prisma-arr-");
  const schema = join(dir, "schema.prisma");
  const out = join(dir, "types.ts");
  writeFileSync(schema, "model User {\n  id String @id\n  tags String[]\n  email String?\n}\n", "utf8");
  const res = spawnSync(process.execPath, [GEN_TYPES, "--schemaPath", schema, "--outputPath", out], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout || res.stderr);
  const generated = readFileSync(out, "utf8");
  assert.ok(generated.includes("tags: string[];"), `Missing tags: string[] in:\n${generated}`);
});

test("check-mobile-antipatterns: allows multiline static require() and method auth.require(x)", () => {
  const code = [
    "const ok = auth.require(user);",
    "const img = require(",
    "  './logo.png'",
    ");",
  ].join("\n");
  const issues = scanMobileAntipatterns(code, "App.tsx");
  assert.equal(issues.filter((i) => i.check.includes("require")).length, 0, JSON.stringify(issues));
});

test("check-motion: detects imports from motion/react", (t) => {
  const src = tempDir(t, "mot-react-");
  writeFileSync(join(src, "Box.tsx"), 'import { motion } from "motion/react";\nexport const Box = () => <motion.div />;\n', "utf8");
  const res = spawnSync(process.execPath, [CHECK_MOTION, "--srcDir", src], { encoding: "utf8" });
  assert.ok(res.stdout.includes("no-reduced-motion"), `Expected motion/react warning: ${res.stdout}`);
});

test("agent-roster apply.mjs: --apply --json actually writes changes to OpenCode config", (t) => {
  const dir = tempDir(t, "roster-aj-");
  const cfg = join(dir, "opencode.json");
  writeFileSync(cfg, JSON.stringify({ agent: { "gentle-orchestrator": {} } }, null, 2), "utf8");
  const res = spawnSync(process.execPath, [ROSTER_APPLY, "--runtime", "opencode", "--config", cfg, "--apply", "--json"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const out = JSON.parse(res.stdout);
  assert.equal(out.applied, true);
  assert.ok(existsSync(cfg));
  const written = JSON.parse(readFileSync(cfg, "utf8"));
  assert.ok(written.agent["gentle-orchestrator"].model, "Expected model written after --apply --json");
});

test("agent-roster set-models.mjs: --save-profile does NOT mutate active profile", (t) => {
  const dir = tempDir(t, "setm-prof-");
  const profPath = join(dir, "profiles.json");
  const initial = {
    current: "default",
    profiles: {
      default: {
        strong: "orig/strong",
        mid: "orig/mid",
        cheap: "orig/cheap",
        flash: "orig/cheap",
        "sdd-strong": "orig/strong",
        "sdd-mid": "orig/mid",
        "sdd-cheap": "orig/cheap",
      },
    },
  };
  const cfgPath = join(dir, "opencode.json");
  writeFileSync(cfgPath, JSON.stringify({ agent: { "gentle-orchestrator": {} } }, null, 2), "utf8");
  writeFileSync(profPath, JSON.stringify(initial, null, 2), "utf8");
  const res = spawnSync(process.execPath, [SET_MODELS, "--profiles", profPath, "--strong", "test/new-strong", "--save-profile", "sandbox-exp", "--apply", "--no-sync"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const after = JSON.parse(readFileSync(profPath, "utf8"));
  assert.equal(after.profiles.default.strong, "orig/strong", "Active profile must NOT be mutated by --save-profile!");
  assert.equal(after.profiles["sandbox-exp"].strong, "test/new-strong", "Saved profile must contain the new override!");
});
