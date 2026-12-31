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

function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
}

/**
 * Generates high-resolution 1024x1024 Swiss Rationalist / Engineering-Grid UV silkscreen
 * maps printed onto the clear PMMA acrylic jewel case front lid:
 * - Matte archival paper barcode label (top-left)
 * - Framed specimen real album artwork plate (top-right)
 * - Precision architectural horizontal structural rules, registration fiducials & spec strip
 * - Clean 2-column Swiss tabular tracklist with Tunicate #554777 / #F0F9C3 active marker
 * (Eliminates dated cartoon bezier waves for crisp Dieter Rams / Swiss editorial clarity!)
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
  rctx.fillStyle = '#303030';
  rctx.fillRect(0, 0, S, S);
  mctx.fillStyle = '#000000';
  mctx.fillRect(0, 0, S, S);

  const count = data.tracks.length;
  const yearLabel = String(data.trackYear || new Date().getFullYear());
  const mainTitle = (data.trackTitle?.trim() || 'TUNICATE').toUpperCase();
  const mainArtist = data.trackArtist?.trim() || '3DESK AUDIO ARCHIVE';
  const mainAlbum = data.trackAlbum?.trim() || 'OPTICAL SPECIMEN';
  const light = Boolean(data.lightBackdrop);

  const inkPrimary = light
    ? 'rgba(40, 34, 60, 0.92)'
    : 'rgba(248, 250, 255, 0.95)';
  const inkSecondary = light
    ? 'rgba(85, 71, 119, 0.80)'
    : 'rgba(218, 228, 248, 0.80)';
  const inkRule = light
    ? 'rgba(85, 71, 119, 0.44)'
    : 'rgba(232, 240, 255, 0.56)';
  const inkSubtle = light
    ? 'rgba(85, 71, 119, 0.24)'
    : 'rgba(232, 240, 255, 0.24)';

  // 1. Top-Left Matte White Paper Archival Barcode Sticker
  const bx = 54;
  const by = 46;
  const bw = 204;
  const bh = 126;
  ctx.fillStyle = light ? '#fcfdf7' : '#f1f3f6';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = light ? 'rgba(85, 71, 119, 0.45)' : 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, by, bw, bh);

  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(bx, by, bw, bh);

  const seed = `${mainTitle}:${mainArtist}:${count}`;
  const barWidths = buildBarcodePattern(seed);
  ctx.fillStyle = '#181524';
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
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(`TNC-${codeLeft} · ${codeRight}`, bx + bw / 2, by + bh - 10);

  // 2. Top-Right Framed Real Album Artwork Specimen Plate
  if (data.coverImage) {
    const cx = S - 238;
    const cy = 46;
    const cs = 184;

    ctx.save();
    ctx.fillStyle = light ? '#fcfdf7' : 'rgba(248, 250, 255, 0.94)';
    ctx.fillRect(cx - 6, cy - 6, cs + 12, cs + 30);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cs, cs);
    ctx.clip();
    drawCoverCenterCrop(ctx, data.coverImage, cx, cy, cs, cs);
    ctx.restore();

    ctx.strokeStyle = light ? 'rgba(85, 71, 119, 0.42)' : 'rgba(18, 22, 34, 0.30)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 6, cy - 6, cs + 12, cs + 30);
    ctx.strokeRect(cx, cy, cs, cs);

    ctx.fillStyle = '#2c2342';
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      truncateText(ctx, `FIG.01 // ${mainAlbum.toUpperCase()}`, cs - 4),
      cx + 2,
      cy + cs + 16,
    );

    rctx.fillStyle = '#686868';
    rctx.fillRect(cx - 6, cy - 6, cs + 12, cs + 30);
  } else {
    ctx.save();
    ctx.strokeStyle = inkRule;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(S - 242, 46, 188, 66);
    ctx.fillStyle = inkPrimary;
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText('OPTICAL SPECIMEN', S - 64, 72);
    ctx.fillStyle = inkSecondary;
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.fillText('PMMA · Ø 120.0 MM', S - 64, 96);
    ctx.restore();
  }

  // 3. Swiss Rationalist Precision Structural Hairlines & Registration Fiducials
  const ruleY = 602;
  ctx.fillStyle = inkRule;
  ctx.fillRect(54, ruleY, S - 108, 2.5);
  ctx.fillStyle = inkSubtle;
  ctx.fillRect(54, ruleY + 9, S - 108, 1);

  // Subtle metallic silkscreen sheen on the precision rule bars
  mctx.fillStyle = '#c4c4c4';
  mctx.fillRect(54, ruleY, S - 108, 2.5);
  rctx.fillStyle = '#242424';
  rctx.fillRect(54, ruleY, S - 108, 10);

  // Corner & mid-axis registration crosshairs
  drawCrosshair(ctx, 62, 208, 8, inkRule);
  drawCrosshair(ctx, S - 62, 578, 8, inkRule);
  drawCrosshair(ctx, 62, 578, 8, inkRule);

  // Clean micro-metadata above horizontal datum rule
  ctx.font = `700 13px ${FONT_MONO}`;
  ctx.fillStyle = inkSecondary;
  ctx.textAlign = 'left';
  ctx.fillText(`CAT // ${yearLabel} · ${truncateText(ctx, mainArtist.toUpperCase(), 320)}`, 54, ruleY - 12);
  ctx.textAlign = 'right';
  ctx.fillText(
    truncateText(ctx, data.trackBadge || 'DIGITAL AUDIO · 120MM', 320),
    S - 54,
    ruleY - 12,
  );

  // Left vertical Swiss timecode margin column
  ctx.textAlign = 'left';
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillStyle = inkSecondary;
  const durRows =
    count > 0
      ? data.tracks.slice(0, 7).map((t) => formatShortTime(t.duration))
      : ['00:24', '03:45', '04:12', '03:58', '05:20'];
  durRows.forEach((tm, i) => {
    ctx.fillText(tm, 56, 326 + i * 22);
  });

  // 4. Clean Swiss Typographic Masthead + 2-Column Track Index Table
  const countLabel = `${String(Math.max(count, 1)).padStart(2, '0')} ${
    count === 1 ? 'TRACK' : 'TRACKS'
  }`;

  // Accent index badge pill (Tunicate #554777 / #F0F9C3 signature!)
  const badgeW = 132;
  const badgeH = 26;
  ctx.fillStyle = light ? '#554777' : '#f0f9c3';
  ctx.fillRect(54, 628, badgeW, badgeH);
  ctx.fillStyle = light ? '#f0f9c3' : '#2c2342';
  ctx.font = `700 13px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(countLabel, 54 + badgeW / 2, 646);

  // Main Track Title aligned cleanly on Swiss grid
  ctx.fillStyle = inkPrimary;
  ctx.textAlign = 'left';
  ctx.font = `700 24px ${FONT_SANS}`;
  const headerTitle =
    count > 0
      ? truncateText(ctx, mainTitle, S - 260)
      : '3DESK OPTICAL ARCHIVE';
  ctx.fillText(headerTitle, 202, 649);

  // Artist & Album Sub-line
  ctx.fillStyle = inkSecondary;
  ctx.font = `600 13px ${FONT_MONO}`;
  const subLine =
    count > 0
      ? truncateText(ctx, `${mainArtist}  //  ${mainAlbum}`, S - 120)
      : 'DROP LOCAL AUDIO & .LRC FILES FOR LIVE SILKSCREEN';
  ctx.fillText(subLine, 54, 682);

  // Thin table header rule
  ctx.fillStyle = inkSubtle;
  ctx.fillRect(54, 698, S - 108, 1.5);

  const displayTracks: Array<{ num: string; title: string; dur: string; active: boolean }> =
    count > 0
      ? data.tracks.slice(0, 12).map((t) => ({
          num: String(t.index + 1).padStart(2, '0'),
          title: t.title,
          dur: formatShortTime(t.duration),
          active: t.isCurrent,
        }))
      : [
          { num: '01', title: 'Load Demo Track', dur: '00:24', active: true },
          { num: '02', title: 'Drop MP3 / FLAC / WAV', dur: '--:--', active: false },
          { num: '03', title: 'Embedded Cover Silkscreen', dur: '--:--', active: false },
          { num: '04', title: 'Synced .LRC Timecode', dur: '--:--', active: false },
          { num: '05', title: 'IBL Laser Diffraction', dur: '--:--', active: false },
          { num: '06', title: 'PMMA Optical Jewel Case', dur: '--:--', active: false },
        ];

  const half = Math.ceil(displayTracks.length / 2);
  const leftCol = displayTracks.slice(0, half);
  const rightCol = displayTracks.slice(half);

  const rowStartY = 732;
  const rowGap = 32;
  const colW = 438;

  const drawCol = (
    items: typeof displayTracks,
    startX: number,
  ) => {
    items.forEach((item, i) => {
      const y = rowStartY + i * rowGap;
      if (item.active) {
        ctx.fillStyle = light
          ? 'rgba(240, 249, 195, 0.88)'
          : 'rgba(240, 249, 195, 0.16)';
        ctx.fillRect(startX - 4, y - 18, colW + 8, 25);
        ctx.fillStyle = light ? '#554777' : '#f0f9c3';
        ctx.fillRect(startX - 4, y - 18, 3, 25);
      }

      ctx.textAlign = 'left';
      ctx.font = `700 13px ${FONT_MONO}`;
      ctx.fillStyle = item.active
        ? light
          ? '#554777'
          : '#f0f9c3'
        : inkSecondary;
      ctx.fillText(item.num, startX + 4, y);

      ctx.font = item.active ? `700 15px ${FONT_SANS}` : `500 14px ${FONT_SANS}`;
      ctx.fillStyle = item.active
        ? light
          ? '#2c2342'
          : '#f0f9c3'
        : inkPrimary;
      ctx.fillText(truncateText(ctx, item.title, colW - 96), startX + 34, y);

      ctx.textAlign = 'right';
      ctx.font = `600 12px ${FONT_MONO}`;
      ctx.fillStyle = inkSecondary;
      ctx.fillText(item.dur, startX + colW - 4, y);
    });
  };

  drawCol(leftCol, 54);
  drawCol(rightCol, S / 2 + 20);

  // Subtle vertical center divider between columns
  ctx.fillStyle = inkSubtle;
  ctx.fillRect(S / 2 - 1, rowStartY - 20, 1, Math.max(leftCol.length, 1) * rowGap);

  // Bottom architectural footer rule & drawing code
  ctx.fillStyle = inkRule;
  ctx.fillRect(54, 944, S - 108, 1.5);
  ctx.textAlign = 'left';
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillStyle = inkSecondary;
  ctx.fillText('DWG // TNC-CASE-01', 54, 968);
  ctx.textAlign = 'right';
  ctx.fillText('TUNICATE · 3DESK PLAYER', S - 54, 968);

  rctx.fillStyle = '#5a5a5a';
  rctx.fillRect(50, 624, S - 100, 350);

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
 * Generates an archival Swiss Rationalist printed tray inlay card mounted inside the
 * rear cavity of the acrylic jewel case. Gives the standing empty case in DUO mode
 * (when the CD is spinning inside the deck!) authentic tactile museum-edition richness
 * instead of an empty grey slab!
 */
