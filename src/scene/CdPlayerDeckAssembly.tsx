import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type {
  AudioFrame,
  StageLightingPreset,
  StageTrackEntry,
} from '../types/audio';
import { renderDiscLabelTexture } from './acrylicTextures';
import {
  createDiscLabelMaterial,
  createLaserDiscMaterial,
} from './LaserDiscMaterial';
import {
  applyBoxProjectionUVs,
  createBeadBlastedAluminumTextures,
  createDeckSilkscreenTexture,
  createHollowRoundedRectShape,
  createPlayButtonTextures,
  createRadialBrushedKnobTextures,
  createRoundedRectShape,
  createTransportKeycapTexture,
  createWellBoreHolePath,
  createWellBoreShape,
} from './microTextures';
import { useStageHover } from './pointerCursor';

/**
 * Locked millimeter CAD dimensions for Tunicate TNC-01 (1.000 unit = 100.0 mm).
 */
export const DECK_DIM = {
  // Outer envelope (172.0 x 146.0 x 30.0 mm total stack incl. feet)
  DECK_W: 1.72,
  DECK_D: 1.46,
  DECK_R: 0.085,
  FOOT_H: 0.022,
  FOOT_X: 0.72,
  FOOT_Z: 0.59,
  Y_BASE_BOT: 0.022,
  Y_BASE_TOP: 0.056,
  Y_SEAM_BOT: 0.056,
  Y_SEAM_TOP: 0.064,
  Y_UPPER_BOT: 0.064,
  Y_DECK: 0.27,

  // Optical bay & lobed deep disc well (9.8 mm depth)
  DISC_CX: -0.17,
  DISC_CZ: 0.0,
  WELL_R: 0.62,
  WELL_BORE_R: 0.6215,
  NOTCH_R: 0.052,
  NOTCH_BORE_R: 0.0535,
  NOTCH_LOBE_OFFSET: 0.62,
  Y_WELL_FLOOR: 0.172,
  Y_SLOT_FLOOR: 0.158,
  Y_SLOT_BOT: 0.15,

  // IEC 60908 Compact Disc (120.0 mm OD, 15.0 mm center hole, 1.2 mm thick)
  DISC_R: 0.6,
  DISC_HOLE_R: 0.075,
  DISC_T: 0.012,
  DISC_CLEAR_OUT: 0.225,
  DISC_LABEL_IN: 0.225,
  DISC_LABEL_OUT: 0.58,
  STACK_RIDGE_R: 0.145,
  Y_DISC_BOT: 0.224,
  Y_DISC_MID: 0.23,
  Y_DISC_TOP: 0.236,

  // Optical pickup slot & twin-steel-rod sled (well-local relative to DISC_CX)
  SLOT_X0: 0.195,
  SLOT_X1: 0.56,
  SLOT_HW: 0.065,
  ROD_R: 0.0065,
  ROD_Z: 0.044,
  ROD_Y: 0.184,
  SCREW_R: 0.0055,
  CARRIAGE_X0: 0.235,
  CARRIAGE_TRAVEL: 0.28,
  CARRIAGE_W: 0.056,
  CARRIAGE_H: 0.028,
  CARRIAGE_D: 0.118,
  LENS_DX: 0.016,
  LENS_R: 0.008,
  Y_LENS_TOP: 0.214, // Exact 1.0 mm below disc data face Y=0.224

  // 15 mm 3-ball precision clamping spindle
  ROTOR_R: 0.175,
  PLATTER_R: 0.165,
  PAD_R0: 0.105,
  PAD_R1: 0.162,
  CHUCK_R: 0.071,
  BALL_R: 0.012,
  BALL_RADIAL: 0.0735,
  CHUCK_CAP_TOP: 0.252,

  // Left-zone framed PMMA viewing window lid (ONLY transmissive material on deck)
  LID_X0: -0.822,
  LID_X1: 0.466,
  LID_W: 1.288,
  LID_D: 1.384,
  LID_R: 0.056,
  LID_CX: -0.178,
  Y_LID_BOT: 0.274,
  Y_LID_TOP: 0.3,
  WIN_W: 1.224,
  WIN_D: 1.274,
  WIN_R: 0.042,
  WIN_T: 0.024,
  HINGE_Y: 0.274,
  HINGE_Z: -0.71,
  HINGE_XS: [-0.51, 0.16] as const,
  LID_OPEN_RAD: -0.88,

  // Eject peek choreography
  EJECT_LIFT: 0.44,
  EJECT_Z: 0.16,
  EJECT_PEEK: -0.76,
  EJECT_POSE: 0.54,

  // Control deck & fascia coordinates
  DIVIDER_X: 0.475,
  DECK_COL_CX: 0.67,
  FASCIA_MID_Y: 0.167,
  SIDE_MID_Y: 0.158,
} as const;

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
  onPrevTrack?: () => void;
  onNextTrack?: () => void;
  onStop?: () => void;
  onToggleEject?: () => void;
  onChangeVolume?: (nextVolume: number) => void;
  onToggleMute?: () => void;
}

const BASE_KEY_DIR = new THREE.Vector3(-0.48, 0.78, 0.42).normalize();
const BASE_SKY_DIR = new THREE.Vector3(0.55, 0.68, -0.46).normalize();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

const BALL_ANGLES = [
  Math.PI * 0.5, // 90°
  Math.PI * (7 / 6), // 210°
  Math.PI * (11 / 6), // 330°
] as const;

const LOUVER_ZS = [-0.514, -0.472, -0.43, -0.388, -0.346] as const;

function formatOledTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const t = Math.floor(sec);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function translatePath2D(
  src: THREE.Path,
  dx: number,
  dy: number,
  wantClockwise: boolean,
): THREE.Path {
  const rawPts = src.getPoints(48);
  const pts =
    rawPts.length > 2 &&
    rawPts[0].distanceToSquared(rawPts[rawPts.length - 1]) < 1e-10
      ? rawPts.slice(0, -1)
      : rawPts.slice();
  const translated = pts.map((p) => new THREE.Vector2(p.x + dx, p.y + dy));
  if (THREE.ShapeUtils.isClockWise(translated) !== wantClockwise) {
    translated.reverse();
  }
  const out = new THREE.Path();
  out.setFromPoints(translated);
  out.closePath();
  return out;
}

