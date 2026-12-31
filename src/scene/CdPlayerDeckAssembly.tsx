import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type {
  AudioFrame,
  StageLightingPreset,
  StageTrackEntry,
} from '../types/audio';
import { renderDiscPrintTexture } from './acrylicTextures';
import { createLaserDiscMaterial } from './LaserDiscMaterial';
import {
  applyBoxProjectionUVs,
  createBeadBlastedAluminumTextures,
  createHollowRoundedRectShape,
  createMicroSpeakerGrillTextures,
  createPlatterBayAOTexture,
  createPlayButtonTextures,
  createRadialBrushedKnobTextures,
  createRoundedRectShape,
} from './microTextures';

const DECK_W = 2.18;
const DECK_D = 2.18;
const DECK_H = 0.34;
const DECK_R = 0.14;
const LID_H = 0.155;
const LID_WALL = 0.078;

export interface CdPlayerDeckAssemblyProps {
  isPlaying: boolean;
  volume: number;
  coverUrl?: string;
  trackTitle?: string;
  trackArtist?: string;
  trackAlbum?: string;
  trackYear?: number;
  trackBadge?: string;
  tracks: StageTrackEntry[];
  currentTime: number;
  duration: number;
  progress: number;
  getAudioFrame: () => AudioFrame;
  lightingPreset: StageLightingPreset;
  lidOpen: boolean;
  discEjected: boolean;
  laserIntensity: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  showEarphones?: boolean;
  onToggleLidOpen?: () => void;
  onTogglePlay?: () => void;
}

function formatOledTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const t = Math.floor(sec);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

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
 * Tactile Minimalist Optical CD Player Deck:
 * - Physically accurate matte ceramic/stoneware finish (STUDIO) & satin bead-blasted
 *   anodized aluminum (TWILIGHT / PRISM) with uniform box-projected micro-grain normal maps
 * - Non-overlapping crystal-clear beveled PMMA acrylic top cover with zero refraction ghosting
 * - Recessed dark-lined warm perimeter cove diffuser illuminating lower acrylic edges softly
 * - Baked crevice AO platter bay + chamfered machined damper block + countersunk micro-speaker grill
 * - Flush-recessed chamfered OLED aperture, precision concave micro-LED Play keycap, and
 *   high-contrast CNC radial-brushed + knurled stainless volume knob
 */
