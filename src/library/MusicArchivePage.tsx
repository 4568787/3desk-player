import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Disc3,
  FolderHeart,
  Heart,
  ListMusic,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { usePlayer } from '../player';
import { ArchiveCover } from './ArchiveCover';
import {
  ARCHIVE_PLAYLISTS,
  ARCHIVE_TRACKS,
  FAVORITE_TRACK_IDS,
  MOOD_FILTERS,
  RECENT_PLAYS,
  formatArchiveDuration,
  getArchivePlaylist,
  getArchiveTrack,
  playlistDuration,
  type ArchiveMood,
  type ArchivePlaylist,
  type ArchiveTrack,
} from './sampleArchive';
import './musicArchive.css';

type ArchiveTab = 'favorites' | 'recent' | 'playlists' | 'settings';
type MoodFilter = '全部' | ArchiveMood;

const NAV_ITEMS = [
  { id: 'favorites', index: '01', label: '收藏', en: 'FAVORITES', icon: Heart },
  { id: 'recent', index: '02', label: '最近播放', en: 'RECENTLY PLAYED', icon: Clock3 },
  { id: 'playlists', index: '03', label: '自建歌单', en: 'PLAYLISTS', icon: ListMusic },
  { id: 'settings', index: '04', label: '设置', en: 'SETTINGS', icon: Settings },
] as const satisfies ReadonlyArray<{
  id: ArchiveTab;
  index: string;
  label: string;
  en: string;
  icon: typeof Heart;
}>;

const SECTION_COPY: Record<
  ArchiveTab,
  { index: string; eyebrow: string; title: string; english: string; lead: string; countLabel?: string }
> = {
  favorites: {
    index: '01',
    eyebrow: 'COLLECTION',
    title: '收藏',
    english: 'Favorites',
    lead: '把舍不得跳过的，收入这间私人档案室。',
    countLabel: '张唱片已入藏',
  },
  recent: {
    index: '02',
    eyebrow: 'LISTENING LOG',
    title: '最近播放',
    english: 'Recently played',
    lead: '唱片转过以后，时间的针脚留在这里。',
    countLabel: '条收听记录',
  },
  playlists: {
    index: '03',
    eyebrow: 'PLAYLISTS',
    title: '自建歌单',
    english: 'Your playlists',
    lead: '按自己的方式，把唱片装进不同的封套。',
    countLabel: '本私人歌单',
  },
  settings: {
    index: '04',
    eyebrow: 'PREFERENCES',
    title: '设置',
    english: 'Preferences',
    lead: '把听音乐的方式，调成自己的习惯。',
  },
};

const LISTENING_TRACE = [
  { label: '08:12', position: 12 },
  { label: '12:30', position: 36 },
  { label: '18:03', position: 67 },
  { label: '22:14', position: 90 },
];

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5];

const REPEAT_LABELS = {
  off: '不循环',
  all: '列表循环',
  one: '单曲循环',
} as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function matchesQuery(track: ArchiveTrack | undefined, query: string): boolean {
  if (!query.trim()) return true;
  if (!track) return false;
  const needle = query.trim().toLowerCase();
  return [track.title, track.artist, track.album, track.mood]
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

function localizeOutputLabel(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('silent')) return '静音监听';
  if (lower.includes('system default')) return '系统默认输出';
  return label;
}

function ArchiveMasthead({
  tab,
  count,
}: {
  tab: ArchiveTab;
  count?: number;
}) {
  const meta = SECTION_COPY[tab];

  return (
    <header className="archive-masthead">
      <div className="archive-masthead__copy">
        <div className="archive-kicker">
          <span className="archive-kicker__index">{meta.index}</span>
          <span>{meta.eyebrow}</span>
        </div>
        <div className="archive-title-row">
          <h1 className="archive-title">{meta.title}</h1>
          <span className="archive-title__en">{meta.english}</span>
          {typeof count === 'number' ? (
            <div className="archive-title-count" aria-label={`${count} ${meta.countLabel ?? ''}`}>
              <strong>{pad2(count)}</strong>
              <span>{meta.countLabel}</span>
            </div>
          ) : null}
        </div>
        <p className="archive-lead">{meta.lead}</p>
      </div>
      <div className="archive-seal" aria-hidden="true">
        <span className="archive-seal__top">TUNICATE</span>
        <strong>ARCHIVE</strong>
        <span className="archive-seal__bottom">PRIVATE · 2027</span>
      </div>
    </header>
  );
}

function ArchiveButton({
  children,
  variant = 'outline',
  onClick,
  title,
}: {
  children: React.ReactNode;
  variant?: 'solid' | 'outline' | 'ghost';
  onClick?: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      className={`archive-button archive-button--${variant}`}
      onClick={onClick}
      title={title}
    >
      {children}
    </button>
  );
}

