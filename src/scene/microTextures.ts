import * as THREE from 'three';
import type { StageLightingPreset } from '../types/audio';

/* ────────────────────────────────────────────────────────────────────────────
 * Deterministic PRNG & heightfield → tangent-space normal-map utilities
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Deterministic PRNG for procedural tactile micro-textures (zero external assets,
 * 100% reproducible across renders & offline Electron builds).
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Converts a scalar heightfield Float32Array (S x S, wrapping seamlessly) into a
 * true tangent-space RGB normal map canvas. Much finer and more physically accurate
 * under close-up studio grazing light than bumpMap alone.
 */
function heightfieldToNormalCanvas(
  height: Float32Array,
  width: number,
  heightPx: number,
  strength: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, heightPx);

  const sample = (x: number, y: number) => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % heightPx) + heightPx) % heightPx;
    return height[wy * width + wx];
  };

  for (let y = 0; y < heightPx; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // 3x3 Sobel filter for crisp, artifact-free tangent normals
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx = (y * width + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Seamlessly wrapping bilinear value noise lookup over a cells x cells grid. */
function sampleWrappedGrid(
  grid: Float32Array,
  cells: number,
  u: number,
  v: number,
): number {
  const gx = u * cells;
  const gy = v * cells;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % cells) + cells) % cells;
  const iy0 = ((y0 % cells) + cells) % cells;
  const ix1 = (ix0 + 1) % cells;
  const iy1 = (iy0 + 1) % cells;
  const a = grid[iy0 * cells + ix0];
  const b = grid[iy0 * cells + ix1];
  const c = grid[iy1 * cells + ix0];
  const d = grid[iy1 * cells + ix1];
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/* ────────────────────────────────────────────────────────────────────────────
 * Box-projected UVs (uniform micro-grain density across extrude caps & walls)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Applies uniform box-projected (triplanar-style) UVs to any BufferGeometry
 * (especially ExtrudeGeometry whose cap & bevel UVs otherwise have mismatched scales).
 * Guarantees identical micro-grain physical density across top faces, walls & chamfers.
 */
export function applyBoxProjectionUVs(
  geometry: THREE.BufferGeometry,
  tileScale = 1.0,
): void {
  geometry.computeVertexNormals();
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  if (!pos || !norm) return;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ay >= ax && ay >= az) {
      u = x * tileScale;
      v = z * tileScale;
    } else if (ax >= ay && ax >= az) {
      u = z * tileScale;
      v = y * tileScale;
    } else {
      u = x * tileScale;
      v = y * tileScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/* ────────────────────────────────────────────────────────────────────────────
 * Bead-blasted aluminum (module-cached shared PBR set — safe no-op dispose)
 * ──────────────────────────────────────────────────────────────────────────── */

export interface BeadBlastedTextureSet {
  normalMap: THREE.CanvasTexture;
  /** Calibrated for roughness=1.0 matte stoneware / powder-coated metal (0.68..0.79). */
  roughnessMapMatte: THREE.CanvasTexture;
  /** Calibrated for roughness=1.0 bead-blasted anodized aluminum (0.31..0.42). */
  roughnessMapAnodized: THREE.CanvasTexture;
  dispose: () => void;
}

let beadBlastedCache: BeadBlastedTextureSet | null = null;

/**
 * High-resolution 512x512 isotropic micro-bead-blasted normal + physically calibrated
 * roughness maps (designed to pair with material.roughness = 1.0 so Three.js
 * `roughness * roughnessMap.g` produces true-to-life finish with zero plastic glare!).
 *
 * The set is generated ONCE per session and shared across every assembly (deck chassis,
 * lid frame, jewel case). `dispose()` is an intentional no-op so unmounting one assembly
 * never invalidates the textures still bound to the other.
 */
export function createBeadBlastedAluminumTextures(): BeadBlastedTextureSet {
  if (beadBlastedCache) return beadBlastedCache;

  const S = 512;
  const rand = mulberry32(918273);

  // Two-octave fine ceramic / sandblast heightfield (subtle micro-pitting + soft mineral mottling)
  const raw = new Float32Array(S * S);
  const coarse = new Float32Array(64 * 64);
  for (let i = 0; i < coarse.length; i += 1) {
    coarse[i] = rand();
  }

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const fine = (rand() + rand() + rand()) / 3;
      const macro = sampleWrappedGrid(coarse, 64, x / S, y / S);
      raw[y * S + x] = fine * 0.72 + macro * 0.28;
    }
  }

  const normalCanvas = heightfieldToNormalCanvas(raw, S, S, 0.85);

  const matteCanvas = document.createElement('canvas');
  matteCanvas.width = S;
  matteCanvas.height = S;
  const mctx = matteCanvas.getContext('2d')!;
  const mImg = mctx.createImageData(S, S);

  const anodCanvas = document.createElement('canvas');
  anodCanvas.width = S;
  anodCanvas.height = S;
  const actx = anodCanvas.getContext('2d')!;
  const aImg = actx.createImageData(S, S);

  for (let i = 0; i < S * S; i += 1) {
    const g = raw[i];
    // Matte ceramic / powder-coat metal: 174..202 => 0.68..0.79 true physical matte roughness
    const mVal = Math.round(174 + g * 28);
    // Bead-blasted satin anodized aluminum: 78..108 => 0.31..0.42 true satin metal roughness
    const aVal = Math.round(78 + g * 30);

    const idx = i * 4;
    mImg.data[idx] = mVal;
    mImg.data[idx + 1] = mVal;
    mImg.data[idx + 2] = mVal;
    mImg.data[idx + 3] = 255;

    aImg.data[idx] = aVal;
    aImg.data[idx + 1] = aVal;
    aImg.data[idx + 2] = aVal;
    aImg.data[idx + 3] = 255;
  }

  mctx.putImageData(mImg, 0, 0);
  actx.putImageData(aImg, 0, 0);

  const configureTex = (canvas: HTMLCanvasElement, repeat = 4.2) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };

  const normalMap = configureTex(normalCanvas);
  const roughnessMapMatte = configureTex(matteCanvas);
  const roughnessMapAnodized = configureTex(anodCanvas);

  beadBlastedCache = {
    normalMap,
    roughnessMapMatte,
    roughnessMapAnodized,
    // Shared session-wide set: never dispose from an individual assembly's unmount.
    dispose: () => {},
  };
  return beadBlastedCache;
}

/* ────────────────────────────────────────────────────────────────────────────
 * Uncoated cotton paper micro-fiber (booklet, U-card inlay, sticker)
 * ──────────────────────────────────────────────────────────────────────────── */

