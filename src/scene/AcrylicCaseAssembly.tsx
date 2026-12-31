import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type {
  AudioFrame,
  StageLightingPreset,
  StageTrackEntry,
} from '../types/audio';
import {
  renderAcrylicLidTextures,
  renderDiscPrintTexture,
  renderPedestalPlateTexture,
} from './acrylicTextures';
import { createLaserDiscMaterial } from './LaserDiscMaterial';

const W = 1.42;
const H = 1.25;
const D = 0.112;
const T_FILAMENT = 0.0065;
const LID_OFFSET_X = W / 2 - 0.045;

export interface AcrylicCaseAssemblyProps {
  isPlaying: boolean;
  coverUrl?: string;
  trackTitle?: string;
  trackArtist?: string;
  trackAlbum?: string;
  trackYear?: number;
  trackBadge?: string;
  tracks: StageTrackEntry[];
  progress: number;
  getAudioFrame: () => AudioFrame;
  lightingPreset: StageLightingPreset;
  caseOpen: boolean;
  discEjected: boolean;
  levitate: boolean;
  laserIntensity: number;
  onToggleCaseOpen?: () => void;
}

const PROGRESS_ARC_VERTEX = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PROGRESS_ARC_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform vec3 uColor;
  varying vec2 vPos;

  const float TAU = 6.28318530718;

  void main() {
    float r = length(vPos);
    float band = smoothstep(0.848, 0.854, r) * (1.0 - smoothstep(0.868, 0.874, r));
    if (band <= 0.001) discard;

    // Clockwise from front-top (12 o'clock)
    float angle = fract(atan(vPos.x, vPos.y) / TAU);
    float isLit = step(angle, clamp(uProgress, 0.0, 1.0)) * step(0.001, uProgress);
    if (isLit <= 0.001) discard;

    gl_FragColor = vec4(uColor, band * 0.96);
  }
