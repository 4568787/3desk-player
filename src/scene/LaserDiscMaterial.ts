import * as THREE from 'three';

export interface LaserDiscUniforms {
  uPrintTex: { value: THREE.Texture };
  uHasCover: { value: number };
  uSpin: { value: number };
  uLaser: { value: number };
  uEnergy: { value: number };
  uEnvMode: { value: number };
  uShadowAmount: { value: number };
  uPrintOpacity: { value: number };
  uKeyDir: { value: THREE.Vector3 };
  uSkyDir: { value: THREE.Vector3 };
}

export type LaserDiscPhysicalMaterial = THREE.MeshPhysicalMaterial & {
  uniforms: LaserDiscUniforms;
};

/**
 * Full-PBR Optical Compact Disc Material built atop THREE.MeshPhysicalMaterial via
 * onBeforeCompile:
 * - Inherits authentic scene.environment PMREM mirror reflections, real shadow-map
 *   reception, polycarbonate clearcoat Fresnel gloss (IOR 1.58), and ACES tone mapping!
 * - Injects physical 5-zone CD micro-features (mirror mastering band, laser-etched IFPI
 *   matrix barcode dashes, concentric track-pause bands, spiral optical data grooves).
 * - Injects model-space tangent-basis multi-order radial diffraction grating (vivid
 *   prismatic rainbow wedges rotating realistically with the disc in any orientation).
 * - Preserves live real-time album artwork & typography silkscreen ink layer (with
 *   realistic ink matte/dielectric contrast against bare aluminum).
 */
export function createLaserDiscMaterial(
  initialPrintTex: THREE.Texture,
  printOpacity = 1.0,
): LaserDiscPhysicalMaterial {
  const uniforms: LaserDiscUniforms = {
    uPrintTex: { value: initialPrintTex },
    uHasCover: { value: 0.0 },
    uSpin: { value: 0.0 },
    uLaser: { value: 0.72 },
    uEnergy: { value: 0.0 },
    uEnvMode: { value: 1 },
    uShadowAmount: { value: 0.28 },
    uPrintOpacity: { value: printOpacity },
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
    side: THREE.DoubleSide,
  }) as LaserDiscPhysicalMaterial;

  material.uniforms = uniforms;
  material.customProgramCacheKey = () => 'tunicate-laser-disc-pbr-v2';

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
        uniform sampler2D uPrintTex;
        uniform float uHasCover;
        uniform float uSpin;
        uniform float uLaser;
        uniform float uEnergy;
        uniform int uEnvMode;
        uniform float uShadowAmount;
        uniform float uPrintOpacity;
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

        // 5-Zone physical CD geometry masks
        float ldDataZone = smoothstep( 0.220, 0.228, ldR ) * smoothstep( 0.584, 0.574, ldR );
        float ldMirrorBand = 1.0 - smoothstep( 0.218, 0.226, ldR );

        // Concentric track-pause lead bands between songs
        float ldBand1 = smoothstep( 0.0045, 0.0, abs( ldR - 0.295 ) );
        float ldBand2 = smoothstep( 0.0038, 0.0, abs( ldR - 0.372 ) );
        float ldBand3 = smoothstep( 0.0038, 0.0, abs( ldR - 0.448 ) );
        float ldBand4 = smoothstep( 0.0045, 0.0, abs( ldR - 0.518 ) );
        float ldTrackBands = clamp( ldBand1 + ldBand2 + ldBand3 + ldBand4, 0.0, 1.0 );

        // Microscopic spiral data pits & grooves
        float ldGrooves = 0.024 * sin( ldR * 480.0 + ldAng * 2.0 ) + 0.012 * sin( ldR * 1080.0 );

        // Inner mirror mastering ring IFPI laser-etched serial barcode dashes
        float ldMatrixMask = smoothstep( 0.194, 0.198, ldR ) * ( 1.0 - smoothstep( 0.210, 0.214, ldR ) );
        float ldMatrixBits = step( 0.45, fract( sin( floor( ldAng * 44.0 ) * 91.7 ) * 43758.5453 ) ) * ldMatrixMask;

        // Zone-accurate aluminum mirror roughness & subtle luminance shift
        roughnessFactor = mix( roughnessFactor, 0.045, ldMirrorBand );
        roughnessFactor = clamp( roughnessFactor + ldGrooves * 0.65 - ldTrackBands * 0.035 + ldMatrixBits * 0.36, 0.035, 0.72 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.94, 0.96, 1.0 ), ldMirrorBand * 0.65 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.18, 0.22 ), ldMatrixBits * 0.72 );
        diffuseColor.rgb += vec3( 0.055 ) * ldTrackBands * ldDataZone;

        // Optional real album artwork & Swiss typography silkscreen print directly on disc face
        float ldInkWeight = 0.0;
        if ( uPrintOpacity > 0.01 ) {
          vec2 pUv = vLocalXY / ( 0.585 * 2.0 ) + 0.5;
          vec4 printTap = texture2D( uPrintTex, pUv );
          ldInkWeight = printTap.a * ( uHasCover > 0.5 ? 0.58 : 0.68 ) * uPrintOpacity * ldDataZone;
          diffuseColor.rgb = mix( diffuseColor.rgb, printTap.rgb, ldInkWeight );
          // UV silkscreen ink is slightly more satin-dielectric than bare mirror aluminum!
          metalnessFactor = mix( metalnessFactor, 0.22, ldInkWeight * 0.78 );
          roughnessFactor = mix( roughnessFactor, 0.34, ldInkWeight * 0.68 );
        }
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
        outgoingLight *= mix( 1.0, ldAnisoMod, ldDataZone * ( 1.0 - ldInkWeight * 0.60 ) );
        outgoingLight += vec3( 0.96, 0.98, 1.02 ) * ( ldAniso1 * 0.28 + ldAniso2 * 0.20 ) * ldDataZone * ( 1.0 - ldInkWeight * 0.55 );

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
        vec3 ldGrating = ldPrism * uLaser * ldBoost * ldAudioPulse * ldDataZone * ( 1.0 - ldInkWeight * 0.58 );

        // Blend vivid rainbow spectral energy while keeping true dark IBL contrast crisp
        outgoingLight = mix( outgoingLight, outgoingLight * 0.68 + ldGrating * 1.18, clamp( length( ldGrating ) * 0.82, 0.0, 0.78 ) );

        // Precision polycarbonate outer bevel + inner mirror step micro-glints
        float ldRimGlint =
          smoothstep( 0.575, 0.585, ldR ) * 0.75 +
          smoothstep( 0.191, 0.185, ldR ) * 0.70 +
          smoothstep( 0.228, 0.224, ldR ) * smoothstep( 0.220, 0.224, ldR ) * 0.35;
        outgoingLight += vec3( 0.92, 0.96, 1.04 ) * ldRimGlint * 0.36;

        // Recessed bay / closed case subtle perimeter shadow occlusion
        float ldEdgeAO = smoothstep( 0.585, 0.47, ldR );
        outgoingLight *= mix( 1.0 - uShadowAmount * 0.34, 1.0, ldEdgeAO );

        #include <opaque_fragment>
        `,
      );
  };

  return material;
}
