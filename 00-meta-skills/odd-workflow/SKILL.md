---
name: odd-workflow
description: "Trigger: odd workflow, organic driven development, flujo odd, trabajo sustancial, odd task. Use when executing development under Gentle-AI 5.3.1 Organic Driven Development (ODD) in harnesses without native gentle-ai: authorize, explore, keep authorized work moving, classify by 3 criteria, track in odd/tasks/<feature>.md, enforce parent-adjudicated Allowed Edit Surfaces, run deterministic gates first (plus at most 1 blind critic on High-Risk), commit in ~400-line reviewable slices, and close with observed evidence and Risk line. Do NOT use when gentle-ai is already active in the system prompt."
trigger: ["odd workflow", "organic driven development", "flujo odd", "implementar feature multi archivo", "iniciar feature", "trabajo sustancial", "odd task", "multi-session refactor"]
license: MIT
allowed-tools: Read Write Bash(git:*,gh:*)
metadata:
  author: gentleman-programming
  version: "2.0.0"
---

# odd-workflow — Organic Driven Development (Gentle-AI 5.3.1)

Lightweight protocol for disciplined software delivery across AI coding agents under **Gentle-AI 5.3.1 ODD** (Review Integration `v2` / Capabilities `v1.5`, Go module `/v5`). Prefers **deterministic environment gates** over chat ceremony.

## Core Invariants

1. **Track Large work before writing**: When the Resume Test fails (Large task), run **Auto-EGM Plan Gate** (`egm-spec-review`) and create `odd/tasks/<feature>.md` (+ Engram mirror `odd/<feature>/tasks` when available) before the first source edit.
2. **Classify by Resume Test, not counts**: Never classify task size by counting files, steps, commands, or tests. Use only the 3 Task Size criteria.
3. **Keep authorized work moving**: Do not ask permission to continue already-authorized work. Raise a blocker only for genuine human choices, explicit stops, denials, missing consent, or exhausted limits (at most one focused question, then wait).
4. **Evidence and `Risk:` line**: Report observed verification command output and close code changes with `Risk: item N (reason)` or `Risk: none`.
5. **Domain gates**: For UI work, use `design-driven` (`verify-frontend-gates.mjs`). For backend services, use `backend-driven` (`verify-backend-gates.mjs`).
6. **Remote operations**: Local access never authorizes `git push`, PR creation, or external transfers without explicit human approval.

## The 7-Step ODD Protocol (Gentle-AI 5.3.1)

1. **Authorize**: Confirm mutation permission. Investigations, reviews, audits, and planning stay read-only.
2. **Explore**: Consult **CodeGraph** (`codegraph_explore` / `codegraph status|query|impact`) first for structural questions when available. Read as much as needed inline on frontier reasoning models; delegate a read-only explorer only when broad mapping would crowd parent context.
3. **Resolve Uncertainty**: Research only named uncertainties; route genuine human choices through a compatible tool or one concise question.
4. **Classify (Resume Test)**: **Small** when (a) **Understood**, (b) **Contained risk** (no High-Risk items `1–6`), and (c) **Resumable from `git diff` alone**. Large only when the Resume Test fails.
5. **Auto-EGM Plan Gate & Track**: On Large plans, major upgrades, or heavy-logic specs, run [`egm-spec-review`](../../01-planning-process/egm-spec-review/SKILL.md) (3 zero-context Goldfishes default; 5 on critical security/architecture; 0 on Small) before creating `odd/tasks/<feature>.md` (`Header -> ## Specs -> ## Tasks -> ## Log`) + Engram mirror (`capture_prompt: false`).
6. **Implement (Work Units)**:
   - Work inline by default (`default-inline`). Skip verbose visible micro-blueprints on frontier reasoning models (use a short 3-line plan only on `--model-tier small` or tricky edits).
   - Commit reviewable slices (`~400` authored changed lines heuristic, code + tests + docs together). Isolate High-Risk (`1–6`) units in their own commit. Record commit hashes in `odd/tasks/<feature>.md`.
7. **Close & Verify**: Run [`live-cve-security-intel`](../../02-dev-roles/live-cve-security-intel/SKILL.md) on releases; pre-scan untrusted inputs with [`prompt-shield`](../../03-ai-ml/prompt-shield/SKILL.md) (`safe_read.py`); report observed output and close with `Risk: item N (reason)` or `Risk: none`.

## High-Risk Items, Delegation & Verification

High-Risk items: **(1)** Irreversible data/schema/storage mutation, **(2)** Security (auth, secrets, guards, sandbox), **(3)** Contracts others consume (public API, CLI flags, config formats, shared helpers), **(4)** Concurrency (locks, races, async ordering), **(5)** Delivery/environment (installers, CI, deploy, dependencies), **(6)** Untested surface.

- **Writer Contract**: Delegate bounded writers only for `2+` independent parallel units with disjoint surfaces, context backstop (`~150k` tok), or explicit Frontend Studio / Model-Offload. Include:
  1. `## Allowed edit surfaces` (exact repo-relative paths/globs; parent adjudicates extensions as a replacement list, not a union).
  2. `## Skills to load before work` (exact `SKILL.md` paths).
- **Proportionate Verification (`_shared/verify-method.md`)**:
  - `passive` (docs/comments/images): structural readback only.
  - `medium` (ordinary behavior): deterministic tests/gates + author check.
  - `high` (High-Risk items `1–6`): deterministic tests/gates + **at most 1 independent blind critic/verifier** running [`_shared/verify-method.md`](../../_shared/verify-method.md) in an isolated scratch copy (`mktemp -d`, without `.git`, differential check on shared code). Max 1 correction pass + 1 scoped recheck (a second correction only if the same blocker still fails); orchestrator owns the next step after exhaustion.
- **Scratch Discipline**: Subagents report scratch paths rather than deleting outside directories.

## Floor, Not Ceiling (Model-Tiered)

- **Frontier models**: Security, test, and `Risk:` floors hold. Higher-leverage techniques (`[Beyond-Baseline: <reason>]`) are welcome when backed by passing tests or telemetry — reviewers may revert unverified complexity.
- **Small models (`--model-tier small`)**: Follow the floor strictly; omit `[Beyond-Baseline]` overrides.
