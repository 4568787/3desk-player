import * as THREE from 'three';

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

export interface BeadBlastedTextureSet {
  normalMap: THREE.CanvasTexture;
  /** Calibrated for roughness=1.0 matte stoneware / powder-coated metal (0.68..0.78). */
  roughnessMapMatte: THREE.CanvasTexture;
  /** Calibrated for roughness=1.0 bead-blasted anodized aluminum (0.31..0.42). */
  roughnessMapAnodized: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * High-resolution 512x512 isotropic micro-bead-blasted normal + physically calibrated
 * roughness maps (designed to pair with material.roughness = 1.0 so Three.js
 * `roughness * roughnessMap.g` produces true-to-life finish with zero plastic glare!).
 */
export function createBeadBlastedAluminumTextures(): BeadBlastedTextureSet {
  const S = 512;
  const rand = mulberry32(918273);

  // Two-octave fine ceramic / sandblast heightfield (subtle micro-pitting + soft mineral mottling)
  const raw = new Float32Array(S * S);
  const coarse = new Float32Array(64 * 64);
  for (let i = 0; i < coarse.length; i += 1) {
    coarse[i] = rand();
  }
  const sampleCoarse = (u: number, v: number) => {
    const gx = u * 64;
    const gy = v * 64;
    const x0 = Math.floor(gx) & 63;
    const y0 = Math.floor(gy) & 63;
    const x1 = (x0 + 1) & 63;
    const y1 = (y0 + 1) & 63;
    const fx = gx - Math.floor(gx);
    const fy = gy - Math.floor(gy);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = coarse[y0 * 64 + x0];
    const b = coarse[y0 * 64 + x1];
    const c = coarse[y1 * 64 + x0];
    const d = coarse[y1 * 64 + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const fine = (rand() + rand() + rand()) / 3;
      const macro = sampleCoarse(x / S, y / S);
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

  const configureTex = (canvas: HTMLCanvasElement, repeat = 2.6) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };

  const normalMap = configureTex(normalCanvas, 4.2);
  const roughnessMapMatte = configureTex(matteCanvas, 4.2);
  const roughnessMapAnodized = configureTex(anodCanvas, 4.2);

  return {
    normalMap,
    roughnessMapMatte,
    roughnessMapAnodized,
    dispose: () => {
      normalMap.dispose();
      roughnessMapMatte.dispose();
      roughnessMapAnodized.dispose();
    },
  };
}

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

      const lathe =
        0.5 +
        0.26 * Math.sin(r * 340) +
        0.16 * (ringNoise[ringIdx] - 0.5) +
        0.12 * (angNoise[aIdx] - 0.5);

      height[y * S + x] = lathe;

      // Crisp metallic light/dark contrast wedges + bright center lathe highlight
      const shade = Math.round(
        142 + sunburst * 94 + secondaryFan * 12 + (lathe - 0.5) * 18,
      );
      // Calibrated for roughness=1.0: 0.16..0.34 brushed satin stainless steel
      const rough = Math.round(42 + (1 - sunburst) * 44 + (lathe - 0.5) * 16);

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

  const normalCanvas = heightfieldToNormalCanvas(height, S, S, 1.35);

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

export interface SpeakerGrillTextureSet {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Precision CNC-drilled acoustic micro-perforation array with recessed cavity depth,
 * countersunk hole normals, dark acoustic mesh behind holes, and soft border crevice AO.
 */
export function createMicroSpeakerGrillTextures(): SpeakerGrillTextureSet {
  const W = 512;
  const H = 256;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = W;
  colCanvas.height = H;
  const ctx = colCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = W;
  roughCanvas.height = H;
  const rctx = roughCanvas.getContext('2d')!;

  const height = new Float32Array(W * H);
  height.fill(1.0);

  // Satin brushed plate background
  ctx.fillStyle = '#cfcbc2';
  ctx.fillRect(0, 0, W, H);
  rctx.fillStyle = '#707070';
  rctx.fillRect(0, 0, W, H);

  // Staggered hexagonal CNC acoustic perforations
  const stepX = 14;
  const stepY = 12;
  const holeR = 3.5;

  for (let row = 2; row < H / stepY - 1; row += 1) {
    const offset = row % 2 === 0 ? 0 : stepX * 0.5;
    for (let col = 2; col < W / stepX - 1; col += 1) {
      const px = col * stepX + offset;
      const py = row * stepY;
      if (px > W - 16 || py > H - 14) continue;

      // Dark deep acoustic cloth behind perforation
      const holeGrad = ctx.createRadialGradient(
        px - 0.8,
        py - 0.8,
        0.5,
        px,
        py,
        holeR + 1.0,
      );
      holeGrad.addColorStop(0, '#0c0d11');
      holeGrad.addColorStop(0.75, '#1b1d24');
      holeGrad.addColorStop(1, '#585652');
      ctx.fillStyle = holeGrad;
      ctx.beginPath();
      ctx.arc(px, py, holeR + 0.4, 0, Math.PI * 2);
      ctx.fill();

      // Matte roughness inside hole
      rctx.fillStyle = '#e8e8e8';
      rctx.beginPath();
      rctx.arc(px, py, holeR + 0.6, 0, Math.PI * 2);
      rctx.fill();

      // Carve countersunk depression in heightfield for true normal shading
      const rInt = Math.ceil(holeR + 2);
      for (let dy = -rInt; dy <= rInt; dy += 1) {
        for (let dx = -rInt; dx <= rInt; dx += 1) {
          const sx = Math.round(px + dx);
          const sy = Math.round(py + dy);
          if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
          const dist = Math.hypot(dx, dy);
          if (dist < holeR + 1.5) {
            const t = Math.max(0, Math.min(1, (dist - (holeR - 1.2)) / 2.7));
            height[sy * W + sx] = Math.min(height[sy * W + sx], t);
          }
        }
      }
    }
  }

  // Subtle recessed inner-perimeter crevice AO around plate boundary
  const borderGrad = ctx.createLinearGradient(0, 0, 0, 14);
  borderGrad.addColorStop(0, 'rgba(18, 19, 24, 0.42)');
  borderGrad.addColorStop(1, 'rgba(18, 19, 24, 0)');
  ctx.fillStyle = borderGrad;
  ctx.fillRect(0, 0, W, 14);

  const botGrad = ctx.createLinearGradient(0, H, 0, H - 14);
  botGrad.addColorStop(0, 'rgba(18, 19, 24, 0.34)');
  botGrad.addColorStop(1, 'rgba(18, 19, 24, 0)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, H - 14, W, 14);

  const normalCanvas = heightfieldToNormalCanvas(height, W, H, 2.2);

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 8;

  return {
    colorMap,
    normalMap,
    roughnessMap,
    dispose: () => {
      colorMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export interface PlayButtonTextureSet {
  colorMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Precision CNC-machined frosted satin keycap with delicate concave dish normal
 * and crisp laser-perforated micro-LED Play/Pause light pipe (no soft silicone blur!).
 */
export function createPlayButtonTextures(
  isPlaying: boolean,
): PlayButtonTextureSet {
  const S = 256;
  const cx = S / 2;
  const cy = S / 2;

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

  // Soft satin frosted pearl-ceramic/metal cap face with delicate perimeter bevel darkening
  const capGrad = ctx.createRadialGradient(
    cx - S * 0.08,
    cy - S * 0.1,
    S * 0.05,
    cx,
    cy,
    S * 0.5,
  );
  capGrad.addColorStop(0.0, isPlaying ? '#e8f0e4' : '#ecebe6');
  capGrad.addColorStop(0.76, isPlaying ? '#d4e2ce' : '#dedcd6');
  capGrad.addColorStop(0.94, '#b8bab5');
  capGrad.addColorStop(1.0, '#8d908b');
  ctx.fillStyle = capGrad;
  ctx.fillRect(0, 0, S, S);

  // Clean black non-emissive keycap body (ONLY the micro-LED glyph & ultra-delicate hairline ring emit!)
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, S, S);

  // Satin matte body (0.58) vs glossy acrylic light-pipe glyph (0.14)
  rctx.fillStyle = '#949494';
  rctx.fillRect(0, 0, S, S);

  // Subtle concave thumb dish heightfield
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const dx = (x - cx) / cx;
      const dy = (y - cy) / cy;
      const r = Math.min(1, Math.hypot(dx, dy));
      // Concave shallow dish rising cleanly to a crisp beveled rim
      const dish = r * r * 0.65;
      const rim = Math.max(0, (r - 0.86) / 0.14);
      height[y * S + x] = dish - rim * rim * 0.4;
    }
  }
  const normalCanvas = heightfieldToNormalCanvas(height, S, S, 1.45);

  const drawGlyph = (
    target: CanvasRenderingContext2D,
    fill: string,
  ) => {
    target.fillStyle = fill;
    if (isPlaying) {
      const barW = S * 0.082;
      const barH = S * 0.31;
      const topY = cy - barH * 0.5;
      target.fillRect(cx - barW * 1.45, topY, barW, barH);
      target.fillRect(cx + barW * 0.45, topY, barW, barH);
    } else {
      target.beginPath();
      target.moveTo(cx - S * 0.10, cy - S * 0.165);
      target.lineTo(cx + S * 0.165, cy);
      target.lineTo(cx - S * 0.10, cy + S * 0.165);
      target.closePath();
      target.fill();
    }
  };

  // Subtle crisp recessed bezel outline around glyph
  ctx.save();
  ctx.strokeStyle = 'rgba(42, 58, 44, 0.28)';
  ctx.lineWidth = 2;
  drawGlyph(ctx, isPlaying ? '#f4ffe8' : '#f2f9ec');
  ctx.restore();

  // Sharp, clean translucent mint-lime LED light pipe (zero bloated silicone shadowBlur!)
  drawGlyph(ectx, isPlaying ? '#c9ff9c' : '#8fd67c');
  drawGlyph(rctx, '#242424');

  // Ultra-fine precision circular LED hairline ring near outer rim when actively playing
  if (isPlaying) {
    ectx.strokeStyle = 'rgba(175, 240, 128, 0.45)';
    ectx.lineWidth = 2.4;
    ectx.beginPath();
    ectx.arc(cx, cy, S * 0.42, 0, Math.PI * 2);
    ectx.stroke();
  }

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

/**
 * Baked architectural Crevice AO texture for the CD player's recessed platter bay:
 * grounds the circular tray wall seam, central clamping spindle base, and inner perimeter
 * walls so components never appear pasted flat onto the aluminum bed.
 */
export function createPlatterBayAOTexture(): THREE.CanvasTexture {
  const S = 512;
  const cx = S / 2;
  const cy = S / 2;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, S, S);

  // 1. Deep soft cavity shadow inside the circular 120mm platter bay (normalized radius ~0.315 of inner bed)
  const bayR = S * 0.325;
  const bayGrad = ctx.createRadialGradient(cx, cy, bayR * 0.55, cx, cy, bayR * 1.04);
  bayGrad.addColorStop(0.0, 'rgba(12, 13, 18, 0.06)');
  bayGrad.addColorStop(0.76, 'rgba(12, 13, 18, 0.16)');
  bayGrad.addColorStop(0.94, 'rgba(10, 11, 16, 0.58)');
  bayGrad.addColorStop(0.985, 'rgba(8, 9, 14, 0.72)');
  bayGrad.addColorStop(1.0, 'rgba(10, 11, 16, 0.0)');
  ctx.fillStyle = bayGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, bayR * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // 2. Crisp dark crevice AO directly beneath the center spindle collar
  const hubGrad = ctx.createRadialGradient(cx, cy, S * 0.032, cx, cy, S * 0.092);
  hubGrad.addColorStop(0.0, 'rgba(8, 9, 14, 0.68)');
  hubGrad.addColorStop(0.55, 'rgba(8, 9, 14, 0.34)');
  hubGrad.addColorStop(1.0, 'rgba(8, 9, 14, 0.0)');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.092, 0, Math.PI * 2);
  ctx.fill();

  // 3. Soft perimeter wall crevice AO around the inner chassis ledge
  const edgeW = 28;
  const topG = ctx.createLinearGradient(0, 0, 0, edgeW);
  topG.addColorStop(0, 'rgba(10, 11, 16, 0.45)');
  topG.addColorStop(1, 'rgba(10, 11, 16, 0)');
  ctx.fillStyle = topG;
  ctx.fillRect(0, 0, S, edgeW);

  const botG = ctx.createLinearGradient(0, S, 0, S - edgeW);
  botG.addColorStop(0, 'rgba(10, 11, 16, 0.45)');
  botG.addColorStop(1, 'rgba(10, 11, 16, 0)');
  ctx.fillStyle = botG;
  ctx.fillRect(0, S - edgeW, S, edgeW);

  const leftG = ctx.createLinearGradient(0, 0, edgeW, 0);
  leftG.addColorStop(0, 'rgba(10, 11, 16, 0.45)');
  leftG.addColorStop(1, 'rgba(10, 11, 16, 0)');
  ctx.fillStyle = leftG;
  ctx.fillRect(0, 0, edgeW, S);

  const rightG = ctx.createLinearGradient(S, 0, S - edgeW, 0);
  rightG.addColorStop(0, 'rgba(10, 11, 16, 0.45)');
  rightG.addColorStop(1, 'rgba(10, 11, 16, 0)');
  ctx.fillStyle = rightG;
  ctx.fillRect(S - edgeW, 0, edgeW, S);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Whisper-subtle Swiss architectural drafting datum markings etched onto the STUDIO
 * exhibition tabletop (#554777 low-contrast fiducial polar ring & crosshairs) uniting
 * the 3D hardware stage with Tunicate's 2D Swiss Rationalist HUD.
 */
export function createStudioTabletopDatumTexture(): THREE.CanvasTexture {
  const S = 1024;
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
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.28, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(85, 71, 119, 0.20)';
  ctx.setLineDash([4, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.40, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 24 subtle radial 15-degree vernier ticks around outer datum ring
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.30)';
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = S * (major ? 0.382 : 0.392);
    const r1 = S * 0.412;
    ctx.lineWidth = major ? 1.6 : 1.0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Orthogonal crosshair fiducial arms outside the central hardware footprint
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.22)';
  ctx.lineWidth = 1.1;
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
  ctx.font = '600 13px "JetBrains Mono", ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('000° // DATUM A', cx, cy - S * 0.422);
  ctx.fillText('180° // FRONT AXIS', cx, cy + S * 0.436);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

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
