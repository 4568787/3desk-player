import {
  ArrowLeft,
  Disc3,
  GripVertical,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { ArchiveCover } from './ArchiveCover';
import {
  ARCHIVE_PLAYLISTS,
  ARCHIVE_TRACKS,
  RECENT_PLAYS,
  formatArchiveDuration,
  getArchivePlaylist,
  getArchiveTrack,
  playlistDuration,
} from './sampleArchive';
import './musicArchive.css';
import './interactionLab.css';

const LAB_SECTIONS = [
  { id: 'turntable', number: '01', label: 'The Turntable' },
  { id: 'listening-tape', number: '02', label: 'The Listening Tape' },
  { id: 'record-crate', number: '03', label: 'The Record Crate' },
  { id: 'trackline', number: '04', label: 'The Trackline' },
  { id: 'control-deck', number: '05', label: 'The Control Deck' },
] as const;

const TAPE_MARKERS = [
  { playId: 'r07', position: 10 },
  { playId: 'r06', position: 27 },
  { playId: 'r05', position: 42 },
  { playId: 'r04', position: 55 },
  { playId: 'r03', position: 67 },
  { playId: 'r02', position: 81 },
  { playId: 'r01', position: 92 },
] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function jumpToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function LabExhibitHead({
  number,
  kicker,
  title,
  badge,
  children,
}: {
  number: string;
  kicker: string;
  title: string;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <header className="lab-exhibit__head">
      <span className="lab-exhibit__number" aria-hidden="true">{number}</span>
      <div className="lab-exhibit__title">
        <span className="lab-kicker">{kicker}</span>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
      {badge ? <span className="lab-exhibit__badge">{badge}</span> : null}
    </header>
  );
}

export function InteractionLabPage({ onBack }: { onBack: () => void }) {
  return (
    <div className="archive-root lab-root">
      <header className="archive-topbar lab-topbar">
        <div className="archive-brand-lockup" aria-label="TUNICATE Personal">
          <span className="archive-brand-mark" aria-hidden="true">
            <Disc3 size={17} strokeWidth={1.8} />
          </span>
          <span className="archive-brand-name">TUNICATE</span>
          <span className="archive-brand-chip">Personal</span>
        </div>

        <div className="lab-topbar__copy">
          <span className="lab-kicker">CONCEPT LAB / BIG INTERACTIONS</span>
          <strong>Listen with your hands.</strong>
        </div>

        <button type="button" className="archive-exit-button" onClick={onBack}>
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Personal</span>
        </button>
      </header>

      <main className="lab-main">
        <div className="lab-wrap">
          <section className="lab-intro">
            <div>
              <div className="lab-intro__eyebrow">
                <Sparkles size={13} aria-hidden="true" />
                FIVE BIG INTERACTIONS · CHOOSE THE ANCHORS
              </div>
              <h1>Listen with your hands.</h1>
              <p>
                These are large-object directions proposed for Personal. Every exhibit below is live — drag,
                scrub, pull or flip. Pick the ones that feel right. The final page stays fully English, and
                the small buttons and sounds come after the anchors are locked.
              </p>
            </div>
            <div className="lab-intro__meta" aria-label="Preview scope">
              <span><strong>05</strong>concept exhibits</span>
              <span><strong>01</strong>personal listening desk</span>
              <span><strong>00</strong>button polish · for now</span>
            </div>
          </section>

          <nav className="lab-index" aria-label="Jump to a concept exhibit">
            {LAB_SECTIONS.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => jumpToSection(section.id)}
              >
                <span>{section.number}</span>
                {section.label}
              </button>
            ))}
          </nav>

          <TurntableExhibit />
          <ListeningTapeExhibit />
          <RecordCrateExhibit />
          <TracklineExhibit />
          <ControlDeckExhibit />

          <footer className="lab-final">
            <span className="lab-kicker">WHAT HAPPENS NEXT</span>
            <h2>Mark the anchors. Then we shape the details.</h2>
            <p>
              Reply with the big interactions you want to keep — for example “Turntable, Listening Tape and
              Trackline.” These previews are intentionally focused on the large gestures: the final audio
              wiring, small controls, sounds and accessibility polish come after this selection.
            </p>
            <div className="lab-final__meta">
              <span>PERSONAL / CONCEPT LAB</span>
              <span>DESIGN PREVIEW · JAN 2027</span>
              <span>ALL COPY IN ENGLISH</span>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}