function ArchiveTrackRow({
  track,
  index,
  favorite,
  selected,
  onSelect,
  onToggleFavorite,
  onPlay,
}: {
  track: ArchiveTrack;
  index: number;
  favorite: boolean;
  selected: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onPlay: () => void;
}) {
  const handleRowKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect();
    }
  };

  return (
    <div
      className={`archive-track-row${selected ? ' is-selected' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`选择 ${track.title}，${track.artist}`}
      onClick={onSelect}
      onKeyDown={handleRowKeyDown}
    >
      <span className="archive-track-row__index">{pad2(index + 1)}</span>
      <div className="archive-track-row__cover">
        <ArchiveCover kind={track.cover} size="small" />
      </div>
      <div className="archive-track-row__copy">
        <strong>{track.title}</strong>
        <span>
          {track.artist} <i>·</i> {track.album}
        </span>
      </div>
      <span className="archive-mood-tag">{track.mood}</span>
      <span className="archive-track-row__duration">{formatArchiveDuration(track.duration)}</span>
      <div className="archive-track-row__actions">
        <button
          type="button"
          className={`archive-icon-button archive-icon-button--heart${favorite ? ' is-active' : ''}`}
          aria-label={favorite ? `取消收藏 ${track.title}` : `收藏 ${track.title}`}
          aria-pressed={favorite}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
        >
          <Heart size={16} strokeWidth={1.8} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="archive-icon-button archive-icon-button--play"
          aria-label={`播放 ${track.title}`}
          onClick={(event) => {
            event.stopPropagation();
            onPlay();
          }}
        >
          <Play size={15} strokeWidth={2} fill="currentColor" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function ArchivePlaylistMosaic({
  playlist,
  variant = 'card',
}: {
  playlist: ArchivePlaylist;
  variant?: 'card' | 'hero';
}) {
  const covers = playlist.trackIds.slice(0, 4).map((trackId) => getArchiveTrack(trackId)?.cover ?? 'coast');

  return (
    <div className={`archive-mosaic archive-mosaic--${variant}`} aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => (
        <ArchiveCover key={`${playlist.id}-${index}`} kind={covers[index] ?? covers[0] ?? 'coast'} size="small" />
      ))}
    </div>
  );
}

function ArchiveSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`archive-switch${checked ? ' is-on' : ''}`}
      onClick={onChange}
    >
      <span className="archive-switch__knob" aria-hidden="true" />
      <span className="archive-switch__state" aria-hidden="true">
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

function ArchiveDock() {
  const {
    currentTrack,
    tracks,
    isPlaying,
    isLoading,
    isImporting,
    togglePlay,
    nextTrack,
    prevTrack,
    currentTime,
    duration,
    loadDemoTrack,
    shuffle,
    toggleShuffle,
    repeatMode,
    cycleRepeatMode,
  } = usePlayer();

  const hasTrack = Boolean(currentTrack);
  const title = currentTrack?.metadata.title?.trim() || 'Tidepool Signals';
  const artist = currentTrack?.metadata.artist?.trim() || 'Tunicate Ensemble';
  const album = currentTrack?.metadata.album?.trim() || 'Depth Studies';
  const total = hasTrack ? duration || currentTrack?.metadata.duration || 0 : 0;
  const progress = total > 0 ? Math.min(1, Math.max(0, currentTime / total)) : 0;
  const stateLabel = !hasTrack ? 'DEMO RECORD · READY' : isPlaying ? 'NOW SPINNING' : 'PAUSED';
  const busy = isLoading || isImporting;
  const repeatLabel = REPEAT_LABELS[repeatMode];

  const handlePrimary = () => {
    if (!hasTrack) {
      void loadDemoTrack();
      return;
    }
    togglePlay();
  };

  return (
    <footer className="archive-dock" aria-label="当前播放">
      <div className="archive-dock__track">
        <div className="archive-dock__cover">
          {currentTrack?.metadata.coverUrl ? (
            <img src={currentTrack.metadata.coverUrl} alt="" />
          ) : (
            <ArchiveCover kind="tides" size="small" />
          )}
        </div>
        <div className="archive-dock__meta">
          <span className="archive-dock__state">{stateLabel}</span>
          <strong>{title}</strong>
          <span>
            {artist} <i>·</i> {album}
          </span>
        </div>
      </div>

      <div className="archive-dock__transport">
        <div className="archive-dock__controls">
          <button
            type="button"
            className="archive-icon-button archive-dock__skip"
            aria-label="上一首"
            disabled={!hasTrack || tracks.length < 2}
            onClick={prevTrack}
          >
            <SkipBack size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="archive-dock__primary"
            aria-label={!hasTrack ? '播放示例曲目' : isPlaying ? '暂停' : '播放'}
            onClick={handlePrimary}
            disabled={busy}
          >
            {isPlaying ? <Pause size={18} fill="currentColor" aria-hidden="true" /> : <Play size={18} fill="currentColor" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="archive-icon-button archive-dock__skip"
            aria-label="下一首"
            disabled={!hasTrack || tracks.length < 2}
            onClick={nextTrack}
          >
            <SkipForward size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="archive-dock__timeline">
          <span>{formatArchiveDuration(currentTime)}</span>
          <div className="archive-dock__progress" aria-hidden="true">
            <span style={{ width: `${progress * 100}%` }} />
          </div>
          <span>{formatArchiveDuration(total)}</span>
        </div>
      </div>

      <div className="archive-dock__extras">
        <button
          type="button"
          className={`archive-dock__toggle${shuffle ? ' is-active' : ''}`}
          aria-label="随机播放"
          aria-pressed={shuffle}
          title={shuffle ? '随机播放：开' : '随机播放：关'}
          onClick={toggleShuffle}
        >
          <Shuffle size={15} aria-hidden="true" />
          <span>SHUFFLE</span>
        </button>
        <button
          type="button"
          className={`archive-dock__toggle${repeatMode !== 'off' ? ' is-active' : ''}`}
          aria-label={`循环模式：${repeatLabel}`}
          title={`循环模式：${repeatLabel}`}
          onClick={cycleRepeatMode}
        >
          <RotateCcw size={15} aria-hidden="true" />
          <span>{repeatLabel}</span>
        </button>
      </div>
    </footer>
  );
}

export function MusicArchivePage({ onExit }: { onExit: () => void }) {
  const {
    volume,
    setVolume,
    playbackRate,
    setPlaybackRate,
    shuffle,
    toggleShuffle,
    repeatMode,
    cycleRepeatMode,
    outputDevices,
    activeOutputSinkId,
    selectOutputSink,
  } = usePlayer();

  const [tab, setTab] = useState<ArchiveTab>('favorites');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([...FAVORITE_TRACK_IDS]);
  const [selectedTrackId, setSelectedTrackId] = useState(FAVORITE_TRACK_IDS[0] ?? 't01');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [moodFilter, setMoodFilter] = useState<MoodFilter>('全部');
  const [query, setQuery] = useState('');
  const [reduceMotion, setReduceMotion] = useState(false);
  const [interfaceSounds, setInterfaceSounds] = useState(true);
  const [notice, setNotice] = useState('');
  const [favoriteSaved, setFavoriteSaved] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const notify = (message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(''), 2600);
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || Boolean(target?.isContentEditable);

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if (event.key === 'Escape') {
        if (target === searchRef.current) {
          searchRef.current?.blur();
          if (query) setQuery('');
        } else if (selectedPlaylistId) {
          setSelectedPlaylistId(null);
        } else {
          onExit();
        }
        return;
      }

      if (typing || event.altKey || event.ctrlKey || event.metaKey) return;
      const shortcutIndex = Number(event.key) - 1;
      const shortcutItem = NAV_ITEMS[shortcutIndex];
      if (shortcutItem) {
        setTab(shortcutItem.id);
        setSelectedPlaylistId(null);
        setQuery('');
        setMoodFilter('全部');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExit, query, selectedPlaylistId]);

  const chooseTab = (nextTab: ArchiveTab) => {
    setTab(nextTab);
    setSelectedPlaylistId(null);
    setQuery('');
    setMoodFilter('全部');
  };

  const toggleFavorite = (trackId: string) => {
    setFavoriteIds((previous) => {
      const isRemoving = previous.includes(trackId);
      setFavoriteSaved(!isRemoving);
      return isRemoving ? previous.filter((id) => id !== trackId) : [...previous, trackId];
    });
  };

  const selectedPlaylist = selectedPlaylistId ? getArchivePlaylist(selectedPlaylistId) ?? null : null;

  const visibleFavorites = useMemo(() => {
    return ARCHIVE_TRACKS.filter((track) => favoriteIds.includes(track.id))
      .filter((track) => moodFilter === '全部' || track.mood === moodFilter)
      .filter((track) => matchesQuery(track, query));
  }, [favoriteIds, moodFilter, query]);

  const visibleRecent = useMemo(() => {
    return RECENT_PLAYS.filter((play) => matchesQuery(getArchiveTrack(play.trackId), query));
  }, [query]);

  const visiblePlaylists = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return ARCHIVE_PLAYLISTS;
    return ARCHIVE_PLAYLISTS.filter((playlist) =>
      `${playlist.title} ${playlist.description}`.toLowerCase().includes(needle),
    );
  }, [query]);

  const visibleDetailTracks = useMemo(() => {
    if (!selectedPlaylist) return [];
    return selectedPlaylist.trackIds
      .map((trackId) => getArchiveTrack(trackId))
      .filter((track): track is ArchiveTrack => Boolean(track))
      .filter((track) => matchesQuery(track, query));
  }, [selectedPlaylist, query]);

  const featuredTrack =
    visibleFavorites.find((track) => track.id === selectedTrackId) ?? visibleFavorites[0] ?? null;
  const activeNav = NAV_ITEMS.find((item) => item.id === tab) ?? NAV_ITEMS[0];
  const crumbLabel = selectedPlaylist ? `自建歌单 / ${selectedPlaylist.title}` : activeNav.label;
  const placeholder =
    tab === 'settings' ? '搜索设置项…' : '搜索歌曲、歌手或情绪…';

  const favCount = favoriteIds.length;
  const detailPlaylist = selectedPlaylist;
  const repeatLabel = REPEAT_LABELS[repeatMode];

  return (
    <div className="archive-root" data-reduce-motion={reduceMotion ? 'true' : 'false'}>
      <aside className="archive-rail">
        <div className="archive-rail__brand">
          <span className="archive-rail__mark" aria-hidden="true">
            <Disc3 size={22} strokeWidth={1.5} />
          </span>
          <div>
            <span className="archive-rail__eyebrow">TUNICATE ARCHIVE</span>
            <strong>私人唱片档案馆</strong>
          </div>
        </div>

        <div className="archive-rail__caption">CATALOGUE / VOL. 01</div>
        <nav className="archive-nav" aria-label="我的音乐分区">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const count =
              item.id === 'favorites'
                ? favCount
                : item.id === 'recent'
                  ? RECENT_PLAYS.length
                  : item.id === 'playlists'
                    ? ARCHIVE_PLAYLISTS.length
                    : null;

            return (
              <button
                key={item.id}
                type="button"
                className={`archive-nav__item${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => chooseTab(item.id)}
              >
                <span className="archive-nav__index">{item.index}</span>
                <span className="archive-nav__label">
                  <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.en}</small>
                  </span>
                </span>
                <span className="archive-nav__count">{count === null ? '—' : pad2(count)}</span>
              </button>
            );
          })}
        </nav>

        <div className="archive-rail__note">
          <span className="archive-rail__note-mark" aria-hidden="true">“</span>
          <p>把舍不得跳过的，收入这间私人档案室。</p>
        </div>

        <div className="archive-rail__foot">
          <span className="archive-rail__status-dot" aria-hidden="true" />
          <span>SAMPLE DATA · LOCAL ONLY</span>
          <small>© 2027 TUNICATE / ARCHIVE</small>
        </div>
      </aside>

      <main className="archive-main">
        <div className="archive-topbar">
          <div className="archive-topbar__crumb">
            <span className="archive-topbar__vol">VOL. 01</span>
            <span className="archive-topbar__slash">/</span>
            <span>{crumbLabel}</span>
          </div>

          <label className="archive-search">
            <Search size={15} strokeWidth={1.8} aria-hidden="true" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={placeholder}
              aria-label="搜索当前页面"
            />
            <kbd>Ctrl K</kbd>
          </label>

          <button type="button" className="archive-exit-button" onClick={onExit}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span>返回唱片机</span>
          </button>
        </div>

        <div className="archive-content">
          {detailPlaylist ? (
            <>
              <div className="archive-detail-topline">
                <button
                  type="button"
                  className="archive-back-link"
                  onClick={() => setSelectedPlaylistId(null)}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  返回自建歌单
                </button>
                <span className="archive-detail-serial">
                  PLAYLIST FILE / {pad2(ARCHIVE_PLAYLISTS.findIndex((item) => item.id === detailPlaylist.id) + 1)}
                </span>
              </div>

              <section className="archive-playlist-hero">
                <div className="archive-playlist-hero__cover">
                  <ArchivePlaylistMosaic playlist={detailPlaylist} variant="hero" />
                  <span className="archive-playlist-hero__tape" aria-hidden="true" />
                </div>
                <div className="archive-playlist-hero__copy">
                  <div className="archive-kicker">
                    <span className="archive-kicker__index">03</span>
                    <span>SELF-MADE PLAYLIST</span>
                  </div>
                  <h1 className="archive-title archive-title--detail">{detailPlaylist.title}</h1>
                  <p className="archive-lead archive-lead--detail">{detailPlaylist.description}</p>
                  <div className="archive-detail-meta">
                    <span><strong>{pad2(detailPlaylist.trackIds.length)}</strong> 首曲目</span>
                    <span><strong>{Math.round(playlistDuration(detailPlaylist) / 60)}</strong> 分钟</span>
                    <span>{detailPlaylist.updatedLabel}</span>
                  </div>
                  <div className="archive-detail-actions">
                    <ArchiveButton variant="solid" onClick={() => notify('播放功能将在基础功能阶段接入。')}>
                      <Play size={15} fill="currentColor" aria-hidden="true" />
                      播放全部
                    </ArchiveButton>
                    <ArchiveButton variant="outline" onClick={() => notify('随机播放将在基础功能阶段接入。')}>
                      <Shuffle size={15} aria-hidden="true" />
                      随机播放
                    </ArchiveButton>
                    <button
                      type="button"
                      className="archive-icon-button archive-icon-button--boxed"
                      aria-label="更多歌单操作"
                      onClick={() => notify('重命名、删除与复制将在基础功能阶段接入。')}
                    >
                      <MoreHorizontal size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </section>

              <div className="archive-list-title">
                <div>
                  <span className="archive-kicker archive-kicker--small">TRACK LIST</span>
                  <h2>封套里的唱片</h2>
                </div>
                <span className="archive-list-title__meta">按封套顺序排列</span>
              </div>
              <div className="archive-list-head archive-list-head--favorites" aria-hidden="true">
                <span>NO.</span>
                <span />
                <span>曲目 / 歌手</span>
                <span>情绪</span>
                <span>时长</span>
                <span />
              </div>
              {visibleDetailTracks.length > 0 ? (
                <div className="archive-tracklist">
                  {visibleDetailTracks.map((track, index) => (
                    <ArchiveTrackRow
                      key={`${detailPlaylist.id}-${track.id}`}
                      track={track}
                      index={index}
                      favorite={favoriteIds.includes(track.id)}
                      selected={featuredTrack?.id === track.id}
                      onSelect={() => setSelectedTrackId(track.id)}
                      onToggleFavorite={() => toggleFavorite(track.id)}
                      onPlay={() => notify('播放功能将在基础功能阶段接入。')}
                    />
                  ))}
                </div>
              ) : (
                <div className="archive-empty archive-empty--inline">
                  <span className="archive-empty__mark" aria-hidden="true">∅</span>
                  <p>{query ? '这张封套里没有匹配的曲目。' : '封套还是空的，等一张唱片。'}</p>
                </div>
              )}
            </>
          ) : (
            <>
              <ArchiveMasthead
                tab={tab}
                count={
                  tab === 'favorites'
                    ? favCount
                    : tab === 'recent'
                      ? RECENT_PLAYS.length
                      : tab === 'playlists'
                        ? ARCHIVE_PLAYLISTS.length
                        : undefined
                }
              />

              {tab === 'favorites' ? (
                <>
                  <div className="archive-moodbar">
                    <span className="archive-moodbar__label">MOOD INDEX</span>
                    <div className="archive-moodbar__chips" role="group" aria-label="按情绪筛选收藏">
                      {MOOD_FILTERS.map((mood) => (
                        <button
                          key={mood}
                          type="button"
                          className={`archive-mood-chip${moodFilter === mood ? ' is-active' : ''}`}
                          aria-pressed={moodFilter === mood}
                          onClick={() => setMoodFilter(mood)}
                        >
                          {mood}
                        </button>
                      ))}
                    </div>
                    <span className="archive-moodbar__hint">{query ? '搜索结果' : '按情绪翻阅档案'}</span>
                  </div>

                  <div className="archive-favorites-layout">
                    <section className="archive-favorites-list" aria-label="收藏曲目列表">
                      <div className="archive-list-head archive-list-head--favorites" aria-hidden="true">
                        <span>NO.</span>
                        <span />
                        <span>曲目 / 歌手</span>
                        <span>情绪</span>
                        <span>时长</span>
                        <span />
                      </div>
                      {visibleFavorites.length > 0 ? (
                        <div className="archive-tracklist">
                          {visibleFavorites.map((track, index) => (
                            <ArchiveTrackRow
                              key={track.id}
                              track={track}
                              index={index}
                              favorite
                              selected={featuredTrack?.id === track.id}
                              onSelect={() => setSelectedTrackId(track.id)}
                              onToggleFavorite={() => toggleFavorite(track.id)}
                              onPlay={() => {
                                setSelectedTrackId(track.id);
                                notify('播放功能将在基础功能阶段接入。');
                              }}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="archive-empty">
                          <Heart size={24} strokeWidth={1.4} aria-hidden="true" />
                          <strong>这页档案暂时空着</strong>
                          <p>{query || moodFilter !== '全部' ? '换个情绪或关键词再翻翻。' : '点一首喜欢的歌，把它收入收藏。'}</p>
                        </div>
                      )}
                      {visibleFavorites.length > 0 ? (
                        <div className="archive-list-foot">
                          <span className="archive-list-foot__line" aria-hidden="true" />
                          <span>
                            {query || moodFilter !== '全部'
                              ? `找到 ${visibleFavorites.length} 张唱片`
                              : '每一张唱片，都有一个被留下的理由。'}
                          </span>
                          <span className="archive-list-foot__page">FOLIO 01 / 01</span>
                        </div>
                      ) : null}
                    </section>

                    {featuredTrack ? (
                      <aside className="archive-feature" aria-label="当前选中的收藏">
                        <div className="archive-feature__object">
                          <div className="archive-vinyl" aria-hidden="true">
                            <span className="archive-vinyl__label" />
                          </div>
                          <div className="archive-feature__cover">
                            <ArchiveCover
                              kind={featuredTrack.cover}
                              size="large"
                              title={featuredTrack.title}
                              series={`TNC — ${featuredTrack.id.replace('t', '')} / 2027`}
                            />
                          </div>
                          <span className="archive-feature__side-note">SIDE A · 33⅓</span>
                        </div>
                        <div className="archive-feature__meta">
                          <div className="archive-feature__topline">
                            <span className="archive-label">IN FOCUS / 本期选听</span>
                            <span className="archive-feature__mood">{featuredTrack.mood}</span>
                          </div>
                          <h2>{featuredTrack.title}</h2>
                          <p className="archive-feature__byline">
                            {featuredTrack.artist} <i>·</i> {featuredTrack.album}
                          </p>
                          <p className="archive-feature__note">“{featuredTrack.note}”</p>
                          <div className="archive-feature__actions">
                            <ArchiveButton
                              variant="solid"
                              onClick={() => notify('播放功能将在基础功能阶段接入。')}
                            >
                              <Play size={15} fill="currentColor" aria-hidden="true" />
                              播放这张唱片
                            </ArchiveButton>
                            <ArchiveButton
                              variant="ghost"
                              onClick={() => notify('“把它加入歌单”将在基础功能阶段接入。')}
                            >
                              <Plus size={15} aria-hidden="true" />
                              入歌单
                            </ArchiveButton>
                          </div>
                          <div className="archive-feature__footer">
                            <span><Disc3 size={13} aria-hidden="true" /> 33⅓ RPM</span>
                            <span><Clock3 size={13} aria-hidden="true" /> {formatArchiveDuration(featuredTrack.duration)}</span>
                            <span><Check size={13} aria-hidden="true" /> {favoriteSaved ? '刚刚收入档案' : '已收入档案'}</span>
                          </div>
                        </div>
                      </aside>
                    ) : (
                      <aside className="archive-feature archive-feature--empty" aria-hidden="true">
                        <div className="archive-feature__object archive-feature__object--ghost">
                          <div className="archive-vinyl" />
                          <div className="archive-feature__cover archive-feature__cover--ghost" />
                        </div>
                        <span className="archive-label">SIDE B / 待续</span>
                        <h2>下一张唱片<br />正在路上。</h2>
                      </aside>
                    )}
                  </div>
                </>
              ) : null}

              {tab === 'recent' ? (
                <>
                  <div className="archive-recent-overview">
                    <div className="archive-recent-card archive-recent-card--minutes">
                      <span className="archive-label">今日收听 / TODAY</span>
                      <div className="archive-minutes">
                        <strong>38</strong>
                        <span>MIN</span>
                      </div>
                      <span className="archive-recent-card__delta">比昨天多听了 12 分钟</span>
                    </div>

                    <div className="archive-recent-card archive-recent-card--trace">
                      <div className="archive-recent-card__head">
                        <span className="archive-label">24H LISTENING TRACE</span>
                        <span className="archive-recent-card__small">06:00 — 24:00</span>
                      </div>
                      <div className="archive-trace" role="img" aria-label="今天的收听时间分布示意">
                        <div className="archive-trace__rule" aria-hidden="true" />
                        {LISTENING_TRACE.map((point, index) => (
                          <span
                            key={point.label}
                            className={`archive-trace__point archive-trace__point--${(index % 3) + 1}`}
                            style={{ left: `${point.position}%` }}
                            title={`${point.label} 播放`}
                          >
                            <span>{point.label}</span>
                          </span>
                        ))}
                      </div>
                      <div className="archive-trace__axis" aria-hidden="true">
                        <span>06:00</span>
                        <span>12:00</span>
                        <span>18:00</span>
                        <span>24:00</span>
                      </div>
                    </div>

                    <div className="archive-recent-card archive-recent-card--top">
                      <span className="archive-label">最常听 / MOST PLAYED</span>
                      <div className="archive-recent-top-track">
                        <ArchiveCover kind="coast" size="small" />
                        <div>
                          <strong>晚风来信</strong>
                          <span>林屿 · 本周 14 次</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="archive-list-title">
                    <div>
                      <span className="archive-kicker archive-kicker--small">PLAYBACK LOG</span>
                      <h2>收听记录</h2>
                    </div>
                    <button
                      type="button"
                      className="archive-text-button"
                      onClick={() => notify('清空记录将在基础功能阶段接入。')}
                    >
                      清空最近播放
                    </button>
                  </div>

                  {visibleRecent.length > 0 ? (
                    <>
                      <div className="archive-list-head archive-list-head--recent" aria-hidden="true">
                        <span>时间</span>
                        <span />
                        <span>曲目 / 歌手</span>
                        <span>情绪</span>
                        <span>播放</span>
                        <span>上次听到</span>
                      </div>
                      <div className="archive-recent-list">
                        {(['今天', '昨天', '本周'] as const).map((group) => {
                          const groupPlays = visibleRecent.filter((play) => play.group === group);
                          if (groupPlays.length === 0) return null;
                          return (
                            <section key={group} className="archive-recent-group" aria-label={`${group}的收听记录`}>
                              <div className="archive-recent-group__head">
                                <span className="archive-recent-group__label">{group}</span>
                                <span className="archive-recent-group__line" aria-hidden="true" />
                                <span className="archive-recent-group__date">
                                  {group === '今天' ? '01 / 01' : group === '昨天' ? '12 / 31' : 'THIS WEEK'}
                                </span>
                              </div>
                              {groupPlays.map((play) => {
                                const track = getArchiveTrack(play.trackId);
                                if (!track) return null;
                                return (
                                  <div
                                    key={play.id}
                                    className="archive-recent-row"
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => notify('继续播放将在基础功能阶段接入。')}
                                    onKeyDown={(event) => {
                                      if (event.target !== event.currentTarget) return;
                                      if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        notify('继续播放将在基础功能阶段接入。');
                                      }
                                    }}
                                  >
                                    <span className="archive-recent-row__time">{play.timeLabel}</span>
                                    <div className="archive-recent-row__cover">
                                      <ArchiveCover kind={track.cover} size="small" />
                                    </div>
                                    <div className="archive-track-row__copy">
                                      <strong>{track.title}</strong>
                                      <span>{track.artist} <i>·</i> {track.album}</span>
                                    </div>
                                    <span className="archive-mood-tag">{track.mood}</span>
                                    <span className="archive-recent-row__count">×{play.count}</span>
                                    <div className="archive-recent-row__position">
                                      <div className="archive-resume-bar" aria-hidden="true">
                                        <span style={{ width: `${Math.round(play.progress * 100)}%` }} />
                                      </div>
                                      <span>{play.resumeLabel}</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </section>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="archive-empty archive-empty--inline">
                      <Clock3 size={24} strokeWidth={1.4} aria-hidden="true" />
                      <strong>没有找到这段收听记录</strong>
                      <p>换一个歌名或歌手再搜搜看。</p>
                    </div>
                  )}
                </>
              ) : null}

              {tab === 'playlists' ? (
                <>
                  <div className="archive-section-topline">
                    <p>
                      <span className="archive-kicker--small">PRIVATE EDITIONS</span>
                      把你的唱片，按此刻的心情重新编目。
                    </p>
                    <button
                      type="button"
                      className="archive-button archive-button--outline archive-button--small"
                      onClick={() => notify('新建歌单将在基础功能阶段接入。')}
                    >
                      <Plus size={15} aria-hidden="true" />
                      新建歌单
                    </button>
                  </div>
                  {visiblePlaylists.length > 0 ? (
                    <div className="archive-playlist-grid">
                      {visiblePlaylists.map((playlist, index) => {
                        const coverTitle = playlist.trackIds
                          .map((id) => getArchiveTrack(id)?.title)
                          .filter(Boolean)
                          .slice(0, 3)
                          .join(' / ');
                        return (
                          <button
                            key={playlist.id}
                            type="button"
                            className="archive-playlist-card"
                            aria-label={`打开歌单 ${playlist.title}`}
                            onClick={() => setSelectedPlaylistId(playlist.id)}
                          >
                            <div className="archive-playlist-card__frame">
                              <ArchivePlaylistMosaic playlist={playlist} />
                              <span className="archive-playlist-card__index">{pad2(index + 1)}</span>
                              <span className="archive-playlist-card__arrow" aria-hidden="true">
                                <ArrowUpRight size={17} />
                              </span>
                            </div>
                            <div className="archive-playlist-card__body">
                              <div className="archive-playlist-card__titleline">
                                <h3>{playlist.title}</h3>
                                <ChevronRight size={16} aria-hidden="true" />
                              </div>
                              <p>{playlist.description}</p>
                              <div className="archive-playlist-card__meta">
                                <span>{playlist.trackIds.length} 首</span>
                                <span>{Math.round(playlistDuration(playlist) / 60)} 分钟</span>
                                <span>{playlist.updatedLabel}</span>
                              </div>
                              <span className="archive-playlist-card__tracks">{coverTitle}</span>
                            </div>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="archive-new-playlist"
                        aria-label="新建歌单"
                        onClick={() => notify('新建歌单将在基础功能阶段接入。')}
                      >
                        <span className="archive-new-playlist__mark">
                          <Plus size={25} strokeWidth={1.4} aria-hidden="true" />
                        </span>
                        <strong>新建一张空白封套</strong>
                        <span>NEW PLAYLIST / START FRESH</span>
                      </button>
                    </div>
                  ) : (
                    <div className="archive-empty archive-empty--inline">
                      <FolderHeart size={24} strokeWidth={1.4} aria-hidden="true" />
                      <strong>没有找到匹配的自建歌单</strong>
                      <p>换个关键词，或建一张新的空白封套。</p>
                    </div>
                  )}
                </>
              ) : null}

              {tab === 'settings' ? (
                <>
                  <div className="archive-settings-grid">
                    <section className="archive-settings-card archive-settings-card--wide">
                      <div className="archive-settings-card__head">
                        <span className="archive-kicker archive-kicker--small">01 / SOUND & OUTPUT</span>
                        <h2>声音与输出</h2>
                      </div>

                      <div className="archive-setting-row archive-setting-row--devices">
                        <div className="archive-setting-copy">
                          <strong>主输出设备</strong>
                          <span>选择音乐从哪一个出口播放。</span>
                        </div>
                        <div className="archive-device-list" role="group" aria-label="主输出设备">
                          {outputDevices.map((device) => {
                            const active = device.deviceId === activeOutputSinkId;
                            return (
                              <button
                                key={device.deviceId}
                                type="button"
                                className={`archive-device-chip${active ? ' is-active' : ''}`}
                                aria-pressed={active}
                                onClick={() => void selectOutputSink(device.deviceId)}
                              >
                                <Volume2 size={14} aria-hidden="true" />
                                {localizeOutputLabel(device.label)}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="archive-setting-row">
                        <div className="archive-setting-copy">
                          <strong>默认音量</strong>
                          <span>每一张唱片开始转动之前，先留好舒适的距离。</span>
                        </div>
                        <div className="archive-slider-wrap">
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={Math.round(volume * 100)}
                            onChange={(event) => setVolume(Number(event.target.value) / 100)}
                            aria-label="默认音量"
                            className="archive-range"
                            style={{ '--range-progress': `${Math.round(volume * 100)}%` } as CSSProperties}
                          />
                          <output>{Math.round(volume * 100)}%</output>
                        </div>
                      </div>

                      <div className="archive-setting-row">
                        <div className="archive-setting-copy">
                          <strong>播放速度</strong>
                          <span>慢一点，或快一点，节拍都还是你的。</span>
                        </div>
                        <div className="archive-speed-list" role="group" aria-label="播放速度">
                          {PLAYBACK_RATES.map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              className={`archive-speed-chip${Math.abs(playbackRate - rate) < 0.01 ? ' is-active' : ''}`}
                              aria-pressed={Math.abs(playbackRate - rate) < 0.01}
                              onClick={() => setPlaybackRate(rate)}
                            >
                              {rate.toFixed(rate % 1 === 0 ? 1 : 2)}×
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="archive-setting-row archive-setting-row--inline">
                        <div className="archive-setting-inline">
                          <div className="archive-setting-copy">
                            <strong>随机播放</strong>
                            <span>让下一张唱片由偶然来选。</span>
                          </div>
                          <ArchiveSwitch checked={shuffle} onChange={toggleShuffle} label="随机播放" />
                        </div>
                        <div className="archive-setting-inline">
                          <div className="archive-setting-copy">
                            <strong>循环模式</strong>
                            <span>当前：{repeatLabel}</span>
                          </div>
                          <button
                            type="button"
                            className="archive-cycle-button"
                            onClick={cycleRepeatMode}
                            aria-label={`切换循环模式，当前为${repeatLabel}`}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            {repeatLabel}
                          </button>
                        </div>
                      </div>
                    </section>

                    <section className="archive-settings-card">
                      <div className="archive-settings-card__head">
                        <span className="archive-kicker archive-kicker--small">02 / APPEARANCE & MOTION</span>
                        <h2>界面与动效</h2>
                      </div>
                      <div className="archive-setting-inline">
                        <div className="archive-setting-copy">
                          <strong>减少动态效果</strong>
                          <span>减弱飞入、旋转与位移动画。</span>
                        </div>
                        <ArchiveSwitch checked={reduceMotion} onChange={() => setReduceMotion((value) => !value)} label="减少动态效果" />
                      </div>
                      <div className="archive-setting-inline">
                        <div className="archive-setting-copy">
                          <strong>界面音效</strong>
                          <span>收藏、切换与落针时的细小声响。</span>
                        </div>
                        <ArchiveSwitch checked={interfaceSounds} onChange={() => setInterfaceSounds((value) => !value)} label="界面音效" />
                      </div>
                      <div className="archive-setting-note">
                        <Sparkles size={15} aria-hidden="true" />
                        <p>界面是纸，唱片是墨。所有动效都为唱片转动让路。</p>
                      </div>
                    </section>

                    <section className="archive-settings-card">
                      <div className="archive-settings-card__head">
                        <span className="archive-kicker archive-kicker--small">03 / LOCAL DATA</span>
                        <h2>本地档案</h2>
                      </div>
                      <div className="archive-data-stats">
                        <div><strong>{pad2(favCount)}</strong><span>收藏</span></div>
                        <div><strong>{pad2(RECENT_PLAYS.length)}</strong><span>最近记录</span></div>
                        <div><strong>{pad2(ARCHIVE_PLAYLISTS.length)}</strong><span>自建歌单</span></div>
                      </div>
                      <p className="archive-setting-paragraph">
                        所有档案都保存在这台设备里。清空、导出与恢复功能将在基础功能阶段接入。
                      </p>
                      <div className="archive-settings-actions">
                        <button type="button" className="archive-button archive-button--outline archive-button--small" onClick={() => notify('数据导出将在基础功能阶段接入。')}>
                          <SlidersHorizontal size={14} aria-hidden="true" />
                          管理数据
                        </button>
                        <button type="button" className="archive-text-button" onClick={() => notify('恢复示例档案将在基础功能阶段接入。')}>
                          恢复示例档案
                        </button>
                      </div>
                    </section>

                    <section className="archive-settings-card archive-settings-card--wide archive-settings-card--shortcuts">
                      <div className="archive-settings-card__head">
                        <span className="archive-kicker archive-kicker--small">04 / SHORTCUTS & ABOUT</span>
                        <h2>快捷键与关于</h2>
                      </div>
                      <div className="archive-shortcut-list">
                        <div><kbd>Space</kbd><span>播放 / 暂停</span></div>
                        <div><kbd>Ctrl K</kbd><span>聚焦搜索</span></div>
                        <div><kbd>1 — 4</kbd><span>切换音乐分区</span></div>
                        <div><kbd>Esc</kbd><span>返回上一级 / 唱片机</span></div>
                      </div>
                      <div className="archive-about-line">
                        <span>TUNICATE / 3DESK PLAYER</span>
                        <span>MUSIC ARCHIVE MODULE · DESIGN PREVIEW</span>
                        <span>v0.0.1a1</span>
                      </div>
                    </section>
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>

        {notice ? (
          <div className="archive-notice" role="status" aria-live="polite">
            <Check size={14} aria-hidden="true" />
            <span>{notice}</span>
          </div>
        ) : null}

        <ArchiveDock />
      </main>
    </div>
  );
}

export { ArchiveDock };