export interface PaperFiberTextureSet {
  normalMap: THREE.CanvasTexture;
  /** Calibrated for roughness=1.0 uncoated cotton paper → true roughness 0.83..0.92. */
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

let paperFiberCache: PaperFiberTextureSet | null = null;

/**
 * 256x256 seamless uncoated cotton-paper micro-grain normal + roughness maps.
 * Calibrated for `paperMatte.roughness = 1.0` so `roughness * roughnessMap.g` lands in
 * the physical uncoated-stock band `[0.83, 0.92]` (never plastic gloss, never chalk).
 * Module-cached & shared with an intentional no-op `dispose()`.
 */
export function createPaperFiberTextures(): PaperFiberTextureSet {
  if (paperFiberCache) return paperFiberCache;

  const S = 256;
  const rand = mulberry32(0x0c0770);

  // Wrapped multi-octave heightfield: fine cotton tooth + soft pulp mottling + short fibres
  const midGrid = new Float32Array(32 * 32);
  const lowGrid = new Float32Array(8 * 8);
  for (let i = 0; i < midGrid.length; i += 1) midGrid[i] = rand();
  for (let i = 0; i < lowGrid.length; i += 1) lowGrid[i] = rand();

  const raw = new Float32Array(S * S);
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const u = x / S;
      const v = y / S;
      const fine = (rand() + rand() + rand()) / 3;
      const mid = sampleWrappedGrid(midGrid, 32, u, v);
      const low = sampleWrappedGrid(lowGrid, 8, u, v);
      // Short, slightly wavy cotton fibres (integer frequencies keep the tile seamless)
      const fibreX = 0.5 + 0.5 * Math.sin((u * 41 + low * 2.4) * Math.PI * 2);
      const fibreY = 0.5 + 0.5 * Math.sin((v * 23 + mid * 2.8) * Math.PI * 2);
      raw[y * S + x] = fine * 0.54 + mid * 0.26 + low * 0.13 + (fibreX * 0.5 + fibreY * 0.5) * 0.07;
    }
  }

  const normalCanvas = heightfieldToNormalCanvas(raw, S, S, 0.8);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = S;
  roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d')!;
  const rImg = rctx.createImageData(S, S);
  for (let i = 0; i < S * S; i += 1) {
    // 212..234 => 0.831..0.918 true physical roughness at material.roughness = 1.0
    const rVal = Math.round(212 + raw[i] * 22);
    const idx = i * 4;
    rImg.data[idx] = rVal;
    rImg.data[idx + 1] = rVal;
    rImg.data[idx + 2] = rVal;
    rImg.data[idx + 3] = 255;
  }
  rctx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(2, 2);
  normalMap.anisotropy = 8;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.anisotropy = 8;
  roughnessMap.needsUpdate = true;

  paperFiberCache = {
    normalMap,
    roughnessMap,
    // Shared session-wide set: never dispose from an individual assembly's unmount.
    dispose: () => {},
  };
  return paperFiberCache;
}

/* ────────────────────────────────────────────────────────────────────────────
 * CNC lathe-turned radial brushed knob face + axial knurled barrel
 * ──────────────────────────────────────────────────────────────────────────── */

export interface BrushedKnobTextureSet {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  knurlNormalMap: THREE.CanvasTexture;
  knurlRoughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * High-resolution 512x512 CNC lathe-turned conical radial brushed stainless steel face
 * + razor-sharp axial CNC knurling normal & roughness maps for the solid volume knob.
 */
export function createRadialBrushedKnobTextures(): BrushedKnobTextureSet {
  const S = 512;
  const cx = S / 2;
  const cy = S / 2;
  const rand = mulberry32(44109);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = S;
  colCanvas.height = S;
  const cctx = colCanvas.getContext('2d')!;
  const cImg = cctx.createImageData(S, S);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = S;
  roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d')!;
  const rImg = rctx.createImageData(S, S);

  const height = new Float32Array(S * S);

  const ringNoise = new Float32Array(S);
  const angNoise = new Float32Array(720);
  for (let i = 0; i < S; i += 1) ringNoise[i] = rand();
  for (let i = 0; i < angNoise.length; i += 1) angNoise[i] = rand();

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const dx = (x - cx) / cx;
      const dy = (y - cy) / cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      // Authentic dual-lobe conical brushed-metal opposing sunburst sheen (matches hero reference!)
      const sunburst = 0.5 + 0.5 * Math.cos(2 * (ang - 0.58));
      const secondaryFan = 0.5 + 0.5 * Math.cos(4 * (ang - 0.58));
      const ringIdx = Math.min(S - 1, Math.floor(r * S));
      const aIdx = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 720) % 720;

      // Gentle sub-Nyquist lathe turn lines avoid close-up Moiré banding while preserving sunburst sheen
      const lathe =
        0.5 +
        0.07 * Math.sin(r * 135) +
        0.10 * (ringNoise[ringIdx] - 0.5) +
        0.14 * (angNoise[aIdx] - 0.5);

      height[y * S + x] = lathe;

      // Crisp metallic light/dark contrast wedges + bright center lathe highlight
      const shade = Math.round(
        142 + sunburst * 94 + secondaryFan * 12 + (lathe - 0.5) * 14,
      );
      // Calibrated for roughness=1.0: 0.16..0.34 brushed satin stainless steel
      const rough = Math.round(42 + (1 - sunburst) * 44 + (lathe - 0.5) * 14);

      const idx = (y * S + x) * 4;
      const clamped = Math.max(0, Math.min(255, shade));
      cImg.data[idx] = clamped;
      cImg.data[idx + 1] = clamped;
      cImg.data[idx + 2] = Math.min(255, Math.round(clamped * 0.992));
      cImg.data[idx + 3] = 255;

