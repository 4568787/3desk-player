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
  lightBackdrop?: boolean;
}

const FONT_SANS =
  '"Inter", "Helvetica Neue", "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
const FONT_MONO =
  '"JetBrains Mono", "IBM Plex Mono", ui-monospace, Consolas, monospace';

// Tunicate Swiss Archival Paper Palette (physical paper stays invariant across lighting presets!)
const PAPER_VELLUM = '#f6f8ec';
const PAPER_TRAY = '#eef0e2';
const PAPER_BRIGHT = '#fcfdf7';
const ACCENT_LIME = '#f0f9c3';
const BRAND_PLUM = '#554777';
const INK_PRIMARY = '#2c2342';
const INK_MUTED = '#6c6089';

let cachedPaperPatinaCanvas: HTMLCanvasElement | null = null;

/**
 * Lightweight 128×128 deterministic uncoated cotton paper patina tile overlaid at low alpha
 * onto printed covers & booklets so physical stock reads warmly without flat digital fill.
 */
function getPaperPatinaCanvas(): HTMLCanvasElement {
  if (cachedPaperPatinaCanvas) return cachedPaperPatinaCanvas;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);

  let seed = 0x51a9d3f1;
  const rand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) % 10000) / 10000;
  };

  for (let i = 0; i < S * S; i += 1) {
    const n = rand();
    const v = n > 0.5 ? 255 : 34;
    const a = Math.round(Math.abs(n - 0.5) * 26);
    const idx = i * 4;
    img.data[idx] = v;
    img.data[idx + 1] = Math.max(0, v - 3);
    img.data[idx + 2] = Math.max(0, v - 8);
    img.data[idx + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  cachedPaperPatinaCanvas = c;
  return c;
}

function applyPaperPatina(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  alpha = 0.22,
): void {
  const pat = ctx.createPattern(getPaperPatinaCanvas(), 'repeat');
  if (!pat) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        current = words.slice(i).join(' ');
        break;
      }
      current = words[i];
    }
  }
  lines.push(truncateText(ctx, current, maxWidth));
  return lines.slice(0, maxLines);
}

function drawCoverCenterCrop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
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

function buildBarcodePattern(seedText: string): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const widths: number[] = [];
  for (let i = 0; i < 36; i += 1) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    widths.push(2 + (Math.abs(hash) % 6));
  }
  return widths;
}

function getCatalogCode(data: ArtworkPrintData): { code: string; year: string } {
  const year = String(data.trackYear || new Date().getFullYear());
  const num = String(Math.max(1, data.tracks.length)).padStart(3, '0');
  return { code: `TNC-${num}`, year };
}

function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
}

function drawDraftingGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  step: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws delicate D-shaped AO shadow dimples where the 4 physical half-moon GPPS
 * retention tabs press against the top & bottom paper booklet margins.
 */
