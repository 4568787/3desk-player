import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { StageLightingPreset } from '../types/audio';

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
      // Twilight Studio: moody obsidian interior + glowing twilight sky window upper-right + subtle warm concrete beam
      col = mix(vec3(0.014, 0.017, 0.026), vec3(0.038, 0.048, 0.072), smoothstep(-0.15, 0.75, d.y));
      float skySpot = exp(-length((d.xy - vec2(0.30, 0.34)) * vec2(1.75, 1.55)) * 2.2) * smoothstep(-0.3, 0.35, -d.z);
      vec3 twilightBlue = mix(vec3(0.30, 0.45, 0.84), vec3(0.76, 0.88, 1.0), smoothstep(0.32, 0.85, skySpot));
      col += twilightBlue * skySpot * 0.96;

      float sil = smoothstep(0.22, 0.02, abs((d.x + d.y * 0.38) - 0.54)) * skySpot;
      col *= (1.0 - sil * 0.72);

      float warmBeam = exp(-pow((d.x * 0.72 + d.y * 0.68 + 0.10) * 3.8, 2.0)) * smoothstep(-0.1, 0.65, d.y) * smoothstep(0.25, -0.5, d.x);
      col += vec3(0.46, 0.38, 0.32) * warmBeam * 0.55;
      col *= smoothstep(-0.45, 0.08, d.y) * 0.78 + 0.22;
    } else if (uMode == 1) {
      // Swiss Daylight Gallery: warm #F6F8EC alabaster cyclorama matching Tunicate vellum
      col = mix(vec3(0.88, 0.90, 0.84), vec3(0.965, 0.973, 0.925), smoothstep(-0.30, 0.65, d.y));
    } else {
      // Prism Lab Obsidian Darkroom with cool cyan & violet studio wash
      col = mix(vec3(0.012, 0.014, 0.022), vec3(0.036, 0.034, 0.068), smoothstep(-0.25, 0.70, d.y));
      float auraL = exp(-length((d.xy - vec2(-0.42, 0.24)) * 2.0) * 2.1);
      float auraR = exp(-length((d.xy - vec2(0.42, 0.34)) * 1.9) * 2.1);
      col += vec3(0.10, 0.32, 0.44) * auraL * 0.75;
      col += vec3(0.30, 0.18, 0.48) * auraR * 0.75;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const FLOOR_VERTEX = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FLOOR_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRingGlow;
  uniform float uOpacity;
  varying vec2 vXZ;

  void main() {
    float r = length(vXZ);
    float pedShadow = smoothstep(1.12, 1.56, r);
    float ringBounce = exp(-pow((r - 1.32) * 1.4, 2.0)) * 0.24;
    vec3 col = uColor * (0.45 + 0.55 * pedShadow) + uRingGlow * ringBounce;
    float alpha = (1.0 - smoothstep(1.6, 5.2, r)) * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function buildProceduralStudioPMREM(
  gl: THREE.WebGLRenderer,
  mode: StageLightingPreset,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(gl);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  const addPanel = (
    w: number,
    h: number,
    color: THREE.Color,
    pos: [number, number, number],
  ) => {
    const geom = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ color });
    disposables.push(geom, mat);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  if (mode === 'twilight') {
    envScene.background = new THREE.Color(0x06080e);
    addPanel(13, 10, new THREE.Color(0.55, 0.76, 1.35).multiplyScalar(3.4), [5.5, 5.2, -6.5]);
    addPanel(1.5, 12, new THREE.Color(1.0, 0.99, 0.98).multiplyScalar(6.5), [-7.5, 2.5, 4.2]);
    addPanel(11, 1.4, new THREE.Color(0.95, 0.98, 1.05).multiplyScalar(4.8), [0.5, 8.2, 4.8]);
    addPanel(6, 5, new THREE.Color(0.92, 0.78, 0.66).multiplyScalar(1.6), [-6.5, 4.2, -5.5]);
    addPanel(1.2, 10, new THREE.Color(0.74, 0.88, 1.15).multiplyScalar(3.8), [7.8, 1.2, 3.8]);
  } else if (mode === 'daylight') {
    envScene.background = new THREE.Color(0xd5dbd4);
    addPanel(16, 12, new THREE.Color(1, 1, 1).multiplyScalar(3.2), [0, 8.5, 1.5]);
    // Dark architectural contrast flags so clear acrylic & chrome CD sculpt crisply on light paper
    addPanel(4.5, 11, new THREE.Color(0x131624), [-6.8, 1.8, 2.2]);
    addPanel(4.2, 11, new THREE.Color(0x1a192c), [7.0, 2.0, -1.2]);
    addPanel(1.4, 10, new THREE.Color(0.96, 0.99, 0.88).multiplyScalar(5.2), [-5.2, 3.8, 5.8]);
  } else {
    envScene.background = new THREE.Color(0x05060b);
    addPanel(1.4, 13, new THREE.Color(0.40, 0.92, 1.25).multiplyScalar(5.6), [-7.2, 2.5, 3.8]);
    addPanel(1.5, 12, new THREE.Color(0.90, 0.48, 1.28).multiplyScalar(5.2), [7.2, 3.4, 3.2]);
    addPanel(11, 1.5, new THREE.Color(0.94, 0.98, 0.76).multiplyScalar(4.8), [0.0, 8.2, 2.0]);
  }

  const rt = pmrem.fromScene(envScene, 0.02);
  disposables.forEach((d) => d.dispose());
  pmrem.dispose();
  return rt;
}

export function StudioBackdropAndEnv({
  preset,
}: {
  preset: StageLightingPreset;
}) {
  const { gl, scene } = useThree();

  // Build & bind offline procedural HDR studio PMREM environment per preset
  useEffect(() => {
    const rt = buildProceduralStudioPMREM(gl, preset);
    scene.environment = rt.texture;
    gl.toneMappingExposure =
      preset === 'daylight' ? 0.98 : preset === 'prism' ? 1.08 : 1.04;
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
          uMode: { value: 0 },
        },
        vertexShader: BACKDROP_VERTEX,
        fragmentShader: BACKDROP_FRAGMENT,
      }),
    [],
  );

  const floorMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uColor: { value: new THREE.Color(0x07090f) },
          uRingGlow: { value: new THREE.Color(0.28, 0.42, 0.68) },
          uOpacity: { value: 0.94 },
        },
        vertexShader: FLOOR_VERTEX,
        fragmentShader: FLOOR_FRAGMENT,
      }),
    [],
  );

  useEffect(() => {
    backdropMat.uniforms.uMode.value =
      preset === 'twilight' ? 0 : preset === 'daylight' ? 1 : 2;

    if (preset === 'twilight') {
      floorMat.uniforms.uColor.value.setHex(0x07090f);
      floorMat.uniforms.uRingGlow.value.setRGB(0.28, 0.42, 0.68);
      floorMat.uniforms.uOpacity.value = 0.94;
    } else if (preset === 'daylight') {
      floorMat.uniforms.uColor.value.setHex(0xd4d9ce);
      floorMat.uniforms.uRingGlow.value.setRGB(0.36, 0.34, 0.52);
      floorMat.uniforms.uOpacity.value = 0.54;
    } else {
      floorMat.uniforms.uColor.value.setHex(0x05060b);
      floorMat.uniforms.uRingGlow.value.setRGB(0.55, 0.62, 0.35);
      floorMat.uniforms.uOpacity.value = 0.95;
    }
  }, [preset, backdropMat, floorMat]);

  useEffect(() => {
    return () => {
      backdropMat.dispose();
      floorMat.dispose();
    };
  }, [backdropMat, floorMat]);

  const upLightColor =
    preset === 'prism'
      ? '#F0F9C3'
      : preset === 'daylight'
        ? '#FFFFFF'
        : '#D4E6FF';
  const upLightIntensity =
    preset === 'prism' ? 0.55 : preset === 'daylight' ? 0.28 : 0.45;

  return (
    <>
      <directionalLight
        position={[-2.6, 3.8, 3.4]}
        intensity={preset === 'daylight' ? 1.8 : 2.0}
        color="#F6F9FF"
      />
      <directionalLight
        position={[3.2, 3.4, -2.5]}
        intensity={preset === 'daylight' ? 1.1 : 1.6}
        color={preset === 'prism' ? '#B58CFF' : '#9BC0FF'}
      />
      <pointLight
        position={[0.0, 0.34, -0.18]}
        intensity={upLightIntensity}
        distance={2.6}
        decay={2}
        color={upLightColor}
      />
      <ambientLight
        intensity={preset === 'daylight' ? 0.42 : 0.25}
        color="#DCE6FF"
      />

      {/* Shallow-DOF Bokeh Studio Dome */}
      <mesh material={backdropMat}>
        <sphereGeometry args={[28, 32, 24]} />
      </mesh>

      {/* Seamless Radial-Faded Studio Floor aligned cleanly beneath the pedestal base */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.321, 0]}
        material={floorMat}
      >
        <circleGeometry args={[6.0, 64]} />
      </mesh>
    </>
  );
}

