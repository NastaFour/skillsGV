# Code-Driven Explainer Videos & 2.5D RGBA Parallax

## 1. Zero-AI-Video Explainer Channels (Three.js + Canvas / Konva / Two.js)

Instead of paying for flickering AI-generated video clips, compose crisp vector/3D explainers deterministically in code:

- **Vox / Fern Editorial Maps & Callouts**: Drive camera pans, SVG stroke-dashoffset reveals, and data callouts via `Motion`/`GSAP` or `Two.js` locked to a virtual frame clock `t = frame / fps`.
- **Kurzgesagt Flat Geometric Motion**: Layer crisp vector primitives (`Konva` / SVG groups) with spring overshoot curves (`emil-kowalski` / Remotion `spring()`) and subtle grain overlays (`<= 3%` opacity).
- **3Blue1Brown Mathematical Clarity**: Use `Manim` or `Three.js` orthographic cameras for spatial transformations, preserving high contrast dark backgrounds and consistent color coding per variable.

## 2. 2.5D RGBA Parallax at 60 FPS (Nano Banana Depth Decomposition)

Turn a single high-resolution artwork into a multi-plane 2.5D parallax shot without AI video warping:

1. **Layer Decomposition**: Generate or extract distinct foreground, midground, subject, and sky/background RGBA layers with clean alpha edges (using `nano-banana` `/edit` or alpha-matting).
2. **Depth Plane Mapping**: Assign inverse depth multipliers (`z_fg = 1.0`, `z_mid = 0.45`, `z_bg = 0.15`) inside a Three.js or CSS/Canvas camera rig.
3. **Sub-Pixel Camera Drift**: Drive camera translation `(dx * z, dy * z)` with smooth cubic/sine easing at fixed `60 fps`, exporting straight to FFmpeg `yuv420p` MP4 or palette-quantized GIF (`gifenc`).

## 3. Tactile Physical Motion Sources (`affordance` & `anime.js v4`)

- **Physical Affordances (`flohoeller/affordance`)**: Model drag resistance, magnetic snap detents, and rubber-band bounds before rendering UI walkthroughs so cursor demos feel physically grounded rather than robotic linear tweens.
- **Timeline Choreography (`anime.js v4` / `GSAP`)**: Expose `timeline.seek(frame / fps * 1000)` to Playwright/Puppeteer headless capture loops so zero frames drop under CPU load.