      const rClamped = Math.max(30, Math.min(120, rough));
      rImg.data[idx] = rClamped;
      rImg.data[idx + 1] = rClamped;
      rImg.data[idx + 2] = rClamped;
      rImg.data[idx + 3] = 255;
    }
  }

  cctx.putImageData(cImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Subtle recessed dark-engraved radial volume index mark near upper rim
  cctx.strokeStyle = 'rgba(26, 30, 38, 0.85)';
  cctx.lineWidth = 6;
  cctx.lineCap = 'round';
  cctx.beginPath();
  cctx.moveTo(cx, cy - S * 0.28);
  cctx.lineTo(cx, cy - S * 0.43);
  cctx.stroke();

  const normalCanvas = heightfieldToNormalCanvas(height, S, S, 0.72);

  // High-resolution axial CNC micro-knurling barrel (512x128)
  const kW = 512;
  const kH = 128;
  const kHeight = new Float32Array(kW * kH);
  const kRoughCanvas = document.createElement('canvas');
  kRoughCanvas.width = kW;
  kRoughCanvas.height = kH;
  const krCtx = kRoughCanvas.getContext('2d')!;
  const krImg = krCtx.createImageData(kW, kH);

  for (let y = 0; y < kH; y += 1) {
    // Chamfered smooth collars at top/bottom 10% of barrel, sharp axial flutes across middle
    const vNorm = y / kH;
    const fluteMask =
      THREE.MathUtils.smoothstep(vNorm, 0.08, 0.16) *
      (1 - THREE.MathUtils.smoothstep(vNorm, 0.84, 0.92));

    for (let x = 0; x < kW; x += 1) {
      const phase = (x / kW) * Math.PI * 2 * 96;
      // Crisp trapezoidal machined tooth profile
      const groove = Math.max(0, Math.min(1, 0.5 + 0.65 * Math.sin(phase)));
      kHeight[y * kW + x] = groove * fluteMask;

      // Polished crests (roughness ~0.20) vs darker matte valley troughs (~0.48)
      const rv = Math.round(52 + (1 - groove * fluteMask) * 68);
      const idx = (y * kW + x) * 4;
      krImg.data[idx] = rv;
      krImg.data[idx + 1] = rv;
      krImg.data[idx + 2] = rv;
      krImg.data[idx + 3] = 255;
    }
  }
  krCtx.putImageData(krImg, 0, 0);
  const knurlNormalCanvas = heightfieldToNormalCanvas(kHeight, kW, kH, 2.8);

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 8;

  const knurlNormalMap = new THREE.CanvasTexture(knurlNormalCanvas);
  knurlNormalMap.wrapS = THREE.RepeatWrapping;
  knurlNormalMap.wrapT = THREE.ClampToEdgeWrapping;
  knurlNormalMap.anisotropy = 8;

  const knurlRoughnessMap = new THREE.CanvasTexture(kRoughCanvas);
  knurlRoughnessMap.wrapS = THREE.RepeatWrapping;
  knurlRoughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  knurlRoughnessMap.anisotropy = 8;

  return {
    colorMap,
    normalMap,
    roughnessMap,
    knurlNormalMap,
    knurlRoughnessMap,
    dispose: () => {
      colorMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      knurlNormalMap.dispose();
      knurlRoughnessMap.dispose();
    },
  };
}

/* ────────────────────────────────────────────────────────────────────────────
 * Shared Swiss silkscreen / keycap ink palettes per lighting preset
 * ──────────────────────────────────────────────────────────────────────────── */

interface StageInkPalette {
  /** Primary laser-etched / silkscreened ink. */
  ink: string;
  /** Secondary lower-contrast ink (sub-legends, compliance text). */
  inkSoft: string;
  /** Ultra-fine hairline rules. */
  hairline: string;
  /** Signature accent (Tunicate lime on prism, dark etch elsewhere). */
  accent: string;
  /** Machined keycap / button cap shading (lit face → mid → edge). */
  capHi: string;
  capMid: string;
  capLo: string;
  /** Etched glyph ink on the machined cap. */
  glyph: string;
  /** Mechanical lid-release accent dot (always #D97848). */
  openAccent: string;
}

const OPEN_ACCENT = '#D97848';

/**
 * Preset-adaptive silkscreen ink + machined-cap palette (see R1 §3C):
 *  - daylight / STUDIO: warm-alabaster ceramic #E9E5DB → razor-crisp plum ink #2A2636
 *  - twilight: satin bead-blasted aluminum #A8AEBC → dark anodize etch #181C26
 *  - prism: space-indigo anodized #52576C → light frost #ECEFF6 + Tunicate lime accents
 */
function stageInkPalette(preset: StageLightingPreset): StageInkPalette {
  switch (preset) {
    case 'twilight':
      return {
        ink: 'rgba(14, 18, 28, 0.94)',
        inkSoft: 'rgba(18, 22, 34, 0.84)',
        hairline: 'rgba(18, 22, 34, 0.54)',
        accent: 'rgba(12, 16, 26, 0.94)',
        capHi: '#B8BFCE',
        capMid: '#9DA5B5',
        capLo: '#7D8596',
        glyph: 'rgba(14, 17, 26, 0.94)',
        openAccent: OPEN_ACCENT,
      };
    case 'prism':
      return {
        ink: 'rgba(242, 246, 255, 0.94)',
        inkSoft: 'rgba(226, 232, 248, 0.84)',
        hairline: 'rgba(226, 232, 248, 0.50)',
        accent: 'rgba(240, 249, 195, 0.92)',
        capHi: '#70768F',
        capMid: '#565B72',
        capLo: '#3A3F54',
        glyph: 'rgba(242, 245, 251, 0.94)',
        openAccent: OPEN_ACCENT,
      };
    case 'daylight':
    default:
      return {
        ink: 'rgba(28, 24, 40, 0.94)',
        inkSoft: 'rgba(34, 30, 48, 0.84)',
        hairline: 'rgba(34, 30, 48, 0.54)',
        accent: 'rgba(28, 24, 40, 0.92)',
        capHi: '#F5F2EA',
        capMid: '#E6E2D9',
        capLo: '#C6C1B6',
        glyph: 'rgba(28, 24, 40, 0.94)',
        openAccent: OPEN_ACCENT,
      };
  }
}

const MONO_FONT =
  '"JetBrains Mono", "IBM Plex Mono", ui-monospace, Consolas, "Courier New", monospace';

/** Manual rounded-rect path (avoids relying on ctx.roundRect across runtimes). */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/* ────────────────────────────────────────────────────────────────────────────
 * Machined play/pause keycap (laser-perforated micro-glyph ONLY — no halo ring)
 * ──────────────────────────────────────────────────────────────────────────── */