function drawRetentionTabDimples(
  ctx: CanvasRenderingContext2D,
  size: number,
  alpha = 0.14,
): void {
  const xs = [size * 0.25, size * 0.75];
  const rx = 38;
  const ry = 24;
  ctx.save();
  for (const tx of xs) {
    // Top tab dimple
    const topGrad = ctx.createRadialGradient(tx, 0, 4, tx, 2, rx);
    topGrad.addColorStop(0, `rgba(20, 16, 30, ${alpha.toFixed(3)})`);
    topGrad.addColorStop(0.65, `rgba(20, 16, 30, ${(alpha * 0.55).toFixed(3)})`);
    topGrad.addColorStop(1, 'rgba(20, 16, 30, 0)');
    ctx.fillStyle = topGrad;
    ctx.beginPath();
    ctx.ellipse(tx, 0, rx, ry, 0, 0, Math.PI);
    ctx.fill();

    // Bottom tab dimple
    const botGrad = ctx.createRadialGradient(tx, size, 4, tx, size - 2, rx);
    botGrad.addColorStop(0, `rgba(20, 16, 30, ${alpha.toFixed(3)})`);
    botGrad.addColorStop(0.65, `rgba(20, 16, 30, ${(alpha * 0.55).toFixed(3)})`);
    botGrad.addColorStop(1, 'rgba(20, 16, 30, 0)');
    ctx.fillStyle = botGrad;
    ctx.beginPath();
    ctx.ellipse(tx, size, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDiscSchematic(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  strokeCol: string,
  faintCol: string,
  accentFill: string,
  detailed = true,
): void {
  ctx.save();

  // Subtle lime quadrant highlight slice
  ctx.fillStyle = accentFill;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r * 0.94, -Math.PI * 0.65, -Math.PI * 0.12);
  ctx.closePath();
  ctx.fill();

  // Outer Ø 120.0 mm ring
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = detailed ? 2.5 : 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Inner concentric optical rings
  const ringFracs = [0.93, 0.78, 0.62, 0.44, 0.31, 0.125];
  ringFracs.forEach((f, idx) => {
    ctx.strokeStyle = idx === 4 || idx === 5 ? strokeCol : faintCol;
    ctx.lineWidth = idx === 5 ? 2 : 1.25;
    if (idx === 2) ctx.setLineDash([6, 6]);
    else ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Radial calibration ticks
  const ticks = detailed ? 36 : 12;
  for (let i = 0; i < ticks; i += 1) {
    const a = (i / ticks) * Math.PI * 2;
    const major = i % (detailed ? 9 : 3) === 0;
    const r0 = r * (major ? 0.91 : 0.945);
    const r1 = r;
    ctx.strokeStyle = major ? strokeCol : faintCol;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Orthogonal centerline axes
  ctx.strokeStyle = faintCol;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.12, cy);
  ctx.lineTo(cx + r * 1.12, cy);
  ctx.moveTo(cx, cy - r * 1.12);
  ctx.lineTo(cx, cy + r * 1.12);
  ctx.stroke();

  if (detailed) {
    // Dimension callout line for Ø 120.0 MM
    const dimY = cy + r + 34;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy + r + 14);
    ctx.lineTo(cx - r, dimY + 10);
    ctx.moveTo(cx + r, cy + r + 14);
    ctx.lineTo(cx + r, dimY + 10);
    ctx.moveTo(cx - r, dimY);
    ctx.lineTo(cx + r, dimY);
    ctx.stroke();

    ctx.fillStyle = PAPER_VELLUM;
    ctx.fillRect(cx - 88, dimY - 11, 176, 22);
    ctx.fillStyle = BRAND_PLUM;
    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('Ø 120.0 MM // IEC', cx, dimY + 5);
  }

  ctx.restore();
}

function drawCurvedArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  centerAngle: number,
  letterSpacingRad: number,
  bottomSide = false,
): void {
  if (!text) return;
  ctx.save();
  const totalSpread = (text.length - 1) * letterSpacingRad;
  let angle = bottomSide
    ? centerAngle + totalSpread * 0.5
    : centerAngle - totalSpread * 0.5;
  const step = bottomSide ? -letterSpacingRad : letterSpacingRad;

  for (let i = 0; i < text.length; i += 1) {
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.rotate(angle + (bottomSide ? -Math.PI * 0.5 : Math.PI * 0.5));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text[i], 0, 0);
    ctx.restore();
    angle += step;
  }
  ctx.restore();
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy = 8,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1024×1024 Front Paper Booklet Outer Cover (`120 × 120 mm`, physical matte paper!).
 * - Real cover image: full-bleed center crop + ultra-subtle paper fiber patina,
 *   22 px left fold-crease AO, lip edge AO, and 4 D-shaped retention-tab shadow dimples.
 * - No cover image: museum-grade Swiss Typographic Jacket (#F6F8EC / #554777 / #F0F9C3).
 * Physical paper stays faithful across STUDIO / TWILIGHT / PRISM lighting presets!
 */
export function renderBookletFrontTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  const { code, year } = getCatalogCode(data);
  const title = (data.trackTitle?.trim() || 'TUNICATE').toUpperCase();
  const artist = (data.trackArtist?.trim() || '3DESK AUDIO ARCHIVE').toUpperCase();
  const album = (data.trackAlbum?.trim() || 'OPTICAL SPECIMEN').toUpperCase();
  const count = Math.max(data.tracks.length, 0);

  if (data.coverImage) {
    // Full-bleed authentic album artwork (no borders or pasted corner plates!)
    ctx.fillStyle = PAPER_VELLUM;
    ctx.fillRect(0, 0, S, S);
    drawCoverCenterCrop(ctx, data.coverImage, 0, 0, S, S);
    // Ultra-subtle uncoated paper fiber patina
    applyPaperPatina(ctx, S, S, 0.24);
  } else {
    // Museum-grade Swiss Typographic Jacket
    ctx.fillStyle = PAPER_VELLUM;
    ctx.fillRect(0, 0, S, S);
    drawDraftingGrid(ctx, S, S, 24, 'rgba(85, 71, 119, 0.08)');
    applyPaperPatina(ctx, S, S, 0.20);

    // Outer technical frame border
    ctx.strokeStyle = 'rgba(85, 71, 119, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 52, S - 104, S - 104);

    // Bold upper #554777 masthead band
    ctx.fillStyle = BRAND_PLUM;
    ctx.fillRect(52, 52, S - 104, 214);

    // #F0F9C3 catalog badge inside masthead
    ctx.fillStyle = ACCENT_LIME;
    ctx.fillRect(84, 80, 128, 32);
    ctx.fillStyle = INK_PRIMARY;
    ctx.font = `700 16px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(code, 148, 102);

    ctx.fillStyle = 'rgba(240, 249, 195, 0.86)';
    ctx.font = `600 15px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(`DIGITAL AUDIO · ${year}`, S - 84, 101);

    // Giant Swiss display title
    ctx.fillStyle = ACCENT_LIME;
    ctx.textAlign = 'left';
    ctx.font = `800 66px ${FONT_SANS}`;
    const lines = wrapLines(ctx, title, S - 172, 2);
    if (lines.length === 1) {
      ctx.fillText(lines[0], 84, 200);
    } else {
      ctx.font = `800 50px ${FONT_SANS}`;
      ctx.fillText(lines[0], 84, 174);
      ctx.fillText(lines[1], 84, 228);
    }

    // Artist & album hairline sub-band
    ctx.fillStyle = BRAND_PLUM;
    ctx.fillRect(52, 294, S - 104, 2);
    ctx.fillStyle = INK_PRIMARY;
    ctx.font = `700 19px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, artist, 520), 84, 330);
    ctx.fillStyle = INK_MUTED;
    ctx.font = `600 16px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, album, 300), S - 84, 329);
    ctx.fillStyle = 'rgba(85, 71, 119, 0.25)';
    ctx.fillRect(52, 348, S - 104, 1.5);

    // Registration crosshairs
    drawCrosshair(ctx, 84, 384, 9, BRAND_PLUM);
    drawCrosshair(ctx, S - 84, 384, 9, BRAND_PLUM);
    drawCrosshair(ctx, 84, 816, 9, BRAND_PLUM);
    drawCrosshair(ctx, S - 84, 816, 9, BRAND_PLUM);

    // Centered Ø 120 mm architectural disc schematic
    drawDiscSchematic(
      ctx,
      S * 0.5,
      582,
      192,
      'rgba(85, 71, 119, 0.72)',
      'rgba(85, 71, 119, 0.28)',
      'rgba(240, 249, 195, 0.58)',
      true,
    );

    // Stereo PCM technical footer
    ctx.fillStyle = BRAND_PLUM;
    ctx.fillRect(52, 858, S - 104, 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = INK_PRIMARY;
    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.fillText('COMPACT DISC DIGITAL AUDIO', 84, 898);
    ctx.fillStyle = INK_MUTED;
    ctx.font = `600 14px ${FONT_MONO}`;
    ctx.fillText(
      `STEREO · 44.1 KHZ / 16-BIT PCM · ${String(Math.max(count, 1)).padStart(2, '0')} TRK`,
      84,
      926,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = BRAND_PLUM;
    ctx.font = `700 15px ${FONT_MONO}`;
    ctx.fillText('TUNICATE PRESS', S - 84, 898);
    ctx.fillStyle = INK_MUTED;
    ctx.font = `600 14px ${FONT_MONO}`;
    ctx.fillText(`DWG // ${code}-JKT`, S - 84, 926);
  }

  // Authentic physical fold-crease AO along left booklet edge (22 px)
  const leftCrease = ctx.createLinearGradient(0, 0, 26, 0);
  leftCrease.addColorStop(0.0, 'rgba(20, 16, 30, 0.24)');
  leftCrease.addColorStop(0.35, 'rgba(20, 16, 30, 0.08)');
  leftCrease.addColorStop(0.55, 'rgba(255, 252, 244, 0.08)');
  leftCrease.addColorStop(1.0, 'rgba(20, 16, 30, 0)');
  ctx.fillStyle = leftCrease;
  ctx.fillRect(0, 0, 26, S);

  // Subtle top & bottom lip AO gradients
  const topAO = ctx.createLinearGradient(0, 0, 0, 14);
  topAO.addColorStop(0, 'rgba(18, 15, 28, 0.16)');
  topAO.addColorStop(1, 'rgba(18, 15, 28, 0)');
  ctx.fillStyle = topAO;
  ctx.fillRect(0, 0, S, 14);

  const botAO = ctx.createLinearGradient(0, S, 0, S - 14);
  botAO.addColorStop(0, 'rgba(18, 15, 28, 0.16)');
  botAO.addColorStop(1, 'rgba(18, 15, 28, 0)');
  ctx.fillStyle = botAO;
  ctx.fillRect(0, S - 14, S, 14);

  const rightAO = ctx.createLinearGradient(S, 0, S - 10, 0);
  rightAO.addColorStop(0, 'rgba(18, 15, 28, 0.10)');
  rightAO.addColorStop(1, 'rgba(18, 15, 28, 0)');
  ctx.fillStyle = rightAO;
  ctx.fillRect(S - 10, 0, 10, S);

  // Delicate D-shaped shadow dimples at the 4 retention-tab positions
  drawRetentionTabDimples(ctx, S, 0.15);

  return finalizeTexture(c, 8);
}

/**
 * 1024×1024 Inner Booklet Tracklist & Liner Notes Page (`120 × 120 mm`, facing viewer when opened!).
 * Keeps 36 px safe top/bottom margins so the 4 half-moon tabs never obscure typography.
 */
export function renderBookletInnerTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  const { code, year } = getCatalogCode(data);
  const count = data.tracks.length;
  const title = (data.trackTitle?.trim() || 'TUNICATE ARCHIVE').toUpperCase();
  const artist = data.trackArtist?.trim() || 'Tunicate Ensemble';
  const album = data.trackAlbum?.trim() || 'Depth Studies';
  const badge = (data.trackBadge?.trim() || '44.1KHZ · 16-BIT PCM · LOSSLESS').toUpperCase();

  ctx.fillStyle = PAPER_VELLUM;
  ctx.fillRect(0, 0, S, S);
  drawDraftingGrid(ctx, S, S, 24, 'rgba(85, 71, 119, 0.065)');
  applyPaperPatina(ctx, S, S, 0.22);

  // Safe inner margins: 56 px left/right, 44 px top/bottom (clears 4 half-moon tabs!)
  const padX = 56;
  const contentW = S - padX * 2;

  // Masthead bar (y = 54..92)
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(padX, 54, 118, 34);
  ctx.fillStyle = ACCENT_LIME;
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(code, padX + 59, 77);

  ctx.fillStyle = INK_MUTED;
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText('COMPACT DISC // DIGITAL AUDIO', S - padX, 76);

  // Rule
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(padX, 106, contentW, 2);

  // Track title & count
  ctx.fillStyle = INK_PRIMARY;
  ctx.textAlign = 'left';
  ctx.font = `700 38px ${FONT_SANS}`;
  ctx.fillText(truncateText(ctx, title, contentW - 180), padX, 158);

  const trackCountText = `${String(Math.max(count, 1)).padStart(2, '0')} ${
    count === 1 ? 'TRACK' : 'TRACKS'
  }`;
  ctx.fillStyle = ACCENT_LIME;
  ctx.fillRect(S - padX - 138, 128, 138, 32);
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(S - padX - 138, 128, 138, 32);
  ctx.fillStyle = INK_PRIMARY;
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(trackCountText, S - padX - 69, 149);

  // Artist / Album / Year subtitle
  ctx.fillStyle = INK_MUTED;
  ctx.textAlign = 'left';
  ctx.font = `600 17px ${FONT_MONO}`;
  ctx.fillText(
    truncateText(ctx, `${artist}  —  ${album} (${year})`, contentW),
    padX,
    196,
  );

  // Rule below header
  ctx.fillStyle = 'rgba(85, 71, 119, 0.45)';
  ctx.fillRect(padX, 220, contentW, 1.5);

  // 2-Column Swiss Tabular Tracklist (max 16 rows: 8 per column)
  const displayTracks =
    count > 0
      ? data.tracks.slice(0, 16).map((t) => ({
          num: String(t.index + 1).padStart(2, '0'),
          title: t.title,
          dur: formatShortTime(t.duration),
          active: t.isCurrent,
        }))
      : [
          { num: '01', title: 'Tidepool Signals', dur: '00:24', active: true },
          { num: '02', title: 'Drop MP3 / FLAC / WAV', dur: '--:--', active: false },
          { num: '03', title: 'Embedded Booklet Artwork', dur: '--:--', active: false },
          { num: '04', title: 'Synced .LRC Timecode', dur: '--:--', active: false },
          { num: '05', title: 'Optical Diffraction Study', dur: '--:--', active: false },
          { num: '06', title: 'GPPS Jewel Case Edition', dur: '--:--', active: false },
        ];

  const half = Math.ceil(displayTracks.length / 2);
  const leftCol = displayTracks.slice(0, half);
  const rightCol = displayTracks.slice(half);
  const colW = (contentW - 44) * 0.5;
  const rowStartY = 266;
  const rowPitch = 52;

  const drawCol = (items: typeof displayTracks, startX: number) => {
    items.forEach((item, i) => {
      const y = rowStartY + i * rowPitch;
      if (item.active) {
        ctx.fillStyle = ACCENT_LIME;
        ctx.fillRect(startX - 4, y - 28, colW + 8, 40);
        ctx.fillStyle = BRAND_PLUM;
        ctx.fillRect(startX - 4, y - 28, 4, 40);
      } else {
        ctx.fillStyle = 'rgba(85, 71, 119, 0.12)';
        ctx.fillRect(startX, y + 12, colW, 1);
      }

      ctx.textAlign = 'left';
      ctx.font = `700 15px ${FONT_MONO}`;
      ctx.fillStyle = item.active ? BRAND_PLUM : INK_MUTED;
      ctx.fillText(item.num, startX + 8, y - 2);

      ctx.font = item.active ? `700 17px ${FONT_SANS}` : `500 16px ${FONT_SANS}`;
      ctx.fillStyle = INK_PRIMARY;
      ctx.fillText(truncateText(ctx, item.title, colW - 122), startX + 46, y - 2);

      ctx.textAlign = 'right';
      ctx.font = `600 14px ${FONT_MONO}`;
      ctx.fillStyle = item.active ? BRAND_PLUM : INK_MUTED;
      ctx.fillText(item.dur, startX + colW - 8, y - 2);
    });
  };

  drawCol(leftCol, padX);
  drawCol(rightCol, padX + colW + 44);

  // Center column hairline
  ctx.fillStyle = 'rgba(85, 71, 119, 0.24)';
  ctx.fillRect(S * 0.5 - 0.5, 238, 1, 456);

  // Liner notes / mastering spec section divider
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(padX, 716, contentW, 1.5);

  // Left: Liner Notes & Mastering Spec
  ctx.textAlign = 'left';
  ctx.fillStyle = BRAND_PLUM;
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillText('LINER NOTES // MASTERING SPEC', padX, 750);

  ctx.fillStyle = INK_PRIMARY;
  ctx.font = `500 18px ${FONT_SANS}`;
  const noteText =
    count > 0
      ? `Archival optical pressing cataloged for the Tunicate TNC-01 tabletop compact disc transport. Recorded in full stereo dynamic range and housed in an IEC 60908 clear GPPS jewel case with uncoated cotton vellum print.`
      : `Insert local audio files (MP3, FLAC, WAV, OGG) and optional .LRC timecode sheets to populate live booklet typography, cover silkscreen, and radial diffraction metadata.`;
  const noteLines = wrapLines(ctx, noteText, 680, 4);
  noteLines.forEach((line, i) => {
    ctx.fillText(line, padX, 788 + i * 28);
  });

  ctx.fillStyle = INK_MUTED;
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillText(`FORMAT: ${truncateText(ctx, badge, 660)}`, padX, 908);

  // Right: Mini monochrome plate (148×148 px)
  const plateSize = 148;
  const plateX = S - padX - plateSize;
  const plateY = 740;
  ctx.fillStyle = PAPER_BRIGHT;
  ctx.fillRect(plateX - 4, plateY - 4, plateSize + 8, plateSize + 28);
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(plateX - 4, plateY - 4, plateSize + 8, plateSize + 28);

  if (data.coverImage) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(plateX, plateY, plateSize, plateSize);
    ctx.clip();
    ctx.filter = 'grayscale(100%) contrast(1.06)';
    drawCoverCenterCrop(ctx, data.coverImage, plateX, plateY, plateSize, plateSize);
    ctx.filter = 'none';
    ctx.restore();
  } else {
    ctx.fillStyle = PAPER_TRAY;
    ctx.fillRect(plateX, plateY, plateSize, plateSize);
    drawDiscSchematic(
      ctx,
      plateX + plateSize * 0.5,
      plateY + plateSize * 0.5,
      54,
      'rgba(85, 71, 119, 0.72)',
      'rgba(85, 71, 119, 0.28)',
      'rgba(240, 249, 195, 0.65)',
      false,
    );
  }
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.36)';
  ctx.lineWidth = 1;
  ctx.strokeRect(plateX, plateY, plateSize, plateSize);

  ctx.fillStyle = BRAND_PLUM;
  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('FIG.02 // PLATE', plateX + 2, plateY + plateSize + 16);

  // Colophon footer
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(padX, 944, contentW, 1.5);
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = INK_MUTED;
  ctx.textAlign = 'left';
  ctx.fillText(`DWG // ${code}-BKLT-B`, padX, 972);
  ctx.textAlign = 'right';
  ctx.fillText('3DESK · TUNICATE PRESS', S - padX, 972);

  // Right-edge saddle-stitch fold shadow (when lid swings open left, inner page crease is on viewer's right!)
  const rightFold = ctx.createLinearGradient(S, 0, S - 28, 0);
  rightFold.addColorStop(0.0, 'rgba(20, 16, 30, 0.24)');
  rightFold.addColorStop(0.45, 'rgba(20, 16, 30, 0.08)');
  rightFold.addColorStop(1.0, 'rgba(20, 16, 30, 0)');
  ctx.fillStyle = rightFold;
  ctx.fillRect(S - 28, 0, 28, S);

  // Subtle retention-tab dimples along top/bottom safe margins
  drawRetentionTabDimples(ctx, S, 0.14);

  return finalizeTexture(c, 8);
}

