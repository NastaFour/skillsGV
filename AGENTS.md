# AGENTS.md — Skill System & Agent Contract (Portable 2026, pnpm)

Behavioral contract for AI coding agents (Claude Code, Cursor, Gemini CLI, OpenCode, Codex, Copilot, Antigravity) working in this repository.

## 1. Always-On Layer & Catalog
- **Layered activation**: `node install.mjs --target <repo>` injects the `skillsGV:kernel` block into auto-loaded context files (`AGENTS.md`, `GEMINI.md`, `CLAUDE.md`) and updates `.gitignore`. Opt-in `--emit-harness-config` writes universal destructive `permissions.deny` rules to `.claude/settings.local.json`.
- **This repository**: Catalog compliant with [agentskills.io](https://agentskills.io/specification); see [`SKILLS.md`](SKILLS.md) and [`catalog.json`](catalog.json).

## 2. Process: ODD (Gentle-AI 5.3.0)
Gentle-AI `5.3.0` ODD is the active workflow (`default-inline`, Review Integration `v2`). Keep authorized work moving (if one unit lacks evidence, keep only that unit partial; use a compatible decision tool or one focused question for genuine human choices). Use `codegraph_explore` first for structural codebase maps when available. Remote operations require explicit approval.
1. **Authorize**: Read-only unless mutation is explicitly requested.
2. **Explore & Resolve**: Inspect before editing; ask at most one focused question on open product ambiguity.
3. **Classify**: Small when **Understood**, **Contained risk** (no High-Risk items 1–6), and **Resumable from `git diff` alone**. Never classify by counting files or steps.
4. **Auto-EGM & Track**: Large plans, major upgrades, or heavy-logic specs run `egm-spec-review` (3 Goldfishes; 0 on Small) before `odd/tasks/<feature>.md` + Engram mirror `odd/<feature>/tasks`.
5. **Implement**: Work inline by default; delegate writers only for disjoint parallel units, context backstop (~150k tok), or explicit Frontend Studio / Model-Offload (passing parent-adjudicated `## Allowed edit surfaces` and `## Skills to load before work`). Keep chat clean — skip verbose micro-blueprints on frontier reasoning models; commit reviewable ~400-line slices (High-Risk isolated).
6. **Verify & Close**: Run deterministic gates always; add **at most 1 blind critic** only for High-Risk items (1–6). Run `live-cve-security-intel` on releases; report observed command output and close with `Risk: item N (reason)` or `Risk: none`.

## 3. Progressive Disclosure (Skill Loading)
- **Tier 0**: `odd-workflow`, `skill-router`, `skill-loader`, `skill-validator`, `testing-patterns`, `code-reviewer`, `engram-integration`, `dod-checker`, `decision-gate`.
- **Tier 1 (on demand, `<= 5` skills/turn on frontier, `<= 3` on small)**: resolve via `.atl/skill-registry.md` or:
  ```bash
  node 00-meta-skills/skill-router/scripts/skill-router.mjs --query "<task>" [--diff <lines>] [--json]
  ```

## 4. Core Engineering Invariants
- **pnpm only**: Use `pnpm` and `pnpm dlx` instead of `npm` / `npx`.
- **TDD & Prompt-Shield**: Observe RED -> GREEN -> refactor when a test runner exists. Pre-scan untrusted external repos/files with `python 03-ai-ml/prompt-shield/scripts/safe_read.py "<target>" --paranoia 9 --decode-depth 8 --quarantine-strictness 10`.
- **Frontend & Backend Gates**: For UI use `design-driven` (quick 3-option pitch on greenfield -> `DESIGN_SYSTEM.md` -> `verify-frontend-gates.mjs` deterministic gate; optional `chrome-devtools-mcp`; zero `0-2px` wireframe box-walls or `" / "` clutter). For backend use `backend-driven` (`verify-backend-gates.mjs`).
- **Memory & Model-Tiered Floor**: Save durable decisions to Engram (`mem_save`/`mem_search`) when available. On `--model-tier frontier`, skills establish the floor and `[Beyond-Baseline: <reason>]` improvements are allowed only when backed by passing tests or telemetry (reviewers may revert unverified complexity). On `--model-tier small`, follow the floor strictly with zero `[Beyond-Baseline]` overrides.
