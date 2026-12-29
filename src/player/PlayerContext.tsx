import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  MediaActionTypes,
  MediaProvider,
  useMediaDispatch,
  useMediaRef,
  useMediaSelector,
} from 'media-chrome/react/media-store';
import {
  createDemoTrack,
  extractTrackFromFile,
  revokeTrackUrls,
  webAudioEngine,
} from '../audio';
import { getFileStem, matchSidecarLrc } from '../lyrics';
import type {
  AudioFrame,
  AudioOutputDevice,
  LocalTrack,
  PlayerContextValue,
  RepeatMode,
} from '../types/audio';

const OUTPUT_SINK_STORAGE_KEY = 'tunicate-audio-output-sink';

const BASE_OUTPUT_DEVICES: AudioOutputDevice[] = [
  {
    deviceId: 'silent',
    label: 'Silent (No Audio Output)',
    kind: 'silent',
  },
  {
    deviceId: 'default',
    label: 'System Default Output',
    kind: 'default',
  },
];

type MediaDevicesWithOutputPicker = MediaDevices & {
  selectAudioOutput?: () => Promise<MediaDeviceInfo>;
};

function readSavedOutputSink(): string {
  try {
    const saved = globalThis.localStorage?.getItem(OUTPUT_SINK_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // Ignore storage failures.
  }
  // Default to silent monitor so audio never unexpectedly routes into headphones.
  return 'silent';
}

const AUDIO_FILE_EXTENSIONS = [
  '.mp3',
  '.flac',
  '.wav',
  '.ogg',
  '.m4a',
  '.aac',
  '.opus',
  '.webm',
];

const KEYBOARD_SEEK_STEP_SECONDS = 5;
/** Minimum delta (seconds) before the rAF smooth clock commits a re-render (~30–50fps). */
const SMOOTH_TIME_EPSILON_SECONDS = 0.02;

const PlayerContext = createContext<PlayerContextValue | null>(null);

function isLrcFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.lrc');
}

function isAudioFile(file: File): boolean {
  if (file.type.startsWith('audio/')) return true;
  const name = file.name.toLowerCase();
  return AUDIO_FILE_EXTENSIONS.some((extension) => name.endsWith(extension));
}

function describeError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return fallback;
}

function pickRandomOtherTrackId(
  tracks: LocalTrack[],
  excludeId: string | null,
  allowedIds?: Set<string>,
): string | null {
  const candidates = tracks.filter(
    (track) =>
      track.id !== excludeId && (!allowedIds || allowedIds.has(track.id)),
  );
  if (candidates.length === 0) return null;
  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index]?.id ?? null;
}

export interface PlayerProviderProps {
  children: ReactNode;
}

/**
 * Owns the single native `<audio>` element and binds it to Media Chrome's
 * headless MediaStore (via `useMediaRef`) and the shared Web Audio engine.
 * Every transport action is dispatched through `useMediaDispatch()` +
 * `MediaActionTypes` so Media Chrome remains the source of truth for
 * playback state, while React context adds library, lyrics and repeat/shuffle
 * orchestration on top.
 */
export function PlayerProvider({ children }: PlayerProviderProps) {
  return (
    <MediaProvider>
      <PlayerStateProvider>{children}</PlayerStateProvider>
    </MediaProvider>
  );
}

