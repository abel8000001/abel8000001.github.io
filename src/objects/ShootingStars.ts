import * as THREE from "three";
import type { SceneObject } from "../types/SceneObject";

export type ShootingStars = SceneObject & {
  setReducedMotion: (reduced: boolean) => void;
};

export type ShootingStarsOptions = {
  initialDelay?: number;
  minInterval?: number;
  maxInterval?: number;
};

const COMET_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COMET_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    float halfW = mix(0.08, 0.5, pow(u, 1.35));
    float distY = abs(v - 0.5) / max(0.001, halfW);
    float across = exp(-distY * distY * 3.8);

    float headDist = (u - 0.94) / 0.06;
    float headCore = exp(-headDist * headDist * 2.2) * exp(-distY * distY * 1.4);

    float trail = pow(u, 2.8) * smoothstep(1.0, 0.92, u);

    vec3 tailColor = mix(
      vec3(0.42, 0.62, 1.0),
      vec3(0.55, 0.84, 1.0),
      smoothstep(0.15, 0.82, u)
    );
    vec3 color = mix(
      tailColor,
      vec3(1.0, 0.99, 0.96),
      clamp(headCore * 1.2, 0.0, 1.0)
    );

    float alpha = clamp(trail * across * 0.85 + headCore * 1.15, 0.0, 1.0) * uOpacity;
    if (alpha < 0.002) {
      discard;
    }

    gl_FragColor = vec4(color, alpha);
  }
`;

const CAMERA_FORWARD = new THREE.Vector3(0, 0, 1);

export function createShootingStars({
  initialDelay = 2.8,
  minInterval = 8,
  maxInterval = 12,
}: ShootingStarsOptions = {}): ShootingStars {
  const group = new THREE.Group();

  // Unit ribbon along x in [-1, 0] (u: 0 tail -> 1 head), y in [-0.5, 0.5]
  const geometry = new THREE.PlaneGeometry(1, 1, 16, 1);
  geometry.translate(-0.5, 0, 0);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
    },
    vertexShader: COMET_VERTEX_SHADER,
    fragmentShader: COMET_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  mesh.frustumCulled = false;
  group.add(mesh);

  const startPos = new THREE.Vector3();
  const endPos = new THREE.Vector3();
  const currentPos = new THREE.Vector3();
  const flightDir = new THREE.Vector3();
  const upAxis = new THREE.Vector3();
  const basisMatrix = new THREE.Matrix4();

  let reducedMotion = false;
  let active = false;
  let flightElapsed = 0;
  let flightDuration = 1.3;
  let tailLength = 2.4;
  let headThickness = 0.13;
  let nextSpawnIn = initialDelay;

  const spawnComet = () => {
    const z = -(8.5 + Math.random() * 5.5);
    const goRight = Math.random() > 0.35;
    const xStart = (goRight ? -1 : 1) * (4.2 + Math.random() * 3.2);
    const yStart = 1.2 + Math.random() * 3.2;

    const travelX = (goRight ? 1 : -1) * (6.2 + Math.random() * 4.4);
    const travelY = -(2.2 + Math.random() * 3.0);

    startPos.set(xStart, yStart, z);
    endPos.set(xStart + travelX, yStart + travelY, z - Math.random() * 1.2);

    flightDir.subVectors(endPos, startPos).normalize();
    upAxis.crossVectors(CAMERA_FORWARD, flightDir).normalize();
    basisMatrix.makeBasis(flightDir, upAxis, CAMERA_FORWARD);
    mesh.quaternion.setFromRotationMatrix(basisMatrix);

    flightDuration = 1.1 + Math.random() * 0.5;
    tailLength = 2.2 + Math.random() * 1.4;
    headThickness = 0.11 + Math.random() * 0.05;
    flightElapsed = 0;
    active = true;
    mesh.visible = true;
  };

  const setReducedMotion = (reduced: boolean) => {
    reducedMotion = reduced;
    if (reduced) {
      active = false;
      mesh.visible = false;
      material.uniforms.uOpacity.value = 0;
    }
  };

  const update = (_elapsed: number, delta: number) => {
    if (reducedMotion) {
      return;
    }

    if (!active) {
      nextSpawnIn -= delta;
      if (nextSpawnIn <= 0) {
        spawnComet();
      }
      return;
    }

    flightElapsed += delta;
    const progress = Math.min(1, flightElapsed / flightDuration);

    currentPos.lerpVectors(startPos, endPos, progress);
    mesh.position.copy(currentPos);

    const fadeIn = THREE.MathUtils.smoothstep(progress, 0, 0.18);
    const fadeOut = 1 - THREE.MathUtils.smoothstep(progress, 0.72, 1.0);
    const opacity = fadeIn * fadeOut;

    const dynamicLength = tailLength * (0.45 + 0.55 * fadeIn);
    mesh.scale.set(dynamicLength, headThickness, 1);
    material.uniforms.uOpacity.value = opacity;

    if (progress >= 1) {
      active = false;
      mesh.visible = false;
      material.uniforms.uOpacity.value = 0;
      nextSpawnIn =
        minInterval + Math.random() * Math.max(0, maxInterval - minInterval);
    }
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
  };

  return {
    group,
    setReducedMotion,
    update,
    dispose,
  };
}
