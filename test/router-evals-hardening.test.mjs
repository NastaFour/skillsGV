import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { PHASE3_CRITIC_ONLY_SKILLS } from "../00-meta-skills/skill-router/scripts/skill-router.mjs";
import { evaluateTaskPack } from "../scripts/eval-skill-lift.mjs";
import { getField } from "../_shared/frontmatter.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const ROUTER = join(ROOT, "00-meta-skills", "skill-router", "scripts", "skill-router.mjs");
const REPLAY = join(ROOT, "00-meta-skills", "skill-router", "scripts", "router-replay.mjs");
const DOCTOR = join(ROOT, "00-meta-skills", "catalog-doctor", "scripts", "catalog-doctor.mjs");
const VALIDATOR = join(ROOT, "00-meta-skills", "skill-validator", "scripts", "validate-skills.mjs");

function tempDir(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("skill-router: nextjs-15 does NOT trigger deprecatedHit nextjs", () => {
  const res = spawnSync(process.execPath, [ROUTER, "--query", "debug nextjs-15 with playwright", "--json", "--no-turn-cache"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.equal(out.deprecatedHit, null, `Expected null deprecatedHit, got: ${res.stdout}`);
  assert.notEqual(out.primary, null);
});

test("skill-router: PHASE3_CRITIC_ONLY_SKILLS includes mobile & ui-diff critics", () => {
  for (const name of ["ui-diff", "frontend-debugging-protocol", "expo-production-auditor", "mobile-automation-mcp"]) {
    assert.ok(PHASE3_CRITIC_ONLY_SKILLS.has(name), `Missing ${name} in PHASE3_CRITIC_ONLY_SKILLS`);
  }
});

test("skill-router, router-replay, catalog-doctor: missing CLI args exit 2", () => {
  assert.equal(spawnSync(process.execPath, [ROUTER, "--query"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [ROUTER, "--diff"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [REPLAY, "--timeout", "abc"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [DOCTOR, "--check"], { encoding: "utf8" }).status, 2);
});

test("eval-skill-lift: exact ties return tie and crashed non-zero runners fail not-contains checks", (t) => {
  const dir = tempDir(t, "lift-tie-");
  const pack = join(dir, "pack.json");
  writeFileSync(
    pack,
    JSON.stringify({
      tasks: [
        {
          id: "t-crash",
          skill: "odd-workflow",
          prompt: "do something",
          checks: ["not-contains:FORBIDDEN"],
        },
      ],
    }),
    "utf8"
  );
  const crashCmd = `"${process.execPath}" -e "process.exit(1)"`;
  const report = evaluateTaskPack(pack, { root: ROOT, mode: "live", runnerCmd: crashCmd });
  assert.equal(report.tasks[0].withoutSkill.correctnessScore, 0, "Crashed bare arm must score 0, not pass not-contains");
  assert.equal(report.tasks[0].withSkill.correctnessScore, 0, "Crashed skill arm must score 0, not pass not-contains");
  assert.equal(report.tasks[0].blindJudgeWinner, "tie", "Exact tie must return tie, not candidate1");
});

test("frontmatter: unwrapQuotes preserves multi-token quoted list and getField handles zero-indent lists", () => {
  const fm = [
    'allowed-tools: "Read", "Write"',
    "triggers:",
    "- alpha",
    "- beta",
    "name: demo",
  ].join("\n");
  assert.equal(getField(fm, "allowed-tools"), '"Read", "Write"');
  const triggers = getField(fm, "triggers");
  assert.ok(triggers.includes("- alpha") && triggers.includes("- beta"), `Lost zero-indent list items: ${triggers}`);
});

test("validate-skills: strips #anchor and link titles before checking relative references", (t) => {
  const dir = tempDir(t, "val-anchor-");
  const skillDir = join(dir, "00-test", "anchor-skill");
  mkdirSync(join(skillDir, "references"), { recursive: true });
  writeFileSync(join(skillDir, "references", "guide.md"), "# Guide\n\n## Section\n", "utf8");
  const skillMd = join(skillDir, "SKILL.md");
  writeFileSync(
    skillMd,
    [
      "---",
      "name: anchor-skill",
      'description: "Test anchor refs. Do NOT use for production."',
      "license: MIT",
      "compatibility: Node 20+",
      "allowed-tools: Read",
      "metadata:",
      '  version: "1.0.0"',
      "---",
      "",
      "See [section](references/guide.md#section) and [titled](references/guide.md \"Guide Title\").",
      "",
    ].join("\n"),
    "utf8"
  );
  const res = spawnSync(process.execPath, [VALIDATOR, dir, "--json"], { encoding: "utf8" });
  const parsed = JSON.parse(res.stdout);
  const skillEntry = parsed.results.find((r) => r.file.includes("anchor-skill"));
  assert.ok(skillEntry, `Expected anchor-skill result in: ${res.stdout}`);
  const broken = skillEntry.issues.filter((i) => i.check === "broken-reference");
  assert.deepEqual(broken, [], `Unexpected broken-reference warnings: ${JSON.stringify(broken)}`);
});
