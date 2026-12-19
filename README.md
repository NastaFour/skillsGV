# skillsGV

[![CI](https://github.com/NastaFour/skillsGV/actions/workflows/ci.yml/badge.svg)](https://github.com/NastaFour/skillsGV/actions)
[![Version](https://img.shields.io/badge/version-4.0.0-blue.svg)](package.json)
[![Specification](https://img.shields.io/badge/spec-agentskills.io-success.svg)](https://agentskills.io/specification)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Package Manager](https://img.shields.io/badge/package%20manager-pnpm%20only-orange.svg)](#development-commands)
[![Skills Count](https://img.shields.io/badge/skills-261-purple.svg)](SKILLS.md)
[![Process](https://img.shields.io/badge/process-ODD%20(Gentle--AI%205.3.0)-brightgreen.svg)](AGENTS.md)

> **Portable skill catalog and deterministic verification harness for AI coding agents.**
> Install only what you need, route skills on demand, and enforce real scripts/tests instead of bloated system prompts.
>
> *Documentación en español: [`README.es.md`](README.es.md).*

---

## Quick Start (30 seconds)

Requires **Node.js 20+** and **pnpm** (pure `.mjs` scripts; Windows, macOS, Linux).

```bash
git clone https://github.com/NastaFour/skillsGV.git
cd skillsGV

# 1. Preview what will be installed (quiet summary by default)
node install.mjs --target /path/to/your-project --dry-run

# 2. Install core tier into your project (injects always-on kernel + updates .gitignore)
node install.mjs --target /path/to/your-project
```

By default, `install.mjs` installs the **`core`** tier (foundational process, testing, security, and UI/backend gates — keeping agent context lean). Pass `--tier extended` or `--tier full` to install more of the **261 skills** catalog.

---

## Key Installer Flags

| Flag | Default | Purpose |
|---|---|---|
| `--target <dir>` | global | Install into a project, inject `skillsGV:kernel`, and guard `.gitignore` |
| `--tier <core\|extended\|full>` | `core` | `core` (~36 foundational entries), `extended` (adds dev/framework roles), or `full` (all active entries) |
| `--model-tier <frontier\|small>` | `frontier` | `frontier` (concise invariants + evidence-gated `[Beyond-Baseline]`) or `small` (explicit checklists, `<= 3` skills/turn, strict floor) |
| `--emit-harness-config` | off | Opt-in: merge universal destructive `permissions.deny` rules into `.claude/settings.local.json` (project + `claude-code` only; never bans `npm` or `.env`) |
| `--tool <id>` | auto-detect | Target specific agent(s); unknown IDs exit `2`, 0 detected tools exit `1` |
| `--symlink` | copy | Symlink/junction skill folders for live editing |
| `--skills <a,b>` | all in tier | Install only named entries |
| `--verbose, -v` | off | Show per-file details during `--dry-run` |
| `--rollback` / `--uninstall` | — | Revert last generation or remove only manifest-owned files (preserving user edits) |

---

## What It Gives Your Agents

- **Two-tier progressive disclosure**: Small always-on kernel (`AGENTS.md` / `CLAUDE.md` / `GEMINI.md`) + deterministic keyword routing (`skill-router.mjs`) selecting `<= 5` relevant `SKILL.md` files per turn.
- **Environment > Prompt deterministic gates**:
  - Frontend: `design-driven` (`verify-frontend-gates.mjs` + optional `chrome-devtools-mcp` inspection).
  - Backend: `backend-driven` (`verify-backend-gates.mjs`).
  - Untrusted external files: `prompt-shield` (`safe_read.py` offline quarantine).
- **Gentle-AI 5.3.0 ODD workflow**: Work inline by default, run deterministic checks always, and spawn at most **1 blind critic** only for High-Risk changes (see [`AGENTS.md`](AGENTS.md)).
- **Safe manifest lifecycle**: `.skills-install/manifest.json` tracks owned files, SHA-256 hashes, kernel markers, and optional harness config for surgical rollback and uninstall.

---

## Evaluation & Verification Status (Honest Scope)

- **Static structure & lint (`--lint-score`)**: Validates YAML frontmatter, permissions, lengths, and broken references across all **261 skills**. This is a **non-empirical static lint score**, not live LLM task accuracy.
- **Static security (`pnpm spector -- --strict`)**: Pure-Node scanner implementing **13 deterministic checks** (`LP1`, `AR1`, `AR2`, `TT5`, `SC1–3`, `SC8`, `SC10`, `DS1`, `PE1`, `EA1`, `TT1`) with SHA-256 baselining. It is **not** an official NVIDIA binary or certification.
- **Semantic overlap (`pnpm audit:tier2 -- --strict`)**: TF-IDF similarity, trigger collisions, and conciseness advisories.
- **Prompt hygiene (`pnpm audit:prompts`)**: Checks hardcoded local user paths, stale Gentle-AI version drift, registry token weight, and shouting-imperative density.
- **Skill Lift (`pnpm eval:lift`)**: Dry-run validates pack schema and raw-prompt router discoverability (`Skill Lift: N/A`). Live A/B benchmarking requires `--mode live --runner-cmd "<cli>"`, running each arm in isolated temp dirs with scrubbed env. See [`evals/LIMITATIONS.md`](evals/LIMITATIONS.md) for current empirical sample limits.

---

## Development Commands

Use **`pnpm`** only inside this repository:

```bash
pnpm check                  # doctor + spector + audit:tier2 + audit:prompts
pnpm test                   # full unit & integration test suite
pnpm validate:strict -- --harness-check --lint-score --prompt-audit
pnpm eval:lift              # schema & raw-prompt discoverability check
pnpm registry:sync          # regenerate .atl/skill-registry.md
pnpm build:addon            # sync canonical catalog to gentle-ai-dsh/skills/
```

---

## Repository Map

- [`SKILLS.md`](SKILLS.md) — Generated index of all **261 skills** across 13 categories
- [`catalog.json`](catalog.json) — Single machine source of truth for metadata, tiers, and deprecations
- [`AGENTS.md`](AGENTS.md) — Always-on contract for agents working inside this repo
- [`00-meta-skills/harness-map.md`](00-meta-skills/harness-map.md) — Deep mapping of the harness architecture and RDD contracts
- [`evals/LIMITATIONS.md`](evals/LIMITATIONS.md) — Honest benchmark scope and sample-size limits
- [`gentle-ai-dsh/`](gentle-ai-dsh/README.md) — DeepSeek Harness addon mirror (generated via `pnpm build:addon`)

## License

MIT — see [`LICENSE`](LICENSE).
