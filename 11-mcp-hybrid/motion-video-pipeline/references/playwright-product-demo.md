# Playwright Product Demo Reel Playbook

Use this playbook when capturing a polished showcase video of a **live web app** (not a frame-by-frame Remotion/Manim render). Raw Playwright recordings look robotic because of instant teleports, missing cursors, dev-server badges, and oversized resolutions.

## 1. Environment & Format Defaults

- **Production build only**: Always record against a production server (`next start` / `vite preview`) on a temporary port backed by an isolated data file or seed — never `next dev` (avoids HMR flashes and floating dev badges).
- **Default canvas**: `1280×720` (`HD` — crisp, readable, compact file size) unless the user explicitly asks for `1080p`, `4K`, or vertical `9:16`.
- **Browser launch flags**: Launch Chromium with GPU flags (`--use-gl=angle` where supported) and fall back cleanly if unavailable.

## 2. Recording-Only Cursor & Motion Direction

- **Visible SVG cursor overlay**: Inject a lightweight pointer-events-none cursor element via `page.addInitScript()` (recording-only — never commit it to app source).
- **Persistent coordinates**: Track the cursor's current `{ x, y }` across every step so it never teleports between interactions.
- **Humanized pointer paths**: Move along ease-in-out Bezier arcs, pause briefly on hover before clicking, compress scale slightly on mousedown, and trigger a subtle click ripple matching the app's accent token.
- **Smooth scroll & drags**: Replace `scrollIntoViewIfNeeded()` with a quintic ease-in-out scroll loop (`requestAnimationFrame`), and interpolate sliders/drag interactions step by step.

## 3. Verification & Cleanup

- Assert `0` `console.error` / `pageerror` events during the run.
- Extract representative frames (or inspect the video directly with the host file/image read tool `Read` / `read_file`) before delivering to confirm crisp framing, legible text, smooth cursor flow, and zero dev overlays.
- Always shut down the temporary server and remove isolated temp data files when finished.
