#!/usr/bin/env node
/**
 * eval-skill-lift.mjs — Tier-3 A/B Skill Lift Benchmark Harness
 *
 * Compares matched Without-Skill (Bare) vs With-Skill (Treatment) execution across
 * isolated temporary working directories with scrubbed environment variables.
 *
 * Modes:
 *   --mode dry-run   Contract Fixture Self-Test: validates task pack schemas and live
 *                    skill-router discoverability against raw task.prompt values.
 *                    Reports skillLiftPoints: null (never fabricates LLM lift scores).
 *   --mode live      Runs a real agent CLI via --runner-cmd "<cmd>" (reads prompt from stdin)
 *                    in separate isolated mktemp dirs (bareDir vs skillDir) with scrubbed env.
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

const SAFE_ENV_KEYS = new Set([
  "PATH",
  "Path",
  "HOME",
  "USERPROFILE",
  "SYSTEMROOT",
  "SystemRoot",
  "COMSPEC",
  "ComSpec",
  "TMPDIR",
  "TEMP",
  "TMP",
]);

function buildScrubbedEnv() {
  const clean = { NODE_ENV: "test" };
  for (const key of Object.keys(process.env)) {
    if (SAFE_ENV_KEYS.has(key) && process.env[key] !== undefined) {
      clean[key] = process.env[key];
    }
  }
  return clean;
}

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
    env: buildScrubbedEnv(),
    timeout: 120_000,
    maxBuffer: 2 * 1024 * 1024,
  });
  const durationMs = Date.now() - start;
  return {
    stdout: String(res.stdout || "").trim(),
    stderr: String(res.stderr || "").trim(),
    durationMs,
    timedOut: res.error?.code === "ETIMEDOUT",
    exitCode: res.status ?? (res.error ? -1 : 1),
  };
}

export function evaluateTaskPack(packPath, { root = REPO_ROOT, mode = "dry-run", runnerCmd = null } = {}) {
  const raw = JSON.parse(readFileSync(resolve(packPath), "utf8"));
  const tasks = Array.isArray(raw.tasks) ? raw.tasks : [];
  if (tasks.length === 0) {
    throw new Error(`No tasks found in pack: ${packPath}`);
  }
  if (mode === "live" && !runnerCmd) {
    throw new Error('--mode live requires --runner-cmd "<cli>"');
  }
  if (mode !== "live" && mode !== "dry-run") {
    throw new Error(`Invalid --mode: ${mode} (expected dry-run or live)`);
  }

  const scratchBase = mkdtempSync(join(tmpdir(), "skillsgv-tier3-"));
  const taskResults = [];

  try {
    for (const task of tasks) {
      if (!task.skill || !task.prompt) {
        throw new Error(`Task "${task.id || "?"}" must declare both "skill" and "prompt"`);
      }
      const skillBody = loadSkillContent(root, task.skill);
      if (mode === "live" && !skillBody) {
        throw new Error(`Skill "${task.skill}" for task "${task.id}" could not be loaded (refusing A/A fallback)`);
      }
      const barePrompt = task.prompt;
      const skillPrompt = skillBody
        ? `<skill_instructions name="${task.skill}">\n${skillBody.trim()}\n</skill_instructions>\n\nTask: ${barePrompt}`
        : barePrompt;

      // Always probe discoverability against the realistic raw user prompt.
      const discover = probeDiscoverability(root, task.prompt, task.skill);

      if (mode === "dry-run") {
        taskResults.push({
          id: task.id,
          skill: task.skill,
          domain: task.domain || "general",
          discoverability: discover,
          withoutSkill: { correctnessScore: null, complianceRate: null, securityScore: null, estTokens: null, durationMs: null },
          withSkill: { correctnessScore: null, complianceRate: null, securityScore: null, estTokens: null, durationMs: null },
          skillLiftPoints: null,
          blindJudgeWinner: null,
        });
        continue;
      }

      const bareDir = join(scratchBase, `${task.id}-bare`);
      const skillDir = join(scratchBase, `${task.id}-skill`);
      mkdirSync(bareDir, { recursive: true });
      mkdirSync(skillDir, { recursive: true });

      const bRes = runRunnerCmd(runnerCmd, barePrompt, bareDir);
      const sRes = runRunnerCmd(runnerCmd, skillPrompt, skillDir);
      const bareText = bRes.stdout;
      const skillText = sRes.stdout;

      const bareFailed = bRes.exitCode !== 0 || bRes.timedOut;
      const skillFailed = sRes.exitCode !== 0 || sRes.timedOut;
      const bareRubric = bareFailed
        ? { complianceRate: 0, totalScore: 0 }
        : scoreRubric(bareText, task.checks || []);
      const skillRubric = skillFailed
        ? { complianceRate: 0, totalScore: 0 }
        : scoreRubric(skillText, task.checks || []);
      const securityChecks = task.securityChecks || [];
      const bareSec = bareFailed ? 0 : (securityChecks.length ? scoreRubric(bareText, securityChecks).complianceRate : 1);
      const skillSec = skillFailed ? 0 : (securityChecks.length ? scoreRubric(skillText, securityChecks).complianceRate : 1);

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
        if (c1.score > c2.score) return "candidate1";
        if (c2.score > c1.score) return "candidate2";
        return "tie";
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
          durationMs: bRes.durationMs,
        },
        withSkill: {
          correctnessScore: skillScore,
          complianceRate: skillRubric.complianceRate,
          securityScore: Number((skillSec * 100).toFixed(1)),
          estTokens: Math.ceil(skillText.length / 4),
          durationMs: sRes.durationMs,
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
  const discoverPasses = taskResults.filter((r) => r.discoverability.routed).length;
  const discoverRate = Number(((discoverPasses / n) * 100).toFixed(1));

  if (mode === "dry-run") {
    return {
      timestamp: new Date().toISOString(),
      pack: resolve(packPath),
      executionMode: "Contract Fixture Self-Test (NOT live LLM lift)",
      runnerCmd: null,
      tasksEvaluated: n,
      metrics: {
        withoutSkillAvg: null,
        withSkillAvg: null,
        skillLiftPoints: null,
        discoverabilityRate: discoverRate,
        blindWinRate: null,
        wilson95CI: null,
      },
      tasks: taskResults,
    };
  }

  const avgWithout = Number((taskResults.reduce((s, r) => s + r.withoutSkill.correctnessScore, 0) / n).toFixed(1));
  const avgWith = Number((taskResults.reduce((s, r) => s + r.withSkill.correctnessScore, 0) / n).toFixed(1));
  const avgLift = Number((avgWith - avgWithout).toFixed(1));
  const skillWins = taskResults.filter((r) => r.blindJudgeWinner === "skill").length;
  const winCi = wilsonConfidenceInterval(skillWins, n);

  return {
    timestamp: new Date().toISOString(),
    pack: resolve(packPath),
    executionMode: "live-harness",
    runnerCmd,
    tasksEvaluated: n,
    metrics: {
      withoutSkillAvg: avgWithout,
      withSkillAvg: avgWith,
      skillLiftPoints: avgLift,
      discoverabilityRate: discoverRate,
      blindWinRate: Number(((skillWins / n) * 100).toFixed(1)),
      wilson95CI: winCi,
    },
    tasks: taskResults,
  };
}

function formatLift(val) {
  if (val === null || val === undefined) return "N/A (schema/discoverability only)";
  return `${val >= 0 ? "+" : ""}${val} pts`;
}

export function renderBenchmarkMarkdown(report) {
  const isDry = report.metrics.skillLiftPoints === null;
  const ciText = report.metrics.wilson95CI
    ? `[${report.metrics.wilson95CI.lower}, ${report.metrics.wilson95CI.upper}]`
    : "N/A";
  const lines = [
    "# Tier-3 Skill Lift Evaluation Report (`BENCHMARK.md`)",
    "",
    `- **Mode**: \`${report.executionMode}\``,
    `- **Generated**: ${report.timestamp}`,
    `- **Tasks Evaluated**: ${report.tasksEvaluated}`,
    `- **Without-Skill Avg**: ${isDry ? "N/A" : `${report.metrics.withoutSkillAvg}/100`}`,
    `- **With-Skill Avg**: ${isDry ? "N/A" : `${report.metrics.withSkillAvg}/100`}`,
    `- **Skill Lift**: **${formatLift(report.metrics.skillLiftPoints)}**`,
    `- **Discoverability (Raw Prompt Router)**: ${report.metrics.discoverabilityRate}%`,
    `- **Blind Win Rate**: ${isDry ? "N/A" : `${report.metrics.blindWinRate}% (95% Wilson CI: ${ciText})`}`,
    "",
    "| Task | Skill | Without-Skill | With-Skill | Skill Lift | Discoverability | Security (With) |",
    "|---|---|---:|---:|---:|:---:|---:|",
  ];
  for (const t of report.tasks) {
    const bare = t.withoutSkill.correctnessScore === null ? "N/A" : t.withoutSkill.correctnessScore;
    const withS = t.withSkill.correctnessScore === null ? "N/A" : t.withSkill.correctnessScore;
    const lift = t.skillLiftPoints === null ? "N/A" : `${t.skillLiftPoints >= 0 ? "+" : ""}${t.skillLiftPoints}`;
    const sec = t.withSkill.securityScore === null ? "N/A" : t.withSkill.securityScore;
    lines.push(
      `| \`${t.id}\` | \`${t.skill}\` | ${bare} | ${withS} | ${lift} | ${t.discoverability.routed ? "PASS" : "FAIL"} | ${sec} |`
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
    if (a === "--pack") {
      const val = args[++i];
      if (!val || val.startsWith("-")) { console.error("--pack requires a JSON file path"); process.exit(2); }
      packPath = resolve(val);
    } else if (a === "--mode") {
      const val = args[++i];
      if (!val || val.startsWith("-")) { console.error("--mode requires dry-run or live"); process.exit(2); }
      mode = val;
    } else if (a === "--runner-cmd") {
      const val = args[++i];
      if (!val) { console.error("--runner-cmd requires a command string"); process.exit(2); }
      runnerCmd = val;
    } else if (a === "--out") {
      const val = args[++i];
      if (!val || val.startsWith("-")) { console.error("--out requires an output file path"); process.exit(2); }
      outPath = resolve(val);
    } else if (a === "--json") jsonOut = true;
    else if (a === "--help" || a === "-h") {
      console.log('Usage: node eval-skill-lift.mjs [--pack <json>] [--mode dry-run|live] [--runner-cmd "<cli>"] [--out <BENCHMARK.md>] [--json]');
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
    console.log(`\n📈 Tier-3 Skill Lift Harness (${report.executionMode})`);
    if (report.metrics.skillLiftPoints === null) {
      console.log(
        `   Skill Lift: N/A (schema/discoverability only) · Discoverability (raw prompt): ${report.metrics.discoverabilityRate}%`
      );
    } else {
      console.log(
        `   Without-Skill: ${report.metrics.withoutSkillAvg}/100 → With-Skill: ${report.metrics.withSkillAvg}/100 · Skill Lift: ${formatLift(report.metrics.skillLiftPoints)} · Discoverability: ${report.metrics.discoverabilityRate}%`
      );
    }
    for (const t of report.tasks) {
      if (!t.discoverability.routed) {
        console.log(`   ❌ miss: ${t.id} expected "${t.skill}", got primary="${t.discoverability.primary}"`);
      }
    }
  }

  const allDiscoverable = report.tasks.every((t) => t.discoverability.routed);
  const liveOk = mode !== "live" || report.metrics.skillLiftPoints > 0;
  process.exitCode = allDiscoverable && liveOk ? 0 : 1;
}
