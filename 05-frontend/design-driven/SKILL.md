---
name: design-driven
description: "Trigger: design-driven, design gate, D1b, DESIGN_SYSTEM.md, design read, think outside the box, chasis arquetipico, verify-frontend-gates, frontend studio. Use before generating or refactoring any UI/frontend to run the 3-Phase Frontend Engine v4 (Phase 1 1-message Creative Pitch & DESIGN_SYSTEM.md manifest, Phase 2 Positive-Only Canvas with <=5 capability skills, Phase 3 deterministic DOM-geometry/ui-diff gate + blind Subtractive critic). Do NOT use for backend-only services without visual surfaces."
license: MIT
compatibility: "Compatible with Claude Code, OpenCode, Cursor, Copilot, Codex, Antigravity. Requires Node 20+ and pnpm 9+."
allowed-tools: Bash(node:*,pnpm:*,git:*) Read Write
allows-script-exec: "verify-frontend-gates.mjs spawns sibling skill audit scripts via node:child_process"
metadata:
  tier: "core"
  trigger: ["design-driven", "design driven", "DESIGN_SYSTEM.md", "design system", "ui mockup", "ux validation", "color palette", "stitch", "d1b", "think outside the box", "verify-frontend-gates", "frontend studio"]
  scope: [global, project]
  version: "4.0.0"
---

# 🎨 Design-Driven Development v4 — Frontend Engine, Creative Pitch & Visual Gate

Enforces intentional, anti-slop UI across **2 execution tiers** and **3 non-blocking phases** (`<= 5` skills/turn) anchored on **`DESIGN_SYSTEM.md`**, **`verify-frontend-gates.mjs`**, and **`ui-diff`**.

## 🚦 Execution Topology & User API-Key Model Protocol

- **Tier 0 — Inline Fast-Path (`< 50` UI lines / tweak, single surface, `builder_model == inherit`)**: Read `DESIGN_SYSTEM.md` `## Runtime Contract`, edit inline, run `verify-frontend-gates.mjs` (`0` subagents).
- **Tier 1 — Frontend Studio (Greenfield, archetype overhaul, `>= 2` visual/kinetic domains, or Model-Offload)**:
  - Main orchestrator stays **thin** (`0` heavy craft skills loaded in coordinator context), runs Phase 1 quick 3-option pitch, writes `DESIGN_SYSTEM.md`, and dispatches **`frontend-builder`** (Phase 2) + **at most 1 blind `frontend-critic`** (Phase 3) with exact `## Allowed edit surfaces` + `## Skills to load before work`.
  - **User API-Key Model Override (`L1–L4`)**: If the user specifies `--frontend <model>` / `--agent frontend-builder:<model>`, resolve `L1` (per-call ID) → `L2` (tier enum) → `L3` (`apply.mjs` config) → `L4` (host inherit). Fail fast and ask for a valid model ID (or explicit `inherit`) rather than silently downgrading to `cheap`.

## Hard Invariants vs Creative Upper-Bound (`Floor, Not Ceiling`)

- **Floor**: (1) Record the `Design Read` inside `DESIGN_SYSTEM.md` (not as mandatory chat spam on frontier models); (2) Real domain data + full states (`hover`, `focus-visible`, `active`, `disabled`, `loading`, `error`); (3) Semantic OKLCH tokens with **1:1 name parity** between `DESIGN_SYSTEM.md` and CSS custom properties (`--surface-*`, `--text-*`, `--accent-*`, `--border-*`); (4) WCAG 2.2 AA, `prefers-reduced-motion`, zero `0–2px` wireframe box-walls and zero `" / "` clutter.
- **Ceiling (`[Beyond-Baseline]`, frontier models only)**: Archetypes `A–G` are launchpads; **Archetype H (`Bespoke`)** unlocks bold lateral aesthetics governed by the **`Rule of One` (`Craft Budget`)**: 1 high-craft focal zone, 80% calm readable canvas. `[Beyond-Baseline]` claims must be backed by passing verification or measured polish; small models stick to the strict floor.
- **On-Demand Detail / Reference Fidelity**: Default Phase 2 builds prioritize clean verified real media (`naturalWidth > 0`), DOM geometry, typography hierarchy, and tactile micro-interactions; heavy procedural texturing, bespoke multi-part vector emblems, and shader post-processing remain **opt-in** when explicitly requested or anchored to a user-supplied reference image extracted in Phase 1.

## 🔄 The 3-Phase Frontend Engine v4 (Subagent Context-Split across All Frontend Skills)

