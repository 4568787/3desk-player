import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  Disc3,
  DoorOpen,
  LibraryBig,
  Magnet,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { InteractionLabPage, MusicArchivePage } from './library';
import { getActiveLyricLine, LyricsOverlay, parseLrcDocument } from './lyrics';
import {
  formatTechnicalBadge,
  HeadlessTransportBar,
  PlayerProvider,
  TrackDrawer,
  usePlayer,
} from './player';
import { StageCanvas } from './scene';
import { syncStageDebugPlayerState } from './scene/StageCanvas';
import type {
  StageHardwareMode,
  StageLightingPreset,
  StageTrackEntry,
} from './types/audio';

const HARDWARE_MODES: Array<{ id: StageHardwareMode; label: string }> = [
  { id: 'duo', label: 'DUO' },
  { id: 'deck', label: 'DECK' },
  { id: 'case', label: 'CASE' },
];

const LIGHTING_PRESETS: Array<{ id: StageLightingPreset; label: string }> = [
  { id: 'daylight', label: 'STUDIO' },
  { id: 'twilight', label: 'TWILIGHT' },
  { id: 'prism', label: 'PRISM' },
];

const LASER_LEVELS = [0.28, 0.72, 1.0] as const;

function hasDraggedFiles(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer?.types) return false;
  for (let i = 0; i < dataTransfer.types.length; i += 1) {
    if (dataTransfer.types[i] === 'Files') return true;
  }
  return false;
}

