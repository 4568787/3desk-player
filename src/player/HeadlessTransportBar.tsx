import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useMediaSelector } from 'media-chrome/react/media-store';
import {
  Check,
  Disc3,
  HeadphoneOff,
  ListMusic,
  LoaderCircle,
  MicVocal,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioFrame } from '../types/audio';
import { formatRate, formatTechnicalBadge, formatTime } from './format';
import { usePlayer } from './PlayerContext';

export interface HeadlessTransportBarProps {
  tracksOpen: boolean;
  lyricsOpen: boolean;
  onToggleTracks: () => void;
  onToggleLyrics: () => void;
}

const EMPTY_BUFFERED: Array<[number, number]> = [];
const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5] as const;
const SEEK_STEP_SECONDS = 5;

const SPECTRUM_BAR_COUNT = 16;
const SPECTRUM_WIDTH = 64;
const SPECTRUM_HEIGHT = 24;

const ICON_BUTTON_CLASS =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-transparent text-[var(--hud-accent)] transition-colors duration-150 hover:border-[var(--hud-rule-strong)] hover:bg-[var(--hud-hover-bg)] hover:text-[var(--hud-hover-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-transparent disabled:hover:bg-transparent disabled:hover:text-[var(--hud-accent)]';

const ICON_BUTTON_BASE_CLASS =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] disabled:cursor-not-allowed disabled:opacity-35';

const ICON_BUTTON_ACTIVE_CLASS =
  'border-[var(--hud-active-border)] bg-[var(--hud-active-bg)] text-[var(--hud-active-ink)] hover:bg-[var(--hud-active-hover)]';

const TOGGLE_BUTTON_INACTIVE_CLASS =
  'border-[var(--hud-rule-medium)] bg-[var(--hud-surface)] text-[var(--hud-accent)] hover:border-[var(--hud-accent)] hover:bg-[var(--hud-hover-bg)] hover:text-[var(--hud-hover-ink)]';

function iconButtonClass(active: boolean): string {
  return active
    ? `${ICON_BUTTON_BASE_CLASS} ${ICON_BUTTON_ACTIVE_CLASS}`
    : ICON_BUTTON_CLASS;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function MiniSpectrum({ getAudioFrame }: { getAudioFrame: () => AudioFrame }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      2,
    );
    canvas.width = Math.round(SPECTRUM_WIDTH * dpr);
    canvas.height = Math.round(SPECTRUM_HEIGHT * dpr);

    const palette = {
      grid: 'rgba(85, 71, 119, 0.14)',
      bar: '#554777',
      idle: 'rgba(85, 71, 119, 0.25)',
      peak: '#9bb833',
    };
    const readPalette = () => {
      const styles = window.getComputedStyle(canvas);
      const read = (name: string, fallback: string) =>
        styles.getPropertyValue(name).trim() || fallback;
      palette.grid = read('--hud-spectrum-grid', palette.grid);
      palette.bar = read('--hud-spectrum-bar', palette.bar);
      palette.idle = read('--hud-spectrum-idle', palette.idle);
      palette.peak = read('--hud-spectrum-peak', palette.peak);
    };
    readPalette();

    const themeHost = canvas.closest('[data-stage-theme]');
    const themeObserver =
      themeHost && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(readPalette)
        : null;
    if (themeObserver && themeHost) {
      themeObserver.observe(themeHost, {
        attributes: true,
        attributeFilter: ['data-stage-theme'],
      });
    }

    const gap = 1.5;
    const padX = 3;
    const padY = 3;
    const innerW = SPECTRUM_WIDTH - padX * 2;
    const innerH = SPECTRUM_HEIGHT - padY * 2;
    const barWidth =
      (innerW - gap * (SPECTRUM_BAR_COUNT - 1)) / SPECTRUM_BAR_COUNT;
    const peaks = new Float32Array(SPECTRUM_BAR_COUNT);
    let rafId = 0;

    const draw = () => {
      const frame = getAudioFrame();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SPECTRUM_WIDTH, SPECTRUM_HEIGHT);

      // Subtle instrument grid hairline at mid-level
      ctx.fillStyle = palette.grid;
      ctx.fillRect(padX, Math.round(SPECTRUM_HEIGHT / 2), innerW, 0.5);

      const bins = frame.bins;
      const binCount = bins.length;
      const usableBins =
        binCount > 0 ? Math.max(1, Math.floor(binCount * 0.78)) : 0;

      for (let i = 0; i < SPECTRUM_BAR_COUNT; i += 1) {
        let value = 0;
        if (frame.active && usableBins > 0) {
          const ratioStart = i / SPECTRUM_BAR_COUNT;
          const ratioEnd = (i + 1) / SPECTRUM_BAR_COUNT;
          const start = Math.min(
            usableBins - 1,
            Math.floor(Math.pow(ratioStart, 1.35) * usableBins),
          );
          const end = Math.min(
            usableBins,
            Math.max(start + 1, Math.ceil(Math.pow(ratioEnd, 1.35) * usableBins)),
          );
          let sum = 0;
          for (let j = start; j < end; j += 1) sum += bins[j];
          value = sum / (end - start);
        }

        const boosted = Math.min(1, Math.sqrt(Math.max(0, value)) * 1.35);
        peaks[i] = Math.max(boosted, peaks[i] - 0.025);

        const barHeight = Math.max(1.5, boosted * innerH);
        const x = padX + i * (barWidth + gap);
        const y = SPECTRUM_HEIGHT - padY - barHeight;

        ctx.fillStyle = frame.active ? palette.bar : palette.idle;
        ctx.fillRect(x, y, barWidth, barHeight);

        if (frame.active && peaks[i] > 0.12) {
          const peakY = SPECTRUM_HEIGHT - padY - Math.max(2, peaks[i] * innerH);
          ctx.fillStyle = palette.peak;
          ctx.fillRect(x, peakY - 1.5, barWidth, 1.5);
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      themeObserver?.disconnect();
    };
  }, [getAudioFrame]);

  return (
    <div
      aria-hidden="true"
      className="flex shrink-0 items-center border border-[var(--hud-rule-mid)] bg-[var(--hud-well)] p-0.5"
      title="Web Audio FFT Telemetry"
    >
      <canvas
        ref={canvasRef}
        width={SPECTRUM_WIDTH * 2}
        height={SPECTRUM_HEIGHT * 2}
        className="h-6 w-16 shrink-0"
      />
    </div>
  );
}