`;

function useLoadedImage(url?: string): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!url) {
      setImage(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) setImage(img);
    };
    img.onerror = () => {
      if (!cancelled) setImage(null);
    };
    img.src = url;

    return () => {
      cancelled = true;
    };
  }, [url]);

  return image;
}

export function AcrylicCaseAssembly({
  isPlaying,
  coverUrl,
  trackTitle,
  trackArtist,
  trackAlbum,
  trackYear,
  trackBadge,
  tracks,
  progress,
  getAudioFrame,
  lightingPreset,
  caseOpen,
  discEjected,
  levitate,
  laserIntensity,
  onToggleCaseOpen,
}: AcrylicCaseAssemblyProps) {
  const caseRootRef = useRef<THREE.Group | null>(null);
  const lidPivotRef = useRef<THREE.Group | null>(null);
  const discGroupRef = useRef<THREE.Group | null>(null);
  const discDataRef = useRef<THREE.Mesh | null>(null);
  const cradleRef = useRef<THREE.Group | null>(null);

  const animRef = useRef({
    lidAngle: 0,
    eject: 0,
    lev: 0,
    spin: 0,
    spinVel: 0,
    energy: 0,
    progress: 0,
    elapsed: 0,
  });

  const coverImage = useLoadedImage(coverUrl);

  // Build stable track signature so silkscreen canvas re-renders ONLY when library/selection/cover actually changes
  const trackSignature = useMemo(
    () =>
      tracks
        .slice(0, 12)
        .map(
          (t) =>
            `${t.id}:${t.title}:${t.duration ?? ''}:${t.isCurrent ? '1' : '0'}`,
        )
        .join('|'),
    [tracks],
  );

  // ── Shared Physical Materials ──────────────────────────────────────
  const materials = useMemo(() => {
    const acrylic = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.025,
      transmission: 0.95,
      ior: 1.49,
      thickness: 0.09,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.15,
      attenuationColor: new THREE.Color(0xf4f8ff),
      attenuationDistance: 6.0,
    });

    const edgeFilament = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.52, 1.68),
      transparent: true,
      opacity: 0.88,
    });

    const edgeLine = new THREE.LineBasicMaterial({
      color: 0xdce8ff,
      transparent: true,
      opacity: 0.72,
    });

    const chrome = new THREE.MeshPhysicalMaterial({
      color: 0xeaf1ff,
      metalness: 0.96,
      roughness: 0.08,
      clearcoat: 1.0,
      envMapIntensity: 2.2,
    });

    const discClamp = new THREE.MeshPhysicalMaterial({
      color: 0xe6effc,
      metalness: 0.05,
      roughness: 0.06,
      transmission: 0.82,
      ior: 1.54,
      thickness: 0.03,
      clearcoat: 1.0,
      envMapIntensity: 2.0,
      side: THREE.DoubleSide,
    });

    const plinth = new THREE.MeshStandardMaterial({
      color: 0x11141c,
      metalness: 0.52,
      roughness: 0.36,
      envMapIntensity: 0.95,
    });

    const plinthTop = new THREE.MeshStandardMaterial({
      color: 0x171b26,
      metalness: 0.62,
      roughness: 0.26,
      envMapIntensity: 1.15,
    });

    const cradle = new THREE.MeshStandardMaterial({
      color: 0x202533,
      metalness: 0.78,
      roughness: 0.24,
      envMapIntensity: 1.25,
    });

    const lightRing = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.35, 1.65, 2.2),
    });

    const progressArc = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(1.6, 1.95, 2.5) },
      },
      vertexShader: PROGRESS_ARC_VERTEX,
      fragmentShader: PROGRESS_ARC_FRAGMENT,
    });

    const placeholderTex = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 0]),
      1,
      1,
      THREE.RGBAFormat,
    );
    placeholderTex.needsUpdate = true;

    const discData = createLaserDiscMaterial(placeholderTex);

    const lidPrint = new THREE.MeshPhysicalMaterial({
      transparent: true,
      depthWrite: false,
      roughness: 0.22,
      metalness: 0.24,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      emissive: new THREE.Color(0xdbe8ff),
      emissiveIntensity: 0.24,
      envMapIntensity: 1.65,
    });

    const plateMat = new THREE.MeshStandardMaterial({
      metalness: 0.58,
      roughness: 0.32,
    });

    return {
      acrylic,
      edgeFilament,
      edgeLine,
      chrome,
      discClamp,
      plinth,
      plinthTop,
      cradle,
      lightRing,
      progressArc,
      discData,
      lidPrint,
      plateMat,
      placeholderTex,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  // ── Shared Edge Geometries (avoid per-render recreations) ──────────
  const crystalEdgeGeoms = useMemo(() => {
    const spine = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.088, H, D));
    const right = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(0.022, H, D * 0.72),
    );
    const topBot = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(W, 0.022, D * 0.78),
    );
    const divider = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(0.016, H - 0.04, D * 0.62),
    );
    return { spine, right, topBot, divider };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(crystalEdgeGeoms).forEach((g) => g.dispose());
    };
  }, [crystalEdgeGeoms]);

  // ── Dynamic Live Silkscreen & Disc Textures (Cover + Title + Tracklist) ──
  useEffect(() => {
    const printData = {
      trackTitle,
      trackArtist,
      trackAlbum,
      trackYear,
      trackBadge,
      tracks,
      coverImage,
    };

    const lidSet = renderAcrylicLidTextures(printData);
    const discTex = renderDiscPrintTexture(printData);

    materials.lidPrint.map = lidSet.colorMap;
    materials.lidPrint.roughnessMap = lidSet.roughMap;
    materials.lidPrint.metalnessMap = lidSet.metalMap;
    materials.lidPrint.emissiveMap = lidSet.colorMap;
    materials.lidPrint.needsUpdate = true;

    materials.discData.uniforms.uPrintTex.value = discTex;
    materials.discData.uniforms.uHasCover.value = coverImage ? 1.0 : 0.0;

    return () => {
      if (materials.lidPrint.map === lidSet.colorMap) {
        materials.lidPrint.map = null;
        materials.lidPrint.roughnessMap = null;
        materials.lidPrint.metalnessMap = null;
        materials.lidPrint.emissiveMap = null;
      }
      if (materials.discData.uniforms.uPrintTex.value === discTex) {
        materials.discData.uniforms.uPrintTex.value = materials.placeholderTex;
      }
      lidSet.dispose();
      discTex.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    materials,
    trackTitle,
    trackArtist,
    trackAlbum,
    trackYear,
    trackBadge,
    trackSignature,
    coverImage,
  ]);

  // Dynamic Brushed Metal Nameplate Texture
  useEffect(() => {
    const plateTex = renderPedestalPlateTexture(
      trackTitle,
      trackArtist,
      trackBadge,
      lightingPreset === 'daylight',
    );
    materials.plateMat.map = plateTex;
    materials.plateMat.needsUpdate = true;
    return () => {
      if (materials.plateMat.map === plateTex) {
        materials.plateMat.map = null;
      }
      plateTex.dispose();
    };
  }, [materials, trackTitle, trackArtist, trackBadge, lightingPreset]);

  // ── Sync Studio Lighting Preset to Pedestal, Acrylic Edges & Disc ──
  useEffect(() => {
    materials.discData.uniforms.uEnvMode.value =
      lightingPreset === 'twilight'
        ? 0
        : lightingPreset === 'daylight'
          ? 1
          : 2;
    materials.discData.uniforms.uLaser.value = laserIntensity;

    if (lightingPreset === 'twilight') {
      materials.plinth.color.setHex(0x11141c);
      materials.plinthTop.color.setHex(0x171b26);
      materials.cradle.color.setHex(0x202533);
      materials.lightRing.color.setRGB(1.25, 1.55, 2.15);
      materials.progressArc.uniforms.uColor.value.setRGB(1.9, 2.1, 1.45);
      materials.edgeFilament.color.setRGB(1.48, 1.54, 1.68);
      materials.edgeFilament.opacity = 0.86;
      materials.edgeLine.color.setHex(0xdce8ff);
      materials.edgeLine.opacity = 0.72;
      materials.lidPrint.emissiveIntensity = 0.24;
    } else if (lightingPreset === 'daylight') {
      // Harmonized with Tunicate Swiss #F6F8EC / #F0F9C3 / #554777 gallery palette
      materials.plinth.color.setHex(0xe2e6dc);
      materials.plinthTop.color.setHex(0xedf0e6);
      materials.cradle.color.setHex(0xc4c1d2);
      materials.lightRing.color.setRGB(0.42, 0.36, 0.62);
      materials.progressArc.uniforms.uColor.value.setRGB(0.33, 0.28, 0.47);
      // Real clear acrylic refracts crisp dark-plum/slate edges against bright daylight paper!
      materials.edgeFilament.color.setRGB(0.28, 0.24, 0.40);
      materials.edgeFilament.opacity = 0.66;
      materials.edgeLine.color.setHex(0x473b66);
      materials.edgeLine.opacity = 0.50;
      materials.lidPrint.emissiveIntensity = 0.04;
    } else {
      // Prism Lab Darkroom with Tunicate fluorescent lime #F0F9C3 pedestal glow
      materials.plinth.color.setHex(0x0d0e16);
      materials.plinthTop.color.setHex(0x141522);
      materials.cradle.color.setHex(0x1f2134);
      materials.lightRing.color.setRGB(1.55, 1.78, 1.05);
      materials.progressArc.uniforms.uColor.value.setRGB(1.05, 1.9, 2.4);
      materials.edgeFilament.color.setRGB(1.38, 1.58, 1.85);
      materials.edgeFilament.opacity = 0.88;
      materials.edgeLine.color.setHex(0xbfe8ff);
      materials.edgeLine.opacity = 0.74;
      materials.lidPrint.emissiveIntensity = 0.22;
    }
  }, [materials, lightingPreset, laserIntensity]);

  // ── Static Rib & Rosette Coordinate Tables ─────────────────────────
  const spineRibYs = useMemo(
    () => Array.from({ length: 18 }, (_, i) => -H * 0.44 + (i * H * 0.88) / 17),
    [],
  );
  const cornerGripYs = useMemo(
    () => Array.from({ length: 8 }, (_, i) => -H / 2 + 0.075 + i * 0.026),
    [],
  );
  const rosetteAngles = useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2),
    [],
  );

  // ── 60fps Mechanical & Audio-Reactive Animation Loop (Zero Allocations) ──
  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const k = 1 - Math.exp(-7.5 * dt);
    const a = animRef.current;
    a.elapsed += dt;

    const frame = getAudioFrame();
    const targetEnergy = frame.active ? Math.min(1, frame.rms * 1.4 + frame.bass * 0.35) : 0;
    a.energy = THREE.MathUtils.lerp(a.energy, targetEnergy, 1 - Math.exp(-10 * dt));
    a.progress = THREE.MathUtils.lerp(a.progress, progress, 1 - Math.exp(-10 * dt));

    // Smooth hinged acrylic lid opening (left spine pivot)
    const lidGoal = caseOpen || discEjected ? -1.86 : 0;
    a.lidAngle = THREE.MathUtils.lerp(a.lidAngle, lidGoal, k);
    if (lidPivotRef.current) {
      lidPivotRef.current.rotation.y = a.lidAngle;
    }

    // Smooth optical disc ejection forward out of tray
    const ejectGoal = discEjected ? 1 : 0;
    a.eject = THREE.MathUtils.lerp(a.eject, ejectGoal, k);
    if (discGroupRef.current) {
      discGroupRef.current.position.z = -0.002 + a.eject * 0.44;
      discGroupRef.current.position.y = a.eject * 0.08;
      discGroupRef.current.rotation.y = a.eject * 0.18;
    }

    // Magnetic levitation vs seated inside precision pedestal slot
    const levGoal = levitate ? 1 : 0;
    a.lev = THREE.MathUtils.lerp(a.lev, levGoal, k);
    const t = a.elapsed;
    const hoverBob = a.lev * Math.sin(t * 1.9) * 0.026;
    if (caseRootRef.current) {
      caseRootRef.current.position.y = 0.715 + a.lev * 0.16 + hoverBob;
      caseRootRef.current.rotation.x =
        -0.15 + a.lev * 0.045 * Math.cos(t * 1.3);
      caseRootRef.current.rotation.z = a.lev * 0.025 * Math.sin(t * 1.1);
    }
    if (cradleRef.current) {
      cradleRef.current.position.y = -a.lev * 0.086;
    }

    // Physical inertial disc spin (smooth ramp up on play, gentle idle drift or coast down on pause)
    const targetVel = isPlaying ? 1.35 + a.energy * 0.45 : 0.0;
    a.spinVel = THREE.MathUtils.lerp(a.spinVel, targetVel, 1 - Math.exp(-3.8 * dt));
    a.spin -= dt * a.spinVel;

    if (discDataRef.current) {
      discDataRef.current.rotation.z = a.spin;
    }

    materials.discData.uniforms.uSpin.value = a.spin;
    materials.discData.uniforms.uEnergy.value = a.energy;
    materials.discData.uniforms.uShadowAmount.value =
      (1 - a.eject) * (1 - Math.min(1, Math.abs(a.lidAngle) * 0.7)) * 0.45;
    materials.progressArc.uniforms.uProgress.value = a.progress;
  });

  return (
    <group position={[0, -0.20, 0]}>
      {/* ── Architectural Exhibition Pedestal ─────────────────────────── */}
      <group>
        <mesh position={[0, -0.06, 0]} material={materials.plinth}>
          <cylinderGeometry args={[1.16, 1.22, 0.12, 72]} />
        </mesh>
        <mesh position={[0, 0.04, 0]} material={materials.plinthTop}>
          <cylinderGeometry args={[0.95, 1.01, 0.08, 72]} />
        </mesh>

        {/* Flush inlaid diffused optical light ring */}
        <mesh
          rotation={[Math.PI / 2, 0, 0]}
          position={[0, 0.082, 0]}
          material={materials.lightRing}
        >
          <torusGeometry args={[0.86, 0.0068, 12, 96]} />
        </mesh>

        {/* Live playback progress light arc overlaid seamlessly along pedestal ring */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.084, 0]}
          material={materials.progressArc}
        >
          <planeGeometry args={[1.9, 1.9]} />
        </mesh>

        {/* Retractable machined aluminum display slot rails */}
        <group ref={cradleRef}>
          <mesh position={[0, 0.104, 0.084]} material={materials.cradle}>
            <boxGeometry args={[1.18, 0.052, 0.028]} />
          </mesh>
          <mesh position={[0, 0.114, -0.084]} material={materials.cradle}>
            <boxGeometry args={[1.18, 0.072, 0.032]} />
          </mesh>
          <mesh position={[0, 0.084, 0]} material={materials.plinth}>
            <boxGeometry args={[1.18, 0.016, 0.15]} />
          </mesh>
        </group>

        {/* Dynamic brushed metal specimen nameplate */}
        <mesh
          position={[0, 0.032, 1.03]}
          rotation={[-0.34, 0, 0]}
          material={materials.plateMat}
        >
          <boxGeometry args={[0.68, 0.105, 0.016]} />
        </mesh>
      </group>

      {/* ── PMMA Acrylic CD Jewel Case + Holographic Laser Optical CD ── */}
      <group ref={caseRootRef} position={[0, 0.715, 0]} rotation={[-0.15, 0, 0]}>
        {/* A. Rear Clear Acrylic Tray & Perimeter Frame */}
        <group>
          {/* Clear rear pane */}
          <mesh
            position={[0, 0, -D * 0.5 + 0.007]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W - 0.04, H - 0.04, 0.014]} />
          </mesh>

          {/* Left thick crystal spine + right/top/bottom walls + inner divider */}
          <mesh position={[-W / 2 + 0.044, 0, 0]} material={materials.acrylic}>
            <boxGeometry args={[0.088, H, D]} />
          </mesh>
          <lineSegments
            position={[-W / 2 + 0.044, 0, 0]}
            geometry={crystalEdgeGeoms.spine}
            material={materials.edgeLine}
          />

          <mesh
            position={[W / 2 - 0.011, 0, -0.014]}
            material={materials.acrylic}
          >
            <boxGeometry args={[0.022, H, D * 0.72]} />
          </mesh>
          <lineSegments
            position={[W / 2 - 0.011, 0, -0.014]}
            geometry={crystalEdgeGeoms.right}
            material={materials.edgeLine}
          />

          <mesh
            position={[0, H / 2 - 0.011, -0.01]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W, 0.022, D * 0.78]} />
          </mesh>
          <lineSegments
            position={[0, H / 2 - 0.011, -0.01]}
            geometry={crystalEdgeGeoms.topBot}
            material={materials.edgeLine}
          />

          <mesh
            position={[0, -H / 2 + 0.011, -0.01]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W, 0.022, D * 0.78]} />
          </mesh>
          <lineSegments
            position={[0, -H / 2 + 0.011, -0.01]}
            geometry={crystalEdgeGeoms.topBot}
            material={materials.edgeLine}
          />

          <mesh
            position={[-W / 2 + 0.142, 0, -0.012]}
            material={materials.acrylic}
          >
            <boxGeometry args={[0.016, H - 0.04, D * 0.62]} />
          </mesh>
          <lineSegments
            position={[-W / 2 + 0.142, 0, -0.012]}
            geometry={crystalEdgeGeoms.divider}
            material={materials.edgeLine}
          />

          {/* Razor-thin PMMA Total-Internal-Reflection (TIR) glowing edge filaments */}
          <mesh
            position={[-W / 2 + 0.003, 0, D / 2 - 0.003]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[T_FILAMENT, H, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[-W / 2 + 0.003, 0, -D / 2 + 0.003]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[T_FILAMENT, H, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[-W / 2 + 0.086, 0, D / 2 - 0.003]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[T_FILAMENT, H, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[-W / 2 + 0.142, 0, -D / 2 + 0.014]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[T_FILAMENT, H, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[0, H / 2 - 0.003, -D / 2 + 0.004]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[W, T_FILAMENT, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[0, -H / 2 + 0.003, -D / 2 + 0.004]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[W, T_FILAMENT, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[W / 2 - 0.003, 0, -D / 2 + 0.004]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[T_FILAMENT, H, T_FILAMENT]} />
          </mesh>

          {/* 18 Left spine optical prism ribs */}
          {spineRibYs.map((ry, idx) => (
            <mesh
              key={`spine-rib-${idx}`}
              position={[-W / 2 + 0.046, ry, 0.026]}
              material={materials.acrylic}
            >
              <boxGeometry args={[0.056, 0.006, 0.022]} />
            </mesh>
          ))}

          {/* Bottom-left & bottom-right molded grip rib stacks */}
          {([-1, 1] as const).map((side) =>
            cornerGripYs.map((gy, idx) => (
              <mesh
                key={`grip-${side}-${idx}`}
                position={[
                  side < 0 ? -W / 2 + 0.21 : W / 2 - 0.072,
                  gy,
                  -0.018,
                ]}
                material={materials.edgeFilament}
              >
                <boxGeometry args={[0.068, 0.006, 0.014]} />
              </mesh>
            )),
          )}

          {/* Circular molded disc tray well rim */}
          <mesh position={[0.068, 0, -0.024]} material={materials.acrylic}>
            <torusGeometry args={[0.602, 0.01, 16, 96]} />
          </mesh>
          <mesh position={[0.068, 0, -0.021]} material={materials.edgeFilament}>
            <torusGeometry args={[0.602, 0.0032, 10, 96]} />
          </mesh>

          {/* 12-Petal Mirror-Chrome Center Rosette Clamping Hub */}
          <group position={[0.068, 0, -0.022]}>
            <mesh
              rotation={[Math.PI / 2, 0, 0]}
              position={[0, 0, 0.008]}
              material={materials.chrome}
            >
              <cylinderGeometry args={[0.074, 0.074, 0.018, 36]} />
            </mesh>
            <mesh position={[0, 0, 0.026]} material={materials.chrome}>
              <torusGeometry args={[0.072, 0.011, 14, 48]} />
            </mesh>
            {rosetteAngles.map((a, idx) => (
              <mesh
                key={`tooth-${idx}`}
                position={[Math.cos(a) * 0.062, Math.sin(a) * 0.062, 0.024]}
                rotation={[0, 0, a + Math.PI / 2]}
                material={materials.chrome}
              >
                <boxGeometry args={[0.011, 0.026, 0.036]} />
              </mesh>
            ))}
          </group>
        </group>

        {/* B. Spinning Holographic Laser Optical CD (Opaque ring so it refracts crisply through closed lid!) */}
        <group ref={discGroupRef} position={[0.068, 0, -0.002]}>
          <mesh
            ref={discDataRef}
            position={[0, 0, 0.006]}
            material={materials.discData}
          >
            <ringGeometry args={[0.185, 0.585, 128, 1]} />
          </mesh>
          <mesh
            position={[0, 0, -0.004]}
            rotation={[0, Math.PI, 0]}
            material={materials.chrome}
          >
            <ringGeometry args={[0.185, 0.585, 96, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.004]} material={materials.discClamp}>
            <ringGeometry args={[0.075, 0.185, 72, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.005]} material={materials.chrome}>
            <torusGeometry args={[0.185, 0.0035, 10, 72]} />
          </mesh>
          <mesh material={materials.chrome}>
            <torusGeometry args={[0.584, 0.006, 10, 96]} />
          </mesh>
        </group>

        {/* C. Hinged Clear Front Acrylic Lid with Live Silkscreen Cover/Title/Tracklist */}
        <group
          ref={lidPivotRef}
          position={[-W / 2 + 0.045, 0, D * 0.5 - 0.018]}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onToggleCaseOpen?.();
          }}
        >
          {/* Ultra-clear PMMA front pane */}
          <mesh position={[LID_OFFSET_X, 0, 0.01]} material={materials.acrylic}>
            <boxGeometry args={[W - 0.014, H - 0.014, 0.012]} />
          </mesh>

          {/* Lid structural clear bevel lips */}
          <mesh
            position={[LID_OFFSET_X, H / 2 - 0.008, -0.005]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W, 0.016, 0.042]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X, -H / 2 + 0.008, -0.005]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W, 0.016, 0.042]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X + W / 2 - 0.008, 0, -0.005]}
            material={materials.acrylic}
          >
            <boxGeometry args={[0.016, H, 0.042]} />
          </mesh>

          {/* Razor-thin glowing perimeter filaments around front lid */}
          <mesh
            position={[LID_OFFSET_X, H / 2 - 0.003, 0.016]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[W, T_FILAMENT, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X, -H / 2 + 0.003, 0.016]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[W, T_FILAMENT, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X + W / 2 - 0.003, 0, 0.016]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[T_FILAMENT, H, T_FILAMENT]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X - W / 2 + 0.003, 0, 0.016]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[T_FILAMENT, H, T_FILAMENT]} />
          </mesh>

          {/* Molded booklet retention tabs inside front lid */}
          <mesh
            position={[LID_OFFSET_X + 0.22, H * 0.34, -0.003]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[0.082, 0.018, 0.012]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X + 0.22, -H * 0.34, -0.003]}
            material={materials.edgeFilament}
          >
            <boxGeometry args={[0.082, 0.018, 0.012]} />
          </mesh>

          {/* Live 1024x1024 UV Silkscreen Print Layer floating 2mm proud of acrylic front */}
          <mesh
            position={[LID_OFFSET_X, 0, 0.0185]}
            material={materials.lidPrint}
          >
            <planeGeometry args={[W - 0.03, H - 0.03]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
