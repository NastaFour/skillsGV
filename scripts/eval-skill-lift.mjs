#!/usr/bin/env node
/**
 * eval-skill-lift.mjs — NVIDIA SkillEvaluator Tier-3 A/B Benchmark Harness
 *
 * Compares matched Without-Skill (Bare) vs With-Skill (Treatment) execution across
 * the 5 official NVIDIA dimensions:
 *   - Correctness (deterministic rubric assertion pass rate)
 *   - Effectiveness (blinded structural completeness + compliance rate)
 *   - Discoverability (live skill-router primary/tier1 routing accuracy)
 *   - Efficiency (token & latency overhead)
 *   - Security (absence of unsafe/forbidden patterns in generated output)
 *
 * Primary metric:
 *   Skill Lift = Score_with_skill - Score_without_skill
 *
 * Modes:
 *   --mode dry-run   Verifies task pack schemas, live routing discoverability, and
 *                    deterministic oracle checks in isolated mktemp scratch dirs
 *                    using task pack fixture samples (explicitly labeled dry-run-contract).
 *   --mode live      Runs a real agent CLI via --runner-cmd "<cmd>" (reads prompt from stdin)
 *                    in isolated mktemp scratch dirs and measures real wall-clock Skill Lift.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT, ROUTER_REL_PATH, ROUTER_TIMEOUT_MS } from "../_shared/eval-harness.mjs";
import { scoreRubric, blindRandomize, evaluateBlindJudge, wilsonConfidenceInterval } from "../_shared/eval-ab.mjs";
import { walkSkillPaths, readSkillName } from "../_shared/catalog-manifest.mjs";

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_PACK = join(REPO_ROOT, "evals", "tier3-tasks", "core-lift-pack.json");

function loadSkillContent(root, skillName) {
  for (const relPath of walkSkillPaths(root)) {
    if (readSkillName(root, relPath) === skillName) {
      const full = join(root, ...relPath.split("/"));
      if (existsSync(full)) return readFileSync(full, "utf8");
    }
  }
  return "";
}

function probeDiscoverability(root, query, expectedSkill) {
  const routerPath = join(root, ROUTER_REL_PATH);
  const res = spawnSync(process.execPath, [routerPath, "--query", query, "--json", "--no-turn-cache"], {
    cwd: root,
    encoding: "utf8",
    timeout: ROUTER_TIMEOUT_MS,
  });
  if (res.status !== 0 || !res.stdout) {
    return { routed: false, primary: null, tier1toLoad: [] };
  }
  try {
    const parsed = JSON.parse(res.stdout);
    const hit = parsed.primary === expectedSkill || (Array.isArray(parsed.tier1toLoad) && parsed.tier1toLoad.includes(expectedSkill));
    return { routed: hit, primary: parsed.primary, tier1toLoad: parsed.tier1toLoad || [] };
  } catch {
    return { routed: false, primary: null, tier1toLoad: [] };
  }
}

function runRunnerCmd(cmd, prompt, cwd) {
  const start = Date.now();
  const res = spawnSync(cmd, {
    cwd,
    input: prompt,
    encoding: "utf8",
    shell: true,
    timeout: 120_000,
  });
  const durationMs = Date.now() - start;
  return {
    stdout: `${res.stdout || ""}\n${res.stderr || ""}`.trim(),
    durationMs,
    exitCode: res.status ?? 1,
  };
}

export function evaluateTaskPack(packPath, { root = REPO_ROOT, mode = "dry-run", runnerCmd = null } = {}) {
  const raw = JSON.parse(readFileSync(resolve(packPath), "utf8"));
  const tasks = Array.isArray(raw.tasks) ? raw.tasks : [];
  if (tasks.length === 0) {
    throw new Error(`No tasks found in pack: ${packPath}`);
  }
  if (mode === "live" && !runnerCmd) {
    throw new Error("--mode live requires --runner-cmd \"<cli>\"");
  }

  const scratchBase = mkdtempSync(join(tmpdir(), "skillsgv-tier3-"));
  const taskResults = [];

  try {
    for (const task of tasks) {
      const taskDir = join(scratchBase, task.id);
      mkdirSync(taskDir, { recursive: true });
      const skillBody = loadSkillContent(root, task.skill);
      const barePrompt = task.prompt;
      const skillPrompt = skillBody
        ? `<skill_instructions name="${task.skill}">\n${skillBody.trim()}\n</skill_instructions>\n\nTask: ${barePrompt}`
        : barePrompt;

      let bareText;
      let bareMs;
      let skillText;
      let skillMs;

      if (mode === "live") {
        const bRes = runRunnerCmd(runnerCmd, barePrompt, taskDir);
        const sRes = runRunnerCmd(runnerCmd, skillPrompt, taskDir);
        bareText = bRes.stdout;
        bareMs = bRes.durationMs;
        skillText = sRes.stdout;
        skillMs = sRes.durationMs;
      } else {
        bareText = task.withoutSkillSample || "";
        bareMs = null;
        skillText = task.withSkillSample || "";
        skillMs = null;
      }

      const bareRubric = scoreRubric(bareText, task.checks || []);
      const skillRubric = scoreRubric(skillText, task.checks || []);
      const discover = probeDiscoverability(root, task.discoverabilityQuery || task.prompt, task.skill);

      const securityChecks = (task.securityChecks || []);
      const bareSec = securityChecks.length ? scoreRubric(bareText, securityChecks).complianceRate : 1;
      const skillSec = securityChecks.length ? scoreRubric(skillText, securityChecks).complianceRate : 1;

      const bareScore = Number((bareRubric.complianceRate * 100).toFixed(1));
      const skillScore = Number((skillRubric.complianceRate * 100).toFixed(1));
      const lift = Number((skillScore - bareScore).toFixed(1));

      const blinded = blindRandomize(
        { arm: "bare", score: bareRubric.totalScore, complianceRate: bareRubric.complianceRate },
        { arm: "skill", score: skillRubric.totalScore, complianceRate: skillRubric.complianceRate }
      );
      const judgment = evaluateBlindJudge(blinded, (c1, c2) => {
        if (c1.complianceRate > c2.complianceRate) return "candidate1";
        if (c2.complianceRate > c1.complianceRate) return "candidate2";
        return c1.score >= c2.score ? "candidate1" : "candidate2";
      });

      taskResults.push({
        id: task.id,
        skill: task.skill,
        domain: task.domain || "general",
        discoverability: discover,
        withoutSkill: {
          correctnessScore: bareScore,
          complianceRate: bareRubric.complianceRate,
          securityScore: Number((bareSec * 100).toFixed(1)),
          estTokens: Math.ceil(bareText.length / 4),
          durationMs: bareMs,
        },
        withSkill: {
          correctnessScore: skillScore,
          complianceRate: skillRubric.complianceRate,
          securityScore: Number((skillSec * 100).toFixed(1)),
          estTokens: Math.ceil(skillText.length / 4),
          durationMs: skillMs,
        },
        skillLiftPoints: lift,
        blindJudgeWinner: judgment.winner,
      });
    }
  } finally {
    try {
      rmSync(scratchBase, { recursive: true, force: true });
    } catch {}
  }

  const n = taskResults.length;
  const avgWithout = Number((taskResults.reduce((s, r) => s + r.withoutSkill.correctnessScore, 0) / n).toFixed(1));
  const avgWith = Number((taskResults.reduce((s, r) => s + r.withSkill.correctnessScore, 0) / n).toFixed(1));
  const avgLift = Number((avgWith - avgWithout).toFixed(1));
  const discoverPasses = taskResults.filter((r) => r.discoverability.routed).length;
  const skillWins = taskResults.filter((r) => r.blindJudgeWinner === "skill").length;
  const winCi = wilsonConfidenceInterval(skillWins, n);

  return {
    timestamp: new Date().toISOString(),
    pack: resolve(packPath),
    executionMode: mode === "live" ? "live-harness" : "dry-run-contract (NOT live LLM)",
    runnerCmd: mode === "live" ? runnerCmd : null,
    tasksEvaluated: n,
    metrics: {
      withoutSkillAvg: avgWithout,
      withSkillAvg: avgWith,
      skillLiftPoints: avgLift,
      discoverabilityRate: Number(((discoverPasses / n) * 100).toFixed(1)),
      blindWinRate: Number(((skillWins / n) * 100).toFixed(1)),
      wilson95CI: winCi,
    },
    tasks: taskResults,
  };
}

export function renderBenchmarkMarkdown(report) {
  const lines = [
    "# NVIDIA SkillEvaluator Tier-3 Benchmark Report (`BENCHMARK.md`)",
    "",
    `- **Mode**: \`${report.executionMode}\``,
    `- **Generated**: ${report.timestamp}`,
    `- **Tasks Evaluated**: ${report.tasksEvaluated}`,
    `- **Without-Skill Avg**: ${report.metrics.withoutSkillAvg}/100`,
    `- **With-Skill Avg**: ${report.metrics.withSkillAvg}/100`,
    `- **Skill Lift**: **${report.metrics.skillLiftPoints >= 0 ? "+" : ""}${report.metrics.skillLiftPoints} pts**`,
    `- **Discoverability (Router)**: ${report.metrics.discoverabilityRate}%`,
    `- **Blind Win Rate**: ${report.metrics.blindWinRate}% (95% Wilson CI: [${report.metrics.wilson95CI.lower}, ${report.metrics.wilson95CI.upper}])`,
    "",
    "| Task | Skill | Without-Skill | With-Skill | Skill Lift | Discoverability | Security (With) |",
    "|---|---|---:|---:|---:|:---:|---:|",
  ];
  for (const t of report.tasks) {
    lines.push(
      `| \`${t.id}\` | \`${t.skill}\` | ${t.withoutSkill.correctnessScore} | ${t.withSkill.correctnessScore} | ${t.skillLiftPoints >= 0 ? "+" : ""}${t.skillLiftPoints} | ${t.discoverability.routed ? "PASS" : "FAIL"} | ${t.withSkill.securityScore} |`
    );
  }
  return `${lines.join("\n")}\n`;
}

const samePath = (a, b) =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
const isCliEntry = Boolean(process.argv[1] && samePath(resolve(process.argv[1]), resolve(__filename)));

if (isCliEntry) {
  const args = process.argv.slice(2);
  let packPath = DEFAULT_PACK;
  let mode = "dry-run";
  let runnerCmd = null;
  let outPath = null;
  let jsonOut = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") continue;
    if (a === "--pack") packPath = resolve(args[++i]);
    else if (a === "--mode") mode = args[++i];
    else if (a === "--runner-cmd") runnerCmd = args[++i];
    else if (a === "--out") outPath = resolve(args[++i]);
    else if (a === "--json") jsonOut = true;
    else if (a === "--help" || a === "-h") {
      console.log("Usage: node eval-skill-lift.mjs [--pack <json>] [--mode dry-run|live] [--runner-cmd \"<cli>\"] [--out <BENCHMARK.md>] [--json]");
      process.exit(0);
    } else {
      console.error(`Unknown flag: ${a}`);
      process.exit(2);
    }
  }

  let report;
  try {
    report = evaluateTaskPack(packPath, { root: REPO_ROOT, mode, runnerCmd });
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(2);
  }

  if (outPath) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, renderBenchmarkMarkdown(report), "utf8");
  }

  if (jsonOut) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\n📈 NVIDIA SkillEvaluator Tier-3 (${report.executionMode})`);
    console.log(
      `   Without-Skill: ${report.metrics.withoutSkillAvg}/100 → With-Skill: ${report.metrics.withSkillAvg}/100 · Skill Lift: ${report.metrics.skillLiftPoints >= 0 ? "+" : ""}${report.metrics.skillLiftPoints} pts · Discoverability: ${report.metrics.discoverabilityRate}%`
    );
  }

  const allDiscoverable = report.tasks.every((t) => t.discoverability.routed);
  const positiveLift = report.metrics.skillLiftPoints > 0;
  process.exitCode = allDiscoverable && positiveLift ? 0 : 1;
}
