#!/usr/bin/env node
/**
 * audit-tier2-overlap.mjs — NVIDIA Tier-2 Semantic Deduplication & SkillsBench Conciseness Auditor
 *
 * Pure Node.js ESM (zero external dependencies):
 *   1. Builds TF-IDF vectors over active (non-deprecated) skills (description + triggers + headings + body)
 *      and flags high cosine-similarity pairs (>= 0.72 warning, >= 0.85 critical).
 *   2. Detects exact trigger collisions not resolved in overlap-matrix.json.
 *   3. Checks SkillsBench conciseness (> 400 body lines or > 4000 est. tokens without references/).
 *
 * Usage:
 *   node audit-tier2-overlap.mjs [targetPath] [--json] [--threshold 0.72] [--strict] [--help]
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSkillPaths } from "../../../_shared/catalog-manifest.mjs";
import { splitFrontmatter, getField, getNestedField, parseTriggers } from "../../../_shared/frontmatter.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "when", "use", "not", "are", "you", "your",
  "into", "before", "after", "only", "all", "any", "must", "never", "always", "file", "files", "code",
  "using", "used", "will", "can", "may", "should", "have", "has", "was", "were", "but", "they", "their",
  "para", "con", "por", "que", "los", "las", "una", "uno", "unos", "unas", "del", "como", "cuando",
  "usar", "usala", "para", "sin", "sobre", "entre", "cada", "solo", "nunca", "siempre", "todo", "toda",
  "skill", "skills", "rules", "rule", "reglas", "agent", "agents", "agente", "agentes", "md", "json",
]);

function normalizeTokens(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

function loadOverlapPairs(targetRoot) {
  const matrixPath = join(targetRoot, "00-meta-skills", "skill-router", "references", "overlap-matrix.json");
  const pairs = new Set();
  if (!existsSync(matrixPath)) return pairs;
  try {
    const raw = JSON.parse(readFileSync(matrixPath, "utf8"));
    for (const g of raw.groups || []) {
      const members = Array.isArray(g.members) ? g.members : [];
      for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
          const [a, b] = [members[i], members[j]].sort();
          pairs.add(`${a}::${b}`);
        }
      }
    }
  } catch {
    // ignore malformed overlap-matrix
  }
  return pairs;
}

export function runTier2Audit(targetPath, { threshold = 0.72 } = {}) {
  const resolved = resolve(targetPath);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new Error(`Target directory not found: ${resolved}`);
  }

  const documentedPairs = loadOverlapPairs(resolved);
  const skillPaths = walkSkillPaths(resolved);
  const docs = [];
  const triggerIndex = new Map();
  const concisenessFlags = [];

  for (const rel of skillPaths) {
    const full = join(resolved, rel);
    let raw = "";
    try {
      raw = readFileSync(full, "utf8");
    } catch {
      continue;
    }
    const parsed = splitFrontmatter(raw);
    const front = parsed?.front || "";
    const body = parsed?.body || raw;
    const name = (getField(front, "name") || basename(dirname(full))).replace(/^["']|["']$/g, "");
    const isDeprecated =
      getField(front, "deprecated") === "true" ||
      getNestedField(front, "metadata", "deprecated") === "true";
    if (isDeprecated) continue;

    const desc = (getField(front, "description") || "").replace(/^["']|["']$/g, "");
    const triggers = parseTriggers(front).map((t) => t.trim().toLowerCase()).filter(Boolean);
    for (const trig of triggers) {
      if (!triggerIndex.has(trig)) triggerIndex.set(trig, []);
      triggerIndex.get(trig).push(name);
    }

    const bodyLines = body ? body.replace(/\r?\n$/, "").split(/\r?\n/).length : 0;
    const estTokens = Math.ceil((front.length + body.length) / 4);
    const hasRefs = existsSync(join(dirname(full), "references"));
    if ((bodyLines > 400 || estTokens > 4000) && !hasRefs) {
      concisenessFlags.push({
        skill: name,
        file: rel,
        bodyLines,
        estTokens,
        reason: "Exceeds SkillsBench conciseness budget (>400 lines or >4000 tokens) without references/ offloading",
      });
    }

    const headings = [...body.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => m[1]).join(" ");
    // Weight description & triggers 2x so semantic intent dominates over boilerplate headings
    const combinedText = `${desc} ${desc} ${triggers.join(" ")} ${triggers.join(" ")} ${headings} ${body.slice(0, 2500)}`;
    const tokens = normalizeTokens(combinedText);
    const tf = new Map();
    for (const tok of tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
    docs.push({ name, file: rel, tf, totalTokens: tokens.length });
  }

  // Document frequency
  const df = new Map();
  for (const d of docs) {
    for (const term of d.tf.keys()) df.set(term, (df.get(term) || 0) + 1);
  }

  // TF-IDF vectors + L2 norm
  const N = docs.length || 1;
  const vectors = docs.map((d) => {
    const vec = new Map();
    let sumSq = 0;
    for (const [term, count] of d.tf) {
      const idf = Math.log(1 + N / (1 + (df.get(term) || 1)));
      const w = (count / (d.totalTokens || 1)) * idf;
      vec.set(term, w);
      sumSq += w * w;
    }
    return { name: d.name, file: d.file, vec, norm: Math.sqrt(sumSq) || 1 };
  });

  const overlapPairs = [];
  for (let i = 0; i < vectors.length; i++) {
    for (let j = i + 1; j < vectors.length; j++) {
      const a = vectors[i];
      const b = vectors[j];
      let dot = 0;
      const [small, large] = a.vec.size <= b.vec.size ? [a.vec, b.vec] : [b.vec, a.vec];
      for (const [term, w] of small) {
        const w2 = large.get(term);
        if (w2) dot += w * w2;
      }
      const sim = Number((dot / (a.norm * b.norm)).toFixed(4));
      if (sim >= threshold) {
        const pairKey = [a.name, b.name].sort().join("::");
        const documented = documentedPairs.has(pairKey);
        overlapPairs.push({
          skillA: a.name,
          skillB: b.name,
          similarity: sim,
          severity: sim >= 0.85 ? "CRITICAL" : "WARNING",
          documentedInOverlapMatrix: documented,
        });
      }
    }
  }
  overlapPairs.sort((x, y) => y.similarity - x.similarity);

  const triggerCollisions = [];
  for (const [trigger, owners] of triggerIndex) {
    const unique = [...new Set(owners)].sort();
    if (unique.length < 2) continue;
    // Check if every pair among owners is documented in overlap-matrix
    let allDocumented = true;
    for (let i = 0; i < unique.length; i++) {
      for (let j = i + 1; j < unique.length; j++) {
        if (!documentedPairs.has(`${unique[i]}::${unique[j]}`)) {
          allDocumented = false;
          break;
        }
      }
      if (!allDocumented) break;
    }
    triggerCollisions.push({
      trigger,
      skills: unique,
      documentedInOverlapMatrix: allDocumented,
    });
  }

  const undocumentedCriticalOverlaps = overlapPairs.filter(
    (p) => p.severity === "CRITICAL" && !p.documentedInOverlapMatrix
  );
  const undocumentedTriggerCollisions = triggerCollisions.filter((c) => !c.documentedInOverlapMatrix);

  return {
    target: resolved,
    activeSkillsAnalyzed: docs.length,
    threshold,
    overlapPairs,
    triggerCollisions,
    concisenessFlags,
    summary: {
      undocumentedCriticalOverlaps: undocumentedCriticalOverlaps.length,
      undocumentedTriggerCollisions: undocumentedTriggerCollisions.length,
      totalOverlapPairs: overlapPairs.length,
      totalConcisenessFlags: concisenessFlags.length,
    },
  };
}

function printHelp() {
  console.log(`Usage: node audit-tier2-overlap.mjs [targetPath] [--json] [--threshold 0.72] [--strict] [--help]

NVIDIA Tier-2 Semantic Deduplication & SkillsBench Conciseness Auditor.`);
}

const samePath = (a, b) =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
const isCliEntry = Boolean(process.argv[1] && samePath(resolve(process.argv[1]), resolve(__filename)));

if (isCliEntry) {
  const args = process.argv.slice(2);
  let targetPath = process.cwd();
  let jsonOut = false;
  let strict = false;
  let threshold = 0.72;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") continue;
    if (a === "--json") jsonOut = true;
    else if (a === "--strict") strict = true;
    else if (a === "--threshold") {
      threshold = parseFloat(args[++i]);
      if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1) {
        console.error("Invalid --threshold (expected 0 < t <= 1)");
        process.exit(2);
      }
    } else if (a === "--help" || a === "-h") {
      printHelp();
      process.exit(0);
    } else if (!a.startsWith("-")) {
      targetPath = resolve(a);
    } else {
      console.error(`Unknown flag: ${a}`);
      process.exit(2);
    }
  }

  const report = runTier2Audit(targetPath, { threshold });
  const failed =
    strict &&
    (report.summary.undocumentedCriticalOverlaps > 0 || report.summary.undocumentedTriggerCollisions > 0);

  if (jsonOut) {
    console.log(JSON.stringify({ ...report, pass: !failed }, null, 2));
  } else {
    console.log(`\n🧬 NVIDIA Tier-2 Semantic Overlap & Conciseness Audit (${report.activeSkillsAnalyzed} active skills, threshold=${report.threshold})\n`);
    if (report.overlapPairs.length === 0) {
      console.log("  ✅ 0 high-similarity overlap pairs");
    } else {
      for (const p of report.overlapPairs) {
        const tag = p.documentedInOverlapMatrix ? "[documented]" : "[UNDOCUMENTED]";
        console.log(`  ${p.severity === "CRITICAL" ? "🔴" : "🟡"} ${p.skillA} ↔ ${p.skillB} (${p.similarity}) ${tag}`);
      }
    }
    if (report.triggerCollisions.length > 0) {
      console.log("\n  Exact Trigger Collisions:");
      for (const c of report.triggerCollisions) {
        console.log(`    ${c.documentedInOverlapMatrix ? "🔵" : "🔴"} "${c.trigger}" -> [${c.skills.join(", ")}]`);
      }
    }
    if (report.concisenessFlags.length > 0) {
      console.log("\n  SkillsBench Conciseness Advisories:");
      for (const f of report.concisenessFlags) {
        console.log(`    🟡 ${f.skill} (${f.bodyLines} lines, ~${f.estTokens} tok) — ${f.reason}`);
      }
    }
    console.log(
      `\n📊 Undocumented critical overlaps: ${report.summary.undocumentedCriticalOverlaps} · Undocumented trigger collisions: ${report.summary.undocumentedTriggerCollisions} · Conciseness advisories: ${report.summary.totalConcisenessFlags}`
    );
  }
  process.exitCode = failed ? 1 : 0;
}
