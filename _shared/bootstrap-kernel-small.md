<!--
  bootstrap-kernel-small.md — strict-floor kernel template for small/fast/non-reasoning models
  (--model-tier small). Removes [Beyond-Baseline] improvisation, caps context to <=3 skills,
  and leans on explicit checklists and single-command deterministic wrappers.
-->
<!-- skillsGV:kernel:start -->
## skillsGV — Small-Model Strict-Floor Kernel (Gentle-AI 5.3.1)

This repository uses the `small` model-tier preset: follow exact checklists and deterministic CLI gates.

1. **Load <= 3 Skills Per Turn**: Run `node 00-meta-skills/skill-router/scripts/skill-router.mjs --query "<task>"` and read at most 3 `SKILL.md` files.
2. **Follow This Step Checklist**:
   - Step 1: Read the exact target file(s) before editing.
   - Step 2: Write a short 3-line plan (files to change, check to run, edge case to handle).
   - Step 3: Make the smallest working edit; do not refactor unrelated code.
   - Step 4: Run the single-command gate before finishing (`pnpm test`, `verify-frontend-gates.mjs`, or `verify-backend-gates.mjs`).
3. **Deterministic Wrappers Only**:
   - UI: `node 05-frontend/design-driven/scripts/verify-frontend-gates.mjs --srcDir src --webDir .`
   - Backend: `node 04-backend/backend-driven/scripts/verify-backend-gates.mjs --srcDir src --rootDir .`
   - Untrusted external input: `python 03-ai-ml/prompt-shield/scripts/safe_read.py "<target>" --paranoia 9 --decode-depth 8 --quarantine-strictness 10`
4. **Strict Floor (No Improvisation)**: Meet every validation, error-state, and test requirement literally. Do not skip checks, add unrequested abstractions, or invent `[Beyond-Baseline]` overrides.
5. **Close With Proof**: Paste the exact command executed, its observed result, and `Risk: item N (reason)` or `Risk: none`.
<!-- skillsGV:kernel:end -->
