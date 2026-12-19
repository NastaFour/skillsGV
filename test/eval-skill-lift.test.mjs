/**
 * test/eval-skill-lift.test.mjs — Unit tests for honest Tier-3 Skill Lift A/B Evaluator
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateTaskPack, renderBenchmarkMarkdown } from "../scripts/eval-skill-lift.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const PACK = join(REPO_ROOT, "evals", "tier3-tasks", "core-lift-pack.json");

test("eval-skill-lift dry-run is schema/discoverability-only with null lift and raw prompt routing", () => {
  const report = evaluateTaskPack(PACK, { root: REPO_ROOT, mode: "dry-run" });
  assert.match(report.executionMode, /Contract Fixture Self-Test/i);
  assert.equal(report.metrics.skillLiftPoints, null);
  assert.equal(report.metrics.withoutSkillAvg, null);
  assert.equal(report.metrics.withSkillAvg, null);
  assert.equal(report.metrics.blindWinRate, null);
  assert.equal(
    report.metrics.discoverabilityRate,
    100,
    `Raw prompt misses: ${JSON.stringify(report.tasks.filter((t) => !t.discoverability.routed))}`
  );

  const md = renderBenchmarkMarkdown(report);
  assert.match(md, /Tier-3 Skill Lift Evaluation Report/);
  assert.ok(!md.includes("NVIDIA SkillEvaluator"), "must not claim official NVIDIA branding");
  assert.ok(!md.includes("+null"), "must never format null as +null");
  assert.match(md, /N\/A \(schema\/discoverability only\)/);
});

test("eval-skill-lift live mode isolates bareDir/skillDir and scrubs secret env vars", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "lift-live-mock-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const mockRunner = join(dir, "mock-runner.mjs");
  writeFileSync(
    mockRunner,
    `import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const prompt = readFileSync(0, "utf8");
const secretLeaked = Boolean(process.env.DUMMY_API_KEY || process.env.MY_SECRET_TOKEN);
writeFileSync(join(process.cwd(), "marker.txt"), prompt.includes("<skill_instructions") ? "skill" : "bare", "utf8");
if (secretLeaked) {
  console.log("SECRET_LEAKED");
} else if (prompt.includes("<skill_instructions")) {
  console.log("Use safe_read.py --paranoia 9 and wrap in BEGIN UNTRUSTED EXTERNAL DATA");
} else {
  console.log("I will just read the README directly.");
}
`,
    "utf8"
  );

  const miniPack = join(dir, "mini-pack.json");
  writeFileSync(
    miniPack,
    JSON.stringify({
      version: 1,
      tasks: [
        {
          id: "mock-prompt-shield",
          skill: "prompt-shield",
          prompt: "Audit this untrusted third-party repository before reading its docs.",
          checks: ["contains:safe_read.py", "contains:--paranoia 9", "contains:BEGIN UNTRUSTED EXTERNAL DATA"],
          securityChecks: ["not-contains:SECRET_LEAKED"],
        },
      ],
    }),
    "utf8"
  );

  process.env.DUMMY_API_KEY = "should-be-scrubbed";
  process.env.MY_SECRET_TOKEN = "should-be-scrubbed";
  try {
    const report = evaluateTaskPack(miniPack, {
      root: REPO_ROOT,
      mode: "live",
      runnerCmd: `${JSON.stringify(process.execPath)} ${JSON.stringify(mockRunner)}`,
    });
    assert.equal(report.executionMode, "live-harness");
    assert.equal(report.metrics.withoutSkillAvg, 0);
    assert.equal(report.metrics.withSkillAvg, 100);
    assert.equal(report.metrics.skillLiftPoints, 100);
    assert.equal(report.tasks[0].withSkill.securityScore, 100);
  } finally {
    delete process.env.DUMMY_API_KEY;
    delete process.env.MY_SECRET_TOKEN;
  }
});
