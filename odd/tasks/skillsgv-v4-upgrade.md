Objective: Upgrade `skillsGV` to v4.0 (Gentle-AI 5.3.0 alignment, NVIDIA 3-tier evaluation engine, installer token diet & deprecated pruning, and curated MCP Code-Mode / Apple Liquid Glass / Video / Anti-Slop skills).
Branch: `feat/skillsgv-v4-nvidia-eval-upgrade` | Delivery: work-unit commits per slice (`ask-on-risk`) | Test runner: `pnpm test` (`node --test test/**/*.test.mjs`)
Engram Mirror: `pending` (Engram MCP `mem_current_project` resolved `C:\Users\j1347\.gemini\config\plugins\gentle-ai-engram` / `project: j1347` due to a stray `.git` in `C:\Users\j1347`; mirror skipped per Engram workspace-check rule).

## Specs

- **S1 — Hygiene, Security Hardening & Gentle-AI 5.3.0 Alignment**:
  - User request (verbatim): `"Primero analizas, después checas ambos proyectos de manera profunda y exhaustiva para encontrar errores, puntos ciegos, fallos en el sistema, sistemas mal pensados, sistemas que se podrían mejorar y proponer una mejora total a ambos proyectos."` and `"procedemos con la mejora de SkillHeve acá."`
  - Add `--no-turn-cache` / `SKILLS_ROUTER_NO_CACHE=1` to `00-meta-skills/skill-router/scripts/skill-router.mjs`, fix `test/catalog-doctor.test.mjs` `hashDirectory` exclusions so the read-only invariant is deterministic, replace `new Function(...)` in `gentle-ai-dsh/verify.mjs` with a strict zero-eval AST/expression evaluator + tests, update `.gitignore` (`__pycache__/`, `*.pyc`), and align Gentle-AI version references to `5.3.0` while preserving `agent-roster` test contracts.
  - Checks: `pnpm test`, `pnpm test:addon`.

- **S2 — Official NVIDIA 3-Tier Evaluation Engine (`SkillSpector` + `Tier-2 Overlap` + `Tier-3 Skill Lift`)**:
  - User request (verbatim): `"Para SkillHeve y también para Roblox, evaluar con los sistemas oficiales de NVIDIA o cualquier plataforma oficial que evalúen las skills en base a unos criterios para ver si todas las skills son buenas."`
  - Implement real deterministic `00-meta-skills/skill-spector/scripts/skill-spector.mjs` (`SC1–SC10`, `DS1–DS4`, `PE1–PE5`, `TT1–TT6`, `LP1–LP4`, `AR1–AR3`/`RA1`/`EA1–EA5`, SHA-256 `.skillspector-baseline.json`), fix `validate-skills.mjs` (`parseTriggers`, active vs deprecated `QualityScore`, blocking exit 1 `< 70`, OpenClaw `15k` warning, `.ts/.bat/.cmd` audit), create `audit-tier2-overlap.mjs` (TF-IDF cosine overlap + trigger collisions + SkillsBench conciseness), replace fake runner attribution in `scripts/pilot-eval.mjs`, and create `scripts/eval-skill-lift.mjs` with `evals/tier3-tasks/` and `BENCHMARK.md` generation.
  - Checks: `pnpm test`, `pnpm spector -- --strict`, `pnpm audit:tier2`, `pnpm eval:lift -- --mode dry-run`, `pnpm validate:strict -- --harness-check --quality-score`.

- **S3 — Progressive Disclosure Token Diet & Meta-Skill Reconciliation**:
  - Default `install-skills.mjs` to `core` tier (preventing runtime alphabetical eviction of Tier-0 skills), prune previously-installed `deprecated: true` skills by default (`--prune-deprecated`), align `scripts/check-install-state.mjs` with `skipDeprecated` and manifest tier, exclude all `deprecated: true` skills from `.atl/skill-registry.md`, and de-dogmatize `tech-stack-advisor`, `project-tracker`, `research-first`, and `jd-fix-agent`.
  - Checks: `pnpm test`, `pnpm doctor`, `pnpm spector -- --strict`, `pnpm validate:strict -- --harness-check --quality-score`.

