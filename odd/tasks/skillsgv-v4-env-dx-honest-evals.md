Objective: Upgrade `skillsGV` to v4.0.0 (`Environment > Prompt` opt-in harness config, `frontier | small` kernel tiers, reviewer/ceremony detox, integrated `--prompt-audit`, honest static linting & `skill-spector`, isolated live eval runner, and clean onboarding).
Branch: `feat/skillsgv-v4-nvidia-eval-upgrade` | Delivery: work-unit commits per slice (`ask-on-risk`) | Test runner: `pnpm test` (`node --test test/**/*.test.mjs`)
Engram Mirror: `pending` (stray `C:\Users\j1347\.git` causes `mem_current_project` to resolve parent plugin directory instead of `skills`).

## Specs

- **S1 — Environment > Prompt Opt-In Hardening & Installer/Doctor Hygiene**:
  - User request (verbatim): `"si procede ( si cubre todo los hallazgos encontrados.)"` after EGM-vetted plan addressing `"Rethinking Claude Code best practices"` (`permissions.deny`, fail-closed JSON merge, quiet CLI, actionable doctor hints, clean paths).
  - Add opt-in `_shared/harness-config.mjs` (`--emit-harness-config`, default OFF, project `--target` only, `claude-code` only) writing/merging `.claude/settings.local.json` with universal destructive deny rules, tracked in `mf.harnessConfig` for rollback/uninstall.
  - Fix `install-skills.mjs` exit `1` on 0 tools, exit `2` on unknown `--tool <id>`, quiet `--dry-run` (+ `--verbose`), remove `C:\trabajos\superapp` from `--help`.
  - Remove hardcoded `"Anti rats"` from `_shared/catalog-manifest.mjs`, `catalog-doctor.mjs`, and `test/catalog-doctor.test.mjs`; add `Fix: <cmd>` hints to every `DOCTOR_COMMAND_TABLE` entry.

- **S2 — Model-Tiered Kernels (`frontier | small`), Prompt Detox & Reviewer Pruning**:
  - Add `--model-tier <frontier|small>` (default `frontier`), neutral English `Gentle-AI 5.3.0` kernels (`bootstrap-kernel-full.md`, `bootstrap-kernel-minimal.md`, `bootstrap-kernel-small.md`), deterministic gates first + max 1 blind critic on High-Risk, evidence-gated `[Beyond-Baseline]` (frontier only, never blocking critic rollback), stripped completely on `small`.
  - Simplify `d1b-questionnaire.md` to 3-option quick pitch in neutral English; silence mandatory chat telemetry in `AGENTS.md`, `odd-workflow`, `design-driven`, `backend-driven`; note optional `chrome-devtools-mcp` in `design-driven` and `02-dev-roles/frontend-debugging-protocol/SKILL.md`; align `code-reviewer` to `5.3.0`.

- **S3 — Integrated `--prompt-audit`, Quiet Honest Validator & `skill-spector` Reconciliation**:
  - Quiet default output in `validate-skills.mjs` (`--verbose` for passing/info lines), `--lint-score` alias + `activeAverageScore`, honest `"Static Lint & Structure Score (Tier-1, non-empirical)"` label, and `--prompt-audit` (local paths, version drift, registry token weight, shouting density).
  - Reconcile `skill-spector/SKILL.md` to the exact 13 implemented checks (`LP1, AR1, AR2, TT5, SC1, SC2, SC3, SC8, SC10, DS1, PE1, EA1, TT1`), add `remediation` hints in `skill-spector.mjs`, regenerate `.skillspector-baseline.json` SHA-256, and drop false official NVIDIA branding in validator/Tier-2 labels.

- **S4 — Honest Evals, Isolated Live Runner, Router Parity & Clean v4.0.0 Onboarding**:
  - Make `eval-skill-lift.mjs --mode dry-run` contract/schema-only (`skillLiftPoints: null`, no `+100 pts` strawman), probe discoverability on realistic raw `task.prompt`, isolate `bareDir`/`skillDir` with scrubbed `env` in `--mode live --runner-cmd`, and add keyless CI mock-runner test.
  - Reframe `benchmark-evals.mjs` historical snapshot honestly, add `isBackendTask`/`suggestsStructuredFlow`/`phasePlan` to `skill-router.mjs` human output, add `--force` to `skills-loader.mjs --emit-tier0`, fix stale counts/versions across docs/`gentle-ai-dsh`, bump `package.json` to `4.0.0` with `check` and `audit:prompts`, and rewrite `README.md`/`README.es.md` for <30s onboarding.

