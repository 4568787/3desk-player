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
  | '平静'
  | '深夜'
  | '心动'
  | '雨天'
  | '专注'
  | '怀旧'
  | '治愈'
  | '放松'
  | '孤独'
  | '通勤';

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

export interface ArchiveRecentPlay {
  id: string;
  trackId: string;
  group: '今天' | '昨天' | '本周';
  timeLabel: string;
  count: number;
  progress: number;
  resumeLabel: string;
}

export const ARCHIVE_TRACKS: ArchiveTrack[] = [
  {
    id: 't01',
    title: '晚风来信',
    artist: '林屿',
    album: '晚风来信',
    mood: '平静',
    duration: 222,
    cover: 'coast',
    note: '黄昏时循环，像把车窗摇下来。',
  },
  {
    id: 't02',
    title: '月球背面',
    artist: '温室信号',
    album: '失重花园',
    mood: '深夜',
    duration: 256,
    cover: 'moon',
    note: '关灯以后，适合一个人听。',
  },
  {
    id: 't03',
    title: '橘子汽水',
    artist: '白日梦社',
    album: '夏天慢慢',
    mood: '心动',
    duration: 198,
    cover: 'summer',
    note: '第一口气泡，想起某个夏天。',
  },
  {
    id: 't04',
    title: '雨落在旧书店',
    artist: '南岸电台',
    album: '潮汐之间',
    mood: '雨天',
    duration: 274,
    cover: 'rain',
    note: '雨声和翻页声之间，有一页没读完。',
  },
  {
    id: 't05',
    title: '夜航西飞',
    artist: '乔蓝',
    album: '夜航西飞',
    mood: '专注',
    duration: 243,
    cover: 'flight',
    note: '写东西时，循环了很多遍。',
  },
  {
    id: 't06',
    title: '十七岁的回声',
    artist: '林屿',
    album: '晚风来信',
    mood: '怀旧',
    duration: 236,
    cover: 'coast',
    note: '旧磁带里的声音，没有走远。',
  },
  {
    id: 't07',
    title: '六月花火',
    artist: '温室信号',
    album: '失重花园',
    mood: '治愈',
    duration: 208,
    cover: 'garden',
    note: '烟花在很远的地方亮了一下。',
  },
  {
    id: 't08',
    title: '静止的云',
    artist: '陈昼',
    album: '午后练习曲',
    mood: '放松',
    duration: 188,
    cover: 'study',
    note: '周日下午，窗帘被风轻轻吹起。',
  },
  {
    id: 't09',
    title: '蓝色房间',
    artist: '温室信号',
    album: '失重花园',
    mood: '孤独',
    duration: 233,
    cover: 'garden',
    note: '把灯光调暗，房间就变成了一片海。',
  },
  {
    id: 't10',
    title: '清晨第一班车',
    artist: '林屿',
    album: '晚风来信',
    mood: '通勤',
    duration: 205,
    cover: 'coast',
    note: '车窗上的雾气，还没散。',
  },
  {
    id: 't11',
    title: '潮汐之间',
    artist: '南岸电台',
    album: '潮汐之间',
    mood: '治愈',
    duration: 252,
    cover: 'tides',
    note: '潮水退下去，又慢慢回来。',
  },
];

export const FAVORITE_TRACK_IDS = ['t01', 't02', 't03', 't04', 't05', 't06'];
export const MOOD_FILTERS: Array<'全部' | ArchiveMood> = [
  '全部',
  '平静',
  '深夜',
  '心动',
  '雨天',
  '专注',
  '怀旧',
];

export const ARCHIVE_PLAYLISTS: ArchivePlaylist[] = [
  {
    id: 'night-letter',
    title: '深夜回信',
    description: '关灯以后，写给自己的几封信。让白天没有说完的话，在唱片转动时慢慢落地。',
    trackIds: ['t02', 't09', 't04', 't08', 't06', 't05'],
    updatedLabel: '1 月 1 日更新',
  },
  {
    id: 'commute-coffee',
    title: '通勤的第一杯咖啡',
    description: '在人群与日程之间，给自己留三分钟有节奏的路。',
    trackIds: ['t01', 't03', 't08', 't05', 't10', 't07'],
    updatedLabel: '1 月 1 日更新',
  },
  {
    id: 'rainy-bookstore',
    title: '雨天旧书店',
    description: '纸页、旧木柜、玻璃上的雨线与一点潮气。',
    trackIds: ['t04', 't08', 't01', 't06', 't11'],
    updatedLabel: '12 月 30 日更新',
  },
  {
    id: 'winter-loop',
    title: '2027 冬季循环',
    description: '新的日历翻开了，旧唱片还在转。',
    trackIds: ['t01', 't02', 't04', 't05', 't06', 't09'],
    updatedLabel: '1 月 1 日更新',
  },
  {
    id: 'weekend-slow',
    title: '周末慢放',
    description: '没有闹钟的早晨，和一张舍不得按暂停的唱片。',
    trackIds: ['t03', 't07', 't08', 't01', 't10'],
    updatedLabel: '12 月 28 日更新',
  },
];

export const RECENT_PLAYS: ArchiveRecentPlay[] = [
  { id: 'r01', trackId: 't01', group: '今天', timeLabel: '22:14', count: 1, progress: 0.68, resumeLabel: '继续 02:31' },
  { id: 'r02', trackId: 't02', group: '今天', timeLabel: '21:48', count: 2, progress: 0.14, resumeLabel: '继续 00:36' },
  { id: 'r03', trackId: 't03', group: '今天', timeLabel: '18:03', count: 1, progress: 0.83, resumeLabel: '继续 02:44' },
  { id: 'r04', trackId: 't04', group: '昨天', timeLabel: '23:16', count: 1, progress: 0.32, resumeLabel: '继续 01:28' },
  { id: 'r05', trackId: 't05', group: '昨天', timeLabel: '21:40', count: 4, progress: 0.91, resumeLabel: '继续 03:41' },
  { id: 'r06', trackId: 't06', group: '昨天', timeLabel: '08:12', count: 1, progress: 0.5, resumeLabel: '继续 01:58' },
  { id: 'r07', trackId: 't08', group: '本周', timeLabel: '周三 19:02', count: 1, progress: 0.61, resumeLabel: '继续 01:55' },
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
