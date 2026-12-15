---
name: project-tracker
description: "Maintain a concise, minimal-token project ledger (`PROJECT_TRACKER.md`) for multi-week roadmap state, architectural decisions, and deferred items. Use when coordinating long-lived project context across sessions. Do NOT use to override `odd/tasks/<feature>.md` or halt authorized ODD execution."
license: MIT
compatibility: "Compatible with Gentle-AI 5.3.0+, Claude Code, OpenCode, Cursor, Copilot, Codex, Antigravity."
allowed-tools: Read Write
metadata:
  trigger: ["project tracker", "project ledger"]
  scope: [global, project]
  version: "2.0.0"
---

# Project Tracker (Lightweight Multi-Session Ledger)

Provides an optional, stack-agnostic summary ledger (`PROJECT_TRACKER.md`) for high-level roadmap visibility without duplicating or blocking [`odd-workflow`](../../00-meta-skills/odd-workflow/SKILL.md).

## Hard Rules

- **ODD Takes Precedence**: Active implementation tracking lives in `odd/tasks/<feature>.md` + Engram (`odd/<feature>/tasks`). Never require pausing authorized ODD work for manual phase confirmation when the user already authorized the scope.
- **Stack-Agnostic**: Record the project's actual verified stack and constraints; never impose hardcoded frameworks, arbitrary line-count caps, or unrelated telemetry requirements.
- **Evidence Before Checkoff**: Mark a milestone `[x]` only after running its verification commands and recording observed output (`dod-checker` / `verification-before-completion`).

## Canonical Template (`PROJECT_TRACKER.md`)

```markdown
# PROJECT LEDGER: <Project Name>

## 1. Identity & Stack
- **Goal**: <one-sentence objective>
- **Stack**: <actual verified stack>

## 2. Active Constraints
- <verified project invariants only>

## 3. Roadmap
- `[x]` Milestone 1 — <deliverable + commit/evidence>
- `[/]` Milestone 2 — <active deliverable>
- `[ ]` Milestone 3 — <planned deliverable>

## 4. Decision Log
- `[YYYY-MM-DD]` <decision + rationale + link to odd/tasks/ or ADR>

## 5. Deferred Issues
- <tracked non-blocking debt>
```
