import {
  Component,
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
import type { StageHardwareMode, StageSceneProps } from '../types/audio';
import { AcrylicCaseAssembly } from './AcrylicCaseAssembly';
import { CdPlayerDeckAssembly } from './CdPlayerDeckAssembly';
import {
  SelectiveBloomComposer,
  StudioBackdropAndEnv,
} from './StudioBackdropAndEnv';

const CAMERA_VIEWS: Record<
  StageHardwareMode,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  // Hero industrial product photography 3/4 angle with clean clearance above bottom transport bar & open eject lid
  deck: { pos: [-0.04, 1.64, 4.18], target: [0.0, -0.06, 0.02] },
  // Combined exhibition scene: spinning CD player deck foreground + silkscreened acrylic jewel case easel behind-left
  duo: { pos: [0.06, 1.72, 4.98], target: [-0.14, -0.06, 0.02] },
  // Standalone acrylic jewel case & laser disc on exhibition monolith pedestal (nameplate clears transport bar!)
  case: { pos: [-1.42, 1.02, 4.24], target: [0, 0.24, 0] },
};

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
 * Smoothly transitions camera framing when switching between DECK / DUO / CASE modes,
 * yielding immediately whenever the user starts manually orbiting.
 */
function StageCameraRig({ mode }: { mode: StageHardwareMode }) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const goalPosRef = useRef(new THREE.Vector3(...CAMERA_VIEWS[mode].pos));
  const goalTargetRef = useRef(new THREE.Vector3(...CAMERA_VIEWS[mode].target));
  const transitioningRef = useRef(false);
  const initializedRef = useRef(false);

  useEffect(() => {
    const view = CAMERA_VIEWS[mode];
    goalPosRef.current.set(...view.pos);
    goalTargetRef.current.set(...view.target);
    if (!initializedRef.current) {
      initializedRef.current = true;
      camera.position.set(...view.pos);
      if (controlsRef.current) {
        controlsRef.current.target.set(...view.target);
        controlsRef.current.update();
      }
      transitioningRef.current = false;
    } else {
      transitioningRef.current = true;
    }
  }, [mode, camera]);

  useFrame((_state, rawDelta) => {
    if (!transitioningRef.current || !controlsRef.current) return;
    const dt = Math.min(rawDelta, 0.05);
    const k = 1 - Math.exp(-6.5 * dt);
    camera.position.lerp(goalPosRef.current, k);
    controlsRef.current.target.lerp(goalTargetRef.current, k);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(goalPosRef.current) < 0.01 &&
      controlsRef.current.target.distanceTo(goalTargetRef.current) < 0.01
    ) {
      transitioningRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.055}
      enablePan={false}
      minDistance={1.55}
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
}: StageSceneProps) {
  const [contextLost, setContextLost] = useState(false);
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
    };
  }, []);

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

  const initialView = CAMERA_VIEWS[hardwareMode];

  return (
    <StageErrorBoundary trackTitle={trackTitle} trackArtist={trackArtist}>
      <div className="h-full w-full" aria-label={ariaLabel}>
        <Canvas
          className="h-full w-full"
          shadows="percentage"
          dpr={[1, 2]}
          camera={{
            position: initialView.pos,
            fov: 32,
            near: 0.08,
            far: 60,
          }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 0.98,
          }}
          onCreated={({ gl }) => {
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
          <StudioBackdropAndEnv preset={lightingPreset} />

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
                hardwareMode === 'duo' ? [0.46, -0.32, 0.36] : [0.0, -0.32, 0.0]
              }
              rotation={hardwareMode === 'duo' ? [0, -0.44, 0] : [0, -0.52, 0]}
              showEarphones={false}
              onToggleLidOpen={onToggleCaseOpen}
              onTogglePlay={onTogglePlay}
            />
          ) : null}

          {/* Refined Acrylic Jewel Case (standalone pedestal in CASE mode, standing beside deck in DUO mode!) */}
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
                  ? [-1.24, -0.23, -0.44]
                  : [0, -0.2, 0]
              }
              rotation={hardwareMode === 'duo' ? [0, 0.42, 0] : [0, 0, 0]}
              scale={hardwareMode === 'duo' ? 0.88 : 1}
              onToggleCaseOpen={onToggleCaseOpen}
            />
          ) : null}

          <SelectiveBloomComposer preset={lightingPreset} />
          <StageCameraRig mode={hardwareMode} />
        </Canvas>
      </div>
    </StageErrorBoundary>
  );
}
