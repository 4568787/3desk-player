import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  AudioFrame,
  StageLightingPreset,
  StageTrackEntry,
} from '../types/audio';
import {
  renderBookletFrontTexture,
  renderBookletInnerTexture,
  renderDiscLabelTexture,
  renderHypeStickerTexture,
  renderRearBackCoverTexture,
  renderRearInsideTrayTexture,
  renderSlabChamferPlateTexture,
  renderSpineStripTexture,
} from './acrylicTextures';
import {
  createDiscLabelMaterial,
  createLaserDiscMaterial,
} from './LaserDiscMaterial';
import {
  applyBoxProjectionUVs,
  createBeadBlastedAluminumTextures,
  createPaperFiberTextures,
  createRoundedRectShape,
} from './microTextures';
import { useStageHover } from './pointerCursor';

// IEC 60908 Standard CD & Jewel Case Dimensions (1.000 unit = 100.0 mm, D = 0.104)
const W = 1.42;
const H = 1.25;
const CD_R = 0.6;
const CD_HOLE_R = 0.075;
const CD_LABEL_IN = 0.225;
const CD_LABEL_OUT = 0.58;
const DISC_CX = 0.068;

// Hinge geometry & swing
const HINGE_PIVOT_X = -0.658;
const HINGE_PIVOT_Z = 0.028;
const HINGE_Y = H * 0.5 - 0.048; // 0.577
const LID_OPEN_ANGLE = -2.32; // -133° cleanly reveals inner booklet page

// Booklet dimensions (120.0 × 120.0 × 0.8 mm)
const BOOKLET_SIZE = 1.2;
const BOOKLET_CENTER_X = 0.032; // x ∈ [-0.568, +0.632]
const BOOKLET_LID_X = BOOKLET_CENTER_X - HINGE_PIVOT_X; // +0.690

// Lid pane center relative to hinge pivot
const LID_PANE_LID_X = -HINGE_PIVOT_X; // +0.658

// Tabletop stand kinematics (both stands flush at local y = 0.000, mounted at world y = -0.322!)
const DUO_RAKE = -0.244; // -14°
const DUO_BASE_Y = 0.622;
const CASE_RAKE = -0.157; // -9°
const CASE_BASE_Y = 0.63;
const CASE_SLOT_OFFSET_Z = -0.098; // centers tilted case bottom dead-center inside slab groove

const PROGRESS_TRACK_W = 1.4;
const PROGRESS_TRACK_D = 0.014;
const PROGRESS_TRACK_Z = 0.165;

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
  /** Render sleek 5.8 mm Swiss drafting slab (CASE mode) vs twin 16 mm easel clips (DUO mode). */
  standalonePedestal?: boolean;
  /** Show CD inside jewel case (false in DUO mode when loaded in the player deck). */
  discInCase?: boolean;
  /** Optional subtle archival barcode sticker on top-right outer lid glass. */
  showArchivalSticker?: boolean;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  onToggleCaseOpen?: () => void;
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
 * Normalizes a BufferGeometry for safe mergeGeometries() combining (non-indexed, position + normal only).
 */
function prepMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') {
      g.deleteAttribute(key);
    }
  }
  raw.dispose();
  return g;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map(prepMerge);
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('Failed to merge static jewel case geometries');
  }
  merged.computeVertexNormals();
  return merged;
}

function createHalfMoonShape(halfWidth: number, protrusion: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfWidth, 0);
  s.absellipse(0, 0, halfWidth, protrusion, Math.PI, Math.PI * 2, false, 0);
  s.closePath();
  return s;
}

