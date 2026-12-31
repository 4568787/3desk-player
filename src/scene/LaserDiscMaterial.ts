import * as THREE from 'three';

/**
 * Uniforms of the opaque UV-printed CD label face (`+Y` on the deck, `+Z` in the
 * jewel case). The print canvas is sampled manually inside the fragment shader, so
 * swapping the artwork texture on track change never triggers a shader recompile.
 */
export interface DiscLabelUniforms {
  uPrintTex: { value: THREE.Texture };
  uPrintGain: { value: number };
}

export type DiscLabelPhysicalMaterial = THREE.MeshPhysicalMaterial & {
  uniforms: DiscLabelUniforms;
};

export interface LaserDiscUniforms {
  uLaser: { value: number };
  uEnergy: { value: number };
  uEnvMode: { value: number };
  uShadowAmount: { value: number };
  uKeyDir: { value: THREE.Vector3 };
  uSkyDir: { value: THREE.Vector3 };
}

export type LaserDiscPhysicalMaterial = THREE.MeshPhysicalMaterial & {
  uniforms: LaserDiscUniforms;
};

/**
 * Opaque printed label side of the IEC 60908 Ø 120.0 mm Compact Disc
 * (`r = 0.600`, label annulus `r ∈ [0.225, 0.580]`).
 *
 * Built atop THREE.MeshPhysicalMaterial via onBeforeCompile so the label keeps true
 * scene.environment PMREM response, real shadow reception, clearcoat Fresnel gloss
 * and ACES tone mapping, while the fragment shader adds:
 *  - an opaque satin UV-printed ink layer (`metalness 0.02`, `roughness 0.54–0.59`)
 *    sampled in model space (`vLocalXY * (1 / 1.2) + 0.5` → `r = 0.600 → 0.5`) so the
 *    print rotates with the disc (no uSpin uniform required);
 *  - exposed bare mirror-aluminium rings at `r ∈ [0.225, 0.234]` and `[0.574, 0.582]`
 *    (`metalness 1.0`, `roughness 0.115`) — the physical material contrast that makes
 *    a real CD label read as printed foil rather than a flat sticker.
 *
 * `transparent: false` + `side: THREE.FrontSide` + `depthWrite: true` keep the label
 * inside the single-pass transmission buffer behind the closed PMMA window.
 */
export function createDiscLabelMaterial(
  initialPrintTex: THREE.Texture,
): DiscLabelPhysicalMaterial {
  const uniforms: DiscLabelUniforms = {
    uPrintTex: { value: initialPrintTex },
    uPrintGain: { value: 1.0 },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.62, // matte / satin UV ink
    clearcoat: 0.34,
    clearcoatRoughness: 0.3,
    reflectivity: 0.5,
    envMapIntensity: 0.85,
    transparent: false,
    side: THREE.FrontSide,
    depthWrite: true,
  }) as DiscLabelPhysicalMaterial;

  material.uniforms = uniforms;
  material.customProgramCacheKey = () => 'tunicate-disc-label-pbr-v1';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vLocalXY;`)
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vLocalXY = position.xy;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uPrintTex;
        uniform float uPrintGain;
        varying vec2 vLocalXY;
        `,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `
        #include <metalnessmap_fragment>

        float dlR  = length( vLocalXY );                       // disc radius = 0.600
        vec2  dlUv = vLocalXY * ( 1.0 / 1.2 ) + 0.5;           // canvas maps r 0.600 -> 0.5
        vec4  dlInk = texture2D( uPrintTex, dlUv );
        float dlInkA = clamp( dlInk.a * uPrintGain, 0.0, 1.0 );

        // 1. Opaque satin UV-printed ink layer over white-coated aluminium
        diffuseColor.rgb = mix( diffuseColor.rgb, dlInk.rgb, dlInkA );
        metalnessFactor  = mix( metalnessFactor, 0.02, dlInkA );
        float dlFinePrintScreen = 0.5 + 0.5 * sin( dlR * 1750.0 ); // fine concentric print screen
        roughnessFactor  = mix( roughnessFactor, 0.54 + 0.05 * dlFinePrintScreen, dlInkA );

        // 2. Exposed bare mirror-aluminium rings: inner 0.225..0.234, outer 0.574..0.582
        float dlSilver = max(
          1.0 - smoothstep( 0.2250, 0.2340, dlR ),
          smoothstep( 0.5740, 0.5820, dlR )
        );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.905, 0.930, 0.965 ), dlSilver );
        metalnessFactor  = mix( metalnessFactor, 1.0, dlSilver );
        roughnessFactor  = mix( roughnessFactor, 0.115, dlSilver );
        `,
      );
  };

  return material;
}

