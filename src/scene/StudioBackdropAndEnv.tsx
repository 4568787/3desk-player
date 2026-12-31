import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HorizontalBlurShader, VerticalBlurShader } from 'three-stdlib';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { StageHardwareMode, StageLightingPreset } from '../types/audio';
import { createStudioTabletopDatumTexture } from './microTextures';

const BACKDROP_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BACKDROP_FRAGMENT = /* glsl */ `
  uniform int uMode;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    vec3 col = vec3(0.02);

    if (uMode == 0) {
      // Twilight Architectural Tech Exhibition Hall: deep matte slate-graphite walls
      // with soft diffused zenith skylight (never harsh spotlight blobs)
      col = mix(vec3(0.026, 0.032, 0.046), vec3(0.064, 0.080, 0.116), smoothstep(-0.22, 0.82, d.y));
      float canopy = exp(-length((d.xy - vec2(0.16, 0.44)) * vec2(1.15, 1.25)) * 1.45);
      col += mix(vec3(0.14, 0.22, 0.38), vec3(0.34, 0.42, 0.58), canopy) * canopy * 0.68;
      float warmMist = exp(-length((d.xy - vec2(-0.38, 0.24)) * 1.35) * 1.5);
      col += vec3(0.20, 0.16, 0.13) * warmMist * 0.30;
    } else if (uMode == 1) {
      // Swiss Rationalist Daylight Pavilion: warm drafting vellum sweep with subtle
      // contrast depth so alabaster hardware and cotton-paper booklets separate crisply
      vec3 lowerWall = vec3(0.835, 0.850, 0.808);
      vec3 upperCanopy = vec3(0.935, 0.945, 0.902);
      col = mix(lowerWall, upperCanopy, smoothstep(-0.25, 0.66, d.y));
      float softPool = exp(-length((d.xy - vec2(-0.08, 0.38)) * 1.15) * 1.28);
      col += vec3(0.024, 0.022, 0.018) * softPool;
    } else {
      // Prism Immersive Exhibition Room: silky atmospheric cyan & plum-indigo light wash
      col = mix(vec3(0.022, 0.024, 0.040), vec3(0.056, 0.050, 0.098), smoothstep(-0.30, 0.78, d.y));
      float washL = exp(-length((d.xy - vec2(-0.38, 0.28)) * 1.25) * 1.35);
      float washR = exp(-length((d.xy - vec2(0.38, 0.34)) * 1.25) * 1.35);
      col += vec3(0.08, 0.22, 0.32) * washL * 0.68;
      col += vec3(0.20, 0.13, 0.36) * washR * 0.68;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Gaussian-feathered silk softbox diffuser texture: creates broad, silky studio light
 * transitions across brushed aluminum and curved PMMA chamfers without rectangular CG edges.
 */
function createFeatheredSoftboxTexture(
  innerColor: string,
  midColor: string,
  outerColor: string,
): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  const g = ctx.createRadialGradient(
    S * 0.5,
    S * 0.5,
    S * 0.05,
    S * 0.5,
    S * 0.5,
    S * 0.5,
  );
  g.addColorStop(0.0, innerColor);
  g.addColorStop(0.46, midColor);
  g.addColorStop(0.80, outerColor);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-contrast studio product photography PMREM generator:
 * Combines broad feathered silk softboxes with close-in matte dark negative-fill
 * photography flags ("black flags") and a front-facing fill card.
 * Low PMREM pre-blur (0.012) preserves razor-crisp architectural bright/dark specular
 * cut-lines across acrylic bevels, stainless CNC knobs, and the IBL mirror laser CD!
 */
function buildExhibitionSoftPMREM(
  gl: THREE.WebGLRenderer,
  mode: StageLightingPreset,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(gl);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  const addSoftbox = (
    w: number,
    h: number,
    tex: THREE.CanvasTexture,
    intensity: number,
    pos: [number, number, number],
  ) => {
    const geom = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: new THREE.Color(intensity, intensity, intensity),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    disposables.push(geom, mat);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  const addBlackFlag = (
    w: number,
    h: number,
    hex: number,
    opacity: number,
    pos: [number, number, number],
  ) => {
    const geom = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      transparent: opacity < 1,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.push(geom, mat);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  const whiteSilk = createFeatheredSoftboxTexture(
    'rgba(255,254,249,1)',
    'rgba(255,252,244,0.82)',
    'rgba(248,246,238,0.20)',
  );
  const warmSilk = createFeatheredSoftboxTexture(
    'rgba(255,236,204,1)',
    'rgba(255,222,178,0.75)',
    'rgba(255,210,152,0.16)',
  );
  const coolSilk = createFeatheredSoftboxTexture(
    'rgba(220,236,255,1)',
    'rgba(184,210,254,0.76)',
    'rgba(142,178,242,0.16)',
  );
  disposables.push(whiteSilk, warmSilk, coolSilk);

  if (mode === 'daylight') {
    // Authentic Product Photography Cyclorama + Negative-Fill Black Flags!
    // Calm neutral dome prevents blown-out 95% white fog; black flags carve crisp optical PMMA edges!
    envScene.background = new THREE.Color(0xcbd0c8);

    // 1. Primary overhead silk softbox canopy (slightly angled for sculptural falloff)
    addSoftbox(20, 18, whiteSilk, 1.72, [-0.8, 8.2, 1.2]);
    // 2. Broad front-left main diffusion panel
    addSoftbox(12, 9, whiteSilk, 1.32, [-6.4, 3.8, 5.0]);
    // 3. Soft warm champagne counter-bounce on right-rear
    addSoftbox(11, 8, warmSilk, 1.02, [6.8, 3.0, -4.0]);
    // 4. Dedicated front bounce card so CNC stainless knob & OLED glass read silky metal
    addSoftbox(12, 6, whiteSilk, 0.92, [0.8, 2.0, 7.6]);

    // 5. High-absorption studio BLACK FLAGS (negative fill!) flanking left, right, rear-upper
    // AND subtle camera-side dark strips so vertical mirror CDs & acrylic bevels gain rich contrast!
    addBlackFlag(4.8, 12.0, 0x0d0f16, 0.96, [-6.0, 1.2, -0.8]);
    addBlackFlag(4.6, 12.0, 0x10121a, 0.94, [6.2, 1.2, 0.6]);
    addBlackFlag(16.0, 2.4, 0x151822, 0.88, [0.0, 3.2, -7.2]);
    addBlackFlag(14.0, 1.8, 0x1a1d26, 0.72, [0.0, -3.5, 4.5]);
    addBlackFlag(3.2, 8.5, 0x12151f, 0.92, [-3.6, 1.6, 6.2]);
    addBlackFlag(2.8, 8.0, 0x161924, 0.88, [3.4, 1.2, 6.4]);
  } else if (mode === 'twilight') {
    // Architectural Dark Tech Exhibition: rich contrast + dedicated front soft fill for CNC knob!
    // Calibrated overhead/right softboxes keep anodized right-deck satin without clipping to white.
    envScene.background = new THREE.Color(0x090c14);
    addSoftbox(16, 14, coolSilk, 1.42, [4.2, 6.4, -5.0]);
    addSoftbox(14, 11, whiteSilk, 1.44, [-5.6, 5.2, 4.6]);
    addSoftbox(12, 9, warmSilk, 1.02, [-6.0, 2.4, -4.6]);
    addSoftbox(14, 10, coolSilk, 0.72, [5.8, 2.8, 5.0]);
    // Dedicated soft front-facing museum fill strip so brushed volume knob gleams silver instead of black!
    addSoftbox(11, 6, whiteSilk, 1.18, [1.2, 1.6, 7.4]);
    addSoftbox(14, 7, whiteSilk, 0.64, [0.0, 8.6, 1.4]);
    // Crisp dark architectural baffle strips to keep acrylic reflections razor-structured
    addBlackFlag(4.0, 10.0, 0x040509, 1.0, [-6.8, 1.5, 0.2]);
    addBlackFlag(4.0, 10.0, 0x040509, 1.0, [6.8, 1.5, -0.2]);
  } else {
    // Prism Immersive Tech Exhibition: atmospheric cyan / plum / Tunicate lime walls + clean front fill
    const cyanSilk = createFeatheredSoftboxTexture(
      'rgba(168,244,255,1)',
      'rgba(112,222,255,0.74)',
      'rgba(70,180,235,0.16)',
    );
    const violetSilk = createFeatheredSoftboxTexture(
      'rgba(220,178,255,1)',
      'rgba(176,128,255,0.74)',
      'rgba(128,88,220,0.16)',
    );
    const limeSilk = createFeatheredSoftboxTexture(
      'rgba(240,249,195,1)',
      'rgba(226,242,168,0.72)',
      'rgba(190,218,124,0.15)',
    );
    disposables.push(cyanSilk, violetSilk, limeSilk);

    envScene.background = new THREE.Color(0x070810);
    addSoftbox(15, 13, cyanSilk, 1.68, [-6.2, 4.0, 4.2]);
    addSoftbox(15, 13, violetSilk, 1.58, [6.2, 4.0, 3.6]);
    addSoftbox(18, 15, limeSilk, 1.38, [0.0, 8.4, 1.4]);
    addSoftbox(11, 6, whiteSilk, 1.08, [1.0, 1.8, 7.4]);
  }

  // Sharp yet creamy studio pre-blur (0.012) preserves crisp acrylic edges & brushed metal specular rolloff!
  const rt = pmrem.fromScene(envScene, 0.012);
  disposables.forEach((d) => d.dispose());
  pmrem.dispose();
  return rt;
}

interface ShadowLayerResources {
  renderTarget: THREE.WebGLRenderTarget;
  renderTargetBlur: THREE.WebGLRenderTarget;
  planeGeometry: THREE.PlaneGeometry;
  blurPlane: THREE.Mesh;
  depthMaterial: THREE.MeshDepthMaterial;
  colorUniform: { value: THREE.Color };
  horizontalBlurMaterial: THREE.ShaderMaterial;
  verticalBlurMaterial: THREE.ShaderMaterial;
  displayMaterial: THREE.MeshBasicMaterial;
  camera: THREE.OrthographicCamera;
  dispose: () => void;
}

function createContactShadowLayer(
  scale: number,
  resolution: number,
  far: number,
  initialColor: string,
  initialOpacity: number,
): ShadowLayerResources {
  const renderTarget = new THREE.WebGLRenderTarget(resolution, resolution);
  const renderTargetBlur = new THREE.WebGLRenderTarget(resolution, resolution);
  renderTarget.texture.generateMipmaps = false;
  renderTargetBlur.texture.generateMipmaps = false;

  const planeGeometry = new THREE.PlaneGeometry(scale, scale).rotateX(
    Math.PI / 2,
  );
  const blurPlane = new THREE.Mesh(planeGeometry);
  blurPlane.visible = false;

  const colorUniform = { value: new THREE.Color(initialColor) };
  const depthMaterial = new THREE.MeshDepthMaterial();
  depthMaterial.depthTest = false;
  depthMaterial.depthWrite = false;
  depthMaterial.customProgramCacheKey = () => 'tunicate-contact-shadow-depth-v1';
  depthMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.ucolor = colorUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        'uniform vec3 ucolor;\nvoid main() {',
      )
      .replace(
        'vec4( vec3( 1.0 - fragCoordZ ), opacity );',
        'vec4( ucolor * fragCoordZ * 2.0, ( 1.0 - fragCoordZ ) * 1.0 );',
      );
  };

  const horizontalBlurMaterial = new THREE.ShaderMaterial(HorizontalBlurShader);
  const verticalBlurMaterial = new THREE.ShaderMaterial(VerticalBlurShader);
  horizontalBlurMaterial.depthTest = false;
  verticalBlurMaterial.depthTest = false;

  const displayMaterial = new THREE.MeshBasicMaterial({
    map: renderTarget.texture,
    transparent: true,
    opacity: initialOpacity,
    depthWrite: false,
  });

  const half = scale * 0.5;
  const camera = new THREE.OrthographicCamera(
    -half,
    half,
    half,
    -half,
    0,
    far,
  );

  return {
    renderTarget,
    renderTargetBlur,
    planeGeometry,
    blurPlane,
    depthMaterial,
    colorUniform,
    horizontalBlurMaterial,
    verticalBlurMaterial,
    displayMaterial,
    camera,
    dispose: () => {
      renderTarget.dispose();
      renderTargetBlur.dispose();
      planeGeometry.dispose();
      depthMaterial.dispose();
      horizontalBlurMaterial.dispose();
      verticalBlurMaterial.dispose();
      displayMaterial.dispose();
    },
  };
}

function blurShadowLayer(
  gl: THREE.WebGLRenderer,
  layer: ShadowLayerResources,
  amount: number,
) {
  layer.blurPlane.visible = true;
  layer.blurPlane.material = layer.horizontalBlurMaterial;
  layer.horizontalBlurMaterial.uniforms.tDiffuse.value =
    layer.renderTarget.texture;
  layer.horizontalBlurMaterial.uniforms.h.value = amount / 256;
  gl.setRenderTarget(layer.renderTargetBlur);
  gl.render(layer.blurPlane, layer.camera);

  layer.blurPlane.material = layer.verticalBlurMaterial;
  layer.verticalBlurMaterial.uniforms.tDiffuse.value =
    layer.renderTargetBlur.texture;
  layer.verticalBlurMaterial.uniforms.v.value = amount / 256;
  gl.setRenderTarget(layer.renderTarget);
  gl.render(layer.blurPlane, layer.camera);
  layer.blurPlane.visible = false;
}

/**
 * Leak-free dual-layer contact shadows (replaces drei's ContactShadows which never
 * disposes its render targets or plane geometries on remount/color change).
 * Allocates both render targets ONCE, updates tint/opacity in-place with zero GPU
 * allocations, re-bakes cleanly over 3 frames whenever mode/preset/lid changes,
 * and explicitly disposes every geometry, shader, and render target on unmount.
 */
function DualExhibitionContactShadows({
  preset,
  hardwareMode,
  caseOpen,
}: {
  preset: StageLightingPreset;
  hardwareMode: StageHardwareMode;
  caseOpen: boolean;
}) {
  const { gl, scene } = useThree();
  const groupRef = useRef<THREE.Group | null>(null);
  const framesLeftRef = useRef(3);

  const layers = useMemo(() => {
    const tight = createContactShadowLayer(6.2, 512, 0.36, '#1c1828', 0.78);
    const broad = createContactShadowLayer(7.6, 256, 1.9, '#2e2a3c', 0.38);
    return { tight, broad };
  }, []);

  useEffect(() => {
    return () => {
      layers.tight.dispose();
      layers.broad.dispose();
    };
  }, [layers]);

  useEffect(() => {
    const isDay = preset === 'daylight';
    layers.tight.colorUniform.value.set(isDay ? '#1c1828' : '#020308');
    layers.tight.displayMaterial.opacity = isDay ? 0.78 : 0.86;
    layers.broad.colorUniform.value.set(isDay ? '#2e2a3c' : '#03050a');
    layers.broad.displayMaterial.opacity = isDay ? 0.38 : 0.48;
    // Re-bake over 3 frames once React mounts/positions the updated hardware state.
    framesLeftRef.current = 3;
  }, [layers, preset, hardwareMode, caseOpen]);

  useFrame(() => {
    if (framesLeftRef.current <= 0 || !groupRef.current) return;
    framesLeftRef.current -= 1;

    const prevBg = scene.background;
    const prevOverride = scene.overrideMaterial;
    const prevTarget = gl.getRenderTarget();

    groupRef.current.visible = false;
    scene.background = null;

    // 1. Tight base-seam crevice shadow (blur 0.42, far 0.36)
    scene.overrideMaterial = layers.tight.depthMaterial;
    gl.setRenderTarget(layers.tight.renderTarget);
    gl.render(scene, layers.tight.camera);
    blurShadowLayer(gl, layers.tight, 0.42);
    blurShadowLayer(gl, layers.tight, 0.42 * 0.4);

    // 2. Broad velvety ambient exhibition floor occlusion (blur 2.2, far 1.90)
    scene.overrideMaterial = layers.broad.depthMaterial;
    gl.setRenderTarget(layers.broad.renderTarget);
    gl.render(scene, layers.broad.camera);
    blurShadowLayer(gl, layers.broad, 2.2);
    blurShadowLayer(gl, layers.broad, 2.2 * 0.4);

    gl.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    groupRef.current.visible = true;
  });

  return (
    <group ref={groupRef}>
      <group position={[0, -0.3192, 0]} rotation-x={Math.PI / 2}>
        <mesh
          geometry={layers.tight.planeGeometry}
          material={layers.tight.displayMaterial}
          scale={[1, -1, 1]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
        <primitive object={layers.tight.camera} />
      </group>
      <group position={[0, -0.3198, 0]} rotation-x={Math.PI / 2}>
        <mesh
          geometry={layers.broad.planeGeometry}
          material={layers.broad.displayMaterial}
          scale={[1, -1, 1]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
        <primitive object={layers.broad.camera} />
      </group>
    </group>
  );
}

export function StudioBackdropAndEnv({
  preset,
  shadowExtent = 1.95,
  hardwareMode = 'duo',
  caseOpen = false,
}: {
  preset: StageLightingPreset;
  /** Per-mode key-light shadow frustum half-extent (tightens texel size for the 30 mm deck). */
  shadowExtent?: number;
  hardwareMode?: StageHardwareMode;
  caseOpen?: boolean;
}) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const rt = buildExhibitionSoftPMREM(gl, preset);
    scene.environment = rt.texture;
    gl.toneMappingExposure =
      preset === 'daylight' ? 0.92 : preset === 'prism' ? 1.04 : 1.02;
    return () => {
      if (scene.environment === rt.texture) {
        scene.environment = null;
      }
      rt.dispose();
    };
  }, [gl, scene, preset]);

  const backdropMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uMode: { value: 1 },
        },
        vertexShader: BACKDROP_VERTEX,
        fragmentShader: BACKDROP_FRAGMENT,
      }),
    [],
  );

  // Satin architectural display tabletop receiving real key-light shadows
  const tabletopMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: 0xf4f6ea,
        metalness: 0.0,
        roughness: 0.46,
        clearcoat: 0.16,
        clearcoatRoughness: 0.34,
        envMapIntensity: 0.28,
        transparent: true,
        opacity: 0.94,
      }),
    [],
  );

  const tabletopAlphaMap = useMemo(() => {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.16, S / 2, S / 2, S * 0.5);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.58, '#e0e0e0');
    g.addColorStop(1, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }, []);

  const datumTex = useMemo(() => createStudioTabletopDatumTexture(), []);
  const datumMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: datumTex,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    [datumTex],
  );

  useEffect(() => {
    tabletopMat.alphaMap = tabletopAlphaMap;
    tabletopMat.needsUpdate = true;
  }, [tabletopMat, tabletopAlphaMap]);

  useEffect(() => {
    backdropMat.uniforms.uMode.value =
      preset === 'twilight' ? 0 : preset === 'daylight' ? 1 : 2;

    if (preset === 'daylight') {
      tabletopMat.color.setHex(0xf3f5ea);
      tabletopMat.roughness = 0.46;
      tabletopMat.clearcoat = 0.16;
      tabletopMat.clearcoatRoughness = 0.34;
      tabletopMat.envMapIntensity = 0.28;
      tabletopMat.opacity = 0.94;
    } else if (preset === 'twilight') {
      tabletopMat.color.setHex(0x0b0f18);
      tabletopMat.roughness = 0.42;
      tabletopMat.clearcoat = 0.26;
      tabletopMat.clearcoatRoughness = 0.34;
      tabletopMat.envMapIntensity = 0.42;
      tabletopMat.opacity = 0.94;
    } else {
      tabletopMat.color.setHex(0x080a12);
      tabletopMat.roughness = 0.40;
      tabletopMat.clearcoat = 0.28;
      tabletopMat.clearcoatRoughness = 0.32;
      tabletopMat.envMapIntensity = 0.44;
      tabletopMat.opacity = 0.94;
    }
    tabletopMat.needsUpdate = true;
  }, [preset, backdropMat, tabletopMat]);

  useEffect(() => {
    return () => {
      backdropMat.dispose();
      tabletopMat.dispose();
      tabletopAlphaMap.dispose();
      datumMat.dispose();
      datumTex.dispose();
    };
  }, [backdropMat, tabletopMat, tabletopAlphaMap, datumMat, datumTex]);

  return (
    <>
      {/* Controlled Hemisphere Fill (lowered from 0.95 to 0.42 in daylight so real shadows & planes sculpt cleanly!) */}
      <hemisphereLight
        args={[
          preset === 'daylight'
            ? '#FCFDF5'
            : preset === 'prism'
              ? '#D4E8FF'
              : '#DCE8FF',
          preset === 'daylight'
            ? '#C8C8BD'
            : preset === 'prism'
              ? '#171526'
              : '#151924',
          preset === 'daylight' ? 0.42 : 0.38,
        ]}
      />

      {/* Primary Sculpting Key Light with Real 2048x2048 Soft Shadow Map! */}
      <directionalLight
        position={[-2.6, 5.6, 3.4]}
        intensity={preset === 'daylight' ? 1.48 : 1.38}
        color={preset === 'daylight' ? '#FFFDF7' : '#F0F5FF'}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={3.5}
        shadow-camera-far={11.0}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-bias={-0.0003}
        shadow-normalBias={0.010}
      />

      {/* Soft Front-Right Gallery Counter-Fill (illuminates front knob & OLED bezel cleanly) */}
      <directionalLight
        position={[3.8, 3.0, 3.2]}
        intensity={preset === 'daylight' ? 0.46 : 0.56}
        color={preset === 'prism' ? '#E4F2B8' : '#FFEED8'}
      />

      {/* Architectural Back Separation Rim Light */}
      <directionalLight
        position={[2.2, 4.2, -3.8]}
        intensity={preset === 'daylight' ? 0.44 : 0.88}
        color={preset === 'prism' ? '#C4A8FF' : '#C6DCFF'}
      />

      {/* Seamless Diffused Exhibition Gallery Dome */}
      <mesh material={backdropMat}>
        <sphereGeometry args={[28, 32, 24]} />
      </mesh>

      {/* Satin Soft-Reflection Exhibition Tabletop Receiving Real Key Shadows */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.322, 0]}
        material={tabletopMat}
        receiveShadow
      >
        <circleGeometry args={[6.4, 72]} />
      </mesh>

      {/* Whisper-Subtle Swiss Architectural Polar Datum Reticle on STUDIO Tabletop */}
      {preset === 'daylight' ? (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -0.3208, 0]}
          material={datumMat}
        >
          <planeGeometry args={[5.8, 5.8]} />
        </mesh>
      ) : null}

      {/* Leak-free Dual-Layer Exhibition Contact Shadows (re-bakes cleanly in-place with 0 allocations):
          1) Tight base-seam crevice shadow grounding chassis feet & easel lip
          2) Broad velvety ambient exhibition floor occlusion */}
      <DualExhibitionContactShadows
        preset={preset}
        hardwareMode={hardwareMode}
        caseOpen={caseOpen}
      />
    </>
  );
}

/**
 * 4x MSAA HDR Selective Bloom Composer:
 * Uses an explicit multisampled HalfFloat WebGLRenderTarget so diagonal acrylic edges,
 * circular CNC bezels, and OLED borders stay razor-smooth with zero staircase aliasing!
 *
 * Also reports read-only main-pass draw-call telemetry (`onMainPassStats`) for Stage QA.
 * three.js counts shadow-map + transmission-RT draws inside the same `renderer.render()`
 * call, so the main beauty pass is isolated by counting only draws that target the
 * composer's beauty buffer while the RenderPass is active. Rendering is never altered.
 */
export function SelectiveBloomComposer({
  preset,
  onMainPassStats,
}: {
  preset: StageLightingPreset;
  onMainPassStats?: (calls: number, triangles: number) => void;
}) {
  const { gl, scene, camera, size, viewport } = useThree();
  const statsCallbackRef = useRef(onMainPassStats);

  useEffect(() => {
    statsCallbackRef.current = onMainPassStats;
  }, [onMainPassStats]);

  const { composer, bloomPass, outputPass, renderTarget, renderPass } = useMemo(
    () => {
      const maxSamples = gl.capabilities.isWebGL2
        ? Math.min(4, gl.capabilities.maxSamples || 0)
        : 0;
      const rt = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(size.width * viewport.dpr)),
        Math.max(1, Math.floor(size.height * viewport.dpr)),
        {
          type: THREE.HalfFloatType,
          samples: maxSamples,
        },
      );

      const comp = new EffectComposer(gl, rt);
      const pass = new RenderPass(scene, camera);
      comp.addPass(pass);
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(
          Math.max(1, Math.floor(size.width * viewport.dpr)),
          Math.max(1, Math.floor(size.height * viewport.dpr)),
        ),
        0.12,
        0.66,
        1.38,
      );
      const out = new OutputPass();
      comp.addPass(bloom);
      comp.addPass(out);
      return {
        composer: comp,
        bloomPass: bloom,
        outputPass: out,
        renderTarget: rt,
        renderPass: pass,
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [gl, scene, camera],
  );

  // Read-only main-pass draw-call probe (restored on unmount / composer rebuild).
  useEffect(() => {
    const info = gl.info;
    const originalRenderBufferDirect = gl.renderBufferDirect;
    const originalPassRender = renderPass.render;
    const capture = {
      active: false,
      target: null as THREE.WebGLRenderTarget | null,
      calls: 0,
      triangles: 0,
    };

    const patchedRenderBufferDirect: typeof gl.renderBufferDirect = (
      ...args
    ) => {
      if (capture.active && gl.getRenderTarget() === capture.target) {
        const callsBefore = info.render.calls;
        const trianglesBefore = info.render.triangles;
        originalRenderBufferDirect.apply(gl, args);
        capture.calls += info.render.calls - callsBefore;
        capture.triangles += info.render.triangles - trianglesBefore;
        return;
      }
      originalRenderBufferDirect.apply(gl, args);
    };

    gl.renderBufferDirect = patchedRenderBufferDirect;
    renderPass.render = function patchedMainPassRender(
      renderer: THREE.WebGLRenderer,
      writeBuffer: THREE.WebGLRenderTarget,
      readBuffer: THREE.WebGLRenderTarget,
      deltaTime: number,
      maskActive: boolean,
    ) {
      capture.calls = 0;
      capture.triangles = 0;
      capture.target = renderPass.renderToScreen ? null : readBuffer;
      capture.active = true;
      try {
        originalPassRender.call(
          renderPass,
          renderer,
          writeBuffer,
          readBuffer,
          deltaTime,
          maskActive,
        );
      } finally {
        capture.active = false;
        capture.target = null;
        // Fall back to the whole render-call totals if isolation ever yields nothing.
        const calls = capture.calls > 0 ? capture.calls : info.render.calls;
        const triangles =
          capture.calls > 0 ? capture.triangles : info.render.triangles;
        statsCallbackRef.current?.(calls, triangles);
      }
    };

    return () => {
      gl.renderBufferDirect = originalRenderBufferDirect;
      renderPass.render = originalPassRender;
    };
  }, [gl, renderPass]);

  useEffect(() => {
    composer.setPixelRatio(viewport.dpr);
    composer.setSize(size.width, size.height);
    bloomPass.setSize(
      Math.max(1, Math.floor(size.width * viewport.dpr)),
      Math.max(1, Math.floor(size.height * viewport.dpr)),
    );
  }, [composer, bloomPass, size.width, size.height, viewport.dpr]);

  useEffect(() => {
    if (preset === 'twilight') {
      // High threshold ensures metallic speculars never bloom white; only OLED & pinhole LED glow.
      bloomPass.strength = 0.09;
      bloomPass.radius = 0.62;
      bloomPass.threshold = 1.75;
    } else if (preset === 'daylight') {
      bloomPass.strength = 0.06;
      bloomPass.radius = 0.62;
      bloomPass.threshold = 1.78;
    } else {
      bloomPass.strength = 0.14;
      bloomPass.radius = 0.68;
      bloomPass.threshold = 1.48;
    }
  }, [preset, bloomPass]);

  useEffect(() => {
    return () => {
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose();
      renderTarget.dispose();
    };
  }, [composer, bloomPass, outputPass, renderTarget]);

  useFrame(() => {
    composer.render();
  }, 1);

  return null;
}
