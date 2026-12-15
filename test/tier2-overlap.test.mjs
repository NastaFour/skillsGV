/**
 * test/tier2-overlap.test.mjs — Unit tests for NVIDIA Tier-2 Semantic Overlap & Conciseness Auditor
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runTier2Audit } from "../00-meta-skills/skill-validator/scripts/audit-tier2-overlap.mjs";

function makeDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "tier2-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function write(p, content) {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content, "utf8");
}

test("audit-tier2-overlap detects duplicate skills, trigger collisions, and bloats without references/", (t) => {
  const root = makeDir(t);
  const longBody = Array.from({ length: 420 }, (_, i) => `Rule ${i}: enforce strict postgres migration locking.`).join("\n");

  write(
    join(root, "04-backend", "skill-alpha", "SKILL.md"),
    `---
name: skill-alpha
description: "Database schema migration locking and transaction safety. Use when migrating postgres."
license: MIT
allowed-tools: Read
metadata:
  trigger: ["postgres migration"]
  version: "1.0.0"
---
${longBody}
`
  );
  write(
    join(root, "04-backend", "skill-beta", "SKILL.md"),
    `---
name: skill-beta
description: "Database schema migration locking and transaction safety. Use when migrating postgres."
license: MIT
allowed-tools: Read
metadata:
  trigger: ["postgres migration"]
  version: "1.0.0"
---
${longBody}
`
  );

  const report = runTier2Audit(root, { threshold: 0.72 });
  assert.equal(report.activeSkillsAnalyzed, 2);
  assert.equal(report.overlapPairs.length, 1);
  assert.equal(report.overlapPairs[0].severity, "CRITICAL");
  assert.equal(report.summary.undocumentedCriticalOverlaps, 1);
  assert.equal(report.summary.undocumentedTriggerCollisions, 1);
  assert.equal(report.concisenessFlags.length, 2);
});