/**
 * Selective high-threshold UnrealBloomPass composer so only HDR acrylic crystal edges
 * and the inlaid pedestal light ring bloom gently without washing out the laser CD.
 */
export function SelectiveBloomComposer({
  preset,
}: {
  preset: StageLightingPreset;
}) {
  const { gl, scene, camera, size, viewport } = useThree();

  const { composer, bloomPass } = useMemo(() => {
    const comp = new EffectComposer(gl);
    comp.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.width), Math.max(1, size.height)),
      0.24,
      0.38,
      1.06,
    );
    comp.addPass(bloom);
    comp.addPass(new OutputPass());
    return { composer: comp, bloomPass: bloom };
    // Recreate composer only when core renderer/scene/camera change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => {
    composer.setPixelRatio(viewport.dpr);
    composer.setSize(size.width, size.height);
    bloomPass.setSize(size.width, size.height);
  }, [composer, bloomPass, size.width, size.height, viewport.dpr]);

  useEffect(() => {
    if (preset === 'twilight') {
      bloomPass.strength = 0.24;
      bloomPass.radius = 0.38;
      bloomPass.threshold = 1.06;
    } else if (preset === 'daylight') {
      bloomPass.strength = 0.08;
      bloomPass.radius = 0.30;
      bloomPass.threshold = 1.25;
    } else {
      bloomPass.strength = 0.30;
      bloomPass.radius = 0.42;
      bloomPass.threshold = 1.02;
    }
  }, [preset, bloomPass]);

  useEffect(() => {
    return () => {
      composer.dispose();
    };
  }, [composer]);

  useFrame(() => {
    composer.render();
  }, 1);

  return null;
}