function shapeToHolePath(shape: THREE.Shape, divisions = 48): THREE.Path {
  const rawPts = shape.getPoints(divisions);
  const pts =
    rawPts.length > 2 &&
    rawPts[0].distanceToSquared(rawPts[rawPts.length - 1]) < 1e-10
      ? rawPts.slice(0, -1)
      : rawPts.slice();
  if (!THREE.ShapeUtils.isClockWise(pts)) {
    pts.reverse();
  }
  const hole = new THREE.Path();
  hole.setFromPoints(pts);
  hole.closePath();
  return hole;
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
 * Tunicate TNC-01 Production-Grade Asymmetric Two-Zone Flagship CD Player Deck.
 * - 172.0 x 146.0 x 30.0 mm total stack with real 0.8 mm recessed parting line
 * - Real 9.8 mm deep lobed cylindrical disc well + twin-rod lead-screw optical sled
 * - IEC 60908 two-sided 120 mm CD (label UP opaque, rainbow data DOWN opaque, open clear hub)
 * - Left-zone framed PMMA viewing window lid (ONLY transmissive material on the deck)
 * - Uncovered 38 mm right CNC control deck with 5 machined buttons + 5 amp louvers
 * - Recessed 1.64" amber OLED, pinhole sapphire LED, interactive CNC volume knob,
 *   3.5 mm PHONES, 24K gold 4.4 mm BAL, interactive HOLD slide switch, USB-C & OPT/LINE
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
  position = [0, -0.322, 0],
  rotation = [0, 0, 0],
  showEarphones: _showEarphones = false,
  onToggleLidOpen,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onStop,
  onToggleEject,
  onChangeVolume,
  onToggleMute,
}: CdPlayerDeckAssemblyProps) {
  const { gl, controls } = useThree();
  const hoverHandlers = useStageHover();

  const [isHoldLocked, setIsHoldLocked] = useState(false);

  const lidPivotRef = useRef<THREE.Group | null>(null);
  const discGroupRef = useRef<THREE.Group | null>(null);
  const discSpinRef = useRef<THREE.Group | null>(null);
  const laserSledRef = useRef<THREE.Group | null>(null);
  const volumeKnobRef = useRef<THREE.Group | null>(null);
  const holdNubRef = useRef<THREE.Group | null>(null);
  const playBtnRef = useRef<THREE.Mesh | null>(null);
  const prevBtnRef = useRef<THREE.Mesh | null>(null);
  const nextBtnRef = useRef<THREE.Mesh | null>(null);
  const stopBtnRef = useRef<THREE.Mesh | null>(null);
  const openBtnRef = useRef<THREE.Mesh | null>(null);

  const knobHoverRef = useRef(false);
  const knobDragRef = useRef<{
    active: boolean;
    startY: number;
    startVol: number;
    dragged: boolean;
  }>({ active: false, startY: 0, startVol: volume, dragged: false });
  const wheelTimerRef = useRef<number | null>(null);
  const latestVolumeRef = useRef(volume);
  const latestOnChangeVolumeRef = useRef(onChangeVolume);
  const latestOnToggleMuteRef = useRef(onToggleMute);
  const latestIsHoldLockedRef = useRef(isHoldLocked);

  latestVolumeRef.current = volume;
  latestOnChangeVolumeRef.current = onChangeVolume;
  latestOnToggleMuteRef.current = onToggleMute;
  latestIsHoldLockedRef.current = isHoldLocked;

  const animRef = useRef({
    lidAngle: 0,
    eject: 0,
    spin: 0,
    spinVel: 0,
    energy: 0,
    progress: 0,
    playPress: 0,
    prevPress: 0,
    nextPress: 0,
    stopPress: 0,
    openPress: 0,
    holdPos: 0,
    oledTick: 0,
  });

  const peaksRef = useRef(new Float32Array(16));
  const coverImage = useLoadedImage(coverUrl);

  // ── Shared Procedural PBR Micro-Textures & OLED Canvas ───────────────
  const micro = useMemo(() => {
    const alu = createBeadBlastedAluminumTextures();
    const knob = createRadialBrushedKnobTextures();

    // Live 512 x 148 px Amber Dot-Matrix OLED Display Canvas (matches 40.0 : 11.6 aspect)
    const oledCanvas = document.createElement('canvas');
    oledCanvas.width = 512;
    oledCanvas.height = 148;
    const oledCtx = oledCanvas.getContext('2d')!;
    const oledTex = new THREE.CanvasTexture(oledCanvas);
    oledTex.colorSpace = THREE.SRGBColorSpace;
    oledTex.anisotropy = 8;

    return {
      alu,
      knob,
      oledCanvas,
      oledCtx,
      oledTex,
      dispose: () => {
        alu.dispose();
        knob.dispose();
        oledTex.dispose();
      },
    };
  }, []);

  useEffect(() => () => micro.dispose(), [micro]);

  // ── Preset-Specific Keycap & Swiss Silkscreen Textures ───────────────
  const presetTex = useMemo(() => {
    const playOn = createPlayButtonTextures(true, lightingPreset);
    const playOff = createPlayButtonTextures(false, lightingPreset);
    const keyPrev = createTransportKeycapTexture('prev', lightingPreset);
    const keyNext = createTransportKeycapTexture('next', lightingPreset);
    const keyStop = createTransportKeycapTexture('stop', lightingPreset);
    const keyOpen = createTransportKeycapTexture('open', lightingPreset);
    const silkFront = createDeckSilkscreenTexture('front', lightingPreset);
    const silkTop = createDeckSilkscreenTexture('topDeck', lightingPreset);
    const silkRight = createDeckSilkscreenTexture('rightSide', lightingPreset);
    const silkRear = createDeckSilkscreenTexture('rear', lightingPreset);

    return {
      playOn,
      playOff,
      keyPrev,
      keyNext,
      keyStop,
      keyOpen,
      silkFront,
      silkTop,
      silkRight,
      silkRear,
      dispose: () => {
        playOn.dispose();
        playOff.dispose();
        keyPrev.dispose();
        keyNext.dispose();
        keyStop.dispose();
        keyOpen.dispose();
        silkFront.dispose();
        silkTop.dispose();
        silkRight.dispose();
        silkRear.dispose();
      },
    };
  }, [lightingPreset]);

  useEffect(() => () => presetTex.dispose(), [presetTex]);

  // ── Precision Millimeter CAD Geometries (Zero Z-Fighting) ────────────
  const geoms = useMemo(() => {
    const {
      DECK_W,
      DECK_D,
      DECK_R,
      DISC_CX,
      Y_BASE_BOT,
      Y_BASE_TOP,
      Y_SEAM_BOT,
      Y_SEAM_TOP,
      Y_UPPER_BOT,
      Y_DECK,
      WELL_R,
      WELL_BORE_R,
      NOTCH_R,
      NOTCH_BORE_R,
      NOTCH_LOBE_OFFSET,
      Y_WELL_FLOOR,
      Y_SLOT_FLOOR,
      Y_SLOT_BOT,
      SLOT_X0,
      SLOT_X1,
      SLOT_HW,
      ROD_Y,
      SCREW_R,
      LID_W,
      LID_D,
      LID_R,
      LID_CX,
      WIN_W,
      WIN_D,
      WIN_R,
      WIN_T,
      Y_LID_BOT,
      Y_LID_TOP,
    } = DECK_DIM;

    // 1. Lower Base Pan (Y: 0.022..0.056, bevel 0.005)
    const baseBevel = 0.005;
    const baseShape = createRoundedRectShape(
      DECK_W - baseBevel * 2,
      DECK_D - baseBevel * 2,
      DECK_R - baseBevel,
    );
    const basePan = new THREE.ExtrudeGeometry(baseShape, {
      depth: Y_BASE_TOP - Y_BASE_BOT - baseBevel * 2,
      bevelEnabled: true,
      bevelThickness: baseBevel,
      bevelSize: baseBevel,
      bevelSegments: 3,
      curveSegments: 24,
    });
    basePan.rotateX(-Math.PI / 2);
    basePan.translate(0, Y_BASE_BOT + baseBevel, 0);
    applyBoxProjectionUVs(basePan, 1.9);

    // 2. Dark Recessed 0.8 mm x 0.8 mm Parting Line Seam (Y: 0.056..0.064)
    const seamShape = createRoundedRectShape(
      DECK_W - 0.016,
      DECK_D - 0.016,
      DECK_R - 0.008,
    );
    const partingSeam = new THREE.ExtrudeGeometry(seamShape, {
      depth: Y_SEAM_TOP - Y_SEAM_BOT,
      bevelEnabled: false,
      curveSegments: 24,
    });
    partingSeam.rotateX(-Math.PI / 2);
    partingSeam.translate(0, Y_SEAM_BOT, 0);

    // 3. Upper Unibody Shell (Y: 0.064..0.270, bevel 0.007) WITH lobed circular well hole at DISC_CX
    // Hole is enlarged by +upperBevel so the inward bevel mid-section lands cleanly on WELL_BORE_R (zero overhang!)
    const upperBevel = 0.007;
    const upperShape = createRoundedRectShape(
      DECK_W - upperBevel * 2,
      DECK_D - upperBevel * 2,
      DECK_R - upperBevel,
    );
    const rawHole = createWellBoreHolePath(
      WELL_BORE_R + upperBevel,
      NOTCH_BORE_R + upperBevel,
      NOTCH_LOBE_OFFSET,
      'z',
    );
    upperShape.holes.push(translatePath2D(rawHole, DISC_CX, 0, true));

    const upperShell = new THREE.ExtrudeGeometry(upperShape, {
      depth: Y_DECK - Y_UPPER_BOT - upperBevel * 2,
      bevelEnabled: true,
      bevelThickness: upperBevel,
      bevelSize: upperBevel,
      bevelSegments: 4,
      curveSegments: 28,
    });
    upperShell.rotateX(-Math.PI / 2);
    upperShell.translate(0, Y_UPPER_BOT + upperBevel, 0);
    applyBoxProjectionUVs(upperShell, 1.9);

    // 4. Deep Well Liner Ring (well-local coords, Y: 0.172..0.2695)
    const linerOuter = createWellBoreShape(
      WELL_BORE_R + 0.001,
      NOTCH_BORE_R + 0.001,
      NOTCH_LOBE_OFFSET,
      'z',
    );
    linerOuter.holes.push(
      createWellBoreHolePath(WELL_R, NOTCH_R, NOTCH_LOBE_OFFSET, 'z'),
    );
    const wellLiner = new THREE.ExtrudeGeometry(linerOuter, {
      depth: Y_DECK - 0.0005 - Y_WELL_FLOOR,
      bevelEnabled: false,
      curveSegments: 32,
    });
    wellLiner.rotateX(-Math.PI / 2);
    wellLiner.translate(0, Y_WELL_FLOOR, 0);

    // 4b. Crisp 1.5 mm Dark Machined Well Bezel Lip at Y=0.270 (sits 0.1 mm proud -> zero z-fight!)
    const bezelOuter = createWellBoreShape(
      WELL_R + 0.015,
      NOTCH_R + 0.015,
      NOTCH_LOBE_OFFSET,
      'z',
    );
    bezelOuter.holes.push(
      createWellBoreHolePath(WELL_R, NOTCH_R, NOTCH_LOBE_OFFSET, 'z'),
    );
    const wellBezel = new THREE.ExtrudeGeometry(bezelOuter, {
      depth: 0.001,
      bevelEnabled: true,
      bevelThickness: 0.0004,
      bevelSize: 0.0005,
      bevelSegments: 2,
      curveSegments: 32,
    });
    wellBezel.rotateX(-Math.PI / 2);
    wellBezel.translate(0, Y_DECK - 0.0005, 0);

    // 5. Well Floor Plate (well-local, Y: 0.158..0.172) WITH pickup slot cutout
    const floorShape = createWellBoreShape(
      WELL_R - 0.0005,
      NOTCH_R - 0.0005,
      NOTCH_LOBE_OFFSET,
      'z',
    );
    const slotHole = new THREE.Path();
    slotHole.moveTo(SLOT_X0, -SLOT_HW);
    slotHole.lineTo(SLOT_X0, SLOT_HW);
    slotHole.lineTo(SLOT_X1, SLOT_HW);
    slotHole.lineTo(SLOT_X1, -SLOT_HW);
    slotHole.closePath();
    floorShape.holes.push(slotHole);

    const wellFloor = new THREE.ExtrudeGeometry(floorShape, {
      depth: Y_WELL_FLOOR - Y_SLOT_FLOOR,
      bevelEnabled: false,
      curveSegments: 32,
    });
    wellFloor.rotateX(-Math.PI / 2);
    wellFloor.translate(0, Y_SLOT_FLOOR, 0);

    // 6. Optical Pickup Slot Floor (Y: 0.150..0.158)
    const slotFloor = new THREE.BoxGeometry(
      SLOT_X1 - SLOT_X0 - 0.002,
      Y_SLOT_FLOOR - Y_SLOT_BOT,
      SLOT_HW * 2 - 0.002,
    );
    slotFloor.translate(
      (SLOT_X0 + SLOT_X1) * 0.5,
      (Y_SLOT_FLOOR + Y_SLOT_BOT) * 0.5,
      0,
    );

    // 7. Lead-Screw Spiral Thread TubeGeometry inside pickup slot
    const helixPts: THREE.Vector3[] = [];
    const screwX0 = SLOT_X0 + 0.012;
    const screwX1 = SLOT_X1 - 0.012;
    const turns = 30;
    const stepsPerTurn = 8;
    const totalSteps = turns * stepsPerTurn;
    const threadR = SCREW_R + 0.0014;
    for (let i = 0; i <= totalSteps; i += 1) {
      const t = i / totalSteps;
      const ang = t * turns * Math.PI * 2;
      helixPts.push(
        new THREE.Vector3(
          screwX0 + t * (screwX1 - screwX0),
          ROD_Y + Math.sin(ang) * threadR,
          Math.cos(ang) * threadR,
        ),
      );
    }
    const leadScrewCurve = new THREE.CatmullRomCurve3(helixPts);
    const leadScrewThread = new THREE.TubeGeometry(
      leadScrewCurve,
      totalSteps,
      0.0011,
      5,
      false,
    );

    // 8. Left-Zone Framed PMMA Lid (built in CLOSED deck-local coords, shifted into hinge pivot!)
    const shiftToLidPivot = (g: THREE.BufferGeometry) => {
      g.translate(0, -DECK_DIM.HINGE_Y, -DECK_DIM.HINGE_Z);
    };

    // Frame outer lower ring (Y: 0.274..0.284) — carries window seat ledge
    const lidFrameBevel = 0.002;
    const frameOuterShape = createRoundedRectShape(
      LID_W - lidFrameBevel * 2,
      LID_D - lidFrameBevel * 2,
      LID_R - lidFrameBevel,
    );
    const winHoleOffset = DECK_DIM.DISC_CX - LID_CX; // +0.008 so window stays dead-center over the CD!
    const innerSeatHole = shapeToHolePath(
      createRoundedRectShape(WIN_W, WIN_D, WIN_R),
      28,
    );
    frameOuterShape.holes.push(
      translatePath2D(innerSeatHole, winHoleOffset, 0, true),
    );
    const lidFrameLower = new THREE.ExtrudeGeometry(frameOuterShape, {
      depth: 0.01 - lidFrameBevel * 2,
      bevelEnabled: true,
      bevelThickness: lidFrameBevel,
      bevelSize: lidFrameBevel,
      bevelSegments: 2,
      curveSegments: 24,
    });
    lidFrameLower.rotateX(-Math.PI / 2);
    lidFrameLower.translate(LID_CX, Y_LID_BOT + lidFrameBevel, 0);
    applyBoxProjectionUVs(lidFrameLower, 2.0);
    shiftToLidPivot(lidFrameLower);

    // Frame outer upper ring (Y: 0.284..0.300) — slightly wider pocket holds gasket
    const frameUpperShape = createRoundedRectShape(
      LID_W - lidFrameBevel * 2,
      LID_D - lidFrameBevel * 2,
      LID_R - lidFrameBevel,
    );
    const innerPocketHole = shapeToHolePath(
      createRoundedRectShape(WIN_W + 0.008, WIN_D + 0.008, WIN_R + 0.004),
      28,
    );
    frameUpperShape.holes.push(
      translatePath2D(innerPocketHole, winHoleOffset, 0, true),
    );
    const lidFrameUpper = new THREE.ExtrudeGeometry(frameUpperShape, {
      depth: Y_LID_TOP - 0.284 - lidFrameBevel * 2,
      bevelEnabled: true,
      bevelThickness: lidFrameBevel,
      bevelSize: lidFrameBevel,
      bevelSegments: 3,
      curveSegments: 24,
    });
    lidFrameUpper.rotateX(-Math.PI / 2);
    lidFrameUpper.translate(LID_CX, 0.284 + lidFrameBevel, 0);
    applyBoxProjectionUVs(lidFrameUpper, 2.0);
    shiftToLidPivot(lidFrameUpper);

    // Stepped downstand seating lip (Y: 0.271..0.274, clears wellBezel top 0.2709!)
    const flangeShape = createRoundedRectShape(
      LID_W - 0.012,
      LID_D - 0.012,
      LID_R - 0.006,
    );
    flangeShape.holes.push(
      shapeToHolePath(
        createRoundedRectShape(LID_W - 0.044, LID_D - 0.044, LID_R - 0.018),
        24,
      ),
    );
    const lidFlange = new THREE.ExtrudeGeometry(flangeShape, {
      depth: Y_LID_BOT - (Y_DECK + 0.001),
      bevelEnabled: false,
      curveSegments: 24,
    });
    lidFlange.rotateX(-Math.PI / 2);
    lidFlange.translate(LID_CX, Y_DECK + 0.001, 0);
    shiftToLidPivot(lidFlange);

    // Crisp 0.4 mm dark elastomer window gasket (lines pocket perimeter)
    const gasketShape = createRoundedRectShape(
      WIN_W + 0.008,
      WIN_D + 0.008,
      WIN_R + 0.004,
    );
    gasketShape.holes.push(
      shapeToHolePath(createRoundedRectShape(WIN_W, WIN_D, WIN_R), 28),
    );
    const lidGasket = new THREE.ExtrudeGeometry(gasketShape, {
      depth: 0.022,
      bevelEnabled: false,
      curveSegments: 24,
    });
    lidGasket.rotateX(-Math.PI / 2);
    lidGasket.translate(DECK_DIM.DISC_CX, 0.276, 0);
    shiftToLidPivot(lidGasket);

    // SINGLE flat non-overlapping 2.4 mm PMMA window slab (thickness EXACTLY 0.024!)
    const winBevel = 0.0012;
    const winShape = createRoundedRectShape(
      WIN_W - winBevel * 2,
      WIN_D - winBevel * 2,
      WIN_R - winBevel,
    );
    const lidWindow = new THREE.ExtrudeGeometry(winShape, {
      depth: WIN_T - winBevel * 2,
      bevelEnabled: true,
      bevelThickness: winBevel,
      bevelSize: winBevel,
      bevelSegments: 2,
      curveSegments: 28,
    });
    lidWindow.rotateX(-Math.PI / 2);
    // Centered cleanly inside Y: 0.275..0.299 (0.1 mm recessed below frame top 0.300)
    lidWindow.translate(DECK_DIM.DISC_CX, 0.275 + winBevel, 0);
    shiftToLidPivot(lidWindow);

    // 9. Recessed Front OLED Bezel (43.2 x 14.0 mm outer, 40.0 x 11.6 mm aperture)
    const oledFrameShape = createHollowRoundedRectShape(
      0.432,
      0.14,
      0.016,
      0.016,
    );
    const oledFrame = new THREE.ExtrudeGeometry(oledFrameShape, {
      depth: 0.005,
      bevelEnabled: true,
      bevelThickness: 0.0015,
      bevelSize: 0.0015,
      bevelSegments: 2,
      curveSegments: 16,
    });
    applyBoxProjectionUVs(oledFrame, 2.4);

    // 10. Top-Right Amp Louver Slot Stadium Geometry (20.0 x 1.4 mm)
    const louverSlot = new THREE.ExtrudeGeometry(
      createRoundedRectShape(0.2, 0.014, 0.007),
      {
        depth: 0.0022,
        bevelEnabled: false,
        curveSegments: 12,
      },
    );
    louverSlot.rotateX(-Math.PI / 2);

    // 11. Right-Side HOLD Switch Recessed Stadium Surround (13.6 x 5.2 mm)
    const holdFrame = new THREE.ExtrudeGeometry(
      createRoundedRectShape(0.136, 0.052, 0.022),
      {
        depth: 0.005,
        bevelEnabled: true,
        bevelThickness: 0.0012,
        bevelSize: 0.0012,
        bevelSegments: 2,
        curveSegments: 14,
      },
    );
    holdFrame.rotateY(Math.PI / 2);

    // 12. Rear USB-C 5V Stadium Bezel (10.2 x 4.2 mm) + Inner Shell (9.0 x 3.2 mm)
    const usbcBezel = new THREE.ExtrudeGeometry(
      createHollowRoundedRectShape(0.102, 0.042, 0.018, 0.006),
      {
        depth: 0.004,
        bevelEnabled: true,
        bevelThickness: 0.001,
        bevelSize: 0.001,
        bevelSegments: 2,
        curveSegments: 12,
      },
    );
    const usbcCavity = new THREE.ExtrudeGeometry(
      createRoundedRectShape(0.09, 0.032, 0.014),
      {
        depth: 0.002,
        bevelEnabled: false,
        curveSegments: 12,
      },
    );

    return {
      basePan,
      partingSeam,
      upperShell,
      wellLiner,
      wellBezel,
      wellFloor,
      slotFloor,
      leadScrewThread,
      lidFrameLower,
      lidFrameUpper,
      lidFlange,
      lidGasket,
      lidWindow,
      oledFrame,
      louverSlot,
      holdFrame,
      usbcBezel,
      usbcCavity,
      dispose: () => {
        basePan.dispose();
        partingSeam.dispose();
        upperShell.dispose();
        wellLiner.dispose();
        wellBezel.dispose();
        wellFloor.dispose();
        slotFloor.dispose();
        leadScrewThread.dispose();
        lidFrameLower.dispose();
        lidFrameUpper.dispose();
        lidFlange.dispose();
        lidGasket.dispose();
        lidWindow.dispose();
        oledFrame.dispose();
        louverSlot.dispose();
        holdFrame.dispose();
        usbcBezel.dispose();
        usbcCavity.dispose();
      },
    };
  }, []);

  useEffect(() => () => geoms.dispose(), [geoms]);

  // ── Physically Accurate PBR Materials ────────────────────────────────
  // TRANSMISSION RULE: windowPmma is the ONLY material with transmission > 0 on the deck!
  // Every material beneath the closed window is strictly transparent: false.
  const materials = useMemo(() => {
    const chassis = new THREE.MeshStandardMaterial({
      color: 0xe9e5db,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: micro.alu.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: micro.alu.roughnessMapMatte,
      envMapIntensity: 0.62,
    });

    const lidFrame = new THREE.MeshStandardMaterial({
      color: 0xe9e5db,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: micro.alu.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughnessMap: micro.alu.roughnessMapMatte,
      envMapIntensity: 0.68,
    });

    // ONLY transmissive material on the deck (crystal-clear 2.4 mm PMMA viewing window)
    const windowPmma = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.0,
      roughness: 0.004,
      transmission: 0.96,
      ior: 1.49,
      thickness: 0.012,
      reflectivity: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.008,
      envMapIntensity: 1.72,
      attenuationColor: new THREE.Color(0xf7fbff),
      attenuationDistance: 6.0,
      side: THREE.FrontSide,
    });

    const wellDark = new THREE.MeshStandardMaterial({
      color: 0x1b1e26,
      metalness: 0.5,
      roughness: 0.62,
      envMapIntensity: 0.45,
      transparent: false,
    });

    const darkAnodized = new THREE.MeshStandardMaterial({
      color: 0x181a21,
      metalness: 0.36,
      roughness: 0.56,
      envMapIntensity: 0.85,
      transparent: false,
    });

    const gasket = new THREE.MeshStandardMaterial({
      color: 0x0c0d11,
      metalness: 0.08,
      roughness: 0.72,
      envMapIntensity: 0.35,
      transparent: false,
    });

    const siliconeDot = new THREE.MeshPhysicalMaterial({
      color: 0xdde6e6,
      metalness: 0.0,
      roughness: 0.38,
      clearcoat: 0.55,
      clearcoatRoughness: 0.3,
      envMapIntensity: 1.05,
      transparent: false,
    });

    const sledBlack = new THREE.MeshStandardMaterial({
      color: 0x101216,
      metalness: 0.5,
      roughness: 0.5,
      envMapIntensity: 0.7,
      transparent: false,
    });

    const glossBlack = new THREE.MeshPhysicalMaterial({
      color: 0x14161c,
      metalness: 0.22,
      roughness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.45,
      transparent: false,
    });

    const steel = new THREE.MeshStandardMaterial({
      color: 0xe2e6ee,
      metalness: 0.92,
      roughness: 0.22,
      envMapIntensity: 1.38,
      transparent: false,
    });

    const chuckChrome = new THREE.MeshStandardMaterial({
      color: 0xf2f5fa,
      metalness: 1.0,
      roughness: 0.1,
      envMapIntensity: 1.8,
      transparent: false,
    });

    const goldBal = new THREE.MeshStandardMaterial({
      color: 0xeac464,
      metalness: 0.96,
      roughness: 0.15,
      envMapIntensity: 2.25,
      transparent: false,
    });

    const matteRubber = new THREE.MeshStandardMaterial({
      color: 0x24262c,
      metalness: 0.0,
      roughness: 1.0,
      normalMap: micro.alu.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: micro.alu.roughnessMapMatte,
      envMapIntensity: 0.35,
      transparent: false,
    });

    const lensCoat = new THREE.MeshPhysicalMaterial({
      color: 0x203a8c,
      metalness: 0.15,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.01,
      iridescence: 1.0,
      iridescenceIOR: 1.38,
      iridescenceThicknessMinimum: 180,
      iridescenceThicknessMaximum: 420,
      envMapIntensity: 2.2,
      transparent: false,
    });

    const laserDiode = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.0, 0.52, 0.36),
      transparent: false,
    });

    const optLens = new THREE.MeshBasicMaterial({
      color: 0x4a0b12,
      transparent: false,
    });

    const holdDot = new THREE.MeshStandardMaterial({
      color: 0x3a201b,
      emissive: new THREE.Color(0xe85d3b),
      emissiveIntensity: 0.0,
      roughness: 0.4,
      metalness: 0.0,
      transparent: false,
    });

    const statusLed = new THREE.MeshStandardMaterial({
      color: 0xffb84d,
      emissive: new THREE.Color(0xffb84d),
      emissiveIntensity: 1.1,
      roughness: 0.16,
      metalness: 0.0,
      toneMapped: false,
      transparent: false,
    });

    // CNC lathe-turned radial brushed stainless volume knob face & knurled barrel
    const knobFace = new THREE.MeshStandardMaterial({
      map: micro.knob.colorMap,
      normalMap: micro.knob.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: micro.knob.roughnessMap,
      metalness: 0.88,
      roughness: 1.0,
      envMapIntensity: 1.55,
      transparent: false,
    });

    const knobBarrel = new THREE.MeshStandardMaterial({
      color: 0xd8dce4,
      normalMap: micro.knob.knurlNormalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: micro.knob.knurlRoughnessMap,
      metalness: 0.9,
      roughness: 1.0,
      envMapIntensity: 1.48,
      transparent: false,
    });

    // Top-deck transport buttons (textures synced from presetTex)
    const playBtnFace = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xa8ee78),
      emissiveIntensity: 0.0,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 1.0,
      metalness: 0.16,
      envMapIntensity: 1.1,
      transparent: false,
    });
    const prevBtnFace = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.18,
      envMapIntensity: 0.95,
      transparent: false,
    });
    const nextBtnFace = prevBtnFace.clone();
    const stopBtnFace = prevBtnFace.clone();
    const openBtnFace = prevBtnFace.clone();

    // Recessed exterior front OLED cover glass (NOT beneath the deck lid)
    const oledGlass = new THREE.MeshPhysicalMaterial({
      color: 0x0d0c0c,
      metalness: 0.04,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.3,
      envMapIntensity: 1.85,
    });

    const oledScreen = new THREE.MeshBasicMaterial({
      map: micro.oledTex,
      toneMapped: false,
    });

    // Exterior Swiss silkscreen overlay materials (polygonOffset prevents z-fighting)
    const makeSilkMat = () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

    const silkFront = makeSilkMat();
    const silkTop = makeSilkMat();
    const silkRight = makeSilkMat();
    const silkRear = makeSilkMat();

    // Invisible raycast hit proxy material
    const hitProxy = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    // Opaque glassy iridescent polycarbonate rim/ridge stand-in (survives transmission pass!)
    const discPolyEdge = new THREE.MeshPhysicalMaterial({
      color: 0xbcd0e8,
      metalness: 0.16,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      reflectivity: 0.94,
      envMapIntensity: 2.1,
      iridescence: 0.95,
      iridescenceIOR: 1.42,
      iridescenceThicknessMinimum: 180,
      iridescenceThicknessMaximum: 540,
      transparent: false,
      side: THREE.FrontSide,
    });

    const discPolyWall = discPolyEdge.clone();
    discPolyWall.side = THREE.DoubleSide;

    // Translucent clear polycarbonate inner clamping annulus (r 0.075..0.225):
    // Automatically excluded from closed-lid transmission pass so the 3-ball chuck shines
    // cleanly when closed, AND renders as solid glassy polycarbonate when lid opens/ejects!
    const discClearHub = new THREE.MeshPhysicalMaterial({
      color: 0xe8f0fa,
      metalness: 0.04,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 0.95,
      envMapIntensity: 1.85,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Two-sided IEC 60908 CD materials (BOTH strictly opaque FrontSide!)
    const placeholderTex = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 0]),
      1,
      1,
      THREE.RGBAFormat,
    );
    placeholderTex.needsUpdate = true;

    const discLabel = createDiscLabelMaterial(placeholderTex);
    const discData = createLaserDiscMaterial();

    return {
      chassis,
      lidFrame,
      windowPmma,
      wellDark,
      darkAnodized,
      gasket,
      siliconeDot,
      sledBlack,
      glossBlack,
      steel,
      chuckChrome,
      goldBal,
      matteRubber,
      lensCoat,
      laserDiode,
      optLens,
      holdDot,
      statusLed,
      knobFace,
      knobBarrel,
      playBtnFace,
      prevBtnFace,
      nextBtnFace,
      stopBtnFace,
      openBtnFace,
      oledGlass,
      oledScreen,
      silkFront,
      silkTop,
      silkRight,
      silkRear,
      hitProxy,
      discPolyEdge,
      discPolyWall,
      discClearHub,
      discLabel,
      discData,
      placeholderTex,
    };
  }, [micro]);

  useEffect(() => {
    return () => {
      const { placeholderTex, ...mats } = materials;
      Object.values(mats).forEach((m) => m.dispose());
      placeholderTex.dispose();
    };
  }, [materials]);

  // ── Sync Keycap & Silkscreen Textures when Playback/Preset Changes ───
  useEffect(() => {
    const playSet = isPlaying ? presetTex.playOn : presetTex.playOff;
    materials.playBtnFace.map = playSet.colorMap;
    materials.playBtnFace.emissiveMap = playSet.emissiveMap;
    materials.playBtnFace.normalMap = playSet.normalMap;
    materials.playBtnFace.roughnessMap = playSet.roughnessMap;
    if (lightingPreset === 'prism') {
      materials.playBtnFace.emissive.setHex(0xa8ee78);
      materials.playBtnFace.emissiveIntensity = isPlaying ? 0.82 : 0.0;
    } else {
      // Rich precision emerald light-pipe when active; pure laser-etched dark ink when paused
      materials.playBtnFace.emissive.setHex(0x28b858);
      materials.playBtnFace.emissiveIntensity = isPlaying ? 0.34 : 0.0;
    }
    materials.playBtnFace.needsUpdate = true;
  }, [isPlaying, lightingPreset, presetTex, materials]);

  useEffect(() => {
    materials.prevBtnFace.map = presetTex.keyPrev;
    materials.prevBtnFace.needsUpdate = true;
    materials.nextBtnFace.map = presetTex.keyNext;
    materials.nextBtnFace.needsUpdate = true;
    materials.stopBtnFace.map = presetTex.keyStop;
    materials.stopBtnFace.needsUpdate = true;
    materials.openBtnFace.map = presetTex.keyOpen;
    materials.openBtnFace.needsUpdate = true;

    materials.silkFront.map = presetTex.silkFront;
    materials.silkFront.needsUpdate = true;
    materials.silkTop.map = presetTex.silkTop;
    materials.silkTop.needsUpdate = true;
    materials.silkRight.map = presetTex.silkRight;
    materials.silkRight.needsUpdate = true;
    materials.silkRear.map = presetTex.silkRear;
    materials.silkRear.needsUpdate = true;
  }, [presetTex, materials]);

  // ── Sync Status Pinhole LED & HOLD Lock Dot ──────────────────────────
  useEffect(() => {
    if (isHoldLocked) {
      materials.statusLed.color.setHex(0x383c46);
      materials.statusLed.emissive.setHex(0x383c46);
      materials.statusLed.emissiveIntensity = 0.0;
      materials.holdDot.color.setHex(0xe85d3b);
      materials.holdDot.emissiveIntensity = 1.1;
    } else if (lidOpen || discEjected) {
      materials.statusLed.color.setHex(0xdce8ff);
      materials.statusLed.emissive.setHex(0xdce8ff);
      materials.statusLed.emissiveIntensity = 1.4;
      materials.holdDot.color.setHex(0x3a201b);
      materials.holdDot.emissiveIntensity = 0.0;
    } else if (isPlaying) {
      materials.statusLed.color.setHex(0xa8ee78);
      materials.statusLed.emissive.setHex(0xa8ee78);
      materials.statusLed.emissiveIntensity = 1.6;
      materials.holdDot.color.setHex(0x3a201b);
      materials.holdDot.emissiveIntensity = 0.0;
    } else {
      materials.statusLed.color.setHex(0xffb84d);
      materials.statusLed.emissive.setHex(0xffb84d);
      materials.statusLed.emissiveIntensity = 1.1;
      materials.holdDot.color.setHex(0x3a201b);
      materials.holdDot.emissiveIntensity = 0.0;
    }
  }, [isHoldLocked, lidOpen, discEjected, isPlaying, materials]);

  // ── Sync Live Album Label Artwork onto Opaque TOP CD Face ────────────
  useEffect(() => {
    const labelTex = renderDiscLabelTexture({
      trackTitle,
      trackArtist,
      trackAlbum,
      trackYear,
      trackBadge,
      tracks,
      coverImage,
    });
    materials.discLabel.uniforms.uPrintTex.value = labelTex;

    return () => {
      if (materials.discLabel.uniforms.uPrintTex.value === labelTex) {
        materials.discLabel.uniforms.uPrintTex.value = materials.placeholderTex;
      }
      labelTex.dispose();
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

  // ── Sync Chassis Material Family & Shader Light Vectors per Preset ───
  const rotY = rotation[1];
  useEffect(() => {
    materials.discData.uniforms.uEnvMode.value =
      lightingPreset === 'twilight'
        ? 0
        : lightingPreset === 'daylight'
          ? 1
          : 2;
    materials.discData.uniforms.uLaser.value = laserIntensity;
    materials.discData.uniforms.uKeyDir.value
      .copy(BASE_KEY_DIR)
      .applyAxisAngle(WORLD_UP, rotY);
    materials.discData.uniforms.uSkyDir.value
      .copy(BASE_SKY_DIR)
      .applyAxisAngle(WORLD_UP, rotY);

    if (lightingPreset === 'daylight') {
      // Matte Warm-Alabaster Ceramic (Braun / Muji architectural finish)
      materials.chassis.color.setHex(0xe9e5db);
      materials.chassis.metalness = 0.0;
      materials.chassis.roughnessMap = micro.alu.roughnessMapMatte;
      materials.chassis.envMapIntensity = 0.58;

      materials.lidFrame.color.setHex(0xe9e5db);
      materials.lidFrame.metalness = 0.0;
      materials.lidFrame.roughnessMap = micro.alu.roughnessMapMatte;
      materials.lidFrame.envMapIntensity = 0.64;

      materials.windowPmma.color.setHex(0xfafcff);
      materials.windowPmma.attenuationColor.setHex(0xe6edf6);
      materials.windowPmma.attenuationDistance = 4.2;
    } else if (lightingPreset === 'twilight') {
      // Satin Bead-Blasted Anodized Aluminum (calibrated albedo/env prevents right-deck specular blowout)
      materials.chassis.color.setHex(0x8e95a6);
      materials.chassis.metalness = 0.86;
      materials.chassis.roughnessMap = micro.alu.roughnessMapAnodized;
      materials.chassis.envMapIntensity = 0.85;

      materials.lidFrame.color.setHex(0x8e95a6);
      materials.lidFrame.metalness = 0.86;
      materials.lidFrame.roughnessMap = micro.alu.roughnessMapAnodized;
      materials.lidFrame.envMapIntensity = 0.9;

      materials.windowPmma.color.setHex(0xffffff);
      materials.windowPmma.attenuationColor.setHex(0xf7fbff);
      materials.windowPmma.attenuationDistance = 6.0;
    } else {
      // Dark Space-Indigo Anodized Aluminum
      materials.chassis.color.setHex(0x52576c);
      materials.chassis.metalness = 0.86;
      materials.chassis.roughnessMap = micro.alu.roughnessMapAnodized;
      materials.chassis.envMapIntensity = 1.22;

      materials.lidFrame.color.setHex(0x52576c);
      materials.lidFrame.metalness = 0.86;
      materials.lidFrame.roughnessMap = micro.alu.roughnessMapAnodized;
      materials.lidFrame.envMapIntensity = 1.28;

      materials.windowPmma.color.setHex(0xffffff);
      materials.windowPmma.attenuationColor.setHex(0xf4f8ff);
      materials.windowPmma.attenuationDistance = 6.0;
    }

    materials.chassis.needsUpdate = true;
    materials.lidFrame.needsUpdate = true;
    materials.windowPmma.needsUpdate = true;
  }, [materials, micro, lightingPreset, laserIntensity, rotY]);

  // ── Volume Knob Wheel Capture + Drag/Click Interaction ───────────────
  const setOrbitEnabled = (enabled: boolean) => {
    const ctrl = controls as { enabled?: boolean } | null;
    if (ctrl && typeof ctrl.enabled === 'boolean') {
      ctrl.enabled = enabled;
    }
  };

  useEffect(() => {
    const dom = gl.domElement;
    const onNativeWheel = (ev: WheelEvent) => {
      if (!knobHoverRef.current) return;
      ev.preventDefault();
      ev.stopPropagation();
      setOrbitEnabled(false);
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
      }
      wheelTimerRef.current = window.setTimeout(() => {
        if (!knobDragRef.current.active) setOrbitEnabled(true);
        wheelTimerRef.current = null;
      }, 150);
      const step = ev.deltaY < 0 ? 0.05 : -0.05;
      latestOnChangeVolumeRef.current?.(
        clamp01(latestVolumeRef.current + step),
      );
    };

    dom.addEventListener('wheel', onNativeWheel, {
      capture: true,
      passive: false,
    });
    return () => {
      dom.removeEventListener('wheel', onNativeWheel, { capture: true });
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
        wheelTimerRef.current = null;
      }
    };
  }, [gl]);

  useEffect(() => {
    const onWinMove = (ev: PointerEvent) => {
      const drag = knobDragRef.current;
      if (!drag.active) return;
      const dy = ev.clientY - drag.startY;
      if (Math.abs(dy) > 3) {
        drag.dragged = true;
      }
      if (drag.dragged) {
        latestOnChangeVolumeRef.current?.(clamp01(drag.startVol - dy * 0.004));
      }
    };
    const onWinUp = () => {
      const drag = knobDragRef.current;
      if (!drag.active) return;
      drag.active = false;
      setOrbitEnabled(true);
      if (!drag.dragged) {
        latestOnToggleMuteRef.current?.();
      }
    };

    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
      if (knobDragRef.current.active) {
        knobDragRef.current.active = false;
        setOrbitEnabled(true);
      }
    };
  }, []);

  const handleKnobPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    knobDragRef.current = {
      active: true,
      startY: e.nativeEvent.clientY,
      startVol: latestVolumeRef.current,
      dragged: false,
    };
    setOrbitEnabled(false);
  };

  const triggerTransport = (
    pressKey:
      | 'playPress'
      | 'prevPress'
      | 'nextPress'
      | 'stopPress'
      | 'openPress',
    cb?: () => void,
  ) => {
    return (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (latestIsHoldLockedRef.current) {
        // Subtle tactile twitch without firing callback while HOLD is engaged
        animRef.current[pressKey] = 0.28;
        return;
      }
      animRef.current[pressKey] = 1.0;
      cb?.();
    };
  };

  const footCoords = useMemo<Array<[number, number]>>(
    () => [
      [-DECK_DIM.FOOT_X, -DECK_DIM.FOOT_Z],
      [DECK_DIM.FOOT_X, -DECK_DIM.FOOT_Z],
      [-DECK_DIM.FOOT_X, DECK_DIM.FOOT_Z],
      [DECK_DIM.FOOT_X, DECK_DIM.FOOT_Z],
    ],
    [],
  );

  // ── 60fps Mechanical, Optical Sled, Eject Peek & Live OLED Loop ─────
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

    // 1. Left-zone framed PMMA viewing lid hinge (-0.88 rad open)
    const lidGoal = lidOpen || discEjected ? DECK_DIM.LID_OPEN_RAD : 0.0;
    a.lidAngle = THREE.MathUtils.lerp(a.lidAngle, lidGoal, k);
    if (lidPivotRef.current) {
      lidPivotRef.current.rotation.x = a.lidAngle;
    }

    // 2. Smooth CD Eject Lift -> Underside Rainbow Peek -> Tilted Label Pose
    const ejectGoal = discEjected ? 1.0 : 0.0;
    a.eject = THREE.MathUtils.lerp(a.eject, ejectGoal, k);
    const lift = THREE.MathUtils.smoothstep(a.eject, 0.0, 0.42) * DECK_DIM.EJECT_LIFT;
    const lidOpen01 = THREE.MathUtils.clamp(
      -a.lidAngle / Math.abs(DECK_DIM.LID_OPEN_RAD),
      0,
      1,
    );
    const peekGate = Math.sin(
      Math.PI * THREE.MathUtils.clamp((lidOpen01 - 0.45) / 0.55, 0, 1),
    );
    const peek = peekGate * THREE.MathUtils.smoothstep(a.eject, 0.25, 0.55);
    const pose = THREE.MathUtils.smoothstep(a.eject, 0.72, 1.0);

    if (discGroupRef.current) {
      discGroupRef.current.position.y = DECK_DIM.Y_DISC_MID + lift;
      discGroupRef.current.position.z = DECK_DIM.DISC_CZ + pose * DECK_DIM.EJECT_Z;
      discGroupRef.current.rotation.x =
        DECK_DIM.EJECT_PEEK * peek + DECK_DIM.EJECT_POSE * pose;
    }

    // 3. Inertial CD Platter Spin (shared across label + data + rim; slows to 45% when posed)
    const targetVel = isPlaying
      ? (1.45 + a.energy * 0.5) * (1 - 0.55 * pose)
      : 0.0;
    a.spinVel = THREE.MathUtils.lerp(
      a.spinVel,
      targetVel,
      1 - Math.exp(-3.8 * dt),
    );
    a.spin -= dt * a.spinVel;
    if (discSpinRef.current) {
      discSpinRef.current.rotation.z = a.spin;
    }
    materials.discData.uniforms.uEnergy.value = a.energy;
    materials.discData.uniforms.uShadowAmount.value =
      (1 - a.eject) * (1 - lidOpen01) * 0.16;

    // 4. Twin-Rod Optical Pickup Sled tracking progress inside slot
    if (laserSledRef.current) {
      laserSledRef.current.position.x =
        DECK_DIM.CARRIAGE_X0 + a.progress * DECK_DIM.CARRIAGE_TRAVEL;
    }
    const diodeGain = 0.35 + 0.95 * laserIntensity;
    materials.laserDiode.color.setRGB(
      2.0 * diodeGain,
      0.52 * diodeGain,
      0.36 * diodeGain,
    );

    // 5. CNC Volume Knob tracks live volume (-135° to +135°)
    if (volumeKnobRef.current) {
      const targetRot = -(volume * 2 - 1) * 2.356;
      volumeKnobRef.current.rotation.z = THREE.MathUtils.lerp(
        volumeKnobRef.current.rotation.z,
        targetRot,
        1 - Math.exp(-12 * dt),
      );
    }

    // 6. Tactile Top-Deck Button Spring Travel & HOLD Slider Nub
    const springK = 1 - Math.exp(-16 * dt);
    a.playPress = THREE.MathUtils.lerp(a.playPress, 0, springK);
    a.prevPress = THREE.MathUtils.lerp(a.prevPress, 0, springK);
    a.nextPress = THREE.MathUtils.lerp(a.nextPress, 0, springK);
    a.stopPress = THREE.MathUtils.lerp(a.stopPress, 0, springK);
    a.openPress = THREE.MathUtils.lerp(a.openPress, 0, springK);
    a.holdPos = THREE.MathUtils.lerp(a.holdPos, isHoldLocked ? 1 : 0, springK);

    if (playBtnRef.current) {
      playBtnRef.current.position.y = 0.0025 - a.playPress * 0.0024;
    }
    if (prevBtnRef.current) {
      prevBtnRef.current.position.y = 0.0022 - a.prevPress * 0.0022;
    }
    if (nextBtnRef.current) {
      nextBtnRef.current.position.y = 0.0022 - a.nextPress * 0.0022;
    }
    if (stopBtnRef.current) {
      stopBtnRef.current.position.y = 0.0022 - a.stopPress * 0.0022;
    }
    if (openBtnRef.current) {
      openBtnRef.current.position.y = 0.0022 - a.openPress * 0.0022;
    }
    if (holdNubRef.current) {
      holdNubRef.current.position.z = 0.03 - a.holdPos * 0.06;
    }

    // 7. Live 512 x 148 px Warm-Amber Dot-Matrix OLED Spectrum (~30 fps)
    a.oledTick += dt;
    if (a.oledTick >= 0.032) {
      a.oledTick = 0;
      const ctx = micro.oledCtx;
      const Wc = 512;
      const Hc = 148;

      ctx.fillStyle = '#110b06';
      ctx.fillRect(0, 0, Wc, Hc);

      // Header row: Play/Pause glyph, uppercase title (max 16 chars), MM:SS / MM:SS
      ctx.fillStyle = '#ffd685';
      ctx.shadowColor = '#ff9922';
      ctx.shadowBlur = 5;
      ctx.font = '700 22px "JetBrains Mono", ui-monospace, Consolas, monospace';
      ctx.textAlign = 'left';
      const glyph = isHoldLocked ? 'HOLD' : isPlaying ? '▶' : '❚❚';
      const titleText = (trackTitle?.trim() || 'TNC-01 DECK')
        .toUpperCase()
        .slice(0, 16);
      ctx.fillText(`${glyph} ${titleText}`, 22, 36);

      ctx.textAlign = 'right';
      ctx.font = '700 20px "JetBrains Mono", ui-monospace, Consolas, monospace';
      ctx.fillText(
        `${formatOledTime(currentTime)} / ${formatOledTime(duration)}`,
        Wc - 22,
        36,
      );
      ctx.shadowBlur = 0;

      // Faint hairline divider beneath header
      ctx.fillStyle = 'rgba(255, 175, 70, 0.16)';
      ctx.fillRect(22, 48, Wc - 44, 1);

      // Compact 16-column x 5-row warm amber dot-matrix spectrum
      const cols = 16;
      const rows = 5;
      const startX = 26;
      const cellW = 29;
      const cellH = 14;
      const baseY = Hc - 18;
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
          level = 0.22 + 0.18 * Math.abs(Math.sin(a.spin * 1.6 + i * 0.55));
        } else {
          level = 0.16 + 0.05 * Math.sin(i * 0.75);
        }

        peaks[i] = Math.max(level, peaks[i] - 0.05);
        const litRows = Math.max(1, Math.round(level * rows));
        const peakRow = Math.min(rows - 1, Math.floor(peaks[i] * rows));

        for (let r = 0; r < rows; r += 1) {
          const px = startX + i * cellW;
          const py = baseY - r * cellH;
          const isLit =
            r < litRows || (frame.active && r === peakRow && peaks[i] > 0.24);

          if (isLit) {
            ctx.fillStyle =
              r === rows - 1
                ? '#fff0b8'
                : r === 0
                  ? '#ffaa38'
                  : '#ffc759';
            ctx.shadowColor = '#ff9824';
            ctx.shadowBlur = 7;
            ctx.fillRect(px, py - 8, 21, 9);
            ctx.shadowBlur = 0;
          } else {
            ctx.fillStyle = 'rgba(255, 165, 60, 0.07)';
            ctx.fillRect(px, py - 8, 21, 9);
          }
        }
      }

      micro.oledTex.needsUpdate = true;
    }
  });

  const { DISC_CX, DISC_CZ, Y_DECK, DECK_D, DECK_W, DIVIDER_X, DECK_COL_CX } =
    DECK_DIM;

  return (
    <group position={position} rotation={rotation} name="tnc01-cd-player-deck">
      {/* ── 1. Four EPDM Rubber Feet + Brushed Aluminum Trim Rings (Y: 0.000..0.022) ── */}
      {footCoords.map(([fx, fz], idx) => (
        <group key={`foot-${idx}`} position={[fx, 0, fz]}>
          <mesh
            position={[0, 0.011, 0]}
            material={materials.matteRubber}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.08, 0.072, 0.022, 32]} />
          </mesh>
          <mesh
            position={[0, 0.0198, 0]}
            material={materials.steel}
            receiveShadow
          >
            <cylinderGeometry args={[0.083, 0.082, 0.0044, 32]} />
          </mesh>
        </group>
      ))}

      {/* ── 2. Lower Base Pan + 0.8 mm Dark Parting Line + Upper Unibody Shell ── */}
      <mesh
        geometry={geoms.basePan}
        material={materials.chassis}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={geoms.partingSeam}
        material={materials.darkAnodized}
        receiveShadow
      />
      <mesh
        geometry={geoms.upperShell}
        material={materials.chassis}
        castShadow
        receiveShadow
      />

      {/* Right Control Deck 1.0 mm Dark Anodized Divider Groove (X = +0.475) */}
      <mesh
        position={[DIVIDER_X, Y_DECK + 0.0004, 0]}
        material={materials.darkAnodized}
        receiveShadow
      >
        <boxGeometry args={[0.01, 0.001, 1.43]} />
      </mesh>

      {/* ── 3. Real 9.8 mm Deep Recessed Cylindrical Disc Well & Authentic Internals ── */}
      <group position={[DISC_CX, 0, DISC_CZ]}>
        {/* Dark anodized well liner wall + proud 1.5 mm machined bezel lip */}
        <mesh
          geometry={geoms.wellLiner}
          material={materials.wellDark}
          receiveShadow
        />
        <mesh
          geometry={geoms.wellBezel}
          material={materials.darkAnodized}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={geoms.wellFloor}
          material={materials.wellDark}
          receiveShadow
        />
        <mesh
          geometry={geoms.slotFloor}
          material={materials.sledBlack}
          receiveShadow
        />

        {/* Twin-Steel-Shaft + Lead-Screw Optical Pickup Sled */}
        {/* Two rod end blocks */}
        <mesh
          position={[0.2, 0.177, 0]}
          material={materials.sledBlack}
          castShadow
        >
          <boxGeometry args={[0.01, 0.038, 0.116]} />
        </mesh>
        <mesh
          position={[0.555, 0.177, 0]}
          material={materials.sledBlack}
          castShadow
        >
          <boxGeometry args={[0.01, 0.038, 0.116]} />
        </mesh>

        {/* Twin gleaming stainless guide rods (r=0.0065, y=0.184, z=±0.044) */}
        {([-DECK_DIM.ROD_Z, DECK_DIM.ROD_Z] as const).map((rz, idx) => (
          <mesh
            key={`guide-rod-${idx}`}
            position={[0.3775, DECK_DIM.ROD_Y, rz]}
            rotation={[0, 0, Math.PI / 2]}
            material={materials.steel}
            castShadow
          >
            <cylinderGeometry
              args={[DECK_DIM.ROD_R, DECK_DIM.ROD_R, 0.345, 16]}
            />
          </mesh>
        ))}

        {/* Lead-screw shaft + helical thread */}
        <mesh
          position={[0.3775, DECK_DIM.ROD_Y, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.steel}
        >
          <cylinderGeometry
            args={[DECK_DIM.SCREW_R, DECK_DIM.SCREW_R, 0.345, 16]}
          />
        </mesh>
        <mesh geometry={geoms.leadScrewThread} material={materials.steel} />

        {/* Sliding Optical Pickup Carriage (lens top EXACT Y = 0.214 = 1.0 mm below disc bottom 0.224) */}
        <group ref={laserSledRef} position={[DECK_DIM.CARRIAGE_X0, 0, 0]}>
          <mesh
            position={[0, 0.19, 0]}
            material={materials.sledBlack}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[
                DECK_DIM.CARRIAGE_W,
                DECK_DIM.CARRIAGE_H,
                DECK_DIM.CARRIAGE_D,
              ]}
            />
          </mesh>
          <mesh
            position={[DECK_DIM.LENS_DX, 0.206, 0]}
            material={materials.glossBlack}
            castShadow
          >
            <cylinderGeometry args={[0.014, 0.016, 0.005, 20]} />
          </mesh>
          {/* Blue-violet iridescent coated objective lens hemisphere (top Y = 0.206 + 0.008 = 0.214) */}
          <mesh
            position={[DECK_DIM.LENS_DX, 0.206, 0]}
            material={materials.lensCoat}
          >
            <sphereGeometry
              args={[DECK_DIM.LENS_R, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]}
            />
          </mesh>
          {/* Micro laser diode dot */}
          <mesh
            position={[DECK_DIM.LENS_DX, 0.2045, 0.028]}
            material={materials.laserDiode}
          >
            <sphereGeometry args={[0.0028, 10, 10]} />
          </mesh>
        </group>

        {/* 15 mm 3-Ball Precision Clamping Spindle */}
        <group name="clamping-spindle">
          {/* Bearing tower (Y: 0.172..0.208) */}
          <mesh
            position={[0, 0.19, 0]}
            material={materials.glossBlack}
            castShadow
          >
            <cylinderGeometry args={[0.088, 0.094, 0.036, 36]} />
          </mesh>
          {/* Dark anodized rotor ring (r=0.175, Y: 0.182..0.208) */}
          <mesh
            position={[0, 0.195, 0]}
            material={materials.darkAnodized}
            castShadow
            receiveShadow
          >
            <cylinderGeometry
              args={[DECK_DIM.ROTOR_R, DECK_DIM.ROTOR_R, 0.026, 48]}
            />
          </mesh>
          {/* Satin steel turntable platter (r=0.165, Y: 0.208..0.220) */}
          <mesh
            position={[0, 0.214, 0]}
            material={materials.steel}
            castShadow
            receiveShadow
          >
            <cylinderGeometry
              args={[DECK_DIM.PLATTER_R, DECK_DIM.PLATTER_R, 0.012, 48]}
            />
          </mesh>
          {/* Matte rubber damping pad ring (r=0.105..0.162, Y: 0.220..0.224) */}
          <mesh
            position={[0, 0.222, 0]}
            material={materials.matteRubber}
            receiveShadow
          >
            <cylinderGeometry
              args={[DECK_DIM.PAD_R1, DECK_DIM.PAD_R1, 0.004, 48]}
            />
          </mesh>
          {/* Exposed inner steel lip inside rubber pad (0.0003 proud for crisp concentric detail) */}
          <mesh
            position={[0, 0.2222, 0]}
            material={materials.steel}
            receiveShadow
          >
            <cylinderGeometry
              args={[DECK_DIM.PAD_R0, DECK_DIM.PAD_R0, 0.0042, 40]}
            />
          </mesh>
          {/* Chrome chuck barrel (r=0.071, Y: 0.208..0.246) */}
          <mesh
            position={[0, 0.227, 0]}
            material={materials.chuckChrome}
            castShadow
          >
            <cylinderGeometry
              args={[DECK_DIM.CHUCK_R, DECK_DIM.CHUCK_R, 0.038, 36]}
            />
          </mesh>
          {/* 3x Stainless detent balls at exact disc mid-plane Y = 0.230 (90 / 210 / 330 deg) */}
          {BALL_ANGLES.map((ang, idx) => (
            <mesh
              key={`detent-ball-${idx}`}
              position={[
                Math.cos(ang) * DECK_DIM.BALL_RADIAL,
                DECK_DIM.Y_DISC_MID,
                Math.sin(ang) * DECK_DIM.BALL_RADIAL,
              ]}
              material={materials.chuckChrome}
              castShadow
            >
              <sphereGeometry args={[DECK_DIM.BALL_R, 16, 16]} />
            </mesh>
          ))}
          {/* Dark anodized top cap (Y: 0.246..0.252) — clickable when lid is open to eject/load CD */}
          <mesh
            position={[0, 0.249, 0]}
            material={materials.darkAnodized}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.052, 0.058, 0.006, 32]} />
          </mesh>
          {lidOpen || discEjected ? (
            <mesh
              position={[0, 0.252, 0]}
              material={materials.hitProxy}
              onClick={(e) => {
                e.stopPropagation();
                onToggleEject?.();
              }}
              {...hoverHandlers}
            >
              <cylinderGeometry args={[0.078, 0.078, 0.026, 20]} />
            </mesh>
          ) : null}
        </group>
      </group>

      {/* ── 4. Physically Correct Two-Sided IEC 60908 CD (r = 0.600, 1.2 mm thick) ── */}
      <group
        ref={discGroupRef}
        position={[DISC_CX, DECK_DIM.Y_DISC_MID, DISC_CZ]}
        name="iec-60908-cd"
      >
        <group rotation={[-Math.PI / 2, 0, 0]}>
          {/* Shared spin group rotates label, data, rim & ridge together */}
          <group ref={discSpinRef}>
            {/* TOP label face (+Y, opaque UV ink + bare aluminum rings) */}
            <mesh
              position={[0, 0, DECK_DIM.DISC_T * 0.5]}
              material={materials.discLabel}
              castShadow
              receiveShadow
            >
              <ringGeometry
                args={[DECK_DIM.DISC_LABEL_IN, DECK_DIM.DISC_LABEL_OUT, 128, 1]}
              />
            </mesh>

            {/* BOTTOM data rainbow face (-Y, opaque 5-zone mastering diffraction grating) */}
            <mesh
              position={[0, 0, -DECK_DIM.DISC_T * 0.5]}
              rotation={[0, Math.PI, 0]}
              material={materials.discData}
            >
              <ringGeometry
                args={[DECK_DIM.DISC_LABEL_IN, DECK_DIM.DISC_LABEL_OUT, 128, 1]}
              />
            </mesh>

            {/* Clear clamping zone (r = 0.075..0.225) is intentionally OPEN (no transmissive mesh!) */}

            {/* Opaque glassy iridescent polycarbonate stacking ridge (r=0.145, tube=0.0038) */}
            <mesh
              position={[0, 0, DECK_DIM.DISC_T * 0.5]}
              material={materials.discPolyEdge}
            >
              <torusGeometry args={[DECK_DIM.STACK_RIDGE_R, 0.0038, 10, 72]} />
            </mesh>

            {/* Outer polycarbonate rim faces (0.580..0.600 top & bottom) */}
            <mesh
              position={[0, 0, DECK_DIM.DISC_T * 0.5]}
              material={materials.discPolyEdge}
              castShadow
            >
              <ringGeometry
                args={[DECK_DIM.DISC_LABEL_OUT, DECK_DIM.DISC_R, 128, 1]}
              />
            </mesh>
            <mesh
              position={[0, 0, -DECK_DIM.DISC_T * 0.5]}
              rotation={[0, Math.PI, 0]}
              material={materials.discPolyEdge}
            >
              <ringGeometry
                args={[DECK_DIM.DISC_LABEL_OUT, DECK_DIM.DISC_R, 128, 1]}
              />
            </mesh>

            {/* Inner wall (r=0.225) & outer rim wall (r=0.600) */}
            <mesh
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.discPolyWall}
            >
              <cylinderGeometry
                args={[
                  DECK_DIM.DISC_CLEAR_OUT,
                  DECK_DIM.DISC_CLEAR_OUT,
                  DECK_DIM.DISC_T,
                  96,
                  1,
                  true,
                ]}
              />
            </mesh>
            <mesh
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.discPolyWall}
            >
              <cylinderGeometry
                args={[
                  DECK_DIM.DISC_R,
                  DECK_DIM.DISC_R,
                  DECK_DIM.DISC_T,
                  128,
                  1,
                  true,
                ]}
              />
            </mesh>

            {/* Outer bevel glint torus (r=0.598, tube=0.0022) */}
            <mesh material={materials.discPolyEdge}>
              <torusGeometry args={[0.598, 0.0022, 10, 128]} />
            </mesh>

            {/* Clear polycarbonate clamping ring (r=0.075..0.225): renders glassy when lid open/ejected */}
            <mesh position={[0, 0, 0.001]} material={materials.discClearHub}>
              <ringGeometry
                args={[DECK_DIM.DISC_HOLE_R, DECK_DIM.DISC_CLEAR_OUT, 96, 1]}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* ── 5. Flush-Mortised Rear Twin Stainless Barrel Hinges (X = -0.510, +0.160) ── */}
      {DECK_DIM.HINGE_XS.map((hx, idx) => (
        <group
          key={`barrel-hinge-${idx}`}
          position={[hx, DECK_DIM.HINGE_Y, DECK_DIM.HINGE_Z]}
        >
          <mesh
            rotation={[0, 0, Math.PI / 2]}
            material={materials.steel}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.015, 0.015, 0.11, 20]} />
          </mesh>
          <mesh
            rotation={[0, 0, Math.PI / 2]}
            material={materials.chuckChrome}
          >
            <cylinderGeometry args={[0.006, 0.006, 0.122, 16]} />
          </mesh>
          <mesh
            position={[0, -0.014, -0.006]}
            material={materials.steel}
            castShadow
          >
            <boxGeometry args={[0.036, 0.018, 0.028]} />
          </mesh>
        </group>
      ))}

      {/* ── 6. Left-Zone Framed PMMA Viewing Window Lid (ONLY transmissive mesh!) ── */}
      <group
        ref={lidPivotRef}
        position={[0, DECK_DIM.HINGE_Y, DECK_DIM.HINGE_Z]}
        name="pmma-window-lid"
        onDoubleClick={(e) => {
          e.stopPropagation();
          onToggleLidOpen?.();
        }}
      >
        <mesh
          geometry={geoms.lidFrameLower}
          material={materials.lidFrame}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={geoms.lidFrameUpper}
          material={materials.lidFrame}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={geoms.lidFlange}
          material={materials.darkAnodized}
          castShadow
        />
        <mesh geometry={geoms.lidGasket} material={materials.gasket} />
        <mesh geometry={geoms.lidWindow} material={materials.windowPmma} />

        {/* 2x 3.0 mm milky opaque silicone damping dots at front lid corners */}
        {([-0.79, 0.434] as const).map((dx, idx) => (
          <mesh
            key={`silicone-dot-${idx}`}
            position={[
              dx,
              Y_DECK - DECK_DIM.HINGE_Y,
              0.66 - DECK_DIM.HINGE_Z,
            ]}
            scale={[1, 0.28, 1]}
            material={materials.siliconeDot}
          >
            <sphereGeometry
              args={[0.015, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]}
            />
          </mesh>
        ))}

        {/* Hinge ears connecting lid frame cleanly to rear barrel hinges */}
        {DECK_DIM.HINGE_XS.map((hx, idx) => (
          <mesh
            key={`hinge-ear-${idx}`}
            position={[hx, 0.014, 0.01]}
            material={materials.steel}
            castShadow
          >
            <boxGeometry args={[0.032, 0.014, 0.03]} />
          </mesh>
        ))}

        {/* Subtle machined steel front thumb-lift lip (clickable to open/close lid) */}
        <mesh
          position={[DISC_CX, 0.012, 0.696 - DECK_DIM.HINGE_Z]}
          material={materials.steel}
          castShadow
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            onToggleLidOpen?.();
          }}
          {...hoverHandlers}
        >
          <boxGeometry args={[0.26, 0.012, 0.014]} />
        </mesh>
      </group>

      {/* ── 7. Front Fascia (Z = +0.730, Midline Y = 0.167) ── */}
      {/* Front Swiss Silkscreen Plane */}
      <mesh
        position={[0, DECK_DIM.FASCIA_MID_Y, DECK_D * 0.5 + 0.0006]}
        material={materials.silkFront}
      >
        <planeGeometry args={[DECK_W, Y_DECK - DECK_DIM.Y_UPPER_BOT]} />
      </mesh>

      {/* A) Recessed 1.64" (40.0 x 11.6 mm) Amber Dot-Matrix OLED */}
      <group position={[-0.44, DECK_DIM.FASCIA_MID_Y, DECK_D * 0.5]}>
        <mesh
          position={[0, 0, -0.001]}
          geometry={geoms.oledFrame}
          material={materials.darkAnodized}
          castShadow
          receiveShadow
        />
        <mesh position={[0, 0, 0.0005]} material={materials.glossBlack}>
          <planeGeometry args={[0.408, 0.122]} />
        </mesh>
        <mesh position={[0, 0, 0.0018]} material={materials.oledScreen}>
          <planeGeometry args={[0.4, 0.116]} />
        </mesh>
        <mesh position={[0, 0, 0.0034]} material={materials.oledGlass}>
          <planeGeometry args={[0.406, 0.12]} />
        </mesh>
      </group>

      {/* B) Pinhole 1.5 mm Sapphire Status LED aligned on disc spindle datum (-0.170) */}
      <group position={[DISC_CX, DECK_DIM.FASCIA_MID_Y, DECK_D * 0.5]}>
        <mesh
          position={[0, 0, 0.0006]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.darkAnodized}
        >
          <cylinderGeometry args={[0.013, 0.014, 0.003, 20]} />
        </mesh>
        <mesh position={[0, 0, 0.0016]} material={materials.statusLed}>
          <sphereGeometry args={[0.0075, 16, 12]} />
        </mesh>
      </group>

      {/* C) Interactive CNC Volume Knob (r=0.076, proud 8.2 mm) at [+0.670, 0.167, +0.730] */}
      <group position={[DECK_COL_CX, DECK_DIM.FASCIA_MID_Y, DECK_D * 0.5]}>
        {/* Dark bore collar */}
        <mesh
          position={[0, 0, 0.0006]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.082, 0.084, 0.003, 40]} />
        </mesh>
        {/* Undercut neck */}
        <mesh
          position={[0, 0, 0.008]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.darkAnodized}
          castShadow
        >
          <cylinderGeometry args={[0.062, 0.065, 0.016, 36]} />
        </mesh>
        {/* Rotating knurled barrel + radial-brushed face + diamond chamfer rim (rotation.y=PI/2 aligns 12 o'clock index!) */}
        <group ref={volumeKnobRef} position={[0, 0, 0.044]}>
          <mesh
            rotation={[Math.PI / 2, Math.PI / 2, 0]}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.076, 0.077, 0.076, 64]} />
            <primitive object={materials.knobBarrel} attach="material-0" />
            <primitive object={materials.knobFace} attach="material-1" />
            <primitive object={materials.steel} attach="material-2" />
          </mesh>
          <mesh position={[0, 0, 0.0375]} material={materials.steel}>
            <torusGeometry args={[0.074, 0.0028, 12, 64]} />
          </mesh>
        </group>
        {/* Invisible hit proxy for smooth drag/wheel/click volume control */}
        <mesh
          position={[0, 0, 0.046]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.hitProxy}
          onPointerOver={(e) => {
            knobHoverRef.current = true;
            hoverHandlers.onPointerOver(e);
          }}
          onPointerOut={(e) => {
            knobHoverRef.current = false;
            hoverHandlers.onPointerOut(e);
          }}
          onPointerDown={handleKnobPointerDown}
        >
          <cylinderGeometry args={[0.095, 0.095, 0.11, 24]} />
        </mesh>
      </group>

      {/* ── 8. Uncovered Right CNC Control Deck (X in [+0.480, +0.860], Y = 0.270) ── */}
      {/* Top-Deck Swiss Silkscreen Plane */}
      <mesh
        position={[DECK_COL_CX, Y_DECK + 0.0006, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.silkTop}
      >
        <planeGeometry args={[0.38, DECK_D]} />
      </mesh>

      {/* PLAY / PAUSE (r=0.070, bore r=0.078) */}
      <group position={[DECK_COL_CX, Y_DECK, 0.52]}>
        <mesh
          position={[0, 0.0008, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.078, 0.08, 0.0028, 40]} />
        </mesh>
        <mesh
          ref={playBtnRef}
          position={[0, 0.0025, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.07, 0.072, 0.012, 40]} />
          <primitive object={materials.steel} attach="material-0" />
          <primitive object={materials.playBtnFace} attach="material-1" />
          <primitive object={materials.steel} attach="material-2" />
        </mesh>
        <mesh
          position={[0, 0.008, 0]}
          material={materials.hitProxy}
          onClick={triggerTransport('playPress', onTogglePlay)}
          {...hoverHandlers}
        >
          <cylinderGeometry args={[0.078, 0.078, 0.022, 24]} />
        </mesh>
      </group>

      {/* PREV (r=0.050, bore r=0.057) */}
      <group position={[0.588, Y_DECK, 0.345]}>
        <mesh
          position={[0, 0.0008, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.057, 0.059, 0.0028, 32]} />
        </mesh>
        <mesh
          ref={prevBtnRef}
          position={[0, 0.0022, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.05, 0.052, 0.011, 32]} />
          <primitive object={materials.steel} attach="material-0" />
          <primitive object={materials.prevBtnFace} attach="material-1" />
          <primitive object={materials.steel} attach="material-2" />
        </mesh>
        <mesh
          position={[0, 0.008, 0]}
          material={materials.hitProxy}
          onClick={triggerTransport('prevPress', onPrevTrack)}
          {...hoverHandlers}
        >
          <cylinderGeometry args={[0.058, 0.058, 0.022, 20]} />
        </mesh>
      </group>

      {/* NEXT (r=0.050, bore r=0.057) */}
      <group position={[0.752, Y_DECK, 0.345]}>
        <mesh
          position={[0, 0.0008, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.057, 0.059, 0.0028, 32]} />
        </mesh>
        <mesh
          ref={nextBtnRef}
          position={[0, 0.0022, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.05, 0.052, 0.011, 32]} />
          <primitive object={materials.steel} attach="material-0" />
          <primitive object={materials.nextBtnFace} attach="material-1" />
          <primitive object={materials.steel} attach="material-2" />
        </mesh>
        <mesh
          position={[0, 0.008, 0]}
          material={materials.hitProxy}
          onClick={triggerTransport('nextPress', onNextTrack)}
          {...hoverHandlers}
        >
          <cylinderGeometry args={[0.058, 0.058, 0.022, 20]} />
        </mesh>
      </group>

      {/* STOP (r=0.050, bore r=0.057) */}
      <group position={[0.588, Y_DECK, 0.185]}>
        <mesh
          position={[0, 0.0008, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.057, 0.059, 0.0028, 32]} />
        </mesh>
        <mesh
          ref={stopBtnRef}
          position={[0, 0.0022, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.05, 0.052, 0.011, 32]} />
          <primitive object={materials.steel} attach="material-0" />
          <primitive object={materials.stopBtnFace} attach="material-1" />
          <primitive object={materials.steel} attach="material-2" />
        </mesh>
        <mesh
          position={[0, 0.008, 0]}
          material={materials.hitProxy}
          onClick={triggerTransport('stopPress', onStop)}
          {...hoverHandlers}
        >
          <cylinderGeometry args={[0.058, 0.058, 0.022, 20]} />
        </mesh>
      </group>

      {/* OPEN (r=0.050, bore r=0.057, #D97848 release micro-dot integrated on moving cap texture) */}
      <group position={[0.752, Y_DECK, 0.185]}>
        <mesh
          position={[0, 0.0008, 0]}
          material={materials.darkAnodized}
          receiveShadow
        >
          <cylinderGeometry args={[0.057, 0.059, 0.0028, 32]} />
        </mesh>
        <mesh
          ref={openBtnRef}
          position={[0, 0.0022, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.05, 0.052, 0.011, 32]} />
          <primitive object={materials.steel} attach="material-0" />
          <primitive object={materials.openBtnFace} attach="material-1" />
          <primitive object={materials.steel} attach="material-2" />
        </mesh>
        <mesh
          position={[0, 0.008, 0]}
          material={materials.hitProxy}
          onClick={triggerTransport('openPress', onToggleLidOpen)}
          {...hoverHandlers}
        >
          <cylinderGeometry args={[0.058, 0.058, 0.022, 20]} />
        </mesh>
      </group>

      {/* 5x Machined Horizontal Dark Amp Louver Slots (Z in [-0.521, -0.339]) */}
      {LOUVER_ZS.map((lz, idx) => (
        <mesh
          key={`louver-${idx}`}
          position={[DECK_COL_CX, Y_DECK + 0.0002, lz]}
          geometry={geoms.louverSlot}
          material={materials.darkAnodized}
          receiveShadow
        />
      ))}

      {/* ── 9. Right Side I/O Cluster (X = +0.860, Y = 0.158) ── */}
      {/* Right-Side Swiss Silkscreen Plane */}
      <mesh
        position={[DECK_W * 0.5 + 0.0006, DECK_DIM.FASCIA_MID_Y, 0]}
        rotation={[0, Math.PI / 2, 0]}
        material={materials.silkRight}
      >
        <planeGeometry args={[DECK_D, Y_DECK - DECK_DIM.Y_UPPER_BOT]} />
      </mesh>

      {/* 3.5mm PHONES Stainless Jack */}
      <group position={[DECK_W * 0.5, DECK_DIM.SIDE_MID_Y, 0.44]}>
        <mesh
          position={[0.002, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.steel}
          castShadow
        >
          <cylinderGeometry args={[0.032, 0.032, 0.008, 28]} />
        </mesh>
        <mesh
          position={[0.0046, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.sledBlack}
        >
          <cylinderGeometry args={[0.018, 0.018, 0.004, 24]} />
        </mesh>
      </group>

      {/* 24K Gold-Ringed 4.4mm BAL Jack with Machined Specular Chamfer Rim */}
      <group position={[DECK_W * 0.5, DECK_DIM.SIDE_MID_Y, 0.24]}>
        <mesh
          position={[0.0025, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.goldBal}
          castShadow
        >
          <cylinderGeometry args={[0.038, 0.038, 0.009, 32]} />
        </mesh>
        <mesh
          position={[0.0066, 0, 0]}
          rotation={[0, Math.PI / 2, 0]}
          material={materials.goldBal}
        >
          <torusGeometry args={[0.036, 0.0024, 10, 32]} />
        </mesh>
        <mesh
          position={[0.0052, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.sledBlack}
        >
          <cylinderGeometry args={[0.0225, 0.0225, 0.005, 24]} />
        </mesh>
      </group>

      {/* Interactive HOLD Slide Switch */}
      <group position={[DECK_W * 0.5, DECK_DIM.SIDE_MID_Y, -0.03]}>
        <mesh
          position={[-0.001, 0, 0]}
          geometry={geoms.holdFrame}
          material={materials.darkAnodized}
          receiveShadow
        />
        {/* #E85D3B lock indicator dot revealed inside slot when engaged */}
        <mesh
          position={[0.0055, 0, 0.044]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.holdDot}
        >
          <cylinderGeometry args={[0.008, 0.008, 0.003, 16]} />
        </mesh>
        {/* Sliding knurled stainless thumb nub */}
        <group ref={holdNubRef} position={[0.009, 0, 0.03]}>
          <mesh material={materials.steel} castShadow>
            <boxGeometry args={[0.014, 0.04, 0.054]} />
          </mesh>
          <mesh
            position={[0.0072, 0, -0.012]}
            material={materials.darkAnodized}
          >
            <boxGeometry args={[0.002, 0.03, 0.003]} />
          </mesh>
          <mesh position={[0.0072, 0, 0]} material={materials.darkAnodized}>
            <boxGeometry args={[0.002, 0.03, 0.003]} />
          </mesh>
          <mesh
            position={[0.0072, 0, 0.012]}
            material={materials.darkAnodized}
          >
            <boxGeometry args={[0.002, 0.03, 0.003]} />
          </mesh>
        </group>
        {/* Clickable hit proxy for HOLD toggle */}
        <mesh
          position={[0.01, 0, 0]}
          material={materials.hitProxy}
          onClick={(e) => {
            e.stopPropagation();
            setIsHoldLocked((prev) => !prev);
          }}
          {...hoverHandlers}
        >
          <boxGeometry args={[0.032, 0.068, 0.15]} />
        </mesh>
      </group>

      {/* ── 10. Rear Face I/O Cluster & Compliance Plate (Z = -0.730, Y = 0.158) ── */}
      {/* Rear Swiss Compliance Silkscreen Plane */}
      <mesh
        position={[0, DECK_DIM.FASCIA_MID_Y, -DECK_D * 0.5 - 0.0006]}
        rotation={[0, Math.PI, 0]}
        material={materials.silkRear}
      >
        <planeGeometry args={[DECK_W, Y_DECK - DECK_DIM.Y_UPPER_BOT]} />
      </mesh>

      {/* Recessed Chamfered USB-C 5V Stadium Port (X = +0.500) */}
      <group
        position={[0.5, DECK_DIM.SIDE_MID_Y, -DECK_D * 0.5]}
        rotation={[0, Math.PI, 0]}
      >
        <mesh
          position={[0, 0, -0.001]}
          geometry={geoms.usbcBezel}
          material={materials.darkAnodized}
          receiveShadow
        />
        <mesh
          position={[0, 0, 0.0012]}
          geometry={geoms.usbcCavity}
          material={materials.steel}
        />
        <mesh position={[0, 0, 0.0034]} material={materials.sledBlack}>
          <boxGeometry args={[0.074, 0.022, 0.002]} />
        </mesh>
        <mesh position={[0, 0, 0.0048]} material={materials.darkAnodized}>
          <boxGeometry args={[0.066, 0.008, 0.002]} />
        </mesh>
      </group>

      {/* OPT / LINE Combo Jack (X = +0.680) */}
      <group position={[0.68, DECK_DIM.SIDE_MID_Y, -DECK_D * 0.5]}>
        <mesh
          position={[0, 0, -0.002]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.steel}
          castShadow
        >
          <cylinderGeometry args={[0.032, 0.032, 0.007, 28]} />
        </mesh>
        <mesh
          position={[0, 0, -0.0046]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.sledBlack}
        >
          <cylinderGeometry args={[0.018, 0.018, 0.004, 24]} />
        </mesh>
        <mesh
          position={[0, 0, -0.0056]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.optLens}
        >
          <cylinderGeometry args={[0.008, 0.008, 0.003, 16]} />
        </mesh>
      </group>
    </group>
  );
}
