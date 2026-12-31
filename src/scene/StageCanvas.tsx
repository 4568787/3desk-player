import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import type {
  StageHardwareMode,
  StageLightingPreset,
  StageSceneProps,
} from '../types/audio';
import { AcrylicCaseAssembly } from './AcrylicCaseAssembly';
import { CdPlayerDeckAssembly } from './CdPlayerDeckAssembly';
import { resetStageHover } from './pointerCursor';
import {
  SelectiveBloomComposer,
  StudioBackdropAndEnv,
} from './StudioBackdropAndEnv';

export interface CameraPose {
  pos: [number, number, number];
  target: [number, number, number];
}

export interface CameraView {
  closed: CameraPose;
  open?: CameraPose;
}

/**
 * Locked closed/open camera poses (MASTER-SPEC-TNC01 §4).
 * `duo` is a static exhibition framing that already fits the lid-open + eject choreography.
 */
export const CAMERA_VIEWS: Record<StageHardwareMode, CameraView> = {
  deck: {
    closed: { pos: [-0.06, 1.32, 3.16], target: [-0.04, -0.24, 0.02] },
    open: { pos: [-0.04, 2.18, 4.18], target: [-0.04, 0.02, 0.0] },
  },
  duo: {
    closed: { pos: [-0.3, 1.72, 5.05], target: [-0.16, 0.04, -0.02] },
  },
  case: {
    closed: { pos: [-0.96, 0.76, 3.44], target: [0.0, 0.24, 0.0] },
    open: { pos: [-1.36, 1.18, 4.86], target: [-0.18, 0.3, 0.0] },
  },
};

/** Per-mode key-light shadow frustum half-extent (resolves the 30 mm deck + 9.8 mm well). */
export const SHADOW_EXTENT: Record<StageHardwareMode, number> = {
  deck: 1.25,
  case: 1.45,
  duo: 1.95,
};

export interface StageDebugCamera {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface StageDebugState {
  mode: StageHardwareMode;
  preset: StageLightingPreset;
  caseOpen: boolean;
  discEjected: boolean;
  levitate: boolean;
  isPlaying: boolean;
  currentTrackId: string | null;
  volume: number;
  muted: boolean;
  outputSink: string;
}

export interface StageDebugRendererInfo {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
}

export interface StageDebugApi {
  readonly ready: boolean;
  isSettled(): boolean;
  getCamera(): StageDebugCamera | null;
  getState(): StageDebugState;
  getRendererInfo(): StageDebugRendererInfo;
}

interface StageDebugBridge {
  ready: boolean;
  gl: THREE.WebGLRenderer | null;
  isSettled: (() => boolean) | null;
  getCamera: (() => StageDebugCamera | null) | null;
  mainPassCalls: number;
  mainPassTriangles: number;
}

interface StageDebugLiveState {
  mode: StageHardwareMode;
  preset: StageLightingPreset;
  caseOpen: boolean;
  discEjected: boolean;
  levitate: boolean;
  isPlaying: boolean;
}

interface StageDebugPlayerSnapshot {
  currentTrackId: string | null;
  volume: number;
  muted: boolean;
  outputSink: string;
}

const stageDebugPlayerSnapshot: StageDebugPlayerSnapshot = {
  currentTrackId: null,
  volume: 1,
  muted: false,
  outputSink: 'silent',
};

/**
 * Mirrors PlayerContext values into the read-only QA telemetry snapshot
 * (`window.__tunicateStageDebug.getState()`). Never mutates player behaviour.
 */
export function syncStageDebugPlayerState(
  patch: Partial<StageDebugPlayerSnapshot>,
): void {
  Object.assign(stageDebugPlayerSnapshot, patch);
}

const round4 = (value: number): number => Math.round(value * 1e4) / 1e4;

function readStageDebugState(live: StageDebugLiveState): StageDebugState {
  return {
    mode: live.mode,
    preset: live.preset,
    caseOpen: live.caseOpen,
    discEjected: live.discEjected,
    levitate: live.levitate,
    isPlaying: live.isPlaying,
    currentTrackId: stageDebugPlayerSnapshot.currentTrackId,
    volume: stageDebugPlayerSnapshot.volume,
    muted: stageDebugPlayerSnapshot.muted,
    outputSink: stageDebugPlayerSnapshot.outputSink,
  };
}

function readStageDebugRendererInfo(
  bridge: StageDebugBridge,
): StageDebugRendererInfo {
  const gl = bridge.gl;
  if (!gl) {
    return { calls: 0, triangles: 0, geometries: 0, textures: 0, programs: 0 };
  }
  return {
    calls: bridge.mainPassCalls,
    triangles: bridge.mainPassTriangles,
    geometries: gl.info.memory.geometries,
    textures: gl.info.memory.textures,
    programs: gl.info.programs?.length ?? 0,
  };
}

interface ErrorBoundaryProps {
  trackTitle?: string;
  trackArtist?: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class StageErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Graceful fallback if WebGL fails to initialize.
  }