- **S4 — Curated Visual, MCP Code-Mode & Code-Driven Video Skills**:
  - Add `03-ai-ml/mcp-code-mode` (Anthropic/Cloudflare 98% token reduction pattern + cross-refs in `mcp-integration` and `context-engineering`), `05-frontend/apple-hig-liquid-glass` (optical refraction `feDisplacementMap`, squircle geometry, dark mode vibrancy, accessibility + fix `visual-effects/references/glassmorphism.md` OKLCH tokens), upgrade `11-mcp-hybrid/motion-video-pipeline` (`references/remotion-and-motion-canvas.md`, `references/explainer-and-25d-parallax.md`), upgrade `05-frontend/design-driven/references/anti-slop-libraries.md` and `09-media-graphics/nano-banana/references/prompt-indexing-and-veo.md`, sync `catalog.json` / `SKILLS.md` / `AGENTS.md` / `.atl/skill-registry.md` / `tier0-context.*`, and add Tier-3 tasks for new skills.
  - Checks: `pnpm test`, `pnpm doctor`, `pnpm validate:strict -- --harness-check --quality-score`, `pnpm spector -- --strict`, `pnpm audit:tier2 -- --strict`, `pnpm eval:lift -- --mode dry-run`, `pnpm test:addon`.

## Tasks

- [x] **T1** (S1 | route: inline | status: completed): Hygiene, `.gitignore`, `skill-router.mjs` `--no-turn-cache`, `catalog-doctor.test.mjs` deterministic hash exclusion, `gentle-ai-dsh/verify.mjs` safe evaluator, and Gentle-AI 5.3.0 doc alignment (`pnpm test` 287/287 PASS, `pnpm test:addon` 3/3 PASS, `catalog-doctor` 7/7 PASS).
- [x] **T2** (S2 | route: inline | status: completed): Implement `skill-spector.mjs` + `.skillspector-baseline.json`, fix `validate-skills.mjs`, and add `test/skill-spector.test.mjs` (`pnpm spector -- --strict`: Risk `0/100`, `2` SHA-256 baselined; `validate-skills --strict --harness-check --quality-score`: `259/259` pass, avg `98.6`, min `97.5`).
- [x] **T3** (S2 | route: inline | status: completed): Implement `audit-tier2-overlap.mjs`, fix `pilot-eval.mjs`, implement `eval-skill-lift.mjs` + `evals/tier3-tasks/` + tests (`pnpm audit:tier2 -- --strict`: `0` undocumented critical overlaps / collisions; `pnpm eval:lift -- --mode dry-run`: `+100` pts lift, `100%` discoverability; `37/37` targeted tests PASS).
- [x] **T4** (S3 | route: inline | status: completed): Installer token diet (`core` default, `--prune-deprecated`), `check-install-state.mjs` fix, registry exclusion of all deprecated skills, and de-dogmatizing meta-skills (`72/72` Slice 2 tests PASS, `catalog-doctor` 7/7 PASS, `pnpm spector -- --strict` 0 findings, `pnpm audit:tier2 -- --strict` 0 critical/collisions).
- [ ] **T5** (S4 | route: inline | status: in_progress): Author `mcp-code-mode` and `apple-hig-liquid-glass`; upgrade `motion-video-pipeline`, `visual-effects`, `design-driven`, and `nano-banana`.
- [ ] **T6** (S4 | route: inline | status: pending): Sync catalog manifest/indexes/addon, add Tier-3 eval tasks for new skills, and run full verification suite.

## Log

- **L1 (2026-12-14)**: User authorized planning and execution for `skillsGV` ("SkillHeve") upgrade in this repository after separating `robloxIA` into its own prompt/chat. Branch `feat/skillsgv-v4-nvidia-eval-upgrade` created cleanly from `main`.
- **L2 (2026-12-15)**: T1 completed (`81e6ed4`).
- **L3 (2026-12-15)**: T2 + T3 completed (`e15b504`).
- **L4 (2026-12-15)**: T4 completed (`install-skills.mjs` `core` default + `--prune-deprecated`, `check-install-state.mjs` tier & deprecated aware, `.atl/skill-registry.md` excludes all deprecated skills, `expert-debugger` demoted from `core` to `full`, `tech-stack-advisor`/`project-tracker`/`research-first` reconciled). Observed: `72/72` Slice 2 tests PASS, `catalog-doctor` 7/7 PASS. Risk: item 3 + item 5 (shared installer default tier & `check-install-state.mjs` CLI behavior).