/**
 * Full-PBR optical data side of the IEC 60908 Ø 120.0 mm Compact Disc
 * (`r = 0.600`, data zone `0.260..0.580`, mirror band `0.225..0.260`).
 *
 * Inherits authentic scene.environment PMREM mirror reflections, real shadow-map
 * reception, polycarbonate clearcoat Fresnel gloss and ACES tone mapping from
 * THREE.MeshPhysicalMaterial, while onBeforeCompile injects:
 *  - physical 5-zone CD mastering micro-features (mirror mastering band, laser-etched
 *    IFPI matrix barcode dashes at 0.234..0.252, concentric track-pause bands at
 *    0.300 / 0.372 / 0.448 / 0.518, spiral optical data grooves);
 *  - model-space tangent-basis multi-order radial diffraction grating (vivid prismatic
 *    rainbow wedges that rotate realistically with the disc in any orientation);
 *  - precision polycarbonate rim glints (0.592..0.600, 0.230..0.236) and recessed-bay
 *    perimeter occlusion.
 *
 * `transparent: false` + `side: THREE.FrontSide` keep the data face opaque and clean
 * inside the single-pass transmission buffer. The data side carries NO print layer and
 * NO spin uniform (`vLocalXY` is model-space, so it rotates with the mesh).
 */
