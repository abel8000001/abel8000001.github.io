import * as THREE from "three";
import type { SceneObject } from "../types/SceneObject";

export type Earth = SceneObject & {
  globe: THREE.Mesh;
  setUserRotation: (yaw: number, pitch: number) => void;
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
};

const GLOBE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vUv = uv;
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
  uniform vec3 uLightDirection;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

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

    vec3 color = dayTex * vec3(0.045, 0.075, 0.145) * (0.45 + 0.85 * moonlit);
    color += vec3(0.58, 0.78, 1.0) * specBase * 0.22;
    color += nightTex * vec3(1.18, 0.96, 0.70) * 1.55;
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
}: EarthOptions): Earth {
  const group = new THREE.Group();
  const baseTilt = THREE.MathUtils.degToRad(tiltDegrees);
  let userYaw = 0;
  let userPitch = 0;

  const lightUniform = lightDirection.clone().normalize();

  const globeGeometry = new THREE.SphereGeometry(radius, segments, segments);
  const globeMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: dayMap },
      uNightMap: { value: nightMap },
      uNormalMap: { value: normalMap },
      uRoughnessMap: { value: roughnessMap },
      uLightDirection: { value: lightUniform },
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
    segments,
    segments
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

  const update = (elapsed: number, _delta: number) => {
    group.rotation.x = baseTilt + userPitch;
    globe.rotation.y = elapsed * globeRotationSpeed + userYaw;
    clouds.rotation.y = elapsed * cloudRotationSpeed + userYaw;
  };

  const setUserRotation = (yaw: number, pitch: number) => {
    userYaw = yaw;
    userPitch = pitch;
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
    dispose,
  };
}