export interface PlayButtonTextureSet {
  colorMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Precision CNC-machined satin aluminum / ceramic play-pause cap matching the active
 * lighting preset, with a shallow concave thumb dish normal map and a **crisp
 * laser-perforated ▶ / ❚❚ micro-glyph only** — no glowing green halo ring, no
 * silicone blur. The emissive map is a pure white glyph mask (tinted by the material's
 * LED emissive colour), so only the perforated glyph light-pipes.
 */
export function createPlayButtonTextures(
  isPlaying: boolean,
  preset: StageLightingPreset = 'daylight',
): PlayButtonTextureSet {
  const S = 256;
  const cx = S / 2;
  const cy = S / 2;
  const R = S * 0.5;
  const pal = stageInkPalette(preset);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = S;
  colCanvas.height = S;
  const ctx = colCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = S;
  emCanvas.height = S;
  const ectx = emCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = S;
  roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d')!;

  // 1. Satin machined cap face (the cylinder top cap maps the inscribed circle)
  const capGrad = ctx.createRadialGradient(
    cx - S * 0.1,
    cy - S * 0.12,
    S * 0.04,
    cx,
    cy,
    R,
  );
  capGrad.addColorStop(0.0, pal.capHi);
  capGrad.addColorStop(0.62, pal.capMid);
  capGrad.addColorStop(0.92, pal.capMid);
  capGrad.addColorStop(1.0, pal.capLo);
  ctx.fillStyle = capGrad;
  ctx.fillRect(0, 0, S, S);

  // 2. Concave dish shading: upper-left lip catches key light, lower-right falls into shade
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R - 0.5, 0, Math.PI * 2);
  ctx.clip();
  const dishGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  dishGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.24)');
  dishGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.02)');
  dishGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.03)');
  dishGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.22)');
  ctx.fillStyle = dishGrad;
  ctx.fillRect(0, 0, S, S);

  // Faint concentric CNC lathe lines (pure surface detail — never emissive)
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.055)';
  ctx.lineWidth = 1;
  for (const rr of [0.3, 0.45, 0.6, 0.75, 0.86]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Machined chamfer ring near the rim (mechanical bevel, NOT an LED halo)
  const chamfer = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  chamfer.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
  chamfer.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
  chamfer.addColorStop(1.0, 'rgba(0, 0, 0, 0.34)');
  ctx.strokeStyle = chamfer;
  ctx.lineWidth = S * 0.022;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  // 4. Crisp laser-perforated micro-glyph (▶ when paused, ❚❚ when playing)
  const drawGlyph = (
    target: CanvasRenderingContext2D,
    fill: string,
    stroke?: string,
  ) => {
    target.fillStyle = fill;
    if (stroke) {
      target.strokeStyle = stroke;
      target.lineWidth = 3.5;
    }
    if (isPlaying) {
      const barW = S * 0.086;
      const barH = S * 0.3;
      const gap = S * 0.078;
      const top = cy - barH * 0.5;
      traceRoundedRect(target, cx - gap * 0.5 - barW, top, barW, barH, barW * 0.16);
      target.fill();
      if (stroke) target.stroke();
      traceRoundedRect(target, cx + gap * 0.5, top, barW, barH, barW * 0.16);
      target.fill();
      if (stroke) target.stroke();
    } else {
      target.beginPath();
      target.moveTo(cx - S * 0.104, cy - S * 0.168);
      target.lineTo(cx + S * 0.172, cy);
      target.lineTo(cx - S * 0.104, cy + S * 0.168);
      target.closePath();
      target.fill();
      if (stroke) target.stroke();
    }
  };

  // Color map: rich emerald-ink light-pipe with micro-bezel edge when active on bright caps
  // (stays sharp & high-contrast on STUDIO/TWILIGHT instead of pale lime-on-white!)
  if (isPlaying && preset !== 'prism') {
    drawGlyph(ctx, '#1c6e38', 'rgba(16, 22, 20, 0.62)');
  } else if (isPlaying && preset === 'prism') {
    drawGlyph(ctx, '#b6f088');
  } else {
    drawGlyph(ctx, pal.glyph);
  }

  // Emissive map: black body, pure white glyph mask only (no ring, no glow bloom source)
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, S, S);
  drawGlyph(ectx, '#ffffff');

  // Roughness map (material.roughness = 1.0): satin body 0.58, glossy light-pipe glyph 0.15
  rctx.fillStyle = '#949494';
  rctx.fillRect(0, 0, S, S);
  rctx.strokeStyle = '#A8A8A8';
  rctx.lineWidth = S * 0.022;
  rctx.beginPath();
  rctx.arc(cx, cy, R * 0.88, 0, Math.PI * 2);
  rctx.stroke();
  drawGlyph(rctx, '#262626');

  // Concave thumb dish heightfield → tangent-space normal map
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const dx = (x - cx) / cx;
      const dy = (y - cy) / cy;
      const r = Math.min(1, Math.hypot(dx, dy));
      // Concave shallow dish rising cleanly to a crisp beveled rim
      const dish = r * r * 0.62;
      const rim = Math.max(0, (r - 0.86) / 0.14);
      height[y * S + x] = dish - rim * rim * 0.42;
    }
  }
  const normalCanvas = heightfieldToNormalCanvas(height, S, S, 1.4);

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 8;

  return {
    colorMap,
    emissiveMap,
    normalMap,
    roughnessMap,
    dispose: () => {
      colorMap.dispose();
      emissiveMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/* ────────────────────────────────────────────────────────────────────────────
 * CNC transport keycaps (PREV / NEXT / STOP / OPEN)
 * ──────────────────────────────────────────────────────────────────────────── */

export type TransportKeycapSymbol = 'prev' | 'next' | 'stop' | 'open';

/**
 * 256x256 top-cap colour map for the machined transport keycaps (the cylinder top cap
 * maps the inscribed circle 1:1). Renders a crisp concave-shaded machined cap face with
 * a razor-sharp laser-etched icon — `|<`, `>|`, `■`, `⏏` — plus the subtle `#D97848`
 * mechanical lid-release accent dot on `open`. Ink contrast adapts to the lighting preset.
 */
export function createTransportKeycapTexture(
  symbol: TransportKeycapSymbol,
  preset: StageLightingPreset,
): THREE.CanvasTexture {
  const S = 256;
  const cx = S / 2;
  const cy = S / 2;
  const R = S * 0.5;
  const pal = stageInkPalette(preset);

  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  // 1. Machined cap face base
  const base = ctx.createRadialGradient(
    cx - S * 0.1,
    cy - S * 0.12,
    S * 0.04,
    cx,
    cy,
    R,
  );
  base.addColorStop(0.0, pal.capHi);
  base.addColorStop(0.62, pal.capMid);
  base.addColorStop(0.92, pal.capMid);
  base.addColorStop(1.0, pal.capLo);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);

  // 2. Concave dish shading + faint CNC lathe lines
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R - 0.5, 0, Math.PI * 2);
  ctx.clip();
  const dishGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  dishGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.24)');
  dishGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.02)');
  dishGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.03)');
  dishGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.22)');
  ctx.fillStyle = dishGrad;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.055)';
  ctx.lineWidth = 1;
  for (const rr of [0.3, 0.45, 0.6, 0.75, 0.86]) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Machined chamfer ring near the rim
  const chamfer = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  chamfer.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
  chamfer.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
  chamfer.addColorStop(1.0, 'rgba(0, 0, 0, 0.34)');
  ctx.strokeStyle = chamfer;
  ctx.lineWidth = S * 0.024;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.86, 0, Math.PI * 2);
  ctx.stroke();

  // 4. Razor-sharp laser-etched icon
  ctx.fillStyle = pal.glyph;
  if (symbol === 'prev') {
    // |◀  (bar + left-pointing triangle)
    traceRoundedRect(ctx, cx - 48, cy - 36, 12, 72, 2.5);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy);
    ctx.lineTo(cx + 40, cy - 36);
    ctx.lineTo(cx + 40, cy + 36);
    ctx.closePath();
    ctx.fill();
  } else if (symbol === 'next') {
    // ▶|  (right-pointing triangle + bar)
    ctx.beginPath();
    ctx.moveTo(cx + 26, cy);
    ctx.lineTo(cx - 40, cy - 36);
    ctx.lineTo(cx - 40, cy + 36);
    ctx.closePath();
    ctx.fill();
    traceRoundedRect(ctx, cx + 36, cy - 36, 12, 72, 2.5);
    ctx.fill();
  } else if (symbol === 'stop') {
    // ■  (crisp rounded square)
    traceRoundedRect(ctx, cx - 33, cy - 33, 66, 66, 7);
    ctx.fill();
  } else {
    // ⏏  (upward triangle over a base bar) + subtle #D97848 lid-release accent dot
    ctx.beginPath();
    ctx.moveTo(cx, cy - 44);
    ctx.lineTo(cx + 42, cy + 10);
    ctx.lineTo(cx - 42, cy + 10);
    ctx.closePath();
    ctx.fill();
    traceRoundedRect(ctx, cx - 42, cy + 22, 84, 12, 4);
    ctx.fill();

    // Mechanical lid-release accent dot (always #D97848, subtle: r = 7 px ≈ 0.27 mm)
    ctx.beginPath();
    ctx.arc(cx, cy + 82, 7, 0, Math.PI * 2);
    ctx.fillStyle = pal.openAccent;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ────────────────────────────────────────────────────────────────────────────
 * High-res Swiss micro-silkscreen faces (front / topDeck / rightSide / rear)
 * ──────────────────────────────────────────────────────────────────────────── */

export type DeckSilkscreenFace = 'front' | 'topDeck' | 'rightSide' | 'rear';

interface FaceLayout {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Face horizontal axis: `h` = canvas-right direction (world units). */
  hMin: number;
  hMax: number;
  /** Face vertical axis: `v` = canvas-up direction (world units). */
  vMin: number;
  vMax: number;
  sx: number;
  sy: number;
}

function createFaceLayout(
  w: number,
  h: number,
  hMin: number,
  hMax: number,
  vMin: number,
  vMax: number,
): FaceLayout {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable for deck silkscreen');
  return {
    canvas,
    ctx,
    w,
    h,
    hMin,
    hMax,
    vMin,
    vMax,
    sx: w / (hMax - hMin),
    sy: h / (vMax - vMin),
  };
}

/** Sets the canvas transform so shapes are drawn directly in face world units (h → right, v → up). */
function beginFaceWorld(L: FaceLayout): void {
  L.ctx.save();
  L.ctx.setTransform(L.sx, 0, 0, -L.sy, -L.hMin * L.sx, L.vMax * L.sy);
}

function endFaceWorld(L: FaceLayout): void {
  L.ctx.restore();
}

interface FaceTextOptions {
  weight?: number;
  tracking?: number; // em fraction, e.g. 0.12 = +0.12em
  fill: string;
  align?: 'left' | 'center' | 'right';
}

/**
 * Draws physically-uniform text anchored at face world (h, v). Because the silkscreen
 * canvases are wider/taller than their physical aspect (e.g. 512x1024 over 38x146 mm),
 * glyphs are compensated by `sx / sy` so they keep true physical proportions on the
 * hardware. Returns the physical width in world units.
 */
function drawFaceText(
  L: FaceLayout,
  text: string,
  h: number,
  v: number,
  emUnits: number,
  opts: FaceTextOptions,
): number {
  const { ctx } = L;
  const fontPx = Math.max(4, emUnits * L.sy);
  const weight = opts.weight ?? 700;
  const tracking = opts.tracking ?? 0.12;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.translate((h - L.hMin) * L.sx, (L.vMax - v) * L.sy);
  ctx.scale(L.sx / L.sy, 1);
  ctx.font = `${weight} ${fontPx}px ${MONO_FONT}`;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) {
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${tracking * fontPx}px`;
  }
  ctx.fillStyle = opts.fill;
  ctx.fillText(text, 0, 0);
  const metrics = ctx.measureText(text);
  const worldWidth = metrics.width / L.sy;
  ctx.restore();
  return worldWidth;
}

function measureFaceText(
  L: FaceLayout,
  text: string,
  emUnits: number,
  weight = 700,
  tracking = 0.12,
): number {
  if (!text) return 0;
  const { ctx } = L;
  const fontPx = Math.max(4, emUnits * L.sy);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = `${weight} ${fontPx}px ${MONO_FONT}`;
  if ('letterSpacing' in ctx) {
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${tracking * fontPx}px`;
  }
  const worldWidth = ctx.measureText(text).width / L.sy;
  ctx.restore();
  return worldWidth;
}