export function createLaserDiscMaterial(): LaserDiscPhysicalMaterial {
  const uniforms: LaserDiscUniforms = {
    uLaser: { value: 0.72 },
    uEnergy: { value: 0.0 },
    uEnvMode: { value: 1 },
    uShadowAmount: { value: 0.28 },
    uKeyDir: { value: new THREE.Vector3(-0.48, 0.78, 0.42).normalize() },
    uSkyDir: { value: new THREE.Vector3(0.55, 0.68, -0.46).normalize() },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xc4ccd8),
    metalness: 0.96,
    roughness: 0.13,
    clearcoat: 1.0,
    clearcoatRoughness: 0.028,
    reflectivity: 1.0,
    envMapIntensity: 1.52,
    transparent: false,
    side: THREE.FrontSide,
  }) as LaserDiscPhysicalMaterial;

  material.uniforms = uniforms;
  material.customProgramCacheKey = () => 'tunicate-laser-disc-pbr-v3';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    // 1. Vertex Shader: export exact model-space XY and world-space disc tangent basis
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vLocalXY;
        varying vec3 vDiscWorldPos;
        varying vec3 vDiscAxisX;
        varying vec3 vDiscAxisY;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vLocalXY = position.xy;
        vec4 ldWp = modelMatrix * vec4( transformed, 1.0 );
        vDiscWorldPos = ldWp.xyz;
        mat3 ldM3 = mat3( modelMatrix );
        vDiscAxisX = normalize( ldM3 * vec3( 1.0, 0.0, 0.0 ) );
        vDiscAxisY = normalize( ldM3 * vec3( 0.0, 1.0, 0.0 ) );
        `,
      );

    // 2. Fragment Shader: modulate PBR albedo/roughness/metalness per CD zone + inject optical grating
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uLaser;
        uniform float uEnergy;
        uniform int uEnvMode;
        uniform float uShadowAmount;
        uniform vec3 uKeyDir;
        uniform vec3 uSkyDir;

        varying vec2 vLocalXY;
        varying vec3 vDiscWorldPos;
        varying vec3 vDiscAxisX;
        varying vec3 vDiscAxisY;

        vec3 ldSpectralPrism( float t ) {
          vec3 c = 0.50 + 0.50 * cos( 6.28318530 * ( t + vec3( 0.00, 0.33, 0.67 ) ) );
          return pow( clamp( c, vec3( 0.0001 ), vec3( 1.0 ) ), vec3( 1.16 ) );
        }
        `,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `
        #include <metalnessmap_fragment>

        float ldR = length( vLocalXY );
        float ldAng = atan( vLocalXY.y, vLocalXY.x );

        // 5-Zone mastering geometry (IEC 60908 r = 0.600 outer)
        float ldDataZone = smoothstep( 0.256, 0.264, ldR ) * ( 1.0 - smoothstep( 0.572, 0.580, ldR ) ); // 0.260..0.580
        float ldMirrorBand = 1.0 - smoothstep( 0.256, 0.264, ldR );                                      // 0.225..0.260

        // Concentric track-pause lead bands between songs
        float ldBand1 = 1.0 - smoothstep( 0.0, 0.0045, abs( ldR - 0.300 ) );
        float ldBand2 = 1.0 - smoothstep( 0.0, 0.0038, abs( ldR - 0.372 ) );
        float ldBand3 = 1.0 - smoothstep( 0.0, 0.0038, abs( ldR - 0.448 ) );
        float ldBand4 = 1.0 - smoothstep( 0.0, 0.0045, abs( ldR - 0.518 ) );
        float ldTrackBands = clamp( ldBand1 + ldBand2 + ldBand3 + ldBand4, 0.0, 1.0 );

        // Microscopic spiral data pits & grooves
        float ldGrooves = 0.024 * sin( ldR * 480.0 + ldAng * 2.0 ) + 0.012 * sin( ldR * 1080.0 );

        // Inner mirror mastering ring: IFPI laser-etched matrix barcode dashes (0.234..0.252)
        float ldMatrixMask = smoothstep( 0.234, 0.238, ldR ) * ( 1.0 - smoothstep( 0.248, 0.252, ldR ) );
        float ldMatrixBits = step( 0.45, fract( sin( floor( ldAng * 44.0 ) * 91.7 ) * 43758.5453 ) ) * ldMatrixMask;

        // Zone-accurate aluminum mirror roughness & subtle luminance shift
        roughnessFactor = mix( roughnessFactor, 0.045, ldMirrorBand );
        roughnessFactor = clamp( roughnessFactor + ldGrooves * 0.65 - ldTrackBands * 0.035 + ldMatrixBits * 0.36, 0.035, 0.72 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.94, 0.96, 1.0 ), ldMirrorBand * 0.65 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.18, 0.22 ), ldMatrixBits * 0.72 );
        diffuseColor.rgb += vec3( 0.055 ) * ldTrackBands * ldDataZone;
        `,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // Full model-space radial & circular groove tangent vectors in world space
        vec3 ldV = normalize( cameraPosition - vDiscWorldPos );
        float ldCa = cos( ldAng );
        float ldSa = sin( ldAng );
        vec3 ldBx = normalize( vDiscAxisX );
        vec3 ldBy = normalize( vDiscAxisY );
        vec3 ldRadialW = normalize( ldBx * ldCa + ldBy * ldSa );
        vec3 ldGrooveW = normalize( -ldBx * ldSa + ldBy * ldCa );

        float ldViewAng = atan( dot( ldV, ldBy ), dot( ldV, ldBx ) );
        float ldRadialSheen = 0.5 + 0.5 * cos( 2.0 * ( ldAng - ldViewAng ) + 0.48 );

        // Anisotropic brushed butterfly sheen reinforcing real PMREM IBL mirror reflections
        vec3 ldH1 = normalize( uKeyDir + ldV );
        vec3 ldH2 = normalize( uSkyDir + ldV );
        float ldHDotG1 = dot( ldH1, ldGrooveW );
        float ldHDotR1 = dot( ldH1, ldRadialW );
        float ldHDotG2 = dot( ldH2, ldGrooveW );
        float ldHDotR2 = dot( ldH2, ldRadialW );

        float ldAniso1 = exp( -( ldHDotG1 * ldHDotG1 ) / 0.032 - ( ldHDotR1 * ldHDotR1 ) / 0.58 );
        float ldAniso2 = exp( -( ldHDotG2 * ldHDotG2 ) / 0.044 - ( ldHDotR2 * ldHDotR2 ) / 0.64 );

        // Subtle anisotropic light/dark butterfly modulation over true PBR IBL reflection
        float ldAnisoMod = mix( 0.62, 1.22, ldRadialSheen );
        outgoingLight *= mix( 1.0, ldAnisoMod, ldDataZone );
        outgoingLight += vec3( 0.96, 0.98, 1.02 ) * ( ldAniso1 * 0.28 + ldAniso2 * 0.20 ) * ldDataZone;

        // Physical Multi-Order Radial Optical Diffraction Grating (vivid rainbow wedges!)
        // Explicit squaring avoids GLSL ES 3.00 pow(negative, 2.0) NaN on ANGLE/D3D11!
        float ldDiffSin1 = abs( dot( ldV, ldRadialW ) + dot( uKeyDir, ldRadialW ) );
        float ldDiffSin2 = abs( dot( ldV, ldRadialW ) + dot( uSkyDir, ldRadialW ) );

        float ldG1 = ldHDotG1 * 2.55;
        float ldG2 = ldHDotG2 * 2.25;
        float ldFan1 = exp( -( ldG1 * ldG1 ) ) * smoothstep( 0.05, 0.88, ldDiffSin1 );
        float ldFan2 = exp( -( ldG2 * ldG2 ) ) * smoothstep( 0.05, 0.88, ldDiffSin2 );
        float ldDiagSin = sin( 2.0 * ( ldAng - ldViewAng ) + 0.86 );
        float ldFan3 = pow( max( 0.0001, 1.0 - abs( ldDiagSin ) ), 4.8 );

        float ldPhase1 = ldDiffSin1 * 2.05 + ldR * 1.32 + 0.15 * sin( ldAng * 2.0 ) + uEnergy * 0.10;
        float ldPhase2 = ldDiffSin2 * 1.72 - ldR * 0.94 + 0.44;
        float ldPhase3 = ldR * 2.20 + ( ldAng - ldViewAng ) / 3.14159265 + ldDiffSin1 * 0.82;

        vec3 ldPrism =
          ldSpectralPrism( ldPhase1 ) * ldFan1 * 0.92 +
          ldSpectralPrism( ldPhase2 ) * ldFan2 * 0.74 +
          ldSpectralPrism( ldPhase3 ) * ldFan3 * 0.62;

        float ldBoost = uEnvMode == 2 ? 1.28 : ( uEnvMode == 1 ? 1.18 : 1.02 );
        float ldAudioPulse = 1.0 + uEnergy * 0.28;
        vec3 ldGrating = ldPrism * uLaser * ldBoost * ldAudioPulse * ldDataZone;

        // Blend vivid rainbow spectral energy while keeping true dark IBL contrast crisp
        outgoingLight = mix( outgoingLight, outgoingLight * 0.68 + ldGrating * 1.18, clamp( length( ldGrating ) * 0.82, 0.0, 0.78 ) );

        // Precision polycarbonate outer bevel + inner mirror step micro-glints (0.592..0.600 / 0.230..0.236)
        float ldInnerGlint = smoothstep( 0.230, 0.233, ldR ) * ( 1.0 - smoothstep( 0.233, 0.236, ldR ) );
        float ldRimGlint =
          smoothstep( 0.592, 0.600, ldR ) * 0.75 +
          ( 1.0 - smoothstep( 0.230, 0.236, ldR ) ) * 0.70 +
          ldInnerGlint * 0.35;
        outgoingLight += vec3( 0.92, 0.96, 1.04 ) * ldRimGlint * 0.36;

        // Recessed bay / closed case subtle perimeter shadow occlusion (the real well shadow does the rest)
        float ldEdgeAO = 1.0 - smoothstep( 0.48, 0.600, ldR );
        float ldShadow = clamp( uShadowAmount, 0.0, 0.15 );
        outgoingLight *= mix( 1.0 - ldShadow * 0.34, 1.0, ldEdgeAO );

        #include <opaque_fragment>
        `,
      );
  };

  return material;
}
