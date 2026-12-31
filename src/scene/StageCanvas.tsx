import {
  Component,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { StageSceneProps } from '../types/audio';
import { AcrylicCaseAssembly } from './AcrylicCaseAssembly';
import {
  SelectiveBloomComposer,
  StudioBackdropAndEnv,
} from './StudioBackdropAndEnv';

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

export function StageCanvas({
  isPlaying,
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
  lightingPreset = 'twilight',
  caseOpen = false,
  discEjected = false,
  levitate = false,
  laserIntensity = 0.72,
  onToggleCaseOpen,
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
    ? `3D optical acrylic CD case and holographic laser disc for ${trackTitle}${trackArtist ? ` by ${trackArtist}` : ''}${activeLyric ? ` — ${activeLyric}` : ''}`
    : '3Desk Player 3D optical acrylic CD jewel case and pedestal stage';

  if (contextLost) {
    return (
      <StageFallback trackTitle={trackTitle} trackArtist={trackArtist} />
    );
  }

  return (
    <StageErrorBoundary trackTitle={trackTitle} trackArtist={trackArtist}>
      <div className="h-full w-full" aria-label={ariaLabel}>
        <Canvas
          className="h-full w-full"
          dpr={[1, 2]}
          camera={{ position: [-1.46, 0.96, 4.05], fov: 32, near: 0.08, far: 60 }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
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
            caseOpen={caseOpen}
            discEjected={discEjected}
            levitate={levitate}
            laserIntensity={laserIntensity}
            onToggleCaseOpen={onToggleCaseOpen}
          />

          <SelectiveBloomComposer preset={lightingPreset} />

          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.055}
            enablePan={false}
            minDistance={1.75}
            maxDistance={6.6}
            maxPolarAngle={Math.PI * 0.54}
            target={[0, 0.36, 0]}
          />
        </Canvas>
      </div>
    </StageErrorBoundary>
  );
}