export function HeadlessTransportBar({
  tracksOpen,
  lyricsOpen,
  onToggleTracks,
  onToggleLyrics,
}: HeadlessTransportBarProps) {
  const {
    currentTrack,
    tracks,
    currentTime,
    duration,
    repeatMode,
    shuffle,
    isLoading,
    togglePlay,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeatMode,
    seekTo,
    setVolume,
    toggleMute,
    setPlaybackRate,
    getAudioFrame,
    outputDevices,
    activeOutputSinkId,
    supportsOutputSelection,
    refreshOutputDevices,
    selectOutputSink,
    pickSystemOutputDevice,
  } = usePlayer();

  const [outputMenuOpen, setOutputMenuOpen] = useState(false);
  const outputMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!outputMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        outputMenuRef.current &&
        !outputMenuRef.current.contains(event.target as Node)
      ) {
        setOutputMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOutputMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [outputMenuOpen]);

  const activeOutputDevice = useMemo(
    () =>
      outputDevices.find((d) => d.deviceId === activeOutputSinkId) ??
      outputDevices[0],
    [outputDevices, activeOutputSinkId],
  );
  const isSilentMonitor = activeOutputSinkId === 'silent';
  const canPickSystemOutput =
    typeof navigator !== 'undefined' &&
    typeof (
      navigator.mediaDevices as { selectAudioOutput?: unknown } | undefined
    )?.selectAudioOutput === 'function';

  const mediaBuffered = useMediaSelector(
    (state) => state.mediaBuffered ?? EMPTY_BUFFERED,
  );
  const mediaPaused = useMediaSelector((state) => state.mediaPaused ?? true);
  const mediaEnded = useMediaSelector((state) => state.mediaEnded ?? false);
  const mediaVolume = useMediaSelector((state) => state.mediaVolume ?? 1);
  const mediaMuted = useMediaSelector((state) => state.mediaMuted ?? false);
  const mediaPlaybackRate = useMediaSelector(
    (state) => state.mediaPlaybackRate ?? 1,
  );

  const hasTrack = currentTrack !== null;
  const hasTracks = tracks.length > 0;
  const isPlaying = !mediaPaused && !mediaEnded;
  const volume = clamp(mediaVolume, 0, 1);
  const muted = Boolean(mediaMuted);
  const rate =
    Number.isFinite(mediaPlaybackRate) && mediaPlaybackRate > 0
      ? mediaPlaybackRate
      : 1;

  const safeDuration =
    Number.isFinite(duration) && duration > 0 ? duration : 0;
  const clampedTime =
    safeDuration > 0
      ? clamp(currentTime, 0, safeDuration)
      : Math.max(0, currentTime);
  const playedPercent =
    safeDuration > 0 ? clamp((clampedTime / safeDuration) * 100, 0, 100) : 0;

  const bufferedPercent = useMemo(() => {
    if (safeDuration <= 0 || mediaBuffered.length === 0) return 0;
    let maxEnd = 0;
    for (const [, end] of mediaBuffered) {
      if (Number.isFinite(end) && end > maxEnd) maxEnd = end;
    }
    return clamp((maxEnd / safeDuration) * 100, 0, 100);
  }, [mediaBuffered, safeDuration]);

  const title = currentTrack?.metadata.title || currentTrack?.fileName || '';
  const artist = currentTrack?.metadata.artist || 'Unknown Artist';
  const technicalBadge = currentTrack
    ? formatTechnicalBadge(currentTrack.metadata)
    : null;
  const coverUrl = currentTrack?.metadata.coverUrl;
  const isMutedOrSilent = muted || volume === 0;
  const volumePercent = muted ? 0 : volume * 100;

  const handleSeekChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = Number(event.target.value);
    if (Number.isFinite(next)) seekTo(next);
  };

  const handleSeekKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      seekTo(
        clampedTime +
          (event.key === 'ArrowRight' ? SEEK_STEP_SECONDS : -SEEK_STEP_SECONDS),
      );
    }
  };

  const handleVolumeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = Number(event.target.value);
    if (Number.isFinite(next)) setVolume(next);
  };

  const handleRateClick = () => {
    const nextRate =
      PLAYBACK_RATES.find((candidate) => candidate > rate + 0.001) ??
      PLAYBACK_RATES[0];
    setPlaybackRate(nextRate);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-7 z-40 flex justify-center px-6 sm:bottom-8 sm:px-8">
      <div
        role="region"
        aria-label="Playback controls"
        className="swiss-panel pointer-events-auto relative flex w-full max-w-5xl flex-col rounded-[2px] lg:flex-row lg:items-stretch"
      >
        {/* Left cell: Specimen / track info */}
        <div className="flex min-w-0 items-center gap-3 border-b border-[var(--hud-rule-soft)] px-3.5 py-2.5 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0 xl:w-72">
          {hasTrack ? (
            coverUrl ? (
              <img
                src={coverUrl}
                alt=""
                draggable={false}
                className="h-12 w-12 shrink-0 rounded-[1px] border border-[var(--hud-rule-strong)] bg-[var(--hud-well)] object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className={`relative flex h-12 w-12 shrink-0 items-center justify-center border border-[#554777]/40 bg-[var(--hud-active-bg)] ${
                  isPlaying ? '[&>svg]:animate-spin [&>svg]:[animation-duration:6s]' : ''
                }`}
              >
                <Disc3 className="h-6 w-6 text-[var(--hud-on-lime)]" />
              </div>
            )
          ) : (
            <div
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center border border-dashed border-[var(--hud-rule-strong)] bg-[var(--hud-well)]"
            >
              <Disc3 className="h-5 w-5 text-[var(--hud-accent-faint)]" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            {hasTrack ? (
              <>
                <p
                  className="truncate text-[13px] font-bold tracking-[-0.015em] text-[var(--hud-ink)]"
                  title={title}
                >
                  {title}
                </p>
                <p
                  className="truncate text-[11px] text-[var(--hud-muted)]"
                  title={artist}
                >
                  {artist}
                </p>
                {technicalBadge ? (
                  <span className="font-tech mt-1 inline-flex max-w-full items-center truncate border border-[#554777]/30 bg-[var(--hud-active-bg)] px-1.5 py-px text-[9px] font-bold tracking-[0.08em] text-[var(--hud-active-ink)] uppercase">
                    {technicalBadge}
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <p className="font-tech truncate text-[11px] font-bold tracking-[0.08em] text-[var(--hud-accent)] uppercase">
                  No track selected
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[var(--hud-muted)]">
                  Import local audio or load demo
                </p>
              </>
            )}
          </div>
        </div>

        {/* Center cell: transport switches + architectural timeline */}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-4 py-2.5">
          <div className="flex items-center justify-center gap-1 sm:gap-1.5">
            <button
              type="button"
              aria-label="Shuffle"
              aria-pressed={shuffle}
              title={shuffle ? 'Shuffle on' : 'Shuffle off'}
              onClick={toggleShuffle}
              disabled={!hasTracks}
              className={iconButtonClass(shuffle)}
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="Previous"
              title="Previous track"
              onClick={prevTrack}
              disabled={!hasTracks}
              className={ICON_BUTTON_CLASS}
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label={isLoading ? 'Loading' : isPlaying ? 'Pause' : 'Play'}
              title={isLoading ? 'Loading…' : isPlaying ? 'Pause' : 'Play'}
              onClick={togglePlay}
              disabled={!hasTrack}
              aria-busy={isLoading || undefined}
              className="mx-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-[var(--hud-brand-edge)] bg-[var(--hud-brand-fill)] text-[var(--hud-brand-on)] shadow-[var(--hud-brand-shadow-lg)] transition-all duration-150 hover:bg-[var(--hud-brand-fill-hover)] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hud-focus-offset)] disabled:cursor-not-allowed disabled:opacity-35 disabled:shadow-none"
            >
              {isLoading ? (
                <LoaderCircle
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              ) : isPlaying ? (
                <Pause
                  className="h-4 w-4"
                  fill="currentColor"
                  aria-hidden="true"
                />
              ) : (
                <Play
                  className="h-4 w-4 translate-x-[1px]"
                  fill="currentColor"
                  aria-hidden="true"
                />
              )}
            </button>

            <button
              type="button"
              aria-label="Next"
              title="Next track"
              onClick={nextTrack}
              disabled={!hasTracks}
              className={ICON_BUTTON_CLASS}
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="Repeat"
              aria-pressed={repeatMode !== 'off'}
              title={`Repeat: ${repeatMode}`}
              onClick={cycleRepeatMode}
              disabled={!hasTracks}
              className={iconButtonClass(repeatMode !== 'off')}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Precision drafting ruler scrub bar */}
          <div className="flex items-center gap-2.5">
            <span className="font-tech w-10 shrink-0 text-right text-[10px] font-semibold tabular-nums text-[var(--hud-ink)]">
              {formatTime(clampedTime)}
            </span>

            <div className="group relative flex h-5 min-w-0 flex-1 items-center">
              <div className="pointer-events-none relative h-2 w-full overflow-hidden border border-[var(--hud-scrubber-border)] bg-[var(--hud-scrubber-rail)] group-focus-within:ring-2 group-focus-within:ring-[var(--hud-focus-ring-soft)]">
                {/* Buffered span */}
                <div
                  className="absolute inset-y-0 left-0 bg-[var(--hud-scrubber-buffered)] transition-[width] duration-150"
                  style={{ width: `${bufferedPercent}%` }}
                />
                {/* Played span */}
                <div
                  className="absolute inset-y-0 left-0 bg-[var(--hud-scrubber-played)]"
                  style={{ width: `${playedPercent}%` }}
                />
                {/* Subtle scale tick marks */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 opacity-25"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(to right, transparent 0, transparent 19px, var(--hud-scrubber-tick) 19px, var(--hud-scrubber-tick) 20px)',
                  }}
                />
              </div>

              {/* Precision reticle cursor */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 h-4 w-2 -translate-x-1/2 -translate-y-1/2 border-[1.5px] border-[var(--hud-reticle-border)] bg-[var(--hud-reticle-bg)] shadow-xs transition-transform duration-100 group-hover:scale-y-110"
                style={{ left: `${playedPercent}%` }}
              />

              <input
                type="range"
                aria-label="Seek"
                aria-valuetext={`${formatTime(clampedTime)} of ${formatTime(safeDuration)}`}
                min={0}
                max={safeDuration > 0 ? safeDuration : 1}
                step={0.1}
                value={safeDuration > 0 ? clampedTime : 0}
                onChange={handleSeekChange}
                onKeyDown={handleSeekKeyDown}
                disabled={!hasTrack || safeDuration <= 0}
                className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0 disabled:cursor-not-allowed"
              />
            </div>

            <span className="font-tech w-10 shrink-0 text-[10px] font-medium tabular-nums text-[var(--hud-muted)]">
              {formatTime(safeDuration)}
            </span>
          </div>
        </div>

        {/* Right cell: telemetry meter, output channel, playback rate, volume, drawer toggles */}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-[var(--hud-rule-soft)] bg-[var(--hud-well-soft)] px-3.5 py-2 lg:justify-end lg:border-t-0 lg:border-l">
          <MiniSpectrum getAudioFrame={getAudioFrame} />

          {/* Output channel switcher (Silent monitor / alternate speaker channel) */}
          <div ref={outputMenuRef} className="relative">
            <button
              type="button"
              aria-label="Audio output channel"
              aria-expanded={outputMenuOpen}
              aria-haspopup="menu"
              title={`Output channel: ${activeOutputDevice?.label ?? 'Silent'}`}
              onClick={() => {
                setOutputMenuOpen((open) => {
                  const next = !open;
                  if (next) void refreshOutputDevices();
                  return next;
                });
              }}
              className={[
                'font-tech inline-flex h-7 max-w-[7.5rem] shrink-0 items-center gap-1.5 rounded-[2px] border px-2 text-[10px] font-bold tracking-[0.06em] uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)]',
                isSilentMonitor
                  ? 'border-[var(--hud-active-border)] bg-[var(--hud-active-bg)] text-[var(--hud-active-ink)] hover:bg-[var(--hud-active-hover)]'
                  : 'border-[var(--hud-rule-mid)] bg-[var(--hud-surface)] text-[var(--hud-accent)] hover:border-[var(--hud-accent)] hover:bg-[var(--hud-hover-bg)] hover:text-[var(--hud-hover-ink)]',
              ].join(' ')}
            >
              {isSilentMonitor ? (
                <HeadphoneOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Speaker className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {isSilentMonitor
                  ? 'SILENT'
                  : activeOutputSinkId === 'default'
                    ? 'DEFAULT'
                    : activeOutputDevice?.label ?? 'OUT'}
              </span>
            </button>

            {outputMenuOpen ? (
              <div
                role="menu"
                aria-label="Select audio output channel"
                className="swiss-panel absolute right-0 bottom-full z-50 mb-2 w-64 rounded-[2px]"
              >
                <div className="flex items-center justify-between border-b border-[var(--hud-rule-soft)] bg-[var(--hud-strip-strong)] px-3 py-1.5">
                  <span className="font-tech text-[9px] font-bold tracking-[0.16em] text-[var(--hud-accent)] uppercase">
                    OUT // AUDIO CHANNEL
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshOutputDevices()}
                    title="Refresh audio devices"
                    aria-label="Refresh audio devices"
                    className="inline-flex h-5 w-5 items-center justify-center rounded-[2px] text-[var(--hud-accent)] transition hover:bg-[var(--hud-brand-fill)] hover:text-[var(--hud-brand-on)]"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>

                <div className="max-h-52 divide-y divide-[var(--hud-rule-hair)] overflow-y-auto">
                  {outputDevices.map((device) => {
                    const selected = device.deviceId === activeOutputSinkId;
                    return (
                      <button
                        key={device.deviceId}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          void selectOutputSink(device.deviceId);
                          setOutputMenuOpen(false);
                        }}
                        className={[
                          'flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] transition-colors',
                          selected
                            ? 'bg-[var(--hud-active-bg)] font-bold text-[var(--hud-active-ink)]'
                            : 'bg-[var(--hud-surface)] text-[var(--hud-accent)] hover:bg-[var(--hud-hover-soft)] hover:text-[var(--hud-hover-ink)]',
                        ].join(' ')}
                      >
                        {device.kind === 'silent' ? (
                          <HeadphoneOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Speaker className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="min-w-0 flex-1 truncate">
                          {device.label}
                        </span>
                        {selected ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--hud-on-lime)]" aria-hidden="true" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {canPickSystemOutput ? (
                  <div className="border-t border-[var(--hud-rule-soft)] p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOutputMenuOpen(false);
                        void pickSystemOutputDevice();
                      }}
                      className="font-tech flex w-full items-center justify-center gap-1.5 rounded-[2px] border border-[var(--hud-brand-edge)] bg-[var(--hud-brand-fill)] px-2.5 py-1.5 text-[10px] font-bold tracking-[0.1em] text-[var(--hud-brand-on)] uppercase transition hover:bg-[var(--hud-brand-fill-hover)]"
                    >
                      <Speaker className="h-3 w-3" aria-hidden="true" />
                      Choose Output Device…
                    </button>
                  </div>
                ) : !supportsOutputSelection ? (
                  <p className="border-t border-[var(--hud-rule-faint)] bg-[var(--hud-well)] px-3 py-1.5 text-[10px] text-[var(--hud-muted)]">
                    Browser lacks setSinkId; Silent Monitor still works via Web Audio gain.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            aria-label="Playback rate"
            title={`Playback speed: ${formatRate(rate)}`}
            onClick={handleRateClick}
            className="font-tech inline-flex h-7 min-w-12 shrink-0 items-center justify-center rounded-[2px] border border-[var(--hud-rule-mid)] bg-[var(--hud-surface)] px-2 text-[10px] font-bold tabular-nums text-[var(--hud-accent)] transition-colors duration-150 hover:border-[var(--hud-accent)] hover:bg-[var(--hud-active-bg)] hover:text-[var(--hud-active-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)]"
          >
            {formatRate(rate)}
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label={muted ? 'Unmute' : 'Mute'}
              aria-pressed={muted}
              title={muted ? 'Unmute' : 'Mute'}
              onClick={toggleMute}
              className={ICON_BUTTON_CLASS}
            >
              {isMutedOrSilent ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : volume < 0.5 ? (
                <Volume1 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={handleVolumeChange}
              style={{
                background: `linear-gradient(to right, var(--hud-slider-fill) ${volumePercent}%, var(--hud-slider-track) ${volumePercent}%)`,
              }}
              className="h-1.5 w-16 cursor-pointer appearance-none rounded-[1px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] sm:w-20 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-2 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-[1px] [&::-moz-range-thumb]:border-[1.5px] [&::-moz-range-thumb]:border-[var(--hud-slider-thumb-border)] [&::-moz-range-thumb]:bg-[var(--hud-slider-thumb-bg)] [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-2 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[1px] [&::-webkit-slider-thumb]:border-[1.5px] [&::-webkit-slider-thumb]:border-[var(--hud-slider-thumb-border)] [&::-webkit-slider-thumb]:bg-[var(--hud-slider-thumb-bg)]"
            />
          </div>

          <div className="mx-0.5 hidden h-5 w-px bg-[var(--hud-rule-soft)] sm:block" />

          <button
            type="button"
            aria-label="Tracks"
            aria-pressed={tracksOpen}
            title="Toggle track library"
            onClick={onToggleTracks}
            className={[
              ICON_BUTTON_BASE_CLASS,
              'relative',
              tracksOpen ? ICON_BUTTON_ACTIVE_CLASS : TOGGLE_BUTTON_INACTIVE_CLASS,
            ].join(' ')}
          >
            <ListMusic className="h-4 w-4" aria-hidden="true" />
            {tracks.length > 0 ? (
              <span
                aria-hidden="true"
                className="font-tech absolute -top-1.5 -right-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-[1px] border border-[var(--hud-surface)] bg-[var(--hud-brand-fill)] px-1 text-[9px] leading-none font-bold text-[var(--hud-brand-on)]"
              >
                {tracks.length > 99 ? '99+' : tracks.length}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            aria-label="Lyrics"
            aria-pressed={lyricsOpen}
            title="Toggle lyrics overlay"
            onClick={onToggleLyrics}
            className={[
              ICON_BUTTON_BASE_CLASS,
              lyricsOpen ? ICON_BUTTON_ACTIVE_CLASS : TOGGLE_BUTTON_INACTIVE_CLASS,
            ].join(' ')}
          >
            <MicVocal className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