export function CdPlayerDeckAssembly({
  isPlaying,
  volume,
  coverUrl,
  trackTitle,
  trackArtist,
  trackAlbum,
  trackYear,
  trackBadge,
  tracks,
  currentTime,
  duration,
  progress,
  getAudioFrame,
  lightingPreset,
  lidOpen,
  discEjected,
  laserIntensity,
  position = [0, -0.32, 0],
  rotation = [0, 0, 0],
  showEarphones = false,
  onToggleLidOpen,
  onTogglePlay,
}: CdPlayerDeckAssemblyProps) {
  const lidPivotRef = useRef<THREE.Group | null>(null);
  const discGroupRef = useRef<THREE.Group | null>(null);
  const discDataRef = useRef<THREE.Mesh | null>(null);
  const laserSledRef = useRef<THREE.Group | null>(null);
  const volumeKnobRef = useRef<THREE.Group | null>(null);
  const playBtnMeshRef = useRef<THREE.Mesh | null>(null);

  const animRef = useRef({
    lidAngle: 0,
    eject: 0,
    spin: 0,
    spinVel: 0,
    energy: 0,
    progress: 0,
    playPress: 0,
    oledTick: 0,
  });

  const peaksRef = useRef(new Float32Array(22));
  const coverImage = useLoadedImage(coverUrl);

  // ── Procedural Real-World PBR Micro-Textures & Crevice AO ──────────
  const micro = useMemo(() => {
    const alu = createBeadBlastedAluminumTextures();
    const knob = createRadialBrushedKnobTextures();
    const grill = createMicroSpeakerGrillTextures();
    const playOn = createPlayButtonTextures(true);
    const playOff = createPlayButtonTextures(false);
    const bayAO = createPlatterBayAOTexture();

    // Live 512x128 Amber Dot-Matrix OLED Display Canvas
    const oledCanvas = document.createElement('canvas');
    oledCanvas.width = 512;
    oledCanvas.height = 128;
    const oledCtx = oledCanvas.getContext('2d')!;
    const oledTex = new THREE.CanvasTexture(oledCanvas);
    oledTex.colorSpace = THREE.SRGBColorSpace;
    oledTex.anisotropy = 8;

    return {
      alu,
      knob,
      grill,
      playOn,
      playOff,
      bayAO,
      oledCanvas,
      oledCtx,
      oledTex,
      dispose: () => {
        alu.dispose();
        knob.dispose();
        grill.dispose();
        playOn.dispose();
        playOff.dispose();
        bayAO.dispose();
        oledTex.dispose();
      },
    };
  }, []);

  useEffect(() => () => micro.dispose(), [micro]);

  // ── Precision CAD Chamfered Geometries (Zero Coplanar Overlap) ─────
  const geoms = useMemo(() => {
    // 1. Matte unibody chassis — bevelSize compensated so finished outer box is EXACTLY DECK_W x DECK_D!
    const bodyBevel = 0.016;
    const bodyShape = createRoundedRectShape(
      DECK_W - bodyBevel * 2,
      DECK_D - bodyBevel * 2,
      DECK_R - bodyBevel,
    );
    const body = new THREE.ExtrudeGeometry(bodyShape, {
      depth: DECK_H - bodyBevel * 2,
      bevelEnabled: true,
      bevelThickness: bodyBevel,
      bevelSize: bodyBevel,
      bevelSegments: 5,
      curveSegments: 28,
    });
    body.rotateX(-Math.PI / 2);
    // Bottom rests at y = 0.020 on rubber feet; top sits cleanly at y = 0.360
    body.translate(0, 0.020 + bodyBevel, 0);
    applyBoxProjectionUVs(body, 1.9);

    // 2. Non-overlapping thick PMMA acrylic cover perimeter walls (y: 0.000 -> LID_H - 0.018)
    const wallBevel = 0.007;
    const lidWallShape = createHollowRoundedRectShape(
      DECK_W - wallBevel * 2,
      DECK_D - wallBevel * 2,
      DECK_R - wallBevel,
      LID_WALL,
    );
    const lidWalls = new THREE.ExtrudeGeometry(lidWallShape, {
      depth: LID_H - 0.032,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: wallBevel,
      bevelSegments: 4,
      curveSegments: 28,
    });
    lidWalls.rotateX(-Math.PI / 2);
    // Bottom sits at y = 0.000; top ends cleanly at y = LID_H - 0.020 (0.135)
    lidWalls.translate(0, 0.006, DECK_D / 2);

    // 3. Separate non-overlapping beveled PMMA top plate sitting flush above walls (y: 0.136 -> 0.155)
    const topBevel = 0.007;
    const lidTopShape = createRoundedRectShape(
      DECK_W - topBevel * 2,
      DECK_D - topBevel * 2,
      DECK_R - topBevel,
    );
    const lidTop = new THREE.ExtrudeGeometry(lidTopShape, {
      depth: 0.009,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: topBevel,
      bevelSegments: 4,
      curveSegments: 28,
    });
    lidTop.rotateX(-Math.PI / 2);
    // Bottom sits at y = 0.136 (1mm clean separation from wall top 0.135 -> zero z-fight/double-transmission!)
    lidTop.translate(0, LID_H - 0.014, DECK_D / 2);

    // 4. Recessed perimeter dark cove channel + soft frosted warm light diffuser nested inside
    const coveChannelShape = createHollowRoundedRectShape(
      DECK_W - 0.056,
      DECK_D - 0.056,
      DECK_R - 0.028,
      0.034,
    );
    const coveChannel = new THREE.ExtrudeGeometry(coveChannelShape, {
      depth: 0.008,
      bevelEnabled: false,
      curveSegments: 24,
    });
    coveChannel.rotateX(-Math.PI / 2);

    const seamShape = createHollowRoundedRectShape(
      DECK_W - 0.072,
      DECK_D - 0.072,
      DECK_R - 0.036,
      0.014,
    );
    const seamGuide = new THREE.ExtrudeGeometry(seamShape, {
      depth: 0.008,
      bevelEnabled: false,
      curveSegments: 24,
    });
    seamGuide.rotateX(-Math.PI / 2);

    // 5. Chamfered Rear-Right Machined Mechanical Damper Housing (replaces boxy cube!)
    const damperShape = createRoundedRectShape(0.32, 0.40, 0.045);
    const damperBlock = new THREE.ExtrudeGeometry(damperShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 3,
      curveSegments: 16,
    });
    damperBlock.rotateX(-Math.PI / 2);
    applyBoxProjectionUVs(damperBlock, 2.2);

    // 6. Machined Chamfered OLED Front Aperture Bezel (hollow rounded-rect frame flush with front wall!)
    const oledFrameShape = createHollowRoundedRectShape(0.84, 0.205, 0.024, 0.020);
    const oledFrame = new THREE.ExtrudeGeometry(oledFrameShape, {
      depth: 0.007,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 3,
      curveSegments: 16,
    });
    applyBoxProjectionUVs(oledFrame, 2.4);

    // 7. Recessed Chamfered Speaker Grill Frame
    const grillFrameShape = createHollowRoundedRectShape(0.57, 0.27, 0.024, 0.016);
    const grillFrame = new THREE.ExtrudeGeometry(grillFrameShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.0025,
      bevelSize: 0.0025,
      bevelSegments: 2,
      curveSegments: 12,
    });
    grillFrame.rotateX(-Math.PI / 2);
    applyBoxProjectionUVs(grillFrame, 2.4);

    // Optional earphone cords (only rendered if showEarphones is explicitly enabled)
    const mainCableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(DECK_W / 2 + 0.02, 0.14, -0.35),
      new THREE.Vector3(DECK_W / 2 + 0.24, 0.08, -0.42),
      new THREE.Vector3(DECK_W / 2 + 0.44, 0.018, -0.18),
      new THREE.Vector3(DECK_W / 2 + 0.54, 0.014, 0.24),
      new THREE.Vector3(DECK_W / 2 + 0.40, 0.014, 0.64),
      new THREE.Vector3(DECK_W / 2 + 0.26, 0.014, 0.80),
    ]);
    const mainCable = new THREE.TubeGeometry(mainCableCurve, 64, 0.0105, 10, false);

    return {
      body,
      lidWalls,
      lidTop,
      coveChannel,
      seamGuide,
      damperBlock,
      oledFrame,
      grillFrame,
      mainCable,
      dispose: () => {
        body.dispose();
        lidWalls.dispose();
        lidTop.dispose();
        coveChannel.dispose();
        seamGuide.dispose();
        damperBlock.dispose();
        oledFrame.dispose();
        grillFrame.dispose();
        mainCable.dispose();
      },
    };
  }, []);

  useEffect(() => () => geoms.dispose(), [geoms]);

  // ── Physically Accurate PBR Materials (Calibrated roughness=1.0 * roughnessMap!) ──
  const materials = useMemo(() => {
    // Primary chassis: switches cleanly between true matte stoneware-ceramic (STUDIO)
    // and satin bead-blasted anodized aluminum (TWILIGHT / PRISM) — ZERO waxy clearcoat!
    const chassis = new THREE.MeshStandardMaterial({
      color: 0xeae6dc,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: micro.alu.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: micro.alu.roughnessMapMatte,
      envMapIntensity: 0.62,
    });

    // Recessed deck interior brushed bed
    const innerBed = new THREE.MeshStandardMaterial({
      color: 0xd6d2c7,
      metalness: 0.08,
      roughness: 1.0,
      normalMap: micro.alu.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughnessMap: micro.alu.roughnessMapMatte,
      envMapIntensity: 0.72,
    });

    const platterFloor = new THREE.MeshStandardMaterial({
      color: 0xc2beb4,
      metalness: 0.16,
      roughness: 1.0,
      normalMap: micro.alu.normalMap,
      normalScale: new THREE.Vector2(0.15, 0.15),
      roughnessMap: micro.alu.roughnessMapMatte,
      envMapIntensity: 0.78,
    });

    // Baked Crevice AO overlay for platter cavity, center spindle collar & inner perimeter walls
    const bayAOMat = new THREE.MeshBasicMaterial({
      map: micro.bayAO,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    // Crystal-clear non-overlapping PMMA optical acrylic cover (low 0.024 thickness prevents knob refraction ghosting!)
    const acrylic = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.022,
      transmission: 0.96,
      ior: 1.49,
      thickness: 0.024,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.72,
      attenuationColor: new THREE.Color(0xfffdf8),
      attenuationDistance: 8.5,
    });

    // Dark recessed anodized crevice material for seams, bore collars & cove groove walls
    const darkAnodized = new THREE.MeshStandardMaterial({
      color: 0x181a21,
      metalness: 0.35,
      roughness: 0.58,
      envMapIntensity: 0.85,
    });

    // Soft recessed warm frosted cove light diffuser (physically shaded, zero harsh flat neon bar!)
    const warmSeamLed = new THREE.MeshStandardMaterial({
      color: 0xf7dfba,
      emissive: new THREE.Color(0xffb858),
      emissiveIntensity: 1.15,
      roughness: 0.42,
      metalness: 0.0,
    });

    // Precision machined satin stainless steel
    const steel = new THREE.MeshStandardMaterial({
      color: 0xe2e6ee,
      metalness: 0.92,
      roughness: 0.22,
      envMapIntensity: 1.38,
    });

    // CNC lathe-turned radial brushed stainless volume knob face (calibrated roughness=1.0 * map!)
    const knobFace = new THREE.MeshStandardMaterial({
      map: micro.knob.colorMap,
      normalMap: micro.knob.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: micro.knob.roughnessMap,
      metalness: 0.88,
      roughness: 1.0,
      envMapIntensity: 1.55,
    });

    // Razor-sharp axial CNC knurled volume knob barrel
    const knobBarrel = new THREE.MeshStandardMaterial({
      color: 0xd8dce4,
      normalMap: micro.knob.knurlNormalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: micro.knob.knurlRoughnessMap,
      metalness: 0.90,
      roughness: 1.0,
      envMapIntensity: 1.48,
    });

    // Glossy black center spindle core & optical sled rail
    const glossBlack = new THREE.MeshPhysicalMaterial({
      color: 0x14161c,
      metalness: 0.22,
      roughness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.45,
    });

    // Matte dark rubber (feet, silicone bumper rings, gasket pads)
    const matteRubber = new THREE.MeshStandardMaterial({
      color: 0x24262c,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: micro.alu.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: micro.alu.roughnessMapMatte,
      envMapIntensity: 0.35,
    });

    // CNC-drilled micro-speaker grill with true countersunk hole normals & matte cavities
    const speakerGrill = new THREE.MeshStandardMaterial({
      map: micro.grill.colorMap,
      normalMap: micro.grill.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: micro.grill.roughnessMap,
      metalness: 0.42,
      roughness: 1.0,
      envMapIntensity: 1.05,
    });

    // Recessed dark tinted optical OLED cover glass + live glowing amber dot-matrix panel
    const oledGlass = new THREE.MeshPhysicalMaterial({
      color: 0x0d0c0c,
      metalness: 0.04,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.34,
      envMapIntensity: 1.85,
    });

    const oledScreen = new THREE.MeshBasicMaterial({
      map: micro.oledTex,
      toneMapped: false,
    });

    // Precision satin concave Play/Pause button face with crisp micro-LED light-pipe
    const playBtnFace = new THREE.MeshStandardMaterial({
      map: micro.playOff.colorMap,
      emissive: new THREE.Color(0xc2f59a),
      emissiveMap: micro.playOff.emissiveMap,
      emissiveIntensity: 0.95,
      normalMap: micro.playOff.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: micro.playOff.roughnessMap,
      roughness: 1.0,
      metalness: 0.14,
      envMapIntensity: 1.1,
    });

    const discClamp = new THREE.MeshPhysicalMaterial({
      color: 0xecf3ff,
      metalness: 0.02,
      roughness: 0.04,
      transmission: 0.86,
      ior: 1.54,
      thickness: 0.022,
      clearcoat: 1.0,
      envMapIntensity: 1.8,
      side: THREE.DoubleSide,
    });

    const placeholderTex = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 0]),
      1,
      1,
      THREE.RGBAFormat,
    );
    placeholderTex.needsUpdate = true;

    // Full-PBR IBL + Polycarbonate Clearcoat + Radial Diffraction Grating CD!
    const discData = createLaserDiscMaterial(placeholderTex, 0.48);

    const laserDiode = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.0, 0.58, 0.40),
    });

    const cableWhite = new THREE.MeshStandardMaterial({
      color: 0xf0efeb,
      metalness: 0.0,
      roughness: 0.58,
      envMapIntensity: 0.55,
    });

    return {
      chassis,
      innerBed,
      platterFloor,
      bayAOMat,
      acrylic,
      darkAnodized,
      warmSeamLed,
      steel,
      knobFace,
      knobBarrel,
      glossBlack,
      matteRubber,
      speakerGrill,
      oledGlass,
      oledScreen,
      playBtnFace,
      discClamp,
      discData,
      laserDiode,
      cableWhite,
      placeholderTex,
    };
  }, [micro]);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  // Sync precision Play/Pause button textures & micro-LED intensity
  useEffect(() => {
    const set = isPlaying ? micro.playOn : micro.playOff;
    materials.playBtnFace.map = set.colorMap;
    materials.playBtnFace.emissiveMap = set.emissiveMap;
    materials.playBtnFace.normalMap = set.normalMap;
    materials.playBtnFace.roughnessMap = set.roughnessMap;
    materials.playBtnFace.emissiveIntensity = isPlaying ? 1.45 : 0.72;
    materials.playBtnFace.needsUpdate = true;
  }, [isPlaying, micro, materials]);

  // Sync live silkscreen texture onto the spinning CD inside the deck
  useEffect(() => {
    const discTex = renderDiscPrintTexture({
      trackTitle,
      trackArtist,
      trackAlbum,
      trackYear,
      trackBadge,
      tracks,
      coverImage,
    });
    materials.discData.uniforms.uPrintTex.value = discTex;
    materials.discData.uniforms.uHasCover.value = coverImage ? 1.0 : 0.0;

    return () => {
      if (materials.discData.uniforms.uPrintTex.value === discTex) {
        materials.discData.uniforms.uPrintTex.value = materials.placeholderTex;
      }
      discTex.dispose();
    };
  }, [
    materials,
    trackTitle,
    trackArtist,
    trackAlbum,
    trackYear,
    trackBadge,
    tracks,
    coverImage,
  ]);

  // Adapt chassis physical material family & warm cove lighting cleanly per studio preset
  useEffect(() => {
    materials.discData.uniforms.uEnvMode.value =
      lightingPreset === 'twilight'
        ? 0
        : lightingPreset === 'daylight'
          ? 1
          : 2;
    materials.discData.uniforms.uLaser.value = laserIntensity;

    if (lightingPreset === 'daylight') {
      // Authentic Braun / Muji Matte Warm-Alabaster Ceramic-Coated Metal (ZERO waxy plastic glare!)
      materials.chassis.color.setHex(0xe9e5db);
      materials.chassis.metalness = 0.0;
      materials.chassis.roughnessMap = micro.alu.roughnessMapMatte;
      materials.chassis.envMapIntensity = 0.58;

      materials.innerBed.color.setHex(0xd6d1c6);
      materials.innerBed.metalness = 0.06;
      materials.innerBed.roughnessMap = micro.alu.roughnessMapMatte;

      materials.platterFloor.color.setHex(0xbdb8ad);
      materials.platterFloor.metalness = 0.14;
      materials.platterFloor.roughnessMap = micro.alu.roughnessMapMatte;

      materials.warmSeamLed.color.setHex(0xffe4bc);
      materials.warmSeamLed.emissive.setHex(0xffb44c);
      materials.warmSeamLed.emissiveIntensity = 1.25;
      materials.bayAOMat.opacity = 0.78;
      materials.acrylic.color.setHex(0xf9fbfe);
      materials.acrylic.attenuationColor.setHex(0xd6deec);
      materials.acrylic.attenuationDistance = 1.85;
    } else if (lightingPreset === 'twilight') {
      // Authentic Teenage Engineering / MacBook Satin Bead-Blasted Anodized Aluminum!
      materials.chassis.color.setHex(0xa8aebc);
      materials.chassis.metalness = 0.86;
      materials.chassis.roughnessMap = micro.alu.roughnessMapAnodized;
      materials.chassis.envMapIntensity = 1.15;

      materials.innerBed.color.setHex(0x464c5d);
      materials.innerBed.metalness = 0.82;
      materials.innerBed.roughnessMap = micro.alu.roughnessMapAnodized;

      materials.platterFloor.color.setHex(0x2d3240);
      materials.platterFloor.metalness = 0.78;
      materials.platterFloor.roughnessMap = micro.alu.roughnessMapAnodized;

      materials.warmSeamLed.color.setHex(0xfce0b4);
      materials.warmSeamLed.emissive.setHex(0xffa940);
      materials.warmSeamLed.emissiveIntensity = 1.45;
      materials.bayAOMat.opacity = 0.85;
      materials.acrylic.color.setHex(0xffffff);
      materials.acrylic.attenuationColor.setHex(0xfffdf8);
      materials.acrylic.attenuationDistance = 8.5;
    } else {
      // Dark Anodized Space-Indigo Aluminum + Tunicate Fluorescent Lime #F0F9C3 Cove Diffuser
      materials.chassis.color.setHex(0x52576c);
      materials.chassis.metalness = 0.86;
      materials.chassis.roughnessMap = micro.alu.roughnessMapAnodized;
      materials.chassis.envMapIntensity = 1.22;

      materials.innerBed.color.setHex(0x2e3244);
      materials.innerBed.metalness = 0.82;
      materials.innerBed.roughnessMap = micro.alu.roughnessMapAnodized;

      materials.platterFloor.color.setHex(0x202332);
      materials.platterFloor.metalness = 0.76;
      materials.platterFloor.roughnessMap = micro.alu.roughnessMapAnodized;

      materials.warmSeamLed.color.setHex(0xf0f9c3);
      materials.warmSeamLed.emissive.setHex(0xd4f088);
      materials.warmSeamLed.emissiveIntensity = 1.50;
      materials.bayAOMat.opacity = 0.88;
      materials.acrylic.color.setHex(0xffffff);
      materials.acrylic.attenuationColor.setHex(0xf6f9ff);
      materials.acrylic.attenuationDistance = 8.5;
    }

    materials.chassis.needsUpdate = true;
    materials.innerBed.needsUpdate = true;
    materials.platterFloor.needsUpdate = true;
    materials.acrylic.needsUpdate = true;
  }, [materials, micro, lightingPreset, laserIntensity]);

  // ── Hardware Anchor Coordinates ────────────────────────────────────
  const cornerBossCoords = useMemo<Array<[number, number]>>(
    () => [
      [-DECK_W / 2 + 0.145, 0.145],
      [DECK_W / 2 - 0.145, 0.145],
      [-DECK_W / 2 + 0.145, DECK_D - 0.145],
      [DECK_W / 2 - 0.145, DECK_D - 0.145],
    ],
    [],
  );

  const footCoords = useMemo<Array<[number, number]>>(
    () => [
      [-DECK_W / 2 + 0.24, -DECK_D / 2 + 0.24],
      [DECK_W / 2 - 0.24, -DECK_D / 2 + 0.24],
      [-DECK_W / 2 + 0.24, DECK_D / 2 - 0.24],
      [DECK_W / 2 - 0.24, DECK_D / 2 - 0.24],
    ],
    [],
  );

  const ballAngles = useMemo(() => [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3], []);

  // ── 60fps Mechanical, Optical Sled, Knob & Live Amber OLED Loop ────
  useFrame((_state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const k = 1 - Math.exp(-7.5 * dt);
    const a = animRef.current;

    const frame = getAudioFrame();
    const targetEnergy = frame.active
      ? Math.min(1, frame.rms * 1.45 + frame.bass * 0.35)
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

    // 1. Rear-hinged thick clear PMMA dust cover animation
    const lidGoal = lidOpen || discEjected ? -0.92 : 0.0;
    a.lidAngle = THREE.MathUtils.lerp(a.lidAngle, lidGoal, k);
    if (lidPivotRef.current) {
      lidPivotRef.current.rotation.x = a.lidAngle;
    }

    // 2. Smooth CD Ejection lift & inspection tilt
    const ejectGoal = discEjected ? 1.0 : 0.0;
    a.eject = THREE.MathUtils.lerp(a.eject, ejectGoal, k);
    if (discGroupRef.current) {
      discGroupRef.current.position.y = 0.392 + a.eject * 0.54;
      discGroupRef.current.position.z = a.eject * 0.22;
      discGroupRef.current.rotation.x = a.eject * 0.68;
    }

    // 3. Inertial CD platter spin
    const targetVel = isPlaying ? 1.45 + a.energy * 0.5 : 0.0;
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
      (1 - a.eject) * (1 - Math.min(1, Math.abs(a.lidAngle))) * 0.34;

    // 4. Internal Precision Optical Laser Sled sliding radially with track progress
    if (laserSledRef.current) {
      laserSledRef.current.position.x = 0.22 + a.progress * 0.32;
    }

    // 5. CNC Aluminum Volume Knob smoothly mirrors player volume
    if (volumeKnobRef.current) {
      const targetRot = -(volume * 2 - 1) * 2.25;
      volumeKnobRef.current.rotation.z = THREE.MathUtils.lerp(
        volumeKnobRef.current.rotation.z,
        targetRot,
        1 - Math.exp(-10 * dt),
      );
    }

    // 6. Tactile Play Button spring travel (flush recessed at z = DECK_D / 2 + 0.007)
    a.playPress = THREE.MathUtils.lerp(a.playPress, 0, 1 - Math.exp(-14 * dt));
    if (playBtnMeshRef.current) {
      playBtnMeshRef.current.position.z = DECK_D / 2 + 0.007 - a.playPress * 0.010;
    }

    // 7. Live Warm-Amber Dot-Matrix OLED Spectrum Display (~30fps canvas refresh)
    a.oledTick += dt;
    if (a.oledTick >= 0.032) {
      a.oledTick = 0;
      const ctx = micro.oledCtx;
      const Wc = 512;
      const Hc = 128;

      ctx.fillStyle = '#110b06';
      ctx.fillRect(0, 0, Wc, Hc);

      const cols = 22;
      const rows = 7;
      const cellW = 19;
      const cellH = 10;
      const startX = 24;
      const baseY = Hc - 14;
      const bins = frame.bins;
      const usableBins = Math.max(1, Math.floor(bins.length * 0.72));
      const peaks = peaksRef.current;

      for (let i = 0; i < cols; i += 1) {
        let level = 0;
        if (frame.active && bins.length > 0) {
          const idxStart = Math.min(
            usableBins - 1,
            Math.floor(Math.pow(i / cols, 1.3) * usableBins),
          );
          const idxEnd = Math.min(
            usableBins,
            Math.max(
              idxStart + 1,
              Math.ceil(Math.pow((i + 1) / cols, 1.3) * usableBins),
            ),
          );
          let sum = 0;
          for (let b = idxStart; b < idxEnd; b += 1) sum += bins[b];
          level = Math.min(1, Math.sqrt(sum / (idxEnd - idxStart)) * 1.45);
        } else if (isPlaying) {
          level = 0.14 + 0.12 * Math.abs(Math.sin(a.spin * 1.6 + i * 0.5));
        } else {
          level = 0.13 + 0.04 * Math.sin(i * 0.7);
        }

        peaks[i] = Math.max(level, peaks[i] - 0.045);
        const litRows = Math.max(1, Math.round(level * rows));
        const peakRow = Math.min(rows - 1, Math.floor(peaks[i] * rows));

        for (let r = 0; r < rows; r += 1) {
          const px = startX + i * cellW;
          const py = baseY - r * cellH;
          const isLit =
            r < litRows || (frame.active && r === peakRow && peaks[i] > 0.25);

          if (isLit) {
            ctx.fillStyle =
              r >= rows - 2
                ? '#fff0b8'
                : r === 0
                  ? '#ffaa38'
                  : '#ffc759';
            ctx.shadowColor = '#ff9824';
            ctx.shadowBlur = 7;
            ctx.fillRect(px, py - 6, 13, 6);
            ctx.shadowBlur = 0;
          } else {
            ctx.fillStyle = 'rgba(255, 165, 60, 0.08)';
            ctx.fillRect(px, py - 6, 13, 6);
          }
        }
      }

      ctx.fillStyle = '#ffd685';
      ctx.shadowColor = '#ff9922';
      ctx.shadowBlur = 5;
      ctx.font = '700 20px "JetBrains Mono", ui-monospace, Consolas, monospace';
      ctx.textAlign = 'left';
      const titleText = (trackTitle?.trim() || 'TUNICATE DECK')
        .toUpperCase()
        .slice(0, 18);
      ctx.fillText(titleText, 24, 30);

      ctx.textAlign = 'right';
      const clock = `${formatOledTime(currentTime)} / ${formatOledTime(duration)}`;
      ctx.fillText(clock, Wc - 24, 30);
      ctx.shadowBlur = 0;

      micro.oledTex.needsUpdate = true;
    }
  });

  return (
    <group position={position} rotation={rotation}>
      {/* ── 1. Four Matte Rubber Anti-Vibration Feet (Real Shadow Casters) ── */}
      {footCoords.map(([fx, fz], idx) => (
        <mesh
          key={`foot-${idx}`}
          position={[fx, 0.012, fz]}
          material={materials.matteRubber}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.11, 0.10, 0.024, 28]} />
        </mesh>
      ))}

      {/* ── 2. Precision Unibody Chassis (Exact DECK_W x DECK_D, Box-Projected UVs) ── */}
      <mesh
        geometry={geoms.body}
        material={materials.chassis}
        castShadow
        receiveShadow
      />

      {/* Recessed Dark Perimeter Groove + Nested Warm Frosted Diffuser Strip (cleanly above y=0.360 chassis cap!) */}
      <mesh
        position={[0, DECK_H + 0.022, 0]}
        geometry={geoms.coveChannel}
        material={materials.darkAnodized}
        receiveShadow
      />
      <mesh
        position={[0, DECK_H + 0.024, 0]}
        geometry={geoms.seamGuide}
        material={materials.warmSeamLed}
      />

      {/* ── 3. Internal Precision Deck Surface Visible Under Clear Lid (y=0.364 base -> zero z-fight with y=0.360 chassis!) ── */}
      <group position={[0, DECK_H + 0.024, 0]}>
        {/* Recessed internal deck plate (top sits cleanly at 0.364 + 0.004 = 0.368!) */}
        <mesh
          position={[0, 0.0, 0]}
          material={materials.innerBed}
          receiveShadow
        >
          <boxGeometry args={[DECK_W - 0.17, 0.008, DECK_D - 0.17]} />
        </mesh>

        {/* Recessed circular machined disc bay floor (top at 0.364 + 0.004 + 0.004 = 0.372) */}
        <mesh
          position={[0, 0.004, 0]}
          material={materials.platterFloor}
          receiveShadow
        >
          <cylinderGeometry args={[0.635, 0.648, 0.008, 72]} />
        </mesh>

        {/* Baked Architectural Crevice AO Overlay grounding platter bay, hub & perimeter seams! */}
        <mesh
          position={[0, 0.0092, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={materials.bayAOMat}
        >
          <planeGeometry args={[DECK_W - 0.175, DECK_D - 0.175]} />
        </mesh>

        {/* Matte dark anodized circular bay trim ring */}
        <mesh
          rotation={[Math.PI / 2, 0, 0]}
          position={[0, 0.010, 0]}
          material={materials.darkAnodized}
          castShadow
          receiveShadow
        >
          <torusGeometry args={[0.636, 0.0085, 12, 84]} />
        </mesh>

        {/* Radial optical pickup channel slot & moving laser head carriage (sits cleanly BELOW y=0.392 disc!) */}
        <mesh
          position={[0.37, 0.0095, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <boxGeometry args={[0.42, 0.005, 0.11]} />
        </mesh>
        <group ref={laserSledRef} position={[0.30, 0.012, 0]}>
          <mesh material={materials.steel} castShadow receiveShadow>
            <boxGeometry args={[0.092, 0.008, 0.074]} />
          </mesh>
          <mesh
            position={[0, 0.0055, 0]}
            material={materials.glossBlack}
            castShadow
          >
            <cylinderGeometry args={[0.022, 0.024, 0.006, 20]} />
          </mesh>
          <mesh position={[0, 0.009, 0]} material={materials.laserDiode}>
            <sphereGeometry args={[0.0055, 12, 12]} />
          </mesh>
        </group>

        {/* Recessed Chamfered Frame + Countersunk Micro-Perforated Speaker Grill */}
        <group position={[0.48, 0.006, 0.68]}>
          <mesh
            position={[0, 0.001, 0]}
            geometry={geoms.grillFrame}
            material={materials.darkAnodized}
            castShadow
            receiveShadow
          />
          <mesh
            position={[0, 0.0045, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            material={materials.speakerGrill}
            receiveShadow
          >
            <planeGeometry args={[0.538, 0.238]} />
          </mesh>
        </group>

        {/* Rear-Right Chamfered Machined Mechanical Damper Block (with dark recessed gasket!) */}
        <group position={[0.74, 0.006, -0.52]}>
          <mesh position={[0, 0.002, 0]} material={materials.darkAnodized}>
            <boxGeometry args={[0.34, 0.006, 0.42]} />
          </mesh>
          <mesh
            position={[0, 0.008, 0]}
            geometry={geoms.damperBlock}
            material={materials.innerBed}
            castShadow
            receiveShadow
          />
          {/* Two-step recessed stainless damper latch button */}
          <mesh
            position={[0, 0.045, 0]}
            material={materials.darkAnodized}
            receiveShadow
          >
            <cylinderGeometry args={[0.064, 0.066, 0.008, 28]} />
          </mesh>
          <mesh
            position={[0, 0.052, 0]}
            material={materials.steel}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.052, 0.056, 0.014, 28]} />
          </mesh>
        </group>

        {/* 4 Machined Stainless Corner Standoff Posts + Silicone Lid Cushion Rings (replaces overlapping lid bosses!) */}
        {cornerBossCoords.map(([cx, cz], idx) => (
          <group
            key={`chassis-post-${idx}`}
            position={[cx, 0.042, cz - DECK_D / 2]}
          >
            {/* Dark base seam washer */}
            <mesh position={[0, -0.036, 0]} material={materials.darkAnodized}>
              <cylinderGeometry args={[0.056, 0.058, 0.006, 24]} />
            </mesh>
            {/* Machined stainless pillar */}
            <mesh material={materials.steel} castShadow receiveShadow>
              <cylinderGeometry args={[0.042, 0.046, 0.076, 24]} />
            </mesh>
            {/* Recessed horizontal satin cap washer & matte silicone bumper cushioning closed acrylic lid */}
            <mesh
              position={[0, 0.041, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.matteRubber}
            >
              <torusGeometry args={[0.034, 0.0055, 12, 28]} />
            </mesh>
            <mesh position={[0, 0.042, 0]} material={materials.glossBlack}>
              <cylinderGeometry args={[0.016, 0.016, 0.008, 6]} />
            </mesh>
          </group>
        ))}

        {/* Precision Black-Anodized + 3-Ball Stainless Steel Clamping Center Spindle */}
        <group position={[0, 0.011, 0]}>
          <mesh
            position={[0, 0.024, 0]}
            material={materials.glossBlack}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.074, 0.088, 0.048, 36]} />
          </mesh>
          <mesh
            position={[0, 0.054, 0]}
            material={materials.glossBlack}
            castShadow
          >
            <cylinderGeometry args={[0.058, 0.072, 0.018, 36]} />
          </mesh>
          <mesh
            position={[0, 0.065, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            material={materials.steel}
          >
            <torusGeometry args={[0.036, 0.0052, 12, 32]} />
          </mesh>
          {ballAngles.map((ang, idx) => (
            <mesh
              key={`ball-${idx}`}
              position={[Math.cos(ang) * 0.066, 0.046, Math.sin(ang) * 0.066]}
              material={materials.steel}
              castShadow
            >
              <sphereGeometry args={[0.014, 16, 16]} />
            </mesh>
          ))}
        </group>
      </group>

      {/* ── 4. Spinning Full-PBR IBL 5-Zone Holographic Laser Optical CD ── */}
      <group ref={discGroupRef} position={[0, 0.392, 0]}>
        <group rotation={[-Math.PI / 2, 0, 0]}>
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
            position={[0, 0, -0.004]}
            rotation={[0, Math.PI, 0]}
            material={materials.steel}
          >
            <ringGeometry args={[0.185, 0.585, 96, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.004]} material={materials.discClamp}>
            <ringGeometry args={[0.075, 0.185, 72, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.008]} material={materials.acrylic}>
            <torusGeometry args={[0.145, 0.0038, 10, 64]} />
          </mesh>
          <mesh position={[0, 0, 0.005]} material={materials.steel}>
            <torusGeometry args={[0.185, 0.0032, 10, 72]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.acrylic}>
            <cylinderGeometry args={[0.586, 0.586, 0.014, 96, 1, true]} />
          </mesh>
          <mesh material={materials.steel}>
            <torusGeometry args={[0.584, 0.0048, 10, 96]} />
          </mesh>
        </group>
      </group>

      {/* ── 5. Real Rear Metallic Barrel Hinges Connecting Body & Acrylic Lid ── */}
      {([-0.68, 0.68] as const).map((hx, idx) => (
        <group
          key={`deck-hinge-${idx}`}
          position={[hx, DECK_H + 0.028, -DECK_D / 2 - 0.006]}
        >
          <mesh
            rotation={[0, 0, Math.PI / 2]}
            material={materials.steel}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.024, 0.024, 0.14, 20]} />
          </mesh>
          <mesh
            rotation={[0, 0, Math.PI / 2]}
            material={materials.glossBlack}
            castShadow
          >
            <cylinderGeometry args={[0.011, 0.011, 0.175, 16]} />
          </mesh>
        </group>
      ))}

      {/* ── 6. Non-Overlapping Crystal-Clear PMMA Acrylic Dust Cover (NO LineSegments!) ── */}
      <group
        ref={lidPivotRef}
        position={[0, DECK_H + 0.028, -DECK_D / 2]}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onToggleLidOpen?.();
        }}
      >
        <mesh geometry={geoms.lidWalls} material={materials.acrylic} />
        <mesh geometry={geoms.lidTop} material={materials.acrylic} />

        {/* Rear lid hinge straps wrapping cleanly onto rear metal barrel hinges */}
        {([-0.68, 0.68] as const).map((hx, idx) => (
          <mesh
            key={`lid-strap-${idx}`}
            position={[hx, 0.024, 0.025]}
            material={materials.steel}
            castShadow
          >
            <boxGeometry args={[0.075, 0.028, 0.065]} />
          </mesh>
        ))}
      </group>

      {/* ── 7. Precision Recessed Front Faceplate Controls (Flush with z = DECK_D / 2!) ── */}
      {/* A) Recessed Chamfered OLED Aperture Window (front-left) */}
      <group position={[-0.44, 0.185, DECK_D / 2]}>
        {/* Outer machined anodized chamfered aperture rim sitting flush against chassis face */}
        <mesh
          position={[0, 0, -0.002]}
          geometry={geoms.oledFrame}
          material={materials.darkAnodized}
          castShadow
          receiveShadow
        />
        {/* Recessed matte-black cavity backing */}
        <mesh position={[0, 0, 0.001]} material={materials.glossBlack}>
          <planeGeometry args={[0.81, 0.175]} />
        </mesh>
        {/* Live dot-matrix amber OLED panel seated inside the recessed pocket */}
        <mesh position={[0, 0, 0.0026]} material={materials.oledScreen}>
          <planeGeometry args={[0.785, 0.160]} />
        </mesh>
        {/* Flush protective optical dark cover glass catching subtle studio reflection */}
        <mesh position={[0, 0, 0.0046]} material={materials.oledGlass}>
          <planeGeometry args={[0.798, 0.168]} />
        </mesh>
      </group>

      {/* B) Flush-Recessed Concave Tactile Play/Pause Keycap with Crisp Micro-LED */}
      <group position={[0.27, 0.185, 0]}>
        {/* Dark precision CNC bore shadow seam ring flush with front wall */}
        <mesh
          position={[0, 0, DECK_D / 2 + 0.001]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.078, 0.080, 0.004, 40]} />
        </mesh>
        {/* Fine brushed stainless outer chamfer bezel */}
        <mesh
          position={[0, 0, DECK_D / 2 + 0.0025]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.steel}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.072, 0.075, 0.006, 40]} />
        </mesh>
        {/* Clickable concave frosted satin keycap with crisp micro-LED light-pipe */}
        <mesh
          ref={playBtnMeshRef}
          position={[0, 0, DECK_D / 2 + 0.007]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            animRef.current.playPress = 1.0;
            onTogglePlay?.();
          }}
        >
          <cylinderGeometry args={[0.066, 0.068, 0.015, 40]} />
          <primitive object={materials.steel} attach="material-0" />
          <primitive object={materials.playBtnFace} attach="material-1" />
          <primitive object={materials.steel} attach="material-2" />
        </mesh>
      </group>

      {/* C) CNC Lathe-Turned Solid Radial-Brushed & Knurled Stainless Volume Knob */}
      <group
        ref={volumeKnobRef}
        position={[0.62, 0.185, DECK_D / 2 + 0.056]}
      >
        {/* Recessed dark anodized bore collar & undercut neck shaft for authentic shadow depth */}
        <mesh
          position={[0, 0, -0.055]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.145, 0.148, 0.005, 48]} />
        </mesh>
        <mesh
          position={[0, 0, -0.048]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.darkAnodized}
          castShadow
        >
          <cylinderGeometry args={[0.108, 0.112, 0.018, 40]} />
        </mesh>
        {/* Main CNC axial-knurled cylinder barrel + high-contrast radial-brushed front cap */}
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.132, 0.134, 0.098, 64]} />
          <primitive object={materials.knobBarrel} attach="material-0" />
          <primitive object={materials.knobFace} attach="material-1" />
          <primitive object={materials.steel} attach="material-2" />
        </mesh>
        {/* Precision diamond-cut front chamfer rim */}
        <mesh position={[0, 0, 0.049]} material={materials.steel}>
          <torusGeometry args={[0.129, 0.0044, 14, 64]} />
        </mesh>
      </group>

      {/* Right-Side Flush 3.5mm Stainless Headphone Jack Bezel */}
      <group position={[DECK_W / 2, 0.14, -0.35]}>
        <mesh
          position={[0.001, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.steel}
          castShadow
        >
          <cylinderGeometry args={[0.025, 0.025, 0.006, 24]} />
        </mesh>
        <mesh
          position={[0.0042, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.darkAnodized}
        >
          <cylinderGeometry args={[0.014, 0.014, 0.003, 20]} />
        </mesh>
      </group>

      {/* Optional earphone cable stub (hidden by default so focus stays 100% on hero deck craft) */}
      {showEarphones ? (
        <mesh geometry={geoms.mainCable} material={materials.cableWhite} castShadow />
      ) : null}
    </group>
  );
}
