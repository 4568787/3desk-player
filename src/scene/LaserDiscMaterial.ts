import * as THREE from 'three';

const LASER_DISC_VERTEX = /* glsl */ `
  varying vec2 vLocalXY;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vLocalXY = position.xy;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const LASER_DISC_FRAGMENT = /* glsl */ `
  uniform sampler2D uPrintTex;
  uniform float uHasCover;
  uniform float uSpin;
  uniform float uLaser;
  uniform float uEnergy;
  uniform int uEnvMode;
  uniform float uShadowAmount;
  uniform vec3 uKeyDir;
  uniform vec3 uSkyDir;

  varying vec2 vLocalXY;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  const float PI = 3.14159265;
  const float TAU = 6.28318530;

  // Vivid yet refined holographic diffraction grating spectrum
  vec3 spectralPrism(float t) {
    vec3 c = 0.50 + 0.50 * cos(TAU * (t + vec3(0.00, 0.33, 0.67)));
    return pow(clamp(c, 0.0, 1.0), vec3(1.16));
  }

  void main() {
    float r = length(vLocalXY);
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Radial & concentric micro-groove tangent vectors in world space
    float ang = atan(vLocalXY.y, vLocalXY.x);
    vec3 upRef = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 bx = normalize(cross(upRef, N));
    vec3 by = cross(N, bx);
    float ca = cos(ang);
    float sa = sin(ang);
    vec3 radialW = normalize(bx * ca + by * sa);
    vec3 grooveW = normalize(-bx * sa + by * ca);

    // Opposing anisotropic brushed-aluminum butterfly specular lobes
    vec3 H1 = normalize(uKeyDir + V);
    vec3 H2 = normalize(uSkyDir + V);
    vec3 H3 = normalize(normalize(vec3(0.18, -0.52, 0.84)) + V);

    float hDotG1 = dot(H1, grooveW);
    float hDotR1 = dot(H1, radialW);
    float aniso1 = exp(-(hDotG1 * hDotG1) / 0.024 - (hDotR1 * hDotR1) / 0.48);

    float hDotG2 = dot(H2, grooveW);
    float hDotR2 = dot(H2, radialW);
    float aniso2 = exp(-(hDotG2 * hDotG2) / 0.036 - (hDotR2 * hDotR2) / 0.56);

    float hDotG3 = dot(H3, grooveW);
    float aniso3 = exp(-(hDotG3 * hDotG3) / 0.055);

    // Microscopic spiral optical tracks
    float microTracks = 0.028 * sin(r * 420.0 + ang * 2.0) + 0.014 * sin(r * 980.0);

    // High-contrast liquid gunmetal-to-silver base reacting cleanly to active studio theme
    vec3 silverDark = uEnvMode == 1 ? vec3(0.24, 0.27, 0.33) : vec3(0.08, 0.10, 0.14);
    vec3 silverMid  = uEnvMode == 1 ? vec3(0.66, 0.70, 0.76) : vec3(0.35, 0.40, 0.48);
    vec3 skyTint    = uEnvMode == 2 ? vec3(0.50, 0.86, 1.06) : vec3(0.62, 0.76, 0.98);
    vec3 keyCol     = uEnvMode == 2 ? vec3(0.94, 0.98, 0.76) : vec3(0.95, 0.97, 1.02);

    float radialSheen = 0.5 + 0.5 * cos(2.0 * (ang - atan(V.y, V.x)) + 0.55);
    vec3 metalCol = mix(silverDark, silverMid, 0.22 + 0.78 * pow(radialSheen, 1.35)) + microTracks;

    metalCol += keyCol * aniso1 * (0.70 + uEnergy * 0.18);
    metalCol += skyTint * aniso2 * (0.60 + uEnergy * 0.15);
    metalCol += vec3(0.75, 0.82, 0.94) * aniso3 * 0.20;

    // Inner Mirror Band (0.185..0.222) vs Optical Data Pit Zone (0.222..0.580)
    float isDataZone = smoothstep(0.218, 0.226, r) * smoothstep(0.584, 0.574, r);
    float mirrorBand = 1.0 - smoothstep(0.215, 0.225, r);
    metalCol = mix(
      metalCol,
      mix(silverDark * 0.6, vec3(0.86, 0.91, 0.98), aniso1 + radialSheen * 0.5),
      mirrorBand * 0.65
    );

    // Physical Diffraction Grating Laser Iridescence
    float diffSin1 = abs(dot(V, radialW) + dot(uKeyDir, radialW));
    float diffSin2 = abs(dot(V, radialW) + dot(uSkyDir, radialW));

    float gratingFan1 = exp(-pow(hDotG1 * 2.2, 2.0)) * smoothstep(0.08, 0.90, diffSin1);
    float gratingFan2 = exp(-pow(hDotG2 * 2.0, 2.0)) * smoothstep(0.08, 0.90, diffSin2);
    float diagAngle = sin(2.0 * (ang + uSpin * 0.15) - dot(V, radialW) * 2.8);
    float gratingFan3 = pow(max(0.0, 1.0 - abs(diagAngle)), 3.2);

    float phase1 = diffSin1 * 1.85 + r * 1.15 + 0.18 * sin(ang * 2.0) + uEnergy * 0.12;
    float phase2 = diffSin2 * 1.55 - r * 0.85 + 0.48;
    float phase3 = r * 1.9 + ang / PI + diffSin1 * 0.9;

    vec3 prism1 = spectralPrism(phase1) * gratingFan1;
    vec3 prism2 = spectralPrism(phase2) * gratingFan2;
    vec3 prism3 = spectralPrism(phase3) * gratingFan3 * 0.55;

    float prismBoost = uEnvMode == 2 ? 1.45 : (uEnvMode == 1 ? 1.12 : 1.05);
    float audioPulse = 1.0 + uEnergy * 0.35;
    vec3 laserCol = (prism1 * 0.82 + prism2 * 0.68 + prism3) * uLaser * prismBoost * audioPulse * isDataZone;
    metalCol = mix(metalCol, metalCol * 0.55 + laserCol * 1.25, clamp(length(laserCol) * 0.85, 0.0, 0.82));

    // Real Album Cover + Track Metadata Silkscreened directly on spinning disc
    vec2 pUv = vLocalXY / (0.585 * 2.0) + 0.5;
    vec4 printTap = texture2D(uPrintTex, pUv);
    float printWeight = uHasCover > 0.5 ? 0.66 : 0.72;
    // Metallic silkscreen retains silver specular highlights over the printed cover art
    vec3 printedMetallic = printTap.rgb * (0.55 + 0.52 * radialSheen) + laserCol * 0.32;
    metalCol = mix(metalCol, printedMetallic, printTap.a * printWeight * isDataZone);

    // Crisp outer polycarbonate rim & inner mirror step glints
    float rimGlint = smoothstep(0.573, 0.585, r) + smoothstep(0.194, 0.185, r) * 0.8;
    metalCol += vec3(0.85, 0.92, 1.05) * rimGlint * 0.55;

    // Subtle occlusion shadow near perimeter when seated inside closed case
    float edgeAO = smoothstep(0.585, 0.47, r);
    metalCol *= mix(1.0 - uShadowAmount * 0.28, 1.0, edgeAO);

    gl_FragColor = vec4(metalCol, 1.0);
  }
`;

/**
 * Opaque (transparent: false) anisotropic brushed-silver + diffraction grating laser CD shader.
 * Keeping this material opaque guarantees Three.js's transmission pass refracts the spinning
 * laser disc cleanly THROUGH the closed PMMA acrylic jewel case front lid.
 */
export function createLaserDiscMaterial(
  initialPrintTex: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    side: THREE.DoubleSide,
    uniforms: {
      uPrintTex: { value: initialPrintTex },
      uHasCover: { value: 0.0 },
      uSpin: { value: 0.0 },
      uLaser: { value: 0.72 },
      uEnergy: { value: 0.0 },
      uEnvMode: { value: 0 },
      uShadowAmount: { value: 0.35 },
      uKeyDir: { value: new THREE.Vector3(-0.55, 0.68, 0.48).normalize() },
      uSkyDir: { value: new THREE.Vector3(0.58, 0.66, -0.45).normalize() },
    },
    vertexShader: LASER_DISC_VERTEX,
    fragmentShader: LASER_DISC_FRAGMENT,
  });
}
