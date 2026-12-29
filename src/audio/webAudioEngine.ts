import type { AudioFrame, WebAudioEngine } from '../types/audio';

const FFT_SIZE = 256;
const FREQ_BIN_COUNT = FFT_SIZE / 2;
const OUTPUT_BIN_COUNT = 64;
const DEFAULT_SMOOTHING = 0.82;
const DECAY_FACTOR = 0.88;
const WAVEFORM_DECAY_FACTOR = 0.85;
const ZERO_THRESHOLD = 0.0005;

const BASS_START = 0;
const BASS_END = 5;
const MID_START = 6;
const MID_END = 24;
const TREBLE_START = 25;
const TREBLE_END = 63;

type AudioContextConstructor = typeof AudioContext;
type SinkCapableAudioContext = AudioContext & {
  setSinkId?: (sinkId: string | { type: 'none' }) => Promise<void>;
};
type SinkCapableAudioElement = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

export const SILENT_OUTPUT_SINK_ID = 'silent';
export const DEFAULT_OUTPUT_SINK_ID = 'default';

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: AudioContextConstructor };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function createEmptyAudioFrame(): AudioFrame {
  return {
    active: false,
    rms: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    peak: 0,
    bins: new Float32Array(OUTPUT_BIN_COUNT),
    waveform: new Float32Array(OUTPUT_BIN_COUNT),
  };
}

class DefaultWebAudioEngine implements WebAudioEngine {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gain: GainNode | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private currentSource: MediaElementAudioSourceNode | null = null;

  private readonly sourceNodes = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();
  private readonly sourceContexts = new WeakMap<HTMLAudioElement, AudioContext>();

  private smoothing = DEFAULT_SMOOTHING;
  private outputSinkId: string = SILENT_OUTPUT_SINK_ID;

