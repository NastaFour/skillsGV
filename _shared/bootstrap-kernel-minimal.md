<!--
  bootstrap-kernel-minimal.md — always-on kernel template (harness WITH gentle-ai active).
  Gentle-AI 5.3.1 already injects ODD/memory/persona into the system prompt; duplicating
  process rules here creates competing instructions. Add only skillsGV-specific gates.
-->
<!-- skillsGV:kernel:start -->
## skillsGV — Skill Catalog Overlay (Gentle-AI 5.3.1)

`skillsGV` is installed alongside `Gentle-AI 5.3.1` (`ODD` remains owned by the system prompt).

- **Skill Discovery**: Route `<= 5` relevant skills via `skill-router.mjs` or `.atl/skill-registry.md`; read only those `SKILL.md` files.
- **Deterministic Gates**: UI -> `design-driven` (missing product/software spec + plain-language 3-option pitch on greenfield -> `DESIGN_SYSTEM.md` -> `verify-frontend-gates.mjs`; optional `chrome-devtools-mcp`). Backend -> `backend-driven` (`verify-backend-gates.mjs`).
- **Auto-EGM & Security**: Large/heavy-logic plans pass `egm-spec-review` (3 Goldfishes) before `odd/tasks/<feature>.md`; pre-scan untrusted external files with `safe_read.py` (`9/8/10`).
- **Gitignored Installs**: Do not commit `.skills-install/`, `.atl/`, `.claude/settings.local.json`, or installed skill folders.
- **Floor, Not Ceiling (Evidence-Gated)**: Security and test floors hold; `[Beyond-Baseline: <reason>]` requires passing tests or metrics and never blocks reviewer rollback.
<!-- skillsGV:kernel:end -->