  render() {
    if (this.state.hasError) {
      return (
        <StageFallback
          trackTitle={this.props.trackTitle}
          trackArtist={this.props.trackArtist}
        />
      );
    }
    return this.props.children;
  }
}

function StageFallback({
  trackTitle,
  trackArtist,
}: {
  trackTitle?: string;
  trackArtist?: string;
}) {
  return (
    <div
      className="swiss-drafting-grid flex h-full w-full flex-col items-center justify-center bg-[#F6F8EC] px-6 text-center text-[#554777]"
      role="img"
      aria-label="3D optical exhibition stage unavailable"
    >
      <div className="border border-[#554777]/35 bg-[#FCFDF7]/90 px-6 py-5 shadow-[4px_4px_0_rgba(85,71,119,0.1)]">
        <p className="font-tech text-[10px] font-bold tracking-[0.18em] text-[#554777] uppercase">
          STAGE // 2D FALLBACK
        </p>
        <p className="mt-1.5 text-sm font-bold text-[#2C2342]">
          {trackTitle || 'Tunicate Audio Deck'}
        </p>
        {trackArtist ? (
          <p className="mt-0.5 text-xs text-[#6C6089]">{trackArtist}</p>
        ) : null}
        <p className="mt-3 max-w-xs text-[11px] leading-relaxed text-[#6C6089]">
          WebGL rendering is unavailable in this browser context. Local audio
          playback continues normally.
        </p>
      </div>
    </div>
  );
}

/**
 * Smoothly blends between the closed/open camera poses of the active hardware mode,
 * yielding immediately whenever the user starts manually orbiting.
 */
function StageCameraRig({
  mode,
  openEngaged,
  debugStateRef,
}: {
  mode: StageHardwareMode;
  openEngaged: boolean;
  debugStateRef: { current: StageDebugBridge };
}) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const goalPosRef = useRef(
    new THREE.Vector3(...CAMERA_VIEWS[mode].closed.pos),
  );
  const goalTargetRef = useRef(
    new THREE.Vector3(...CAMERA_VIEWS[mode].closed.target),
  );
  const transitioningRef = useRef(false);
  const initializedRef = useRef(false);
  const frameCountRef = useRef(0);

  useEffect(() => {
    const view = CAMERA_VIEWS[mode];
    const pose = openEngaged && view.open ? view.open : view.closed;
    goalPosRef.current.set(...pose.pos);
    goalTargetRef.current.set(...pose.target);
    if (!initializedRef.current) {
      initializedRef.current = true;
      camera.position.set(...pose.pos);
      if (controlsRef.current) {
        controlsRef.current.target.set(...pose.target);
        controlsRef.current.update();
      }
      transitioningRef.current = false;
    } else {
      transitioningRef.current = true;
    }
  }, [mode, openEngaged, camera]);

  // Publish read-only camera / controls probes for `window.__tunicateStageDebug`.
  useEffect(() => {
    const bridge = debugStateRef.current;
    bridge.gl = gl;
    bridge.getCamera = () => {
      const target = controlsRef.current?.target ?? goalTargetRef.current;
      const perspective = camera as THREE.PerspectiveCamera;
      return {
        pos: [
          round4(camera.position.x),
          round4(camera.position.y),
          round4(camera.position.z),
        ],
        target: [round4(target.x), round4(target.y), round4(target.z)],
        fov: perspective.isPerspectiveCamera ? round4(perspective.fov) : 0,
      };
    };
    bridge.isSettled = () => {
      if (!initializedRef.current || transitioningRef.current) return false;
      const target = controlsRef.current?.target ?? goalTargetRef.current;
      return (
        camera.position.distanceTo(goalPosRef.current) < 0.01 &&
        target.distanceTo(goalTargetRef.current) < 0.01
      );
    };
    return () => {
      if (bridge.gl === gl) {
        bridge.ready = false;
        bridge.gl = null;
        bridge.getCamera = null;
        bridge.isSettled = null;
      }
    };
  }, [camera, gl, debugStateRef]);

  useFrame((_state, rawDelta) => {
    frameCountRef.current += 1;
    if (!debugStateRef.current.ready && frameCountRef.current >= 2) {
      debugStateRef.current.ready = true;
    }
    const controls = controlsRef.current;
    if (!transitioningRef.current || !controls) return;
    const dt = Math.min(rawDelta, 0.05);
    const k = 1 - Math.exp(-6.5 * dt);
    camera.position.lerp(goalPosRef.current, k);
    controls.target.lerp(goalTargetRef.current, k);
    if (
      camera.position.distanceTo(goalPosRef.current) < 0.01 &&
      controls.target.distanceTo(goalTargetRef.current) < 0.01
    ) {
      camera.position.copy(goalPosRef.current);
      controls.target.copy(goalTargetRef.current);
      transitioningRef.current = false;
    }
    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.055}
      enablePan={false}
      minDistance={1.15}
      maxDistance={7.4}
      maxPolarAngle={Math.PI * 0.495}
      onStart={() => {
        transitioningRef.current = false;
      }}
    />
  );
}

