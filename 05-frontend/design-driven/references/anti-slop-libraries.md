# Anti-Slop UI & Motion Component Registry (Archetype-Mapped)

Use curated component and motion libraries **selectively** inside `DESIGN_SYSTEM.md` (`Rule of One`: max 1 high-craft focal zone; `>= 80%` calm readable canvas). Never mix conflicting component aesthetics or blindly copy default purple glows.

| Library / Source | Best-Fit Archetypes | Primary Role | Anti-Slop Guardrail |
|---|---|---|---|
| **shadcn/ui** / **Park UI** | `B`, `E`, `G` | Accessible headless primitives (Radix / Ark UI) + full code ownership | Override default `zinc` cards; bind strictly to `--surface-*` / `--text-*` OKLCH tokens |
| **21st.dev** / **Craftwork** / **Planes** | `A`, `C`, `F` | Curated editorial sections, bento layouts, and tactile blocks | Strip decorative glows and limit to 1 focal section per page |
| **Cult UI** / **Smooth UI** / **Spell UI** | `D`, `H` | Fluid micro-interactions, magnetic pills, spring-driven disclosure | Enforce `prefers-reduced-motion` + zero layout-thrashing animations |
| **Aceternity UI** / **Magic UI** | `C`, `H` | Single hero focal effects (beams, spotlights, spatial cards) | **NEVER** stack multiple glow/beam effects on one screen; 1 hero focal effect max |
| **8bitcn** | `H` (Retro / Game) | Crisp pixel-art UI frames and retro HUD components | Use only when the Creative Pitch explicitly selects retro/pixel art direction |
| **ThinkUI** / **Uizze** / **Outclass** | `A–H` | Visual inspiration, spacing benchmarks, and anti-slop critique benchmarks | Extract structural hierarchy & rhythm, never clone stock placeholder copy |
