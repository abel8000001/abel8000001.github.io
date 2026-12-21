import * as THREE from "three";
import { createMorseSampler } from "../lib/MorseCode";
import type { SceneObject } from "../types/SceneObject";

export type Earth = SceneObject & {
  globe: THREE.Mesh;
  setUserRotation: (yaw: number, pitch: number) => void;
  setReducedMotion: (reduced: boolean) => void;
};

export type EarthOptions = {
  dayMap: THREE.Texture;
  nightMap: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  cloudsMap: THREE.Texture;
  lightDirection: THREE.Vector3;

  radius?: number;
  cloudRadiusOffset?: number;
  haloScale?: number;

  tiltDegrees?: number;

  globeRotationSpeed?: number;
  cloudRotationSpeed?: number;

  cloudOpacity?: number;
  segments?: number;
  haloSegments?: number;
};

const GLOBE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  varying vec3 vLocalDir;

  void main() {
    vUv = uv;
    vLocalDir = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GLOBE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uDayMap;
  uniform sampler2D uNightMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uRoughnessMap;
  uniform sampler2D uCloudsMap;
  uniform vec3 uLightDirection;
  uniform float uTime;
  uniform float uCloudOffsetU;
  uniform float uShimmerStrength;
  uniform vec3 uBeaconDir;
  uniform float uBeaconPulse;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  varying vec3 vLocalDir;

  vec3 perturbNormal(vec3 N, vec3 pos, vec2 uv, vec3 mapN) {
    vec3 dp1 = dFdx(pos);
    vec3 dp2 = dFdy(pos);
    vec2 duv1 = dFdx(uv);
    vec2 duv2 = dFdy(uv);

    vec3 dp2perp = cross(dp2, N);
    vec3 dp1perp = cross(N, dp1);
    vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
    vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;

    float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
    mat3 tbn = mat3(T * invmax, B * invmax, N);
    return normalize(tbn * mix(vec3(0.0, 0.0, 1.0), mapN, 0.45));
  }

  void main() {
    vec3 geomN = normalize(vWorldNormal);
    vec3 localDir = normalize(vLocalDir);
    vec3 V = normalize(cameraPosition - vWorldPosition);
    vec3 L = normalize(uLightDirection);

    vec3 mapN = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
    vec3 N = perturbNormal(geomN, vWorldPosition, vUv, mapN);

    float ndotl = dot(N, L);
    float moonlit = clamp((ndotl + 0.35) / 1.35, 0.0, 1.0);

    vec3 dayTex = texture2D(uDayMap, vUv).rgb;
    vec3 nightTex = texture2D(uNightMap, vUv).rgb;
    float roughness = texture2D(uRoughnessMap, vUv).g;
    float gloss = clamp(1.0 - roughness, 0.0, 1.0);

    vec3 H = normalize(L + V);
    float specPower = mix(14.0, 56.0, gloss);
    float specBase = pow(max(dot(N, H), 0.0), specPower) * gloss;
    float fresnel = pow(1.0 - max(dot(geomN, V), 0.0), 3.4);

    // Lightweight seam-free 3D trigonometric scintillation
    float pA =
      sin(dot(localDir, vec3(53.0, 31.0, -41.0))) * 2.1 +
      cos(dot(localDir, vec3(-29.0, 61.0, 47.0))) * 2.1 +
      sin(dot(localDir, vec3(37.0, -43.0, 59.0))) * 1.9;
    float pB =
      sin(dot(localDir, vec3(113.0, -79.0, 89.0))) * 2.4 +
      cos(dot(localDir, vec3(71.0, 127.0, -97.0))) * 2.4;
    float waveA = sin(uTime * 2.4 + pA);
    float glint = pow(0.5 + 0.5 * sin(uTime * 4.3 + pB), 3.0);

    float nightLuma = dot(nightTex, vec3(0.299, 0.587, 0.114));
    float baseSwing = mix(0.45, 0.28, smoothstep(0.18, 0.88, nightLuma));
    float glintBoost = mix(0.75, 0.32, smoothstep(0.18, 0.88, nightLuma)) * glint;
    float limbFactor = 1.0 + fresnel * 0.55;
    float shimmer = max(
      0.35,
      1.0 + (waveA * baseSwing + glintBoost - 0.18) * limbFactor * uShimmerStrength
    );
    float tintMix = clamp(0.45 + waveA * 0.35 + glint * 0.45, 0.0, 1.0);
    vec3 nightTint = mix(
      vec3(1.14, 0.82, 0.46),
      vec3(1.32, 1.12, 0.88),
      mix(0.5, tintMix, uShimmerStrength)
    );

    // Softly dim city lights beneath drifting cloud wisps
    float cloudCover = texture2D(uCloudsMap, vec2(vUv.x - uCloudOffsetU, vUv.y)).r;
    float cloudAtten = 1.0 - cloudCover * 0.42;

    // Medellin, Colombia ("HOME" Morse beacon)
    float beaconDist = length(localDir - uBeaconDir);
    float medellinCityMask = exp(-pow(beaconDist / 0.011, 2.0));
    float beaconCore = exp(-pow(beaconDist / 0.0055, 2.0));
    float beaconHalo = exp(-pow(beaconDist / 0.018, 2.0));
    float beaconCloudAtten = mix(1.0, cloudAtten, 0.25);

    float cityMod = mix(
      shimmer * cloudAtten,
      mix(0.22, 1.25, uBeaconPulse) * beaconCloudAtten,
      medellinCityMask
    );
    vec3 cityTint = mix(nightTint, vec3(1.20, 0.98, 0.72), medellinCityMask);
    vec3 beaconLight =
      vec3(1.0, 0.92, 0.74) * beaconCore * 1.55 +
      vec3(1.0, 0.74, 0.36) * beaconHalo * 0.45;

    vec3 color = dayTex * vec3(0.045, 0.075, 0.145) * (0.45 + 0.85 * moonlit);
    color += vec3(0.58, 0.78, 1.0) * specBase * 0.22;
    color += nightTex * cityTint * 1.55 * cityMod;
    color += beaconLight * uBeaconPulse * beaconCloudAtten;
    color += vec3(0.24, 0.58, 1.0) * fresnel * 0.42;

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const HALO_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uLightDirection;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPosition);
    vec3 L = normalize(uLightDirection);

    // On BackSide shell (radius 1.075), -dot(N, V) is 0 at outer limb and ~0.367 at planet rim
    float t = clamp(-dot(N, V) / 0.37, 0.0, 1.0);
    float rim = pow(t, 2.5);
    float nocturnalSide = mix(0.42, 0.88, smoothstep(-0.5, 0.6, dot(N, L)));

    vec3 color = mix(
      vec3(0.14, 0.36, 0.82),
      vec3(0.28, 0.66, 1.0),
      nocturnalSide
    );

    gl_FragColor = vec4(color, rim * nocturnalSide * 0.78);
  }
