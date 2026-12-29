import { LineType, parse, parseEnhanced } from 'clrc';
import type { EnhancedLyricLine } from 'clrc';
import type {
  LrcWord,
  ParsedLrcDocument,
  ParsedLrcLine,
  ParsedLrcMetadata,
} from '../types/audio';

/**
 * Inline enhanced-LRC word timestamps, e.g. `<00:12.34>` or `<00:12.345>`.
 * Kept local so we don't depend on clrc internals.
 */
const ENHANCED_WORD_TAG = /<\d{2,}:\d{2}(?:\.\d{2,3})?>/g;

/** Strictly numeric `[offset:...]` payloads, e.g. `500`, `+500`, `-250`. */
const OFFSET_VALUE_PATTERN = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

const LRC_FILE_EXTENSION_PATTERN = /\.(?:lrc|txt)$/i;

interface IndexedParsedLine {
  line: ParsedLrcLine;
  /** Original parse order, used to keep the timestamp sort stable. */
  order: number;
}

function stripDirectory(fileName: string): string {
  const unified = fileName.replace(/\\/g, '/');
  const slashIndex = unified.lastIndexOf('/');
  return slashIndex >= 0 ? unified.slice(slashIndex + 1) : unified;
}

function normalizeStem(value: string): string {
  return stripDirectory(value.trim())
    .trim()
    .toLowerCase()
    .normalize('NFC');
}

/**
 * Normalizes a file name to a lookup stem for pairing `.lrc` sidecars with
 * audio files: directory stripped, extension removed, trimmed, lower-cased
 * and Unicode-normalized (so NFC/NFD file systems match each other).
 */
export function getFileStem(fileName: string): string {
  const base = stripDirectory(fileName.trim()).trim();
  const dotIndex = base.lastIndexOf('.');
  const withoutExtension = dotIndex >= 0 ? base.slice(0, dotIndex) : base;
  return withoutExtension.trim().toLowerCase().normalize('NFC');
}

/**
 * Finds the sidecar `.lrc` contents for an audio file.
 *
 * Looks up by `getFileStem(audioFileName)` and tolerates callers that built
 * the map with un-normalized keys (different casing, paths, or `.lrc` keys).
 */
export function matchSidecarLrc(
  audioFileName: string,
  lrcByStem: Map<string, string>,
): string | undefined {
  const stem = getFileStem(audioFileName);
  if (!stem || lrcByStem.size === 0) return undefined;

  const direct = lrcByStem.get(stem);
  if (direct !== undefined) return direct;

  for (const [key, value] of lrcByStem) {
    if (normalizeStem(key) === stem) return value;
    if (LRC_FILE_EXTENSION_PATTERN.test(key.trim()) && getFileStem(key) === stem) {
      return value;
    }
  }

  return undefined;
}

function parseOffsetMs(value: string): number | null {
  const cleaned = value.trim();
  if (!OFFSET_VALUE_PATTERN.test(cleaned)) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  const rounded = Math.round(parsed);
  // Normalize -0 so `offsetMs` is always a plain 0 when no shift applies.
  return rounded === 0 ? 0 : rounded;
}

/**
 * Removes inline enhanced-LRC word tags and collapses the whitespace they
 * leave behind. Plain lines without tags only need their edges trimmed.
 */