export function renderCaseBackInsertTexture(
  data: ArtworkPrintData,
): THREE.CanvasTexture {
  const Wc = 1024;
  const Hc = 900;
  const c = document.createElement('canvas');
  c.width = Wc;
  c.height = Hc;
  const ctx = c.getContext('2d')!;

  const light = Boolean(data.lightBackdrop);
  const title = (data.trackTitle?.trim() || 'TUNICATE ARCHIVE').toUpperCase();
  const artist = (data.trackArtist?.trim() || '3DESK AUDIO').toUpperCase();
  const year = String(data.trackYear || new Date().getFullYear());

  // 1. Archival Heavy Paper Stock Ground (harmonized with Swiss vellum #F6F8EC or deep slate)
  ctx.fillStyle = light ? '#eef0e2' : '#151923';
  ctx.fillRect(0, 0, Wc, Hc);

  // Subtle fine horizontal & vertical drafting micro-grid
  ctx.strokeStyle = light
    ? 'rgba(85, 71, 119, 0.09)'
    : 'rgba(216, 228, 255, 0.06)';
  ctx.lineWidth = 1;
  const step = 48;
  for (let x = 0; x <= Wc; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, Hc);
    ctx.stroke();
  }
  for (let y = 0; y <= Hc; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(Wc, y);
    ctx.stroke();
  }

  // 2. Left Printed Spine Band (visible cleanly behind clear ribbed left spine!)
  const spineW = 94;
  ctx.fillStyle = light ? '#554777' : '#222838';
  ctx.fillRect(0, 0, spineW, Hc);
  ctx.fillStyle = '#f0f9c3';
  ctx.fillRect(spineW - 5, 0, 5, Hc);

  ctx.save();
  ctx.translate(48, Hc / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#f0f9c3';
  ctx.font = `700 22px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    truncateText(ctx, `TNC-${year}  //  ${title}  ·  ${artist}`, Hc - 120),
    0,
    7,
  );
  ctx.restore();

  // 3. Center Circular Disc Tray Calibration Artwork (aligned with disc hub x = 54.8%)
  const cx = Wc * 0.548;
  const cy = Hc * 0.50;
  const trayR = Hc * 0.445;

  // Softly recessed paper circular bay well graphic
  const wellGrad = ctx.createRadialGradient(cx, cy, trayR * 0.16, cx, cy, trayR * 1.04);
  if (light) {
    wellGrad.addColorStop(0.0, 'rgba(85, 71, 119, 0.04)');
    wellGrad.addColorStop(0.84, 'rgba(85, 71, 119, 0.07)');
    wellGrad.addColorStop(0.97, 'rgba(44, 35, 66, 0.16)');
    wellGrad.addColorStop(1.0, 'rgba(44, 35, 66, 0.0)');
  } else {
    wellGrad.addColorStop(0.0, 'rgba(10, 12, 18, 0.25)');
    wellGrad.addColorStop(0.84, 'rgba(10, 12, 18, 0.35)');
    wellGrad.addColorStop(0.97, 'rgba(0, 0, 0, 0.65)');
    wellGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  }
  ctx.fillStyle = wellGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, trayR * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Optional soft halftone-style album artwork circular underlay inside empty tray
  if (data.coverImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, trayR * 0.88, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = light ? 0.22 : 0.28;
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

  // Concentric technical calibration rings + 120mm specimen labels
  const lineCol = light
    ? 'rgba(85, 71, 119, 0.42)'
    : 'rgba(240, 249, 195, 0.32)';
  const faintCol = light
    ? 'rgba(85, 71, 119, 0.22)'
    : 'rgba(220, 232, 255, 0.18)';

  ctx.strokeStyle = lineCol;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, trayR * 0.96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = faintCol;
  ctx.setLineDash([6, 8]);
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

  // Precision cardinal calibration ticks around tray well
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    const major = i % 9 === 0;
    const r0 = trayR * (major ? 0.91 : 0.935);
    const r1 = trayR * 0.96;
    ctx.strokeStyle = major ? lineCol : faintCol;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Swiss Technical Tray Typography (visible when CD is playing in deck!)
  ctx.fillStyle = light
    ? 'rgba(85, 71, 119, 0.72)'
    : 'rgba(240, 249, 195, 0.72)';
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText('DISC BAY // Ø 120.0 MM', cx, cy - trayR * 0.44);

  ctx.fillStyle = light
    ? 'rgba(44, 35, 66, 0.65)'
    : 'rgba(220, 232, 255, 0.62)';
  ctx.font = `600 15px ${FONT_MONO}`;
  ctx.fillText('OPTICAL SPECIMEN IN DECK', cx, cy + trayR * 0.48);

  // Subtle Tunicate #F0F9C3 corner color swatch block at top-right of tray insert
  ctx.fillStyle = light ? '#f0f9c3' : 'rgba(240, 249, 195, 0.85)';
  ctx.fillRect(Wc - 86, 26, 56, 18);
  ctx.strokeStyle = light ? 'rgba(85, 71, 119, 0.45)' : 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(Wc - 86, 26, 56, 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-resolution 1024x1024 print texture etched directly onto the spinning
 * brushed-aluminum holographic CD surface.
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

  // 1. Real Album Cover Art subtly silkscreen-etched onto the metallic CD face
  if (data.coverImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.clip('evenodd');

    ctx.globalAlpha = 0.56;
    drawCoverCenterCrop(
      ctx,
      data.coverImage,
      cx - outerR,
      cy - outerR,
      outerR * 2,
      outerR * 2,
    );
    ctx.restore();
  } else {
    // Minimalist architectural double cross-axis hairlines & quadrant index ticks
    ctx.save();
    ctx.strokeStyle = 'rgba(22, 26, 38, 0.36)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (innerR + 28), cy + Math.sin(a) * (innerR + 28));
      ctx.lineTo(cx + Math.cos(a) * (outerR - 22), cy + Math.sin(a) * (outerR - 22));
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Precision Architectural Concentric Rings on Disc Face
  ctx.strokeStyle = 'rgba(18, 22, 34, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.466, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.214, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Crisp Silkscreened Track Metadata directly on Spinning CD
  const title = data.trackTitle?.trim() || 'TUNICATE ARCHIVE';
  const artist = data.trackArtist?.trim() || '3DESK PLAYER';
  const album = data.trackAlbum?.trim() || 'COMPACT DISC DIGITAL AUDIO';
  const badge = data.trackBadge?.trim() || 'OPTICAL DISC · 120MM';

  ctx.save();
  ctx.fillStyle = data.coverImage
    ? 'rgba(248, 250, 255, 0.94)'
    : 'rgba(18, 20, 30, 0.88)';
  ctx.shadowColor = data.coverImage
    ? 'rgba(0, 0, 0, 0.65)'
    : 'rgba(255, 255, 255, 0.22)';
  ctx.shadowBlur = data.coverImage ? 6 : 2;
  ctx.textAlign = 'center';

  ctx.font = `700 25px ${FONT_SANS}`;
  ctx.fillText(truncateText(ctx, title, 470), cx, cy - 256);

  ctx.font = `600 17px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, artist.toUpperCase(), 420), cx, cy - 222);

  ctx.font = `600 15px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, album.toUpperCase(), 460), cx, cy + 252);
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, badge.toUpperCase(), 420), cx, cy + 280);

  ctx.textAlign = 'left';
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillText(
    `${String(Math.max(data.tracks.length, 1)).padStart(2, '0')} TRK`,
    cx - 405,
    cy - 8,
  );
  ctx.textAlign = 'right';
  ctx.fillText(
    String(data.trackYear || new Date().getFullYear()),
    cx + 405,
    cy - 8,
  );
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

  ctx.fillStyle = lightTheme ? '#f2f4e8' : '#141722';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = lightTheme
    ? 'rgba(85, 71, 119, 0.48)'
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
    ? 'rgba(85, 71, 119, 0.80)'
    : 'rgba(210, 224, 255, 0.68)';
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillText(truncateText(ctx, sub, 472), 256, 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