/**
 * 256×140 Compact matte paper catalog barcode / archival sticker mounted on the outer
 * top-right glass of the front lid (only graphic allowed outside the GPPS lid!).
 */
export function renderHypeStickerTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const W = 256;
  const H = 140;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const { code, year } = getCatalogCode(data);
  const seed = `${data.trackTitle || 'TNC'}:${data.trackArtist || ''}:${year}`;
  const bars = buildBarcodePattern(seed);

  ctx.fillStyle = PAPER_BRIGHT;
  ctx.fillRect(0, 0, W, H);
  applyPaperPatina(ctx, W, H, 0.16);

  // 1 px plum hairline border (crisp at 2×)
  ctx.strokeStyle = BRAND_PLUM;
  ctx.lineWidth = 2;
  ctx.strokeRect(5, 5, W - 10, H - 10);

  // Top micro header band
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(5, 5, W - 10, 24);
  ctx.fillStyle = ACCENT_LIME;
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText('ARCHIVE PRESS', 14, 21);
  ctx.textAlign = 'right';
  ctx.fillText('44.1KHZ', W - 14, 21);

  // Deterministic barcode bars
  ctx.fillStyle = '#181524';
  let curX = 18;
  for (let i = 0; i < bars.length && curX < W - 18; i += 1) {
    const bw = bars[i];
    if (i % 2 === 0) {
      ctx.fillRect(curX, 38, bw, 62);
    }
    curX += bw + 2.2;
  }

  // Footer catalog line
  ctx.fillStyle = INK_PRIMARY;
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${code} · ${year}`, W * 0.5, 122);

  return finalizeTexture(c, 8);
}

/**
 * 1024×880 Authentic CD Jewel Case Outer `-Z` Back Cover U-Card (`138 × 118 mm`).
 */
export function renderRearBackCoverTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const W = 1024;
  const H = 880;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const { code, year } = getCatalogCode(data);
  const title = (data.trackTitle?.trim() || 'TUNICATE ARCHIVE').toUpperCase();
  const artist = (data.trackArtist?.trim() || '3DESK AUDIO').toUpperCase();
  const album = (data.trackAlbum?.trim() || 'DEPTH STUDIES').toUpperCase();
  const count = data.tracks.length;

  ctx.fillStyle = PAPER_VELLUM;
  ctx.fillRect(0, 0, W, H);
  drawDraftingGrid(ctx, W, H, 32, 'rgba(85, 71, 119, 0.06)');
  applyPaperPatina(ctx, W, H, 0.22);

  // Left & right folded spine edge bands
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(0, 0, 18, H);
  ctx.fillRect(W - 18, 0, 18, H);
  ctx.fillStyle = ACCENT_LIME;
  ctx.fillRect(18, 0, 5, H);
  ctx.fillRect(W - 23, 0, 5, H);

  // Subtle crease shadows along spine folds
  const leftCrease = ctx.createLinearGradient(23, 0, 44, 0);
  leftCrease.addColorStop(0, 'rgba(20, 16, 30, 0.16)');
  leftCrease.addColorStop(1, 'rgba(20, 16, 30, 0)');
  ctx.fillStyle = leftCrease;
  ctx.fillRect(23, 0, 21, H);

  const rightCrease = ctx.createLinearGradient(W - 23, 0, W - 44, 0);
  rightCrease.addColorStop(0, 'rgba(20, 16, 30, 0.16)');
  rightCrease.addColorStop(1, 'rgba(20, 16, 30, 0)');
  ctx.fillStyle = rightCrease;
  ctx.fillRect(W - 44, 0, 21, H);

  const padX = 68;
  const contentW = W - padX * 2;

  // Header
  ctx.fillStyle = INK_PRIMARY;
  ctx.textAlign = 'left';
  ctx.font = `700 42px ${FONT_SANS}`;
  ctx.fillText(truncateText(ctx, album, contentW - 210), padX, 98);

  ctx.fillStyle = BRAND_PLUM;
  ctx.font = `600 20px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, `${artist}  //  ${title}`, contentW - 210), padX, 134);

  // Right catalog badge
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(W - padX - 180, 62, 180, 40);
  ctx.fillStyle = ACCENT_LIME;
  ctx.font = `700 17px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${code} · ${year}`, W - padX - 90, 88);

  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(padX, 162, contentW, 2);

  // Tracklist
  const displayTracks =
    count > 0
      ? data.tracks.slice(0, 20).map((t) => ({
          num: String(t.index + 1).padStart(2, '0'),
          title: t.title,
          dur: formatShortTime(t.duration),
          active: t.isCurrent,
        }))
      : [
          { num: '01', title: 'Tidepool Signals', dur: '00:24', active: true },
          { num: '02', title: 'Harbor Glass', dur: '--:--', active: false },
          { num: '03', title: 'Submerged Meridian', dur: '--:--', active: false },
          { num: '04', title: 'Optical Calibration', dur: '--:--', active: false },
          { num: '05', title: 'Low Tide Telemetry', dur: '--:--', active: false },
        ];

  const useTwoCols = displayTracks.length > 10;
  const colCount = useTwoCols ? 2 : 1;
  const colGap = 44;
  const colW = useTwoCols ? (contentW - colGap) * 0.5 : contentW;
  const rowsPerCol = Math.ceil(displayTracks.length / colCount);
  const startY = 216;
  const pitch = Math.min(46, Math.floor(456 / Math.max(rowsPerCol, 1)));

  for (let col = 0; col < colCount; col += 1) {
    const startX = padX + col * (colW + colGap);
    const items = displayTracks.slice(col * rowsPerCol, (col + 1) * rowsPerCol);
    items.forEach((item, i) => {
      const y = startY + i * pitch;
      if (item.active) {
        ctx.fillStyle = ACCENT_LIME;
        ctx.fillRect(startX - 4, y - 24, colW + 8, Math.max(30, pitch - 6));
        ctx.fillStyle = BRAND_PLUM;
        ctx.fillRect(startX - 4, y - 24, 4, Math.max(30, pitch - 6));
      } else {
        ctx.fillStyle = 'rgba(85, 71, 119, 0.12)';
        ctx.fillRect(startX, y + 10, colW, 1);
      }

      ctx.textAlign = 'left';
      ctx.font = `700 16px ${FONT_MONO}`;
      ctx.fillStyle = item.active ? BRAND_PLUM : INK_MUTED;
      ctx.fillText(item.num, startX + 8, y);

      ctx.font = item.active ? `700 18px ${FONT_SANS}` : `500 17px ${FONT_SANS}`;
      ctx.fillStyle = INK_PRIMARY;
      ctx.fillText(truncateText(ctx, item.title, colW - 128), startX + 48, y);

      ctx.textAlign = 'right';
      ctx.font = `600 15px ${FONT_MONO}`;
      ctx.fillStyle = item.active ? BRAND_PLUM : INK_MUTED;
      ctx.fillText(item.dur, startX + colW - 8, y);
    });
  }

  // Bottom strip divider
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(padX, 690, contentW, 2);

  // Bottom-left UPC / Archival Barcode box
  const bx = padX;
  const by = 716;
  const bw = 224;
  const bh = 104;
  ctx.fillStyle = PAPER_BRIGHT;
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = BRAND_PLUM;
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, by, bw, bh);

  const bars = buildBarcodePattern(`${album}:${artist}:${year}:${count}`);
  ctx.fillStyle = '#181524';
  let curX = bx + 14;
  for (let i = 0; i < bars.length && curX < bx + bw - 14; i += 1) {
    const w = bars[i];
    if (i % 2 === 0) ctx.fillRect(curX, by + 12, w, 58);
    curX += w + 2;
  }
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(`0 0${code.replace(/\D/g, '').padStart(3, '0')} ${year} 1`, bx + bw * 0.5, by + bh - 12);

  // Center COMPACT DISC DIGITAL AUDIO framed box emblem
  const ex = 408;
  const ey = 728;
  const ew = 228;
  const eh = 56;
  ctx.strokeStyle = BRAND_PLUM;
  ctx.lineWidth = 2;
  ctx.strokeRect(ex, ey, ew, eh);
  ctx.fillStyle = BRAND_PLUM;
  ctx.font = `800 18px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('COMPACT DISC', ex + ew * 0.5, ey + 27);
  ctx.fillStyle = INK_MUTED;
  ctx.font = `700 12px ${FONT_MONO}`;
  ctx.fillText('DIGITAL AUDIO', ex + ew * 0.5, ey + 46);
  ctx.fillStyle = INK_MUTED;
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillText('44.1KHZ / 16-BIT PCM · STEREO', ex + ew * 0.5, ey + eh + 24);

  // Bottom-right copyright & drawing code
  ctx.textAlign = 'right';
  ctx.fillStyle = INK_PRIMARY;
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillText(`© ${year} TUNICATE PRESS`, W - padX, 756);
  ctx.fillStyle = INK_MUTED;
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillText('IEC 60908 STANDARD', W - padX, 782);
  ctx.fillText(`DWG // ${code}-REAR`, W - padX, 808);

  return finalizeTexture(c, 8);
}

