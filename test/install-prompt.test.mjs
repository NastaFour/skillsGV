import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { resolveInstallOptions } from "../_shared/install-prompt.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const INSTALLER = join(ROOT, "00-meta-skills", "skill-sync", "scripts", "install-skills.mjs");

function makeIo(rawInput) {
  const input = new PassThrough();
  const output = new PassThrough();
  let printed = "";
  output.on("data", (d) => { printed += d.toString("utf8"); });
  if (rawInput !== null) {
    input.end(rawInput);
  }
  return { input, output, getOutput: () => printed };
}

test("install-prompt: non-TTY defaults to full + frontier, small defaults to core", async () => {
  const r1 = await resolveInstallOptions({ tty: false, env: {}, flags: {} });
  assert.deepEqual(r1, { ok: true, prompted: false, modelTier: "frontier", tier: "full" });

  const r2 = await resolveInstallOptions({ tty: false, env: {}, flags: { modelTier: "small", modelTierExplicit: true } });
  assert.deepEqual(r2, { ok: true, prompted: false, modelTier: "small", tier: "core" });

  const r3 = await resolveInstallOptions({ tty: false, env: {}, flags: { modelTier: "small", modelTierExplicit: true, tier: "full", tierExplicit: true } });
  assert.deepEqual(r3, { ok: true, prompted: false, modelTier: "small", tier: "full" });
});

test("install-prompt: --yes, CI=1, dryRun, only, skills bypass prompts even on TTY", async () => {
  for (const [env, flags] of [
    [{ CI: "1" }, {}],
    [{}, { yes: true }],
    [{}, { dryRun: true }],
    [{}, { only: true }],
    [{}, { skills: true }],
    [{}, { tierExplicit: true, tier: "core", modelTierExplicit: true, modelTier: "frontier" }],
  ]) {
    const io = makeIo("");
    const r = await resolveInstallOptions({ tty: true, env, flags, io });
    assert.equal(r.ok, true);
    assert.equal(r.prompted, false);
    assert.equal(io.getOutput(), "");
  }
});

test("install-prompt: TTY Enter+Enter resolves frontier + full", async () => {
  const io = makeIo("\n\n");
  const r = await resolveInstallOptions({ tty: true, env: {}, flags: {}, io });
  assert.deepEqual(r, { ok: true, prompted: true, modelTier: "frontier", tier: "full" });
});

test("install-prompt: TTY 2+Enter resolves small + core", async () => {
  const io = makeIo("2\n\n");
  const r = await resolveInstallOptions({ tty: true, env: {}, flags: {}, io });
  assert.deepEqual(r, { ok: true, prompted: true, modelTier: "small", tier: "core" });
});

test("install-prompt: TTY 1+2 resolves frontier + extended", async () => {
  const io = makeIo("1\n2\n");
  const r = await resolveInstallOptions({ tty: true, env: {}, flags: {}, io });
  assert.deepEqual(r, { ok: true, prompted: true, modelTier: "frontier", tier: "extended" });
});

test("install-prompt: partial flag --tier core asks only model-tier", async () => {
  const io = makeIo("2\n");
  const r = await resolveInstallOptions({ tty: true, env: {}, flags: { tier: "core", tierExplicit: true }, io });
  assert.deepEqual(r, { ok: true, prompted: true, modelTier: "small", tier: "core" });
  assert.ok(io.getOutput().includes("Model tier:"));
  assert.ok(!io.getOutput().includes("Catalog tier:"));
});

test("install-prompt: 3 invalid inputs return exitCode 2", async () => {
  const io = makeIo("bad\n9\nnope\n");
  const r = await resolveInstallOptions({ tty: true, env: {}, flags: {}, io });
  assert.equal(r.ok, false);
  assert.equal(r.exitCode, 2);
});

test("install-prompt: EOF mid-prompt aborts with exitCode 130", async () => {
  const io = makeIo("");
  const r = await resolveInstallOptions({ tty: true, env: {}, flags: {}, io });
  assert.equal(r.ok, false);
  assert.equal(r.aborted, true);
  assert.equal(r.exitCode, 130);
});

test("install-skills CLI: --dry-run prints resolved full + frontier defaults and --yes hint", () => {
  const res = spawnSync(process.execPath, [INSTALLER, "--dry-run", "--all-tools"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.ok(res.stdout.includes("tier: full · model-tier: frontier"), `Missing resolved header: ${res.stdout}`);
  assert.ok(res.stdout.includes("Resolved: --tier full --model-tier frontier (add --yes to skip prompts)"), `Missing hint: ${res.stdout}`);
});
