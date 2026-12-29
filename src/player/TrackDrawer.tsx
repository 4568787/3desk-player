import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  CircleExclamationPoint,
  Disc3,
  FileMusic,
  ListX,
  LoaderCircle,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  formatTechnicalBadge,
  formatTime,
  getFormatLabel,
  trackHasLyrics,
} from './format';
import { usePlayer } from './PlayerContext';

export interface TrackDrawerProps {
  onClose?: () => void;
}

const TOOLBAR_SEGMENT_CLASS =
  'font-tech inline-flex flex-1 h-8 items-center justify-center gap-1.5 border-r border-[#554777]/25 bg-[#FCFDF7] px-2.5 text-[10px] font-semibold tracking-[0.12em] text-[#554777] uppercase transition-colors duration-150 last:border-r-0 hover:bg-[#F0F9C3] hover:text-[#2C2342] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#554777] disabled:cursor-not-allowed disabled:opacity-45';

const PRIMARY_BUTTON_CLASS =
  'font-tech inline-flex items-center justify-center gap-2 rounded-[2px] border border-[#554777] bg-[#554777] px-3.5 py-2.5 text-[11px] font-semibold tracking-[0.12em] text-[#F0F9C3] uppercase shadow-[3px_3px_0_rgba(85,71,119,0.2)] transition-all duration-150 hover:bg-[#433761] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#554777] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FCFDF7] disabled:cursor-not-allowed disabled:opacity-45';

const SECONDARY_BUTTON_CLASS =
  'font-tech inline-flex items-center justify-center gap-2 rounded-[2px] border border-[#554777]/35 bg-[#F0F9C3]/65 px-3.5 py-2 text-[11px] font-semibold tracking-[0.12em] text-[#2C2342] uppercase transition-colors duration-150 hover:border-[#554777] hover:bg-[#F0F9C3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#554777] disabled:cursor-not-allowed disabled:opacity-45';

