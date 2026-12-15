# Glassmorphism — Real OKLCH Implementation

> For iOS/macOS-style optical refraction (`feDisplacementMap`), concentric squircle radii, and Apple HIG dark-mode vibrancy, see [`apple-hig-liquid-glass`](../../apple-hig-liquid-glass/SKILL.md).

## The Problem with "AI Slop" Glassmorphism

Most AI-generated glassmorphism is just `bg-white/10 backdrop-blur-sm` — which looks like a muddy rectangle. Real glassmorphism needs **5 layers** using semantic OKLCH tokens:

## The 5-Layer Glass Recipe

```css
.glass-card {
  /* Layer 1: Translucent OKLCH background */
  background: oklch(1 0 0 / 0.08);

  /* Layer 2: Backdrop blur (the frost effect) */
  backdrop-filter: blur(16px) saturate(180%);
  -webkit-backdrop-filter: blur(16px) saturate(180%);

  /* Layer 3: Border luminosity (edge light refraction) */
  border: 1px solid oklch(1 0 0 / 0.14);

  /* Layer 4: Inner catchlight + ambient elevation */
  box-shadow:
    inset 0 1px 0 oklch(1 0 0 / 0.18),
    0 8px 32px oklch(0.12 0.01 250 / 0.28);

  /* Layer 5: Subtle noise texture overlay (breaks gradient banding) */
  position: relative;
}
```

## Fallback (No `backdrop-filter` or `prefers-reduced-transparency`)

```css
@supports not (backdrop-filter: blur(16px)) {
  .glass-card {
    background: var(--surface-elevated, oklch(0.22 0.01 250));
    backdrop-filter: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .glass-card {
    background: var(--surface-elevated, oklch(0.22 0.01 250));
    backdrop-filter: none;
  }
}
```

## Dark Glass & Tinted Variants (OKLCH)

```css
.glass-dark {
  background: oklch(0.14 0.01 250 / 0.55);
  backdrop-filter: blur(20px) saturate(135%);
  border: 1px solid oklch(0.98 0 0 / 0.10);
  box-shadow: inset 0 1px 0 oklch(0.98 0 0 / 0.12), 0 8px 32px oklch(0.05 0.01 250 / 0.45);
}

.glass-accent {
  background: color-mix(in oklch, var(--accent-primary, oklch(0.68 0.15 230)) 14%, transparent);
  backdrop-filter: blur(16px) saturate(160%);
  border: 1px solid color-mix(in oklch, var(--accent-primary, oklch(0.68 0.15 230)) 26%, transparent);
}
```

## Do / Don't

| ✅ Do | ❌ Don't |
|---|---|
| Place glass over rich photography or subtle tonal depth | Stack nested glass inside glass (muddy contrast) |
| Limit to 1 focal glass layer per viewport section | Slap blur + purple AI neon glows onto every card |
| Provide `@supports not` + `prefers-reduced-transparency` fallbacks | Ignore low-contrast white text over bright regions |
