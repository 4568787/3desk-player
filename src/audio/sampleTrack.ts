import type { LocalTrack } from '../types/audio';

const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const BIT_DEPTH = 16;
const DURATION_SECONDS = 24;
const TOTAL_FRAMES = SAMPLE_RATE * DURATION_SECONDS;
const BAR_SECONDS = 3.0; // 80 BPM, 4/4 -> 8 bars = 24s
const BEAT_SECONDS = BAR_SECONDS / 4;
const EIGHTH_SECONDS = BAR_SECONDS / 8;

const DEMO_TITLE = 'Tidepool Signals';
const DEMO_ARTIST = 'Tunicate Ensemble';
const DEMO_ALBUM = 'Depth Studies';
const DEMO_FILE_NAME = 'tidepool-signals-demo.wav';

const DEMO_LRC = [
  `[ti:${DEMO_TITLE}]`,
  `[ar:${DEMO_ARTIST}]`,
  `[al:${DEMO_ALBUM}]`,
  '[by:Tunicate]',
  '[00:00.00]Still water holds the amber light',
  '[00:03.00]Soft echoes drifting out of sight',
  '[00:06.00]A quiet pulse beneath the glass',
  '[00:09.00]Counting the silver waves that pass',
  '[00:12.00]Warm chords bloom across the tide',
  '[00:15.00]No need to hurry, no need to hide',
  '[00:18.00]Let every ring of sound unwind',
  '[00:22.00]Until the silence stays behind',
].join('\n');

interface ChordVoicing {
  bass: number;
  pad: readonly number[];
  arp: readonly number[];
}