function TunicateWorkspace() {
  const {
    currentTrack,
    currentTrackId,
    tracks,
    isPlaying,
    volume,
    muted,
    activeOutputSinkId,
    currentTime,
    duration,
    isImporting,
    importFiles,
    loadDemoTrack,
    togglePlay,
    pause,
    seekTo,
    setVolume,
    toggleMute,
    nextTrack,
    prevTrack,
    attachLrcToCurrentTrack,
    getAudioFrame,
  } = usePlayer();

  const [tracksOpen, setTracksOpen] = useState(true);
  const [lyricsOpen, setLyricsOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024,
  );
  const [archiveOpen, setArchiveOpen] = useState(
    () => typeof window !== 'undefined' && window.location.hash === '#/archive',
  );
  const [labOpen, setLabOpen] = useState(
    () => typeof window !== 'undefined' && window.location.hash === '#/lab',
  );
  const [stageDragOver, setStageDragOver] = useState(false);

  // 3D Stage interactive configuration (defaults to DUO Studio White showcasing both CD Player + Acrylic Case!)
  const [hardwareMode, setHardwareMode] = useState<StageHardwareMode>('duo');
  const [lightingPreset, setLightingPreset] =
    useState<StageLightingPreset>('daylight');
  const [caseOpen, setCaseOpen] = useState(false);
  const [discEjected, setDiscEjected] = useState(false);
  const [levitate, setLevitate] = useState(false);
  const [laserIdx, setLaserIdx] = useState(1);

  const isDarkStage = lightingPreset !== 'daylight';
  const laserIntensity = LASER_LEVELS[laserIdx];

  const dragDepthRef = useRef(0);
  const quickImportRef = useRef<HTMLInputElement | null>(null);

  const openArchive = useCallback(() => {
    window.history.replaceState(null, '', '#/archive');
    setLabOpen(false);
    setArchiveOpen(true);
  }, []);

  const closeArchive = useCallback(() => {
    window.history.replaceState(null, '', '#/');
    setLabOpen(false);
    setArchiveOpen(false);
  }, []);

  const openLab = useCallback(() => {
    window.history.replaceState(null, '', '#/lab');
    setArchiveOpen(false);
    setLabOpen(true);
  }, []);

  const closeLab = useCallback(() => {
    window.history.replaceState(null, '', '#/archive');
    setLabOpen(false);
    setArchiveOpen(true);
  }, []);

  const parsedLrc = useMemo(
    () => parseLrcDocument(currentTrack?.lrcRaw ?? ''),
    [currentTrack?.lrcRaw],
  );

  const currentTimeMs = currentTime * 1000;
  const activeLyricResult = useMemo(
    () => getActiveLyricLine(parsedLrc, currentTimeMs),
    [parsedLrc, currentTimeMs],
  );
  const activeLyricText = activeLyricResult.line?.content ?? '';

  const stageTracks = useMemo<StageTrackEntry[]>(
    () =>
      tracks.map((track, index) => ({
        id: track.id,
        index,
        title: track.metadata.title || track.fileName,
        artist: track.metadata.artist || 'Unknown Artist',
        duration: track.metadata.duration,
        isCurrent: track.id === currentTrackId,
      })),
    [tracks, currentTrackId],
  );

  const trackBadge = useMemo(
    () =>
      currentTrack
        ? (formatTechnicalBadge(currentTrack.metadata) ?? undefined)
        : undefined,
    [currentTrack],
  );

  const handleToggleTracks = useCallback(() => {
    setTracksOpen((open) => {
      const next = !open;
      if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
        setLyricsOpen(false);
      }
      return next;
    });
  }, []);

  const handleToggleLyrics = useCallback(() => {
    setLyricsOpen((open) => {
      const next = !open;
      if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
        setTracksOpen(false);
      }
      return next;
    });
  }, []);

  const handleToggleCaseOpen = useCallback(() => {
    if (discEjected) {
      setDiscEjected(false);
      setCaseOpen(false);
    } else {
      setCaseOpen((open) => !open);
    }
  }, [discEjected]);

  const handleToggleDiscEject = useCallback(() => {
    setDiscEjected((ejected) => {
      const next = !ejected;
      if (next) setCaseOpen(true);
      return next;
    });
  }, []);

  const handleStop = useCallback(() => {
    pause();
    seekTo(0);
  }, [pause, seekTo]);

  const handleChangeVolume = useCallback(
    (nextVolume: number) => {
      if (!Number.isFinite(nextVolume)) return;
      const clamped = Math.min(1, Math.max(0, nextVolume));
      if (muted && clamped > 0) toggleMute();
      setVolume(clamped);
    },
    [muted, setVolume, toggleMute],
  );

  // Read-only QA telemetry mirror (`window.__tunicateStageDebug.getState()`).
  useEffect(() => {
    syncStageDebugPlayerState({
      currentTrackId,
      volume,
      muted,
      outputSink: activeOutputSinkId,
    });
  }, [currentTrackId, volume, muted, activeOutputSinkId]);

  const handleCycleLaser = useCallback(() => {
    setLaserIdx((idx) => (idx + 1) % LASER_LEVELS.length);
  }, []);

  useEffect(() => {
    const preventDefault = (event: globalThis.DragEvent) => {
      event.preventDefault();
    };
    window.addEventListener('dragover', preventDefault);
    window.addEventListener('drop', preventDefault);
    return () => {
      window.removeEventListener('dragover', preventDefault);
      window.removeEventListener('drop', preventDefault);
    };
  }, []);

  const handleStageDragEnter = useCallback((event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setStageDragOver(true);
  }, []);

  const handleStageDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleStageDragLeave = useCallback((event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setStageDragOver(false);
  }, []);

  const handleStageDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      if (!hasDraggedFiles(event.dataTransfer)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setStageDragOver(false);
      const files = Array.from(event.dataTransfer.files ?? []);
      if (files.length > 0) {
        void importFiles(files);
      }
    },
    [importFiles],
  );

  const handleQuickImportChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (files.length > 0) {
        void importFiles(files);
      }
    },
    [importFiles],
  );

  const handleAttachLrc = useCallback(
    (file: File) => {
      void attachLrcToCurrentTrack(file);
    },
    [attachLrcToCurrentTrack],
  );

  const frameBorderClass = 'border-[var(--hud-frame-border)]';
  const cornerBracketClass = 'border-[var(--hud-frame-corner)]';
  const frameTagClass =
    'bg-[var(--hud-frame-tag-bg)] text-[var(--hud-frame-tag-ink)] backdrop-blur-xs';
  const rulerGradient = 'var(--hud-ruler)';

  if (labOpen) {
    return <InteractionLabPage onBack={closeLab} />;
  }

  if (archiveOpen) {
    return <MusicArchivePage onExit={closeArchive} onOpenLab={openLab} />;
  }

  return (
    <div
      data-stage-theme={isDarkStage ? 'dark' : 'light'}
      data-stage-preset={lightingPreset}
      onDragEnter={handleStageDragEnter}
      onDragOver={handleStageDragOver}
      onDragLeave={handleStageDragLeave}
      onDrop={handleStageDrop}
      className="relative h-full w-full overflow-hidden bg-[var(--stage-bg)] text-[var(--hud-ink)] transition-colors duration-300 select-none"
    >
      {/* Centered full-viewport 3D Optical CD Player & Acrylic Jewel Case Stage */}
      <div className="absolute inset-0">
        <StageCanvas
          isPlaying={isPlaying}
          volume={muted ? 0 : volume}
          coverUrl={currentTrack?.metadata.coverUrl}
          trackTitle={currentTrack?.metadata.title}
          trackArtist={currentTrack?.metadata.artist}
          trackAlbum={currentTrack?.metadata.album}
          trackYear={currentTrack?.metadata.year}
          trackBadge={trackBadge}
          tracks={stageTracks}
          activeLyric={activeLyricText}
          currentTime={currentTime}
          duration={duration}
          getAudioFrame={getAudioFrame}
          lightingPreset={lightingPreset}
          hardwareMode={hardwareMode}
          caseOpen={caseOpen}
          discEjected={discEjected}
          levitate={levitate}
          laserIntensity={laserIntensity}
          onToggleCaseOpen={handleToggleCaseOpen}
          onTogglePlay={togglePlay}
          onPrevTrack={prevTrack}
          onNextTrack={nextTrack}
          onStop={handleStop}
          onToggleEject={handleToggleDiscEject}
          onChangeVolume={handleChangeVolume}
          onToggleMute={toggleMute}
        />
      </div>

      {/* Precision architectural margin frame & fiducial crosshairs */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-3 z-10 border transition-colors duration-300 sm:inset-4 ${frameBorderClass}`}
      >
        <span
          className={`absolute -left-px -top-px h-3 w-3 border-l-2 border-t-2 ${cornerBracketClass}`}
        />
        <span
          className={`absolute -right-px -top-px h-3 w-3 border-r-2 border-t-2 ${cornerBracketClass}`}
        />
        <span
          className={`absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 ${cornerBracketClass}`}
        />
        <span
          className={`absolute -bottom-px -right-px h-3 w-3 border-b-2 border-r-2 ${cornerBracketClass}`}
        />

        <div
          className="absolute inset-x-10 top-0 h-1.5 opacity-30"
          style={{ backgroundImage: rulerGradient }}
        />
        <div
          className="absolute inset-x-10 bottom-0 h-1.5 opacity-30"
          style={{ backgroundImage: rulerGradient }}
        />

        <span
          className={`font-tech absolute -top-2 left-4 px-1.5 text-[9px] font-bold tracking-[0.18em] uppercase ${frameTagClass}`}
        >
          DWG // TNC-01 · 0.0.1a1
        </span>
        <span
          className={`font-tech absolute -top-2 right-4 hidden px-1.5 text-[9px] font-bold tracking-[0.18em] uppercase sm:inline ${frameTagClass}`}
        >
          OPTICAL HARDWARE // {hardwareMode.toUpperCase()} · PMMA ACRYLIC
        </span>
        <span
          className={`font-tech absolute -bottom-2 left-4 hidden px-1.5 text-[9px] font-semibold tracking-[0.16em] uppercase md:inline ${frameTagClass}`}
        >
          LIGHT // {lightingPreset.toUpperCase()} · LASER{' '}
          {Math.round(laserIntensity * 100)}%
        </span>
        <span
          className={`font-tech absolute -bottom-2 right-4 hidden px-1.5 text-[9px] font-semibold tracking-[0.16em] uppercase md:inline ${frameTagClass}`}
        >
          WEB AUDIO · MEDIA CHROME · LRC
        </span>
      </div>

      {/* Top HUD bar */}
      <header className="pointer-events-none fixed inset-x-0 top-7 z-30 flex items-center justify-between gap-2 px-6 sm:top-8 sm:px-8">
        <div className="swiss-panel pointer-events-auto inline-flex shrink-0 items-stretch overflow-hidden rounded-[2px]">
          <div className="flex items-center gap-2 border-r border-[var(--hud-rule-medium)] bg-[var(--hud-brand-fill)] px-3 py-1.5 text-[var(--hud-brand-on)]">
            <span
              className={[
                'h-2 w-2 rounded-[1px] transition-colors duration-200',
                isPlaying
                  ? 'bg-[#F0F9C3]'
                  : currentTrack
                    ? 'bg-[#F0F9C3]/65'
                    : 'border border-[#F0F9C3]/60 bg-transparent',
              ].join(' ')}
            />
            <span className="font-tech text-[11px] font-bold tracking-[0.16em] uppercase">
              TUNICATE
            </span>
          </div>
          <div
            className={[
              'font-tech hidden items-center px-3 py-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase transition-colors xl:flex',
              isPlaying
                ? 'bg-[var(--hud-active-bg)] text-[var(--hud-active-ink)]'
                : 'bg-[var(--hud-surface-glass)] text-[var(--hud-accent)]',
            ].join(' ')}
          >
            {isPlaying
              ? 'LIVE // WEB AUDIO'
              : currentTrack
                ? 'STANDBY // PAUSED'
                : 'READY // LOCAL DECK'}
          </div>
        </div>

        {/* Center compact 3D Hardware, Lighting & Mechanical Controls */}
        <div className="swiss-panel pointer-events-auto hidden items-center divide-x divide-[var(--hud-rule-soft)] overflow-hidden rounded-[2px] md:flex">
          {/* Hardware View Mode: DUO / DECK / CASE */}
          <div
            role="group"
            aria-label="3D hardware view mode"
            className="flex items-center"
          >
            {HARDWARE_MODES.map((m) => {
              const active = hardwareMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setHardwareMode(m.id)}
                  className={[
                    'font-tech inline-flex h-7 items-center px-2.5 text-[9.5px] font-bold tracking-[0.1em] uppercase transition-colors focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-inset focus-visible:outline-none',
                    active
                      ? 'bg-[var(--hud-view-active-bg)] text-[var(--hud-view-active-ink)]'
                      : 'bg-transparent text-[var(--hud-accent)] hover:bg-[var(--hud-hover-bg)] hover:text-[var(--hud-hover-ink)]',
                  ].join(' ')}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Studio Lighting Selector */}
          <div
            role="group"
            aria-label="3D studio lighting preset"
            className="flex items-center"
          >
            {LIGHTING_PRESETS.map((preset) => {
              const active = lightingPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLightingPreset(preset.id)}
                  className={[
                    'font-tech inline-flex h-7 items-center px-2.5 text-[9.5px] font-bold tracking-[0.1em] uppercase transition-colors focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-inset focus-visible:outline-none',
                    active
                      ? 'bg-[var(--hud-brand-fill)] text-[var(--hud-brand-on)]'
                      : 'bg-transparent text-[var(--hud-accent)] hover:bg-[var(--hud-hover-bg)] hover:text-[var(--hud-hover-ink)]',
                  ].join(' ')}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Acrylic Lid, Disc Eject, Levitate & Laser Controls */}
          <div className="flex items-center">
            <button
              type="button"
              aria-pressed={caseOpen || discEjected}
              title="Open or close transparent acrylic lid"
              onClick={handleToggleCaseOpen}
              className={[
                'font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] uppercase transition-colors focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-inset focus-visible:outline-none',
                caseOpen || discEjected
                  ? 'bg-[var(--hud-active-bg)] text-[var(--hud-active-ink)]'
                  : 'text-[var(--hud-accent)] hover:bg-[var(--hud-hover-bg-soft)] hover:text-[var(--hud-hover-ink)]',
              ].join(' ')}
            >
              <DoorOpen className="h-3 w-3" aria-hidden="true" />
              <span>Lid</span>
            </button>

            <button
              type="button"
              aria-pressed={discEjected}
              title="Eject or load optical laser CD"
              onClick={handleToggleDiscEject}
              className={[
                'font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] uppercase transition-colors focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-inset focus-visible:outline-none',
                discEjected
                  ? 'bg-[var(--hud-active-bg)] text-[var(--hud-active-ink)]'
                  : 'text-[var(--hud-accent)] hover:bg-[var(--hud-hover-bg-soft)] hover:text-[var(--hud-hover-ink)]',
              ].join(' ')}
            >
              <Disc3 className="h-3 w-3" aria-hidden="true" />
              <span>Eject</span>
            </button>

            {hardwareMode === 'case' ? (
              <button
                type="button"
                aria-pressed={levitate}
                title="Toggle pedestal magnetic levitation"
                onClick={() => setLevitate((v) => !v)}
                className={[
                  'font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] uppercase transition-colors focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-inset focus-visible:outline-none',
                  levitate
                    ? 'bg-[var(--hud-active-bg)] text-[var(--hud-active-ink)]'
                    : 'text-[var(--hud-accent)] hover:bg-[var(--hud-hover-bg-soft)] hover:text-[var(--hud-hover-ink)]',
                ].join(' ')}
              >
                <Magnet className="h-3 w-3" aria-hidden="true" />
                <span>Lev</span>
              </button>
            ) : null}

            <button
              type="button"
              title="Cycle holographic laser diffraction intensity"
              onClick={handleCycleLaser}
              className="font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] text-[var(--hud-accent)] uppercase transition-colors hover:bg-[var(--hud-hover-bg-soft)] hover:text-[var(--hud-hover-ink)] focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-inset focus-visible:outline-none"
            >
              <Sun className="h-3 w-3" aria-hidden="true" />
              <span>{Math.round(laserIntensity * 100)}%</span>
            </button>
          </div>
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={openArchive}
            className="hud-panel-button font-tech inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-[11px] font-semibold tracking-[0.06em] text-[var(--hud-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)]"
          >
            <LibraryBig className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Personal</span>
          </button>

          <button
            type="button"
            disabled={isImporting}
            onClick={() => quickImportRef.current?.click()}
            className="hud-panel-button font-tech inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-[11px] font-semibold tracking-[0.08em] text-[var(--hud-accent)] uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Import Audio / .lrc</span>
            <span className="sm:hidden">Import</span>
          </button>

          {tracks.length === 0 ? (
            <button
              type="button"
              disabled={isImporting}
              onClick={() => void loadDemoTrack()}
              className="font-tech inline-flex items-center gap-1.5 rounded-[2px] border border-[var(--hud-brand-edge)] bg-[var(--hud-brand-fill)] px-3 py-1.5 text-[11px] font-semibold tracking-[0.08em] text-[var(--hud-brand-on)] uppercase shadow-[var(--hud-brand-shadow-sm)] transition-colors hover:bg-[var(--hud-brand-fill-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hud-focus-offset-stage)] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Demo Track</span>
            </button>
          ) : null}

          <input
            ref={quickImportRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.flac,.wav,.ogg,.m4a,.aac,.opus,.webm,.lrc"
            onChange={handleQuickImportChange}
            className="hidden"
          />
        </div>
      </header>

      {/* Left floating Local Library drawer */}
      {tracksOpen ? (
        <TrackDrawer onClose={() => setTracksOpen(false)} />
      ) : null}

      {/* Right floating Synced Lyrics overlay */}
      {lyricsOpen ? (
        <div
          onDrop={(event) => {
            event.stopPropagation();
            dragDepthRef.current = 0;
            setStageDragOver(false);
          }}
          className="pointer-events-none fixed right-6 top-[5.25rem] z-30 max-w-[calc(100vw-3rem)] sm:right-8 sm:top-[5.5rem]"
        >
          <LyricsOverlay
            lrcRaw={currentTrack?.lrcRaw}
            lrcSource={currentTrack?.lrcSource}
            trackTitle={currentTrack?.metadata.title}
            trackArtist={currentTrack?.metadata.artist}
            currentTimeMs={currentTimeMs}
            isPlaying={isPlaying}
            onSeekSeconds={seekTo}
            onAttachLrcFile={handleAttachLrc}
            onClose={() => setLyricsOpen(false)}
          />
        </div>
      ) : null}

      {/* Bottom floating Media Chrome headless transport bar */}
      <HeadlessTransportBar
        tracksOpen={tracksOpen}
        lyricsOpen={lyricsOpen}
        onToggleTracks={handleToggleTracks}
        onToggleLyrics={handleToggleLyrics}
      />

      {/* Full-window dropzone overlay */}
      {stageDragOver ? (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[var(--hud-overlay)] backdrop-blur-xs">
          <div className="flex flex-col items-center gap-2.5 rounded-[2px] border-2 border-dashed border-[#554777] bg-[#F0F9C3] px-10 py-7 text-center shadow-[6px_6px_0_rgba(85,71,119,0.28)]">
            <Upload className="h-7 w-7 text-[#554777]" aria-hidden="true" />
            <p className="font-tech text-sm font-bold tracking-[0.1em] text-[#2C2342] uppercase">
              Drop Local Audio &amp; .LRC Files
            </p>
            <p className="font-tech text-[11px] tracking-[0.12em] text-[#554777] uppercase">
              Auto-Silkscreened onto 3D Acrylic Case &amp; Optical CD Deck
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <PlayerProvider>
      <TunicateWorkspace />
    </PlayerProvider>
  );
}