/** Hairline rule between two face-world points. */
function drawFaceRule(
  L: FaceLayout,
  h0: number,
  v0: number,
  h1: number,
  v1: number,
  widthUnits: number,
  stroke: string,
): void {
  beginFaceWorld(L);
  L.ctx.strokeStyle = stroke;
  L.ctx.lineWidth = widthUnits;
  L.ctx.lineCap = 'butt';
  L.ctx.beginPath();
  L.ctx.moveTo(h0, v0);
  L.ctx.lineTo(h1, v1);
  L.ctx.stroke();
  endFaceWorld(L);
}

/**
 * Composite `LEFT ◄/► RIGHT` legend with a crisp vector chevron (never relies on a
 * Unicode arrow glyph being present in the fallback font).
 */
function drawChevronLegend(
  L: FaceLayout,
  leftText: string,
  rightText: string,
  hCenter: number,
  v: number,
  emUnits: number,
  pal: StageInkPalette,
  direction: 'left' | 'right' = 'right',
): void {
  const tracking = 0.14;
  const wLeft = measureFaceText(L, leftText, emUnits, 700, tracking);
  const wRight = measureFaceText(L, rightText, emUnits, 700, tracking);
  const chevW = emUnits * 0.58;
  const chevH = emUnits * 0.38;
  const gap = emUnits * 0.52;
  const total = wLeft + gap + chevW + (rightText ? gap + wRight : 0);
  let x = hCenter - total * 0.5;

  drawFaceText(L, leftText, x + wLeft * 0.5, v, emUnits, {
    weight: 700,
    tracking,
    fill: pal.ink,
    align: 'center',
  });
  x += wLeft + gap;

  beginFaceWorld(L);
  L.ctx.fillStyle = pal.ink;
  L.ctx.beginPath();
  if (direction === 'right') {
    L.ctx.moveTo(x + chevW, v);
    L.ctx.lineTo(x, v + chevH);
    L.ctx.lineTo(x, v - chevH);
  } else {
    L.ctx.moveTo(x, v);
    L.ctx.lineTo(x + chevW, v + chevH);
    L.ctx.lineTo(x + chevW, v - chevH);
  }
  L.ctx.closePath();
  L.ctx.fill();
  endFaceWorld(L);
  x += chevW;

  if (rightText) {
    x += gap;
    drawFaceText(L, rightText, x + wRight * 0.5, v, emUnits, {
      weight: 700,
      tracking,
      fill: pal.ink,
      align: 'center',
    });
  }
}

