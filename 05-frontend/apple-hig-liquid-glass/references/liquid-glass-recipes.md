# Liquid Glass & Apple HIG Recipes

## 1. Concentric Border Radius & Spacing Formula

```css
.glass-shell {
  --glass-pad: 10px;
  --glass-radius-outer: 26px;
  --glass-radius-inner: max(6px, calc(var(--glass-radius-outer) - var(--glass-pad)));
  padding: var(--glass-pad);
  border-radius: var(--glass-radius-outer);
}
.glass-shell > .glass-inner-pill {
  border-radius: var(--glass-radius-inner);
}
```

## 2. Dark-Mode Vibrancy & Optical Refraction Layer (OKLCH)

```css
:root {
  --glass-tint: oklch(0.24 0.015 250 / 0.58);
  --glass-rim-top: oklch(0.98 0.005 250 / 0.28);
  --glass-rim-edge: oklch(0.95 0.008 250 / 0.14);
  --glass-shadow: oklch(0.06 0.01 250 / 0.42);
  --glass-solid-fallback: oklch(0.20 0.012 250);
}

.liquid-glass-pill {
  background: var(--glass-tint);
  backdrop-filter: blur(22px) saturate(185%) contrast(104%);
  -webkit-backdrop-filter: blur(22px) saturate(185%) contrast(104%);
  border: 1px solid var(--glass-rim-edge);
  box-shadow:
    inset 0 1px 0 var(--glass-rim-top),
    inset 0 -1px 0 oklch(0.10 0.01 250 / 0.25),
    0 12px 36px var(--glass-shadow);
}

@media (prefers-reduced-transparency: reduce) {
  .liquid-glass-pill {
    background: var(--glass-solid-fallback);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}
```

## 3. Optional SVG Edge Lensing (`feDisplacementMap`, 1 Focal Zone Only)

Apply strictly to a single focal hero pill or floating dock (never to scrolling text containers):

```html
<svg class="sr-only" aria-hidden="true" width="0" height="0">
  <filter id="liquid-refraction">
    <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" result="noise" />
    <feDisplacementMap in="SourceGraphic" in2="noise" scale="6" xChannelSelector="R" yChannelSelector="G" />
  </filter>
</svg>
```

## 4. Typography & Hit-Target Checklist

- **Optical Tracking**: Tighten letter-spacing slightly (`-0.02em` to `-0.03em`) on display headings `>= 28px`; open tracking (`0em` to `+0.01em`) on small `12–13px` labels.
- **Tabular Numerals**: Always apply `font-variant-numeric: tabular-nums` to counters, timers, and metrics inside glass HUDs.
- **Interactive Targets**: Enforce `min-width: 44px; min-height: 44px` on all touchable controls and crisp `:focus-visible` outlines (`outline: 2px solid oklch(0.76 0.14 245); outline-offset: 2px`).