// MIDI note -> frequency in Hz
function mtof(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Fmaj9 -> Em7 -> Dm9 -> Cmaj9 (repeat twice over 8 bars)
const PROGRESSION: readonly ChordVoicing[] = [
  {
    bass: mtof(41), // F2
    pad: [mtof(53), mtof(57), mtof(60), mtof(64), mtof(67)],
    arp: [mtof(69), mtof(72), mtof(76), mtof(79), mtof(76), mtof(72), mtof(69), mtof(67)],
  },
  {
    bass: mtof(40), // E2
    pad: [mtof(52), mtof(55), mtof(59), mtof(62), mtof(67)],
    arp: [mtof(67), mtof(71), mtof(74), mtof(79), mtof(74), mtof(71), mtof(67), mtof(64)],
  },
  {
    bass: mtof(38), // D2
    pad: [mtof(50), mtof(53), mtof(57), mtof(60), mtof(64)],
    arp: [mtof(65), mtof(69), mtof(72), mtof(76), mtof(72), mtof(69), mtof(65), mtof(64)],
  },
  {
    bass: mtof(36), // C2
    pad: [mtof(48), mtof(52), mtof(55), mtof(59), mtof(62)],
    arp: [mtof(64), mtof(67), mtof(71), mtof(74), mtof(76), mtof(74), mtof(71), mtof(67)],
  },
];

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function createStereoWavBuffer(): ArrayBuffer {
  const bytesPerSample = BIT_DEPTH / 8;
  const blockAlign = CHANNELS * bytesPerSample;
  const byteRate = SAMPLE_RATE * blockAlign;
  const dataSize = TOTAL_FRAMES * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');

  // fmt sub-chunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BIT_DEPTH, true);

  // data sub-chunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Deterministic PRNG for soft brushed hi-hat noise
  let seed = 0x5f3759df;
  const nextNoise = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  let prevNoise = 0;

  // Running phase for pitched kick to avoid clicks
  let kickPhase = 0;
  let lastKickIndex = -1;

  const twoPi = Math.PI * 2;
  let writeOffset = 44;

  for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
    const t = frame / SAMPLE_RATE;

    // Master fade-in / fade-out
    const fadeIn = t < 0.35 ? t / 0.35 : 1;
    const fadeOut = t > DURATION_SECONDS - 1.5 ? Math.max(0, (DURATION_SECONDS - t) / 1.5) : 1;
    const masterEnv = fadeIn * fadeOut;

    const barIndex = Math.floor(t / BAR_SECONDS);
    const barTime = t - barIndex * BAR_SECONDS;
    const chord = PROGRESSION[barIndex % PROGRESSION.length];
    const isSecondHalf = barIndex >= 4;

    // Smooth Rhodes / warm pad envelope per bar
    const padAttack = Math.min(1, barTime / 0.08);
    const padDecay = Math.exp(-barTime * 0.42);
    const padTail = barTime > BAR_SECONDS - 0.14 ? Math.max(0, (BAR_SECONDS - barTime) / 0.14) : 1;
    const padEnv = padAttack * padDecay * padTail * (0.85 + 0.15 * Math.sin(twoPi * 0.55 * t));

    let padL = 0;
    let padR = 0;
    const padVoices = chord.pad;
    for (let v = 0; v < padVoices.length; v++) {
      const freq = padVoices[v];
      const detune = (v % 2 === 0 ? 1 : -1) * 0.0022;
      const wL = twoPi * freq * (1 - detune) * t;
      const wR = twoPi * freq * (1 + detune) * t;
      // Soft Rhodes tone: sine fundamental + gentle warm 2nd harmonic
      const sL = Math.sin(wL) + 0.16 * Math.sin(wL * 2) * Math.exp(-barTime * 1.1);
      const sR = Math.sin(wR) + 0.16 * Math.sin(wR * 2) * Math.exp(-barTime * 1.1);
      const pan = (v / (padVoices.length - 1)) * 0.6 + 0.2;
      padL += sL * (1 - pan * 0.55);
      padR += sR * (0.45 + pan * 0.55);
    }
    const padScale = 0.085 * padEnv;
    padL *= padScale;
    padR *= padScale;

    // Warm sub / bass pulse (gentle quarter-note breathing for lively FFT bass)
    const beatTime = t % BEAT_SECONDS;
    const beatInBar = Math.floor(barTime / BEAT_SECONDS);
    const sidechain = 0.45 + 0.55 * Math.min(1, beatTime / 0.22);
    const bassWave =
      Math.sin(twoPi * chord.bass * t) + 0.22 * Math.sin(twoPi * chord.bass * 2 * t);
    const bassEnv = padAttack * padTail * sidechain * 0.22;
    const bassSample = bassWave * bassEnv;

    // Delicate bell / pluck arpeggio on eighth notes (brighter in second half)
    const eighthIndex = Math.floor(t / EIGHTH_SECONDS);
    const eighthTime = t - eighthIndex * EIGHTH_SECONDS;
    const arpNote = chord.arp[eighthIndex % chord.arp.length];
    const arpAttack = Math.min(1, eighthTime / 0.008);
    const arpDecay = Math.exp(-eighthTime * (isSecondHalf ? 4.2 : 5.2));
    const arpHarmonic = isSecondHalf ? 0.22 : 0.12;
    const arpRaw =
      (Math.sin(twoPi * arpNote * t) + arpHarmonic * Math.sin(twoPi * arpNote * 2 * t)) *
      arpAttack *
      arpDecay *
      (isSecondHalf ? 0.11 : 0.075);
    const arpPan = 0.5 + 0.35 * Math.sin(eighthIndex * 1.3);
    const arpL = arpRaw * (1 - arpPan * 0.6);
    const arpR = arpRaw * (0.4 + arpPan * 0.6);

    // Soft pulse kick on beats 0 and 2 of each bar
    let kickSample = 0;
    if (beatInBar === 0 || beatInBar === 2) {
      const kickIndex = barIndex * 2 + (beatInBar === 2 ? 1 : 0);
      if (kickIndex !== lastKickIndex) {
        kickPhase = 0;
        lastKickIndex = kickIndex;
      }
      if (beatTime < 0.26) {
        const kickFreq = 42 + 78 * Math.exp(-beatTime * 28);
        kickPhase += (twoPi * kickFreq) / SAMPLE_RATE;
        const kickEnv = Math.min(1, beatTime / 0.004) * Math.exp(-beatTime * 11);
        kickSample = Math.sin(kickPhase) * kickEnv * 0.32;
      }
    }

    // Soft brushed hi-hat on off-beat eighth notes
    let hatL = 0;
    let hatR = 0;
    const isOffBeat = eighthIndex % 2 === 1;
    const rawNoise = nextNoise();
    const highPassed = rawNoise - prevNoise * 0.85;
    prevNoise = rawNoise;
    if (isOffBeat && eighthTime < 0.09) {
      const hatEnv = Math.min(1, eighthTime / 0.003) * Math.exp(-eighthTime * 42);
      const hatAmp = highPassed * hatEnv * (isSecondHalf ? 0.045 : 0.028);
      hatL = hatAmp * 0.85;
      hatR = hatAmp * 1.1;
    }

    // Gentle high shimmer on the second half for subtle treble richness
    let shimmerL = 0;
    let shimmerR = 0;
    if (isSecondHalf) {
      const topFreq = chord.pad[chord.pad.length - 1] * 4;
      const shimEnv = padAttack * padTail * 0.018 * (0.5 + 0.5 * Math.sin(twoPi * 0.4 * t));
      shimmerL = Math.sin(twoPi * topFreq * t) * shimEnv;
      shimmerR = Math.sin(twoPi * topFreq * 1.003 * t + 0.7) * shimEnv;
    }

    // Sum and soft-limit via tanh
    const mixL = Math.tanh((padL + bassSample + arpL + kickSample + hatL + shimmerL) * 1.05) * 0.86 * masterEnv;
    const mixR = Math.tanh((padR + bassSample + arpR + kickSample + hatR + shimmerR) * 1.05) * 0.86 * masterEnv;

    const pcmL = Math.max(-32768, Math.min(32767, Math.round(mixL * 32767)));
    const pcmR = Math.max(-32768, Math.min(32767, Math.round(mixR * 32767)));

    view.setInt16(writeOffset, pcmL, true);
    view.setInt16(writeOffset + 2, pcmR, true);
    writeOffset += 4;
  }

  return buffer;
}

