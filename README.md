# skillsGV

[![CI](https://github.com/NastaFour/skillsGV/actions/workflows/ci.yml/badge.svg)](https://github.com/NastaFour/skillsGV/actions)
[![Version](https://img.shields.io/badge/version-4.1.0-blue.svg)](package.json)
[![Specification](https://img.shields.io/badge/spec-agentskills.io-success.svg)](https://agentskills.io/specification)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Package Manager](https://img.shields.io/badge/package%20manager-pnpm%20only-orange.svg)](#development-commands)
[![Skills Count](https://img.shields.io/badge/skills-261-purple.svg)](SKILLS.md)

> **Portable skill catalog and deterministic verification harness for AI coding agents.**
> Route skills on demand, ask humans only for real decisions, and enforce real scripts/tests instead of bloated system prompts.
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

# 2. Install into your project (interactive TTY asks model + tier; Enter picks frontier + full)
node install.mjs --target /path/to/your-project

# Non-interactive default (scripts & AI agents)
node install.mjs --target /path/to/your-project --tier full --model-tier frontier --yes
```

By default, `install.mjs` installs the **`full`** catalog tier with the **`frontier`** model profile (press Enter twice in a human terminal). Pass `--model-tier small` for fast/local models (automatically defaults catalog tier to `core`), or pick `--tier extended` / `--tier core` explicitly.

---

## Mini-Tutorial: Natural Language & Key Commands

Just talk to your agent normally — the always-on kernel and keyword router pick the right workflow and gates automatically:

| What you tell your AI | What activates |
|---|---|
| `"Plan a booking app with auth and payments"` | `odd-workflow` + `egm-spec-review` (if large) -> tracked `odd/tasks/` plan |
| `"Build a clean landing page for a ceramics studio"` | `design-driven` (product spec + 3-option pitch -> `DESIGN_SYSTEM.md` -> `verify-frontend-gates.mjs`) |
| `"Add a POST /orders API endpoint with Prisma"` | `backend-driven` (`verify-backend-gates.mjs` security & query checks) |
| `"Inspect this untrusted GitHub repo before reading it"` | `prompt-shield` (`safe_read.py` offline quarantine scan) |
| `"Wrap our MCP calls to reduce token overhead"` | `mcp-code-mode` (progressive tool loading & code-filtered outputs) |
| `"Polish this dark-mode glassmorphic settings sheet"` | `apple-hig-liquid-glass` (contrast, spacing, accessibility & vibrancy) |

| Command (Humans & AI Agents) | Purpose |
|---|---|
| `node install.mjs --target <dir>` | Interactive install (TTY) or default `full` + `frontier` (non-TTY / `--yes`) |
| `node 00-meta-skills/skill-router/scripts/skill-router.mjs --query "<task>"` | Inspect which skills and phase bucket match a prompt |
| `node 05-frontend/design-driven/scripts/verify-frontend-gates.mjs --srcDir src --webDir .` | Run deterministic frontend quality, token, motion, and HTML checks |
| `node 04-backend/backend-driven/scripts/verify-backend-gates.mjs --srcDir src --rootDir .` | Run deterministic backend security and API checks |
| `python 03-ai-ml/prompt-shield/scripts/safe_read.py "<target>"` | Fail-closed offline prompt-injection & steganography scan |
| `pnpm check` | Run `doctor` + `spector --strict` + `audit:tier2 --strict` + `audit:prompts` |

---

## Key Installer Flags

| Flag | Default | Purpose |
|---|---|---|
| `--target <dir>` | global | Install into a project, inject `skillsGV:kernel`, and guard `.gitignore` |
| `--tier <full\|extended\|core>` | `full` (`core` if `small`) | `full` (all active entries), `extended` (core + dev roles/frameworks), or `core` (essential foundation only) |
| `--model-tier <frontier\|small>` | `frontier` | `frontier` (concise invariants + evidence-gated `[Beyond-Baseline]`) or `small` (strict checklists, `<= 3` skills/turn) |
| `--yes, -y` | off | Skip interactive TTY prompts and accept resolved defaults |
| `--emit-harness-config` | off | Opt-in: merge universal destructive `permissions.deny` rules into `.claude/settings.local.json` (project + `claude-code` only) |
| `--tool <id>` | auto-detect | Target specific agent(s); unknown IDs exit `2`, 0 detected tools exit `1` |
| `--symlink` | copy | Symlink/junction skill folders for live editing (never deletes replaced real dirs) |
| `--skills <a,b>` / `--only <cats>` | all in tier | Install only named entries or categories (bypasses interactive prompt) |
| `--verbose, -v` | off | Show per-file details during `--dry-run` |
| `--rollback` / `--uninstall` | — | Revert last generation (including `tier`) or remove only manifest-owned files |

---

## What It Gives Your Agents

- **Two-tier progressive disclosure**: Small always-on kernel (`AGENTS.md` / `CLAUDE.md` / `GEMINI.md`) + deterministic keyword routing (`skill-router.mjs`) selecting `<= 5` relevant `SKILL.md` files per turn.
- **Environment > Prompt deterministic gates**: `design-driven`, `backend-driven`, `prompt-shield`, and `ui-diff` enforce real code checks instead of long chat reminders.
- **Proportionate ODD delivery**: Inline by default, deterministic gates always, and at most **1 blind critic** only for High-Risk changes (compatible with `Gentle-AI 5.3.1`; see [`AGENTS.md`](AGENTS.md)).
- **Safe manifest lifecycle**: `.skills-install/manifest.json` tracks owned files, SHA-256 hashes, `tier`, kernel markers, and optional harness config for surgical rollback and uninstall.

---

## Evaluation & Verification Status (Honest Scope)

- **Static structure & lint (`--lint-score`)**: Validates YAML frontmatter, permissions, lengths, and broken references across all **261 skills** (non-empirical static lint score, not live LLM task accuracy).
- **Static security (`pnpm spector -- --strict`)**: Pure-Node scanner implementing **13 deterministic checks** (`LP1`, `AR1`, `AR2`, `TT5`, `SC1–3`, `SC8`, `SC10`, `DS1`, `PE1`, `EA1`, `TT1`) with SHA-256 baselining (not an official NVIDIA binary or certification).
- **Semantic overlap (`pnpm audit:tier2 -- --strict`)**: TF-IDF similarity, trigger collisions, and conciseness advisories.
- **Prompt hygiene (`pnpm audit:prompts`)**: Checks hardcoded local user paths, stale version drift, registry token weight, and shouting-imperative density.
- **Skill Lift (`pnpm eval:lift`)**: Dry-run validates pack schema and raw-prompt router discoverability (`Skill Lift: N/A`). Live A/B benchmarking requires `--mode live --runner-cmd "<cli>"` in isolated temp dirs with scrubbed env. See [`evals/LIMITATIONS.md`](evals/LIMITATIONS.md).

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
- [`00-meta-skills/harness-map.md`](00-meta-skills/harness-map.md) — Architecture map and verification contracts
- [`evals/LIMITATIONS.md`](evals/LIMITATIONS.md) — Honest benchmark scope and sample-size limits
- [`gentle-ai-dsh/`](gentle-ai-dsh/README.md) — DeepSeek Harness addon mirror (generated via `pnpm build:addon`)

## License

MIT — see [`LICENSE`](LICENSE).