/* ── 'front' fascia: 1.720 x 0.206 (X ∈ [-0.860, +0.860], Y ∈ [0.064, 0.270]) ── */
function drawFrontSilkscreen(L: FaceLayout, pal: StageInkPalette): void {
  const midY = 0.167;
  const legendX = 0.21;
  const knobX = 0.67;

  // 1. Model identity legend bracketed by two ultra-fine 0.25 mm hairlines (~64 x 5.2 mm)
  const legendW = drawFaceText(
    L,
    'TNC-01 // DIGITAL COMPACT DISC PLAYER',
    legendX,
    midY,
    0.0235,
    { weight: 700, tracking: 0.11, fill: pal.ink },
  );
  const ruleHalf = Math.max(legendW * 0.5 + 0.02, 0.32);
  drawFaceRule(L, legendX - ruleHalf, midY + 0.026, legendX + ruleHalf, midY + 0.026, 0.0024, pal.hairline);
  drawFaceRule(L, legendX - ruleHalf, midY - 0.026, legendX + ruleHalf, midY - 0.026, 0.0024, pal.hairline);

  // 2. 11 radial VOL tick marks (-135° .. +135° measured from 12 o'clock) — legible in hero & macro views
  beginFaceWorld(L);
  L.ctx.lineCap = 'butt';
  for (let i = 0; i < 11; i += 1) {
    const deg = -135 + i * 27;
    const a = (deg * Math.PI) / 180;
    const dirX = Math.sin(a);
    const dirY = Math.cos(a);
    const isIndex = i === 5;
    const r0 = isIndex ? 0.085 : 0.086;
    const r1 = isIndex ? 0.0985 : 0.0965;
    L.ctx.strokeStyle = isIndex ? pal.accent : pal.ink;
    L.ctx.lineWidth = isIndex ? 0.0044 : 0.0032;
    L.ctx.beginPath();
    L.ctx.moveTo(knobX + dirX * r0, midY + dirY * r0);
    L.ctx.lineTo(knobX + dirX * r1, midY + dirY * r1);
    L.ctx.stroke();
  }

  // Subtle − / + micro marks at the arc ends (-135° = min, +135° = max)
  const markR = 0.099;
  for (const sign of [-1, 1] as const) {
    const a = (sign * 135 * Math.PI) / 180;
    const mx = knobX + Math.sin(a) * markR;
    const my = midY + Math.cos(a) * markR;
    L.ctx.strokeStyle = pal.inkSoft;
    L.ctx.lineWidth = 0.0022;
    L.ctx.beginPath();
    L.ctx.moveTo(mx - 0.0045, my);
    L.ctx.lineTo(mx + 0.0045, my);
    if (sign > 0) {
      L.ctx.moveTo(mx, my - 0.0045);
      L.ctx.lineTo(mx, my + 0.0045);
    }
    L.ctx.stroke();
  }
  endFaceWorld(L);
}

/* ── 'topDeck' right CNC deck: 0.380 x 1.460 (X ∈ [+0.480, +0.860], Z ∈ [-0.730, +0.730]) ──
 * Plane laid flat with rotation.x = -PI/2 at [0.670, 0.2706, 0]:
 *   h = X (canvas left → right), v = -Z (canvas top = rear Z -0.730, bottom = front Z +0.730). */
function drawTopDeckSilkscreen(L: FaceLayout, pal: StageInkPalette): void {
  const colX = 0.67;
  const vOfZ = (z: number) => -z;

  // Transport legends (above each machined keycap)
  drawFaceText(L, 'PLAY / PAUSE', colX, vOfZ(0.625), 0.029, { weight: 700, tracking: 0.13, fill: pal.ink });
  drawFaceText(L, 'PREV', 0.588, vOfZ(0.42), 0.026, { weight: 700, tracking: 0.14, fill: pal.ink });
  drawFaceText(L, 'NEXT', 0.752, vOfZ(0.42), 0.026, { weight: 700, tracking: 0.14, fill: pal.ink });
  drawFaceText(L, 'STOP', 0.588, vOfZ(0.26), 0.026, { weight: 700, tracking: 0.14, fill: pal.ink });
  drawFaceText(L, 'OPEN', 0.752, vOfZ(0.26), 0.026, { weight: 700, tracking: 0.14, fill: pal.accent });

  // Swiss nomenclature block centered at X = +0.670, Z = -0.055.
  // Read top-to-bottom from the front of the deck (rear → front in Z):
  // TNC-01 / COMPACT DISC / 44.1kHz · 16-BIT / PCM STEREO.
  const blockZ = -0.055;
  const lines: Array<{ text: string; dz: number; em: number; weight: number; fill: string; tracking: number }> = [
    { text: 'TNC-01', dz: -0.078, em: 0.038, weight: 800, fill: pal.ink, tracking: 0.18 },
    { text: 'COMPACT DISC', dz: -0.024, em: 0.0255, weight: 700, fill: pal.ink, tracking: 0.14 },
    { text: '44.1kHz · 16-BIT', dz: 0.028, em: 0.0225, weight: 700, fill: pal.inkSoft, tracking: 0.1 },
    { text: 'PCM STEREO', dz: 0.078, em: 0.021, weight: 700, fill: pal.inkSoft, tracking: 0.14 },
  ];
  for (const line of lines) {
    drawFaceText(L, line.text, colX, vOfZ(blockZ + line.dz), line.em, {
      weight: line.weight,
      tracking: line.tracking,
      fill: line.fill,
    });
  }

  // Precision hairline rules bracketing the nomenclature block (24 mm wide)
  const halfW = 0.12;
  drawFaceRule(L, colX - halfW, vOfZ(blockZ - 0.118), colX + halfW, vOfZ(blockZ - 0.118), 0.0026, pal.hairline);
  drawFaceRule(L, colX - halfW, vOfZ(blockZ + 0.104), colX + halfW, vOfZ(blockZ + 0.104), 0.0026, pal.hairline);
}

/* ── 'rightSide' face: 1.460 x 0.206 (Z ∈ [-0.730, +0.730], Y ∈ [0.064, 0.270]) ──
 * Plane at X = +0.860 with rotation.y = +PI/2:
 *   h = -Z (canvas left = front Z +0.730, canvas right = rear Z -0.730), v = Y. */
