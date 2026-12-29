import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ChangeEvent, DragEvent, FC } from 'react';
import {
  AudioLines,
  CloudUpload,
  FileText,
  FileUp,
  FolderOpen,
  LocateFixed,
  TextAlignStart,
  X,
} from 'lucide-react';
import { Lrc, useRecoverAutoScrollImmediately } from 'react-lrc';
import type { LrcLine } from 'react-lrc';
import type { LyricsOverlayProps, LrcWord } from '../types/audio';
import { parseLrcDocument } from './lrcParser';

type LrcSource = NonNullable<LyricsOverlayProps['lrcSource']>;

interface SourceBadge {
  label: string;
  chipClassName: string;
  dotClassName: string;
}

const SOURCE_BADGES: Record<LrcSource, SourceBadge> = {
  embedded: {
    label: 'Embedded',
    chipClassName: 'border-[#554777]/35 bg-[#F6F8EC] text-[#554777]',
    dotClassName: 'bg-[#554777]',
  },
  sidecar: {
    label: 'Sidecar .lrc',
    chipClassName: 'border-[#554777] bg-[#F0F9C3] text-[#2C2342]',
    dotClassName: 'bg-[#554777]',
  },
  manual: {
    label: 'Manual .lrc',
    chipClassName: 'border-[#554777] bg-[#F0F9C3] text-[#2C2342]',
    dotClassName: 'bg-[#554777]',
  },
  demo: {
    label: 'Demo',
    chipClassName: 'border-[#554777] bg-[#554777] text-[#F0F9C3]',
    dotClassName: 'bg-[#F0F9C3]',
  },
};

const UNTAGGED_LYRICS_BADGE: SourceBadge = {
  label: 'Lyrics',
  chipClassName: 'border-[#554777]/30 bg-[#F6F8EC] text-[#554777]',
  dotClassName: 'bg-[#554777]',
};

const NO_LYRICS_BADGE: SourceBadge = {
  label: 'No Lyrics',
  chipClassName: 'border-[#554777]/20 bg-[#F6F8EC] text-[#6C6089]',
  dotClassName: 'bg-[#6C6089]/55',
};

const AUTO_SCROLL_RECOVER_INTERVAL_MS = 3000;
const FILE_ERROR_DISMISS_MS = 3200;
const ACCEPTED_LYRIC_FILE_PATTERN = /\.(?:lrc|txt)$/i;

const SCROLLBAR_CLASSES =
  '[scrollbar-width:thin] [scrollbar-color:rgba(85,71,119,0.28)_transparent] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-[#554777]/25 [&::-webkit-scrollbar-thumb:hover]:bg-[#554777]/45';

function formatClock(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function isAcceptedLyricFile(file: File): boolean {
  return (
    ACCEPTED_LYRIC_FILE_PATTERN.test(file.name.trim()) ||
    file.type.startsWith('text/')
  );
}

function hasDraggedFiles(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer || !dataTransfer.types) return false;
  const { types } = dataTransfer;
  for (let index = 0; index < types.length; index += 1) {
    if (types[index] === 'Files') return true;
  }
  return false;
}

interface LyricRowProps {
  active: boolean;
  content: string;
  startMillisecond: number;
  words?: LrcWord[];
  karaokeTimeMs: number;
  onSelect: (startMillisecond: number) => void;
}

const LyricRow = memo(function LyricRow({
  active,
  content,
  startMillisecond,
  words,
  karaokeTimeMs,
  onSelect,
}: LyricRowProps) {
  const hasWords = active && words !== undefined && words.length > 0;
  const hasText = content.length > 0;

  return (
    <button
      type="button"
      onClick={() => onSelect(startMillisecond)}
      aria-current={active ? 'true' : undefined}
      title={`Jump to ${formatClock(startMillisecond)}`}
      className={[
        'group relative flex w-full items-start gap-2.5 border-b border-transparent px-3 py-2 text-left outline-none transition-colors duration-150',
        'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#554777]',
        active
          ? 'border-[#554777]/20 bg-[#F0F9C3] text-[#2C2342]'
          : 'text-[#554777]/65 hover:bg-[#F0F9C3]/45 hover:text-[#2C2342]',
      ].join(' ')}
    >
      {active ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-[3px] bg-[#554777]"
        />
      ) : null}

      <span
        className={[
          'min-w-0 flex-1 break-words',
          active
            ? 'text-[16px] font-bold leading-7 tracking-[-0.015em] text-[#2C2342] sm:text-[17px] sm:leading-8'
            : 'text-[14px] font-medium leading-6 sm:text-[15px]',
        ].join(' ')}
      >
        {hasWords ? (
          words.map((word, wordIndex) => (
            <span
              key={`${wordIndex}-${word.startMs}`}
              className={
                word.startMs <= karaokeTimeMs
                  ? 'text-[#2C2342] transition-colors duration-150'
                  : 'text-[#554777]/45 transition-colors duration-150'
              }
            >
              {word.content}
            </span>
          ))
        ) : hasText ? (
          content
        ) : (
          <span aria-hidden="true" className="font-tech text-[#554777]/45">
            ···
          </span>
        )}
      </span>

      <span
        aria-hidden="true"
        className={[
          'font-tech mt-1 shrink-0 px-1.5 py-0.5 text-[9px] font-bold tabular-nums transition-opacity duration-150',
          active
            ? 'bg-[#554777] text-[#F0F9C3] opacity-100'
            : 'border border-[#554777]/25 bg-[#FCFDF7] text-[#554777] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
        ].join(' ')}
      >
        {formatClock(startMillisecond)}
      </span>
    </button>
  );
});

