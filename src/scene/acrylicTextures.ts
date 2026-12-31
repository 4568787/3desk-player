import * as THREE from 'three';
import type { StageTrackEntry } from '../types/audio';

export interface ArtworkPrintData {
  trackTitle?: string;
  trackArtist?: string;
  trackAlbum?: string;
  trackYear?: number;
  trackBadge?: string;
  tracks: StageTrackEntry[];
  coverImage: HTMLImageElement | null;
}

export interface AcrylicLidTextureSet {
  colorMap: THREE.CanvasTexture;
  roughMap: THREE.CanvasTexture;
  metalMap: THREE.CanvasTexture;
  dispose: () => void;
}

const FONT_SANS =
  '"Inter", "Helvetica Neue", "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
const FONT_MONO =
  '"JetBrains Mono", "IBM Plex Mono", ui-monospace, Consolas, monospace';

function formatShortTime(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '--:--';
  }
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  const clean = text.trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let end = clean.length;
  while (end > 1 && ctx.measureText(`${clean.slice(0, end)}…`).width > maxWidth) {
    end -= 1;
  }
  return `${clean.slice(0, end)}…`;
}

function drawCoverCenterCrop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const srcAspect = iw / ih;
  const dstAspect = w / h;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (srcAspect > dstAspect) {
    sw = ih * dstAspect;
    sx = (iw - sw) * 0.5;
  } else {
    sh = iw / dstAspect;
    sy = (ih - sh) * 0.5;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * Generates deterministic barcode bar widths from track metadata so every album/library
 * receives its own crisp optical specimen barcode sticker.
 */
function buildBarcodePattern(seedText: string): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const widths: number[] = [];
  for (let i = 0; i < 34; i += 1) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    widths.push(2 + (Math.abs(hash) % 6));
  }
  return widths;
}

/**
 * Generates high-resolution 1024x1024 silkscreen maps printed onto the outer front
 * clear PMMA acrylic jewel case lid:
 * - Matte paper barcode sticker (top-left) with dynamic catalog code
 * - Framed specimen album artwork card (top-right, when real cover art is loaded)
 * - Sweeping liquid-chrome ribbon calligraphy & precision horizontal hairlines
 * - Real current song title, artist/album header, and 2-column embossed tracklist
 * - Left margin track duration column (real track durations)
 */