/**
 * Production-grade IEC 60908 Standard CD Jewel Case (GPPS IOR 1.59):
 * - Single-pass transmission safe for Three.js r188: ONLY outer front lid pane, outer rear plate,
 *   and outer side/top/bottom glazing edges use `gppsClear` (`transmission: 0.96`).
 * - ALL interior molded clear polystyrene parts use `gppsMolded` (`transparent: false`,
 *   `transmission: 0`, `ior: 1.59`, `clearcoat: 1.0`, crisp cool crystal tint).
 * - ZERO direct silkscreen text on outer plastic lid! Real 120×120×0.8 mm opaque matte paper
 *   booklet inside lid behind 4 half-moon D-shaped retention tabs + left vertical stop rib.
 * - 4-face folded paper U-card rear inlay (`-Z` back cover, `+Z` inside tray art with spine return
 *   strip behind 18 prism ribs, `-X` & `+X` side-facing spines).
 * - Seated two-sided CD (`Label Side UP +Z`, `Rainbow Data Side DOWN -Z`).
 * - Zero-trophy grounded stands flush at local `y = 0.000` (world `y = -0.322`).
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
  showArchivalSticker = true,
  position = [0, -0.322, 0],
  rotation = [0, 0, 0],
  scale = 1,
  onToggleCaseOpen,
}: AcrylicCaseAssemblyProps) {
  const caseRootRef = useRef<THREE.Group | null>(null);
  const lidPivotRef = useRef<THREE.Group | null>(null);
  const discGroupRef = useRef<THREE.Group | null>(null);
  const discSpinRef = useRef<THREE.Group | null>(null);
  const progressFillRef = useRef<THREE.Mesh | null>(null);

  const stageHover = useStageHover();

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
        .slice(0, 20)
        .map(
          (t) =>
            `${t.id}:${t.title}:${t.duration ?? ''}:${t.isCurrent ? '1' : '0'}`,
        )
        .join('|'),
    [tracks],
  );

  // Shared tactile micro-grain maps
  const aluMicro = useMemo(() => createBeadBlastedAluminumTextures(), []);
  const paperFiber = useMemo(() => createPaperFiberTextures(), []);
  useEffect(
    () => () => {
      aluMicro.dispose();
      paperFiber.dispose();
    },
    [aluMicro, paperFiber],
  );

  // Build crisp beveled CAD geometries + merge repeated static parts to stay lean (< 30 draw calls)
  const geoms = useMemo(() => {
    const lidBevel = 0.0018;
    // 1. Front GPPS Lid outer pane (1.420 × 1.250 × 0.015, crisp 1.5 mm corner radius)
    const lidPaneShape = createRoundedRectShape(
      W - lidBevel * 2,
      H - lidBevel * 2,
      0.015,
    );
    const lidPane = new THREE.ExtrudeGeometry(lidPaneShape, {
      depth: 0.015 - lidBevel * 2,
      bevelEnabled: true,
      bevelThickness: lidBevel,
      bevelSize: lidBevel,
      bevelSegments: 2,
      curveSegments: 8,
    });
    lidPane.translate(0, 0, -(0.015 - lidBevel * 2) * 0.5);

    // 2. Rear GPPS outer shell plate (1.420 × 1.250 × 0.013, crisp 1.5 mm corner radius)
    const rearPaneShape = createRoundedRectShape(
      W - lidBevel * 2,
      H - lidBevel * 2,
      0.015,
    );
    const rearPane = new THREE.ExtrudeGeometry(rearPaneShape, {
      depth: 0.013 - lidBevel * 2,
      bevelEnabled: true,
      bevelThickness: lidBevel,
      bevelSize: lidBevel,
      bevelSegments: 2,
      curveSegments: 8,
    });
    rearPane.translate(0, 0, -(0.013 - lidBevel * 2) * 0.5);

    // 3. Clear molded disc tray deck with circular well hole (r = 0.602 at DISC_CX = +0.068)
    // Open circular well keeps renderRearInsideTrayTexture 100% razor-sharp!
    const trayShape = new THREE.Shape();
    const tx0 = -0.574;
    const tx1 = 0.696;
    const ty0 = -0.608;
    const ty1 = 0.608;
    trayShape.moveTo(tx0, ty0);
    trayShape.lineTo(tx1, ty0);
    trayShape.lineTo(tx1, ty1);
    trayShape.lineTo(tx0, ty1);
    trayShape.closePath();

    const wellHole = new THREE.Path();
    wellHole.absarc(DISC_CX, 0, 0.602, 0, Math.PI * 2, true);
    trayShape.holes.push(wellHole);

    const trayFrame = new THREE.ExtrudeGeometry(trayShape, {
      depth: 0.032, // z ∈ [-0.029, +0.003] when translated
      bevelEnabled: true,
      bevelThickness: 0.0012,
      bevelSize: 0.0012,
      bevelSegments: 1,
      curveSegments: 64,
    });
    trayFrame.translate(0, 0, -0.029);
    trayFrame.computeVertexNormals();

    // 4. Merged Rear Base static GPPS molded details:
    //    18 curved spine prism ribs + 4 corner diagonal grip ribs + well rim torus +
    //    12-petal molded PS rosette hub + tray hinge brackets + snap clasps + divider flange
    const baseMoldedParts: THREE.BufferGeometry[] = [];

    // 18 curved spine prism ribs along left rail (x = -0.644, pitch 0.0653, sleek gaps show spine strip!)
    // thetaStart=-PI/2..PI puts curved dome toward +Z viewer; rotateZ(PI/2) aligns length along X.
    for (let i = 0; i < 18; i += 1) {
      const ry = -0.555 + (i * 1.11) / 17;
      const rib = new THREE.CylinderGeometry(0.0044, 0.0044, 0.114, 8, 1, false, -Math.PI * 0.5, Math.PI);
      rib.rotateZ(Math.PI * 0.5);
      rib.translate(-0.644, ry, 0.015);
      baseMoldedParts.push(rib);
    }

    // Inner vertical spine divider flange separating ribbed spine from disc bay
    const divider = new THREE.BoxGeometry(0.008, 1.224, 0.056);
    divider.translate(-0.578, 0, -0.004);
    baseMoldedParts.push(divider);

    // Subtle circular tray well rim bezel
    const wellRim = new THREE.TorusGeometry(0.602, 0.0055, 10, 84);
    wellRim.translate(DISC_CX, 0, 0.002);
    baseMoldedParts.push(wellRim);

    // 4 diagonal corner molded grip rib clusters (strictly outside r = 0.602 well!)
    const corners: Array<[number, number, number]> = [
      [-0.505, 0.515, -Math.PI * 0.25],
      [-0.505, -0.515, Math.PI * 0.25],
      [0.625, 0.515, Math.PI * 0.25],
      [0.625, -0.515, -Math.PI * 0.25],
    ];
    for (const [cx, cy, ang] of corners) {
      for (let k = 0; k < 4; k += 1) {
        const offset = (k - 1.5) * 0.022;
        const grip = new THREE.BoxGeometry(0.088 - Math.abs(k - 1.5) * 0.012, 0.0042, 0.006);
        grip.translate(0, offset, 0);
        grip.rotateZ(ang);
        grip.translate(cx, cy, 0.005);
        baseMoldedParts.push(grip);
      }
    }

    // 12-petal molded PS center rosette clamping hub (NO fake chrome!)
    const hubBoss = new THREE.CylinderGeometry(0.072, 0.074, 0.012, 32);
    hubBoss.rotateX(Math.PI * 0.5);
    hubBoss.translate(DISC_CX, 0, -0.024);
    baseMoldedParts.push(hubBoss);

    const hubRing = new THREE.TorusGeometry(0.073, 0.0075, 10, 42);
    hubRing.translate(DISC_CX, 0, -0.003);
    baseMoldedParts.push(hubRing);

    const dimpleRing = new THREE.TorusGeometry(0.042, 0.0032, 8, 32);
    dimpleRing.translate(DISC_CX, 0, -0.015);
    baseMoldedParts.push(dimpleRing);

    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const petal = new THREE.BoxGeometry(0.012, 0.024, 0.032);
      petal.translate(0, 0.06, -0.01);
      petal.rotateZ(a - Math.PI * 0.5);
      petal.translate(DISC_CX, 0, 0);
      baseMoldedParts.push(petal);
    }

    // Molded clear PS hinge brackets on rear tray top-left & bottom-left (NO chrome!)
    for (const hy of [HINGE_Y, -HINGE_Y]) {
      const earTop = new THREE.BoxGeometry(0.056, 0.012, 0.046);
      earTop.translate(HINGE_PIVOT_X, hy + 0.026, HINGE_PIVOT_Z - 0.008);
      baseMoldedParts.push(earTop);

      const earBot = new THREE.BoxGeometry(0.056, 0.012, 0.046);
      earBot.translate(HINGE_PIVOT_X, hy - 0.026, HINGE_PIVOT_Z - 0.008);
      baseMoldedParts.push(earBot);

      const socketTop = new THREE.CylinderGeometry(0.011, 0.011, 0.012, 16);
      socketTop.translate(HINGE_PIVOT_X, hy + 0.022, HINGE_PIVOT_Z);
      baseMoldedParts.push(socketTop);

      const socketBot = new THREE.CylinderGeometry(0.011, 0.011, 0.012, 16);
      socketBot.translate(HINGE_PIVOT_X, hy - 0.022, HINGE_PIVOT_Z);
      baseMoldedParts.push(socketBot);
    }

    // Right-edge snap detent clasp nibs & semicircular thumb notch lip
    for (const ly of [0.26, -0.26]) {
      const latch = new THREE.BoxGeometry(0.008, 0.04, 0.014);
      latch.translate(0.701, ly, 0.015);
      baseMoldedParts.push(latch);
    }
    const thumbArc = new THREE.TorusGeometry(0.052, 0.0036, 8, 24, Math.PI);
    thumbArc.rotateY(Math.PI * 0.5);
    thumbArc.translate(0.698, 0, 0.015);
    baseMoldedParts.push(thumbArc);

    const baseMoldedMerged = safeMerge(baseMoldedParts);

    // 5. Merged Front Lid static GPPS molded details (lid-local space relative to hinge pivot!):
    //    4 authentic half-moon D-shaped retention tabs + root gussets + left stop rib +
    //    interlock top/bottom/right lip flanges + molded PS hinge pins + snap detents
    const lidMoldedParts: THREE.BufferGeometry[] = [];

    // 4 Half-Moon D-shaped booklet retention tabs at case-local x = -0.268 / +0.332
    const tabXs = [-0.268 - HINGE_PIVOT_X, 0.332 - HINGE_PIVOT_X]; // +0.390, +0.990
    const halfMoonTopShape = createHalfMoonShape(0.044, 0.032);
    for (const tx of tabXs) {
      // Top tab (flat chord at y = +0.606 curving downward over paper margin)
      const topLobe = new THREE.ExtrudeGeometry(halfMoonTopShape, {
        depth: 0.0048,
        bevelEnabled: false,
        curveSegments: 16,
      });
      topLobe.translate(tx, 0.606, -0.006);
      lidMoldedParts.push(topLobe);

      // Root gusset connecting top tab cleanly to lid inner face
      const topGusset = new THREE.BoxGeometry(0.088, 0.008, 0.0095);
      topGusset.translate(tx, 0.604, 0.0038);
      lidMoldedParts.push(topGusset);

      // Bottom tab (mirrored upward)
      const botLobe = new THREE.ExtrudeGeometry(halfMoonTopShape, {
        depth: 0.0048,
        bevelEnabled: false,
        curveSegments: 16,
      });
      botLobe.rotateZ(Math.PI);
      botLobe.translate(tx, -0.606, -0.006);
      lidMoldedParts.push(botLobe);

      const botGusset = new THREE.BoxGeometry(0.088, 0.008, 0.0095);
      botGusset.translate(tx, -0.604, 0.0038);
      lidMoldedParts.push(botGusset);
    }

    // Left vertical booklet stop rib (case-local x = -0.573 → lid-local x = +0.085)
    const stopRib = new THREE.BoxGeometry(0.005, 1.196, 0.013);
    stopRib.translate(-0.573 - HINGE_PIVOT_X, 0, 0.0025);
    lidMoldedParts.push(stopRib);

    // Top, bottom & right stepped interlock lip flanges
    const topLip = new THREE.BoxGeometry(1.368, 0.018, 0.023);
    topLip.translate(1.368 * 0.5, 0.616, -0.0025);
    lidMoldedParts.push(topLip);

    const botLip = new THREE.BoxGeometry(1.368, 0.018, 0.023);
    botLip.translate(1.368 * 0.5, -0.616, -0.0025);
    lidMoldedParts.push(botLip);

    const rightLip = new THREE.BoxGeometry(0.014, 1.196, 0.023);
    rightLip.translate(0.703 - HINGE_PIVOT_X, 0, -0.0025);
    lidMoldedParts.push(rightLip);

    // 2 right-edge snap detent bead wedges
    for (const ly of [0.26, -0.26]) {
      const detent = new THREE.BoxGeometry(0.006, 0.038, 0.012);
      detent.translate(0.692 - HINGE_PIVOT_X, ly, -0.008);
      lidMoldedParts.push(detent);
    }

    // Molded clear PS pin-and-socket hinge knuckles + pins (NO fake chrome!)
    for (const hy of [HINGE_Y, -HINGE_Y]) {
      const knuckle = new THREE.CylinderGeometry(0.011, 0.011, 0.034, 16);
      knuckle.translate(0, hy, 0);
      lidMoldedParts.push(knuckle);

      const pin = new THREE.CylinderGeometry(0.0055, 0.0055, 0.068, 12);
      pin.translate(0, hy, 0);
      lidMoldedParts.push(pin);

      const arm = new THREE.BoxGeometry(0.042, 0.028, 0.012);
      arm.translate(0.021, hy, 0.006);
      lidMoldedParts.push(arm);
    }

    const lidMoldedMerged = safeMerge(lidMoldedParts);

    // 6. Twin whisper-thin 16 mm folded anodized aluminum easel clips (DUO mode, flush y = 0.000!)
    // Profile coordinates: sx = world Z, sy = world Y (rotated -Math.PI/2 around Y!).
    const easelShape = new THREE.Shape();
    easelShape.moveTo(-0.078, 0.0); // Rear foot bottom
    easelShape.lineTo(0.222, 0.0); // Front foot bottom
    easelShape.lineTo(0.222, 0.06); // Front retaining lip top outer (6.0 mm)
    easelShape.lineTo(0.204, 0.06); // Front retaining lip top inner (1.8 mm wall)
    easelShape.lineTo(0.204, 0.022); // Inner front cradle wall
    easelShape.lineTo(0.103, 0.003); // Inner low pocket floor cradling tilted case edge!
    easelShape.lineTo(0.041, 0.24); // Rear kickstand leg top (24.0 mm, matches -14° rake!)
    easelShape.lineTo(0.023, 0.236); // Rear leg back corner (1.8 mm wall)
    easelShape.lineTo(0.081, 0.018); // Meet rear stabilizing base foot
    easelShape.lineTo(-0.078, 0.018); // Rear foot top
    easelShape.closePath();

    const easelClip = new THREE.ExtrudeGeometry(easelShape, {
      depth: 0.16, // 16.0 mm wide clip!
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0018,
      bevelSegments: 2,
      curveSegments: 8,
    });
    easelClip.translate(0, 0, -0.08);
    easelClip.rotateY(-Math.PI * 0.5);
    // Keep bottom strictly flush at y = 0.000
    easelClip.computeBoundingBox();
    if (easelClip.boundingBox) {
      easelClip.translate(0, -easelClip.boundingBox.min.y, 0);
    }
    applyBoxProjectionUVs(easelClip, 2.5);

    // 7. Ultra-sleek 164 × 46 × 5.8 mm Swiss Architectural Drafting Slab (CASE mode, flush y = 0.000!)
    const slabBevel = 0.003;
    const slabShape = createRoundedRectShape(
      1.64 - slabBevel * 2,
      0.46 - slabBevel * 2,
      0.025,
    );
    const slabBody = new THREE.ExtrudeGeometry(slabShape, {
      depth: 0.0565 - slabBevel * 2, // + 0.0015 corner silicone pads = 0.058 exact total height!
      bevelEnabled: true,
      bevelThickness: slabBevel,
      bevelSize: slabBevel,
      bevelSegments: 2,
      curveSegments: 14,
    });
    slabBody.rotateX(-Math.PI * 0.5);
    slabBody.computeBoundingBox();
    if (slabBody.boundingBox) {
      slabBody.translate(0, 0.0015 - slabBody.boundingBox.min.y, 0);
    }
    applyBoxProjectionUVs(slabBody, 2.2);

    return {
      lidPane,
      rearPane,
      trayFrame,
      baseMoldedMerged,
      lidMoldedMerged,
      easelClip,
      slabBody,
      dispose: () => {
        lidPane.dispose();
        rearPane.dispose();
        trayFrame.dispose();
        baseMoldedMerged.dispose();
        lidMoldedMerged.dispose();
        easelClip.dispose();
        slabBody.dispose();
      },
    };
  }, []);

  useEffect(() => () => geoms.dispose(), [geoms]);

  const materials = useMemo(() => {
    // 1. Crystal-clear outer GPPS glazing (ultra-low roughness 0.003 samples LOD 0 of full-res RT!)
    const gppsClear = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.003,
      transmission: 0.96,
      ior: 1.59,
      thickness: 0.008,
      reflectivity: 0.96,
      clearcoat: 1.0,
      clearcoatRoughness: 0.006,
      envMapIntensity: 1.88,
      transparent: false,
      attenuationColor: new THREE.Color(0xe6ecf6),
      attenuationDistance: 4.5,
    });

    // 2. Interior molded clear GPPS parts (transparent: false, transmission: 0 for single-pass safety!)
    // Crisp cool crystal tint ensures the 12-petal rosette & spine ribs read as clear molded PS, never milky white.
    const gppsMolded = new THREE.MeshPhysicalMaterial({
      color: 0x9aa6bc,
      metalness: 0.14,
      roughness: 0.06,
      transmission: 0.0,
      ior: 1.59,
      reflectivity: 0.98,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.15,
      transparent: false,
    });

    // 3. Uncoated matte paper materials (transparent: false, emissiveIntensity: 0 in ALL presets!)
    const makePaperMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.0,
        roughness: 1.0,
        roughnessMap: paperFiber.roughnessMap,
        normalMap: paperFiber.normalMap,
        normalScale: new THREE.Vector2(0.14, 0.14),
        emissiveIntensity: 0,
        envMapIntensity: 0.36,
        transparent: false,
      });

    const bookletFrontMat = makePaperMat();
    const bookletInnerMat = makePaperMat();
    const stickerMat = makePaperMat();
    const rearBackMat = makePaperMat();
    const rearInsideMat = makePaperMat();
    const spineStripMat = makePaperMat();

    // Warm uncoated cream paper stack edges for 0.8 mm folded booklet
    const paperEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xeceae0,
      metalness: 0.0,
      roughness: 0.94,
      emissiveIntensity: 0,
      envMapIntensity: 0.28,
      transparent: false,
    });

    // 4. Two-sided CD materials (BOTH FrontSide + transparent: false!)
    const placeholderTex = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 0]),
      1,
      1,
      THREE.RGBAFormat,
    );
    placeholderTex.needsUpdate = true;

    const discLabel = createDiscLabelMaterial(placeholderTex);
    const discData = createLaserDiscMaterial();

    // Opaque glassy iridescent polycarbonate CD edge rim & stacking ridge
    const discPolyEdge = new THREE.MeshPhysicalMaterial({
      color: 0xbcd0e8,
      metalness: 0.18,
      roughness: 0.06,
      ior: 1.58,
      iridescence: 0.92,
      iridescenceIOR: 1.42,
      iridescenceThicknessMinimum: 180,
      iridescenceThicknessMaximum: 540,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.0,
      transparent: false,
    });

    // Clear polycarbonate inner clamping annulus (r 0.075..0.225): reveals 12-petal molded PS rosette cleanly!
    const discClearHub = new THREE.MeshPhysicalMaterial({
      color: 0xe4eef8,
      metalness: 0.04,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 0.95,
      envMapIntensity: 1.85,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // 5. Grounded stand finishes (twin aluminum easel clips / 5.8 mm Swiss drafting slab)
    const standBody = new THREE.MeshStandardMaterial({
      color: 0xeeefe4,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: aluMicro.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: aluMicro.roughnessMapMatte,
      envMapIntensity: 0.62,
    });

    const standAccentBand = new THREE.MeshStandardMaterial({
      color: 0x554777,
      metalness: 0.48,
      roughness: 0.42,
      envMapIntensity: 0.9,
    });

    const grooveLiner = new THREE.MeshStandardMaterial({
      color: 0x1d1f26,
      metalness: 0.0,
      roughness: 0.92,
      envMapIntensity: 0.25,
    });

    const siliconePad = new THREE.MeshStandardMaterial({
      color: 0x1a1c22,
      metalness: 0.0,
      roughness: 0.94,
      envMapIntensity: 0.2,
    });

    const progressTrack = new THREE.MeshStandardMaterial({
      color: 0xcbd0c0,
      metalness: 0.1,
      roughness: 0.62,
      envMapIntensity: 0.45,
    });

    const progressFill = new THREE.MeshStandardMaterial({
      color: 0x554777,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      metalness: 0.2,
      roughness: 0.38,
    });

    const chamferPlateMat = new THREE.MeshStandardMaterial({
      metalness: 0.22,
      roughness: 0.56,
      envMapIntensity: 0.55,
    });

    return {
      gppsClear,
      gppsMolded,
      bookletFrontMat,
      bookletInnerMat,
      stickerMat,
      rearBackMat,
      rearInsideMat,
      spineStripMat,
      paperEdgeMat,
      discLabel,
      discData,
      discPolyEdge,
      discClearHub,
      standBody,
      standAccentBand,
      grooveLiner,
      siliconePad,
      progressTrack,
      progressFill,
      chamferPlateMat,
      placeholderTex,
    };
  }, [aluMicro, paperFiber]);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  // Dynamic opaque physical paper textures (booklet, U-card inlay, spine, optional hype sticker)
  useEffect(() => {
    const printData = {
      trackTitle,
      trackArtist,
      trackAlbum,
      trackYear,
      trackBadge,
      tracks,
      coverImage,
      lightBackdrop: true, // Physical paper stays consistent regardless of room lights!
    };

    const frontTex = renderBookletFrontTexture(printData);
    const innerTex = renderBookletInnerTexture(printData);
    const stickerTex = renderHypeStickerTexture(printData);
    const backTex = renderRearBackCoverTexture(printData);
    const insideTex = renderRearInsideTrayTexture(printData);
    const spineTex = renderSpineStripTexture(printData);

    materials.bookletFrontMat.map = frontTex;
    materials.bookletFrontMat.needsUpdate = true;

    materials.bookletInnerMat.map = innerTex;
    materials.bookletInnerMat.needsUpdate = true;

    materials.stickerMat.map = stickerTex;
    materials.stickerMat.needsUpdate = true;

    materials.rearBackMat.map = backTex;
    materials.rearBackMat.needsUpdate = true;

    materials.rearInsideMat.map = insideTex;
    materials.rearInsideMat.needsUpdate = true;

    materials.spineStripMat.map = spineTex;
    materials.spineStripMat.needsUpdate = true;

    return () => {
      if (materials.bookletFrontMat.map === frontTex) materials.bookletFrontMat.map = null;
      if (materials.bookletInnerMat.map === innerTex) materials.bookletInnerMat.map = null;
      if (materials.stickerMat.map === stickerTex) materials.stickerMat.map = null;
      if (materials.rearBackMat.map === backTex) materials.rearBackMat.map = null;
      if (materials.rearInsideMat.map === insideTex) materials.rearInsideMat.map = null;
      if (materials.spineStripMat.map === spineTex) materials.spineStripMat.map = null;
      frontTex.dispose();
      innerTex.dispose();
      stickerTex.dispose();
      backTex.dispose();
      insideTex.dispose();
      spineTex.dispose();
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

  // Skip generating disc label texture when discInCase === false (saves CPU/VRAM in DUO mode!)
  useEffect(() => {
    if (!discInCase) {
      materials.discLabel.uniforms.uPrintTex.value = materials.placeholderTex;
      return;
    }

    const labelTex = renderDiscLabelTexture({
      trackTitle,
      trackArtist,
      trackAlbum,
      trackYear,
      trackBadge,
      tracks,
      coverImage,
      lightBackdrop: true,
    });
    materials.discLabel.uniforms.uPrintTex.value = labelTex;

    return () => {
      if (materials.discLabel.uniforms.uPrintTex.value === labelTex) {
        materials.discLabel.uniforms.uPrintTex.value = materials.placeholderTex;
      }
      labelTex.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    materials,
    discInCase,
    trackTitle,
    trackArtist,
    trackAlbum,
    trackYear,
    trackBadge,
    trackSignature,
    coverImage,
  ]);

  // Integrated laser-etched front chamfer strip on 5.8 mm Swiss drafting slab
  useEffect(() => {
    if (!standalonePedestal) return;
    const plateTex = renderSlabChamferPlateTexture(
      trackTitle,
      trackArtist,
      trackBadge,
      lightingPreset === 'daylight',
    );
    materials.chamferPlateMat.map = plateTex;
    materials.chamferPlateMat.needsUpdate = true;
    return () => {
      if (materials.chamferPlateMat.map === plateTex) {
        materials.chamferPlateMat.map = null;
      }
      plateTex.dispose();
    };
  }, [
    materials,
    standalonePedestal,
    trackTitle,
    trackArtist,
    trackBadge,
    lightingPreset,
  ]);

  // Update ONLY studio lighting response on polymer optics & stands — NEVER invert paper colors!
  useEffect(() => {
    materials.discData.uniforms.uEnvMode.value =
      lightingPreset === 'twilight'
        ? 0
        : lightingPreset === 'daylight'
          ? 1
          : 2;
    materials.discData.uniforms.uLaser.value = laserIntensity;

    const isDay = lightingPreset === 'daylight';
    const isTwilight = lightingPreset === 'twilight';

    if (isDay) {
      materials.gppsClear.color.setHex(0xffffff);
      materials.gppsClear.attenuationColor.setHex(0xf2f6fc);
      materials.gppsClear.attenuationDistance = 8.5;
      materials.gppsClear.envMapIntensity = 1.72;

      materials.gppsMolded.color.setHex(0x9aa6bc);
      materials.gppsMolded.envMapIntensity = 2.15;

      materials.bookletFrontMat.envMapIntensity = 0.36;
      materials.bookletInnerMat.envMapIntensity = 0.36;
      materials.rearBackMat.envMapIntensity = 0.36;
      materials.rearInsideMat.envMapIntensity = 0.36;
      materials.spineStripMat.envMapIntensity = 0.36;
      materials.stickerMat.envMapIntensity = 0.36;

      if (standalonePedestal) {
        // Warm drafting stoneware slab + plum hairline band
        materials.standBody.color.setHex(0xeeefe4);
        materials.standBody.metalness = 0.0;
        materials.standBody.roughnessMap = aluMicro.roughnessMapMatte;
        materials.standBody.envMapIntensity = 0.6;
        materials.standAccentBand.color.setHex(0x554777);
      } else {
        // Brushed raw silver-aluminum easel clips
        materials.standBody.color.setHex(0xd8d6cf);
        materials.standBody.metalness = 0.86;
        materials.standBody.roughnessMap = aluMicro.roughnessMapAnodized;
        materials.standBody.envMapIntensity = 1.08;
      }

      materials.progressTrack.color.setHex(0xcbd0c0);
      materials.progressFill.color.setHex(0x554777);
      materials.progressFill.emissive.setHex(0x000000);
      materials.progressFill.emissiveIntensity = 0;
    } else {
      materials.gppsClear.color.setHex(0xffffff);
      materials.gppsClear.attenuationColor.setHex(0xf2f6ff);
      materials.gppsClear.attenuationDistance = 8.5;
      materials.gppsClear.envMapIntensity = 1.92;

      materials.gppsMolded.color.setHex(isTwilight ? 0x9eb0ca : 0xa8b6d0);
      materials.gppsMolded.envMapIntensity = 2.15;

      materials.bookletFrontMat.envMapIntensity = 0.42;
      materials.bookletInnerMat.envMapIntensity = 0.42;
      materials.rearBackMat.envMapIntensity = 0.42;
      materials.rearInsideMat.envMapIntensity = 0.42;
      materials.spineStripMat.envMapIntensity = 0.42;
      materials.stickerMat.envMapIntensity = 0.42;

      if (standalonePedestal) {
        // Bead-blasted anodized slate slab + #F0F9C3 hairline
        materials.standBody.color.setHex(0x1b202e);
        materials.standBody.metalness = 0.86;
        materials.standBody.roughnessMap = aluMicro.roughnessMapAnodized;
        materials.standBody.envMapIntensity = 1.08;
        materials.standAccentBand.color.setHex(0xf0f9c3);
      } else {
        // Deep satin gunmetal easel clips
        materials.standBody.color.setHex(0x2d3240);
        materials.standBody.metalness = 0.88;
        materials.standBody.roughnessMap = aluMicro.roughnessMapAnodized;
        materials.standBody.envMapIntensity = 1.12;
      }

      materials.progressTrack.color.setHex(0x343b4d);
      materials.progressFill.color.setHex(0xf0f9c3);
      materials.progressFill.emissive.setHex(0xd8e89e);
      materials.progressFill.emissiveIntensity = isTwilight ? 0.55 : 0.72;
    }

    // Physical paper NEVER emits glow in ANY preset!
    materials.bookletFrontMat.emissiveIntensity = 0;
    materials.bookletInnerMat.emissiveIntensity = 0;
    materials.rearBackMat.emissiveIntensity = 0;
    materials.rearInsideMat.emissiveIntensity = 0;
    materials.spineStripMat.emissiveIntensity = 0;
    materials.stickerMat.emissiveIntensity = 0;
    materials.paperEdgeMat.emissiveIntensity = 0;

    materials.standBody.needsUpdate = true;
    materials.gppsClear.needsUpdate = true;
    materials.gppsMolded.needsUpdate = true;
  }, [materials, aluMicro, lightingPreset, laserIntensity, standalonePedestal]);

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

    const lidGoal = caseOpen || (discInCase && discEjected) ? LID_OPEN_ANGLE : 0;
    a.lidAngle = THREE.MathUtils.lerp(a.lidAngle, lidGoal, k);
    if (lidPivotRef.current) {
      lidPivotRef.current.rotation.y = a.lidAngle;
    }

    const ejectGoal = discInCase && discEjected ? 1 : 0;
    a.eject = THREE.MathUtils.lerp(a.eject, ejectGoal, k);
    if (discGroupRef.current) {
      discGroupRef.current.position.z = -0.017 + a.eject * 0.44;
      discGroupRef.current.position.y = a.eject * 0.08;
      discGroupRef.current.rotation.y = a.eject * 0.18;
    }

    const levGoal = standalonePedestal && levitate ? 1 : 0;
    a.lev = THREE.MathUtils.lerp(a.lev, levGoal, k);
    const t = a.elapsed;
    const hoverBob = a.lev * Math.sin(t * 1.9) * 0.024;
    const baseY = standalonePedestal ? CASE_BASE_Y : DUO_BASE_Y;
    const baseRake = standalonePedestal ? CASE_RAKE : DUO_RAKE;
    const baseZ = standalonePedestal ? CASE_SLOT_OFFSET_Z : 0;

    if (caseRootRef.current) {
      caseRootRef.current.position.y = baseY + a.lev * 0.16 + hoverBob;
      caseRootRef.current.position.z = THREE.MathUtils.lerp(baseZ, 0, a.lev);
      caseRootRef.current.rotation.x =
        baseRake + a.lev * 0.042 * Math.cos(t * 1.3);
      caseRootRef.current.rotation.z = a.lev * 0.02 * Math.sin(t * 1.1);
    }

    const targetVel = isPlaying && discInCase ? 1.35 + a.energy * 0.45 : 0.0;
    a.spinVel = THREE.MathUtils.lerp(
      a.spinVel,
      targetVel,
      1 - Math.exp(-3.8 * dt),
    );
    a.spin -= dt * a.spinVel;

    if (discSpinRef.current) {
      discSpinRef.current.rotation.z = a.spin;
    }

    // Update inlaid linear progress hairline on 5.8 mm drafting slab
    if (progressFillRef.current) {
      const p = THREE.MathUtils.clamp(a.progress, 0, 1);
      progressFillRef.current.visible = p > 0.002;
      progressFillRef.current.scale.x = Math.max(0.0001, p);
      progressFillRef.current.position.x =
        -PROGRESS_TRACK_W * 0.5 + PROGRESS_TRACK_W * 0.5 * p;
    }

    materials.discData.uniforms.uEnergy.value = a.energy;
    materials.discData.uniforms.uShadowAmount.value =
      (1 - a.eject) * (1 - Math.min(1, Math.abs(a.lidAngle) * 0.65)) * 0.4;
  });

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* ── Zero-Trophy Grounded Tabletop Stands (BOTH flush at local y = 0.000!) ── */}
      {standalonePedestal ? (
        /* CASE Mode: Ultra-sleek 164 × 46 × 5.8 mm Swiss Architectural Drafting Slab */
        <group>
          <mesh
            geometry={geoms.slabBody}
            material={materials.standBody}
            castShadow
            receiveShadow
          />
          {/* 4 corner matte charcoal silicone pads (0.15 mm shadow-gap reveal flush at y = 0.000) */}
          {(
            [
              [-0.72, -0.16],
              [0.72, -0.16],
              [-0.72, 0.16],
              [0.72, 0.16],
            ] as const
          ).map(([px, pz], idx) => (
            <mesh
              key={`slab-pad-${idx}`}
              position={[px, 0.00075, pz]}
              material={materials.siliconePad}
            >
              <boxGeometry args={[0.12, 0.0015, 0.06]} />
            </mesh>
          ))}

          {/* 1.2 mm hairline accent band across slab front lip */}
          <mesh position={[0, 0.0582, 0.214]} material={materials.standAccentBand}>
            <boxGeometry args={[1.56, 0.0016, 0.006]} />
          </mesh>

          {/* Snug 1.4 mm dark recessed milled slot groove seating the jewel case cleanly */}
          <mesh
            position={[0, 0.0582, CASE_SLOT_OFFSET_Z]}
            material={materials.grooveLiner}
            receiveShadow
          >
            <boxGeometry args={[1.426, 0.0012, 0.11]} />
          </mesh>

          {/* Flush inlaid linear playback progress hairline (140 × 1.4 mm at z = +0.165, y = 0.0584) */}
          <mesh
            position={[0, 0.0584, PROGRESS_TRACK_Z]}
            material={materials.progressTrack}
          >
            <boxGeometry args={[PROGRESS_TRACK_W, 0.001, PROGRESS_TRACK_D]} />
          </mesh>
          <mesh
            ref={progressFillRef}
            position={[-PROGRESS_TRACK_W * 0.5, 0.0588, PROGRESS_TRACK_Z]}
            material={materials.progressFill}
          >
            <boxGeometry args={[PROGRESS_TRACK_W, 0.0012, PROGRESS_TRACK_D]} />
          </mesh>

          {/* Integrated laser-etched front chamfer title strip (112 × 3.8 mm) */}
          <mesh
            position={[0, 0.029, 0.2308]}
            material={materials.chamferPlateMat}
          >
            <planeGeometry args={[1.12, 0.038]} />
          </mesh>
        </group>
      ) : (
        /* DUO Mode: Twin whisper-thin 16 mm folded anodized aluminum easel clips at x = ±0.420 */
        <group>
          {([-0.42, 0.42] as const).map((ex, idx) => (
            <group key={`easel-clip-${idx}`} position={[ex, 0, 0]}>
              <mesh
                geometry={geoms.easelClip}
                material={materials.standBody}
                castShadow
                receiveShadow
              />
              {/* Thin dark silicone underside grip strip flush at y = 0.000 */}
              <mesh position={[0, 0.0006, 0.072]} material={materials.siliconePad}>
                <boxGeometry args={[0.148, 0.0012, 0.27]} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* ── IEC 60908 Standard CD Jewel Case (1.420 × 1.250 × 0.104, GPPS IOR 1.59) ── */}
      <group
        ref={caseRootRef}
        position={[
          0,
          standalonePedestal ? CASE_BASE_Y : DUO_BASE_Y,
          standalonePedestal ? CASE_SLOT_OFFSET_Z : 0,
        ]}
        rotation={[standalonePedestal ? CASE_RAKE : DUO_RAKE, 0, 0]}
      >
        {/* A. Rear Base Shell, Outer Glazing, 4-Face Folded Paper U-Card Inlay & Clear Molded Tray */}
        <group>
          {/* Outer rear GPPS shell plate (single-pass transmission glazing, z ∈ [-0.052, -0.039]) */}
          <mesh
            position={[0, 0, -0.0455]}
            geometry={geoms.rearPane}
            material={materials.gppsClear}
            castShadow
            receiveShadow
          />

          {/* Outer clear side/top/bottom rim glazing strips (single-pass over folded paper spine!) */}
          <mesh position={[-0.706, 0, -0.011]} material={materials.gppsClear}>
            <boxGeometry args={[0.008, H - 0.004, 0.066]} />
          </mesh>
          <mesh position={[0.706, 0, -0.011]} material={materials.gppsClear}>
            <boxGeometry args={[0.008, H - 0.004, 0.066]} />
          </mesh>
          <mesh position={[0, H * 0.5 - 0.005, -0.015]} material={materials.gppsClear}>
            <boxGeometry args={[W - 0.004, 0.01, 0.072]} />
          </mesh>
          <mesh position={[0, -H * 0.5 + 0.005, -0.015]} material={materials.gppsClear}>
            <boxGeometry args={[W - 0.004, 0.01, 0.072]} />
          </mesh>

          {/* 4-Face Folded Paper U-Card Inlay (150 × 118 mm unfolded, ALL transparent: false!) */}
          {/* 1. Outer Back Cover (-Z normal) */}
          <mesh
            position={[0, 0, -0.0375]}
            rotation={[0, Math.PI, 0]}
            material={materials.rearBackMat}
            receiveShadow
          >
            <planeGeometry args={[1.38, 1.18]} />
          </mesh>
          {/* 2. Inside Tray Art (+Z normal — contains left spine return strip behind 18 prism ribs!) */}
          <mesh
            position={[0, 0, -0.0345]}
            material={materials.rearInsideMat}
            receiveShadow
          >
            <planeGeometry args={[1.38, 1.18]} />
          </mesh>
          {/* 3. Left Side Spine (-X normal — HERO in DUO & CASE 3/4 views, reads bottom-to-top!) */}
          <mesh
            position={[-0.698, 0, -0.006]}
            rotation={[0, -Math.PI * 0.5, Math.PI * 0.5, 'YXZ']}
            material={materials.spineStripMat}
          >
            <planeGeometry args={[1.18, 0.064]} />
          </mesh>
          {/* 4. Right Side Spine (+X normal) */}
          <mesh
            position={[0.698, 0, -0.006]}
            rotation={[0, Math.PI * 0.5, -Math.PI * 0.5, 'YXZ']}
            material={materials.spineStripMat}
          >
            <planeGeometry args={[1.18, 0.064]} />
          </mesh>

          {/* Clear molded PS disc tray deck (perforated with r = 0.602 hole so tray art shows crisp!) */}
          <mesh
            geometry={geoms.trayFrame}
            material={materials.gppsMolded}
            castShadow
            receiveShadow
          />

          {/* Merged static molded PS details: 18 prism spine ribs, 4 corner grips,
              12-petal rosette hub, molded hinge ears, snap clasps & divider flange */}
          <mesh
            geometry={geoms.baseMoldedMerged}
            material={materials.gppsMolded}
            castShadow
            receiveShadow
          />
        </group>

        {/* B. Seated Two-Sided IEC 60908 CD (Label Side UP +Z, Data Rainbow Side DOWN -Z) */}
        {discInCase ? (
          <group ref={discGroupRef} position={[DISC_CX, 0, -0.017]}>
            <group ref={discSpinRef}>
              {/* Top Printed Silkscreen Label Annulus (+Z, r ∈ [0.225, 0.580] leaves center clear!) */}
              <mesh
                position={[0, 0, 0.006]}
                material={materials.discLabel}
                castShadow
                receiveShadow
              >
                <ringGeometry args={[CD_LABEL_IN, CD_LABEL_OUT, 128, 1]} />
              </mesh>
              {/* Bottom Rainbow Diffraction Data Annulus (-Z, r ∈ [0.225, 0.580]) */}
              <mesh
                position={[0, 0, -0.006]}
                rotation={[0, Math.PI, 0]}
                material={materials.discData}
              >
                <ringGeometry args={[CD_LABEL_IN, CD_LABEL_OUT, 128, 1]} />
              </mesh>
              {/* Outer polycarbonate rim faces (r ∈ [0.580, 0.600]) */}
              <mesh position={[0, 0, 0.006]} material={materials.discPolyEdge}>
                <ringGeometry args={[CD_LABEL_OUT, CD_R, 128, 1]} />
              </mesh>
              <mesh
                position={[0, 0, -0.006]}
                rotation={[0, Math.PI, 0]}
                material={materials.discPolyEdge}
              >
                <ringGeometry args={[CD_LABEL_OUT, CD_R, 128, 1]} />
              </mesh>
              {/* Inner label-edge wall (r = 0.225) */}
              <mesh
                rotation={[Math.PI * 0.5, 0, 0]}
                material={materials.discPolyEdge}
              >
                <cylinderGeometry args={[CD_LABEL_IN, CD_LABEL_IN, 0.012, 96, 1, true]} />
              </mesh>
              {/* Outer glassy iridescent polycarbonate rim */}
              <mesh
                rotation={[Math.PI * 0.5, 0, 0]}
                material={materials.discPolyEdge}
              >
                <cylinderGeometry args={[CD_R, CD_R, 0.012, 96, 1, true]} />
              </mesh>
              {/* Inner Ø 15 mm spindle bore rim */}
              <mesh
                rotation={[Math.PI * 0.5, 0, 0]}
                material={materials.discPolyEdge}
              >
                <cylinderGeometry args={[CD_HOLE_R, CD_HOLE_R, 0.012, 48, 1, true]} />
              </mesh>
              {/* Stacking ridges at r = 0.145 on both sides */}
              <mesh position={[0, 0, 0.0066]} material={materials.discPolyEdge}>
                <torusGeometry args={[0.145, 0.0028, 8, 64]} />
              </mesh>
              <mesh position={[0, 0, -0.0066]} material={materials.discPolyEdge}>
                <torusGeometry args={[0.145, 0.0028, 8, 64]} />
              </mesh>
              {/* Clear polycarbonate inner clamping zone (r ∈ [0.075, 0.225]) revealing 12-petal rosette */}
              <mesh position={[0, 0, 0.001]} material={materials.discClearHub}>
                <ringGeometry args={[CD_HOLE_R, CD_LABEL_IN, 96, 1]} />
              </mesh>
            </group>
          </group>
        ) : null}

        {/* C. Hinged Clear Front GPPS Lid (ZERO direct print on plastic!) + Real Paper Booklet */}
        <group
          ref={lidPivotRef}
          position={[HINGE_PIVOT_X, 0, HINGE_PIVOT_Z]}
          {...stageHover}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onToggleCaseOpen?.();
          }}
        >
          {/* Real 120 × 120 × 0.8 mm Opaque Matte Paper Booklet tucked INSIDE lid! */}
          <group position={[BOOKLET_LID_X, 0, 0.003]}>
            {/* Front Cover (+Z) */}
            <mesh
              position={[0, 0, 0.004]}
              material={materials.bookletFrontMat}
              receiveShadow
            >
              <planeGeometry args={[BOOKLET_SIZE, BOOKLET_SIZE]} />
            </mesh>
            {/* Inner Tracklist & Liner Notes Page (-Z, revealed when lid swings open!) */}
            <mesh
              position={[0, 0, -0.004]}
              rotation={[0, Math.PI, 0]}
              material={materials.bookletInnerMat}
              receiveShadow
            >
              <planeGeometry args={[BOOKLET_SIZE, BOOKLET_SIZE]} />
            </mesh>
            {/* 4-edge warm cream paper stack block (0.8 mm thick) */}
            <mesh material={materials.paperEdgeMat} castShadow>
              <boxGeometry args={[BOOKLET_SIZE - 0.002, BOOKLET_SIZE - 0.002, 0.0076]} />
            </mesh>
          </group>

          {/* Merged static molded PS lid hardware: 4 half-moon D-shaped retention tabs,
              left stop rib, interlock perimeter flanges, snap detents & clear PS hinges */}
          <mesh
            geometry={geoms.lidMoldedMerged}
            material={materials.gppsMolded}
            castShadow
            receiveShadow
          />

          {/* Outer Clear GPPS Front Lid Pane (single-pass transmission glazing, z ∈ [+0.037, +0.052]) */}
          <mesh
            position={[LID_PANE_LID_X, 0, 0.0165]}
            geometry={geoms.lidPane}
            material={materials.gppsClear}
            castShadow
          />

          {/* Optional subtle 22 × 12 × 0.08 mm opaque matte archival barcode sticker on outer top-right glass */}
          {showArchivalSticker ? (
            <mesh
              position={[0.515 - HINGE_PIVOT_X, 0.52, 0.0528 - HINGE_PIVOT_Z]}
              material={materials.stickerMat}
              castShadow
            >
              <boxGeometry args={[0.22, 0.12, 0.0008]} />
            </mesh>
          ) : null}
        </group>
      </group>
    </group>
  );
}
