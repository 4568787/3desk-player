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
type MoodFilter = 'All' | ArchiveMood;

const NAV_ITEMS = [
  { id: 'favorites', index: '01', label: 'Favorites', en: 'FAVORITES', icon: Heart },
  { id: 'recent', index: '02', label: 'Recently Played', en: 'RECENTLY PLAYED', icon: Clock3 },
  { id: 'playlists', index: '03', label: 'Playlists', en: 'PLAYLISTS', icon: ListMusic },
  { id: 'settings', index: '04', label: 'Settings', en: 'SETTINGS', icon: Settings },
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
    title: 'Favorites',
    english: 'Favorites',
    lead: 'A quiet shelf for the songs you keep coming back to.',
    countLabel: 'records saved',
  },
  recent: {
    index: '02',
    eyebrow: 'LISTENING LOG',
    title: 'Recently Played',
    english: 'Listening log',
    lead: 'Every record leaves a trace in time.',
    countLabel: 'plays logged',
  },
  playlists: {
    index: '03',
    eyebrow: 'PLAYLISTS',
    title: 'Playlists',
    english: 'Private editions',
    lead: 'Put your records into sleeves of your own.',
    countLabel: 'personal playlists',
  },
  settings: {
    index: '04',
    eyebrow: 'PREFERENCES',
    title: 'Settings',
    english: 'Preferences',
    lead: 'Tune the way you listen into your own habits.',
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
  off: 'Off',
  all: 'Repeat all',
  one: 'Repeat one',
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
  if (lower.includes('silent')) return 'Silent monitor';
  if (lower.includes('system default')) return 'System default output';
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
          <span className="archive-kicker__index">PERSONAL</span>
          <span>{meta.eyebrow}</span>
        </div>
        <div className="archive-title-row">
          <h1 className="archive-title">Personal</h1>
          <div className="archive-view-pill">
            <strong>{meta.title}</strong>
            <span>{meta.english}</span>
          </div>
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
        <strong>PROFILE</strong>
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
      aria-label={`Select ${track.title} by ${track.artist}`}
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
          aria-label={favorite ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`}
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
          aria-label={`Play ${track.title}`}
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
    <footer className="archive-dock" aria-label="Now playing">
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
            aria-label="Previous track"
            disabled={!hasTrack || tracks.length < 2}
            onClick={prevTrack}
          >
            <SkipBack size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="archive-dock__primary"
            aria-label={!hasTrack ? 'Play demo track' : isPlaying ? 'Pause' : 'Play'}
            onClick={handlePrimary}
            disabled={busy}
          >
            {isPlaying ? <Pause size={18} fill="currentColor" aria-hidden="true" /> : <Play size={18} fill="currentColor" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="archive-icon-button archive-dock__skip"
            aria-label="Next track"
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
          aria-label="Shuffle"
          aria-pressed={shuffle}
          title={shuffle ? 'Shuffle: on' : 'Shuffle: off'}
          onClick={toggleShuffle}
        >
          <Shuffle size={15} aria-hidden="true" />
          <span>SHUFFLE</span>
        </button>
        <button
          type="button"
          className={`archive-dock__toggle${repeatMode !== 'off' ? ' is-active' : ''}`}
          aria-label={`Repeat mode: ${repeatLabel}`}
          title={`Repeat mode: ${repeatLabel}`}
          onClick={cycleRepeatMode}
        >
          <RotateCcw size={15} aria-hidden="true" />
          <span>{repeatLabel}</span>
        </button>
      </div>
    </footer>
  );
}

export function MusicArchivePage({
  onExit,
  onOpenLab,
}: {
  onExit: () => void;
  onOpenLab?: () => void;
}) {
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
  const [moodFilter, setMoodFilter] = useState<MoodFilter>('All');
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
        setMoodFilter('All');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExit, query, selectedPlaylistId]);

  const chooseTab = (nextTab: ArchiveTab) => {
    setTab(nextTab);
    setSelectedPlaylistId(null);
    setQuery('');
    setMoodFilter('All');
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
      .filter((track) => moodFilter === 'All' || track.mood === moodFilter)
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
  const placeholder =
    tab === 'settings' ? 'Search settings…' : 'Search songs, artists, moods…';

  const favCount = favoriteIds.length;
  const detailPlaylist = selectedPlaylist;
  const repeatLabel = REPEAT_LABELS[repeatMode];

  return (
    <div className="archive-root" data-reduce-motion={reduceMotion ? 'true' : 'false'}>
      <header className="archive-topbar">
        <div className="archive-brand-lockup" aria-label="TUNICATE Personal">
          <span className="archive-brand-mark" aria-hidden="true">
            <Disc3 size={17} strokeWidth={1.8} />
          </span>
          <span className="archive-brand-name">TUNICATE</span>
          <span className="archive-brand-chip">Personal</span>
        </div>

        <nav className="archive-tabs" aria-label="Personal sections">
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
                className={`archive-tab${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => chooseTab(item.id)}
              >
                <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                <span>{item.label}</span>
                {count !== null ? <small>{pad2(count)}</small> : null}
              </button>
            );
          })}
        </nav>

        <label className="archive-search">
          <Search size={15} strokeWidth={1.8} aria-hidden="true" />
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={placeholder}
            aria-label="Search current view"
          />
          <kbd>Ctrl K</kbd>
        </label>

        {onOpenLab ? (
          <button
            type="button"
            className="archive-exit-button archive-exit-button--lab"
            onClick={onOpenLab}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Concept Lab</span>
          </button>
        ) : null}

        <button type="button" className="archive-exit-button" onClick={onExit}>
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Deck</span>
        </button>
      </header>

      <main className="archive-main">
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
                  Back to Playlists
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
                    <span><strong>{pad2(detailPlaylist.trackIds.length)}</strong> tracks</span>
                    <span><strong>{Math.round(playlistDuration(detailPlaylist) / 60)}</strong> min</span>
                    <span>{detailPlaylist.updatedLabel}</span>
                  </div>
                  <div className="archive-detail-actions">
                    <ArchiveButton variant="solid" onClick={() => notify('Playback will be wired up in the basic-function phase.')}>
                      <Play size={15} fill="currentColor" aria-hidden="true" />
                      Play all
                    </ArchiveButton>
                    <ArchiveButton variant="outline" onClick={() => notify('Shuffle will be wired up in the basic-function phase.')}>
                      <Shuffle size={15} aria-hidden="true" />
                      Shuffle
                    </ArchiveButton>
                    <button
                      type="button"
                      className="archive-icon-button archive-icon-button--boxed"
                      aria-label="More playlist actions"
                      onClick={() => notify('Rename, delete and duplicate will be wired up in the basic-function phase.')}
                    >
                      <MoreHorizontal size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </section>

              <div className="archive-list-title">
                <div>
                  <span className="archive-kicker archive-kicker--small">TRACK LIST</span>
                  <h2>Records in this sleeve</h2>
                </div>
                <span className="archive-list-title__meta">In sleeve order</span>
              </div>
              <div className="archive-list-head archive-list-head--favorites" aria-hidden="true">
                <span>NO.</span>
                <span />
                <span>Track / Artist</span>
                <span>Mood</span>
                <span>Duration</span>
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
                      onPlay={() => notify('Playback will be wired up in the basic-function phase.')}
                    />
                  ))}
                </div>
              ) : (
                <div className="archive-empty archive-empty--inline">
                  <span className="archive-empty__mark" aria-hidden="true">∅</span>
                  <p>{query ? 'No tracks match in this sleeve.' : 'This sleeve is empty. Waiting for a record.'}</p>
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
                    <div className="archive-moodbar__chips" role="group" aria-label="Filter favorites by mood">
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
                    <span className="archive-moodbar__hint">{query ? 'Search results' : 'Browse by mood'}</span>
                  </div>

                  <div className="archive-favorites-layout">
                    <section className="archive-favorites-list" aria-label="Favorite tracks">
                      <div className="archive-list-head archive-list-head--favorites" aria-hidden="true">
                        <span>NO.</span>
                        <span />
                        <span>Track / Artist</span>
                        <span>Mood</span>
                        <span>Duration</span>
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
                                notify('Playback will be wired up in the basic-function phase.');
                              }}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="archive-empty">
                          <Heart size={24} strokeWidth={1.4} aria-hidden="true" />
                          <strong>This page is waiting for its first record</strong>
                          <p>{query || moodFilter !== 'All' ? 'Try another mood or keyword.' : 'Pick a song you love and keep it here.'}</p>
                        </div>
                      )}
                      {visibleFavorites.length > 0 ? (
                        <div className="archive-list-foot">
                          <span className="archive-list-foot__line" aria-hidden="true" />
                          <span>
                            {query || moodFilter !== 'All'
                              ? `${visibleFavorites.length} records found`
                              : 'Every record here has a reason it stayed.'}
                          </span>
                          <span className="archive-list-foot__page">FOLIO 01 / 01</span>
                        </div>
                      ) : null}
                    </section>

                    {featuredTrack ? (
                      <aside className="archive-feature" aria-label="Selected favorite">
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
                            <span className="archive-label">IN FOCUS / NOW SELECTED</span>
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
                              onClick={() => notify('Playback will be wired up in the basic-function phase.')}
                            >
                              <Play size={15} fill="currentColor" aria-hidden="true" />
                              Play this record
                            </ArchiveButton>
                            <ArchiveButton
                              variant="ghost"
                              onClick={() => notify('"Add to playlist" will be wired up in the basic-function phase.')}
                            >
                              <Plus size={15} aria-hidden="true" />
                              Add to playlist
                            </ArchiveButton>
                          </div>
                          <div className="archive-feature__footer">
                            <span><Disc3 size={13} aria-hidden="true" /> 33⅓ RPM</span>
                            <span><Clock3 size={13} aria-hidden="true" /> {formatArchiveDuration(featuredTrack.duration)}</span>
                            <span><Check size={13} aria-hidden="true" /> {favoriteSaved ? 'Just saved' : 'In collection'}</span>
                          </div>
                        </div>
                      </aside>
                    ) : (
                      <aside className="archive-feature archive-feature--empty" aria-hidden="true">
                        <div className="archive-feature__object archive-feature__object--ghost">
                          <div className="archive-vinyl" />
                          <div className="archive-feature__cover archive-feature__cover--ghost" />
                        </div>
                        <span className="archive-label">SIDE B / TO BE CONTINUED</span>
                        <h2>The next record<br />is on its way.</h2>
                      </aside>
                    )}
                  </div>
                </>
              ) : null}

              {tab === 'recent' ? (
                <>
                  <div className="archive-recent-overview">
                    <div className="archive-recent-card archive-recent-card--minutes">
                      <span className="archive-label">TODAY / LISTENING</span>
                      <div className="archive-minutes">
                        <strong>38</strong>
                        <span>MIN</span>
                      </div>
                      <span className="archive-recent-card__delta">12 more minutes than yesterday</span>
                    </div>

                    <div className="archive-recent-card archive-recent-card--trace">
                      <div className="archive-recent-card__head">
                        <span className="archive-label">24H LISTENING TRACE</span>
                        <span className="archive-recent-card__small">06:00 — 24:00</span>
                      </div>
                      <div className="archive-trace" role="img" aria-label="Today's listening trace">
                        <div className="archive-trace__rule" aria-hidden="true" />
                        {LISTENING_TRACE.map((point, index) => (
                          <span
                            key={point.label}
                            className={`archive-trace__point archive-trace__point--${(index % 3) + 1}`}
                            style={{ left: `${point.position}%` }}
                            title={`Played at ${point.label}`}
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
                      <span className="archive-label">MOST PLAYED / THIS WEEK</span>
                      <div className="archive-recent-top-track">
                        <ArchiveCover kind="coast" size="small" />
                        <div>
                          <strong>Evening Letter</strong>
                          <span>Lin Yu · 14 plays this week</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="archive-list-title">
                    <div>
                      <span className="archive-kicker archive-kicker--small">PLAYBACK LOG</span>
                      <h2>Listening log</h2>
                    </div>
                    <button
                      type="button"
                      className="archive-text-button"
                      onClick={() => notify('Clearing history will be wired up in the basic-function phase.')}
                    >
                      Clear recent history
                    </button>
                  </div>

                  {visibleRecent.length > 0 ? (
                    <>
                      <div className="archive-list-head archive-list-head--recent" aria-hidden="true">
                        <span>Time</span>
                        <span />
                        <span>Track / Artist</span>
                        <span>Mood</span>
                        <span>Plays</span>
                        <span>Last heard</span>
                      </div>
                      <div className="archive-recent-list">
                        {(['Today', 'Yesterday', 'This Week'] as const).map((group) => {
                          const groupPlays = visibleRecent.filter((play) => play.group === group);
                          if (groupPlays.length === 0) return null;
                          return (
                            <section key={group} className="archive-recent-group" aria-label={`${group} listening history`}>
                              <div className="archive-recent-group__head">
                                <span className="archive-recent-group__label">{group}</span>
                                <span className="archive-recent-group__line" aria-hidden="true" />
                                <span className="archive-recent-group__date">
                                  {group === 'Today' ? '01 / 01' : group === 'Yesterday' ? '12 / 31' : 'THIS WEEK'}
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
                                    onClick={() => notify('Resume playback will be wired up in the basic-function phase.')}
                                    onKeyDown={(event) => {
                                      if (event.target !== event.currentTarget) return;
                                      if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        notify('Resume playback will be wired up in the basic-function phase.');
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
                      <strong>No listening records found</strong>
                      <p>Try another song or artist.</p>
                    </div>
                  )}
                </>
              ) : null}

              {tab === 'playlists' ? (
                <>
                  <div className="archive-section-topline">
                    <p>
                      <span className="archive-kicker--small">PRIVATE EDITIONS</span>
                      Re-catalogue your records for the mood of the moment.
                    </p>
                    <button
                      type="button"
                      className="archive-button archive-button--outline archive-button--small"
                      onClick={() => notify('Creating playlists will be wired up in the basic-function phase.')}
                    >
                      <Plus size={15} aria-hidden="true" />
                      New playlist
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
                            aria-label={`Open playlist ${playlist.title}`}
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
                                <span>{playlist.trackIds.length} tracks</span>
                                <span>{Math.round(playlistDuration(playlist) / 60)} min</span>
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
                        aria-label="New playlist"
                        onClick={() => notify('Creating playlists will be wired up in the basic-function phase.')}
                      >
                        <span className="archive-new-playlist__mark">
                          <Plus size={25} strokeWidth={1.4} aria-hidden="true" />
                        </span>
                        <strong>Start a new blank sleeve</strong>
                        <span>NEW PLAYLIST / START FRESH</span>
                      </button>
                    </div>
                  ) : (
                    <div className="archive-empty archive-empty--inline">
                      <FolderHeart size={24} strokeWidth={1.4} aria-hidden="true" />
                      <strong>No playlists found</strong>
                      <p>Try another keyword, or start a new blank sleeve.</p>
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
                        <h2>Sound & Output</h2>
                      </div>

                      <div className="archive-setting-row archive-setting-row--devices">
                        <div className="archive-setting-copy">
                          <strong>Primary output</strong>
                          <span>Choose where your music leaves the deck.</span>
                        </div>
                        <div className="archive-device-list" role="group" aria-label="Primary output">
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
                          <strong>Default volume</strong>
                          <span>Leave a comfortable distance before the next record starts.</span>
                        </div>
                        <div className="archive-slider-wrap">
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={Math.round(volume * 100)}
                            onChange={(event) => setVolume(Number(event.target.value) / 100)}
                            aria-label="Default volume"
                            className="archive-range"
                            style={{ '--range-progress': `${Math.round(volume * 100)}%` } as CSSProperties}
                          />
                          <output>{Math.round(volume * 100)}%</output>
                        </div>
                      </div>

                      <div className="archive-setting-row">
                        <div className="archive-setting-copy">
                          <strong>Playback speed</strong>
                          <span>A little slower or faster — the beat is still yours.</span>
                        </div>
                        <div className="archive-speed-list" role="group" aria-label="Playback speed">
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
                            <strong>Shuffle</strong>
                            <span>Let chance pick the next record.</span>
                          </div>
                          <ArchiveSwitch checked={shuffle} onChange={toggleShuffle} label="Shuffle" />
                        </div>
                        <div className="archive-setting-inline">
                          <div className="archive-setting-copy">
                            <strong>Repeat mode</strong>
                            <span>Current: {repeatLabel}</span>
                          </div>
                          <button
                            type="button"
                            className="archive-cycle-button"
                            onClick={cycleRepeatMode}
                            aria-label={`Change repeat mode. Current: ${repeatLabel}`}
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
                        <h2>Appearance & Motion</h2>
                      </div>
                      <div className="archive-setting-inline">
                        <div className="archive-setting-copy">
                          <strong>Reduce motion</strong>
                          <span>Tone down fly-ins, spins and position shifts.</span>
                        </div>
                        <ArchiveSwitch checked={reduceMotion} onChange={() => setReduceMotion((value) => !value)} label="Reduce motion" />
                      </div>
                      <div className="archive-setting-inline">
                        <div className="archive-setting-copy">
                          <strong>Interface sounds</strong>
                          <span>A tiny sound when saving, switching or dropping the needle.</span>
                        </div>
                        <ArchiveSwitch checked={interfaceSounds} onChange={() => setInterfaceSounds((value) => !value)} label="Interface sounds" />
                      </div>
                      <div className="archive-setting-note">
                        <Sparkles size={15} aria-hidden="true" />
                        <p>The interface is paper; the record is ink. Every motion makes room for the music.</p>
                      </div>
                    </section>

                    <section className="archive-settings-card">
                      <div className="archive-settings-card__head">
                        <span className="archive-kicker archive-kicker--small">03 / LOCAL DATA</span>
                        <h2>Local Archive</h2>
                      </div>
                      <div className="archive-data-stats">
                        <div><strong>{pad2(favCount)}</strong><span>Favorites</span></div>
                        <div><strong>{pad2(RECENT_PLAYS.length)}</strong><span>Recent plays</span></div>
                        <div><strong>{pad2(ARCHIVE_PLAYLISTS.length)}</strong><span>Playlists</span></div>
                      </div>
                      <p className="archive-setting-paragraph">
                        Everything is stored on this device. Clear, export and restore actions will be wired up in the basic-function phase.
                      </p>
                      <div className="archive-settings-actions">
                        <button type="button" className="archive-button archive-button--outline archive-button--small" onClick={() => notify('Data export will be wired up in the basic-function phase.')}>
                          <SlidersHorizontal size={14} aria-hidden="true" />
                          Manage data
                        </button>
                        <button type="button" className="archive-text-button" onClick={() => notify('Restoring the sample archive will be wired up in the basic-function phase.')}>
                          Restore sample archive
                        </button>
                      </div>
                    </section>

                    <section className="archive-settings-card archive-settings-card--wide archive-settings-card--shortcuts">
                      <div className="archive-settings-card__head">
                        <span className="archive-kicker archive-kicker--small">04 / SHORTCUTS & ABOUT</span>
                        <h2>Shortcuts & About</h2>
                      </div>
                      <div className="archive-shortcut-list">
                        <div><kbd>Space</kbd><span>Play / Pause</span></div>
                        <div><kbd>Ctrl K</kbd><span>Focus search</span></div>
                        <div><kbd>1 — 4</kbd><span>Switch sections</span></div>
                        <div><kbd>Esc</kbd><span>Back one level / to deck</span></div>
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
