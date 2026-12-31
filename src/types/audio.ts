export interface TrackMetadata {
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  year?: number;
  trackNumber?: number;
  genre?: string[];
  duration?: number;
  codec?: string;
  container?: string;
  bitrate?: number;
  sampleRate?: number;
  numberOfChannels?: number;
  lossless?: boolean;
  coverUrl?: string;
  coverMime?: string;
  embeddedLrc?: string;
}

export interface LocalTrack {
  id: string;
  fileName: string;
  fileSize: number;
  objectUrl: string;
  source: 'local' | 'demo';
  metadata: TrackMetadata;
  lrcRaw?: string;
  lrcSource?: 'embedded' | 'sidecar' | 'manual' | 'demo';
  addedAt: number;
}

export interface AudioFrame {
  active: boolean;
  rms: number;
  bass: number;
  mid: number;
  treble: number;
  peak: number;
  bins: Float32Array;
  waveform: Float32Array;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
  kind: 'silent' | 'default' | 'device';
}

export interface WebAudioEngine {
  attachAudioElement(audio: HTMLAudioElement | null): void;
  ensureResumed(): Promise<void>;
  setAnalyserSmoothing(value: number): void;
  setOutputSink(sinkId: string): Promise<void>;
  getOutputSink(): string;
  getAudioFrame(): AudioFrame;
  getContextState(): AudioContextState | 'uninitialized';
  dispose(): void;
}

export interface LrcWord {
  startMs: number;
  content: string;
}

export interface ParsedLrcLine {
  id: string;
  lineNumber: number;
  startMs: number;
  content: string;
  raw: string;
  words?: LrcWord[];
}

export interface ParsedLrcMetadata {
  ti?: string;
  ar?: string;
  al?: string;
  by?: string;
  offsetMs: number;
  extra: Record<string, string>;
}

export interface ParsedLrcDocument {
  raw: string;
  normalizedLrc: string;
  hasSyncedLines: boolean;
  lines: ParsedLrcLine[];
  plainLines: string[];
  metadata: ParsedLrcMetadata;
}

export type RepeatMode = 'off' | 'all' | 'one';

export interface LyricsOverlayProps {
  lrcRaw?: string;
  lrcSource?: LocalTrack['lrcSource'];
  trackTitle?: string;
  trackArtist?: string;
  currentTimeMs: number;
  isPlaying: boolean;
  onSeekSeconds: (seconds: number) => void;
  onAttachLrcFile: (file: File) => void;
  onClose?: () => void;
}

export type StageLightingPreset = 'daylight' | 'twilight' | 'prism';
export type StageHardwareMode = 'duo' | 'deck' | 'case';

export interface StageTrackEntry {
  id: string;
  index: number;
  title: string;
  artist: string;
  duration?: number;
  isCurrent: boolean;
}

export interface StageSceneProps {
  isPlaying: boolean;
  volume?: number;
  coverUrl?: string;
  trackTitle?: string;
  trackArtist?: string;
  trackAlbum?: string;
  trackYear?: number;
  trackBadge?: string;
  tracks?: StageTrackEntry[];
  activeLyric?: string;
  currentTime: number;
  duration: number;
  getAudioFrame: () => AudioFrame;
  lightingPreset?: StageLightingPreset;
  hardwareMode?: StageHardwareMode;
  caseOpen?: boolean;
  discEjected?: boolean;
  levitate?: boolean;
  laserIntensity?: number;
  onToggleCaseOpen?: () => void;
  onTogglePlay?: () => void;
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onStop?: () => void;
  onToggleEject?: () => void;
  onChangeVolume?: (nextVolume: number) => void;
  onToggleMute?: () => void;
}

export interface PlayerContextValue {
  tracks: LocalTrack[];
  currentTrackId: string | null;
  currentTrack: LocalTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  isImporting: boolean;
  errorMessage: string | null;
  importFiles: (files: FileList | File[]) => Promise<void>;
  loadDemoTrack: () => Promise<void>;
  selectTrack: (trackId: string, autoPlay?: boolean) => void;
  removeTrack: (trackId: string) => void;
  clearTracks: () => void;
  attachLrcToCurrentTrack: (file: File) => Promise<void>;
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setPlaybackRate: (rate: number) => void;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  getAudioFrame: () => AudioFrame;
  outputDevices: AudioOutputDevice[];
  activeOutputSinkId: string;
  supportsOutputSelection: boolean;
  refreshOutputDevices: () => Promise<void>;
  selectOutputSink: (sinkId: string) => Promise<void>;
  pickSystemOutputDevice: () => Promise<void>;
}
