# Nano Banana Prompt Indexing, Veo Blocking & 2D/2.5D Extraction

## 1. Searchable Prompt Taxonomy

Index reusable image/video prompts locally by four deterministic facets instead of ad-hoc trial and error:
- **Subject & Shot**: `hero-product`, `isometric-prop`, `sprite-turnaround`, `ui-concept-ref`
- **Lighting & Material**: `golden-hour-rim`, `studio-softbox`, `cel-shaded-flat`, `matte-pbr`
- **Aspect & Framing**: `16:9` (hero/video), `1:1` (icons/tiles), `9:16` (shorts/mobile), `"no text"` when clean canvas is needed
- **Negative Invariants**: `no watermark, no extra limbs, no text artifacts, clean silhouette`

## 2. Veo / Video Director Blocking Syntax

When generating reference motion boards or Veo video shots, lock all 5 fields in order:
1. **Camera Rig & Lens**: e.g. `35mm anamorphic slow dolly-in, locked horizon`
2. **Subject & Blocking**: exact entry -> beat -> exit movement inside the frame
3. **Lighting & Palette**: consistent color temperature and key/fill contrast
4. **Temporal Beat**: `0-2s establish -> 2-5s focal motion -> 5-7s settle`
5. **Transition Cue**: match-cut geometry or whip-pan anchor for multi-shot stitching

## 3. Sprite Sheets, Turnarounds & 2.5D RGBA Decomposition

- **2D Game Sprites & 8-Direction Walk Cycles**: Prompt with flat neutral chroma background, strict orthographic side/isometric projection, consistent character silhouette proportions, and `"sprite sheet grid, uniform cell spacing, no text"`. Post-process with clean alpha extraction and nearest-neighbor scaling for pixel art.
- **2.5D Parallax Decomposition**: Generate distinct isolated planes (foreground foliage/particles, midground hero subject, distant atmospheric backdrop) so [`motion-video-pipeline`](../../../11-mcp-hybrid/motion-video-pipeline/SKILL.md) can animate them at 60fps without warping.
