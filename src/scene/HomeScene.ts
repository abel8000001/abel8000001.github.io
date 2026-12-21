import * as THREE from "three";
import { FontLoader } from "three/addons/loaders/FontLoader.js";

import fontUrl from "/fonts/cybernetik.json?url";
import { createChromeEnvironment } from "../lib/ChromeEnvironment";
import { TextureAssets } from "../lib/TextureAssets";
import { createEarth } from "../objects/Earth";
import { createShootingStars } from "../objects/ShootingStars";
import { createStarfield } from "../objects/Starfield";
import { createTextRing } from "../objects/TextRing";
import type { SceneObject } from "../types/SceneObject";

export type HomeScene = {
  start: () => void;
  dispose: () => void;
};

export async function createHomeScene(
  canvas: HTMLCanvasElement,
  onBackgroundClick?: () => void,
  onEarthReset?: () => void,
  onProgress?: (fraction: number) => void
): Promise<HomeScene> {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const renderer = createRenderer(canvas);
  const assets = new TextureAssets(
    import.meta.env.BASE_URL,
    Math.min(8, renderer.capabilities.getMaxAnisotropy())
  );
  const sceneObjects: SceneObject[] = [];
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  );

  let animationFrame = 0;
  let lastFrameTime = 0;
  let motionElapsed = 0;
  let realElapsed = 0;
  let introElapsed = 0;
  let baseCameraY = 0;

  // Parallax state
  let targetParallaxX = 0;
  let targetParallaxY = 0;
  let currentParallaxX = 0;
  let currentParallaxY = 0;

  // Drag-to-spin and reset state
  let activeDragPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragLastTime = 0;
  let isDragging = false;
  let isResettingEarth = false;
  let resetElapsed = 0;
  let resetStartYaw = 0;
  let resetStartPitch = 0;
  let dragYaw = 0;
  let dragPitch = 0;
  let spinVelY = 0;
  let spinVelX = 0;

  const isCompactDevice =
    window.innerWidth < 720 ||
    (typeof navigator !== "undefined" &&
      navigator.hardwareConcurrency > 0 &&
      navigator.hardwareConcurrency <= 4);

  const environmentMap = setupEnvironment(scene, renderer, isCompactDevice);
  const lightDirection = new THREE.Vector3(0.55, 0.38, 0.74).normalize();
  setupLights(scene, lightDirection);

  const starfield = createStarfield();
  const shootingStars = createShootingStars();
  scene.add(starfield.group, shootingStars.group);

  let loadedCount = 0;
  const totalAssets = 6;
  const trackAsset = <T>(promise: Promise<T>): Promise<T> =>
    promise.finally(() => {
      loadedCount += 1;
      onProgress?.((loadedCount / totalAssets) * 0.85);
    });

  const texTier = isCompactDevice ? "1k" : "2k";

  const [font, dayMap, nightMap, normalMap, roughnessMap, cloudsMap] =
    await Promise.all([
      trackAsset(new FontLoader().loadAsync(fontUrl)),
      trackAsset(assets.loadAsync(`textures/${texTier}_earth_daymap.webp`, "srgb")),
      trackAsset(assets.loadAsync(`textures/${texTier}_earth_nightmap.webp`, "srgb")),
      trackAsset(assets.loadAsync(`textures/${texTier}_earth_normal_map.webp`, "data")),
      trackAsset(
        assets.loadAsync(`textures/${texTier}_earth_roughness_map.webp`, "data")
      ),
      trackAsset(assets.loadAsync(`textures/${texTier}_earth_clouds.webp`, "data")),
    ]);

  const earth = createEarth({
    dayMap,
    nightMap,
    normalMap,
    roughnessMap,
    cloudsMap,
    lightDirection,
    segments: isCompactDevice ? 48 : 64,
    haloSegments: isCompactDevice ? 28 : 32,
  });
  const earthRing = createTextRing({
    font,
    text: "THE WORLD IS YOURS",
    separator: "|",
    repeats: 2,
    radius: 1.07,
    rotationSpeed: 0.25,
    tiltDegrees: 10,
    curveSegments: isCompactDevice ? 8 : 11,
    bevelSegments: isCompactDevice ? 3 : 4,
  });

  const planetRig = new THREE.Group();
  planetRig.add(earth.group, earthRing.group);
  scene.add(planetRig);
  sceneObjects.push(earth, earthRing);

  const resize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const isNarrow = width < 720;

    baseCameraY = isNarrow ? 0.08 : 0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isNarrow ? 1.5 : 2));
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.fov = isNarrow ? 50 : 40;
    camera.position.set(
      currentParallaxX,
      baseCameraY + currentParallaxY,
      isNarrow ? 4.85 : 4
    );
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  };

  const getPointerFromEvent = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  };

  const triggerEarthReset = () => {
    spinVelX = 0;
    spinVelY = 0;
    dragYaw = Math.atan2(Math.sin(dragYaw), Math.cos(dragYaw));

    if (reducedMotionQuery.matches) {
      dragYaw = 0;
      dragPitch = 0;
      isResettingEarth = false;
    } else {
      resetStartYaw = dragYaw;
      resetStartPitch = dragPitch;
      resetElapsed = 0;
      isResettingEarth = true;
    }

    onEarthReset?.();
  };

  const handleWindowPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || isDragging) {
      return;
    }

    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -((event.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    targetParallaxX = THREE.MathUtils.clamp(nx, -1, 1) * 0.14;
    targetParallaxY = THREE.MathUtils.clamp(ny, -1, 1) * 0.09;
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (activeDragPointerId !== event.pointerId) {
      return;
    }

    const totalDx = event.clientX - dragStartX;
    const totalDy = event.clientY - dragStartY;

    if (!isDragging && Math.hypot(totalDx, totalDy) > 5) {
      isDragging = true;
      isResettingEarth = false;
      canvas.style.cursor = "grabbing";
    }

    if (isDragging) {
      const now = performance.now();
      const dt = Math.max(0.004, (now - dragLastTime) / 1000);
      const dx = event.clientX - dragLastX;
      const dy = event.clientY - dragLastY;

      const deltaYaw = dx * 0.0065;
      const deltaPitch = dy * 0.0045;

      dragYaw += deltaYaw;
      dragPitch = THREE.MathUtils.clamp(dragPitch + deltaPitch, -0.45, 0.45);

      spinVelY = THREE.MathUtils.clamp(deltaYaw / dt, -5, 5);
      spinVelX = THREE.MathUtils.clamp(deltaPitch / dt, -3, 3);

      dragLastX = event.clientX;
      dragLastY = event.clientY;
      dragLastTime = now;
    }
  };

  const handlePointerDown = (event: PointerEvent) => {
    activeDragPointerId = event.pointerId;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragLastX = event.clientX;
    dragLastY = event.clientY;
    dragLastTime = performance.now();
    isDragging = false;
    spinVelY = 0;
    spinVelX = 0;
    canvas.setPointerCapture(event.pointerId);
  };

  const finishDrag = (event: PointerEvent) => {
    if (activeDragPointerId !== event.pointerId) {
      return;
    }

    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }

    const wasDragging = isDragging;
    activeDragPointerId = null;
    isDragging = false;
    canvas.style.cursor = "default";

    if (!wasDragging) {
      onBackgroundClick?.();

      const isDisplacedOrSpinning =
        Math.abs(dragYaw) > 0.001 ||
        Math.abs(dragPitch) > 0.001 ||
        Math.abs(spinVelY) > 0.001 ||
        Math.abs(spinVelX) > 0.001;

      if (isDisplacedOrSpinning) {
        getPointerFromEvent(event);
        raycaster.setFromCamera(pointer, camera);
        if (raycaster.intersectObject(earth.globe, false).length) {
          triggerEarthReset();
        }
      }
    }
  };

  const animate = (now: number) => {
    const rawDelta = lastFrameTime > 0 ? (now - lastFrameTime) / 1000 : 0.016;
    lastFrameTime = now;
    const delta = Math.min(rawDelta, 0.05);

    const reducedMotion = reducedMotionQuery.matches;
    const baseScale = reducedMotion ? 0.18 : 1;

    realElapsed += delta;
    motionElapsed += delta * baseScale;

    // Apply smooth 2s ease-in-out reset or inertia when released from drag
    if (activeDragPointerId === null) {
      if (isResettingEarth) {
        const resetDuration = 2.0;
        resetElapsed = Math.min(resetDuration, resetElapsed + delta);
        const t = resetElapsed / resetDuration;
        const eased =
          t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

        dragYaw = resetStartYaw * (1 - eased);
        dragPitch = resetStartPitch * (1 - eased);

        if (resetElapsed >= resetDuration) {
          dragYaw = 0;
          dragPitch = 0;
          isResettingEarth = false;
        }
      } else {
        dragYaw += spinVelY * delta;
        dragPitch = THREE.MathUtils.clamp(dragPitch + spinVelX * delta, -0.45, 0.45);
        const damping = Math.exp(-delta * 3.0);
        spinVelY *= damping;
        spinVelX *= damping;
      }
    }

    earth.setUserRotation(dragYaw, dragPitch);
    earthRing.group.rotation.x = dragPitch * 0.45;

    // Weightless planetary float + soft boot-in scale
    if (reducedMotion) {
      planetRig.position.y = 0;
      planetRig.scale.set(1, 1, 1);
      currentParallaxX = 0;
      currentParallaxY = 0;
    } else {
      planetRig.position.y = Math.sin(motionElapsed * 0.55) * 0.032;

      introElapsed = Math.min(1.1, introElapsed + delta);
      const introT = introElapsed / 1.1;
      const easedIntro = 1 - Math.pow(1 - introT, 3);
      const rigScale = THREE.MathUtils.lerp(0.93, 1.0, easedIntro);
      planetRig.scale.set(rigScale, rigScale, rigScale);

      const parallaxAlpha = 1 - Math.exp(-delta * 5);
      currentParallaxX += (targetParallaxX - currentParallaxX) * parallaxAlpha;
      currentParallaxY += (targetParallaxY - currentParallaxY) * parallaxAlpha;
    }

    camera.position.x = currentParallaxX;
    camera.position.y = baseCameraY + currentParallaxY;
    camera.lookAt(0, 0, 0);

    starfield.update(realElapsed, delta);
    shootingStars.setReducedMotion(reducedMotion);
    shootingStars.update(realElapsed, delta);
    earth.setReducedMotion(reducedMotion);
    for (const sceneObject of sceneObjects) {
      sceneObject.update(motionElapsed, delta);
    }

    renderer.render(scene, camera);
    animationFrame = window.requestAnimationFrame(animate);
  };

  resize();

  // Warm up shaders and upload 2K textures to GPU before revealing scene
  earth.update(0, 0);
  earthRing.update(0, 0);
  starfield.update(0, 0);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  onProgress?.(1);

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", handleWindowPointerMove);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointerup", finishDrag);
  canvas.addEventListener("pointercancel", finishDrag);

  return {
    start() {
      lastFrameTime = performance.now();
      canvas.classList.add("webgl--ready");
      animationFrame = window.requestAnimationFrame(animate);
    },
    dispose() {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", handleWindowPointerMove);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", finishDrag);
      canvas.removeEventListener("pointercancel", finishDrag);

      starfield.dispose();
      shootingStars.dispose();
      for (const sceneObject of sceneObjects) {
        sceneObject.dispose();
      }

      assets.dispose();
      environmentMap.dispose();
      renderer.dispose();
    },
  };
}

function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x000000, 0);

  return renderer;
}

function setupEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isCompactDevice: boolean
) {
  const resolution = isCompactDevice
    ? { width: 1024, height: 512 }
    : { width: 2048, height: 1024 };
  const envMap = createChromeEnvironment(renderer, undefined, resolution);
  scene.environment = envMap.texture;
  return envMap;
}

function setupLights(scene: THREE.Scene, lightDirection: THREE.Vector3) {
  const ambient = new THREE.AmbientLight(0xffffff, 0.2);
  const hemisphere = new THREE.HemisphereLight(0x5288d4, 0x090f1d, 0.28);
  const keyLight = new THREE.DirectionalLight(0x8bb8f5, 0.75);

  keyLight.position.copy(lightDirection).multiplyScalar(6);
  scene.add(ambient, hemisphere, keyLight);
}