/**
 * 1024×880 Inside Rear Tray Art (`+Z` face behind clear molded disc tray & 12-petal rosette).
 * Includes left 90 px `#554777`/`#F0F9C3` vertical spine return strip visible through 18 prism ribs!
 */
export function renderRearInsideTrayTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const W = 1024;
  const H = 880;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const { code, year } = getCatalogCode(data);
  const title = (data.trackTitle?.trim() || 'TUNICATE ARCHIVE').toUpperCase();
  const artist = (data.trackArtist?.trim() || '3DESK AUDIO').toUpperCase();

  // Warm uncoated tray paper stock
  ctx.fillStyle = PAPER_TRAY;
  ctx.fillRect(0, 0, W, H);
  drawDraftingGrid(ctx, W, H, 32, 'rgba(85, 71, 119, 0.08)');
  applyPaperPatina(ctx, W, H, 0.20);

  // Left 90 px vertical spine return strip (visible straight through 18 clear prism ribs!)
  const spineW = 90;
  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(0, 0, spineW, H);
  ctx.fillStyle = ACCENT_LIME;
  ctx.fillRect(spineW - 6, 0, 6, H);

  ctx.save();
  ctx.translate(42, H * 0.5);
  ctx.rotate(-Math.PI * 0.5);
  ctx.fillStyle = ACCENT_LIME;
  ctx.font = `700 21px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    truncateText(ctx, `${code} · ${year}  //  ${title}  —  ${artist}`, H - 108),
    0,
    7,
  );
  ctx.restore();

  // Subtle shadow edge beside left spine channel
  const spineAO = ctx.createLinearGradient(spineW, 0, spineW + 26, 0);
  spineAO.addColorStop(0, 'rgba(20, 16, 30, 0.18)');
  spineAO.addColorStop(1, 'rgba(20, 16, 30, 0)');
  ctx.fillStyle = spineAO;
  ctx.fillRect(spineW, 0, 26, H);

  // Main circular Ø 120.0 MM archival disc bay (cx = 564, cy = 440 matches DISC_CX = +0.068!)
  const cx = 564;
  const cy = 440;
  const trayR = 440;

  const wellGrad = ctx.createRadialGradient(cx, cy, trayR * 0.12, cx, cy, trayR * 1.02);
  wellGrad.addColorStop(0.0, 'rgba(85, 71, 119, 0.04)');
  wellGrad.addColorStop(0.82, 'rgba(85, 71, 119, 0.07)');
  wellGrad.addColorStop(0.96, 'rgba(44, 35, 66, 0.16)');
  wellGrad.addColorStop(1.0, 'rgba(44, 35, 66, 0)');
  ctx.fillStyle = wellGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, trayR * 1.02, 0, Math.PI * 2);
  ctx.fill();

  // Soft 16% cover art wash inside circular bay
  if (data.coverImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, trayR * 0.90, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = 0.16;
    drawCoverCenterCrop(
      ctx,
      data.coverImage,
      cx - trayR,
      cy - trayR,
      trayR * 2,
      trayR * 2,
    );
    ctx.restore();
  }

  // Concentric precision calibration rings
  const lineCol = 'rgba(85, 71, 119, 0.44)';
  const faintCol = 'rgba(85, 71, 119, 0.22)';

  ctx.strokeStyle = lineCol;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, trayR * 0.96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = faintCol;
  ctx.setLineDash([7, 8]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, trayR * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = lineCol;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, trayR * 0.32, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle ambient-occlusion dimple under the 12-petal molded PS rosette hub
  const hubAO = ctx.createRadialGradient(cx, cy, 18, cx, cy, 86);
  hubAO.addColorStop(0.0, 'rgba(32, 26, 48, 0.24)');
  hubAO.addColorStop(0.68, 'rgba(32, 26, 48, 0.12)');
  hubAO.addColorStop(1.0, 'rgba(32, 26, 48, 0)');
  ctx.fillStyle = hubAO;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.fill();

  // 36 vernier calibration ticks
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    const major = i % 9 === 0;
    const r0 = trayR * (major ? 0.90 : 0.93);
    const r1 = trayR * 0.96;
    ctx.strokeStyle = major ? lineCol : faintCol;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Subtle registration crosshairs around bay corners
  drawCrosshair(ctx, 134, 48, 8, lineCol);
  drawCrosshair(ctx, 134, H - 48, 8, lineCol);

  // Archival bay callouts (especially visible when CD is in deck in DUO mode!)
  ctx.fillStyle = 'rgba(85, 71, 119, 0.78)';
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText('DISC BAY // Ø 120.0 MM', cx, cy - trayR * 0.45);

  ctx.fillStyle = 'rgba(44, 35, 66, 0.66)';
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillText('TUNICATE ARCHIVE · REMOVE TO PLAY', cx, cy + trayR * 0.49);

  // Registration swatches at top-right & bottom-right corners
  ctx.fillStyle = ACCENT_LIME;
  ctx.fillRect(W - 84, 24, 58, 18);
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.48)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(W - 84, 24, 58, 18);

  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(W - 84, H - 42, 58, 18);

  return finalizeTexture(c, 8);
}