function PlayerStateProvider({ children }: PlayerProviderProps) {
  // `useMediaDispatch()` returns a new wrapper function on every render. Keep a
  // latest-value ref and expose a stable dispatcher so effects/callbacks that
  // depend on it don't re-run on every re-render.
  const mediaDispatch = useMediaDispatch();
  const mediaDispatchRef = useRef(mediaDispatch);
  mediaDispatchRef.current = mediaDispatch;
  const dispatch = useCallback<typeof mediaDispatch>(
    (action) => {
      mediaDispatchRef.current(action);
    },
    [],
  );

  const mediaRef = useMediaRef();
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaRefLatest = useRef(mediaRef);
  mediaRefLatest.current = mediaRef;

  // Combined ref callback: keeps a stable identity so React never detaches
  // and re-attaches the element on re-render (which would reset the store).
  const bindAudioElement = useCallback((element: HTMLAudioElement | null) => {
    mediaRefLatest.current(element);
    webAudioEngine.attachAudioElement(element);
    audioElRef.current = element;
  }, []);

  // ---- Media Chrome headless state (source of truth for transport) ----
  const mediaPaused = useMediaSelector((state) => state.mediaPaused ?? true);
  const mediaCurrentTime = useMediaSelector(
    (state) => state.mediaCurrentTime ?? 0,
  );
  const mediaDuration = useMediaSelector((state) => state.mediaDuration ?? 0);
  const mediaVolume = useMediaSelector((state) => state.mediaVolume ?? 1);
  const mediaMuted = useMediaSelector((state) => state.mediaMuted ?? false);
  const mediaPlaybackRate = useMediaSelector(
    (state) => state.mediaPlaybackRate ?? 1,
  );
  const mediaLoading = useMediaSelector((state) => state.mediaLoading ?? false);
  const mediaEnded = useMediaSelector((state) => state.mediaEnded ?? false);

  // ---- Library / transport preferences owned by React ----
  const [tracks, setTracks] = useState<LocalTrack[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [shuffle, setShuffle] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refinedDuration, setRefinedDuration] = useState(0);
  const [outputDevices, setOutputDevices] =
    useState<AudioOutputDevice[]>(BASE_OUTPUT_DEVICES);
  const [activeOutputSinkId, setActiveOutputSinkId] =
    useState<string>(readSavedOutputSink);
  const [pickedDevices, setPickedDevices] = useState<AudioOutputDevice[]>([]);

  const supportsOutputSelection = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const proto = window.AudioContext?.prototype as
      | { setSinkId?: unknown }
      | undefined;
    const elProto =
      typeof HTMLMediaElement !== 'undefined'
        ? (HTMLMediaElement.prototype as { setSinkId?: unknown })
        : undefined;
    return (
      typeof proto?.setSinkId === 'function' ||
      typeof elProto?.setSinkId === 'function'
    );
  }, []);

  const refreshOutputDevices = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      setOutputDevices([...BASE_OUTPUT_DEVICES, ...pickedDevices]);
      return;
    }

    try {
      const enumerated = await navigator.mediaDevices.enumerateDevices();
      const seen = new Set<string>(['silent', 'default']);
      const hardware: AudioOutputDevice[] = [];
      let unlabeledIndex = 1;

      for (const dev of enumerated) {
        if (dev.kind !== 'audiooutput') continue;
        if (!dev.deviceId || dev.deviceId === 'default' || seen.has(dev.deviceId)) {
          continue;
        }
        seen.add(dev.deviceId);
        hardware.push({
          deviceId: dev.deviceId,
          label: dev.label?.trim() || `Audio Channel ${unlabeledIndex++}`,
          kind: 'device',
        });
      }

      for (const picked of pickedDevices) {
        if (!seen.has(picked.deviceId)) {
          seen.add(picked.deviceId);
          hardware.push(picked);
        }
      }

      setOutputDevices([...BASE_OUTPUT_DEVICES, ...hardware]);
    } catch {
      setOutputDevices([...BASE_OUTPUT_DEVICES, ...pickedDevices]);
    }
  }, [pickedDevices]);

  const selectOutputSink = useCallback(async (sinkId: string) => {
    const nextSink = sinkId || 'silent';
    setActiveOutputSinkId(nextSink);
    try {
      globalThis.localStorage?.setItem(OUTPUT_SINK_STORAGE_KEY, nextSink);
    } catch {
      // Ignore storage failures.
    }
    await webAudioEngine.setOutputSink(nextSink);
  }, []);

  const pickSystemOutputDevice = useCallback(async () => {
    const md =
      typeof navigator !== 'undefined'
        ? (navigator.mediaDevices as MediaDevicesWithOutputPicker | undefined)
        : undefined;
    if (!md || typeof md.selectAudioOutput !== 'function') {
      await refreshOutputDevices();
      return;
    }
    try {
      const chosen = await md.selectAudioOutput();
      if (chosen?.deviceId) {
        const entry: AudioOutputDevice = {
          deviceId: chosen.deviceId,
          label: chosen.label?.trim() || 'Selected Output Channel',
          kind: chosen.deviceId === 'default' ? 'default' : 'device',
        };
        setPickedDevices((prev) => {
          const rest = prev.filter((d) => d.deviceId !== entry.deviceId);
          return entry.kind === 'device' ? [...rest, entry] : rest;
        });
        await selectOutputSink(entry.deviceId);
        await refreshOutputDevices();
      }
    } catch (error) {
      // User canceling the system picker is not an error.
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        return;
      }
      setErrorMessage(
        describeError(error, 'Could not switch audio output channel.'),
      );
    }
  }, [refreshOutputDevices, selectOutputSink]);

  useEffect(() => {
    void webAudioEngine.setOutputSink(activeOutputSinkId);
  }, [activeOutputSinkId]);

  useEffect(() => {
    void refreshOutputDevices();
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md || typeof md.addEventListener !== 'function') return;
    const handleDeviceChange = () => {
      void refreshOutputDevices();
    };
    md.addEventListener('devicechange', handleDeviceChange);
    return () => {
      md.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshOutputDevices]);

  // ---- Smooth display clock (rAF while playing, element position while paused) ----
  const [smoothTime, setSmoothTime] = useState(0);
  const [displayTime, setDisplayTime] = useState(0);

  const currentTrack = useMemo(
    () => tracks.find((track) => track.id === currentTrackId) ?? null,
    [tracks, currentTrackId],
  );

  const mediaDurationSafe =
    Number.isFinite(mediaDuration) && mediaDuration > 0 ? mediaDuration : 0;
  const metadataDuration = currentTrack?.metadata.duration;
  const fallbackDuration =
    typeof metadataDuration === 'number' &&
    Number.isFinite(metadataDuration) &&
    metadataDuration > 0
      ? metadataDuration
      : 0;
  const duration =
    mediaDurationSafe > 0
      ? mediaDurationSafe
      : refinedDuration > 0
        ? refinedDuration
        : fallbackDuration;

  // `ended` can leave `paused` false on some browsers; treat ended playback as stopped.
  const isPlaying = !mediaPaused && !mediaEnded;
  const currentTime = isPlaying ? smoothTime : displayTime;
  const volume = Number.isFinite(mediaVolume) ? mediaVolume : 1;
  const muted = mediaMuted;
  const playbackRate =
    Number.isFinite(mediaPlaybackRate) && mediaPlaybackRate > 0
      ? mediaPlaybackRate
      : 1;
  // Spinner only while importing or while a play request is actively buffering.
  const isLoading =
    isImporting || (currentTrack !== null && mediaLoading && !mediaPaused);

  // ---- Mutable refs used by stable callbacks and event listeners ----
  const playbackRateRef = useRef(1);
  const repeatModeRef = useRef<RepeatMode>('off');
  repeatModeRef.current = repeatMode;
  const pendingAutoPlayRef = useRef(false);
  const shufflePlayedRef = useRef<Set<string>>(new Set());
  const importDepthRef = useRef(0);
  const demoLoadingRef = useRef(false);

  const latestRef = useRef({
    tracks,
    currentTrackId,
    currentTrack,
    isPlaying,
    mediaPaused,
    mediaEnded,
    mediaMuted,
    mediaVolume,
    duration,
    currentTime,
    playbackRate,
    repeatMode,
    shuffle,
    isImporting,
  });
  latestRef.current = {
    tracks,
    currentTrackId,
    currentTrack,
    isPlaying,
    mediaPaused,
    mediaEnded,
    mediaMuted,
    mediaVolume,
    duration,
    currentTime,
    playbackRate,
    repeatMode,
    shuffle,
    isImporting,
  };

  // ---- Audio element event handlers ----
  const handleAudioPlay = useCallback(() => {
    pendingAutoPlayRef.current = false;
    void webAudioEngine.ensureResumed();
  }, []);

  const handleAudioError = useCallback(() => {
    const element = audioElRef.current;
    const code = element?.error?.code;
    if (!latestRef.current.currentTrackId || !code) return;
    pendingAutoPlayRef.current = false;
    const detail = element?.error?.message?.trim();
    setErrorMessage(
      detail
        ? `Playback error: ${detail}`
        : 'This audio file could not be played.',
    );
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    const element = audioElRef.current;
    if (element && Number.isFinite(element.duration) && element.duration > 0) {
      setRefinedDuration(element.duration);
    }
    // Loading a new source can reset playbackRate / loop; re-assert preferences.
    dispatch({
      type: MediaActionTypes.MEDIA_PLAYBACK_RATE_REQUEST,
      detail: playbackRateRef.current,
    });
    dispatch({
      type: MediaActionTypes.MEDIA_LOOP_REQUEST,
      detail: repeatModeRef.current === 'one',
    });
    // Retry a pending auto-play once metadata is ready (covers a dropped request
    // right after a previous media error).
    if (pendingAutoPlayRef.current) {
      void webAudioEngine.ensureResumed();
      dispatch({ type: MediaActionTypes.MEDIA_PLAY_REQUEST });
    }
  }, [dispatch]);

  const handleEnded = useCallback(() => {
    const {
      tracks: currentTracks,
      currentTrackId: activeId,
      repeatMode: mode,
      shuffle: shuffleOn,
    } = latestRef.current;
    if (!activeId || currentTracks.length === 0) return;

    const restartCurrent = () => {
      setDisplayTime(0);
      setSmoothTime(0);
      dispatch({ type: MediaActionTypes.MEDIA_SEEK_REQUEST, detail: 0 });
      void webAudioEngine.ensureResumed();
      dispatch({ type: MediaActionTypes.MEDIA_PLAY_REQUEST });
    };

    if (mode === 'one') {
      // Normally handled natively via MEDIA_LOOP_REQUEST; kept as a fallback.
      restartCurrent();
      return;
    }

    let targetId: string | null = null;

    if (shuffleOn) {
      const candidates = currentTracks.filter(
        (track) =>
          track.id !== activeId && !shufflePlayedRef.current.has(track.id),
      );
      if (candidates.length > 0) {
        targetId =
          candidates[Math.floor(Math.random() * candidates.length)]?.id ?? null;
      } else if (mode === 'all') {
        targetId =
          pickRandomOtherTrackId(currentTracks, activeId) ?? activeId;
      }
      // repeatMode 'off' + shuffle: stop once every track has played.
    } else {
      const index = currentTracks.findIndex((track) => track.id === activeId);
      if (index === -1) {
        targetId = currentTracks[0]?.id ?? null;
      } else if (index + 1 < currentTracks.length) {
        targetId = currentTracks[index + 1]?.id ?? null;
      } else if (mode === 'all') {
        targetId = currentTracks[0]?.id ?? null;
      }
      // repeatMode 'off' + end of list: stop on the ended track.
    }

    if (!targetId) return;

    if (targetId === activeId) {
      restartCurrent();
      return;
    }

    shufflePlayedRef.current.add(targetId);
    pendingAutoPlayRef.current = true;
    setCurrentTrackId(targetId);
  }, [dispatch]);

  // ---- Transport actions (all dispatched through Media Chrome) ----
  const play = useCallback(() => {
    const { currentTrackId: activeId } = latestRef.current;
    const element = audioElRef.current;
    if (!activeId || !element) return;
    void webAudioEngine.ensureResumed();
    if (element.ended || latestRef.current.mediaEnded) {
      setDisplayTime(0);
      setSmoothTime(0);
      dispatch({ type: MediaActionTypes.MEDIA_SEEK_REQUEST, detail: 0 });
    }
    dispatch({ type: MediaActionTypes.MEDIA_PLAY_REQUEST });
  }, [dispatch]);

  const pause = useCallback(() => {
    if (!latestRef.current.currentTrackId) return;
    pendingAutoPlayRef.current = false;
    const element = audioElRef.current;
    if (element && Number.isFinite(element.currentTime)) {
      setDisplayTime(element.currentTime);
      setSmoothTime(element.currentTime);
    }
    dispatch({ type: MediaActionTypes.MEDIA_PAUSE_REQUEST });
  }, [dispatch]);

  const togglePlay = useCallback(() => {
    const { currentTrackId: activeId, mediaPaused: pausedNow } =
      latestRef.current;
    if (!activeId) return;
    if (pausedNow) {
      play();
    } else {
      pause();
    }
  }, [play, pause]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!Number.isFinite(seconds)) return;
      const { currentTrackId: activeId, duration: totalDuration } =
        latestRef.current;
      if (!activeId) return;
      const element = audioElRef.current;
      const elementDuration =
        element && Number.isFinite(element.duration) && element.duration > 0
          ? element.duration
          : 0;
      const maxDuration = elementDuration || totalDuration;
      const clamped =
        maxDuration > 0
          ? Math.min(Math.max(seconds, 0), maxDuration)
          : Math.max(seconds, 0);
      setDisplayTime(clamped);
      setSmoothTime(clamped);
      dispatch({ type: MediaActionTypes.MEDIA_SEEK_REQUEST, detail: clamped });
    },
    [dispatch],
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const element = audioElRef.current;
      const base =
        element && Number.isFinite(element.currentTime)
          ? element.currentTime
          : latestRef.current.currentTime;
      seekTo(base + deltaSeconds);
    },
    [seekTo],
  );

  const setVolume = useCallback(
    (nextVolume: number) => {
      if (!Number.isFinite(nextVolume)) return;
      const clamped = Math.min(1, Math.max(0, nextVolume));
      dispatch({
        type: MediaActionTypes.MEDIA_VOLUME_REQUEST,
        detail: clamped,
      });
    },
    [dispatch],
  );

  const toggleMute = useCallback(() => {
    if (latestRef.current.mediaMuted) {
      dispatch({ type: MediaActionTypes.MEDIA_UNMUTE_REQUEST });
    } else {
      dispatch({ type: MediaActionTypes.MEDIA_MUTE_REQUEST });
    }
  }, [dispatch]);

  const setPlaybackRate = useCallback(
    (rate: number) => {
      if (!Number.isFinite(rate) || rate <= 0) return;
      playbackRateRef.current = rate;
      dispatch({
        type: MediaActionTypes.MEDIA_PLAYBACK_RATE_REQUEST,
        detail: rate,
      });
    },
    [dispatch],
  );

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((previous) =>
      previous === 'off' ? 'all' : previous === 'all' ? 'one' : 'off',
    );
  }, []);

  const toggleShuffle = useCallback(() => {
    const next = !latestRef.current.shuffle;
    shufflePlayedRef.current.clear();
    if (next && latestRef.current.currentTrackId) {
      shufflePlayedRef.current.add(latestRef.current.currentTrackId);
    }
    setShuffle(next);
  }, []);

  const getAudioFrame = useCallback((): AudioFrame => {
    return webAudioEngine.getAudioFrame();
  }, []);

  // ---- Library management ----
  const beginImport = useCallback(() => {
    importDepthRef.current += 1;
    setIsImporting(true);
  }, []);

  const endImport = useCallback(() => {
    importDepthRef.current = Math.max(0, importDepthRef.current - 1);
    if (importDepthRef.current === 0) setIsImporting(false);
  }, []);

  const selectTrackInternal = useCallback(
    (trackId: string, autoPlay: boolean, restart = false) => {
      const { tracks: currentTracks, currentTrackId: activeId } =
        latestRef.current;
      if (!currentTracks.some((track) => track.id === trackId)) return;

      if (trackId === activeId) {
        if (restart) {
          setDisplayTime(0);
          setSmoothTime(0);
          dispatch({ type: MediaActionTypes.MEDIA_SEEK_REQUEST, detail: 0 });
        }
        if (autoPlay) {
          play();
        } else {
          pendingAutoPlayRef.current = false;
        }
        return;
      }

      shufflePlayedRef.current.add(trackId);
      pendingAutoPlayRef.current = autoPlay;
      setErrorMessage(null);
      setCurrentTrackId(trackId);
    },
    [dispatch, play],
  );

  const selectTrack = useCallback(
    (trackId: string, autoPlay = true) => {
      selectTrackInternal(trackId, autoPlay);
    },
    [selectTrackInternal],
  );

  const nextTrack = useCallback(() => {
    const {
      tracks: currentTracks,
      currentTrackId: activeId,
      shuffle: shuffleOn,
      repeatMode: mode,
    } = latestRef.current;
    if (currentTracks.length === 0) return;

    let targetId: string | null = null;

    if (shuffleOn) {
      if (mode === 'off' && activeId) {
        targetId = pickRandomOtherTrackId(
          currentTracks,
          activeId,
          shufflePlayedRef.current,
        );
        if (!targetId) {
          // Every track has been visited once: start a fresh shuffle round.
          shufflePlayedRef.current.clear();
          shufflePlayedRef.current.add(activeId);
        }
      }
      targetId =
        targetId ??
        pickRandomOtherTrackId(currentTracks, activeId) ??
        activeId ??
        currentTracks[0]?.id ??
        null;
    } else {
      const index = currentTracks.findIndex((track) => track.id === activeId);
      if (index === -1) {
        targetId = currentTracks[0]?.id ?? null;
      } else if (index + 1 < currentTracks.length) {
        targetId = currentTracks[index + 1]?.id ?? null;
      } else if (mode === 'all') {
        targetId = currentTracks[0]?.id ?? null;
      }
    }

    if (targetId) selectTrackInternal(targetId, true);
  }, [selectTrackInternal]);

  const prevTrack = useCallback(() => {
    const {
      tracks: currentTracks,
      currentTrackId: activeId,
      shuffle: shuffleOn,
      repeatMode: mode,
    } = latestRef.current;
    if (currentTracks.length === 0) return;

    let targetId: string | null = null;

    if (shuffleOn) {
      targetId =
        pickRandomOtherTrackId(currentTracks, activeId) ??
        activeId ??
        currentTracks[0]?.id ??
        null;
    } else {
      const index = currentTracks.findIndex((track) => track.id === activeId);
      if (index === -1) {
        targetId = currentTracks[0]?.id ?? null;
      } else if (index > 0) {
        targetId = currentTracks[index - 1]?.id ?? null;
      } else if (mode === 'all' && currentTracks.length > 1) {
        targetId = currentTracks[currentTracks.length - 1]?.id ?? null;
      } else {
        targetId = activeId;
      }
    }

    if (!targetId) return;
    if (targetId === activeId) {
      // Restart the current track (first track with repeat off, or single track).
      selectTrackInternal(targetId, true, true);
    } else {
      selectTrackInternal(targetId, true);
    }
  }, [selectTrackInternal]);

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      const allFiles = Array.from(files);
      if (allFiles.length === 0) return;

      const lrcFiles: File[] = [];
      const audioFiles: File[] = [];
      for (const file of allFiles) {
        if (isLrcFile(file)) lrcFiles.push(file);
        else if (isAudioFile(file)) audioFiles.push(file);
      }

      if (lrcFiles.length === 0 && audioFiles.length === 0) {
        setErrorMessage(
          'Unsupported file type. Drop MP3, FLAC, WAV, OGG, M4A, AAC, OPUS or WEBM audio files, or .lrc lyrics.',
        );
        return;
      }

      setErrorMessage(null);
      beginImport();

      try {
        const errors: string[] = [];
        const lrcMap = new Map<string, string>();

        for (const lrcFile of lrcFiles) {
          try {
            const text = await lrcFile.text();
            lrcMap.set(getFileStem(lrcFile.name), text);
          } catch {
            errors.push(`Could not read lyrics file "${lrcFile.name}".`);
          }
        }

        if (audioFiles.length === 0) {
          // Only .lrc file(s): attach the first one to the current track as a
          // manual override, and match any other tracks by filename stem.
          const {
            tracks: existingTracks,
            currentTrackId: activeId,
          } = latestRef.current;
          if (existingTracks.length === 0) {
            errors.push(
              'Load an audio track first, then drop a .lrc file to attach lyrics.',
            );
          } else {
            const firstLrcFile = lrcFiles[0];
            const firstLrc =
              firstLrcFile !== undefined
                ? lrcMap.get(getFileStem(firstLrcFile.name))
                : undefined;
            let attachedAny = false;
            const updatedTracks = existingTracks.map((track) => {
              if (
                firstLrc !== undefined &&
                activeId !== null &&
                track.id === activeId
              ) {
                attachedAny = true;
                return { ...track, lrcRaw: firstLrc, lrcSource: 'manual' as const };
              }
              const matched = lrcMap.get(getFileStem(track.fileName));
              if (matched !== undefined) {
                attachedAny = true;
                return {
                  ...track,
                  lrcRaw: matched,
                  lrcSource: 'sidecar' as const,
                };
              }
              return track;
            });
            if (attachedAny) {
              setTracks(updatedTracks);
            } else {
              errors.push(
                'No track matched the dropped .lrc file. Rename it to match the audio file name, or select a track first.',
              );
            }
          }
        } else {
          const importedTracks: LocalTrack[] = [];
          for (const audioFile of audioFiles) {
            try {
              const sidecarLrc = matchSidecarLrc(audioFile.name, lrcMap);
              const track = await extractTrackFromFile(audioFile, sidecarLrc);
              importedTracks.push(track);
            } catch (error) {
              errors.push(
                `Failed to import "${audioFile.name}": ${describeError(
                  error,
                  'unreadable audio file',
                )}.`,
              );
            }
          }

          if (importedTracks.length > 0 || lrcMap.size > 0) {
            setTracks((previous) => {
              // Attach sidecar lyrics to already-loaded tracks with a matching stem.
              const updatedExisting =
                lrcMap.size > 0
                  ? previous.map((track) => {
                      const matched = lrcMap.get(getFileStem(track.fileName));
                      if (matched === undefined || track.lrcRaw === matched) {
                        return track;
                      }
                      return {
                        ...track,
                        lrcRaw: matched,
                        lrcSource: 'sidecar' as const,
                      };
                    })
                  : previous;
              return importedTracks.length > 0
                ? [...updatedExisting, ...importedTracks]
                : updatedExisting;
            });
          }

          if (importedTracks.length > 0) {
            const firstImported = importedTracks[0];
            if (firstImported && !latestRef.current.currentTrackId) {
              // Auto-select (but do not force autoplay) the first imported track
              // when the library was empty; the user can press Play when ready.
              shufflePlayedRef.current.add(firstImported.id);
              pendingAutoPlayRef.current = false;
              setCurrentTrackId(firstImported.id);
            }
          }
        }

        if (errors.length > 0) {
          setErrorMessage(errors.join(' '));
        }
      } finally {
        endImport();
      }
    },
    [beginImport, endImport],
  );

  const loadDemoTrack = useCallback(async () => {
    setErrorMessage(null);
    const existingDemo = latestRef.current.tracks.find(
      (track) => track.source === 'demo',
    );
    if (existingDemo) {
      shufflePlayedRef.current.add(existingDemo.id);
      selectTrackInternal(existingDemo.id, true, true);
      return;
    }
    if (demoLoadingRef.current) return;

    demoLoadingRef.current = true;
    beginImport();
    try {
      const demo = await createDemoTrack();
      shufflePlayedRef.current.add(demo.id);
      pendingAutoPlayRef.current = true;
      setTracks((previous) => [...previous, demo]);
      setCurrentTrackId(demo.id);
    } catch (error) {
      setErrorMessage(
        `Could not create the demo track: ${describeError(
          error,
          'audio synthesis failed',
        )}.`,
      );
    } finally {
      demoLoadingRef.current = false;
      endImport();
    }
  }, [beginImport, endImport, selectTrackInternal]);

  const attachLrcToCurrentTrack = useCallback(async (file: File) => {
    setErrorMessage(null);
    try {
      const text = await file.text();
      if (!text.trim()) {
        setErrorMessage(`Lyrics file "${file.name}" is empty.`);
        return;
      }
      const activeId = latestRef.current.currentTrackId;
      if (!activeId) {
        setErrorMessage('Select an audio track before attaching a lyrics file.');
        return;
      }
      setTracks((previous) =>
        previous.map((track) =>
          track.id === activeId
            ? { ...track, lrcRaw: text, lrcSource: 'manual' as const }
            : track,
        ),
      );
    } catch {
      setErrorMessage(`Could not read lyrics file "${file.name}".`);
    }
  }, []);

  const removeTrack = useCallback((trackId: string) => {
    const {
      tracks: currentTracks,
      currentTrackId: activeId,
      isPlaying: playingNow,
    } = latestRef.current;
    const removeIndex = currentTracks.findIndex(
      (track) => track.id === trackId,
    );
    if (removeIndex === -1) return;
    const target = currentTracks[removeIndex];
    if (!target) return;

    const remaining = currentTracks.filter((track) => track.id !== trackId);
    const removingCurrent = activeId === trackId;

    shufflePlayedRef.current.delete(trackId);

    if (removingCurrent) {
      // Release the element from the soon-to-be-revoked blob URL first.
      const element = audioElRef.current;
      if (element) {
        element.pause();
        element.removeAttribute('src');
        try {
          element.load();
        } catch {
          // Ignore load errors from tearing down the element.
        }
      }
      pendingAutoPlayRef.current = false;
      setDisplayTime(0);
      setSmoothTime(0);
      setRefinedDuration(0);
    }

    revokeTrackUrls(target);
    setErrorMessage(null);
    setTracks(remaining);

    if (removingCurrent) {
      if (remaining.length === 0) {
        setCurrentTrackId(null);
      } else {
        const nextIndex = Math.min(removeIndex, remaining.length - 1);
        const nextTrack = remaining[nextIndex];
        if (nextTrack) {
          shufflePlayedRef.current.add(nextTrack.id);
          pendingAutoPlayRef.current = playingNow;
          setCurrentTrackId(nextTrack.id);
        }
      }
    }
  }, []);

  const clearTracks = useCallback(() => {
    const { tracks: currentTracks, currentTrackId: activeId } =
      latestRef.current;
    if (currentTracks.length === 0 && activeId === null) return;

    const element = audioElRef.current;
    if (element) {
      element.pause();
      element.removeAttribute('src');
      try {
        element.load();
      } catch {
        // Ignore load errors from tearing down the element.
      }
    }
    pendingAutoPlayRef.current = false;
    shufflePlayedRef.current.clear();
    currentTracks.forEach((track) => revokeTrackUrls(track));
    setTracks([]);
    setCurrentTrackId(null);
    setDisplayTime(0);
    setSmoothTime(0);
    setRefinedDuration(0);
    setErrorMessage(null);
  }, []);

  // ---- Effects ----

  // Reset the display clock and re-assert preferences whenever the source changes.
  useEffect(() => {
    setDisplayTime(0);
    setSmoothTime(0);
    setRefinedDuration(0);
    if (!currentTrackId) {
      pendingAutoPlayRef.current = false;
      return;
    }
    dispatch({
      type: MediaActionTypes.MEDIA_PLAYBACK_RATE_REQUEST,
      detail: playbackRateRef.current,
    });
    dispatch({
      type: MediaActionTypes.MEDIA_LOOP_REQUEST,
      detail: repeatModeRef.current === 'one',
    });
    if (pendingAutoPlayRef.current) {
      void webAudioEngine.ensureResumed();
      dispatch({ type: MediaActionTypes.MEDIA_PLAY_REQUEST });
    }
  }, [currentTrackId, dispatch]);

  // Keep the native element's loop flag in sync with repeatMode === 'one'
  // through Media Chrome's MEDIA_LOOP_REQUEST action.
  useEffect(() => {
    dispatch({
      type: MediaActionTypes.MEDIA_LOOP_REQUEST,
      detail: repeatMode === 'one',
    });
  }, [repeatMode, dispatch]);

  // While playing, drive a smooth ~30–50fps clock from the element itself so
  // synced lyrics stay crisp. Media Chrome remains the control/seek source of truth.
  useEffect(() => {
    if (!isPlaying) return;
    const initialElement = audioElRef.current;
    if (initialElement && Number.isFinite(initialElement.currentTime)) {
      setSmoothTime(initialElement.currentTime);
    }
    let rafId = 0;
    const tick = () => {
      const element = audioElRef.current;
      if (element) {
        const time = element.currentTime;
        if (Number.isFinite(time)) {
          setSmoothTime((previous) =>
            Math.abs(previous - time) >= SMOOTH_TIME_EPSILON_SECONDS
              ? time
              : previous,
          );
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // While paused (or ended), follow Media Chrome's currentTime for seek/track changes.
  useEffect(() => {
    if (isPlaying) return;
    const element = audioElRef.current;
    const elementTime =
      element && Number.isFinite(element.currentTime) ? element.currentTime : null;
    setDisplayTime(elementTime ?? mediaCurrentTime);
  }, [isPlaying, mediaCurrentTime]);

  // ---- Keyboard shortcuts ----
  const actionsRef = useRef({ togglePlay, toggleMute, seekBy });
  actionsRef.current = { togglePlay, toggleMute, seekBy };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (target) {
        const tagName = target.tagName ? target.tagName.toLowerCase() : '';
        if (
          tagName === 'input' ||
          tagName === 'textarea' ||
          tagName === 'select' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      const hasTrack = latestRef.current.currentTrackId !== null;

      switch (event.code) {
        case 'Space': {
          if (!hasTrack) return;
          event.preventDefault();
          if (event.repeat) return;
          actionsRef.current.togglePlay();
          break;
        }
        case 'ArrowLeft': {
          if (!hasTrack) return;
          event.preventDefault();
          actionsRef.current.seekBy(-KEYBOARD_SEEK_STEP_SECONDS);
          break;
        }
        case 'ArrowRight': {
          if (!hasTrack) return;
          event.preventDefault();
          actionsRef.current.seekBy(KEYBOARD_SEEK_STEP_SECONDS);
          break;
        }
        case 'KeyM': {
          if (!hasTrack) return;
          actionsRef.current.toggleMute();
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const contextValue = useMemo<PlayerContextValue>(
    () => ({
      tracks,
      currentTrackId,
      currentTrack,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      volume,
      muted,
      playbackRate,
      repeatMode,
      shuffle,
      isImporting,
      errorMessage,
      importFiles,
      loadDemoTrack,
      selectTrack,
      removeTrack,
      clearTracks,
      attachLrcToCurrentTrack,
      togglePlay,
      play,
      pause,
      seekTo,
      setVolume,
      toggleMute,
      setPlaybackRate,
      cycleRepeatMode,
      toggleShuffle,
      nextTrack,
      prevTrack,
      getAudioFrame,
      outputDevices,
      activeOutputSinkId,
      supportsOutputSelection,
      refreshOutputDevices,
      selectOutputSink,
      pickSystemOutputDevice,
    }),
    [
      tracks,
      currentTrackId,
      currentTrack,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      volume,
      muted,
      playbackRate,
      repeatMode,
      shuffle,
      isImporting,
      errorMessage,
      importFiles,
      loadDemoTrack,
      selectTrack,
      removeTrack,
      clearTracks,
      attachLrcToCurrentTrack,
      togglePlay,
      play,
      pause,
      seekTo,
      setVolume,
      toggleMute,
      setPlaybackRate,
      cycleRepeatMode,
      toggleShuffle,
      nextTrack,
      prevTrack,
      getAudioFrame,
      outputDevices,
      activeOutputSinkId,
      supportsOutputSelection,
      refreshOutputDevices,
      selectOutputSink,
      pickSystemOutputDevice,
    ],
  );

  return (
    <PlayerContext.Provider value={contextValue}>
      <audio
        ref={bindAudioElement}
        src={currentTrack?.objectUrl}
        preload="metadata"
        onPlay={handleAudioPlay}
        onEnded={handleEnded}
        onLoadedMetadata={handleLoadedMetadata}
        onError={handleAudioError}
        className="hidden"
        aria-hidden="true"
        data-tunicate-audio="true"
      />
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a <PlayerProvider>.');
  }
  return context;
}