export const LyricsOverlay: FC<LyricsOverlayProps> = ({
  lrcRaw,
  lrcSource,
  trackTitle,
  trackArtist,
  currentTimeMs,
  isPlaying,
  onSeekSeconds,
  onAttachLrcFile,
  onClose,
}) => {
  const doc = useMemo(() => parseLrcDocument(lrcRaw ?? ''), [lrcRaw]);
  const { signal, recoverAutoScrollImmediately } =
    useRecoverAutoScrollImmediately();

  const [autoScroll, setAutoScroll] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const seekRef = useRef(onSeekSeconds);

  useEffect(() => {
    seekRef.current = onSeekSeconds;
  }, [onSeekSeconds]);

  const hasSyncedLines = doc.hasSyncedLines && doc.lines.length > 0;
  const hasUnsyncedLines = doc.plainLines.length > 0;
  const hasLyrics = hasSyncedLines || hasUnsyncedLines;

  useEffect(() => {
    setAutoScroll(true);
    setFileError(null);
    recoverAutoScrollImmediately();
  }, [doc, recoverAutoScrollImmediately]);

  useEffect(() => {
    if (fileError === null) return;
    const timer = window.setTimeout(
      () => setFileError(null),
      FILE_ERROR_DISMISS_MS,
    );
    return () => window.clearTimeout(timer);
  }, [fileError]);

  const handleAutoScrollChange = useCallback(
    ({ autoScroll: nextAutoScroll }: { autoScroll: boolean }) => {
      setAutoScroll(nextAutoScroll);
    },
    [],
  );

  const handleSelectLine = useCallback(
    (startMillisecond: number) => {
      const safeStart = Number.isFinite(startMillisecond)
        ? Math.max(0, startMillisecond)
        : 0;
      seekRef.current(safeStart / 1000);
      recoverAutoScrollImmediately();
    },
    [recoverAutoScrollImmediately],
  );

  const handleSyncToCurrent = useCallback(() => {
    setAutoScroll(true);
    recoverAutoScrollImmediately();
  }, [recoverAutoScrollImmediately]);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const attachFile = useCallback(
    (file: File) => {
      if (!isAcceptedLyricFile(file)) {
        setFileError('Please choose a .lrc or plain .txt lyrics file.');
        return;
      }
      setFileError(null);
      onAttachLrcFile(file);
    },
    [onAttachLrcFile],
  );

  const handleFileInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) attachFile(file);
    },
    [attachFile],
  );

  const handleDragEnter = useCallback((event: DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }, []);

  const handleDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDragLeave = useCallback((event: DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(event.dataTransfer)) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      if (!hasDraggedFiles(event.dataTransfer)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      const file = event.dataTransfer.files?.[0];
      if (file) attachFile(file);
    },
    [attachFile],
  );

  const renderLine = useCallback(
    ({ index, active, line }: { index: number; active: boolean; line: LrcLine }) => {
      const docLine = doc.lines[index];
      const words = docLine?.words;
      const content = line.content.trim();
      return (
        <LyricRow
          active={active}
          content={content}
          startMillisecond={line.startMillisecond}
          words={words}
          karaokeTimeMs={
            active && words !== undefined && words.length > 0 ? currentTimeMs : 0
          }
          onSelect={handleSelectLine}
        />
      );
    },
    [doc, currentTimeMs, handleSelectLine],
  );

  const trimmedTitle = trackTitle?.trim();
  const trimmedArtist = trackArtist?.trim();
  const title = trimmedTitle || 'Untitled track';
  const subtitle = trimmedArtist || (trimmedTitle ? 'Unknown artist' : 'Local playback');

  const badge: SourceBadge = !hasLyrics
    ? NO_LYRICS_BADGE
    : lrcSource
      ? SOURCE_BADGES[lrcSource]
      : UNTAGGED_LYRICS_BADGE;

  return (
    <section
      aria-label="Lyrics"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={[
        'swiss-panel pointer-events-auto relative flex max-h-[calc(100vh-21.5rem)] w-80 flex-col overflow-hidden rounded-[2px] text-[#2C2342] transition-colors duration-150 sm:w-[22.5rem] lg:max-h-[calc(100vh-13.5rem)]',
        isDragging ? 'border-[#554777] ring-2 ring-[#554777]/35' : '',
      ].join(' ')}
    >
      {/* Blueprint index strip */}
      <div className="flex shrink-0 items-center justify-between border-b border-[#554777]/20 bg-[#F0F9C3]/60 px-3.5 py-1.5">
        <span className="font-tech text-[9px] font-bold tracking-[0.18em] text-[#554777] uppercase">
          FIG.02 // LYRIC TRANSCRIPT
        </span>
        <span className="font-tech text-[9px] font-semibold tracking-[0.14em] text-[#554777]/80 uppercase">
          {hasSyncedLines ? 'TIMECODE SYNC' : hasUnsyncedLines ? 'PLAIN TEXT' : 'EMPTY'}
        </span>
      </div>

      {/* Header */}
      <header className="flex shrink-0 flex-col gap-2.5 border-b border-[#554777]/20 px-3.5 py-2.5">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-[2px] border border-[#554777]/35 bg-[#F0F9C3] text-[#554777]"
            >
              <AudioLines className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <h2
                className="truncate text-[14px] font-bold tracking-[-0.015em] text-[#2C2342]"
                title={title}
              >
                {title}
              </h2>
              <p className="truncate text-[11px] text-[#6C6089]" title={subtitle}>
                {subtitle}
              </p>
            </div>
          </div>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close lyrics"
              title="Close lyrics"
              className="grid size-7 shrink-0 place-items-center rounded-[2px] border border-transparent text-[#554777]/75 outline-none transition-colors hover:border-[#554777]/30 hover:bg-[#F0F9C3] hover:text-[#2C2342] focus-visible:ring-2 focus-visible:ring-[#554777]"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span
            className={[
              'font-tech inline-flex min-w-0 items-center gap-1.5 rounded-[2px] border px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] uppercase',
              badge.chipClassName,
            ].join(' ')}
          >
            <span
              aria-hidden="true"
              className={[
                'size-1.5 shrink-0 rounded-[1px]',
                badge.dotClassName,
                isPlaying && hasLyrics ? 'motion-safe:animate-pulse' : '',
              ].join(' ')}
            />
            <span className="truncate">{badge.label}</span>
          </span>

          <button
            type="button"
            onClick={openFilePicker}
            className="font-tech inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#554777]/30 bg-[#FCFDF7] px-2.5 py-1 text-[10px] font-semibold tracking-[0.08em] text-[#554777] uppercase outline-none transition-colors hover:border-[#554777] hover:bg-[#F0F9C3] hover:text-[#2C2342] focus-visible:ring-2 focus-visible:ring-[#554777]"
          >
            <FileUp className="size-3" aria-hidden="true" />
            Load .lrc
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".lrc,.txt"
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
            onChange={handleFileInputChange}
          />
        </div>
      </header>

      {fileError !== null ? (
        <div
          role="alert"
          className="border-b border-[#B43B4A]/30 bg-[#FDF2F3] px-3.5 py-2 text-xs leading-5 text-[#8F2835]"
        >
          {fileError}
        </div>
      ) : null}

      {hasSyncedLines ? (
        <div className="relative flex h-[min(48vh,25rem)] min-h-0 shrink flex-col bg-[#FCFDF7]">
          <Lrc
            lrc={doc.normalizedLrc}
            currentMillisecond={currentTimeMs}
            verticalSpace
            recoverAutoScrollInterval={AUTO_SCROLL_RECOVER_INTERVAL_MS}
            recoverAutoScrollSingal={signal}
            onAutoScrollChange={handleAutoScrollChange}
            lineRenderer={renderLine}
            className={[
              'min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1',
              '[mask-image:linear-gradient(to_bottom,transparent_0%,black_10%,black_90%,transparent_100%)]',
              SCROLLBAR_CLASSES,
            ].join(' ')}
          />

          {!autoScroll ? (
            <button
              type="button"
              onClick={handleSyncToCurrent}
              className="font-tech absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-[2px] border border-[#554777] bg-[#554777] px-3 py-1.5 text-[10px] font-bold tracking-[0.1em] text-[#F0F9C3] uppercase shadow-[3px_3px_0_rgba(85,71,119,0.2)] outline-none transition-colors hover:bg-[#433761] focus-visible:ring-2 focus-visible:ring-[#554777]"
            >
              <LocateFixed className="size-3.5" aria-hidden="true" />
              Sync to current
            </button>
          ) : null}
        </div>
      ) : hasUnsyncedLines ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="font-tech flex shrink-0 items-center gap-2 border-b border-[#554777]/15 bg-[#F6F8EC]/70 px-3.5 py-2 text-[10px] font-semibold tracking-[0.08em] text-[#6C6089] uppercase">
            <TextAlignStart className="size-3.5 text-[#554777]" aria-hidden="true" />
            <span>Unsynced lyrics</span>
            <span aria-hidden="true">·</span>
            <span>No timestamps</span>
          </div>
          <div
            className={[
              'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3',
              '[mask-image:linear-gradient(to_bottom,black_0%,black_90%,transparent_100%)]',
              SCROLLBAR_CLASSES,
            ].join(' ')}
          >
            <div className="space-y-1.5">
              {doc.plainLines.map((text, index) => (
                <p
                  key={`plain-${index}`}
                  className="whitespace-pre-wrap break-words text-[14px] leading-7 text-[#2C2342]/90"
                >
                  {text}
                </p>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="p-3.5">
          <div className="relative flex flex-col items-center justify-center gap-3 border border-dashed border-[#554777]/40 bg-[#F6F8EC]/85 px-5 py-7 text-center">
            <span aria-hidden="true" className="absolute -left-px -top-px h-2 w-2 border-l-2 border-t-2 border-[#554777]" />
            <span aria-hidden="true" className="absolute -right-px -top-px h-2 w-2 border-r-2 border-t-2 border-[#554777]" />
            <span aria-hidden="true" className="absolute -bottom-px -left-px h-2 w-2 border-b-2 border-l-2 border-[#554777]" />
            <span aria-hidden="true" className="absolute -bottom-px -right-px h-2 w-2 border-b-2 border-r-2 border-[#554777]" />

            <span
              aria-hidden="true"
              className="grid size-11 place-items-center rounded-[2px] border border-[#554777]/35 bg-[#F0F9C3] text-[#554777]"
            >
              <CloudUpload className="size-5" />
            </span>
            <div className="space-y-1">
              <p className="text-[13px] font-semibold text-[#2C2342]">
                No lyrics for this track yet
              </p>
              <p className="mx-auto max-w-[15rem] text-[11px] leading-5 text-[#6C6089]">
                Drop a <code className="font-tech font-semibold text-[#554777]">.lrc</code> file
                here, or browse to synchronize line by line.
              </p>
            </div>
            <button
              type="button"
              onClick={openFilePicker}
              className="font-tech inline-flex items-center gap-1.5 rounded-[2px] border border-[#554777] bg-[#554777] px-3 py-1.5 text-[10px] font-semibold tracking-[0.1em] text-[#F0F9C3] uppercase outline-none transition-colors hover:bg-[#433761] focus-visible:ring-2 focus-visible:ring-[#554777]"
            >
              <FolderOpen className="size-3.5" aria-hidden="true" />
              Browse .lrc file
            </button>
            <p className="font-tech flex items-center gap-1.5 text-[10px] text-[#6C6089]">
              <FileText className="size-3 text-[#554777]" aria-hidden="true" />
              PLAIN .TXT SUPPORTED
            </p>
          </div>
        </div>
      )}

      {isDragging ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#554777] bg-[#F0F9C3]/92 px-6 text-center backdrop-blur-xs">
          <span className="grid size-11 place-items-center rounded-[2px] border border-[#554777] bg-[#554777] text-[#F0F9C3]">
            <CloudUpload className="size-5" aria-hidden="true" />
          </span>
          <p className="font-tech text-xs font-bold tracking-[0.1em] text-[#2C2342] uppercase">
            Drop to attach lyrics
          </p>
          <p className="text-[11px] leading-5 text-[#554777]">
            .lrc or .txt — timestamps stay in sync with playback
          </p>
        </div>
      ) : null}
    </section>
  );
};
