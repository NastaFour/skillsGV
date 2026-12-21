---
name: skill-sync
description: Distributes skills from this catalog to multiple AI agent configurations using cross-platform file operations (copy, symlink, junction). Detects which tools are installed on the host and creates the right folder structure for each. Use when installing skills into a new project or syncing updates across tools.
license: MIT
compatibility: Requires Node 20+ and pnpm 9+. Cross-platform (Windows, macOS, Linux). No MCP required.
metadata:
  trigger: ["sync skills", "instalar skills", "distribuir skills", "deploy skills", "share skills"]
  scope: [root-only]
  version: "1.0.0"
allowed-tools: Bash(node:*) Bash(mkdir:*) Bash(cp:*) Bash(mklink:*) Read Write Edit
---

# 🔄 Skill Sync (Cross-Tool Distribution)

Use this meta-skill (or the `scripts/install-skills.mjs` script in this folder) to install skills from this catalog into any project for any supported agent.

## 🎯 Supported Agents

The script auto-detects which of these are present and installs skills accordingly:

| Agent | Detection path | Install path |
|---|---|---|
| Claude Code | `~/.claude/` or `claude` on PATH | `~/.claude/skills/` |
| OpenCode | `~/.config/opencode/` or `opencode` on PATH | `~/.config/opencode/skills/` |
| Cursor | `~/.cursor/` | `~/.cursor/skills/` |
| Copilot (VS Code) | `~/.copilot/` | `~/.copilot/skills/` |
| Codex | `~/.codex/` or `codex` on PATH | `~/.codex/skills/` |
| Gemini CLI | `~/.gemini/` or `gemini` on PATH | `~/.gemini/skills/` |
| Antigravity | `~/.gemini/antigravity/`, `~/.gemini/antigravity-cli/`, `~/.agents/`, or `antigravity`/`agy` on PATH | `~/.gemini/antigravity/skills/` (fallback: `~/.agents/skills/` if `~/.gemini/antigravity/` is absent) |
| Kiro | `~/.kiro/` or `kiro` on PATH | `~/.kiro/skills/` |
| Windsurf | `~/.codeium/windsurf/` | `~/.codeium/windsurf/skills/` |
| DeepSeek IDE (TUI) | `~/.deepseek/` or `deepseek` on PATH | `~/.deepseek/skills/` |
| DeepSeek Harness (`dsh`) | `~/.dsh/` | `~/.agents/skills/` |

## 🤖 AI-Assisted Installation

When a user asks in natural language to install skills without specifying tier or model profile, ask **one short question** before running the installer:

> Which catalog tier do you want (`full` [default — all active entries], `extended`, or `core`) and for which model profile (`frontier` [default — reasoning models] or `small` [strict checklists, defaults catalog tier to `core`])?

Then run with `--yes` so non-interactive execution never blocks:

```bash
node install.mjs --target "/path/to/project" --tier <full|extended|core> --model-tier <frontier|small> --yes
```

In an interactive human terminal (`stdin`/`stdout` TTY, outside CI), `node install.mjs` prompts for those two choices automatically (press Enter twice for `frontier` + `full`).

## 🚀 Quick Start

From the catalog root:

```bash
# Install globally for all detected agents (default: full + frontier)
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --yes

# Install into a specific project (project-local)
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --target "C:\path\to\project" --tier full --model-tier frontier --yes

# Install lean core tier for a smaller/local model
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --target "C:\path\to\project" --model-tier small --yes

# Opt-in deny rules for Claude Code (.claude/settings.local.json)
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --target "C:\path\to\project" --emit-harness-config --yes

# Install only specific categories
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --only "04-backend,05-frontend"

# Install specific individual skills by name
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --skills "odd-workflow,design-driven"

# Symlink mode (single source of truth, no duplication)
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --symlink --yes

# Preview changes without writing / rollback / uninstall
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --dry-run
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --target "C:\path\to\project" --rollback
node ./00-meta-skills/skill-sync/scripts/install-skills.mjs --target "C:\path\to\project" --uninstall
```

## 🪟 Windows Notes

The script uses Node's `fs.symlinkSync` with `type: 'junction'` on Windows. This works without admin privileges. Falls back to recursive copy if junction creation fails (e.g., on FAT32 or network drives).

## 🔁 Sync Strategies

### Strategy 1: Copy (default)
- Each tool gets its own copy of the SKILL.md
- Pros: tools can't see each other, easy to customize per-tool
- Cons: must re-run sync to update

### Strategy 2: Symlink (`--symlink`)
- All tools point to the same files in the catalog
- Pros: single source of truth, changes propagate instantly
- Cons: renaming a tool folder breaks the link

### Strategy 3: Project-local
- Installs to `<project>/.claude/skills/`, `<project>/.cursor/skills/`, etc.
- Use when working in a project repo, not on a global catalog

## 📋 What the Script Does

1. Reads `catalog.json` and walks active skill directories (`SKILL.md`), excluding deprecated entries by default
2. Resolves `--tier` (default `full`, or `core` when `--model-tier small`) and `--model-tier` (default `frontier`), prompting interactively only in a human TTY without bypass flags
3. Detects which target agents are available (deduplicating shared install paths)
4. For each skill:
   - Creates `<target>/<skill-name>/` directory
   - Copies (or junctions/symlinks) `SKILL.md` plus `references/`, `scripts/`, `assets/` and records SHA-256 ownership in `.skills-install/manifest.json`
5. Injects the `skillsGV:kernel` block into project context files, guards `.gitignore`, and prints a summary

## 🚫 What's NOT Covered

- MCP server provisioning/installation (`mcp-manifest.json` declares 6 optional MCP servers with documented fallbacks, but this script does not register or configure them in each tool)
- Per-agent prompt customization (use agent-specific config files)
- Updating skills in tools that are not running (you must restart the tool to re-read skills)

## 🔄 Related Meta-Skills

- `skill-creator` — create new skills
- `skill-validator` — verify spec compliance
