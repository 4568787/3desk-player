import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Sparkles, Upload } from 'lucide-react';
import { getActiveLyricLine, LyricsOverlay, parseLrcDocument } from './lyrics';
import {
  HeadlessTransportBar,
  PlayerProvider,
  TrackDrawer,
  usePlayer,
} from './player';
import { StageCanvas } from './scene';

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

  return (
    <div
      onDragEnter={handleStageDragEnter}
      onDragOver={handleStageDragOver}
      onDragLeave={handleStageDragLeave}
      onDrop={handleStageDrop}
      className="relative h-full w-full overflow-hidden bg-[#F6F8EC] text-[#2C2342] select-none"
    >
      {/* Centered full-viewport 3D architectural acoustic stage */}
      <div className="absolute inset-0">
        <StageCanvas
          isPlaying={isPlaying}
          coverUrl={currentTrack?.metadata.coverUrl}
          trackTitle={currentTrack?.metadata.title}
          trackArtist={currentTrack?.metadata.artist}
          activeLyric={activeLyricText}
          currentTime={currentTime}
          duration={duration}
          getAudioFrame={getAudioFrame}
        />
      </div>

      {/* Precision Swiss architectural margin frame & fiducial crosshairs (no competing 2D grid) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-3 z-10 border border-[#554777]/22 sm:inset-4"
      >
        {/* Corner engineering registration brackets */}
        <span className="absolute -left-px -top-px h-3 w-3 border-l-2 border-t-2 border-[#554777]" />
        <span className="absolute -right-px -top-px h-3 w-3 border-r-2 border-t-2 border-[#554777]" />
        <span className="absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 border-[#554777]" />
        <span className="absolute -bottom-px -right-px h-3 w-3 border-b-2 border-r-2 border-[#554777]" />

        {/* Subtle ruler graduations along top margin */}
        <div
          className="absolute inset-x-10 top-0 h-1.5 opacity-35"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to right, #554777 0, #554777 1px, transparent 1px, transparent 24px)',
          }}
        />
        {/* Subtle ruler graduations along bottom margin */}
        <div
          className="absolute inset-x-10 bottom-0 h-1.5 opacity-35"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to right, #554777 0, #554777 1px, transparent 1px, transparent 24px)',
          }}
        />

        <span className="font-tech absolute -top-2 left-4 bg-[#F6F8EC] px-1.5 text-[9px] font-bold tracking-[0.18em] text-[#554777]/75 uppercase">
          DWG // TNC-01 · 0.0.1a1
        </span>
        <span className="font-tech absolute -top-2 right-4 hidden bg-[#F6F8EC] px-1.5 text-[9px] font-bold tracking-[0.18em] text-[#554777]/75 uppercase sm:inline">
          3D STAGE // EMPTY BAY (0, 0, 0)
        </span>
        <span className="font-tech absolute -bottom-2 left-4 hidden bg-[#F6F8EC] px-1.5 text-[9px] font-semibold tracking-[0.16em] text-[#554777]/65 uppercase md:inline">
          PALETTE #F0F9C3 / #554777
        </span>
        <span className="font-tech absolute -bottom-2 right-4 hidden bg-[#F6F8EC] px-1.5 text-[9px] font-semibold tracking-[0.16em] text-[#554777]/65 uppercase md:inline">
          WEB AUDIO · MEDIA CHROME · LRC
        </span>
      </div>

      {/* Top rationalist HUD bar */}
      <header className="pointer-events-none fixed inset-x-0 top-7 z-30 flex items-center justify-between gap-3 px-6 sm:top-8 sm:px-8">
        <div className="swiss-panel pointer-events-auto inline-flex items-stretch overflow-hidden rounded-[2px]">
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
              'font-tech flex items-center px-3 py-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase transition-colors',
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

        {/* Floating single-line lyric ticker when Lyrics drawer is collapsed */}
        {!lyricsOpen && activeLyricText ? (
          <div className="swiss-panel pointer-events-none hidden max-w-md items-center gap-2 rounded-[2px] px-3 py-1.5 md:flex">
            <span className="font-tech shrink-0 bg-[#F0F9C3] px-1.5 py-0.5 text-[9px] font-bold tracking-[0.14em] text-[#554777] uppercase">
              LRC
            </span>
            <span className="truncate text-xs font-medium text-[#2C2342]">
              {activeLyricText}
            </span>
          </div>
        ) : null}

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            disabled={isImporting}
            onClick={() => quickImportRef.current?.click()}
            className="swiss-panel font-tech inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-[11px] font-semibold tracking-[0.08em] text-[#554777] uppercase transition-colors hover:bg-[#F0F9C3] hover:text-[#2C2342] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#554777] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Audio / .lrc</span>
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

      {/* Full-window blueprint dropzone overlay */}
      {stageDragOver ? (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#F6F8EC]/80 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-2.5 rounded-[2px] border-2 border-dashed border-[#554777] bg-[#F0F9C3] px-10 py-7 text-center shadow-[6px_6px_0_rgba(85,71,119,0.2)]">
            <Upload className="h-7 w-7 text-[#554777]" aria-hidden="true" />
            <p className="font-tech text-sm font-bold tracking-[0.1em] text-[#2C2342] uppercase">
              Drop Local Audio &amp; .LRC Files
            </p>
            <p className="font-tech text-[11px] tracking-[0.12em] text-[#554777] uppercase">
              MP3 · FLAC · WAV · OGG · M4A · OPUS · LRC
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