Divide work across **phase-scoped subagents** (`<= 5` skills per subagent context; spawn parallel/staged subagent slices `2A`+`2B` or `3A`+`3B` when a build spans multiple domains so **100% of relevant catalog skills get used without overloading any single agent**):

1. **Phase 1 — Product Spec + 3-Option Visual Pitch & `DESIGN_SYSTEM.md` (Orchestrator + Optional Discovery Subagent)**:
   - Run the **compact 1-message Product Spec + 3-option visual pitch** ([`references/d1b-questionnaire.md`](references/d1b-questionnaire.md)) gated by the **Domain Eligibility Matrix** — ask only missing software/product scope details first, then let the user reply `1`, `2`, or `3` (zero internal skill/chassis names in client-facing text).
   - **Phase 1 Skills (DNA, Tokens, Copy, CRO & Assets — load or delegate before freezing `DESIGN_SYSTEM.md`)**:
     - *Reference & DNA Extraction*: `hallmark-design-study`, `component-scrapper-mcp`, `figma-mcp`, `figma-implement`, `open-design`
     - *Tokens & Brand*: `design-system-tokens`, `oklch-theme-injector`, `brand-guidelines`
     - *Messaging & CRO*: `storybrand-messaging`, `copywriting`, `lean-ux`, `page-cro`, `onboarding-cro`, `signup-flow-cro`, `popup-cro`
     - *Visual Assets*: `nano-banana`, `banana-claude`, `asset-generator-mcp`
   - Persist [`references/design-system-template.md`](references/design-system-template.md) into `DESIGN_SYSTEM.md` (`## Runtime Contract`, `## Craft Budget`, and `## Capability & Skill Manifest` listing **only** the exact `phase2a`, `phase2b`, `phase3a`, `phase3b` skills that will actually be read and executed in this session — zero decorative or unused entries).

2. **Phase 2 — Positive-Only Canvas (`frontend-builder`: 1-Builder Default vs. `data-kinetic-*` Disjoint Island Split)**:
   - **Default Topology (`<= 5` build skills or `< 250` UI lines)**: Spawn **1 `frontend-builder`** that includes `micro-interactions` + `emil-kowalski` in its baseline so tactile choreography and structure are authored in one pass with zero handoff overhead.
   - **Multi-Domain Island Topology (`needsBuilder2B == true`, `> 5` build skills, or heavy 3D/Shader/GSAP focal island)**: Split **vertically by disjoint file surfaces** using the **TRIZ `data-kinetic-*` Anchor Contract** declared in `DESIGN_SYSTEM.md`:
     - **Builder `2A` (Core Stack, Structure, Forms, State & Platform — `src/components/**`, `src/sections/**`, `src/pages/**`, `src/styles/**`)**:
       - Stamps declarative `data-kinetic-root`, `data-kinetic-item`, and `data-kinetic-canvas` hooks on the focal zone DOM without importing heavy WebGL/GSAP timelines.
       - *Web Stack & Foundations*: `tailwind-4`, `react-19`, `nextjs-15`, `react-vite`, `vercel-composition-patterns`, `vercel-react-best-practices`, `frontend-design`, `ui-ux-pro-max`, `ai-ui-generation`, `modern-web-guidance`, `micro-interactions`, `emil-kowalski`
       - *Forms, Data, State, i18n & Perf*: `forms-validation-react`, `zod-4`, `zustand-5`, `prisma-frontend-types`, `i18n-localization`, `lazy-loading-patterns`, `openseo` (Astro Local SEO)
       - *Angular / Mobile / Desktop*: `angular-core`, `angular-architecture`, `angular-forms`, `angular-performance`, `react-native`, `swiftui-native`, `kotlin-android-compose`, `pwa-capacitor`, `electron`, `deep-linking-mobile`, `offline-sync-mobile`, `push-notifications`, `maps-gps`
     - **Builder `2B` (Isolated Kinetic / 3D / Shader / Deck Island — `src/kinetic/**`, `src/shaders/**`)**:
       - Attaches GSAP/ScrollTrigger timelines, R3F/Three.js canvases, or GLSL shaders exclusively via `[data-kinetic-*]` selectors or isolated island components in `src/kinetic/**` and `src/shaders/**` (zero file overlap with `2A`).
       - *Tactile & Physics Choreography*: `micro-interactions`, `emil-kowalski` (Disney choreography), `motion-framer`, `lottie-animations`, `page-transitions`, `vercel-react-view-transitions`
       - *Scroll, 3D, Shaders & Decks*: `motion-gsap`, `scroll-animations`, `scroll-world-storytelling`, `three-js-web`, `shader-dev`, `visual-effects`, `web-animation-sources`, `motion-video-pipeline`, `frontend-slides-deck` (editorial SVG diagrams)
   - **Prohibition**: Audit/critique skills (`taste-skill`, `impeccable`, `web-design-guidelines`, `ai-design-check-stageshow`, `refactoring-ui`, `interface-design`, `ux-auditor-agent`) are **FORBIDDEN** during Phase 2 (`skill-router.mjs --phase 2a|2b` strips them deterministically).

