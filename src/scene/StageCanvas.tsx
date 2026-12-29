import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { AudioFrame, StageSceneProps } from '../types/audio';

const PAPER_BG = '#F6F8EC';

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
      aria-label="3D architectural stage unavailable"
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

const DRAFTING_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

/**
 * Resolution-independent fwidth-antialiased Swiss architectural drafting plane:
 * - Minor 0.5m and major 2.0m orthographic grid rules in #554777
 * - Cardinal X/Z datum axes and origin fiducial crosshairs
 * - Concentric polar reference rings + subtle #F0F9C3 specimen bay pad at origin
 * - Flat etched playback progress arc on the R = 1.65 datum ring
 */
const DRAFTING_FRAGMENT_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform float uEnergy;
  uniform vec3 uPaperColor;
  uniform vec3 uLimeColor;
  uniform vec3 uInkColor;
  varying vec3 vWorldPos;

  float gridFactor(vec2 coord, float stepSize, float lineWidth) {
    vec2 scaled = coord / stepSize;
    vec2 grid = abs(fract(scaled - 0.5) - 0.5) / max(fwidth(scaled), vec2(0.0001));
    float line = min(grid.x, grid.y);
    return 1.0 - smoothstep(0.0, lineWidth, line);
  }

  float circleLine(float radius, float targetRadius, float pixelWidth) {
    float d = abs(radius - targetRadius);
    float fw = max(fwidth(radius), 0.0005);
    return 1.0 - smoothstep(0.0, fw * pixelWidth, d);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float r = length(p);

    // Smooth radial fade into horizon paper
    float radialFade = 1.0 - smoothstep(6.2, 13.5, r);
    if (radialFade <= 0.001) discard;

    // Anti-aliased minor (0.5) and major (2.0) CAD grid
    float minorGrid = gridFactor(p, 0.5, 1.05);
    float majorGrid = gridFactor(p, 2.0, 1.35);

    // Major grid intersection crosshair accents
    vec2 majorMod = abs(fract(p / 2.0 - 0.5) - 0.5) * 2.0;
    float crossX = step(majorMod.x, 0.08) * (1.0 - smoothstep(0.0, max(fwidth(p.y), 0.001) * 1.4, majorMod.y));
    float crossY = step(majorMod.y, 0.08) * (1.0 - smoothstep(0.0, max(fwidth(p.x), 0.001) * 1.4, majorMod.x));
    float crosses = clamp(crossX + crossY, 0.0, 1.0) * step(0.4, r);

    // Cardinal X / Z datum axes
    float axisX = 1.0 - smoothstep(0.0, max(fwidth(p.y), 0.001) * 1.3, abs(p.y));
    float axisZ = 1.0 - smoothstep(0.0, max(fwidth(p.x), 0.001) * 1.3, abs(p.x));
    float axes = max(axisX, axisZ) * (1.0 - smoothstep(5.0, 10.0, r));

    // Concentric architectural polar reference circles + specimen bay outer datum
    float ringOrigin = circleLine(r, 0.22, 1.15);
    float ringInner = circleLine(r, 1.65, 1.45);
    float ringBayOuter = circleLine(r, 1.82, 1.0);
    float ringMid = circleLine(r, 3.2, 1.15);
    float ringOuter = circleLine(r, 4.8, 1.0);

    // Azimuthal degree ticks around R = 1.65..1.82 (every 15° minor, 45° major)
    float angle = atan(p.x, -p.y);
    float normAngle = fract(angle / 6.28318530718);
    float degStepMinor = abs(fract(normAngle * 24.0 - 0.5) - 0.5) / max(fwidth(normAngle * 24.0), 0.0005);
    float degStepMajor = abs(fract(normAngle * 8.0 - 0.5) - 0.5) / max(fwidth(normAngle * 8.0), 0.0005);
    float tickMinorBand = step(1.65, r) * step(r, 1.74);
    float tickMajorBand = step(1.65, r) * step(r, 1.82);
    float ticksMinor = (1.0 - smoothstep(0.0, 1.1, degStepMinor)) * tickMinorBand;
    float ticksMajor = (1.0 - smoothstep(0.0, 1.35, degStepMajor)) * tickMajorBand;

    // Subtle origin target crosshair (+)
    float originBarX = step(abs(p.x), 0.28) * (1.0 - smoothstep(0.0, max(fwidth(p.y), 0.001) * 1.4, abs(p.y)));
    float originBarZ = step(abs(p.y), 0.28) * (1.0 - smoothstep(0.0, max(fwidth(p.x), 0.001) * 1.4, abs(p.x)));
    float originCross = clamp(originBarX + originBarZ, 0.0, 1.0);

    // Refined #F0F9C3 vellum specimen bay tint centered at origin (reserved for future 3D hardware)
    float bayFill = 1.0 - smoothstep(1.635, 1.665, r);
    float bayIntensity = 0.44 + uEnergy * 0.28;

    // Flat etched radial playback progress arc along R = 1.65
    float progressMask = step(normAngle, clamp(uProgress, 0.0, 1.0)) * step(0.001, uProgress);
    float progressArc = circleLine(r, 1.65, 3.6) * progressMask;

    // Compose architectural ink over vellum ground
    vec3 color = mix(uPaperColor, uLimeColor, bayFill * bayIntensity);

    float inkAlpha = 0.0;
    inkAlpha = max(inkAlpha, minorGrid * 0.10);
    inkAlpha = max(inkAlpha, majorGrid * 0.22);
    inkAlpha = max(inkAlpha, crosses * 0.34);
    inkAlpha = max(inkAlpha, axes * 0.28);
    inkAlpha = max(inkAlpha, ringOuter * 0.15);
    inkAlpha = max(inkAlpha, ringMid * 0.22);
    inkAlpha = max(inkAlpha, ringBayOuter * 0.20);
    inkAlpha = max(inkAlpha, ringInner * 0.45);
    inkAlpha = max(inkAlpha, ringOrigin * 0.38);
    inkAlpha = max(inkAlpha, ticksMinor * 0.28);
    inkAlpha = max(inkAlpha, ticksMajor * 0.52);
    inkAlpha = max(inkAlpha, originCross * 0.72);
    inkAlpha = max(inkAlpha, progressArc * 0.94);

    color = mix(color, uInkColor, inkAlpha);

    float finalAlpha = clamp(max(bayFill * 0.85, inkAlpha * 1.15), 0.0, 1.0) * radialFade;
    if (finalAlpha < 0.004) discard;
    gl_FragColor = vec4(color, finalAlpha);
  }