export function TrackDrawer({ onClose }: TrackDrawerProps) {
  const {
    tracks,
    currentTrackId,
    isPlaying,
    isImporting,
    errorMessage,
    importFiles,
    loadDemoTrack,
    selectTrack,
    removeTrack,
    clearTracks,
  } = usePlayer();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) void importFiles(files);
  };

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && event.currentTarget.contains(nextTarget)) return;
    setIsDragOver(false);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) void importFiles(files);
  };

  return (
    <aside
      aria-label="Local library"
      onDragOver={handleDragOver}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={[
        'swiss-panel fixed left-6 top-[5.25rem] z-30 flex max-h-[calc(100vh-21.5rem)] w-80 max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-[2px] transition-colors duration-150 sm:left-8 sm:top-[5.5rem] sm:w-[22.5rem] lg:max-h-[calc(100vh-13.5rem)]',
        isDragOver ? 'border-[#554777] ring-2 ring-[#554777]/35' : '',
      ].join(' ')}
    >
      {/* Blueprint technical index strip */}
      <div className="flex items-center justify-between border-b border-[#554777]/20 bg-[#F0F9C3]/60 px-3.5 py-1.5">
        <span className="font-tech text-[9px] font-bold tracking-[0.18em] text-[#554777] uppercase">
          FIG.01 // LOCAL ARCHIVE
        </span>
        <span className="font-tech text-[9px] font-semibold tracking-[0.14em] text-[#554777]/80 uppercase tabular-nums">
          {String(tracks.length).padStart(2, '0')}{' '}
          {tracks.length === 1 ? 'ITEM' : 'ITEMS'}
        </span>
      </div>

      {/* Main Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#554777]/20 px-3.5 py-2.5">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="truncate text-[15px] font-bold tracking-[-0.02em] text-[#2C2342]">
            Local Library
          </h2>
          <span className="font-tech shrink-0 border border-[#554777]/25 bg-[#F6F8EC] px-1.5 py-px text-[10px] font-semibold tabular-nums text-[#554777]">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
          </span>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close track library"
            title="Close"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-transparent text-[#554777]/75 transition-colors duration-150 hover:border-[#554777]/30 hover:bg-[#F0F9C3] hover:text-[#2C2342] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#554777]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Segmented Switch Toolbar */}
      <div className="flex border-b border-[#554777]/25">
        <button
          type="button"
          onClick={openFilePicker}
          disabled={isImporting}
          title="Import audio files and .lrc lyrics"
          className={TOOLBAR_SEGMENT_CLASS}
        >
          {isImporting ? (
            <LoaderCircle
              className="h-3.5 w-3.5 animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Import
        </button>
        <button
          type="button"
          onClick={() => void loadDemoTrack()}
          disabled={isImporting}
          title="Load the built-in demo track"
          className={TOOLBAR_SEGMENT_CLASS}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Demo
        </button>
        {tracks.length > 0 ? (
          <button
            type="button"
            onClick={clearTracks}
            title="Remove all tracks"
            className={`${TOOLBAR_SEGMENT_CLASS} hover:bg-[#B43B4A]/10 hover:text-[#962D3B]`}
          >
            <ListX className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,.lrc"
          onChange={handleFileInputChange}
          className="hidden"
        />
      </div>

      {/* Import status + error banners */}
      {isImporting ? (
        <div
          role="status"
          className="font-tech flex items-center gap-2 border-b border-[#554777]/20 bg-[#F0F9C3] px-3.5 py-2 text-[10px] font-semibold tracking-[0.06em] text-[#2C2342] uppercase"
        >
          <LoaderCircle
            className="h-3.5 w-3.5 shrink-0 animate-spin text-[#554777]"
            aria-hidden="true"
          />
          <span>Parsing metadata &amp; cover tags…</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 border-b border-[#B43B4A]/30 bg-[#FDF2F3] px-3.5 py-2 text-[11px] leading-snug text-[#8F2835]"
        >
          <CircleExclamationPoint
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">{errorMessage}</span>
        </div>
      ) : null}

      {/* Empty drafting dropzone */}
      {tracks.length === 0 ? (
        <div className="p-3.5">
          <div className="relative flex flex-col items-center gap-3 border border-dashed border-[#554777]/45 bg-[#F6F8EC]/85 px-5 py-5 text-center">
            {/* Corner registration marks */}
            <span aria-hidden="true" className="absolute -left-px -top-px h-2 w-2 border-l-2 border-t-2 border-[#554777]" />
            <span aria-hidden="true" className="absolute -right-px -top-px h-2 w-2 border-r-2 border-t-2 border-[#554777]" />
            <span aria-hidden="true" className="absolute -bottom-px -left-px h-2 w-2 border-b-2 border-l-2 border-[#554777]" />
            <span aria-hidden="true" className="absolute -bottom-px -right-px h-2 w-2 border-b-2 border-r-2 border-[#554777]" />

            <div
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-[#554777]/35 bg-[#F0F9C3]"
            >
              <FileMusic className="h-5 w-5 text-[#554777]" />
            </div>

            <div className="space-y-1.5">
              <p className="text-balance text-[13px] font-bold tracking-[-0.01em] text-[#2C2342]">
                Drop local audio &amp; .lrc files here
              </p>
              <p className="font-tech text-[9px] font-semibold tracking-[0.14em] text-[#554777]/80 uppercase">
                MP3 · FLAC · WAV · OGG · M4A · OPUS · LRC
              </p>
              <p className="text-[11px] leading-relaxed text-[#6C6089]">
                Decoded locally in browser. Sidecar <code className="font-tech text-[#554777]">.lrc</code> files pair automatically by filename.
              </p>
            </div>

            <div className="mt-1 flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={openFilePicker}
                disabled={isImporting}
                className={PRIMARY_BUTTON_CLASS}
              >
                {isImporting ? (
                  <LoaderCircle
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Import Local Audio
              </button>
              <button
                type="button"
                onClick={() => void loadDemoTrack()}
                disabled={isImporting}
                className={SECONDARY_BUTTON_CLASS}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#554777]" aria-hidden="true" />
                Load Demo Track
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:rgba(85,71,119,0.28)_transparent] [scrollbar-width:thin]">
          <ul className="divide-y divide-[#554777]/15" aria-label="Local tracks">
            {tracks.map((track, idx) => {
              const title = track.metadata.title || track.fileName;
              const artist = track.metadata.artist || 'Unknown Artist';
              const album = track.metadata.album?.trim();
              const formatLabel = getFormatLabel(track.metadata);
              const technicalBadge = formatTechnicalBadge(track.metadata);
              const hasLyrics = trackHasLyrics(track);
              const isCurrent = track.id === currentTrackId;
              const durationValue = track.metadata.duration;
              const durationLabel =
                typeof durationValue === 'number' &&
                Number.isFinite(durationValue) &&
                durationValue > 0
                  ? formatTime(durationValue)
                  : '--:--';

              return (
                <li key={track.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => selectTrack(track.id, true)}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={[
                      'relative flex w-full items-center gap-2.5 px-3 py-2.5 pr-9 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#554777]',
                      isCurrent
                        ? 'bg-[#F0F9C3]'
                        : 'bg-transparent hover:bg-[#F0F9C3]/40',
                    ].join(' ')}
                  >
                    {isCurrent ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-[3px] bg-[#554777]"
                      />
                    ) : null}

                    {/* Index numeral */}
                    <span className="font-tech w-5 shrink-0 text-[10px] font-semibold tabular-nums text-[#554777]/65">
                      {String(idx + 1).padStart(2, '0')}
                    </span>

                    {/* Cover specimen */}
                    <span
                      aria-hidden="true"
                      className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[1px] border border-[#554777]/30 bg-[#F6F8EC]"
                    >
                      {track.metadata.coverUrl ? (
                        <img
                          src={track.metadata.coverUrl}
                          alt=""
                          draggable={false}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Disc3 className="h-4 w-4 text-[#554777]/60" />
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        {isCurrent ? (
                          <span
                            aria-hidden="true"
                            className={[
                              'h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#554777]',
                              isPlaying ? 'motion-safe:animate-pulse' : 'opacity-50',
                            ].join(' ')}
                          />
                        ) : null}
                        <span
                          className={`truncate text-[13px] tracking-[-0.01em] ${
                            isCurrent
                              ? 'font-bold text-[#2C2342]'
                              : 'font-medium text-[#2C2342]'
                          }`}
                          title={title}
                        >
                          {title}
                        </span>
                      </span>
                      <span className="block truncate text-[11px] text-[#6C6089]">
                        {artist}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {album ? (
                          <span
                            className="max-w-[8rem] truncate border border-[#554777]/20 bg-[#FCFDF7]/85 px-1.5 py-px text-[9px] font-medium text-[#554777]"
                            title={album}
                          >
                            {album}
                          </span>
                        ) : null}
                        <span
                          className="font-tech border border-[#554777]/30 bg-[#FCFDF7] px-1.5 py-px text-[9px] font-bold tracking-[0.06em] text-[#554777]"
                          title={technicalBadge ?? formatLabel}
                        >
                          {formatLabel}
                        </span>
                        {hasLyrics ? (
                          <span className="font-tech bg-[#554777] px-1.5 py-px text-[9px] font-bold tracking-[0.08em] text-[#F0F9C3]">
                            LRC
                          </span>
                        ) : null}
                      </span>
                    </span>

                    <span className="font-tech shrink-0 self-start pt-0.5 text-[10px] font-semibold tabular-nums text-[#554777]/75">
                      {durationLabel}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => removeTrack(track.id)}
                    aria-label={`Remove ${title} from library`}
                    title="Remove from library"
                    className="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[2px] border border-[#554777]/30 bg-[#FCFDF7] text-[#554777] opacity-0 transition hover:border-[#B43B4A] hover:bg-[#FDF2F3] hover:text-[#962D3B] focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Rationalist keyboard footer */}
      {tracks.length > 0 ? (
        <div className="font-tech flex shrink-0 items-center justify-between gap-2 border-t border-[#554777]/20 bg-[#F6F8EC]/90 px-3.5 py-1.5 text-[9px] font-medium tracking-[0.08em] text-[#6C6089] uppercase">
          <span>
            <kbd className="border border-[#554777]/30 bg-[#FCFDF7] px-1 py-px text-[#554777]">
              SPACE
            </kbd>{' '}
            PLAY
          </span>
          <span className="hidden sm:inline">
            <kbd className="border border-[#554777]/30 bg-[#FCFDF7] px-1 py-px text-[#554777]">
              ←/→
            </kbd>{' '}
            ±5S
          </span>
          <span>
            <kbd className="border border-[#554777]/30 bg-[#FCFDF7] px-1 py-px text-[#554777]">
              M
            </kbd>{' '}
            MUTE
          </span>
        </div>
      ) : null}
    </aside>
  );
}
