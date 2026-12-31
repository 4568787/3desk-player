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
  'font-tech inline-flex h-8 flex-1 items-center justify-center gap-1.5 border-r border-[var(--hud-rule-medium)] bg-[var(--hud-surface)] px-2.5 text-[10px] font-semibold tracking-[0.12em] text-[var(--hud-accent)] uppercase transition-colors duration-150 last:border-r-0 hover:bg-[var(--hud-active-bg)] hover:text-[var(--hud-active-ink)] focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45';

const PRIMARY_BUTTON_CLASS =
  'font-tech inline-flex items-center justify-center gap-2 rounded-[2px] border border-[var(--hud-brand-edge)] bg-[var(--hud-brand-fill)] px-3.5 py-2.5 text-[11px] font-semibold tracking-[0.12em] text-[var(--hud-brand-on)] uppercase shadow-[var(--hud-brand-shadow)] transition-all duration-150 hover:bg-[var(--hud-brand-fill-hover)] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--hud-focus-offset)] disabled:cursor-not-allowed disabled:opacity-45';

const SECONDARY_BUTTON_CLASS =
  'font-tech inline-flex items-center justify-center gap-2 rounded-[2px] border border-[var(--hud-secondary-border)] bg-[var(--hud-secondary-bg)] px-3.5 py-2 text-[11px] font-semibold tracking-[0.12em] text-[var(--hud-secondary-ink)] uppercase transition-colors duration-150 hover:border-[var(--hud-accent)] hover:bg-[var(--hud-secondary-hover-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)] disabled:cursor-not-allowed disabled:opacity-45';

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
        isDragOver ? 'border-[var(--hud-active-border)] ring-2 ring-[var(--hud-drop-ring)]' : '',
      ].join(' ')}
    >
      {/* Blueprint technical index strip */}
      <div className="flex items-center justify-between border-b border-[var(--hud-rule-soft)] bg-[var(--hud-strip)] px-3.5 py-1.5">
        <span className="font-tech text-[9px] font-bold tracking-[0.18em] text-[var(--hud-accent)] uppercase">
          FIG.01 // LOCAL ARCHIVE
        </span>
        <span className="font-tech text-[9px] font-semibold tracking-[0.14em] text-[var(--hud-accent-soft)] uppercase tabular-nums">
          {String(tracks.length).padStart(2, '0')}{' '}
          {tracks.length === 1 ? 'ITEM' : 'ITEMS'}
        </span>
      </div>

      {/* Main Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--hud-rule-soft)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="truncate text-[15px] font-bold tracking-[-0.02em] text-[var(--hud-ink)]">
            Local Library
          </h2>
          <span className="font-tech shrink-0 border border-[var(--hud-rule-medium)] bg-[var(--hud-well)] px-1.5 py-px text-[10px] font-semibold tabular-nums text-[var(--hud-accent)]">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
          </span>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close track library"
            title="Close"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-transparent text-[var(--hud-accent-soft)] transition-colors duration-150 hover:border-[var(--hud-rule-mid)] hover:bg-[var(--hud-active-bg)] hover:text-[var(--hud-active-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-focus-ring)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Segmented Switch Toolbar */}
      <div className="flex border-b border-[var(--hud-rule-medium)]">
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
            className={`${TOOLBAR_SEGMENT_CLASS} hover:bg-[var(--hud-danger-hover-bg)] hover:text-[var(--hud-danger-hover-ink)]`}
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
          className="font-tech flex items-center gap-2 border-b border-[var(--hud-rule-soft)] bg-[var(--hud-active-bg)] px-3.5 py-2 text-[10px] font-semibold tracking-[0.06em] text-[var(--hud-active-ink)] uppercase"
        >
          <LoaderCircle
            className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--hud-on-lime)]"
            aria-hidden="true"
          />
          <span>Parsing metadata &amp; cover tags…</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 border-b border-[var(--hud-danger-border)] bg-[var(--hud-danger-bg)] px-3.5 py-2 text-[11px] leading-snug text-[var(--hud-danger-ink)]"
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
          <div className="relative flex flex-col items-center gap-3 border border-dashed border-[var(--hud-rule-heavy)] bg-[var(--hud-well-glass)] px-5 py-5 text-center">
            {/* Corner registration marks */}
            <span aria-hidden="true" className="absolute -left-px -top-px h-2 w-2 border-l-2 border-t-2 border-[var(--hud-accent)]" />
            <span aria-hidden="true" className="absolute -right-px -top-px h-2 w-2 border-r-2 border-t-2 border-[var(--hud-accent)]" />
            <span aria-hidden="true" className="absolute -bottom-px -left-px h-2 w-2 border-b-2 border-l-2 border-[var(--hud-accent)]" />
            <span aria-hidden="true" className="absolute -bottom-px -right-px h-2 w-2 border-b-2 border-r-2 border-[var(--hud-accent)]" />

            <div
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-[var(--hud-rule-strong)] bg-[var(--hud-active-bg)]"
            >
              <FileMusic className="h-5 w-5 text-[var(--hud-on-lime)]" />
            </div>

            <div className="space-y-1.5">
              <p className="text-balance text-[13px] font-bold tracking-[-0.01em] text-[var(--hud-ink)]">
                Drop local audio &amp; .lrc files here
              </p>
              <p className="font-tech text-[9px] font-semibold tracking-[0.14em] text-[var(--hud-accent-soft)] uppercase">
                MP3 · FLAC · WAV · OGG · M4A · OPUS · LRC
              </p>
              <p className="text-[11px] leading-relaxed text-[var(--hud-muted)]">
                Decoded locally in browser. Sidecar <code className="font-tech text-[var(--hud-accent)]">.lrc</code> files pair automatically by filename.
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
                <Sparkles className="h-3.5 w-3.5 text-[var(--hud-accent)]" aria-hidden="true" />
                Load Demo Track
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:var(--hud-scrollbar-thumb)_transparent] [scrollbar-width:thin]">
          <ul className="divide-y divide-[var(--hud-rule-faint)]" aria-label="Local tracks">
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
                      'relative flex w-full items-center gap-2.5 px-3 py-2.5 pr-9 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--hud-focus-ring)]',
                      isCurrent
                        ? 'bg-[var(--hud-row-active-bg)]'
                        : 'bg-transparent hover:bg-[var(--hud-hover-faint)]',
                    ].join(' ')}
                  >
                    {isCurrent ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-[3px] bg-[var(--hud-row-active-rule)]"
                      />
                    ) : null}

                    {/* Index numeral */}
                    <span className="font-tech w-5 shrink-0 text-[10px] font-semibold tabular-nums text-[var(--hud-accent-soft)]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>

                    {/* Cover specimen */}
                    <span
                      aria-hidden="true"
                      className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[1px] border border-[var(--hud-rule-mid)] bg-[var(--hud-well)]"
                    >
                      {track.metadata.coverUrl ? (
                        <img
                          src={track.metadata.coverUrl}
                          alt=""
                          draggable={false}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Disc3 className="h-4 w-4 text-[var(--hud-accent-muted)]" />
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        {isCurrent ? (
                          <span
                            aria-hidden="true"
                            className={[
                              'h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[var(--hud-row-active-rule)]',
                              isPlaying ? 'motion-safe:animate-pulse' : 'opacity-50',
                            ].join(' ')}
                          />
                        ) : null}
                        <span
                          className={`truncate text-[13px] tracking-[-0.01em] ${
                            isCurrent
                              ? 'font-bold text-[var(--hud-row-active-ink)]'
                              : 'font-medium text-[var(--hud-ink)]'
                          }`}
                          title={title}
                        >
                          {title}
                        </span>
                      </span>
                      <span className="block truncate text-[11px] text-[var(--hud-muted)]">
                        {artist}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {album ? (
                          <span
                            className="max-w-[8rem] truncate border border-[var(--hud-rule-soft)] bg-[var(--hud-surface-soft)] px-1.5 py-px text-[9px] font-medium text-[var(--hud-accent)]"
                            title={album}
                          >
                            {album}
                          </span>
                        ) : null}
                        <span
                          className="font-tech border border-[var(--hud-rule-mid)] bg-[var(--hud-surface)] px-1.5 py-px text-[9px] font-bold tracking-[0.06em] text-[var(--hud-accent)]"
                          title={technicalBadge ?? formatLabel}
                        >
                          {formatLabel}
                        </span>
                        {hasLyrics ? (
                          <span className="font-tech bg-[var(--hud-brand-fill)] px-1.5 py-px text-[9px] font-bold tracking-[0.08em] text-[var(--hud-brand-on)]">
                            LRC
                          </span>
                        ) : null}
                      </span>
                    </span>

                    <span className="font-tech shrink-0 self-start pt-0.5 text-[10px] font-semibold tabular-nums text-[var(--hud-accent-soft)]">
                      {durationLabel}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => removeTrack(track.id)}
                    aria-label={`Remove ${title} from library`}
                    title="Remove from library"
                    className="absolute top-1/2 right-1.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[2px] border border-[var(--hud-rule-mid)] bg-[var(--hud-surface)] text-[var(--hud-accent)] opacity-0 transition hover:border-[var(--hud-danger-solid)] hover:bg-[var(--hud-danger-bg)] hover:text-[var(--hud-danger-hover-ink)] focus-visible:opacity-100 group-hover:opacity-100"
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
        <div className="font-tech flex shrink-0 items-center justify-between gap-2 border-t border-[var(--hud-rule-soft)] bg-[var(--hud-well-strong)] px-3.5 py-1.5 text-[9px] font-medium tracking-[0.08em] text-[var(--hud-muted)] uppercase">
          <span>
            <kbd className="border border-[var(--hud-rule-mid)] bg-[var(--hud-surface)] px-1 py-px text-[var(--hud-accent)]">
              SPACE
            </kbd>{' '}
            PLAY
          </span>
          <span className="hidden sm:inline">
            <kbd className="border border-[var(--hud-rule-mid)] bg-[var(--hud-surface)] px-1 py-px text-[var(--hud-accent)]">
              ←/→
            </kbd>{' '}
            ±5S
          </span>
          <span>
            <kbd className="border border-[var(--hud-rule-mid)] bg-[var(--hud-surface)] px-1 py-px text-[var(--hud-accent)]">
              M
            </kbd>{' '}
            MUTE
          </span>
        </div>
      ) : null}
    </aside>
  );
}
