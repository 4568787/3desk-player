# Visual & Interaction Exploration Demos

Standalone, zero-dependency prototypes for exploring visual directions, shaders, and 3D physical-media interactions for **3Desk Player (Tunicate)** without modifying the main app build.

## Demos

| Demo | Path | Description |
| --- | --- | --- |
| **01 · 1-Bit Patterned Dither 3D Style Lab** | [pixel-dither-style-lab/index.html](./pixel-dither-style-lab/index.html) | Real-time 2-pass WebGL2 raymarched optical CD deck & 3-disc playlist rack with custom 13-level `X/+` cross-stitch/checkerboard dithering, Bayer 4×4 / 8×8, halftone dots, 1px foreground silhouettes, 5 palettes (Sky 1-Bit, Tunicate Plum × Lime Hybrid, Lime 1-Bit, Cobalt × Lime, Mac 1984 Mono), and live tone-screen ramp. 100% silent, offline-ready. |

## Running a demo

- **Directly in browser**: open any `index.html` file directly (`file://`) — no build step or network access required.
- **Via Vite dev server**: run `npm run dev` from the repository root and visit `/demos/pixel-dither-style-lab/`.
