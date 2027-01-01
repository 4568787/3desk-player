export type ArchiveCoverKind =
  | 'coast'
  | 'moon'
  | 'summer'
  | 'rain'
  | 'flight'
  | 'garden'
  | 'study'
  | 'tides';

export type ArchiveMood =
  | 'Calm'
  | 'Late Night'
  | 'Crush'
  | 'Rainy'
  | 'Focus'
  | 'Nostalgic'
  | 'Healing'
  | 'Mellow'
  | 'Solitude'
  | 'Commute';

export interface ArchiveTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  mood: ArchiveMood;
  duration: number;
  cover: ArchiveCoverKind;
  note: string;
}

export interface ArchivePlaylist {
  id: string;
  title: string;
  description: string;
  trackIds: string[];
  updatedLabel: string;
}

export type ArchiveRecentGroup = 'Today' | 'Yesterday' | 'This Week';

export interface ArchiveRecentPlay {
  id: string;
  trackId: string;
  group: ArchiveRecentGroup;
  timeLabel: string;
  count: number;
  progress: number;
  resumeLabel: string;
}

export const ARCHIVE_TRACKS: ArchiveTrack[] = [
  {
    id: 't01',
    title: 'Evening Letter',
    artist: 'Lin Yu',
    album: 'Evening Letter',
    mood: 'Calm',
    duration: 222,
    cover: 'coast',
    note: 'On loop at dusk — like rolling the window down.',
  },
  {
    id: 't02',
    title: 'Far Side of the Moon',
    artist: 'Greenhouse Signal',
    album: 'Weightless Garden',
    mood: 'Late Night',
    duration: 256,
    cover: 'moon',
    note: 'Made for headphones after the lights go out.',
  },
  {
    id: 't03',
    title: 'Orange Soda',
    artist: 'Daydream Club',
    album: 'Slow Summer',
    mood: 'Crush',
    duration: 198,
    cover: 'summer',
    note: 'The first bubble of a summer I still remember.',
  },
  {
    id: 't04',
    title: 'Rain on the Old Bookshop',
    artist: 'Southbank Radio',
    album: 'Between Tides',
    mood: 'Rainy',
    duration: 274,
    cover: 'rain',
    note: 'Between the rain and a turning page, one page left unread.',
  },
  {
    id: 't05',
    title: 'Night Flight West',
    artist: 'Qiao Lan',
    album: 'Night Flight West',
    mood: 'Focus',
    duration: 243,
    cover: 'flight',
    note: 'On repeat whenever I sit down to write.',
  },
  {
    id: 't06',
    title: 'Echoes at Seventeen',
    artist: 'Lin Yu',
    album: 'Evening Letter',
    mood: 'Nostalgic',
    duration: 236,
    cover: 'coast',
    note: 'The old tape still remembers how we sounded.',
  },
  {
    id: 't07',
    title: 'June Fireworks',
    artist: 'Greenhouse Signal',
    album: 'Weightless Garden',
    mood: 'Healing',
    duration: 208,
    cover: 'garden',
    note: 'Somewhere far away, a firework lit up the sky.',
  },
  {
    id: 't08',
    title: 'Still Clouds',
    artist: 'Chen Zhou',
    album: 'Afternoon Etudes',
    mood: 'Mellow',
    duration: 188,
    cover: 'study',
    note: 'Sunday afternoon. The curtain lifts in the breeze.',
  },
  {
    id: 't09',
    title: 'The Blue Room',
    artist: 'Greenhouse Signal',
    album: 'Weightless Garden',
    mood: 'Solitude',
    duration: 233,
    cover: 'garden',
    note: 'Dim the lamps and the whole room becomes an ocean.',
  },
  {
    id: 't10',
    title: 'First Bus in the Morning',
    artist: 'Lin Yu',
    album: 'Evening Letter',
    mood: 'Commute',
    duration: 205,
    cover: 'coast',
    note: 'The fog on the bus window has not cleared yet.',
  },
  {
    id: 't11',
    title: 'Between Tides',
    artist: 'Southbank Radio',
    album: 'Between Tides',
    mood: 'Healing',
    duration: 252,
    cover: 'tides',
    note: 'The tide pulls back, then slowly returns.',
  },
];

