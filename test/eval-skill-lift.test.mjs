/**
 * test/eval-skill-lift.test.mjs — Unit tests for NVIDIA Tier-3 Skill Lift A/B Evaluator
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateTaskPack, renderBenchmarkMarkdown } from "../scripts/eval-skill-lift.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const PACK = join(REPO_ROOT, "evals", "tier3-tasks", "core-lift-pack.json");

test("eval-skill-lift dry-run computes positive Skill Lift, live Discoverability, and honest BENCHMARK.md", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "lift-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const report = evaluateTaskPack(PACK, { root: REPO_ROOT, mode: "dry-run" });
  assert.match(report.executionMode, /dry-run-contract/i);
  assert.doesNotMatch(report.executionMode, /Gemini 3\.8 Flash/i);
  assert.ok(report.tasksEvaluated >= 4);
  assert.ok(report.metrics.skillLiftPoints > 0, `expected positive Skill Lift, got ${report.metrics.skillLiftPoints}`);
  assert.equal(report.metrics.discoverabilityRate, 100);

  const md = renderBenchmarkMarkdown(report);
  assert.match(md, /NVIDIA SkillEvaluator Tier-3 Benchmark Report/);
  assert.match(md, /Skill Lift/);
});
