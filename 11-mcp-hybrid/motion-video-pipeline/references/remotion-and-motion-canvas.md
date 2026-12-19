# Remotion & Motion Canvas Production Patterns

## 1. Remotion Code-to-Video Architecture (React + TypeScript)

### Deterministic Composition & Zod Schema Props
Never hardcode video copy or timings inside leaf components; parameterize every `<Composition>` with Zod so CLI renders and batch pipelines share one contract:

```tsx
import { z } from "zod";
import { Composition, Sequence, Series, useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";

export const ExplainerPropsSchema = z.object({
  title: z.string(),
  fps: z.literal(60).default(60),
  accentColor: z.string().default("oklch(0.68 0.16 245)"),
  captions: z.array(z.object({ text: z.string(), startFrame: z.number(), endFrame: z.number() })),
});

export const ExplainerScene: React.FC<z.infer<typeof ExplainerPropsSchema>> = ({ title, captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 180, mass: 0.9 } });
  const opacity = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: "clamp" });

  return (
    <Series>
      <Series.Sequence durationInFrames={120}>
        <div style={{ opacity, transform: `translateY(${(1 - enter) * 28}px)` }}>{title}</div>
      </Series.Sequence>
      <Series.Sequence durationInFrames={180}>
        <Sequence from={0}>
          {captions.map((c, idx) =>
            frame >= c.startFrame && frame <= c.endFrame ? <span key={idx}>{c.text}</span> : null
          )}
        </Sequence>
      </Series.Sequence>
    </Series>
  );
};
```

### Async Asset Readiness & Headless Render
- Wrap fonts, images, or remote JSON fetches with `delayRender()` / `continueRender()` so Remotion never captures blank frames.
- Render reproducibly with `pnpm dlx remotion render src/index.ts ExplainerScene out/explainer.mp4 --codec=h264 --pixel-format=yuv420p` and verify streams via `ffprobe -v error -show_streams out/explainer.mp4`.

## 2. Motion Canvas Generator Timelines (Imperative Choreography)

Best for technical system diagrams, data-flow animations, and code walkthroughs:

```tsx
import { makeScene2D, Rect, Txt } from "@motion-canvas/2d";
import { all, createRef, waitFor } from "@motion-canvas/core";

export default makeScene2D(function* (view) {
  const card = createRef<Rect>();
  const label = createRef<Txt>();

  view.add(
    <Rect ref={card} width={420} height={160} radius={20} fill="#181b20" opacity={0}>
      <Txt ref={label} text="Pipeline Stage" fill="#f5f7fa" fontSize={32} />
    </Rect>
  );

  yield* all(card().opacity(1, 0.45), card().scale(1.04, 0.45));
  yield* waitFor(0.8);
  yield* label().text("Verified Output", 0.3);
});
```

## 3. Manim (Mathematical & Algorithmic Scenes)

Use Manim (`manim -qh scene.py ClassName`) when the video requires exact LaTeX equation morphing (`TransformMatchingTex`), 3D vector fields, or graph theory proofs synced to voiceover timestamps.
