import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VALIDATOR_SCRIPT = join(REPO_ROOT, '00-meta-skills/skill-validator/scripts/validate-skills.mjs');

function runValidatorOnTempSkill(frontmatterBody) {
  const tmpRoot = mkdtempSync(join(tmpdir(), 'skill-val-test-'));
  const skillDir = join(tmpRoot, 'sample-skill');
  mkdirSync(skillDir, { recursive: true });
  const skillPath = join(skillDir, 'SKILL.md');
  writeFileSync(skillPath, `${frontmatterBody}\n\n# Sample Skill\n\nBody text.\n`, 'utf8');
  try {
    const stdout = execFileSync('node', [VALIDATOR_SCRIPT, tmpRoot, '--skip-index-sync', '--json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    return JSON.parse(stdout);
  } catch (err) {
    if (err.stdout) return JSON.parse(err.stdout);
    throw err;
  } finally {
    try { rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
}

test('validate-skills passes with 0 errors in strict mode on entire catalog', () => {
  const stdout = execFileSync('node', ['00-meta-skills/skill-validator/scripts/validate-skills.mjs', '--skip-index-sync', '--strict'], {
    cwd: REPO_ROOT,
    encoding: 'utf8'
  });
  assert.match(stdout, /(\d+)\s+pass\s+[·•\-]\s+0\s+with issues/);
  const passCount = parseInt(stdout.match(/(\d+)\s+pass\s+[·•\-]\s+0\s+with issues/)[1], 10);
  assert.ok(passCount >= 230, `Expected at least 230 passing skills, got ${passCount}`);
  assert.match(stdout, /0 errors · 0 warnings/);
});

test('validate-skills --harness-check --quality-score passes across catalog with Tier-1 scores >= 70', async () => {
  const { runHarnessCheck, computeSkillQualityScore } = await import('../00-meta-skills/skill-validator/scripts/validate-skills.mjs');
  assert.equal(typeof runHarnessCheck, 'function');
  assert.equal(typeof computeSkillQualityScore, 'function');

  const stdout = execFileSync(
    'node',
    ['00-meta-skills/skill-validator/scripts/validate-skills.mjs', '--skip-index-sync', '--strict', '--harness-check', '--quality-score', '--json'],
    { cwd: REPO_ROOT, encoding: 'utf8' }
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.errors, 0);
  assert.equal(parsed.warnings, 0);
  assert.ok(parsed.qualitySummary, 'Should emit qualitySummary with --quality-score');
  assert.equal(parsed.qualitySummary.below70.length, 0, `Skills below 70 threshold: ${JSON.stringify(parsed.qualitySummary.below70)}`);
  assert.ok(parsed.qualitySummary.averageScore >= 85, `Expected catalog average quality >= 85, got ${parsed.qualitySummary.averageScore}`);
  assert.ok(parsed.harnessSummary && parsed.harnessSummary.compatibleCount === parsed.harnessSummary.totalSkills);
});

test('frontmatter-strict-yaml catches unquoted colon-space in scalars', () => {
  const res = runValidatorOnTempSkill(`---
name: sample-skill
description: Trigger: sample skill. Use when testing validator. Do NOT use for production.
license: MIT
compatibility: Requiere Node 20+. Windows-first: scripts en .mjs.
allowed-tools: Read
metadata:
  trigger: ["sample"]
  version: "1.0.0"
---`);
  const issues = res.results[0].issues.filter((i) => i.check === 'frontmatter-strict-yaml');
  assert.ok(issues.length >= 2, `Expected at least 2 frontmatter-strict-yaml issues, got ${JSON.stringify(issues)}`);
  assert.ok(issues.every((i) => i.severity === 'error'));
});

test('frontmatter-strict-yaml catches trailing text after closing quotes and unclosed quotes', () => {
  const res = runValidatorOnTempSkill(`---
name: sample-skill
description: "Implement a piece of work." Use when testing validator. Do NOT use for production.
license: MIT
compatibility: "Unclosed quote scalar
allowed-tools: Read
metadata:
  trigger: ["sample"]
  version: "1.0.0"
---`);
  const issues = res.results[0].issues.filter((i) => i.check === 'frontmatter-strict-yaml');
  assert.equal(issues.length, 2, `Expected 2 frontmatter-strict-yaml issues, got ${JSON.stringify(issues)}`);
  assert.match(issues[0].msg, /trailing text after closing double quote/i);
  assert.match(issues[1].msg, /unclosed double-quoted scalar/i);
});

test('frontmatter-strict-yaml catches tab indentation in frontmatter', () => {
  const res = runValidatorOnTempSkill(`---
name: sample-skill
description: "Sample skill. Use when testing validator. Do NOT use for production."
license: MIT
allowed-tools: Read
metadata:
\ttrigger: ["sample"]
  version: "1.0.0"
---`);
  const issues = res.results[0].issues.filter((i) => i.check === 'frontmatter-strict-yaml');
  assert.equal(issues.length, 1, `Expected 1 tab indentation issue, got ${JSON.stringify(issues)}`);
  assert.match(issues[0].msg, /tab indentation/i);
});

test('frontmatter-strict-yaml passes when scalars with colons are properly quoted or use block scalars', () => {
  const res = runValidatorOnTempSkill(`---
name: sample-skill
description: "Trigger: sample skill. Use when testing validator. Do NOT use for production."
license: MIT
compatibility: "Requiere Node 20+. Windows-first: scripts en .mjs."
allowed-tools: Read
metadata:
  trigger: ["sample"]
  version: "1.0.0"
---`);
  const strictIssues = res.results[0].issues.filter((i) => i.check === 'frontmatter-strict-yaml');
  assert.equal(strictIssues.length, 0, `Expected 0 frontmatter-strict-yaml issues, got ${JSON.stringify(strictIssues)}`);
  assert.equal(res.errors, 0);
});

test('validateStrictYamlFrontmatter can be imported directly and validates multiline quotes, >2+ headers, and list colons', async () => {
  const { validateStrictYamlFrontmatter } = await import('../00-meta-skills/skill-validator/scripts/validate-skills.mjs');
  assert.equal(typeof validateStrictYamlFrontmatter, 'function');

  // Valid multiline double-quoted scalar and >2+ block scalar
  const validIssues = validateStrictYamlFrontmatter(`name: sample-skill
description: "First line of a valid
  multiline quoted description: with colon"
notes: >2+
  indented block scalar: with colon
metadata:
  trigger:
    - "quoted: trigger"`);
  assert.equal(validIssues.length, 0, `Expected 0 issues for valid YAML, got ${JSON.stringify(validIssues)}`);

  // Invalid unquoted colon in list item and unclosed multiline quote before next key
  const invalidIssues = validateStrictYamlFrontmatter(`name: sample-skill
description: "Unclosed quote before next key
license: MIT
metadata:
  trigger:
    - unquoted: colon in list item`);
  assert.equal(invalidIssues.length, 2, `Expected 2 issues, got ${JSON.stringify(invalidIssues)}`);
  assert.match(invalidIssues[0].msg, /unclosed double-quoted scalar/i);
  assert.match(invalidIssues[1].msg, /unquoted ": " in list item scalar/i);
});

test('validate-skills is quiet by default, supports --verbose and --lint-score, and --prompt-audit catches local paths & version drift', () => {
  const quietOut = execFileSync(
    'node',
    [VALIDATOR_SCRIPT, '--skip-index-sync', '--strict', '--lint-score'],
    { cwd: REPO_ROOT, encoding: 'utf8' }
  );
  assert.ok(!quietOut.includes('  ✅ '), 'default quiet mode must omit per-file passing lines');
  assert.match(quietOut, /Static Lint & Structure Score \(Tier-1, non-empirical\)/);
  assert.match(quietOut, /Lint Score: active avg /);
  assert.ok(!quietOut.includes('NVIDIA SkillEvaluator'), 'must not display misleading official NVIDIA label');

  const verboseOut = execFileSync(
    'node',
    [VALIDATOR_SCRIPT, '--skip-index-sync', '--strict', '--verbose'],
    { cwd: REPO_ROOT, encoding: 'utf8' }
  );
  assert.ok(verboseOut.includes('  ✅ '), '--verbose must display per-file passing lines');

  const tmpRoot = mkdtempSync(join(tmpdir(), 'prompt-audit-test-'));
  try {
    mkdirSync(join(tmpRoot, 'leaky-skill'), { recursive: true });
    writeFileSync(
      join(tmpRoot, 'leaky-skill', 'SKILL.md'),
      `---
name: leaky-skill
description: "Sample skill. Use when testing prompt audit. Do NOT use for production."
license: MIT
allowed-tools: Read
metadata:
  trigger: ["sample"]
  version: "1.0.0"
---
Run this from C:\\trabajos\\my-secret-app under Gentle-AI 5.0.0.
`,
      'utf8'
    );
    const out = execFileSync(
      'node',
      [VALIDATOR_SCRIPT, tmpRoot, '--skip-index-sync', '--prompt-audit', '--json'],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
    const parsed = JSON.parse(out);
    const checks = parsed.results.flatMap((r) => r.issues.map((i) => i.check));
    assert.ok(checks.includes('prompt-audit-local-path'), 'must flag hardcoded local path');
    assert.ok(checks.includes('prompt-audit-version-drift'), 'must flag stale Gentle-AI 5.0.0 reference');
  } catch (err) {
    if (!err.stdout) throw err;
    const parsed = JSON.parse(err.stdout);
    const checks = parsed.results.flatMap((r) => r.issues.map((i) => i.check));
    assert.ok(checks.includes('prompt-audit-local-path'), 'must flag hardcoded local path');
    assert.ok(checks.includes('prompt-audit-version-drift'), 'must flag stale Gentle-AI 5.0.0 reference');
  } finally {
    try { rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
});