function TurntableExhibit() {
  const track = getArchiveTrack('t01') ?? ARCHIVE_TRACKS[0];
  const [onPlatter, setOnPlatter] = useState(false);
  const [needleDown, setNeedleDown] = useState(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const recordRef = useRef<HTMLDivElement>(null);
  const platterRef = useRef<HTMLDivElement>(null);

  const hint = needleDown
    ? '03 — Now spinning. Lift the needle when you are done.'
    : onPlatter
      ? '02 — Drop the needle on the record.'
      : '01 — Drag the record out of its sleeve and onto the platter.';

  function beginDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (onPlatter) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = {
      x: event.clientX,
      y: event.clientY,
      offsetX: dragOffsetRef.current.x,
      offsetY: dragOffsetRef.current.y,
    };
    setDragOffset({ x: 0, y: 0 });
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStart.current) return;
    const next = {
      x: event.clientX - dragStart.current.x,
      y: event.clientY - dragStart.current.y,
    };
    dragOffsetRef.current = next;
    setDragOffset(next);
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStart.current) return;
    dragStart.current = null;
    const record = recordRef.current?.getBoundingClientRect();
    const platter = platterRef.current?.getBoundingClientRect();
    const center = record
      ? { x: record.left + record.width / 2, y: record.top + record.height / 2 }
      : null;
    const droppedOnPlatter =
      center !== null &&
      platter !== undefined &&
      center.x > platter.left &&
      center.x < platter.right &&
      center.y > platter.top &&
      center.y < platter.bottom;
    dragOffsetRef.current = { x: 0, y: 0 };
    setDragOffset(null);
    if (droppedOnPlatter) {
      setOnPlatter(true);
      setNeedleDown(false);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function resetTurntable() {
    setOnPlatter(false);
    setNeedleDown(false);
    dragOffsetRef.current = { x: 0, y: 0 };
    setDragOffset(null);
  }

  function toggleNeedle() {
    if (!onPlatter) return;
    setNeedleDown((value) => !value);
  }

  return (
    <section className="lab-exhibit" id="turntable">
      <LabExhibitHead
        number="01"
        kicker="FAVORITES · HERO OBJECT"
        title="The Turntable"
        badge="RECOMMENDED"
      >
        A full-size sleeve, a record you can pull out, and a tonearm that drops. The chosen favorite becomes
        the record on the platter; its sleeve notes open like a gatefold.
      </LabExhibitHead>

      <div className="lab-split">
        <aside className="lab-notes">
          <p>The first-glance anchor for Personal. The record is not decoration — it is the play control.</p>
          <ul>
            <li>Drag the record out of its sleeve onto the platter.</li>
            <li>Drop the needle to start the spin; lift it to stop.</li>
            <li>Later: dragging across the grooves scrubs the real track.</li>
            <li>The sleeve unfolds into mood tags and private notes.</li>
          </ul>
          <span className="lab-notes__tag">FAVORITES / PLAY THIS RECORD</span>
        </aside>

        <div className="lab-turntable-demo">
          <div className="lab-turntable-scene" aria-label="Turntable concept preview">
            <div ref={platterRef} className={`lab-platter${onPlatter ? ' is-filled' : ''}`} aria-hidden="true" />
            <div className={`lab-sleeve${onPlatter ? ' is-empty' : ''}`}>
              <ArchiveCover kind={track.cover} size="large" title={track.title} />
            </div>

            <div
              ref={recordRef}
              className={`lab-record${onPlatter ? ' is-on-platter' : ''}${dragOffset ? ' is-dragging' : ''}${needleDown ? ' is-playing' : ''}`}
              style={dragOffset ? { transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)` } : undefined}
              role={onPlatter ? undefined : 'button'}
              tabIndex={onPlatter ? -1 : 0}
              aria-label={onPlatter ? undefined : 'Pull the record out of its sleeve'}
              onPointerDown={beginDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(event) => {
                if (!onPlatter && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  setOnPlatter(true);
                }
              }}
            >
              <div className={`lab-record__disc${needleDown ? ' is-spinning' : ''}`}>
                <span className="lab-record__label">
                  <strong>33⅓</strong>
                  <span>SIDE A</span>
                </span>
              </div>
            </div>

            <div className={`lab-tonearm${needleDown ? ' is-down' : ''}`} aria-hidden="true">
              <span className="lab-tonearm__pivot" />
              <span className="lab-tonearm__arm" />
              <span className="lab-tonearm__head" />
            </div>
          </div>

          <div className="lab-demo-bar">
            <span className="lab-step-hint">{hint}</span>
            <div className="lab-demo-bar__actions">
              <button
                type="button"
                className="lab-button lab-button--dark"
                onClick={toggleNeedle}
                disabled={!onPlatter}
              >
                {needleDown ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                {needleDown ? 'Lift needle' : 'Drop needle'}
              </button>
              <button type="button" className="lab-button" onClick={resetTurntable}>
                <RotateCcw size={13} aria-hidden="true" />
                Return to sleeve
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ListeningTapeExhibit() {
  const [tapePosition, setTapePosition] = useState(92);
  const [activePlayId, setActivePlayId] = useState('r01');
  const tapeRef = useRef<HTMLDivElement>(null);
  const activePlay = RECENT_PLAYS.find((play) => play.id === activePlayId) ?? RECENT_PLAYS[0];
  const activeTrack = getArchiveTrack(activePlay.trackId) ?? ARCHIVE_TRACKS[0];

  function updateFromClientX(clientX: number) {
    const rect = tapeRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
    setTapePosition(next);
    let closest: { playId: string; position: number } = TAPE_MARKERS[0];
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const marker of TAPE_MARKERS) {
      const distance = Math.abs(marker.position - next);
      if (distance < closestDistance) {
        closestDistance = distance;
        closest = marker;
      }
    }
    if (closestDistance < 4) setActivePlayId(closest.playId);
  }

  function beginTapeDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromClientX(event.clientX);
  }

  function moveTapeDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      updateFromClientX(event.clientX);
    }
  }

  return (
    <section className="lab-exhibit" id="listening-tape">
      <LabExhibitHead
        number="02"
        kicker="RECENTLY PLAYED · DATA OBJECT"
        title="The Listening Tape"
        badge="RECOMMENDED"
      >
        The recent-listening log becomes one long physical tape. Every sleeve is a moment; drag the tape
        head to move through the day and pull up what was playing there.
      </LabExhibitHead>

      <div className="lab-split">
        <aside className="lab-notes">
          <p>History as something you scrub, not something you scroll. The tape holds the whole week.</p>
          <ul>
            <li>Drag the large tape head left and right; it snaps to nearby plays.</li>
            <li>Click any mini sleeve to jump straight to that moment.</li>
            <li>Below the tape: exact time, repeat count and resume point.</li>
            <li>Later: release the head to resume that track where it stopped.</li>
          </ul>
          <span className="lab-notes__tag">RECENTLY PLAYED / LISTENING LOG</span>
        </aside>

        <div className="lab-tape-demo">
          <div className="lab-tape" ref={tapeRef}>
            {TAPE_MARKERS.map((marker) => {
              const play = RECENT_PLAYS.find((entry) => entry.id === marker.playId);
              const track = play ? getArchiveTrack(play.trackId) : undefined;
              if (!play || !track) return null;
              const active = play.id === activePlayId;
              return (
                <button
                  key={marker.playId}
                  type="button"
                  className={`lab-tape-marker${active ? ' is-active' : ''}`}
                  style={{ left: `${marker.position}%` }}
                  onClick={() => {
                    setTapePosition(marker.position);
                    setActivePlayId(marker.playId);
                  }}
                  aria-label={`${track.title}, ${play.group} at ${play.timeLabel}`}
                  aria-pressed={active}
                >
                  <ArchiveCover kind={track.cover} size="small" />
                  <span>{play.timeLabel}</span>
                </button>
              );
            })}

            <button
              type="button"
              className="lab-tape__head"
              style={{ left: `${tapePosition}%` }}
              onPointerDown={beginTapeDrag}
              onPointerMove={moveTapeDrag}
              aria-label="Drag the listening tape head"
              title="Drag the tape head"
            >
              <span className="lab-tape__head-knob">
                <GripVertical size={15} aria-hidden="true" />
              </span>
            </button>
          </div>
          <div className="lab-tape__axis" aria-hidden="true">
            <span>EARLIER THIS WEEK</span>
            <span>NOW</span>
          </div>

          <div className="lab-tape-info">
            <div className="lab-tape-info__cover">
              <ArchiveCover kind={activeTrack.cover} size="default" />
            </div>
            <div className="lab-tape-info__copy">
              <span className="lab-kicker">
                {activePlay.group.toUpperCase()} · {activePlay.timeLabel} · {activePlay.count}× PLAYED
              </span>
              <h3>{activeTrack.title}</h3>
              <p>{activeTrack.artist} · {activeTrack.album} · {activeTrack.mood}</p>
            </div>
            <div className="lab-tape-info__side">
              <span>{activePlay.resumeLabel}</span>
              <span>{formatArchiveDuration(activeTrack.duration)}</span>
              <span>{Math.round(activePlay.progress * 100)}% through</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function RecordCrateExhibit() {
  const [selectedId, setSelectedId] = useState(ARCHIVE_PLAYLISTS[0].id);
  const selected = getArchivePlaylist(selectedId) ?? ARCHIVE_PLAYLISTS[0];

  return (
    <section className="lab-exhibit" id="record-crate">
      <LabExhibitHead
        number="03"
        kicker="PLAYLISTS · COLLECTION OBJECT"
        title="The Record Crate"
        badge="RECOMMENDED"
      >
        Playlists sit in an open crate as sleeves you can flip through and pull out. The sleeve cover is
        still a live collage of its tracks; the gesture is browsing your own crate.
      </LabExhibitHead>

      <div className="lab-split">
        <aside className="lab-notes">
          <p>Your playlists should feel collected, not listed. The crate is the browse surface itself.</p>
          <ul>
            <li>Scroll sideways through the crate; sleeves lean in a loose row.</li>
            <li>Click a sleeve to pull it upright and read its details.</li>
            <li>The artwork stays an automatic 2×2 collage of the songs inside.</li>
            <li>Later: drag a track in or out of a sleeve to edit the playlist.</li>
          </ul>
          <span className="lab-notes__tag">PLAYLISTS / PRIVATE EDITIONS</span>
        </aside>

        <div className="lab-crate-demo">
          <div className="lab-crate-shell">
            <div className="lab-crate" role="group" aria-label="Record crate of playlists">
              {ARCHIVE_PLAYLISTS.map((playlist, index) => {
                const selectedClass = playlist.id === selected.id ? ' is-pulled' : '';
                const artTracks = playlist.trackIds
                  .slice(0, 4)
                  .flatMap((trackId) => {
                    const track = getArchiveTrack(trackId);
                    return track ? [track] : [];
                  });
                return (
                  <button
                    key={playlist.id}
                    type="button"
                    className={`lab-crate-sleeve${selectedClass}`}
                    onClick={() => setSelectedId(playlist.id)}
                    aria-pressed={playlist.id === selected.id}
                    aria-label={`Pull out ${playlist.title}`}
                  >
                    <span className="lab-crate-sleeve__cover">
                      <span className="lab-crate-sleeve__serial">{pad2(index + 1)}</span>
                      <span className="archive-mosaic">
                        {artTracks.map((track, artIndex) => (
                          <ArchiveCover key={`${track.id}-${artIndex}`} kind={track.cover} size="small" />
                        ))}
                      </span>
                    </span>
                    <span className="lab-crate-sleeve__label">
                      <strong>{playlist.title}</strong>
                      <span>{playlist.trackIds.length} tracks · {Math.round(playlistDuration(playlist) / 60)} min</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <span className="lab-crate__lip" aria-hidden="true">
              PRIVATE EDITIONS · PULL A SLEEVE
            </span>
          </div>

          <div className="lab-crate-info">
            <div className="lab-crate-info__copy">
              <span className="lab-kicker">PULLED OUT / {selected.updatedLabel.toUpperCase()}</span>
              <h3>{selected.title}</h3>
              <p>{selected.description}</p>
            </div>
            <div className="lab-crate-info__meta">
              <span>{selected.trackIds.length} TRACKS</span>
              <span>{Math.round(playlistDuration(selected) / 60)} MIN</span>
              <span>2×2 LIVE COLLAGE</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TracklineExhibit() {
  const basePlaylist = ARCHIVE_PLAYLISTS[0];
  const [order, setOrder] = useState<string[]>(() => [...basePlaylist.trackIds]);
  const [activeId, setActiveId] = useState(basePlaylist.trackIds[0]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const tracks = order.flatMap((trackId) => {
    const track = getArchiveTrack(trackId);
    return track ? [track] : [];
  });
  const totalSeconds = tracks.reduce((sum, track) => sum + track.duration, 0);
  const activeTrack = getArchiveTrack(activeId) ?? ARCHIVE_TRACKS[0];

  function moveTrack(draggedId: string, overId: string) {
    if (draggedId === overId) return;
    setOrder((current) => {
      const from = current.indexOf(draggedId);
      const to = current.indexOf(overId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      next.splice(from, 1);
      next.splice(to, 0, draggedId);
      return next;
    });
    setActiveId(draggedId);
  }

  function beginTrackDrag(event: ReactDragEvent<HTMLDivElement>, trackId: string) {
    setDraggingId(trackId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', trackId);
  }

  function dropTrack(event: ReactDragEvent<HTMLDivElement>, targetId: string) {
    event.preventDefault();
    const draggedId = event.dataTransfer.getData('text/plain') || draggingId;
    if (draggedId) moveTrack(draggedId, targetId);
    setDraggingId(null);
  }

  function restoreOrder() {
    setOrder([...basePlaylist.trackIds]);
    setActiveId(basePlaylist.trackIds[0]);
    setDraggingId(null);
  }

  return (
    <section className="lab-exhibit" id="trackline">
      <LabExhibitHead
        number="04"
        kicker="PLAYLIST DETAIL · EDITABLE OBJECT"
        title="The Trackline"
        badge="RECOMMENDED"
      >
        A playlist becomes a proportional strip of records — long songs get long blocks. Drag blocks to
        re-sequence the sleeve, click any one to inspect it, and read the order at a glance.
      </LabExhibitHead>

      <div className="lab-split">
        <aside className="lab-notes">
          <p>The structure of a playlist is the hero object. Ordering stops being a drag-handle row inside a list.</p>
          <ul>
            <li>Each block width mirrors its duration, so the mix has a visible shape.</li>
            <li>Drag one block onto another to change the order.</li>
            <li>Click a block to see its title, artist and album.</li>
            <li>Later: the playback needle sweeps across the same strip in real time.</li>
          </ul>
          <span className="lab-notes__tag">PLAYLIST DETAIL / LETTERS AFTER DARK</span>
        </aside>

        <div className="lab-trackline-demo">
          <div className="lab-trackline__meta">
            <span className="lab-kicker">SLEEVE / {basePlaylist.title.toUpperCase()}</span>
            <span>{tracks.length} tracks · {Math.round(totalSeconds / 60)} min · drag to re-sequence</span>
          </div>
          <div className="lab-trackline" role="list" aria-label="Reorderable trackline">
            {tracks.map((track, index) => {
              const active = track.id === activeId;
              const dragging = track.id === draggingId;
              return (
                <div
                  key={track.id}
                  role="listitem"
                  tabIndex={0}
                  draggable
                  className={`lab-track-block${active ? ' is-active' : ''}${dragging ? ' is-dragging' : ''}`}
                  style={{ flexGrow: track.duration, flexBasis: 0 }}
                  onClick={() => setActiveId(track.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setActiveId(track.id);
                    }
                  }}
                  onDragStart={(event) => beginTrackDrag(event, track.id)}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(event) => dropTrack(event, track.id)}
                  onDragEnd={() => setDraggingId(null)}
                  aria-label={`${track.title}, ${formatArchiveDuration(track.duration)}. Drag to re-sequence.`}
                >
                  <span className="lab-track-block__index">{pad2(index + 1)}</span>
                  <span className="lab-track-block__cover">
                    <ArchiveCover kind={track.cover} size="small" />
                  </span>
                  <strong>{track.title}</strong>
                  <span className="lab-track-block__time">{formatArchiveDuration(track.duration)}</span>
                  <GripVertical className="lab-track-block__grip" size={14} aria-hidden="true" />
                </div>
              );
            })}
          </div>

          <div className="lab-trackline-info">
            <div>
              <span className="lab-kicker">SELECTED BLOCK</span>
              <h3>{activeTrack.title}</h3>
              <p>{activeTrack.artist} · {activeTrack.album} · {activeTrack.mood}</p>
            </div>
            <button type="button" className="lab-button" onClick={restoreOrder}>
              <RotateCcw size={13} aria-hidden="true" />
              Restore original order
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function LabToggle({
  checked,
  onChange,
  label,
  onText = 'ON',
  offText = 'OFF',
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  onText?: string;
  offText?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`lab-switch${checked ? ' is-on' : ''}`}
      onClick={onChange}
    >
      <span className="lab-switch__knob" aria-hidden="true" />
      <span className="lab-switch__text">{checked ? onText : offText}</span>
    </button>
  );
}

function ControlDeckExhibit() {
  const [volume, setVolume] = useState(68);
  const [speed, setSpeed] = useState(1);
  const [shuffle, setShuffle] = useState(true);
  const [repeatAll, setRepeatAll] = useState(false);
  const [output, setOutput] = useState('Studio monitors');
  const outputs = ['Studio monitors', 'Headphones', 'USB DAC'];

  return (
    <section className="lab-exhibit" id="control-deck">
      <LabExhibitHead
        number="05"
        kicker="SETTINGS · CONSOLE OBJECT"
        title="The Control Deck"
        badge="SUPPORTING"
      >
        Settings become a small hardware console — a real fader, a speed rocker, chunky switches and
        output sockets. Every control changes the value right where you can see it.
      </LabExhibitHead>

      <div className="lab-split">
        <aside className="lab-notes">
          <p>Less form, more deck. The settings page keeps the same physical language as the record objects.</p>
          <ul>
            <li>The volume fader lights the level meter as you pull it.</li>
            <li>Speed snaps between 0.75, 1, 1.25 and 1.5.</li>
            <li>Shuffle and repeat are satisfying physical switches.</li>
            <li>Later: every control is bound to the real PlayerContext.</li>
          </ul>
          <span className="lab-notes__tag">SETTINGS / SOUND &amp; OUTPUT</span>
        </aside>

        <div className="lab-deck">
          <div className="lab-deck__top">
            <div>
              <span className="lab-kicker">OUTPUT ROUTING</span>
              <h3>{output}</h3>
            </div>
            <div className="lab-deck__outputs" role="group" aria-label="Output routing preview">
              {outputs.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`lab-output${output === option ? ' is-active' : ''}`}
                  onClick={() => setOutput(option)}
                  aria-pressed={output === option}
                >
                  <span aria-hidden="true" />
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-deck__grid">
            <div className="lab-deck__fader">
              <div className="lab-deck__label">
                <span className="lab-kicker">VOLUME</span>
                <strong>{volume}%</strong>
              </div>
              <div className="lab-deck__fader-row">
                <Volume2 size={17} aria-hidden="true" />
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  className="lab-range"
                  style={{ '--lab-progress': `${volume}%` } as CSSProperties}
                  aria-label="Preview volume"
                />
              </div>
            </div>

            <div className="lab-deck__speed">
              <div className="lab-deck__label">
                <span className="lab-kicker">PLAYBACK SPEED</span>
                <strong>{speed.toFixed(speed % 1 === 0 ? 1 : 2)}×</strong>
              </div>
              <div className="lab-speed-rocker" role="group" aria-label="Playback speed preview">
                {[0.75, 1, 1.25, 1.5].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    className={speed === rate ? 'is-active' : undefined}
                    onClick={() => setSpeed(rate)}
                    aria-pressed={speed === rate}
                  >
                    {rate.toFixed(rate % 1 === 0 ? 1 : 2)}×
                  </button>
                ))}
              </div>
            </div>

            <div className="lab-deck__switches">
              <div className="lab-deck__toggle-row">
                <div>
                  <span className="lab-kicker">SHUFFLE</span>
                  <p>Chance picks the next sleeve.</p>
                </div>
                <LabToggle checked={shuffle} onChange={() => setShuffle((value) => !value)} label="Shuffle preview" />
              </div>
              <div className="lab-deck__toggle-row">
                <div>
                  <span className="lab-kicker">REPEAT ALL</span>
                  <p>Loop the whole sleeve.</p>
                </div>
                <LabToggle
                  checked={repeatAll}
                  onChange={() => setRepeatAll((value) => !value)}
                  label="Repeat all preview"
                  onText="LOOP"
                  offText="OFF"
                />
              </div>
            </div>
          </div>

          <div className="lab-deck__meter" aria-label="Decorative level meter">
            <span className="lab-kicker">LEVEL</span>
            <div className="lab-deck__meter-bars" aria-hidden="true">
              {Array.from({ length: 24 }, (_, index) => (
                <span
                  key={index}
                  style={{
                    height: `${Math.max(2, ((index * 37 + 23) % 62) * (volume / 100) + 8)}px`,
                  }}
                />
              ))}
            </div>
            <span className="lab-deck__meter-readout">
              {shuffle ? 'SHUFFLE ON' : 'SHUFFLE OFF'} · {repeatAll ? 'LOOP ALL' : 'PLAY ONCE'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