`;

function latLonToSphereDir(latDeg: number, lonDeg: number): THREE.Vector3 {
  const u = (lonDeg + 180) / 360;
  const v = (latDeg + 90) / 180;
  const phi = u * Math.PI * 2;
  const theta = (1 - v) * Math.PI;
  return new THREE.Vector3(
    -Math.cos(phi) * Math.sin(theta),
    Math.cos(theta),
    Math.sin(phi) * Math.sin(theta)
  ).normalize();
}

export function createEarth({
  dayMap,
  nightMap,
  normalMap,
  roughnessMap,
  cloudsMap,
  lightDirection,

  radius = 1,
  cloudRadiusOffset = 0.012,
  haloScale = 1.075,

  tiltDegrees = 15,

  globeRotationSpeed = 0.12,
  cloudRotationSpeed = 0.16,

  cloudOpacity = 0.34,
  segments = 64,
  haloSegments = 32,
}: EarthOptions): Earth {
  const group = new THREE.Group();
  const baseTilt = THREE.MathUtils.degToRad(tiltDegrees);
  let userYaw = 0;
  let userPitch = 0;
  let shaderTime = 0;
  let reducedMotion = false;

  const lightUniform = lightDirection.clone().normalize();
  const medellinDir = latLonToSphereDir(6.2442, -75.5812);
  const homeMorse = createMorseSampler("HOME");

  cloudsMap.wrapS = THREE.RepeatWrapping;
  cloudsMap.needsUpdate = true;

  const globeGeometry = new THREE.SphereGeometry(radius, segments, segments);
  const globeMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: dayMap },
      uNightMap: { value: nightMap },
      uNormalMap: { value: normalMap },
      uRoughnessMap: { value: roughnessMap },
      uCloudsMap: { value: cloudsMap },
      uLightDirection: { value: lightUniform },
      uTime: { value: 0 },
      uCloudOffsetU: { value: 0 },
      uShimmerStrength: { value: 1 },
      uBeaconDir: { value: medellinDir },
      uBeaconPulse: { value: 0 },
    },
    vertexShader: GLOBE_VERTEX_SHADER,
    fragmentShader: GLOBE_FRAGMENT_SHADER,
    toneMapped: true,
  });

  const globe = new THREE.Mesh(globeGeometry, globeMaterial);

  const cloudsGeometry = new THREE.SphereGeometry(
    radius + cloudRadiusOffset,
    segments,
    segments
  );
  const cloudsMaterial = new THREE.MeshStandardMaterial({
    color: 0x9ec4f0,
    alphaMap: cloudsMap,
    transparent: true,
    opacity: cloudOpacity,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.1,
    depthWrite: false,
  });

  const clouds = new THREE.Mesh(cloudsGeometry, cloudsMaterial);

  const haloGeometry = new THREE.SphereGeometry(
    radius * haloScale,
    haloSegments,
    haloSegments
  );
  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uLightDirection: { value: lightUniform },
    },
    vertexShader: HALO_VERTEX_SHADER,
    fragmentShader: HALO_FRAGMENT_SHADER,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const halo = new THREE.Mesh(haloGeometry, haloMaterial);

  group.rotation.x = baseTilt;
  group.add(globe, clouds, halo);

  const update = (elapsed: number, delta: number) => {
    shaderTime += delta;
    group.rotation.x = baseTilt + userPitch;
    globe.rotation.y = elapsed * globeRotationSpeed + userYaw;
    clouds.rotation.y = elapsed * cloudRotationSpeed + userYaw;

    globeMaterial.uniforms.uTime.value = shaderTime;
    globeMaterial.uniforms.uCloudOffsetU.value =
      (clouds.rotation.y - globe.rotation.y) / (Math.PI * 2);
    globeMaterial.uniforms.uShimmerStrength.value = reducedMotion ? 0 : 1;
    globeMaterial.uniforms.uBeaconPulse.value = reducedMotion
      ? 0.65
      : homeMorse.sample(shaderTime);
  };

  const setUserRotation = (yaw: number, pitch: number) => {
    userYaw = yaw;
    userPitch = pitch;
  };

  const setReducedMotion = (reduced: boolean) => {
    reducedMotion = reduced;
  };

  const dispose = () => {
    globeGeometry.dispose();
    cloudsGeometry.dispose();
    haloGeometry.dispose();

    globeMaterial.dispose();
    cloudsMaterial.dispose();
    haloMaterial.dispose();
  };

  return {
    group,
    globe,
    update,
    setUserRotation,
    setReducedMotion,
    dispose,
  };
}