/**
 * 1024×64 Folded U-Card Side Spine Strip mapped cleanly to -X & +X edges (`118 × 6.4 mm`).
 */
export function renderSpineStripTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const W = 1024;
  const H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const { code, year } = getCatalogCode(data);
  const artist = (data.trackArtist?.trim() || 'TUNICATE ENSEMBLE').toUpperCase();
  const album = (data.trackAlbum?.trim() || data.trackTitle?.trim() || 'DEPTH STUDIES').toUpperCase();

  ctx.fillStyle = BRAND_PLUM;
  ctx.fillRect(0, 0, W, H);
  // Crisp 6 px #F0F9C3 accent edge along rear spine fold
  ctx.fillStyle = ACCENT_LIME;
  ctx.fillRect(0, 0, W, 6);

  // Left catalog code
  ctx.fillStyle = ACCENT_LIME;
  ctx.font = `700 25px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 32, 36);

  // Center ARTIST — ALBUM
  ctx.fillStyle = PAPER_VELLUM;
  ctx.font = `700 27px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(truncateText(ctx, `${artist}  —  ${album}`, 640), W * 0.5, 36);

  // Right year
  ctx.fillStyle = ACCENT_LIME;
  ctx.font = `700 24px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(year, W - 32, 36);

  return finalizeTexture(c, 8);
}

/**
 * 1024×1024 CD Top Label Silkscreen Texture (`r = 0.600 → 512 px` mapping!).
 * Clipped cleanly to label annulus `r ∈ [192, 495 px]`, leaving center hole,
 * clamping ring, and bare silver mirror rings completely open/transparent!
 */
export function renderDiscLabelTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  const cx = S * 0.5;
  const cy = S * 0.5;
  const innerR = 192;
  const outerR = 495;

  const { code, year } = getCatalogCode(data);
  const title = (data.trackTitle?.trim() || 'TUNICATE').toUpperCase();
  const artist = (data.trackArtist?.trim() || '3DESK AUDIO').toUpperCase();
  const album = (data.trackAlbum?.trim() || 'DEPTH STUDIES').toUpperCase();
  const arcMeta = `${code} · 44.1KHZ DIGITAL AUDIO · TUNICATE PRESS`;

  if (data.coverImage) {
    // Opaque 0.96 flood-coat silkscreen cover art clipped strictly to annulus [192, 495]
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.clip('evenodd');

    ctx.fillStyle = PAPER_VELLUM;
    ctx.fillRect(0, 0, S, S);
    ctx.globalAlpha = 0.96;
    drawCoverCenterCrop(
      ctx,
      data.coverImage,
      cx - outerR,
      cy - outerR,
      outerR * 2,
      outerR * 2,
    );
    ctx.globalAlpha = 1.0;

    // Subtle bottom arc scrim so curved outer metadata remains legible over bright covers
    const scrim = ctx.createRadialGradient(cx, cy, 438, cx, cy, outerR);
    scrim.addColorStop(0, 'rgba(20, 16, 30, 0)');
    scrim.addColorStop(1, 'rgba(20, 16, 30, 0.58)');
    ctx.fillStyle = scrim;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp inner/outer fine rules
    ctx.strokeStyle = 'rgba(246, 248, 236, 0.92)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR + 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(246, 248, 236, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 2, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle curved arc metadata along bottom rim
    ctx.fillStyle = 'rgba(246, 248, 236, 0.94)';
    ctx.font = `700 15px ${FONT_MONO}`;
    drawCurvedArcText(ctx, arcMeta, cx, cy, 470, Math.PI * 0.5, 0.031, true);
  } else {
    // Dieter Rams / Deutsche Grammophon modernist Swiss disc label
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.clip('evenodd');

    // Cream upper silkscreen leaving lower arc window bare metallic silver!
    ctx.fillStyle = PAPER_VELLUM;
    ctx.fillRect(0, 0, S, cy + 210);

    // Subtle plum drafting accent arc inside upper cream field
    ctx.strokeStyle = 'rgba(85, 71, 119, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 352, Math.PI, Math.PI * 2);
    ctx.stroke();

    // #F0F9C3 spec badge pill above title bar (clears top curved arc text & title bar!)
    ctx.fillStyle = ACCENT_LIME;
    ctx.fillRect(cx - 102, 120, 204, 34);
    ctx.strokeStyle = BRAND_PLUM;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 102, 120, 204, 34);
    ctx.fillStyle = INK_PRIMARY;
    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('COMPACT DISC', cx, 142);

    // Bold #554777 horizontal title bar across upper label
    ctx.fillStyle = BRAND_PLUM;
    ctx.fillRect(0, 182, S, 74);

    ctx.fillStyle = PAPER_VELLUM;
    ctx.font = `800 34px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(truncateText(ctx, title, 560), cx, 230);

    // Artist / album line cleanly above the inner hole (hole top is y = 320!)
    ctx.textAlign = 'center';
    ctx.fillStyle = INK_MUTED;
    ctx.font = `600 17px ${FONT_MONO}`;
    ctx.fillText(truncateText(ctx, `${artist}  //  ${album}`, 500), cx, 290);

    // Large bold catalog index & metadata flanking center spindle bore
    ctx.fillStyle = INK_PRIMARY;
    ctx.font = `800 30px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(code, 98, cy + 6);

    ctx.textAlign = 'right';
    ctx.fillStyle = BRAND_PLUM;
    ctx.font = `700 22px ${FONT_MONO}`;
    ctx.fillText(year, S - 98, cy - 8);
    ctx.fillStyle = INK_MUTED;
    ctx.font = `600 14px ${FONT_MONO}`;
    ctx.fillText('STEREO · PCM', S - 98, cy + 16);

    // Fine divider rule bounding bare metallic lower crescent window
    ctx.fillStyle = BRAND_PLUM;
    ctx.fillRect(0, cy + 206, S, 4);

    ctx.restore();

    // Crisp inner/outer fine rules
    ctx.strokeStyle = BRAND_PLUM;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR + 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(85, 71, 119, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 2, 0, Math.PI * 2);
    ctx.stroke();

    // Bottom curved arc legend in dark ink sitting crisp on cream/bare rim
    ctx.fillStyle = BRAND_PLUM;
    ctx.font = `700 15px ${FONT_MONO}`;
    drawCurvedArcText(ctx, arcMeta, cx, cy, 468, Math.PI * 1.5, 0.031, false);
  }

  return finalizeTexture(c, 8);
}

/** Legacy alias so any existing import remains valid. */
export const renderDiscPrintTexture = renderDiscLabelTexture;

/**
 * 512×40 Crisp low-contrast monospace chamfer legend integrated onto the front edge
 * of the 5.8 mm Swiss architectural drafting slab in CASE mode.
 */
export function renderSlabChamferPlateTexture(
  title?: string,
  artist?: string,
  badge?: string,
  lightTheme = false,
): THREE.CanvasTexture {
  const W = 512;
  const H = 40;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  if (lightTheme) {
    ctx.fillStyle = '#e7e8dc';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(85, 71, 119, 0.55)';
    ctx.fillRect(0, 0, W, 2);
    ctx.fillRect(0, H - 2, W, 2);
  } else {
    ctx.fillStyle = '#1b202e';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(240, 249, 195, 0.45)';
    ctx.fillRect(0, 0, W, 1.5);
    ctx.fillStyle = 'rgba(240, 249, 195, 0.22)';
    ctx.fillRect(0, H - 1.5, W, 1.5);
  }

  const label = (title?.trim() || 'TUNICATE ARCHIVE').toUpperCase();
  const maker = (artist?.trim() || '3DESK').toUpperCase();
  const spec = (badge?.trim() || 'TNC-01').toUpperCase();
  const text = `${spec}  ·  ${label}  //  ${maker}`;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 15px ${FONT_MONO}`;
  ctx.fillStyle = lightTheme
    ? 'rgba(44, 35, 66, 0.80)'
    : 'rgba(232, 239, 250, 0.80)';
  ctx.fillText(truncateText(ctx, text, W - 28), W * 0.5, H * 0.5 + 1);

  return finalizeTexture(c, 8);
}