function toDisplayContent(content: string): string {
  const withoutTags = content.replace(ENHANCED_WORD_TAG, ' ');
  if (withoutTags === content) return content.trim();
  return withoutTags.replace(/\s+/g, ' ').trim();
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function stripWhitespace(value: string): string {
  return value.replace(/\s+/g, '');
}

/**
 * Formats milliseconds as `[mm:ss.xx]` (centisecond precision, matches the
 * subset of LRC that both clrc and react-lrc parse reliably).
 */
function formatTimestamp(startMs: number): string {
  const safeMs = Number.isFinite(startMs) ? Math.max(0, startMs) : 0;
  const totalCentiseconds = Math.floor(safeMs / 10);
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(
    centiseconds,
  ).padStart(2, '0')}]`;
}

/**
 * Parses arbitrary lyric text into a normalized document.
 *
 * - Metadata tags (`ti`, `ar`, `al`, `by`, `offset`) are extracted; any other
 *   `[key:value]` tag lands in `metadata.extra`.
 * - Synced lines (`LYRIC` / `ENHANCED_LYRIC`) get `startMs = max(0, start + offsetMs)`,
 *   are sorted stably by `startMs`, and keep enhanced word timings when valid.
 * - `normalizedLrc` is rebuilt from those clean lines so `<Lrc>` from
 *   `react-lrc` can render them without invalid lines breaking sync.
 * - `plainLines` collects untimed text so unsynced lyrics / plain `.txt`
 *   files still display.
 */
export function parseLrcDocument(raw: string): ParsedLrcDocument {
  const original = raw ?? '';
  // Strip a UTF-8 BOM and normalize line endings before handing text to clrc.
  const source = original.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const parsedLines = parse<string>(source);
  const enhancedParsedLines = parseEnhanced<string>(source);

  const metadata: ParsedLrcMetadata = { offsetMs: 0, extra: {} };

  // First pass: metadata (including `offset`, which every lyric line needs).
  for (const line of parsedLines) {
    if (line.type !== LineType.METADATA) continue;
    const key = line.key.trim();
    if (!key) continue;
    const value = line.value.trim();
    const lowerKey = key.toLowerCase();

    if (lowerKey === 'offset') {
      const parsedOffset = parseOffsetMs(value);
      if (parsedOffset !== null) metadata.offsetMs = parsedOffset;
      continue;
    }

    if (
      lowerKey === 'ti' ||
      lowerKey === 'ar' ||
      lowerKey === 'al' ||
      lowerKey === 'by'
    ) {
      if (value.length > 0) metadata[lowerKey] = value;
      continue;
    }

    metadata.extra[key] = value;
  }

  // Index enhanced lines per source line so multi-timestamp lines still pair
  // up in order. parseEnhanced marks plain lyric lines INVALID, so the plain
  // `parse` pass remains the source of truth for which lines are lyrics.
  const enhancedByLineNumber = new Map<number, EnhancedLyricLine[]>();
  for (const line of enhancedParsedLines) {
    if (line.type !== LineType.ENHANCED_LYRIC) continue;
    const bucket = enhancedByLineNumber.get(line.lineNumber);
    if (bucket) bucket.push(line);
    else enhancedByLineNumber.set(line.lineNumber, [line]);
  }

  const indexedLines: IndexedParsedLine[] = [];
  const untimedTextLines: string[] = [];
  const occurrencesByLineNumber = new Map<number, number>();
  let order = 0;

  for (const line of parsedLines) {
    if (line.type === LineType.INVALID) {
      const text = line.raw.trim();
      if (text.length > 0) untimedTextLines.push(text);
      continue;
    }
    if (line.type !== LineType.LYRIC) continue;

    const occurrence = occurrencesByLineNumber.get(line.lineNumber) ?? 0;
    occurrencesByLineNumber.set(line.lineNumber, occurrence + 1);

    const enhancedLine = enhancedByLineNumber.get(line.lineNumber)?.[occurrence];
    const isEnhanced =
      enhancedLine !== undefined &&
      enhancedLine.startMillisecond === line.startMillisecond;

    let content: string;
    let words: LrcWord[] | undefined;

    if (enhancedLine && isEnhanced) {
      // Joining the word chunks restores the original spacing (important for
      // CJK, where tags sit directly between characters). Only trust the word
      // timings when the chunks carry the entire line's text.
      const wordsText = collapseWhitespace(
        enhancedLine.words.map((word) => word.content).join(''),
      );
      const tagFreeContent = toDisplayContent(line.content);
      if (stripWhitespace(wordsText) === stripWhitespace(tagFreeContent)) {
        content = wordsText;
        if (enhancedLine.words.length > 0) {
          words = enhancedLine.words.map((word) => ({
            startMs: Math.max(0, word.startMillisecond + metadata.offsetMs),
            content: word.content,
          }));
        }
      } else {
        content = tagFreeContent;
      }
    } else {
      content = toDisplayContent(line.content);
    }

    const startMs = Math.max(0, line.startMillisecond + metadata.offsetMs);

    indexedLines.push({
      order,
      line: {
        id: `line-${line.lineNumber}-${occurrence}`,
        lineNumber: line.lineNumber,
        startMs,
        content,
        raw: line.raw,
        ...(words ? { words } : {}),
      },
    });
    order += 1;
  }

  // Stable sort by adjusted start time (clamped duplicates keep document order).
  indexedLines.sort(
    (a, b) => a.line.startMs - b.line.startMs || a.order - b.order,
  );

  const lines = indexedLines.map((entry) => entry.line);
  const hasSyncedLines = lines.length > 0;

  const normalizedLrc = hasSyncedLines
    ? lines
        .map((line) => `${formatTimestamp(line.startMs)}${line.content}`)
        .join('\n')
    : '';

  const plainLines = hasSyncedLines
    ? lines.map((line) => line.content).filter((text) => text.length > 0)
    : untimedTextLines;

  return {
    raw: original,
    normalizedLrc,
    hasSyncedLines,
    lines,
    plainLines,
    metadata,
  };
}

/**
 * Binary-searches the synced lines for the latest one that has started at
 * `currentTimeMs`. Returns `{ index: -1, line: null }` before the first
 * timestamp, for unsynced documents, or for a non-numeric time.
 */
export function getActiveLyricLine(
  doc: ParsedLrcDocument,
  currentTimeMs: number,
): { index: number; line: ParsedLrcLine | null } {
  const { lines } = doc;
  if (!doc.hasSyncedLines || lines.length === 0 || Number.isNaN(currentTimeMs)) {
    return { index: -1, line: null };
  }
  if (currentTimeMs < lines[0].startMs) {
    return { index: -1, line: null };
  }

  let low = 0;
  let high = lines.length - 1;
  let index = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].startMs <= currentTimeMs) {
      index = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (index < 0) return { index: -1, line: null };
  return { index, line: lines[index] };
}