`;

function BlueprintDraftingPlane({
  progress,
  getAudioFrame,
}: {
  progress: number;
  getAudioFrame: () => AudioFrame;
}) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uProgress: { value: 0 },
          uEnergy: { value: 0 },
          uPaperColor: { value: new THREE.Color('#F6F8EC') },
          uLimeColor: { value: new THREE.Color('#F0F9C3') },
          uInkColor: { value: new THREE.Color('#554777') },
        },
        vertexShader: DRAFTING_VERTEX_SHADER,
        fragmentShader: DRAFTING_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const k = 1 - Math.exp(-10 * dt);
    const frame = getAudioFrame();

    material.uniforms.uProgress.value = THREE.MathUtils.lerp(
      material.uniforms.uProgress.value,
      progress,
      k,
    );
    material.uniforms.uEnergy.value = THREE.MathUtils.lerp(
      material.uniforms.uEnergy.value,
      frame.active ? frame.rms : 0,
      k,
    );
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.5, 0]} material={material}>
      <planeGeometry args={[28, 28]} />
    </mesh>
  );
}

export function StageCanvas({
  trackTitle,
  trackArtist,
  activeLyric,
  currentTime,
  duration,
  getAudioFrame,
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
    ? `Swiss blueprint 3D drafting stage for ${trackTitle}${trackArtist ? ` by ${trackArtist}` : ''}${activeLyric ? ` — ${activeLyric}` : ''}`
    : 'Tunicate empty 3D architectural drafting stage';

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
          camera={{ position: [0, 3.1, 5.8], fov: 38, near: 0.1, far: 100 }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.0,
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
            canvas.addEventListener('webglcontextrestored', handleRestored, false);
            cleanupListenersRef.current = () => {
              canvas.removeEventListener('webglcontextlost', handleLost, false);
              canvas.removeEventListener('webglcontextrestored', handleRestored, false);
            };
          }}
        >
          <color attach="background" args={[PAPER_BG]} />
          <fog attach="fog" args={[PAPER_BG, 10, 22]} />

          {/* Clean daylight studio rig primed for future 3D audio hardware models */}
          <ambientLight intensity={0.85} color="#FCFDF7" />
          <directionalLight
            position={[5, 8, 5]}
            intensity={1.35}
            color="#FFFFFF"
          />
          <directionalLight
            position={[-5, 4, -4]}
            intensity={0.45}
            color="#E8E4F3"
          />

          <Environment resolution={256} frames={1}>
            <Lightformer
              form="rect"
              intensity={1.8}
              color="#FFFFFF"
              scale={[10, 6, 1]}
              position={[0, 7, 2]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={1.1}
              color="#F0F9C3"
              scale={[8, 3, 1]}
              position={[-6, 3, 3]}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={0.85}
              color="#CFC8E3"
              scale={[8, 3, 1]}
              position={[6, 3, -3]}
              target={[0, 0, 0]}
            />
          </Environment>

          {/* Empty 3D model bay — only the architectural drafting coordinate plane */}
          <BlueprintDraftingPlane
            progress={progress}
            getAudioFrame={getAudioFrame}
          />

          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.05}
            enablePan={false}
            minDistance={3.2}
            maxDistance={11}
            maxPolarAngle={Math.PI * 0.47}
            target={[0, -0.35, 0]}
          />
        </Canvas>
      </div>
    </StageErrorBoundary>
  );
}