async function renderDemoCoverBlobUrl(): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const S = size;
  const cx = S / 2;
  const plum = '#554777';
  const lime = '#F0F9C3';
  const vellum = '#F6F8EC';
  const mono =
    '"JetBrains Mono", "IBM Plex Mono", ui-monospace, Consolas, "Courier New", monospace';
  const grotesk =
    '"Inter", "Helvetica Neue", "Segoe UI", Arial, sans-serif';

  // 1. Uncoated cotton-vellum ground (#F6F8EC)
  ctx.fillStyle = vellum;
  ctx.fillRect(0, 0, S, S);

  // 2. Whisper-subtle Swiss drafting grid (64 px module) on the lower typographic field
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.10)';
  ctx.lineWidth = 1;
  for (let p = 64; p < S; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 576);
    ctx.lineTo(p, S);
    ctx.stroke();
  }
  for (let p = 640; p < S; p += 64) {
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }

  // 3. Signature #F0F9C3 upper lime graphic field
  ctx.fillStyle = lime;
  ctx.fillRect(56, 56, 912, 520);

  // 4. Ø 120 MM IEC 60908 concentric disc schematic (centre 512, 296 · R = 210 px ↔ 0.600)
  const discCy = 296;
  const discR = 210;
  const pxPerUnit = discR / 0.6;

  // Crosshair fiducials outside the disc rim
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - discR - 28, discCy);
  ctx.lineTo(cx + discR + 28, discCy);
  ctx.moveTo(cx, discCy - discR - 28);
  ctx.lineTo(cx, discCy + discR + 28);
  ctx.stroke();

  // Disc body
  ctx.beginPath();
  ctx.arc(cx, discCy, discR, 0, Math.PI * 2);
  ctx.fillStyle = '#FCFDF7';
  ctx.fill();
  ctx.strokeStyle = plum;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Outer polycarbonate rim band (r = 0.580) & bare-aluminium inner ring (r = 0.234)
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, discCy, 0.58 * pxPerUnit, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(85, 71, 119, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, discCy, 0.234 * pxPerUnit, 0, Math.PI * 2);
  ctx.stroke();

  // Label annulus boundary (r = 0.225) & clamping ridge (r = 0.145)
  ctx.strokeStyle = plum;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, discCy, 0.225 * pxPerUnit, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(85, 71, 119, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, discCy, 0.145 * pxPerUnit, 0, Math.PI * 2);
  ctx.stroke();

  // Four concentric track-pause lead bands (0.300 / 0.372 / 0.448 / 0.518)
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.26)';
  ctx.lineWidth = 1.3;
  for (const rUnits of [0.3, 0.372, 0.448, 0.518]) {
    ctx.beginPath();
    ctx.arc(cx, discCy, rUnits * pxPerUnit, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Bold Swiss plum sector arc + fine secondary calibration arc
  ctx.beginPath();
  ctx.arc(cx, discCy, 0.43 * pxPerUnit, -2.52, -0.62);
  ctx.strokeStyle = plum;
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, discCy, 0.475 * pxPerUnit, -2.2, -0.94);
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.55)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Lime index tab block at 3 o'clock on the label annulus
  ctx.beginPath();
  ctx.arc(cx, discCy, 0.4 * pxPerUnit, -0.07, 0.07);
  ctx.arc(cx, discCy, 0.31 * pxPerUnit, 0.07, -0.07, true);
  ctx.closePath();
  ctx.fillStyle = lime;
  ctx.fill();
  ctx.strokeStyle = plum;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 15 mm centre hole (r = 0.075)
  ctx.beginPath();
  ctx.arc(cx, discCy, 0.075 * pxPerUnit, 0, Math.PI * 2);
  ctx.fillStyle = vellum;
  ctx.fill();
  ctx.strokeStyle = plum;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // 5. Dimension callout: Ø 120 MM across the disc diameter (line broken for the label)
  const dimY = 540;
  ctx.strokeStyle = plum;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - discR, dimY);
  ctx.lineTo(cx - 86, dimY);
  ctx.moveTo(cx + 86, dimY);
  ctx.lineTo(cx + discR, dimY);
  ctx.moveTo(cx - discR, dimY - 9);
  ctx.lineTo(cx - discR, dimY + 9);
  ctx.moveTo(cx + discR, dimY - 9);
  ctx.lineTo(cx + discR, dimY + 9);
  ctx.stroke();

  ctx.fillStyle = plum;
  ctx.font = `700 24px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Ø 120 MM', cx, dimY + 1);

  // 6. Structural rule separating the graphic field from the typographic field
  ctx.strokeStyle = plum;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(56, 606);
  ctx.lineTo(968, 606);
  ctx.stroke();

  // 7. Bold masthead: TIDEPOOL SIGNALS (auto-fitted to the 852 px measure)
  const masthead = 'TIDEPOOL SIGNALS';
  let mastheadSize = 96;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  while (mastheadSize > 40) {
    ctx.font = `800 ${mastheadSize}px ${grotesk}`;
    if (ctx.measureText(masthead).width <= 852) break;
    mastheadSize -= 2;
  }
  ctx.fillStyle = plum;
  ctx.fillText(masthead, 80, 708);

  // 8. Artist · Album subline
  ctx.font = `600 30px ${mono}`;
  ctx.fillStyle = 'rgba(85, 71, 119, 0.86)';
  ctx.fillText('TUNICATE ENSEMBLE · DEPTH STUDIES', 82, 768);

  // 9. TNC-001 catalogue badge
  ctx.fillStyle = plum;
  ctx.fillRect(772, 732, 168, 46);
  ctx.fillStyle = lime;
  ctx.font = `700 24px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TNC-001', 856, 756);

  // 10. Hairline divider + technical footer
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(82, 814);
  ctx.lineTo(942, 814);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = plum;
  ctx.font = `600 24px ${mono}`;
  ctx.fillText('FIG.01 // TNC-001 · 44.1KHZ / 16-BIT PCM', 82, 860);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(85, 71, 119, 0.60)';
  ctx.font = `600 19px ${mono}`;
  ctx.fillText('STEREO · 80 BPM · 24 SEC', 942, 860);

  // 11. Plum catalogue band along the bottom of the framed field
  ctx.fillStyle = plum;
  ctx.fillRect(56, 908, 912, 60);
  ctx.fillStyle = lime;
  ctx.font = `700 24px ${mono}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TNC-001', 84, 938);
  ctx.fillStyle = 'rgba(246, 248, 236, 0.86)';
  ctx.font = `600 20px ${mono}`;
  ctx.textAlign = 'right';
  ctx.fillText('TIDEPOOL SIGNALS · 2026', 940, 938);

  // 12. Crisp outer drafting frame
  ctx.strokeStyle = plum;
  ctx.lineWidth = 3;
  ctx.strokeRect(56, 56, 912, 912);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });
  if (!blob) return undefined;
  return URL.createObjectURL(blob);
}

function createDemoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `demo-${crypto.randomUUID()}`;
  }
  return `demo-${Date.now()}`;
}

export async function createDemoTrack(): Promise<LocalTrack> {
  const wavBuffer = createStereoWavBuffer();
  const wavFile = new File([wavBuffer], DEMO_FILE_NAME, { type: 'audio/wav' });
  const objectUrl = URL.createObjectURL(wavFile);
  const coverUrl = await renderDemoCoverBlobUrl();

  return {
    id: createDemoId(),
    fileName: wavFile.name,
    fileSize: wavFile.size,
    objectUrl,
    source: 'demo',
    metadata: {
      title: DEMO_TITLE,
      artist: DEMO_ARTIST,
      album: DEMO_ALBUM,
      albumArtist: DEMO_ARTIST,
      year: 2026,
      trackNumber: 1,
      genre: ['Ambient Electronic', 'Downtempo'],
      duration: DURATION_SECONDS,
      codec: 'PCM',
      container: 'WAVE',
      bitrate: SAMPLE_RATE * CHANNELS * BIT_DEPTH,
      sampleRate: SAMPLE_RATE,
      numberOfChannels: CHANNELS,
      lossless: true,
      coverUrl,
      coverMime: coverUrl ? 'image/png' : undefined,
      embeddedLrc: DEMO_LRC,
    },
    lrcRaw: DEMO_LRC,
    lrcSource: 'demo',
    addedAt: Date.now(),
  };
}