export const FAVORITE_TRACK_IDS = ['t01', 't02', 't03', 't04', 't05', 't06'];
export const MOOD_FILTERS: Array<'All' | ArchiveMood> = [
  'All',
  'Calm',
  'Late Night',
  'Crush',
  'Rainy',
  'Focus',
  'Nostalgic',
];

export const ARCHIVE_PLAYLISTS: ArchivePlaylist[] = [
  {
    id: 'night-letter',
    title: 'Letters After Dark',
    description:
      'A few notes written to myself after lights out. Let the day settle, one record turn at a time.',
    trackIds: ['t02', 't09', 't04', 't08', 't06', 't05'],
    updatedLabel: 'Updated Jan 1',
  },
  {
    id: 'commute-coffee',
    title: 'First Coffee Commute',
    description: 'Three measured minutes of rhythm between the crowd and the day ahead.',
    trackIds: ['t01', 't03', 't08', 't05', 't10', 't07'],
    updatedLabel: 'Updated Jan 1',
  },
  {
    id: 'rainy-bookstore',
    title: 'Rainy Old Bookshop',
    description: 'Paper, old wood, rain on the glass, and a little damp in the air.',
    trackIds: ['t04', 't08', 't01', 't06', 't11'],
    updatedLabel: 'Updated Dec 30',
  },
  {
    id: 'winter-loop',
    title: 'Winter Loop 2027',
    description: 'A new calendar opens; the old records keep turning.',
    trackIds: ['t01', 't02', 't04', 't05', 't06', 't09'],
    updatedLabel: 'Updated Jan 1',
  },
  {
    id: 'weekend-slow',
    title: 'Slow Weekend',
    description: 'A morning without alarms and a record I cannot bring myself to pause.',
    trackIds: ['t03', 't07', 't08', 't01', 't10'],
    updatedLabel: 'Updated Dec 28',
  },
];

export const RECENT_PLAYS: ArchiveRecentPlay[] = [
  { id: 'r01', trackId: 't01', group: 'Today', timeLabel: '22:14', count: 1, progress: 0.68, resumeLabel: 'Resume 02:31' },
  { id: 'r02', trackId: 't02', group: 'Today', timeLabel: '21:48', count: 2, progress: 0.14, resumeLabel: 'Resume 00:36' },
  { id: 'r03', trackId: 't03', group: 'Today', timeLabel: '18:03', count: 1, progress: 0.83, resumeLabel: 'Resume 02:44' },
  { id: 'r04', trackId: 't04', group: 'Yesterday', timeLabel: '23:16', count: 1, progress: 0.32, resumeLabel: 'Resume 01:28' },
  { id: 'r05', trackId: 't05', group: 'Yesterday', timeLabel: '21:40', count: 4, progress: 0.91, resumeLabel: 'Resume 03:41' },
  { id: 'r06', trackId: 't06', group: 'Yesterday', timeLabel: '08:12', count: 1, progress: 0.5, resumeLabel: 'Resume 01:58' },
  { id: 'r07', trackId: 't08', group: 'This Week', timeLabel: 'Wed 19:02', count: 1, progress: 0.61, resumeLabel: 'Resume 01:55' },
];

const trackMap = new Map(ARCHIVE_TRACKS.map((track) => [track.id, track]));
const playlistMap = new Map(ARCHIVE_PLAYLISTS.map((playlist) => [playlist.id, playlist]));

export function getArchiveTrack(trackId: string): ArchiveTrack | undefined {
  return trackMap.get(trackId);
}

export function getArchivePlaylist(playlistId: string): ArchivePlaylist | undefined {
  return playlistMap.get(playlistId);
}

export function formatArchiveDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function playlistDuration(playlist: ArchivePlaylist): number {
  return playlist.trackIds.reduce((sum, trackId) => sum + (getArchiveTrack(trackId)?.duration ?? 0), 0);
}
