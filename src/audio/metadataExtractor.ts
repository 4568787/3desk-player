import { getCover, lyricsToLrc, parseBlob } from 'music-metadata';
import type { ICommonMetadata, ILyricsTag, INativeTags } from 'music-metadata';
import type { LocalTrack, TrackMetadata } from '../types/audio';

const FALLBACK_ARTIST = 'Unknown Artist';
const FALLBACK_ALBUM = 'Local Files';

const NATIVE_LYRICS_TAG_IDS = new Set([
  'USLT',
  'ULT',
  'SYLT',
  'LYRICS',
  'UNSYNCEDLYRICS',
  '©LYR',
  'WM/LYRICS',
]);

function createTrackId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `track-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function stripFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot <= 0) {
    return fileName;
  }
  return fileName.slice(0, lastDot);
}

function toNonEmptyTrimmed(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function formatLyricsTag(tag: ILyricsTag): string | undefined {
  if (tag.syncText && tag.syncText.length > 0) {
    try {
      const lrc = lyricsToLrc(tag);
      const trimmed = toNonEmptyTrimmed(lrc);
      if (trimmed) return trimmed;
    } catch {
      // Fall through to plain text if conversion fails.
    }
  }
  return toNonEmptyTrimmed(tag.text);
}

function extractNativeLyrics(native: INativeTags | undefined): string | undefined {
  if (!native) return undefined;
  for (const tagList of Object.values(native)) {
    if (!Array.isArray(tagList)) continue;
    for (const tag of tagList) {
      if (!tag || typeof tag.id !== 'string') continue;
      if (!NATIVE_LYRICS_TAG_IDS.has(tag.id.toUpperCase())) continue;

      const value = tag.value;
      if (typeof value === 'string') {
        const trimmed = toNonEmptyTrimmed(value);
        if (trimmed) return trimmed;
      } else if (value && typeof value === 'object') {
        const record = value as { text?: unknown; syncText?: unknown };
        if (Array.isArray(record.syncText) && record.syncText.length > 0) {
          const converted = formatLyricsTag(value as ILyricsTag);
          if (converted) return converted;
        }
        if (typeof record.text === 'string') {
          const trimmed = toNonEmptyTrimmed(record.text);
          if (trimmed) return trimmed;
        }
      }
    }
  }
  return undefined;
}

function extractEmbeddedLyrics(
  common: ICommonMetadata,
  native: INativeTags | undefined,
): string | undefined {
  const lyricsTags = common.lyrics;
  if (lyricsTags && lyricsTags.length > 0) {
    // Prefer synchronized lyrics first.
    for (const tag of lyricsTags) {
      if (tag.syncText && tag.syncText.length > 0) {
        const synced = formatLyricsTag(tag);
        if (synced) return synced;
      }
    }
    // Fall back to unsynchronized common lyrics.
    for (const tag of lyricsTags) {
      const plain = toNonEmptyTrimmed(tag.text);
      if (plain) return plain;
    }
  }

  return extractNativeLyrics(native);
}

function resolveArtist(common: ICommonMetadata): string {
  try {
    const normalized = toNonEmptyTrimmed(common.getArtist());
    if (normalized) return normalized;
  } catch {
    // Ignore accessor failures and fall back to common.artist.
  }
  return toNonEmptyTrimmed(common.artist) ?? FALLBACK_ARTIST;
}

export async function extractTrackFromFile(
  file: File,
  sidecarLrc?: string,
): Promise<LocalTrack> {
  const objectUrl = URL.createObjectURL(file);
  const fallbackTitle = toNonEmptyTrimmed(stripFileExtension(file.name)) ?? file.name;

  let metadata: TrackMetadata = {
    title: fallbackTitle,
    artist: FALLBACK_ARTIST,
    album: FALLBACK_ALBUM,
  };

  let embeddedLrc: string | undefined;

  try {
    const parsed = await parseBlob(file, {
      duration: true,
      skipCovers: false,
    });

    const { common, format, tracks, native } = parsed;

    let coverUrl: string | undefined;
    let coverMime: string | undefined;

    const picture = getCover({ common, tracks });
    if (picture && picture.data && picture.data.byteLength > 0) {
      coverMime = picture.format || 'image/jpeg';
      const coverBlob = new Blob([new Uint8Array(picture.data)], { type: coverMime });
      coverUrl = URL.createObjectURL(coverBlob);
    }

    embeddedLrc = extractEmbeddedLyrics(common, native);

    metadata = {
      title: toNonEmptyTrimmed(common.title) ?? fallbackTitle,
      artist: resolveArtist(common),
      album: toNonEmptyTrimmed(common.album) ?? FALLBACK_ALBUM,
      albumArtist: toNonEmptyTrimmed(common.albumArtist),
      year: common.year,
      trackNumber: common.trackNumber,
      genre: common.genres && common.genres.length > 0 ? [...common.genres] : undefined,
      duration: format.duration,
      codec: format.codec,
      container: format.container,
      bitrate: format.bitrate,
      sampleRate: format.sampleRate,
      numberOfChannels: format.numberOfChannels,
      lossless: format.lossless,
      coverUrl,
      coverMime,
      embeddedLrc,
    };
  } catch (error) {
    console.warn(`[tunicate/audio] Failed to parse metadata for "${file.name}":`, error);
  }

  const normalizedSidecar = toNonEmptyTrimmed(sidecarLrc) ? sidecarLrc : undefined;
  let lrcRaw: string | undefined;
  let lrcSource: LocalTrack['lrcSource'];

  if (normalizedSidecar) {
    lrcRaw = normalizedSidecar;
    lrcSource = 'sidecar';
  } else if (embeddedLrc) {
    lrcRaw = embeddedLrc;
    lrcSource = 'embedded';
  }

  return {
    id: createTrackId(),
    fileName: file.name,
    fileSize: file.size,
    objectUrl,
    source: 'local',
    metadata,
    lrcRaw,
    lrcSource,
    addedAt: Date.now(),
  };
}

function safeRevokeBlobUrl(url: string | undefined): void {
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

export function revokeTrackUrls(track: LocalTrack): void {
  safeRevokeBlobUrl(track.objectUrl);
  safeRevokeBlobUrl(track.metadata.coverUrl);
}
