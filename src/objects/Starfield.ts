import * as THREE from "three";
import type { SceneObject } from "../types/SceneObject";

export type StarfieldOptions = {
  count?: number;
  minRadius?: number;
  maxRadius?: number;
  driftSpeed?: number;
};

const STAR_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.62 + 0.38 * sin(uTime * 1.6 + aPhase);
    vAlpha = twinkle;
    gl_PointSize = clamp(aSize * uPixelRatio * (24.0 / max(1.0, -mvPosition.z)), 1.8, 16.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float distSq = dot(centered, centered) * 4.0;
    if (distSq > 1.0) {
      discard;
    }

    float falloff = exp(-distSq * 2.4) + exp(-distSq * 10.0) * 0.45;
    gl_FragColor = vec4(vColor, min(1.0, falloff * vAlpha * 0.95));
  }
`;

export function createStarfield({
  count = 650,
  minRadius = 5.5,
  maxRadius = 22,
  driftSpeed = 0.018,
}: StarfieldOptions = {}): SceneObject {
  const group = new THREE.Group();

  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  const palette = [
    new THREE.Color(0xf2f7ff), // ice white
    new THREE.Color(0x9ed4ff), // soft cyan
    new THREE.Color(0xd7deea), // cool silver
    new THREE.Color(0xffe9cf), // warm starlight
  ];

  for (let i = 0; i < count; i += 1) {
    // Uniform spherical shell distribution outside Earth & moon orbits
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = minRadius + Math.cbrt(Math.random()) * (maxRadius - minRadius);

    const sinPhi = Math.sin(phi);
    positions[i * 3] = r * sinPhi * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * sinPhi * Math.sin(theta);

    // ~85% fine sparkling dust motes, ~15% slightly brighter hero stars
    const isHero = i % 7 === 0;
    sizes[i] = isHero
      ? 3.8 + Math.random() * 2.2
      : 1.6 + Math.random() * 2.0;
    phases[i] = Math.random() * Math.PI * 2;

    const tint = palette[i % palette.length];
    colors[i * 3] = tint.r;
    colors[i * 3 + 1] = tint.g;
    colors[i * 3 + 2] = tint.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: {
        value: typeof window !== "undefined" ? Math.min(window.devicePixelRatio, 2) : 1,
      },
    },
    vertexShader: STAR_VERTEX_SHADER,
    fragmentShader: STAR_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const points = new THREE.Points(geometry, material);
  group.add(points);

  const update = (elapsed: number, _delta: number) => {
    material.uniforms.uTime.value = elapsed;
    group.rotation.y = elapsed * driftSpeed;
    group.rotation.x = Math.sin(elapsed * 0.05) * 0.04;
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
  };

  return {
    group,
    update,
    dispose,
  };
}
