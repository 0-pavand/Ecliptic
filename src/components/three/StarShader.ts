import * as THREE from 'three';

/**
 * Custom GLSL Shaders for ECLIPTIC Optical Photometry Stars & Transiting Worlds
 *
 * 1. Stellar Photosphere: Physical quadratic limb darkening + 3D animated convective
 *    plasma granulation (zero UV seams) + subtle sunspot/faculae activity.
 * 2. Coronal Halo: Additive Fresnel atmospheric limb glow.
 * 3. Exoplanet Backlit Atmosphere: Dark occulting disk with subtle backlit limb
 *    refraction ring during stellar transit.
 */

export const STAR_VERTEX_SHADER = /* glsl */ `
  varying vec3 vObjectPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vObjectPos = position;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uLimbColor;
  uniform float uLimbU1;
  uniform float uLimbU2;
  uniform float uActivity;

  varying vec3 vObjectPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  // Compact 3D hash & value noise for seamless spherical plasma granulation
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3D(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);

    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);

    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float val = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      val += amp * noise3D(p);
      p = p * 2.07 + vec3(0.13, -0.17, 0.11);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);

    // Physical radial limb darkening: mu = cos(theta)
    float mu = clamp(dot(N, V), 0.0, 1.0);
    float oneMinusMu = 1.0 - mu;
    float limbDarkening = clamp(
      1.0 - uLimbU1 * oneMinusMu - uLimbU2 * oneMinusMu * oneMinusMu,
      0.16,
      1.0
    );

    // Slowly rotating convective granulation cells
    float rot = uTime * 0.045;
    float c = cos(rot);
    float s = sin(rot);
    vec3 p = normalize(vObjectPos);
    vec3 rotPos = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);

    float coarse = fbm(rotPos * 3.8 + vec3(0.0, uTime * 0.06, -uTime * 0.04));
    float fine = fbm(rotPos * 9.5 + vec3(coarse * 1.4, -uTime * 0.11, uTime * 0.08));
    float plasma = mix(coarse, fine, 0.55);

    // Occasional dark magnetic starspot regions + bright faculae ridges
    float spots = smoothstep(0.24, 0.36, coarse);
    float faculae = smoothstep(0.68, 0.86, fine) * (0.4 + 0.6 * oneMinusMu);

    // Compose photosphere temperature gradient
    vec3 surfaceColor = mix(uLimbColor, uMidColor, smoothstep(0.18, 0.68, limbDarkening));
    surfaceColor = mix(surfaceColor, uCoreColor, smoothstep(0.55, 0.98, limbDarkening * (0.85 + 0.3 * plasma)));

    // Apply granulation contrast and subtle spots
    surfaceColor *= (0.84 + 0.28 * plasma) * mix(1.0, 0.72 + 0.28 * spots, uActivity);
    surfaceColor += uCoreColor * faculae * 0.22;

    // Final calibrated photosphere intensity
    surfaceColor *= (0.32 + 0.88 * limbDarkening);

    gl_FragColor = vec4(surfaceColor, 1.0);
  }
`;

export const CORONA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CORONA_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uGlowColor;
  uniform float uIntensity;

  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    // BackSide shell: soft radial bloom peaking near stellar limb and fading outward
    float ndv = abs(dot(N, V));
    float rim = pow(clamp(ndv, 0.0, 1.0), 3.4);
    float alpha = rim * uIntensity;
    gl_FragColor = vec4(uGlowColor * alpha, alpha);
  }
`;

export const PLANET_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const PLANET_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uStarPos;
  uniform vec3 uSurfaceColor;
  uniform vec3 uAtmoColor;

  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 L = normalize(uStarPos - vWorldPos);
    vec3 Vview = normalize(vViewPos);
    vec3 Nview = normalize(vNormalView);

    float ndl = max(dot(N, L), 0.0);
    float fresnel = pow(1.0 - clamp(dot(Nview, Vview), 0.0, 1.0), 3.2);

    // Nightside remains crisp deep obsidian silhouette against solar disk;
    // backlit rim glows subtly when transiting in front of the star
    float backlit = pow(max(dot(-Nview, normalize(vec3(0.0, 0.0, -1.0))), 0.0), 0.5);
    vec3 dayColor = uSurfaceColor * (0.04 + 0.92 * pow(ndl, 0.85));
    vec3 rimGlow = uAtmoColor * fresnel * (0.32 + 0.55 * backlit + 0.35 * ndl);

    gl_FragColor = vec4(dayColor + rimGlow, 1.0);
  }
`;

export function createStarUniforms(variant: 'solar' | 'companion' = 'solar') {
  if (variant === 'companion') {
    // Cooler K/M-dwarf binary companion star (amber-crimson)
    return {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color('#FDE68A') },
      uMidColor: { value: new THREE.Color('#EA580C') },
      uLimbColor: { value: new THREE.Color('#881337') },
      uLimbU1: { value: 0.48 },
      uLimbU2: { value: 0.22 },
      uActivity: { value: 0.85 },
    };
  }
  // G-type Kepler host star (starlight bone core -> solar amber -> deep copper limb)
  return {
    uTime: { value: 0 },
    uCoreColor: { value: new THREE.Color('#FFF7E0') },
    uMidColor: { value: new THREE.Color('#F59E0B') },
    uLimbColor: { value: new THREE.Color('#9A3412') },
    uLimbU1: { value: 0.44 },
    uLimbU2: { value: 0.24 },
    uActivity: { value: 0.55 },
  };
}