function drawRightSideSilkscreen(L: FaceLayout, pal: StageInkPalette): void {
  const hOfZ = (z: number) => -z;

  // PHONES / 3.5 above Z = +0.440 (jack collar top is Y = 0.158 + 0.032 = 0.190)
  drawFaceText(L, 'PHONES', hOfZ(0.44), 0.232, 0.024, { weight: 700, tracking: 0.14, fill: pal.ink });
  drawFaceText(L, '3.5', hOfZ(0.44), 0.208, 0.020, { weight: 700, tracking: 0.16, fill: pal.inkSoft });

  // 4.4 BAL above Z = +0.240 (gold collar top is Y = 0.158 + 0.038 = 0.196)
  drawFaceText(L, '4.4 BAL', hOfZ(0.24), 0.220, 0.025, { weight: 700, tracking: 0.13, fill: pal.ink });

  // HOLD ► ON above Z = -0.030 (points right = -Z toward locked ON slide position)
  drawChevronLegend(L, 'HOLD', 'ON', hOfZ(-0.03), 0.220, 0.023, pal, 'right');

  // DC 5V · USB-C ► at Z = -0.580 (points right = -Z toward rear USB-C port)
  drawChevronLegend(L, 'DC 5V · USB-C', '', hOfZ(-0.58), 0.218, 0.022, pal, 'right');

  // Clean datum hairlines strictly between jack collar tops and legend baselines (zero strike-through!)
  drawFaceRule(L, hOfZ(0.44) - 0.072, 0.1935, hOfZ(0.44) + 0.072, 0.1935, 0.002, pal.hairline);
  drawFaceRule(L, hOfZ(0.24) - 0.062, 0.2005, hOfZ(0.24) + 0.062, 0.2005, 0.002, pal.hairline);
}

/* ── 'rear' face: 1.720 x 0.206 (X ∈ [-0.860, +0.860], Y ∈ [0.064, 0.270]) ──
 * Plane at Z = -0.730 with rotation.y = PI:
 *   h = -X (canvas left = X +0.860, canvas right = X -0.860), v = Y. */
function drawRearSilkscreen(L: FaceLayout, pal: StageInkPalette): void {
  const hOfX = (x: number) => -x;

  // DC 5V / USB-C above X = +0.500
  drawFaceText(L, 'DC 5V / USB-C', hOfX(0.5), 0.214, 0.0195, { weight: 700, tracking: 0.1, fill: pal.ink });
  // OPT / LINE above X = +0.680
  drawFaceText(L, 'OPT / LINE', hOfX(0.68), 0.214, 0.0195, { weight: 700, tracking: 0.1, fill: pal.ink });

  // Compliance / serial plate centered at X = -0.170
  const cx = hOfX(-0.17);
  drawFaceText(L, 'TNC-01 // DIGITAL COMPACT DISC PLAYER', cx, 0.186, 0.018, {
    weight: 700,
    tracking: 0.12,
    fill: pal.ink,
  });
  drawFaceText(L, 'CLASS 1 LASER PRODUCT · IEC 60908 · 5V DC 2A · S/N 001-A', cx, 0.156, 0.0145, {
    weight: 600,
    tracking: 0.08,
    fill: pal.inkSoft,
  });

  // Laser-etched plate hairlines
  drawFaceRule(L, cx - 0.27, 0.204, cx + 0.27, 0.204, 0.0022, pal.hairline);
  drawFaceRule(L, cx - 0.27, 0.136, cx + 0.27, 0.136, 0.0022, pal.hairline);
}

/**
 * High-resolution Swiss micro-silkscreen legends for the TNC-01 deck faces, aligned to
 * the locked CAD coordinates of MASTER-SPEC §2:
 *  - `front`     1024x160 over 1.720 x 0.206 (X ∈ [-0.860, +0.860], Y ∈ [0.064, 0.270])
 *  - `topDeck`   512x1024 over 0.380 x 1.460 (X ∈ [+0.480, +0.860], Z ∈ [-0.730, +0.730])
 *  - `rightSide` 1024x160 over 1.460 x 0.206 (Z ∈ [-0.730, +0.730], Y ∈ [0.064, 0.270])
 *  - `rear`      1024x160 over 1.720 x 0.206 (X ∈ [-0.860, +0.860], Y ∈ [0.064, 0.270])
 *
 * Transparent canvas, `SRGBColorSpace`, `anisotropy = 8`; ink contrast adapts to preset.
 */
