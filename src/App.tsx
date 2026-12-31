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
  Magnet,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { getActiveLyricLine, LyricsOverlay, parseLrcDocument } from './lyrics';
import {
  formatTechnicalBadge,
  HeadlessTransportBar,
  PlayerProvider,
  TrackDrawer,
  usePlayer,
} from './player';
import { StageCanvas } from './scene';
import type { StageLightingPreset, StageTrackEntry } from './types/audio';

const LIGHTING_PRESETS: Array<{ id: StageLightingPreset; label: string }> = [
  { id: 'twilight', label: 'TWILIGHT' },
  { id: 'daylight', label: 'DAYLIGHT' },
  { id: 'prism', label: 'PRISM' },
];

const LASER_LEVELS = [0.25, 0.72, 1.0] as const;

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
    currentTime,
    duration,
    isImporting,
    importFiles,
    loadDemoTrack,
    seekTo,
    attachLrcToCurrentTrack,
    getAudioFrame,
  } = usePlayer();

  const [tracksOpen, setTracksOpen] = useState(true);
  const [lyricsOpen, setLyricsOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024,
  );
  const [stageDragOver, setStageDragOver] = useState(false);

  // 3D Exhibition Stage interactive state
  const [lightingPreset, setLightingPreset] =
    useState<StageLightingPreset>('twilight');
  const [caseOpen, setCaseOpen] = useState(false);
  const [discEjected, setDiscEjected] = useState(false);
  const [levitate, setLevitate] = useState(false);
  const [laserIdx, setLaserIdx] = useState(1);

  const isDarkStage = lightingPreset !== 'daylight';
  const laserIntensity = LASER_LEVELS[laserIdx];

  const dragDepthRef = useRef(0);
  const quickImportRef = useRef<HTMLInputElement | null>(null);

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
      currentTrack ? (formatTechnicalBadge(currentTrack.metadata) ?? undefined) : undefined,
    [currentTrack],
  );

  // Keep drawers mutually exclusive on narrow viewports so they never overlap.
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

  const frameBorderClass = isDarkStage
    ? 'border-white/15'
    : 'border-[#554777]/22';
  const cornerBracketClass = isDarkStage
    ? 'border-white/65'
    : 'border-[#554777]';
  const frameTagClass = isDarkStage
    ? 'bg-[#090d16]/85 text-white/70 backdrop-blur-xs'
    : 'bg-[#F6F8EC] text-[#554777]/75';
  const rulerGradient = isDarkStage
    ? 'repeating-linear-gradient(to right, rgba(255,255,255,0.65) 0, rgba(255,255,255,0.65) 1px, transparent 1px, transparent 24px)'
    : 'repeating-linear-gradient(to right, #554777 0, #554777 1px, transparent 1px, transparent 24px)';

  return (
    <div
      onDragEnter={handleStageDragEnter}
      onDragOver={handleStageDragOver}
      onDragLeave={handleStageDragLeave}
      onDrop={handleStageDrop}
      className={[
        'relative h-full w-full overflow-hidden select-none transition-colors duration-300',
        isDarkStage
          ? 'bg-[#07090f] text-[#2C2342]'
          : 'bg-[#F6F8EC] text-[#2C2342]',
      ].join(' ')}
    >
      {/* Centered full-viewport 3D Optical Acrylic Case & Laser CD Exhibition Stage */}
      <div className="absolute inset-0">
        <StageCanvas
          isPlaying={isPlaying}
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
          caseOpen={caseOpen}
          discEjected={discEjected}
          levitate={levitate}
          laserIntensity={laserIntensity}
          onToggleCaseOpen={handleToggleCaseOpen}
        />
      </div>

      {/* Precision architectural margin frame & fiducial crosshairs (adapts cleanly to studio lighting) */}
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
          OPTICAL SPECIMEN // PMMA ACRYLIC · LASER CD
        </span>
        <span
          className={`font-tech absolute -bottom-2 left-4 hidden px-1.5 text-[9px] font-semibold tracking-[0.16em] uppercase md:inline ${frameTagClass}`}
        >
          STUDIO // {lightingPreset.toUpperCase()} · LASER {Math.round(laserIntensity * 100)}%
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
          <div className="flex items-center gap-2 border-r border-[#554777]/25 bg-[#554777] px-3 py-1.5 text-[#F0F9C3]">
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
              'font-tech hidden items-center px-3 py-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase transition-colors sm:flex',
              isPlaying
                ? 'bg-[#F0F9C3] text-[#2C2342]'
                : 'bg-[#FCFDF7]/90 text-[#554777]',
            ].join(' ')}
          >
            {isPlaying
              ? 'LIVE // WEB AUDIO'
              : currentTrack
                ? 'STANDBY // PAUSED'
                : 'READY // LOCAL DECK'}
          </div>
        </div>

        {/* Center compact 3D Optical Stage Controls (Studio Lighting + Case/Disc Mechanics) */}
        <div className="swiss-panel pointer-events-auto hidden items-center divide-x divide-[#554777]/20 overflow-hidden rounded-[2px] md:flex">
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
                    'font-tech inline-flex h-7 items-center px-2.5 text-[9.5px] font-bold tracking-[0.1em] uppercase transition-colors',
                    active
                      ? 'bg-[#554777] text-[#F0F9C3]'
                      : 'bg-transparent text-[#554777] hover:bg-[#F0F9C3]/75 hover:text-[#2C2342]',
                  ].join(' ')}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Acrylic Case & Laser CD Mechanism Triggers */}
          <div className="flex items-center">
            <button
              type="button"
              aria-pressed={caseOpen || discEjected}
              title="Open or close acrylic jewel case lid"
              onClick={handleToggleCaseOpen}
              className={[
                'font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] uppercase transition-colors',
                caseOpen || discEjected
                  ? 'bg-[#F0F9C3] text-[#2C2342]'
                  : 'text-[#554777] hover:bg-[#F0F9C3]/65 hover:text-[#2C2342]',
              ].join(' ')}
            >
              <DoorOpen className="h-3 w-3" aria-hidden="true" />
              <span>Case</span>
            </button>

            <button
              type="button"
              aria-pressed={discEjected}
              title="Eject or seat optical laser CD"
              onClick={handleToggleDiscEject}
              className={[
                'font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] uppercase transition-colors',
                discEjected
                  ? 'bg-[#F0F9C3] text-[#2C2342]'
                  : 'text-[#554777] hover:bg-[#F0F9C3]/65 hover:text-[#2C2342]',
              ].join(' ')}
            >
              <Disc3 className="h-3 w-3" aria-hidden="true" />
              <span>Eject</span>
            </button>

            <button
              type="button"
              aria-pressed={levitate}
              title="Toggle pedestal magnetic levitation"
              onClick={() => setLevitate((v) => !v)}
              className={[
                'font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] uppercase transition-colors',
                levitate
                  ? 'bg-[#F0F9C3] text-[#2C2342]'
                  : 'text-[#554777] hover:bg-[#F0F9C3]/65 hover:text-[#2C2342]',
              ].join(' ')}
            >
              <Magnet className="h-3 w-3" aria-hidden="true" />
              <span>Lev</span>
            </button>

            <button
              type="button"
              title="Cycle holographic laser diffraction intensity"
              onClick={handleCycleLaser}
              className="font-tech inline-flex h-7 items-center gap-1 px-2.5 text-[9.5px] font-bold tracking-[0.08em] text-[#554777] uppercase transition-colors hover:bg-[#F0F9C3]/65 hover:text-[#2C2342]"
            >
              <Sun className="h-3 w-3" aria-hidden="true" />
              <span>{Math.round(laserIntensity * 100)}%</span>
            </button>
          </div>
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={isImporting}
            onClick={() => quickImportRef.current?.click()}
            className="swiss-panel font-tech inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-[11px] font-semibold tracking-[0.08em] text-[#554777] uppercase transition-colors hover:bg-[#F0F9C3] hover:text-[#2C2342] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#554777] disabled:opacity-50"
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
              className="font-tech inline-flex items-center gap-1.5 rounded-[2px] border border-[#554777] bg-[#554777] px-3 py-1.5 text-[11px] font-semibold tracking-[0.08em] text-[#F0F9C3] uppercase shadow-[3px_3px_0_rgba(85,71,119,0.18)] transition-colors hover:bg-[#433761] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#554777] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F8EC] disabled:opacity-50"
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

      {/* Right floating Synced Lyrics overlay — top baseline locked identically to TrackDrawer */}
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
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#090c14]/75 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-2.5 rounded-[2px] border-2 border-dashed border-[#554777] bg-[#F0F9C3] px-10 py-7 text-center shadow-[6px_6px_0_rgba(85,71,119,0.28)]">
            <Upload className="h-7 w-7 text-[#554777]" aria-hidden="true" />
            <p className="font-tech text-sm font-bold tracking-[0.1em] text-[#2C2342] uppercase">
              Drop Local Audio &amp; .LRC Files
            </p>
            <p className="font-tech text-[11px] tracking-[0.12em] text-[#554777] uppercase">
              Auto-Silkscreened onto 3D Acrylic Case &amp; Laser CD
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
