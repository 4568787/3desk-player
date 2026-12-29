import type { LocalTrack, TrackMetadata } from '../types/audio';

/**
 * Format seconds as `m:ss` (or `h:mm:ss` for long tracks).
 */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const paddedSeconds = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSeconds}`;
  }
  return `${minutes}:${paddedSeconds}`;
}

/**
 * Format a playback rate as a compact pill label: `0.75x`, `1x`, `1.25x`, `1.5x`.
 */
export function formatRate(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '1x';
  const rounded = Math.round(rate * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : String(rounded)}x`;
}

/**
 * Human friendly container/codec label such as `FLAC`, `MP3`, `WAV`, `AAC`.
 */
export function getCodecLabel(metadata?: TrackMetadata | null): string {
  if (!metadata) return '';
  const codec = (metadata.codec ?? '').trim();
  const container = (metadata.container ?? '').trim();
  const haystack = `${codec} ${container}`.toLowerCase();
  if (!haystack.trim()) return '';

  if (haystack.includes('flac')) return 'FLAC';
  if (haystack.includes('alac')) return 'ALAC';
  if (haystack.includes('opus')) return 'OPUS';
  if (haystack.includes('vorbis') || haystack.includes('ogg')) return 'OGG';
  if (haystack.includes('wave') || haystack.includes('wav') || haystack.includes('pcm')) {
    return 'WAV';
  }
  if (haystack.includes('aac')) return 'AAC';
  if (haystack.includes('mp3') || haystack.includes('mpeg')) return 'MP3';
  if (haystack.includes('webm')) return 'WEBM';
  if (haystack.includes('mp4') || haystack.includes('m4a')) return 'M4A';

  const fallback = codec || container;
  return fallback ? fallback.toUpperCase().slice(0, 12) : '';
}

export function getFormatLabel(metadata?: TrackMetadata | null): string {
  return getCodecLabel(metadata) || 'AUDIO';
}

function formatSampleRate(sampleRate: number): string {
  return (sampleRate / 1000).toFixed(1).replace(/\.0$/, '');
}

/**
 * Technical micro-badge shown next to the track info, e.g. `FLAC · 44.1kHz`
 * for lossless sources or `MP3 · 320kbps` for lossy ones.
 */
export function formatTechnicalBadge(
  metadata?: TrackMetadata | null,
): string | null {
  if (!metadata) return null;
  const parts: string[] = [];

  const codecLabel = getCodecLabel(metadata);
  if (codecLabel) parts.push(codecLabel);

  const sampleRateLabel =
    typeof metadata.sampleRate === 'number' &&
    Number.isFinite(metadata.sampleRate) &&
    metadata.sampleRate > 0
      ? `${formatSampleRate(metadata.sampleRate)}kHz`
      : null;
  const bitrateLabel =
    typeof metadata.bitrate === 'number' &&
    Number.isFinite(metadata.bitrate) &&
    metadata.bitrate > 0
      ? `${Math.round(metadata.bitrate / 1000)}kbps`
      : null;

  if (metadata.lossless && sampleRateLabel) {
    parts.push(sampleRateLabel);
  } else if (bitrateLabel) {
    parts.push(bitrateLabel);
  } else if (sampleRateLabel) {
    parts.push(sampleRateLabel);
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

export function trackHasLyrics(track: LocalTrack): boolean {
  return Boolean(track.lrcRaw && track.lrcRaw.trim().length > 0);
}
