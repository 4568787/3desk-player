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

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const cx = size / 2;
  const cy = size / 2;

  // Light rationalist vellum ground
  ctx.fillStyle = '#F6F8EC';
  ctx.fillRect(0, 0, size, size);

  // Subtle Swiss drafting grid
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.12)';
  ctx.lineWidth = 1;
  for (let p = 32; p < size; p += 32) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Signature #F0F9C3 graphic rationalist field (upper-left quadrant block)
  ctx.fillStyle = '#F0F9C3';
  ctx.fillRect(32, 32, 448, 224);

  // Crisp outer drafting frame
  ctx.strokeStyle = '#554777';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, 448, 448);

  // Horizontal structural rule
  ctx.beginPath();
  ctx.moveTo(32, 256);
  ctx.lineTo(480, 256);
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Architectural disc schematic
  const discRadius = 156;
  ctx.beginPath();
  ctx.arc(cx, cy, discRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#FCFDF7';
  ctx.fill();
  ctx.strokeStyle = '#554777';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Precision concentric measurement grooves
  for (let r = 64; r < discRadius - 6; r += 10) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = r % 20 === 4 ? 'rgba(85, 71, 119, 0.34)' : 'rgba(85, 71, 119, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Bold Swiss plum sector arc
  ctx.beginPath();
  ctx.arc(cx, cy, 116, -Math.PI * 0.72, -Math.PI * 0.08);
  ctx.strokeStyle = '#554777';
  ctx.lineWidth = 14;
  ctx.stroke();

  // Luminous lime accent arc
  ctx.beginPath();
  ctx.arc(cx, cy, 116, Math.PI * 0.2, Math.PI * 0.78);
  ctx.strokeStyle = '#F0F9C3';
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 123, Math.PI * 0.2, Math.PI * 0.78);
  ctx.strokeStyle = '#554777';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Crosshair axes
  ctx.strokeStyle = 'rgba(85, 71, 119, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - discRadius - 20, cy);
  ctx.lineTo(cx + discRadius + 20, cy);
  ctx.moveTo(cx, cy - discRadius - 20);
  ctx.lineTo(cx, cy + discRadius + 20);
  ctx.stroke();

  // Center plum label hub
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fillStyle = '#554777';
  ctx.fill();

  // Inner lime calibration ring + spindle
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.strokeStyle = '#F0F9C3';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#F0F9C3';
  ctx.fill();

  // Swiss blueprint typographic index labels
  ctx.fillStyle = '#554777';
  ctx.font = '700 18px ui-monospace, Consolas, monospace';
  ctx.fillText('FIG.01 // TNC-001', 48, 62);
  ctx.font = '600 14px ui-monospace, Consolas, monospace';
  ctx.fillText('44.1KHZ / 16-BIT PCM', 48, 464);
  ctx.textAlign = 'right';
  ctx.fillText('00:24', 464, 464);
  ctx.textAlign = 'left';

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
