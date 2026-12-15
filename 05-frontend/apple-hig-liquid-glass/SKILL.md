---
name: apple-hig-liquid-glass
description: "Apple Human Interface Guidelines & Liquid Glass optical design system for web and Apple-native UI: optical refraction layers (SVG feDisplacementMap + specular caustics), concentric squircle geometry, dark-mode OKLCH vibrancy, Dynamic Type optical tracking, and Apple accessibility gates. Use when designing iOS/macOS-inspired glass interfaces, fluid tactile surfaces, or Apple HIG dark mode UI. Do NOT use for flat industrial brutalist spreadsheets or generic purple-glow glassmorphism."
license: MIT
compatibility: "Compatible with Gentle-AI 5.3.0+, React 19, Next.js 15, Tailwind 4, SwiftUI, CSS Color 4 OKLCH. Requires pnpm 9+."
allowed-tools: Read Write
metadata:
  tier: "full"
  version: "1.0.0"
  scope: [global, project]
  trigger: ["apple design", "liquid glass", "apple hig", "ios 26 glass", "feDisplacementMap", "vibrancy dark mode", "concentric radius"]
---

# Apple HIG & Liquid Glass Design System

Crafts fluid, optically coherent glass and native-feeling interfaces rooted in Apple Human Interface Guidelines (*Designing Fluid Interfaces*, Liquid Glass material hierarchy, dark-mode vibrancy, and strict accessibility).

## Hard Rules (Floor)

1. **Optical Depth, Never Muddy Rectangles**: Real Liquid Glass combines translucent tint (`oklch`), `backdrop-filter: blur() saturate()`, directional specular top-edge catchlight, and optional SVG `feDisplacementMap` edge lensing—never flat `bg-white/10` slabs or nested glass-on-glass cards.
2. **Concentric Geometry (`R_inner = R_outer - padding`)**: Every nested button, pill, or inner surface MUST derive its border-radius concentrically from its container padding; never pair arbitrary mismatched radii (`rounded-2xl` outer with `rounded-sm` inner).
3. **Accessibility & Reduced-Transparency Mandatory**: Honor `@media (prefers-reduced-transparency: reduce)` and `@media (prefers-reduced-motion: reduce)` with crisp opaque OKLCH fallbacks, >= 4.5:1 text contrast over dynamic backgrounds, and >= 44×44pt hit targets.
4. **Fluid Interruptible Physics**: Pair with [`emil-kowalski`](../emil-kowalski/SKILL.md) spring physics (`0ms` press latency, interruptible gestures) rather than rigid linear CSS durations.

## Material Hierarchy & Contrast Gates

| Surface Layer | Use Case | OKLCH Vibrancy Rule |
|---|---|---|
| **Chrome / Floating Controls** | Toolbars, tab bars, media pills | Thin translucent layer + specular rim + high-contrast foreground |
| **Modal / Inspector Sheet** | Popovers, command sheets | Medium blur (`20–28px`) + elevated surface luminance separation |
| **Content Canvas** | Reading lists, primary cards | Calm solid/near-opaque OKLCH surface (`>= 80%` canvas area) |

## References

- [`references/liquid-glass-recipes.md`](references/liquid-glass-recipes.md) — SVG `feDisplacementMap` refraction filter, concentric radius CSS math, OKLCH dark-mode vibrancy tokens, and `prefers-reduced-transparency` fallbacks.
- [`../swiftui-native/SKILL.md`](../swiftui-native/SKILL.md) — Native SwiftUI `.glassEffect()`, `@Observable`, Dynamic Type, and VoiceOver patterns.
- [`../emil-kowalski/SKILL.md`](../emil-kowalski/SKILL.md) — Interruptible spring physics and tactile press feedback.