3. **Phase 3 — Deterministic Geometry First + At Most 1 Blind Critic (`frontend-critic`)**:
   - **Layer 0 (`0` LLM tokens — ALL edits)**: Run `node <skills-dir>/design-driven/scripts/verify-frontend-gates.mjs --srcDir src --webDir .` (e.g. `.claude/skills/design-driven/scripts/verify-frontend-gates.mjs` in installed projects, or `05-frontend/design-driven/scripts/verify-frontend-gates.mjs` in the catalog repo). On live/greenfield/major web builds, pass `--live <url>` (which runs `ui-diff` on `desktop,mobile`), and run `ui-diff --url <url> --viewports desktop,mobile,compact --json` (`1280×800`, `390×844`, `360×780`) to verify `sibling-overlap`, `stuck-low-opacity`, and `nav-item-wrap`, then **inspect the captured PNGs with the host file/image read tool (`Read` / `read_file`)** before reporting completion. Short-circuit back to builder on geometry failures.
   - **Optional Live Browser Check (`chrome-devtools-mcp`)**: When `chrome-devtools-mcp` is available in the host runtime, use it to inspect live DOM geometry, console errors, network failures, and layout shifts directly; gracefully fall back to Layer 0 / Playwright when unavailable.
   - **Layer 1 (Strictly Read-Only Blind `frontend-critic` — 1 combined critic max on major/High-Risk builds; pick `<= 5` skills from 3A/3B below)**:
     - **Critic `3A` (Visual Craft, Dials, Hierarchy & Anti-Slop)**: `impeccable`, `taste-skill`, `refactoring-ui`, `interface-design`, `ai-design-check-stageshow`
     - **Critic `3B` (UX, Accessibility, Guidelines, Copy Deslop & Debugging)**: `web-design-guidelines`, `ux-auditor-agent`, `motion-accessibility`, `humanizer` (`deslop`), `frontend-debugging-protocol`, `expo-production-auditor`, `mobile-automation-mcp`
     - **Read-Only Charter**: Critics are **read-only evaluators** (`allowed_edit_surfaces: []`) inspecting `(DESIGN_SYSTEM.md, git diff, Layer 0 telemetry, optional 2×2 Contact Sheet PNG)` and returning 1 unified subtractive punchlist (align, declutter, polish legibility). Critics may flag and revert any unverified or broken `[Beyond-Baseline]` experiment. The builder executes at most **1 remediation pass + 1 Layer 0 recheck**.

## The 8 Archetypal Chassis & `DESIGN_SYSTEM.md` 3-Line `Design Read`
Dials tuple legend: `[V, M, D]` = `[DESIGN_VARIANCE, MOTION_INTENSITY, VISUAL_DENSITY]` (`1-10`).

- **A. `Technical Monograph`** `[7,2,8]` · **B. `Industrial Spec-Sheet`** `[3,1,9]` · **C. `The Gallery`** `[9,4,2]` · **D. `The Kinetic Utility`** `[4,8,7]` · **E. `The Precision Instrument`** `[4,5,7]` · **F. `The Humanist Companion`** `[5,4,5]` · **G. `The System Native`** `[3,2,7]` · **H. `Bespoke / Out of the Box`** (Cliché Inversion + Cross-Domain Metaphor + 3 Mechanical Laws + `[Beyond-Baseline]`).

```text
Design Read:
1. Direction/Chassis: [Archetype A-H] — [Target audience & Think-Outside-the-Box thesis]
2. Hierarchy & Tokens: [--surface-*, --text-*, --accent-*, --border-* in OKLCH + typographic scale]
3. Craft Signature: [3 mechanical rules + focal zone signature [Beyond-Baseline: <reason>]]
```

## 📚 References

- [`references/anti-slop-libraries.md`](references/anti-slop-libraries.md) — Archetype-mapped registry of curated anti-slop UI libraries (`shadcn/ui`, `Park UI`, `21st.dev`, `Cult UI`, `Smooth UI`, `Spell UI`, `8bitcn`, `Aceternity`, `Magic UI`) with `Rule of One` guardrails.