export function renderAcrylicLidTextures(
  data: ArtworkPrintData,
): AcrylicLidTextureSet {
  const S = 1024;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = S;
  colCanvas.height = S;
  const ctx = colCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = S;
  roughCanvas.height = S;
  const rctx = roughCanvas.getContext('2d')!;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = S;
  metalCanvas.height = S;
  const mctx = metalCanvas.getContext('2d')!;

  ctx.clearRect(0, 0, S, S);
  rctx.fillStyle = '#363636';
  rctx.fillRect(0, 0, S, S);
  mctx.fillStyle = '#000000';
  mctx.fillRect(0, 0, S, S);

  const count = data.tracks.length;
  const yearLabel = String(data.trackYear || new Date().getFullYear());
  const mainTitle = (data.trackTitle?.trim() || 'TUNICATE').toUpperCase();
  const mainArtist = data.trackArtist?.trim() || '3DESK AUDIO ARCHIVE';
  const mainAlbum = data.trackAlbum?.trim() || 'OPTICAL SPECIMEN';

  // 1. Top-Left Matte White Paper Barcode Sticker
  const bx = 54;
  const by = 46;
  const bw = 204;
  const bh = 132;
  ctx.fillStyle = '#f1f3f6';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, by, bw, bh);

  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(bx, by, bw, bh);

  const seed = `${mainTitle}:${mainArtist}:${count}`;
  const barWidths = buildBarcodePattern(seed);
  ctx.fillStyle = '#12151c';
  let curX = bx + 16;
  for (let i = 0; i < barWidths.length && curX < bx + bw - 16; i += 1) {
    const w = barWidths[i];
    if (i % 2 === 0) {
      ctx.fillRect(curX, by + 14, w, bh - 44);
    }
    curX += w + 2;
  }
  const codeLeft = String(4800 + (count % 99)).padStart(4, '0');
  const codeRight = yearLabel.slice(-4).padStart(4, '0');
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${codeLeft}   ${codeRight}`, bx + bw / 2, by + bh - 10);

  // 2. Top-Right Translucent Gallery Cover Art Specimen Badge (real album art!)
  if (data.coverImage) {
    const cx = S - 238;
    const cy = 46;
    const cs = 184;

    ctx.save();
    // Crisp frosted gallery backing frame
    ctx.fillStyle = 'rgba(248, 250, 255, 0.92)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillRect(cx - 6, cy - 6, cs + 12, cs + 30);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cs, cs);
    ctx.clip();
    drawCoverCenterCrop(ctx, data.coverImage, cx, cy, cs, cs);
    // Subtle glossy top-left sheen across cover card
    const sheen = ctx.createLinearGradient(cx, cy, cx + cs, cy + cs);
    sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = sheen;
    ctx.fillRect(cx, cy, cs, cs);
    ctx.restore();

    ctx.strokeStyle = 'rgba(18, 22, 34, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx, cy, cs, cs);

    // Micro caption along bottom lip of cover specimen card
    ctx.fillStyle = '#181c28';
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      truncateText(ctx, `ART // ${mainAlbum.toUpperCase()}`, cs - 4),
      cx + 2,
      cy + cs + 16,
    );

    // Semi-gloss photo print roughness for cover card
    rctx.fillStyle = '#626262';
    rctx.fillRect(cx - 6, cy - 6, cs + 12, cs + 30);
  } else {
    ctx.save();
    ctx.fillStyle = 'rgba(240, 246, 255, 0.86)';
    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText('OPTICAL SPECIMEN', S - 58, 72);
    ctx.fillStyle = 'rgba(220, 232, 255, 0.65)';
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillText('PMMA · 120MM', S - 58, 94);
    ctx.restore();
  }

  // 3. Sweeping Liquid-Chrome Calligraphic Ribbon Wave + Precision Horizontal Rules
  const drawWave = (
    targetCtx: CanvasRenderingContext2D,
    strokeStyle: string | null,
    fillStyle: string | CanvasGradient | null,
  ) => {
    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.moveTo(96, 658);
    targetCtx.bezierCurveTo(212, 622, 318, 574, 446, 550);
    targetCtx.bezierCurveTo(546, 528, 560, 594, 494, 622);
    targetCtx.bezierCurveTo(622, 608, 748, 624, 872, 678);
    targetCtx.bezierCurveTo(942, 712, 916, 774, 822, 752);
    targetCtx.bezierCurveTo(736, 732, 670, 660, 570, 658);
    targetCtx.bezierCurveTo(445, 656, 338, 690, 210, 696);
    targetCtx.bezierCurveTo(146, 700, 102, 686, 96, 658);
    targetCtx.closePath();
    if (fillStyle) {
      targetCtx.fillStyle = fillStyle;
      targetCtx.fill();
    }
    if (strokeStyle) {
      targetCtx.strokeStyle = strokeStyle;
      targetCtx.lineWidth = 3;
      targetCtx.stroke();
    }
    targetCtx.fillStyle = fillStyle || '#ffffff';
    targetCtx.fillRect(56, 562, 912, 3);
    targetCtx.fillRect(56, 574, 912, 1.5);
    targetCtx.restore();
  };

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  const waveGrad = ctx.createLinearGradient(100, 530, 920, 760);
  waveGrad.addColorStop(0, '#ffffff');
  waveGrad.addColorStop(0.5, '#e2ecfb');
  waveGrad.addColorStop(1, '#ffffff');
  drawWave(ctx, 'rgba(255,255,255,0.92)', waveGrad);
  ctx.restore();

  drawWave(mctx, null, '#d8d8d8');
  drawWave(rctx, null, '#1e1e1e');

  // 4. Crisp Embossed White Header + Real Local Library Tracklist (2 columns!)
  ctx.save();
  ctx.fillStyle = 'rgba(250, 252, 255, 0.96)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;

  ctx.textAlign = 'center';
  const countLabel = `${String(Math.max(count, 1)).padStart(3, '0')} ${
    count === 1 ? 'TRACK' : 'TRACKS'
  }`;
  ctx.font = `700 22px ${FONT_SANS}`;
  const headerLine =
    count > 0
      ? `${countLabel}  ·  ${truncateText(ctx, mainTitle, 520)}`
      : '3DESK ARCHIVE  ·  DROP LOCAL AUDIO';
  ctx.fillText(headerLine, S * 0.5, 730);

  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillStyle = 'rgba(226, 236, 255, 0.84)';
  const subLine =
    count > 0
      ? truncateText(
          ctx,
          `${mainArtist}  //  ${mainAlbum}${data.trackBadge ? `  ·  ${data.trackBadge}` : ''}`,
          760,
        )
      : 'LOCAL AUDIO ENGINE · REAL-TIME OPTICAL SILKSCREEN';
  ctx.fillText(subLine, S * 0.5, 756);

  // Two-column tracklist silkscreened cleanly across bottom glass pane
  const displayTracks: Array<{ label: string; active: boolean }> =
    count > 0
      ? data.tracks.slice(0, 12).map((t) => ({
          label: `${String(t.index + 1).padStart(2, '0')}  ${t.title}`,
          active: t.isCurrent,
        }))
      : [
          { label: '01  Load Demo Track', active: true },
          { label: '02  Drop MP3 / FLAC / WAV', active: false },
          { label: '03  Embedded Cover Silkscreen', active: false },
          { label: '04  Synced .LRC Timecode', active: false },
          { label: '05  Radial Laser Diffraction', active: false },
          { label: '06  PMMA Acrylic Optical Case', active: false },
        ];

  const half = Math.ceil(displayTracks.length / 2);
  const leftCol = displayTracks.slice(0, half);
  const rightCol = displayTracks.slice(half);

  const rowStartY = 796;
  const rowGap = 26;
  const colMaxW = 395;

  leftCol.forEach((item, i) => {
    const y = rowStartY + i * rowGap;
    ctx.font = item.active ? `700 16px ${FONT_SANS}` : `500 15px ${FONT_SANS}`;
    ctx.fillStyle = item.active
      ? '#f0f9c3'
      : 'rgba(244, 248, 255, 0.88)';
    ctx.textAlign = 'right';
    const prefix = item.active ? '▸ ' : '';
    ctx.fillText(
      truncateText(ctx, `${prefix}${item.label}`, colMaxW),
      S * 0.485,
      y,
    );
  });

  rightCol.forEach((item, i) => {
    const y = rowStartY + i * rowGap;
    ctx.font = item.active ? `700 16px ${FONT_SANS}` : `500 15px ${FONT_SANS}`;
    ctx.fillStyle = item.active
      ? '#f0f9c3'
      : 'rgba(244, 248, 255, 0.88)';
    ctx.textAlign = 'left';
    const prefix = item.active ? '▸ ' : '';
    ctx.fillText(
      truncateText(ctx, `${prefix}${item.label}`, colMaxW),
      S * 0.515,
      y,
    );
  });

  // Left margin technical marks & real track duration column
  ctx.font = `700 15px ${FONT_MONO}`;
  ctx.fillStyle = 'rgba(240, 246, 255, 0.88)';
  ctx.textAlign = 'left';
  ctx.fillText(yearLabel, 60, 236);
  ctx.fillText(truncateText(ctx, mainArtist, 220), 60, 546);

  ctx.textAlign = 'right';
  ctx.fillText(
    truncateText(ctx, data.trackBadge || 'TUNICATE // 3DESK', 260),
    S - 64,
    958,
  );

  // Real durations along left rim
  ctx.textAlign = 'left';
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = 'rgba(232, 240, 255, 0.78)';
  const durRows =
    count > 0
      ? data.tracks.slice(0, 7).map((t) => formatShortTime(t.duration))
      : ['00:24', '03:45', '04:12', '03:58', '05:20'];
  durRows.forEach((tm, i) => {
    ctx.fillText(tm, 62, 344 + i * 21);
  });
  ctx.restore();

  rctx.fillStyle = '#555555';
  rctx.fillRect(140, 705, 744, 255);

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;
  colorMap.needsUpdate = true;

  const roughMap = new THREE.CanvasTexture(roughCanvas);
  roughMap.needsUpdate = true;

  const metalMap = new THREE.CanvasTexture(metalCanvas);
  metalMap.needsUpdate = true;

  return {
    colorMap,
    roughMap,
    metalMap,
    dispose: () => {
      colorMap.dispose();
      roughMap.dispose();
      metalMap.dispose();
    },
  };
}