  private freqBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(FREQ_BIN_COUNT));
  private timeBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(FFT_SIZE));
  private readonly frame: AudioFrame = createEmptyAudioFrame();

  attachAudioElement(audio: HTMLAudioElement | null): void {
    if (audio === this.currentAudio) {
      if (audio && this.context && this.context.state !== 'closed') {
        this.connectAudioElement(audio);
      }
      return;
    }

    this.disconnectCurrentSource();
    this.currentAudio = audio;

    if (audio && this.context && this.context.state !== 'closed') {
      this.connectAudioElement(audio);
    }
  }

  async ensureResumed(): Promise<void> {
    const ctx = this.ensureGraph();
    if (!ctx) return;

    if (this.currentAudio) {
      this.connectAudioElement(this.currentAudio);
    }

    await this.applyOutputSink();

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  async setOutputSink(sinkId: string): Promise<void> {
    this.outputSinkId = sinkId || SILENT_OUTPUT_SINK_ID;
    await this.applyOutputSink();
  }

  getOutputSink(): string {
    return this.outputSinkId;
  }

  setAnalyserSmoothing(value: number): void {
    const clamped = clamp(Number.isFinite(value) ? value : DEFAULT_SMOOTHING, 0, 0.99);
    this.smoothing = clamped;
    if (this.analyser) {
      this.analyser.smoothingTimeConstant = clamped;
    }
  }

  getAudioFrame(): AudioFrame {
    const ctx = this.context;
    const analyser = this.analyser;
    const audio = this.currentAudio;

    const isRunning = ctx !== null && ctx.state === 'running' && analyser !== null;
    const isPlaying = audio !== null && !audio.paused && !audio.ended;

    if (!isRunning || !isPlaying || !analyser) {
      this.decayFrame();
      return this.frame;
    }

    analyser.getByteFrequencyData(this.freqBuffer);
    analyser.getByteTimeDomainData(this.timeBuffer);

    const bins = this.frame.bins;
    const freqLen = this.freqBuffer.length;
    const freqScale = freqLen / OUTPUT_BIN_COUNT;

    if (freqScale === 2) {
      for (let i = 0; i < OUTPUT_BIN_COUNT; i++) {
        const idx = i * 2;
        bins[i] = (this.freqBuffer[idx] + this.freqBuffer[idx + 1]) / 510;
      }
    } else {
      for (let i = 0; i < OUTPUT_BIN_COUNT; i++) {
        const start = Math.floor(i * freqScale);
        const end = Math.max(start + 1, Math.floor((i + 1) * freqScale));
        let sum = 0;
        let count = 0;
        for (let j = start; j < end && j < freqLen; j++) {
          sum += this.freqBuffer[j];
          count++;
        }
        bins[i] = count > 0 ? sum / (count * 255) : 0;
      }
    }

    this.frame.bass = this.averageRange(bins, BASS_START, BASS_END);
    this.frame.mid = this.averageRange(bins, MID_START, MID_END);
    this.frame.treble = this.averageRange(bins, TREBLE_START, TREBLE_END);

    const timeLen = this.timeBuffer.length;
    let sumSquares = 0;
    let peak = 0;

    for (let i = 0; i < timeLen; i++) {
      const sample = (this.timeBuffer[i] - 128) / 128;
      const abs = sample < 0 ? -sample : sample;
      if (abs > peak) peak = abs;
      sumSquares += sample * sample;
    }

    this.frame.rms = timeLen > 0 ? Math.min(1, Math.sqrt(sumSquares / timeLen)) : 0;
    this.frame.peak = Math.min(1, peak);

    const waveform = this.frame.waveform;
    const timeScale = timeLen / OUTPUT_BIN_COUNT;

    if (timeScale === 4) {
      for (let i = 0; i < OUTPUT_BIN_COUNT; i++) {
        const idx = i * 4;
        const avg =
          this.timeBuffer[idx] +
          this.timeBuffer[idx + 1] +
          this.timeBuffer[idx + 2] +
          this.timeBuffer[idx + 3];
        waveform[i] = (avg * 0.25 - 128) / 128;
      }
    } else {
      for (let i = 0; i < OUTPUT_BIN_COUNT; i++) {
        const start = Math.floor(i * timeScale);
        const end = Math.max(start + 1, Math.floor((i + 1) * timeScale));
        let sum = 0;
        let count = 0;
        for (let j = start; j < end && j < timeLen; j++) {
          sum += (this.timeBuffer[j] - 128) / 128;
          count++;
        }
        waveform[i] = count > 0 ? sum / count : 0;
      }
    }

    this.frame.active = true;
    return this.frame;
  }

  getContextState(): AudioContextState | 'uninitialized' {
    return this.context ? this.context.state : 'uninitialized';
  }

  dispose(): void {
    this.disconnectCurrentSource();

    if (this.gain) {
      try {
        this.gain.disconnect();
      } catch {
        // Ignore disconnection errors during cleanup.
      }
      this.gain = null;
    }

    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore disconnection errors during cleanup.
      }
      this.analyser = null;
    }

    if (this.context) {
      const ctx = this.context;
      this.context = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {
          // Ignore errors when closing an already closed context.
        });
      }
    }

    this.currentAudio = null;
    this.resetFrameImmediate();
  }

  private ensureGraph(): AudioContext | null {
    if (this.context && this.context.state !== 'closed') {
      return this.context;
    }

    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;

    let ctx: AudioContext;
    if (this.outputSinkId === SILENT_OUTPUT_SINK_ID) {
      try {
        ctx = new (Ctor as unknown as new (options?: { sinkId?: string | { type: 'none' } }) => AudioContext)({
          sinkId: { type: 'none' },
        });
      } catch {
        ctx = new Ctor();
      }
    } else {
      ctx = new Ctor();
    }
    const analyser = ctx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = this.smoothing;

    const gain = ctx.createGain();
    gain.gain.value = this.outputSinkId === SILENT_OUTPUT_SINK_ID ? 0 : 1;

    // Route source -> analyser -> outputGain -> destination so silent monitoring
    // keeps real-time FFT / waveform telemetry alive with zero speaker output.
    analyser.connect(gain);
    gain.connect(ctx.destination);

    if (this.freqBuffer.length !== analyser.frequencyBinCount) {
      this.freqBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    if (this.timeBuffer.length !== analyser.fftSize) {
      this.timeBuffer = new Uint8Array(new ArrayBuffer(analyser.fftSize));
    }

    this.context = ctx;
    this.analyser = analyser;
    this.gain = gain;
    void this.applyOutputSink();
    return ctx;
  }

  private async applyOutputSink(): Promise<void> {
    const isSilent = this.outputSinkId === SILENT_OUTPUT_SINK_ID;
    if (this.gain) {
      this.gain.gain.value = isSilent ? 0 : 1;
    }

    const ctx = this.context as SinkCapableAudioContext | null;
    if (ctx && ctx.state !== 'closed' && typeof ctx.setSinkId === 'function') {
      try {
        if (isSilent) {
          await ctx.setSinkId({ type: 'none' });
        } else {
          const target =
            this.outputSinkId === DEFAULT_OUTPUT_SINK_ID ? '' : this.outputSinkId;
          await ctx.setSinkId(target);
        }
      } catch (error) {
        console.warn('[tunicate/audio] AudioContext.setSinkId failed:', error);
      }
    }

    const audio = this.currentAudio as SinkCapableAudioElement | null;
    if (audio && !isSilent && typeof audio.setSinkId === 'function') {
      try {
        const target =
          this.outputSinkId === DEFAULT_OUTPUT_SINK_ID ? '' : this.outputSinkId;
        await audio.setSinkId(target);
      } catch {
        // Ignore element-level setSinkId failures when AudioContext handles routing.
      }
    }
  }

  private connectAudioElement(audio: HTMLAudioElement): void {
    const ctx = this.context;
    const analyser = this.analyser;
    if (!ctx || !analyser || ctx.state === 'closed') return;

    let source = this.sourceNodes.get(audio);
    const existingCtx = this.sourceContexts.get(audio);

    if (source && existingCtx && existingCtx !== ctx) {
      // An HTMLAudioElement can only be bound to one MediaElementAudioSourceNode in its lifetime.
      console.warn(
        '[tunicate/audio] Audio element is already bound to a different AudioContext; cannot re-attach.',
      );
      this.currentSource = null;
      return;
    }

    if (!source) {
      try {
        source = ctx.createMediaElementSource(audio);
        this.sourceNodes.set(audio, source);
        this.sourceContexts.set(audio, ctx);
      } catch (error) {
        console.warn('[tunicate/audio] Failed to create MediaElementAudioSourceNode:', error);
        return;
      }
    }

    if (this.currentSource !== source) {
      this.disconnectCurrentSource();
      try {
        source.connect(analyser);
        this.currentSource = source;
      } catch (error) {
        console.warn('[tunicate/audio] Failed to connect audio source node:', error);
      }
    }
  }

  private disconnectCurrentSource(): void {
    if (!this.currentSource || !this.analyser) {
      this.currentSource = null;
      return;
    }

    try {
      this.currentSource.disconnect(this.analyser);
    } catch {
      // Ignore if already disconnected.
    }
    this.currentSource = null;
  }

  private averageRange(data: Float32Array, start: number, end: number): number {
    let sum = 0;
    const clampedEnd = Math.min(end, data.length - 1);
    const count = clampedEnd - start + 1;
    if (count <= 0) return 0;
    for (let i = start; i <= clampedEnd; i++) {
      sum += data[i];
    }
    return sum / count;
  }

  private decayFrame(): void {
    const f = this.frame;
    f.active = false;
    f.rms = this.decayScalar(f.rms, DECAY_FACTOR);
    f.bass = this.decayScalar(f.bass, DECAY_FACTOR);
    f.mid = this.decayScalar(f.mid, DECAY_FACTOR);
    f.treble = this.decayScalar(f.treble, DECAY_FACTOR);
    f.peak = this.decayScalar(f.peak, DECAY_FACTOR);

    const bins = f.bins;
    const waveform = f.waveform;
    for (let i = 0; i < OUTPUT_BIN_COUNT; i++) {
      bins[i] = this.decayScalar(bins[i], DECAY_FACTOR);
      waveform[i] = this.decayScalar(waveform[i], WAVEFORM_DECAY_FACTOR);
    }
  }

  private decayScalar(value: number, factor: number): number {
    const next = value * factor;
    return Math.abs(next) < ZERO_THRESHOLD ? 0 : next;
  }

  private resetFrameImmediate(): void {
    const f = this.frame;
    f.active = false;
    f.rms = 0;
    f.bass = 0;
    f.mid = 0;
    f.treble = 0;
    f.peak = 0;
    f.bins.fill(0);
    f.waveform.fill(0);
  }
}

export const webAudioEngine: WebAudioEngine = new DefaultWebAudioEngine();
