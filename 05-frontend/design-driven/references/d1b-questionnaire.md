# Phase D1b — Product Spec + Compact 3-Option Visual Pitch

Replaces long questionnaires with **one concise message in two short parts** so the agent captures missing software/product scope first and lets the user pick a visual direction in seconds — using **plain human language only**.

> **Zero internal jargon rule**: Never mention internal skill names (`design-driven`, `emil-kowalski`, `tailwind-4`) or chassis labels (`Chassis C/F/H`) in user-facing pitches.

---

## Domain Eligibility Matrix

Classify the product before drafting the 3 visual options:

| Domain / Surface | Option 1 (Editorial) | Option 2 (Interactive Kinetic) | Option 3 (Bold Eligible Direction) |
|---|---|---|---|
| **Brand, Studio, Portfolio, Product Launch, Media, Events** | Crisp Editorial (`Gallery` / `Monograph`) | Interactive Kinetic (tactile transitions + signature interaction) | **Immersive 2D/3D/Shader** (bounded focal zone, `prefers-reduced-motion`) |
| **SaaS Dashboard, Admin/CRUD, Technical Docs, Forms/Checkout** | Crisp Editorial (`Precision` / `System Native`) | Functional Micro-Kinetic (fast feedback + useful interactive control) | **Data-Dense Precision or Editorial SVG** (avoid decorative 3D/shaders) |

---

## Default Interactive Message (Greenfield UI / App)

Send **one concise message** combining **Part A** (only the product/software spec details the user has NOT already provided) and **Part B** (3 tailored visual directions with sensible defaults), then wait for a reply before writing UI code:

```markdown
Before I start building, let me confirm a couple of quick details:

### A. Quick Product Spec (answer only what you want to specify)
- **Main goal & user flow**: [1 short question if unclear, e.g., what should a visitor do first?]
- **Functional scope & data**: [static/local state vs real backend/API/persistence, key edge cases or limits]
- **Real content & details**: [brand details, location/hours, pricing, or start with realistic sample data?]

### B. 3 Visual Directions (defaults: accessible contrast, clean type pairing, current model)
1. **[Human-friendly name — Editorial]** — [Light/accent palette + type pairing]. Signature: [spatial/typographic focal detail].
2. **[Human-friendly name — Interactive]** — [Palette + motion feel]. Signature: [useful interactive centerpiece].
3. **[Human-friendly name — Bold Concept]** — [Fresh inversion of industry cliché]. Signature: [bounded focal zone].

Reply with **`1`**, **`2`**, or **`3`** plus any answers from Part A (or overrides like light/dark, accent color, or typography).
```

- **One-Shot (`"one-shot"` / `"no questions"` / swarms)**: Auto-select Option 2 or 3 allowed by the Domain Eligibility Matrix, record the spec + synthesis inside `DESIGN_SYSTEM.md`, and proceed directly to build.

---

## Optional Deep Customization (Only When Requested)

Ask or capture these only if the user asks to customize beyond Parts A and B:
1. **Personality & Anti-Reference**: 3 brand adjectives and 1 generic style to avoid.
2. **Chassis (`A-H`) & Dials**: `[V, M, D]` = `[DESIGN_VARIANCE, MOTION_INTENSITY, VISUAL_DENSITY]` (`1-10`).
3. **Color Mode & Accent**: Warm light, deep dark, or dual theme + OKLCH accent.
4. **Typography**: High-contrast editorial serif, geometric sans, or technical mono (`tabular-nums`).
5. **Model Override**: Optional `--frontend <model>` override (default: current model).

---

## The 3 Mechanical Laws per Archetypal Chassis

Every `DESIGN_SYSTEM.md` records the 3 laws of its chosen chassis (remember: avoid replacing generic cards with `0-2px` wireframe box-walls):

| Chassis | Law 1 (Layout / Grid) | Law 2 (Surface / Radii / Borders) | Law 3 (Typography / Interaction) |
|---|---|---|---|
| **A. Monograph** `[7,2,8]` | Asymmetric 1:3 grid with sticky index | `1px` structural dividers between sections only | Serif/Sans contrast + clean margin notes |
| **B. Spec-Sheet** `[3,1,9]` | Dense 12-column compact matrix | Shared subtle borders (`0-4px`), no heavy shadows | `font-variant-numeric: tabular-nums` on metrics |
| **C. Gallery** `[9,4,2]` | `>= 45%` open negative space | Separate via whitespace, minimal borders | Bipolar scale (`clamp(2.75rem, 6vw, 5.5rem)` vs `0.75rem`) |
| **D. Kinetic** `[4,8,7]` | `100dvh` stage with focal canvas | Floating panels (`backdrop-filter` with `@supports` fallback) | Spring transitions + keyboard shortcuts |
| **E. Precision** `[4,5,7]` | Collapsible panels and dense lists | `6-8px` micro-radii, subtle `1px` luminance borders | `Cmd+K` navigation + instant hover (`<120ms`) |
| **F. Humanist** `[5,4,5]` | Centered reading flow (`60-70ch`) | Warm layered surfaces, `10-16px` radii, soft elevation | Clear copy + gentle transitions |
| **G. System Native** `[3,2,7]` | Predictable standard layouts | Semantic tokens on accessible primitives (Radix/Shadcn) | Task speed and consistency |
| **H. Bespoke** | Lateral inversion of domain cliché | Materiality matching the metaphor (never default `0-2px`) | Bounded focal signature (`Rule of One`) |