/**
 * Generates high-resolution 1024x1024 print texture etched directly onto the spinning
 * brushed-aluminum holographic CD surface:
 * - Real album cover art subtly silkscreened into the circular disc face (masked cleanly
 *   between inner clamping mirror ring and outer polycarbonate bevel!)
 * - Crisp radial typography with real track title, artist, album, and audio format spec
 */
export function renderDiscPrintTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  const cx = S / 2;
  const cy = S / 2;
  const outerR = S * 0.482;
  const innerR = S * 0.196;

  // 1. Real Album Cover Art subtly silkscreen-etched onto the metallic CD face!
  if (data.coverImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.clip('evenodd');

    // Translucent metallic imprint so anisotropic silver & laser diffraction still shine through!
    ctx.globalAlpha = 0.52;
    drawCoverCenterCrop(ctx, data.coverImage, cx - outerR, cy - outerR, outerR * 2, outerR * 2);
    ctx.restore();
  } else {
    // Minimalist matte-graphite calligraphic curve when no cover image is attached
    ctx.save();
    ctx.strokeStyle = 'rgba(18, 22, 34, 0.32)';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 330, cy + 50);
    ctx.bezierCurveTo(cx - 220, cy - 300, cx - 55, cy + 230, cx + 82, cy - 270);
    ctx.bezierCurveTo(cx + 185, cy - 110, cx + 225, cy + 250, cx + 335, cy - 45);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Precision Architectural Concentric Rings on Disc Face
  ctx.strokeStyle = 'rgba(14, 18, 28, 0.52)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.466, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.212, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Crisp Silkscreened Track Metadata directly on Spinning CD
  const title = data.trackTitle?.trim() || 'TUNICATE ARCHIVE';
  const artist = data.trackArtist?.trim() || '3DESK PLAYER';
  const album = data.trackAlbum?.trim() || 'COMPACT DISC DIGITAL AUDIO';
  const badge = data.trackBadge?.trim() || 'OPTICAL DISC · 120MM';

  ctx.save();
  // Clean frosted dark-ink pill halo when cover art is present so disc text always stays crisp
  ctx.fillStyle = data.coverImage ? 'rgba(248, 250, 255, 0.92)' : 'rgba(14, 18, 28, 0.86)';
  ctx.shadowColor = data.coverImage ? 'rgba(0, 0, 0, 0.72)' : 'rgba(255, 255, 255, 0.25)';
  ctx.shadowBlur = data.coverImage ? 8 : 2;
  ctx.textAlign = 'center';

  ctx.font = `700 26px ${FONT_SANS}`;
  ctx.fillText(truncateText(ctx, title, 470), cx, cy - 255);

  ctx.font = `600 18px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, artist.toUpperCase(), 420), cx, cy - 220);

  ctx.font = `600 15px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, album.toUpperCase(), 460), cx, cy + 252);
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, badge.toUpperCase(), 420), cx, cy + 280);

  // Side micro-marks
  ctx.textAlign = 'left';
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillText(
    `${String(Math.max(data.tracks.length, 1)).padStart(2, '0')} TRK`,
    cx - 405,
    cy - 8,
  );
  ctx.textAlign = 'right';
  ctx.fillText(String(data.trackYear || new Date().getFullYear()), cx + 405, cy - 8);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates brushed metal pedestal nameplate texture updating live with current specimen.
 */
export function renderPedestalPlateTexture(
  title?: string,
  artist?: string,
  badge?: string,
  lightTheme = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = lightTheme ? '#eef1ea' : '#141722';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = lightTheme
    ? 'rgba(85, 71, 119, 0.42)'
    : 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 504, 88);

  const main = (title?.trim() || 'TUNICATE // SPECIMEN 01').toUpperCase();
  const sub = `${artist?.trim() || '3DESK OPTICAL DECK'} · ${
    badge?.trim() || 'PMMA ACRYLIC · 120MM LASER CD'
  }`.toUpperCase();

  ctx.textAlign = 'center';
  ctx.fillStyle = lightTheme ? '#2c2342' : '#eef4ff';
  ctx.font = `700 20px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, main, 468), 256, 43);

  ctx.fillStyle = lightTheme
    ? 'rgba(85, 71, 119, 0.78)'
    : 'rgba(210, 224, 255, 0.68)';
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, sub, 472), 256, 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