export function StageCanvas({
  isPlaying,
  volume = 1,
  coverUrl,
  trackTitle,
  trackArtist,
  trackAlbum,
  trackYear,
  trackBadge,
  tracks = [],
  activeLyric,
  currentTime,
  duration,
  getAudioFrame,
  lightingPreset = 'daylight',
  hardwareMode = 'duo',
  caseOpen = false,
  discEjected = false,
  levitate = false,
  laserIntensity = 0.72,
  onToggleCaseOpen,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onStop,
  onToggleEject,
  onChangeVolume,
  onToggleMute,
}: StageSceneProps) {
  const [contextLost, setContextLost] = useState(false);
  const cleanupListenersRef = useRef<(() => void) | null>(null);
  const debugStateRef = useRef<StageDebugBridge>({
    ready: false,
    gl: null,
    isSettled: null,
    getCamera: null,
    mainPassCalls: 0,
    mainPassTriangles: 0,
  });
  const liveStateRef = useRef<StageDebugLiveState>({
    mode: hardwareMode,
    preset: lightingPreset,
    caseOpen,
    discEjected,
    levitate,
    isPlaying,
  });

  useEffect(() => {
    liveStateRef.current = {
      mode: hardwareMode,
      preset: lightingPreset,
      caseOpen,
      discEjected,
      levitate,
      isPlaying,
    };
  });

  useEffect(() => {
    return () => {
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
      resetStageHover();
    };
  }, []);

  // Read-only QA telemetry: side-effect free, always safe, removed cleanly on unmount.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const globalScope = window as unknown as Record<string, unknown>;
    const bridge = debugStateRef.current;
    const api: StageDebugApi = {
      get ready() {
        return bridge.ready;
      },
      isSettled: () => bridge.isSettled?.() ?? false,
      getCamera: () => bridge.getCamera?.() ?? null,
      getState: () => readStageDebugState(liveStateRef.current),
      getRendererInfo: () => readStageDebugRendererInfo(bridge),
    };
    globalScope.__tunicateStageDebug = api;
    return () => {
      if (globalScope.__tunicateStageDebug === api) {
        delete globalScope.__tunicateStageDebug;
      }
      bridge.ready = false;
    };
  }, []);

  const handleMainPassStats = useCallback(
    (calls: number, triangles: number) => {
      debugStateRef.current.mainPassCalls = calls;
      debugStateRef.current.mainPassTriangles = triangles;
    },
    [],
  );

  const progress =
    duration > 0 && Number.isFinite(duration)
      ? Math.min(1, Math.max(0, currentTime / duration))
      : 0;

  const ariaLabel = trackTitle
    ? `3D optical CD player and acrylic jewel case for ${trackTitle}${trackArtist ? ` by ${trackArtist}` : ''}${activeLyric ? ` — ${activeLyric}` : ''}`
    : '3Desk Player 3D optical CD player deck and acrylic jewel case stage';

  if (contextLost) {
    return (
      <StageFallback trackTitle={trackTitle} trackArtist={trackArtist} />
    );
  }

  const initialPose = CAMERA_VIEWS[hardwareMode].closed;
  const openEngaged =
    hardwareMode === 'deck'
      ? caseOpen || discEjected
      : hardwareMode === 'case'
        ? caseOpen || discEjected || levitate
        : false;

  return (
    <StageErrorBoundary trackTitle={trackTitle} trackArtist={trackArtist}>
      <div className="h-full w-full" aria-label={ariaLabel}>
        <Canvas
          className="h-full w-full"
          shadows="percentage"
          dpr={[1, 1.5]}
          camera={{
            position: initialPose.pos,
            fov: 32,
            near: 0.08,
            far: 60,
          }}
          gl={{
            antialias: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 0.98,
          }}
          onPointerMissed={() => resetStageHover()}
          onCreated={({ gl }) => {
            gl.transmissionResolutionScale = 1.0;
            cleanupListenersRef.current?.();
            const canvas = gl.domElement;
            const handleLost = (event: Event) => {
              event.preventDefault();
              setContextLost(true);
            };
            const handleRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener('webglcontextlost', handleLost, false);
            canvas.addEventListener(
              'webglcontextrestored',
              handleRestored,
              false,
            );
            cleanupListenersRef.current = () => {
              canvas.removeEventListener('webglcontextlost', handleLost, false);
              canvas.removeEventListener(
                'webglcontextrestored',
                handleRestored,
                false,
              );
            };
          }}
        >
          <StudioBackdropAndEnv
            preset={lightingPreset}
            shadowExtent={SHADOW_EXTENT[hardwareMode]}
            hardwareMode={hardwareMode}
            caseOpen={caseOpen || discEjected}
          />

          {/* Optical CD Player Deck (DECK hero mode + DUO combined mode) */}
          {hardwareMode === 'deck' || hardwareMode === 'duo' ? (
            <CdPlayerDeckAssembly
              isPlaying={isPlaying}
              volume={volume}
              coverUrl={coverUrl}
              trackTitle={trackTitle}
              trackArtist={trackArtist}
              trackAlbum={trackAlbum}
              trackYear={trackYear}
              trackBadge={trackBadge}
              tracks={tracks}
              currentTime={currentTime}
              duration={duration}
              progress={progress}
              getAudioFrame={getAudioFrame}
              lightingPreset={lightingPreset}
              lidOpen={caseOpen}
              discEjected={discEjected}
              laserIntensity={laserIntensity}
              position={
                hardwareMode === 'duo' ? [0.42, -0.322, 0.3] : [0, -0.322, 0]
              }
              rotation={
                hardwareMode === 'duo' ? [0, -0.46, 0] : [0, -0.48, 0]
              }
              showEarphones={false}
              onToggleLidOpen={onToggleCaseOpen}
              onTogglePlay={onTogglePlay}
              onPrevTrack={onPrevTrack}
              onNextTrack={onNextTrack}
              onStop={onStop}
              onToggleEject={onToggleEject}
              onChangeVolume={onChangeVolume}
              onToggleMute={onToggleMute}
            />
          ) : null}

          {/* Refined Acrylic Jewel Case (standalone in CASE mode, 1:1 beside deck in DUO mode) */}
          {hardwareMode === 'case' || hardwareMode === 'duo' ? (
            <AcrylicCaseAssembly
              isPlaying={isPlaying}
              coverUrl={coverUrl}
              trackTitle={trackTitle}
              trackArtist={trackArtist}
              trackAlbum={trackAlbum}
              trackYear={trackYear}
              trackBadge={trackBadge}
              tracks={tracks}
              progress={progress}
              getAudioFrame={getAudioFrame}
              lightingPreset={lightingPreset}
              caseOpen={hardwareMode === 'case' ? caseOpen : false}
              discEjected={hardwareMode === 'case' ? discEjected : false}
              levitate={hardwareMode === 'case' ? levitate : false}
              laserIntensity={laserIntensity}
              standalonePedestal={hardwareMode === 'case'}
              discInCase={hardwareMode === 'case'}
              position={
                hardwareMode === 'duo'
                  ? [-1.08, -0.322, -0.44]
                  : [0, -0.322, 0]
              }
              rotation={hardwareMode === 'duo' ? [0, 0.42, 0] : [0, 0, 0]}
              scale={1}
              onToggleCaseOpen={onToggleCaseOpen}
            />
          ) : null}

          <SelectiveBloomComposer
            preset={lightingPreset}
            onMainPassStats={handleMainPassStats}
          />
          <StageCameraRig
            mode={hardwareMode}
            openEngaged={openEngaged}
            debugStateRef={debugStateRef}
          />
        </Canvas>
      </div>
    </StageErrorBoundary>
  );
}