export function createDeckSilkscreenTexture(
  face: DeckSilkscreenFace,
  preset: StageLightingPreset,
): THREE.CanvasTexture {
  // Shadowed rear face in TWILIGHT uses crisp laser-etched frost silver ink for effortless contrast!
  const basePal = stageInkPalette(preset);
  const pal: StageInkPalette =
    face === 'rear' && preset === 'twilight'
      ? {
          ...basePal,
          ink: 'rgba(238, 244, 255, 0.90)',
          inkSoft: 'rgba(216, 226, 245, 0.76)',
          hairline: 'rgba(216, 226, 245, 0.38)',
          accent: 'rgba(240, 249, 195, 0.90)',
        }
      : basePal;
  let L: FaceLayout;

  if (face === 'topDeck') {
    L = createFaceLayout(512, 1024, 0.48, 0.86, -0.73, 0.73);
    drawTopDeckSilkscreen(L, pal);
  } else if (face === 'rightSide') {
    L = createFaceLayout(1024, 160, -0.73, 0.73, 0.064, 0.27);
    drawRightSideSilkscreen(L, pal);
  } else if (face === 'rear') {
    L = createFaceLayout(1024, 160, -0.86, 0.86, 0.064, 0.27);
    drawRearSilkscreen(L, pal);
  } else {
    L = createFaceLayout(1024, 160, -0.86, 0.86, 0.064, 0.27);
    drawFrontSilkscreen(L, pal);
  }

  const tex = new THREE.CanvasTexture(L.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ────────────────────────────────────────────────────────────────────────────
 * Studio exhibition tabletop polar datum reticle (512x512 — saves 3 MB VRAM)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Whisper-subtle Swiss architectural drafting datum markings etched onto the STUDIO
 * exhibition tabletop (#554777 low-contrast fiducial polar ring & crosshairs) uniting
 * the 3D hardware stage with Tunicate's 2D Swiss Rationalist HUD.
 */
export function createStudioTabletopDatumTexture(): THREE.CanvasTexture {
  const S = 512;
  const cx = S / 2;
  const cy = S / 2;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  ctx.strokeStyle = 'rgba(85, 71, 119, 0.34)';
  ctx.fillStyle = 'rgba(85, 71, 119, 0.42)';

  // Concentric precision exhibition datum circles
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.28, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(85, 71, 119, 0.2)';
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 24 subtle radial 15-degree vernier ticks around outer datum ring
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.3)';
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = S * (major ? 0.382 : 0.392);
    const r1 = S * 0.412;
    ctx.lineWidth = major ? 1.4 : 0.9;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Orthogonal crosshair fiducial arms outside the central hardware footprint
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.22)';
  ctx.lineWidth = 1.0;
  const armIn = S * 0.295;
  const armOut = S * 0.455;
  ctx.beginPath();
  ctx.moveTo(cx - armOut, cy);
  ctx.lineTo(cx - armIn, cy);
  ctx.moveTo(cx + armIn, cy);
  ctx.lineTo(cx + armOut, cy);
  ctx.moveTo(cx, cy - armOut);
  ctx.lineTo(cx, cy - armIn);
  ctx.moveTo(cx, cy + armIn);
  ctx.lineTo(cx, cy + armOut);
  ctx.stroke();

  // Crisp Swiss micro-coordinate labels
  ctx.font = '600 9px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('000° // DATUM A', cx, cy - S * 0.422);
  ctx.fillText('180° // FRONT AXIS', cx, cy + S * 0.436);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ────────────────────────────────────────────────────────────────────────────
 * 2D rounded-rectangle shapes (bodies, bezels, PMMA panes)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Creates a rounded-rectangle 2D THREE.Shape centered at (0, 0) for chamfered
 * ExtrudeGeometry aluminum bodies and thick injection-molded PMMA acrylic covers.
 */
export function createRoundedRectShape(
  width: number,
  height: number,
  radius: number,
): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Creates a hollow rounded-rectangle ring shape (outer rounded box minus inner cutout)
 * for authentic thick-walled transparent acrylic dust covers & recessed bezel frames.
 */
export function createHollowRoundedRectShape(
  width: number,
  height: number,
  radius: number,
  wall: number,
): THREE.Shape {
  const outer = createRoundedRectShape(width, height, radius);
  const iw = Math.max(0.05, width - wall * 2);
  const ih = Math.max(0.05, height - wall * 2);
  const ir = Math.max(0.008, radius - wall * 0.6);
  const hw = iw / 2;
  const hh = ih / 2;
  const hole = new THREE.Path();
  // Clockwise hole inside counter-clockwise outer shape
  hole.moveTo(-hw + ir, -hh);
  hole.quadraticCurveTo(-hw, -hh, -hw, -hh + ir);
  hole.lineTo(-hw, hh - ir);
  hole.quadraticCurveTo(-hw, hh, -hw + ir, hh);
  hole.lineTo(hw - ir, hh);
  hole.quadraticCurveTo(hw, hh, hw, hh - ir);
  hole.lineTo(hw, -hh + ir);
  hole.quadraticCurveTo(hw, -hh, hw - ir, -hh);
  hole.lineTo(-hw + ir, -hh);
  outer.holes.push(hole);
  return outer;
}

/* ────────────────────────────────────────────────────────────────────────────
 * Lobed deep disc-well bore profile (Ø 124 mm well + two semicircular finger scoops)
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Circle of radius `wellR` with two semicircular finger scoops of radius `notchR`
 * centred at distance `lobeCz` from the well centre.
 *
 * `axis` selects which in-plane axis carries the scoops:
 *  - `'z'` (default, TNC-01 deck): scoops at `(0, ±lobeCz)` — i.e. 6 & 12 o'clock in
 *    the shape's XY plane, which `rotateX(-PI/2)` maps to deck Z ± (front / rear).
 *    This keeps 5.8 mm of solid aluminium margin at the front & rear walls and never
 *    cuts the left wall or the right control divider.
 *  - `'x'`: scoops at `(±lobeCz, 0)` (3 & 9 o'clock) — legacy orientation.
 *
 * `clockwise = true` returns a CW THREE.Path suitable as an ExtrudeGeometry HOLE;
 * `clockwise = false` returns a CCW THREE.Shape for an outer contour / floor cap.
 *
 * Geometry: a notch circle of radius r centred at distance c from the well centre
 * intersects the well circle at `yI = (R² − r² + c²) / (2c)`, `xI = √(R² − yI²)`
 * (in lobe-axis coordinates). `theta = atan2(xI, yI)` is the half-angle on the well
 * circle and `phi = atan2(xI, yI − c)` the half-angle on the notch circle; for the
 * default `c = R`, `phi = π/2 + asin(r / 2R)`.
 *
 * Verified with three@0.188.0 for R = 0.620, r = 0.052, c = 0.620, axis 'z':
 *   CCW shape signed area ≈ +1.2162, CW hole signed area ≈ −1.2162.
 */
export function createWellBorePath(
  wellR: number,
  notchR: number,
  lobeCz: number = wellR,
  clockwise = true,
  axis: 'x' | 'z' = 'z',
): THREE.Path {
  // Lobe-axis intersection (solved in "lobe at (+c, 0)" coordinates, then rotated).
  const yI = (wellR * wellR - notchR * notchR + lobeCz * lobeCz) / (2 * lobeCz);
  const xI = Math.sqrt(Math.max(0, wellR * wellR - yI * yI));
  const theta = Math.atan2(xI, yI); // half-angle on the well circle
  const phi = Math.atan2(xI, yI - lobeCz); // half-angle on the notch circle

  const p: THREE.Path = clockwise ? new THREE.Path() : new THREE.Shape();

  // For axis 'z' every primitive is rotated +90°: (x, y) → (−y, x),
  // arc centre (cx, cy) → (−cy, cx), arc angles += PI/2. Rotation preserves winding.
  const rot = axis === 'z';
  const shift = rot ? Math.PI / 2 : 0;
  const moveTo = (x: number, y: number) => {
    if (rot) p.moveTo(-y, x);
    else p.moveTo(x, y);
  };
  const arc = (
    cx: number,
    cy: number,
    r: number,
    a0: number,
    a1: number,
    ccw: boolean,
  ) => {
    if (rot) p.absarc(-cy, cx, r, a0 + shift, a1 + shift, ccw);
    else p.absarc(cx, cy, r, a0, a1, ccw);
  };

  if (clockwise) {
    // CW traversal (ExtrudeGeometry hole convention)
    moveTo(xI, yI);
    arc(lobeCz, 0, notchR, phi, -phi, true); // +lobe scoop
    arc(0, 0, wellR, -theta, theta - Math.PI, true); // well, lower half
    arc(-lobeCz, 0, notchR, phi - Math.PI, -Math.PI - phi, true); // −lobe scoop
    arc(0, 0, wellR, Math.PI - theta, theta, true); // well, upper half
  } else {
    // CCW traversal (outer contour / floor cap convention)
    moveTo(xI, yI);
    arc(lobeCz, 0, notchR, -phi, phi, false); // +lobe scoop
    arc(0, 0, wellR, theta, Math.PI - theta, false); // well, upper half
    arc(-lobeCz, 0, notchR, Math.PI - phi, Math.PI + phi, false); // −lobe scoop
    arc(0, 0, wellR, Math.PI + theta, 2 * Math.PI - theta, false); // well, lower half
  }
  p.closePath();
  return p;
}

/** CW lobed bore hole path (0.6215 / 0.0535 / 0.620) for ExtrudeGeometry holes. */
export const createWellBoreHolePath = (
  wellR = 0.6215,
  notchR = 0.0535,
  lobeOffset = 0.62,
  axis: 'x' | 'z' = 'z',
): THREE.Path => createWellBorePath(wellR, notchR, lobeOffset, true, axis);

/** CCW lobed bore shape (0.620 / 0.052 / 0.620) for outer contours & the well floor cap. */
export const createWellBoreShape = (
  wellR = 0.62,
  notchR = 0.052,
  lobeOffset = 0.62,
  axis: 'x' | 'z' = 'z',
): THREE.Shape =>
  createWellBorePath(wellR, notchR, lobeOffset, false, axis) as THREE.Shape;
