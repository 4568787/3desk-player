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
  renderCaseBackInsertTexture,
  renderDiscPrintTexture,
  renderPedestalPlateTexture,
} from './acrylicTextures';
import { createLaserDiscMaterial } from './LaserDiscMaterial';
import {
  applyBoxProjectionUVs,
  createBeadBlastedAluminumTextures,
  createRoundedRectShape,
} from './microTextures';

const W = 1.42;
const H = 1.25;
const D = 0.114;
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
  /** Render full exhibition pedestal (CASE mode) vs slim gallery stand (DUO mode). */
  standalonePedestal?: boolean;
  /** Show CD inside the jewel case (false in DUO mode when the disc is loaded inside the CD player deck!). */
  discInCase?: boolean;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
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

/**
 * Precision Optical PMMA Acrylic CD Jewel Case:
 * - Zero fake LineSegments wireframe or glowing solid edge bars! Optical bright/dark edge
 *   definition arises organically from micro-beveled PMMA geometry + studio PMREM black flags!
 * - Real molded pin-and-socket hinges with stainless pivot pins, snap-latch clasps,
 *   18 optical spine ribs, 4 booklet retention clips, and 12-petal mirror-chrome rosette hub
 * - Archival Swiss printed paper tray insert card visible behind the clear tray & hub
 *   (keeps the standing empty jewel case rich and tactile in DUO mode!)
 * - Full-PBR IBL + polycarbonate clearcoat + multi-order radial diffraction CD
 */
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
  standalonePedestal = true,
  discInCase = true,
  position = [0, -0.2, 0],
  rotation = [0, 0, 0],
  scale = 1,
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

  // Calibrated micro-grain normal & matte/anodized roughness maps for pedestal & easel
  const aluMicro = useMemo(() => createBeadBlastedAluminumTextures(), []);
  useEffect(() => () => aluMicro.dispose(), [aluMicro]);

  // Subtle chamfered acrylic & easel geometries (micro-bevels catch authentic IBL edge highlights!)
  const geoms = useMemo(() => {
    const bevel = 0.004;
    // Chamfered crystal spine bar
    const spineShape = createRoundedRectShape(0.088 - bevel * 2, H - bevel * 2, 0.008);
    const spineBar = new THREE.ExtrudeGeometry(spineShape, {
      depth: D - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 8,
    });
    spineBar.translate(0, 0, -(D - bevel * 2) * 0.5);

    // Chamfered slim front lid pane (non-overlapping, true crisp optical acrylic chamfer!)
    const lidPaneShape = createRoundedRectShape(W - 0.016, H - 0.016, 0.010);
    const lidPane = new THREE.ExtrudeGeometry(lidPaneShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
      curveSegments: 10,
    });
    lidPane.translate(0, 0, -0.004);

    // Chamfered machined tabletop easel block for DUO mode
    const easelShape = createRoundedRectShape(1.36, 0.32, 0.036);
    const easelBase = new THREE.ExtrudeGeometry(easelShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 3,
      curveSegments: 14,
    });
    easelBase.rotateX(-Math.PI / 2);
    applyBoxProjectionUVs(easelBase, 2.0);

    return {
      spineBar,
      lidPane,
      easelBase,
      dispose: () => {
        spineBar.dispose();
        lidPane.dispose();
        easelBase.dispose();
      },
    };
  }, []);

  useEffect(() => () => geoms.dispose(), [geoms]);

  const materials = useMemo(() => {
    // True optical PMMA acrylic (sharp IBL edges via low thickness 0.026 + clearcoat 1.0 + studio black flags!)
    const acrylic = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.022,
      transmission: 0.96,
      ior: 1.49,
      thickness: 0.026,
      reflectivity: 0.96,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.78,
      attenuationColor: new THREE.Color(0xf8faff),
      attenuationDistance: 8.5,
    });

    // Slightly denser molded clear acrylic for hinges, latch nibs, ribs & stacking ridge
    const acrylicDense = new THREE.MeshPhysicalMaterial({
      color: 0xf4f8ff,
      metalness: 0.02,
      roughness: 0.055,
      transmission: 0.86,
      ior: 1.52,
      thickness: 0.028,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.95,
    });

    // Machined mirror-satin chrome for pivot pins & 12-petal center rosette hub
    const chrome = new THREE.MeshStandardMaterial({
      color: 0xe6ecf6,
      metalness: 0.94,
      roughness: 0.14,
      envMapIntensity: 1.55,
    });

    const discClamp = new THREE.MeshPhysicalMaterial({
      color: 0xeaf2ff,
      metalness: 0.02,
      roughness: 0.04,
      transmission: 0.86,
      ior: 1.54,
      thickness: 0.022,
      clearcoat: 1.0,
      envMapIntensity: 1.85,
      side: THREE.DoubleSide,
    });

    // Calibrated roughness=1.0 * roughnessMap for zero plastic glare on monolith pedestal & easel!
    const plinth = new THREE.MeshStandardMaterial({
      color: 0xe8e4dc,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: aluMicro.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: aluMicro.roughnessMapMatte,
      envMapIntensity: 0.62,
    });

    const plinthTop = new THREE.MeshStandardMaterial({
      color: 0xf0ede4,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: aluMicro.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: aluMicro.roughnessMapMatte,
      envMapIntensity: 0.68,
    });

    const cradle = new THREE.MeshStandardMaterial({
      color: 0xd4d0c7,
      metalness: 0.12,
      roughness: 1.0,
      normalMap: aluMicro.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: aluMicro.roughnessMapMatte,
      envMapIntensity: 0.78,
    });

    const lightRing = new THREE.MeshStandardMaterial({
      color: 0xf4e4c2,
      emissive: new THREE.Color(0xc8a468),
      emissiveIntensity: 0.9,
      roughness: 0.36,
    });

    const progressArc = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(0.36, 0.30, 0.50) },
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

    const discData = createLaserDiscMaterial(placeholderTex, 0.92);

    // Crisp UV silkscreen print on front clear lid
    const lidPrint = new THREE.MeshPhysicalMaterial({
      transparent: true,
      depthWrite: false,
      roughness: 0.28,
      metalness: 0.18,
      clearcoat: 0.65,
      clearcoatRoughness: 0.12,
      emissive: new THREE.Color(0xdbe8ff),
      emissiveIntensity: 0.0,
      envMapIntensity: 1.35,
    });

    // Matte archival paper tray inlay card inside rear case cavity (especially rich in DUO mode!)
    const backInsert = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.45,
    });

    const plateMat = new THREE.MeshStandardMaterial({
      metalness: 0.35,
      roughness: 0.42,
    });

    return {
      acrylic,
      acrylicDense,
      chrome,
      discClamp,
      plinth,
      plinthTop,
      cradle,
      lightRing,
      progressArc,
      discData,
      lidPrint,
      backInsert,
      plateMat,
      placeholderTex,
    };
  }, [aluMicro]);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  // Dynamic 1024x1024 Live Swiss Silkscreen, Back Paper Tray Insert & Disc Textures
  useEffect(() => {
    const printData = {
      trackTitle,
      trackArtist,
      trackAlbum,
      trackYear,
      trackBadge,
      tracks,
      coverImage,
      lightBackdrop: lightingPreset === 'daylight',
    };

    const lidSet = renderAcrylicLidTextures(printData);
    const backTex = renderCaseBackInsertTexture(printData);
    const discTex = renderDiscPrintTexture(printData);

    materials.lidPrint.map = lidSet.colorMap;
    materials.lidPrint.roughnessMap = lidSet.roughMap;
    materials.lidPrint.metalnessMap = lidSet.metalMap;
    materials.lidPrint.emissiveMap = lidSet.colorMap;
    materials.lidPrint.needsUpdate = true;

    materials.backInsert.map = backTex;
    materials.backInsert.needsUpdate = true;

    materials.discData.uniforms.uPrintTex.value = discTex;
    materials.discData.uniforms.uHasCover.value = coverImage ? 1.0 : 0.0;

    return () => {
      if (materials.lidPrint.map === lidSet.colorMap) {
        materials.lidPrint.map = null;
        materials.lidPrint.roughnessMap = null;
        materials.lidPrint.metalnessMap = null;
        materials.lidPrint.emissiveMap = null;
      }
      if (materials.backInsert.map === backTex) {
        materials.backInsert.map = null;
      }
      if (materials.discData.uniforms.uPrintTex.value === discTex) {
        materials.discData.uniforms.uPrintTex.value = materials.placeholderTex;
      }
      lidSet.dispose();
      backTex.dispose();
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
    lightingPreset,
  ]);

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

  useEffect(() => {
    materials.discData.uniforms.uEnvMode.value =
      lightingPreset === 'twilight'
        ? 0
        : lightingPreset === 'daylight'
          ? 1
          : 2;
    materials.discData.uniforms.uLaser.value = laserIntensity;

    if (lightingPreset === 'twilight') {
      materials.plinth.color.setHex(0x2a2f3e);
      materials.plinth.metalness = 0.84;
      materials.plinth.roughnessMap = aluMicro.roughnessMapAnodized;
      materials.plinth.envMapIntensity = 1.1;

      materials.plinthTop.color.setHex(0x3a4052);
      materials.plinthTop.metalness = 0.84;
      materials.plinthTop.roughnessMap = aluMicro.roughnessMapAnodized;
      materials.plinthTop.envMapIntensity = 1.15;

      materials.cradle.color.setHex(0x4b5266);
      materials.cradle.metalness = 0.86;
      materials.cradle.roughnessMap = aluMicro.roughnessMapAnodized;
      materials.cradle.envMapIntensity = 1.2;

      materials.lightRing.color.setHex(0xbcd6ff);
      materials.lightRing.emissive.setHex(0x6e9eff);
      materials.lightRing.emissiveIntensity = 1.2;
      materials.progressArc.uniforms.uColor.value.setRGB(1.4, 1.55, 1.08);
      materials.lidPrint.emissiveIntensity = 0.10;
      materials.acrylic.color.setHex(0xffffff);
      materials.acrylic.attenuationColor.setHex(0xf8faff);
      materials.acrylic.attenuationDistance = 8.5;
      materials.acrylicDense.color.setHex(0xf4f8ff);
      materials.acrylicDense.attenuationColor.setHex(0xe8eefc);
      materials.acrylicDense.attenuationDistance = 5.0;
    } else if (lightingPreset === 'daylight') {
      materials.plinth.color.setHex(0xe5e1d7);
      materials.plinth.metalness = 0.0;
      materials.plinth.roughnessMap = aluMicro.roughnessMapMatte;
      materials.plinth.envMapIntensity = 0.56;

      materials.plinthTop.color.setHex(0xeeebe2);
      materials.plinthTop.metalness = 0.0;
      materials.plinthTop.roughnessMap = aluMicro.roughnessMapMatte;
      materials.plinthTop.envMapIntensity = 0.60;

      materials.cradle.color.setHex(0xd4cfc5);
      materials.cradle.metalness = 0.08;
      materials.cradle.roughnessMap = aluMicro.roughnessMapMatte;
      materials.cradle.envMapIntensity = 0.65;

      materials.lightRing.color.setHex(0xe4d4b6);
      materials.lightRing.emissive.setHex(0xc89a56);
      materials.lightRing.emissiveIntensity = 0.65;
      materials.progressArc.uniforms.uColor.value.setRGB(0.36, 0.30, 0.50);
      materials.lidPrint.emissiveIntensity = 0.0;
      // Crisp architectural cool-crystal PMMA edge density against bright Swiss vellum backdrop!
      materials.acrylic.color.setHex(0xf7f9fc);
      materials.acrylic.attenuationColor.setHex(0xc6d0e0);
      materials.acrylic.attenuationDistance = 1.45;
      materials.acrylicDense.color.setHex(0xd8e0ec);
      materials.acrylicDense.attenuationColor.setHex(0x8894ab);
      materials.acrylicDense.attenuationDistance = 0.65;
    } else {
      materials.plinth.color.setHex(0x232636);
      materials.plinth.metalness = 0.84;
      materials.plinth.roughnessMap = aluMicro.roughnessMapAnodized;
      materials.plinth.envMapIntensity = 1.15;

      materials.plinthTop.color.setHex(0x2f3348);
      materials.plinthTop.metalness = 0.84;
      materials.plinthTop.roughnessMap = aluMicro.roughnessMapAnodized;
      materials.plinthTop.envMapIntensity = 1.2;

      materials.cradle.color.setHex(0x3e435d);
      materials.cradle.metalness = 0.86;
      materials.cradle.roughnessMap = aluMicro.roughnessMapAnodized;
      materials.cradle.envMapIntensity = 1.25;

      materials.lightRing.color.setHex(0xf0f9c3);
      materials.lightRing.emissive.setHex(0xcce87e);
      materials.lightRing.emissiveIntensity = 1.3;
      materials.progressArc.uniforms.uColor.value.setRGB(0.95, 1.50, 1.85);
      materials.lidPrint.emissiveIntensity = 0.10;
      materials.acrylic.color.setHex(0xffffff);
      materials.acrylic.attenuationColor.setHex(0xf4f8ff);
      materials.acrylic.attenuationDistance = 8.5;
      materials.acrylicDense.color.setHex(0xf4f8ff);
      materials.acrylicDense.attenuationColor.setHex(0xe8eefc);
      materials.acrylicDense.attenuationDistance = 5.0;
    }

    materials.plinth.needsUpdate = true;
    materials.plinthTop.needsUpdate = true;
    materials.cradle.needsUpdate = true;
    materials.acrylic.needsUpdate = true;
    materials.acrylicDense.needsUpdate = true;
  }, [materials, aluMicro, lightingPreset, laserIntensity]);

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

  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const k = 1 - Math.exp(-7.5 * dt);
    const a = animRef.current;
    a.elapsed += dt;

    const frame = getAudioFrame();
    const targetEnergy = frame.active
      ? Math.min(1, frame.rms * 1.4 + frame.bass * 0.35)
      : 0;
    a.energy = THREE.MathUtils.lerp(
      a.energy,
      targetEnergy,
      1 - Math.exp(-10 * dt),
    );
    a.progress = THREE.MathUtils.lerp(
      a.progress,
      progress,
      1 - Math.exp(-10 * dt),
    );

    const lidGoal = caseOpen || (discInCase && discEjected) ? -1.86 : 0;
    a.lidAngle = THREE.MathUtils.lerp(a.lidAngle, lidGoal, k);
    if (lidPivotRef.current) {
      lidPivotRef.current.rotation.y = a.lidAngle;
    }

    const ejectGoal = discInCase && discEjected ? 1 : 0;
    a.eject = THREE.MathUtils.lerp(a.eject, ejectGoal, k);
    if (discGroupRef.current) {
      discGroupRef.current.position.z = -0.002 + a.eject * 0.44;
      discGroupRef.current.position.y = a.eject * 0.08;
      discGroupRef.current.rotation.y = a.eject * 0.18;
    }

    const levGoal = standalonePedestal && levitate ? 1 : 0;
    a.lev = THREE.MathUtils.lerp(a.lev, levGoal, k);
    const t = a.elapsed;
    const hoverBob = a.lev * Math.sin(t * 1.9) * 0.026;
    const baseY = standalonePedestal ? 0.715 : 0.645;
    if (caseRootRef.current) {
      caseRootRef.current.position.y = baseY + a.lev * 0.16 + hoverBob;
      caseRootRef.current.rotation.x =
        (standalonePedestal ? -0.15 : -0.19) + a.lev * 0.045 * Math.cos(t * 1.3);
      caseRootRef.current.rotation.z = a.lev * 0.025 * Math.sin(t * 1.1);
    }
    if (cradleRef.current) {
      cradleRef.current.position.y = -a.lev * 0.086;
    }

    const targetVel = isPlaying && discInCase ? 1.35 + a.energy * 0.45 : 0.0;
    a.spinVel = THREE.MathUtils.lerp(
      a.spinVel,
      targetVel,
      1 - Math.exp(-3.8 * dt),
    );
    a.spin -= dt * a.spinVel;

    if (discDataRef.current) {
      discDataRef.current.rotation.z = a.spin;
    }

    materials.discData.uniforms.uSpin.value = a.spin;
    materials.discData.uniforms.uEnergy.value = a.energy;
    materials.discData.uniforms.uShadowAmount.value =
      (1 - a.eject) * (1 - Math.min(1, Math.abs(a.lidAngle) * 0.7)) * 0.42;
    materials.progressArc.uniforms.uProgress.value = a.progress;
  });

  const hingeY = H / 2 - 0.056;
  const hingePivotX = -W / 2 + 0.045;
  const hingePivotZ = D * 0.5 - 0.02;

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* ── Pedestal (Full Monolith in CASE mode vs Chamfered Desk Easel in DUO mode) ── */}
      {standalonePedestal ? (
        <group>
          <mesh
            position={[0, -0.06, 0]}
            material={materials.plinth}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[1.16, 1.22, 0.12, 72]} />
          </mesh>
          <mesh
            position={[0, 0.04, 0]}
            material={materials.plinthTop}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.95, 1.01, 0.08, 72]} />
          </mesh>
          <mesh
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, 0.082, 0]}
            material={materials.lightRing}
          >
            <torusGeometry args={[0.86, 0.006, 12, 96]} />
          </mesh>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.084, 0]}
            material={materials.progressArc}
          >
            <planeGeometry args={[1.9, 1.9]} />
          </mesh>

          <group ref={cradleRef}>
            <mesh
              position={[0, 0.104, 0.084]}
              material={materials.cradle}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[1.18, 0.052, 0.028]} />
            </mesh>
            <mesh
              position={[0, 0.114, -0.084]}
              material={materials.cradle}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[1.18, 0.072, 0.032]} />
            </mesh>
            <mesh
              position={[0, 0.084, 0]}
              material={materials.plinth}
              receiveShadow
            >
              <boxGeometry args={[1.18, 0.016, 0.15]} />
            </mesh>
          </group>

          <mesh
            position={[0, 0.032, 1.03]}
            rotation={[-0.34, 0, 0]}
            material={materials.plateMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.68, 0.105, 0.016]} />
          </mesh>
        </group>
      ) : (
        /* Chamfered Tabletop Display Easel Cradle (DUO mode beside CD deck) */
        <group position={[0, -0.09, 0]}>
          <mesh
            position={[0, 0.005, 0]}
            geometry={geoms.easelBase}
            material={materials.plinthTop}
            castShadow
            receiveShadow
          />
          <mesh
            position={[0, 0.070, 0.102]}
            material={materials.cradle}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[1.26, 0.044, 0.024]} />
          </mesh>
          <mesh
            position={[0, 0.086, -0.094]}
            material={materials.cradle}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[1.26, 0.076, 0.030]} />
          </mesh>
        </group>
      )}

      {/* ── Precision PMMA Acrylic CD Jewel Case + Mechanical Hinges + Archival Paper Insert ── */}
      <group
        ref={caseRootRef}
        position={[0, standalonePedestal ? 0.715 : 0.645, 0]}
        rotation={[standalonePedestal ? -0.15 : -0.19, 0, 0]}
      >
        {/* A. Rear Clear Acrylic Tray, Archival Paper Insert, Molded Hinge Ears & Rosette Hub */}
        <group>
          {/* Clear rear pane */}
          <mesh
            position={[0, 0, -D * 0.5 + 0.007]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W - 0.036, H - 0.036, 0.012]} />
          </mesh>

          {/* Archival Swiss Printed Paper Back Tray Card (gives standing case real depth & craft!) */}
          <mesh
            position={[0.004, 0, -D * 0.5 + 0.016]}
            material={materials.backInsert}
            castShadow
            receiveShadow
          >
            <planeGeometry args={[W - 0.048, H - 0.048]} />
          </mesh>

          {/* Chamfered Crystal Left Spine */}
          <mesh
            position={[-W / 2 + 0.044, 0, 0]}
            geometry={geoms.spineBar}
            material={materials.acrylic}
            castShadow
          />

          {/* Perimeter stepped clear acrylic frame walls (NO LineSegments, NO thick edge bars!) */}
          <mesh
            position={[W / 2 - 0.011, 0, -0.014]}
            material={materials.acrylic}
          >
            <boxGeometry args={[0.022, H, D * 0.72]} />
          </mesh>
          <mesh
            position={[0, H / 2 - 0.011, -0.01]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W, 0.022, D * 0.78]} />
          </mesh>
          <mesh
            position={[0, -H / 2 + 0.011, -0.01]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W, 0.022, D * 0.78]} />
          </mesh>

          {/* Inner spine divider wall */}
          <mesh
            position={[-W / 2 + 0.142, 0, -0.012]}
            material={materials.acrylicDense}
          >
            <boxGeometry args={[0.014, H - 0.04, D * 0.58]} />
          </mesh>

          {/* Real Molded Pin-and-Socket Hinge Brackets on Tray Top-Left & Bottom-Left */}
          {([hingeY, -hingeY] as const).map((hy, idx) => (
            <group
              key={`tray-hinge-${idx}`}
              position={[hingePivotX, hy, hingePivotZ]}
            >
              <mesh
                position={[0, 0.032, -0.008]}
                material={materials.acrylicDense}
              >
                <boxGeometry args={[0.064, 0.015, 0.054]} />
              </mesh>
              <mesh
                position={[0, -0.032, -0.008]}
                material={materials.acrylicDense}
              >
                <boxGeometry args={[0.064, 0.015, 0.054]} />
              </mesh>
              <mesh
                rotation={[Math.PI / 2, 0, 0]}
                position={[0, 0.024, 0]}
                material={materials.chrome}
              >
                <torusGeometry args={[0.013, 0.0028, 10, 24]} />
              </mesh>
              <mesh
                rotation={[Math.PI / 2, 0, 0]}
                position={[0, -0.024, 0]}
                material={materials.chrome}
              >
                <torusGeometry args={[0.013, 0.0028, 10, 24]} />
              </mesh>
            </group>
          ))}

          {/* Right-Edge Snap-Latch Clasp Nibs & Recessed Semicircular Thumb-Open Notch */}
          {([0.27, -0.27] as const).map((ly, idx) => (
            <mesh
              key={`tray-latch-${idx}`}
              position={[W / 2 - 0.002, ly, 0.014]}
              material={materials.acrylicDense}
            >
              <boxGeometry args={[0.014, 0.042, 0.016]} />
            </mesh>
          ))}
          <mesh
            position={[W / 2 - 0.014, 0, 0.015]}
            rotation={[0, Math.PI / 2, 0]}
            material={materials.acrylicDense}
          >
            <torusGeometry args={[0.058, 0.0038, 10, 28, Math.PI]} />
          </mesh>

          {/* 18 Left spine optical prism ribs */}
          {spineRibYs.map((ry, idx) => (
            <mesh
              key={`spine-rib-${idx}`}
              position={[-W / 2 + 0.046, ry, 0.028]}
              material={materials.acrylicDense}
            >
              <boxGeometry args={[0.054, 0.0055, 0.020]} />
            </mesh>
          ))}

          {/* Bottom-left & bottom-right molded clear grip ribs */}
          {([-1, 1] as const).map((side) =>
            cornerGripYs.map((gy, idx) => (
              <mesh
                key={`grip-${side}-${idx}`}
                position={[
                  side < 0 ? -W / 2 + 0.21 : W / 2 - 0.072,
                  gy,
                  -0.022,
                ]}
                material={materials.acrylicDense}
              >
                <boxGeometry args={[0.066, 0.005, 0.012]} />
              </mesh>
            )),
          )}

          {/* Circular molded disc tray well rim */}
          <mesh position={[0.068, 0, -0.022]} material={materials.acrylicDense}>
            <torusGeometry args={[0.602, 0.0095, 16, 96]} />
          </mesh>

          {/* 12-Petal Mirror-Chrome Center Rosette Clamping Hub */}
          <group position={[0.068, 0, -0.024]}>
            <mesh
              rotation={[Math.PI / 2, 0, 0]}
              position={[0, 0, 0.008]}
              material={materials.chrome}
              castShadow
              receiveShadow
            >
              <cylinderGeometry args={[0.074, 0.074, 0.018, 36]} />
            </mesh>
            <mesh
              position={[0, 0, 0.026]}
              material={materials.chrome}
              castShadow
            >
              <torusGeometry args={[0.072, 0.011, 14, 48]} />
            </mesh>
            {rosetteAngles.map((a, idx) => (
              <mesh
                key={`tooth-${idx}`}
                position={[Math.cos(a) * 0.062, Math.sin(a) * 0.062, 0.024]}
                rotation={[0, 0, a + Math.PI / 2]}
                material={materials.chrome}
                castShadow
              >
                <boxGeometry args={[0.011, 0.026, 0.036]} />
              </mesh>
            ))}
          </group>
        </group>

        {/* B. Full-PBR IBL 5-Zone Physical Laser Optical CD (omitted in DUO mode when loaded in Player Deck) */}
        {discInCase ? (
          <group ref={discGroupRef} position={[0.068, 0, -0.002]}>
            <mesh
              ref={discDataRef}
              position={[0, 0, 0.006]}
              material={materials.discData}
              castShadow
              receiveShadow
            >
              <ringGeometry args={[0.185, 0.585, 128, 1]} />
            </mesh>
            <mesh
              position={[0, 0, -0.005]}
              rotation={[0, Math.PI, 0]}
              material={materials.chrome}
            >
              <ringGeometry args={[0.185, 0.585, 96, 1]} />
            </mesh>
            <mesh position={[0, 0, 0.004]} material={materials.discClamp}>
              <ringGeometry args={[0.075, 0.185, 72, 1]} />
            </mesh>
            <mesh position={[0, 0, 0.008]} material={materials.acrylicDense}>
              <torusGeometry args={[0.145, 0.0038, 10, 64]} />
            </mesh>
            <mesh position={[0, 0, 0.005]} material={materials.chrome}>
              <torusGeometry args={[0.185, 0.0032, 10, 72]} />
            </mesh>
            <mesh
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.acrylicDense}
            >
              <cylinderGeometry args={[0.586, 0.586, 0.014, 96, 1, true]} />
            </mesh>
            <mesh material={materials.chrome}>
              <torusGeometry args={[0.584, 0.0048, 10, 96]} />
            </mesh>
          </group>
        ) : null}

        {/* C. Hinged Chamfered Clear Front Acrylic Lid with Real Pivot Pins & Snap Detents */}
        <group
          ref={lidPivotRef}
          position={[hingePivotX, 0, hingePivotZ]}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onToggleCaseOpen?.();
          }}
        >
          {/* Real Molded Lid Hinge Knuckles + Stainless Pivot Pins */}
          {([hingeY, -hingeY] as const).map((hy, idx) => (
            <group key={`lid-pin-${idx}`} position={[0, hy, 0]}>
              <mesh material={materials.acrylicDense}>
                <cylinderGeometry args={[0.016, 0.016, 0.044, 20]} />
              </mesh>
              <mesh
                position={[0.022, 0, 0.008]}
                material={materials.acrylicDense}
              >
                <boxGeometry args={[0.044, 0.036, 0.014]} />
              </mesh>
              <mesh material={materials.chrome} castShadow>
                <cylinderGeometry args={[0.0072, 0.0072, 0.076, 16]} />
              </mesh>
            </group>
          ))}

          {/* Chamfered Ultra-Clear PMMA Front Pane (real optical bevels, zero fake wireframe!) */}
          <mesh
            position={[LID_OFFSET_X, 0, 0.010]}
            geometry={geoms.lidPane}
            material={materials.acrylic}
          />

          {/* Stepped Interlock Perimeter Flanges around Front Lid (non-overlapping behind front pane) */}
          <mesh
            position={[LID_OFFSET_X, H / 2 - 0.008, -0.014]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W - 0.01, 0.015, 0.036]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X, -H / 2 + 0.008, -0.014]}
            material={materials.acrylic}
          >
            <boxGeometry args={[W - 0.01, 0.015, 0.036]} />
          </mesh>
          <mesh
            position={[LID_OFFSET_X + W / 2 - 0.008, 0, -0.014]}
            material={materials.acrylic}
          >
            <boxGeometry args={[0.015, H - 0.03, 0.036]} />
          </mesh>

          {/* Mating Snap-Latch Micro-Tabs inside Right Lid Rim */}
          {([0.27, -0.27] as const).map((ly, idx) => (
            <mesh
              key={`lid-latch-${idx}`}
              position={[LID_OFFSET_X + W / 2 - 0.018, ly, -0.014]}
              material={materials.acrylicDense}
            >
              <boxGeometry args={[0.009, 0.036, 0.018]} />
            </mesh>
          ))}

          {/* 4 Molded Booklet Retention Clips inside Front Lid */}
          {[
            [LID_OFFSET_X + 0.24, H * 0.34],
            [LID_OFFSET_X + 0.24, -H * 0.34],
            [LID_OFFSET_X - 0.26, H * 0.34],
            [LID_OFFSET_X - 0.26, -H * 0.34],
          ].map(([cx, cy], idx) => (
            <mesh
              key={`clip-${idx}`}
              position={[cx, cy, -0.003]}
              material={materials.acrylicDense}
            >
              <boxGeometry args={[0.082, 0.018, 0.012]} />
            </mesh>
          ))}

          {/* Live 1024x1024 Swiss Rationalist UV Silkscreen Print Layer */}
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