## Tasks

- [x] **T1** (S1 | route: inline | status: completed): Opt-in `_shared/harness-config.mjs`, `install-skills.mjs` exit codes / quiet dry-run / clean help, remove `"Anti rats"`, and add Doctor `Fix:` hints + `test/harness-config.test.mjs` (`60/60` Slice 1 tests PASS, `catalog-doctor` `7/7` PASS, `pnpm build:addon` PASS).
- [x] **T2** (S2 | route: inline | status: completed): Neutral English `Gentle-AI 5.3.0` kernels, `--model-tier frontier|small`, reviewer/ceremony detox across `AGENTS.md` / `odd-workflow` / `design-driven` / `d1b` / `backend-driven` / `frontend-debugging-protocol` / `code-reviewer` (`39/39` `kernel-inject` + `evals` PASS, `validate:strict` `261/261` PASS, `build:addon` PASS).
- [x] **T3** (S3 | route: inline | status: completed): Quiet `validate-skills.mjs` + `--lint-score` + `--prompt-audit`, reconcile `skill-spector` 13 checks + `remediation` + SHA-256 baseline, update `skill-validator`/`audit-tier2` labels (`25/25` Slice 3 tests PASS, `validate:strict -- --lint-score --prompt-audit` `262/262` pass / `0` errors / `0` warnings / active avg `98.6`, `spector --strict` Risk `0/100`, all 8 real `--prompt-audit` findings resolved).
- [x] **T4** (S4 | route: inline | status: completed): Honest `eval-skill-lift.mjs` + raw-prompt discoverability + isolated live runner + mock CI test, `benchmark-evals` wording, `skill-router` human parity, `skills-loader --force`, stale versions/counts, `v4.0.0` `README.md`/`README.es.md`/`package.json`, full sync & verification (`pnpm check` PASS, `validate:strict -- --harness-check --lint-score --prompt-audit` `262/262` pass / `0` errors / `0` warnings, `eval:lift -- --mode dry-run` `N/A` + `100%` raw-prompt discoverability, `test:addon` `3/3` PASS, `pnpm test` `300/301` -> fixed `test/catalog-integrity.test.mjs` `"Anti rats"` assertion -> `14/14` PASS).

## Log

- **L1 (2026-12-18)**: User approved EGM-vetted 4-slice plan (`"si procede ( si cubre todo los hallazgos encontrados.)"`) following ruthless Architecture + UX/DX audits and 3-Goldfish EGM panel (`egm-zoom-out`, `egm-codebase-details`, `egm-implementation-readiness`).
- **L2 (2026-12-18)**: T1 completed (`417fa86`).
- **L3 (2026-12-18)**: T2 completed (`cd0ef10`).
- **L4 (2026-12-18)**: T3 completed (`ebaa24c`).
- **L5 (2026-12-18)**: T4 completed (`65f75e5`).
- **L6 (2026-12-18)**: Post-simulation A/B fixes (`sim-helium` vs `sim-neon`, Bruma Café): restored Part A product/software spec + Part B plain-language 3-option pitch in `d1b-questionnaire.md` (zero internal jargon), promoted `design-driven` to `tier: core` (`catalog-integrity.test.mjs` ceiling `105 -> 110`), enforced 1:1 OKLCH token-name parity, documented installed `<skills-dir>` paths in `design-driven` & `backend-driven`, fixed `skill-router.mjs` (hyphenated-only direct-name boost `+2.0` + suppress weak `triggerScore === 0` Phase-3 critics on build queries + regression tests), fixed `forms-validation-react` standalone SPA `src/schemas/` rule, and added `notApplicable` reporting in `verify-frontend-gates.mjs`. Observed: `pnpm build:addon` PASS, `79/79` targeted tests PASS (`router`, `frontend-gates`, `catalog-integrity`, `kernel-inject`), `pnpm check` PASS (`doctor 7/7`, `spector Risk 0/100`, `audit:tier2 0 undocumented`, `audit:prompts 0 errors/0 warnings`), `pnpm test:addon` `3/3` PASS. Risk: item 3 (shared `skill-router.mjs` scoring, `verify-frontend-gates.mjs` JSON `notApplicable` field, `design-driven` promoted to `core`).
