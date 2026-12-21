import * as THREE from "three";

export type ChromeEnvironmentParams = {
  skyBrightness: number;
  horizonDarkness: number;
  creaseWidth: number;
  arcIntensity: number;
};

export const DEFAULT_CHROME_ENV_PARAMS: ChromeEnvironmentParams = {
  skyBrightness: 0.9,
  horizonDarkness: 1,
  creaseWidth: 0.03,
  arcIntensity: 1,
};

/**
 * Generates an equirectangular studio reflection map tuned for mirror-sharp
 * pure liquid mercury (2048x1024 desktop default, 1024x512 compact/mobile).
 */
export function createChromeEnvironment(
  renderer: THREE.WebGLRenderer,
  params: ChromeEnvironmentParams = DEFAULT_CHROME_ENV_PARAMS,
  resolution: { width: number; height: number } = { width: 2048, height: 1024 }
): THREE.WebGLRenderTarget {
  const { width, height } = resolution;
  const arcResScale = height / 1024;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create 2D context for chrome environment");
  }

  const sky = (r: number, g: number, b: number) =>
    rgbString(
      r * params.skyBrightness,
      g * params.skyBrightness,
      b * params.skyBrightness
    );

  const darkT = THREE.MathUtils.clamp(params.horizonDarkness, 0, 1);
  const creaseTop = mixRgb([196, 212, 232], [6, 10, 18], darkT);
  const creaseBot = mixRgb([184, 202, 224], [14, 24, 42], darkT);
  const secondaryBand = mixRgb([164, 184, 208], [32, 46, 70], darkT);

  const creaseStart = 0.499;
  const creaseEnd = Math.min(
    0.649,
    creaseStart + THREE.MathUtils.clamp(params.creaseWidth, 0.01, 0.15)
  );
  const rebound1 = creaseEnd + 0.01;
  const rebound2 = rebound1 + 0.02;
  const rebound3 = rebound2 + 0.03;

  const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
  baseGrad.addColorStop(0.0, sky(220, 231, 245));
  baseGrad.addColorStop(0.24, sky(156, 178, 204));
  baseGrad.addColorStop(0.45, sky(200, 216, 235));
  baseGrad.addColorStop(0.486, sky(255, 255, 255));
  baseGrad.addColorStop(0.495, sky(255, 255, 255));
  baseGrad.addColorStop(creaseStart, creaseTop);
  baseGrad.addColorStop(creaseEnd, creaseBot);
  baseGrad.addColorStop(rebound1, sky(220, 231, 245));
  baseGrad.addColorStop(rebound2, sky(255, 255, 255));
  baseGrad.addColorStop(rebound3, sky(184, 203, 224));
  baseGrad.addColorStop(0.725, sky(142, 164, 192));
  baseGrad.addColorStop(0.742, secondaryBand);
  baseGrad.addColorStop(0.76, sky(155, 176, 202));
  baseGrad.addColorStop(1.0, sky(200, 216, 234));
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Restrained vertical studio strips scaled by arcIntensity and skyBrightness
  const arcScale = THREE.MathUtils.clamp(params.arcIntensity, 0, 1);
  const brightRibbons = [
    { x: 0.08, w: 0.07, alpha: 0.45 * arcScale },
    { x: 0.27, w: 0.11, alpha: 0.56 * arcScale },
    { x: 0.50, w: 0.09, alpha: 0.62 * arcScale },
    { x: 0.71, w: 0.12, alpha: 0.52 * arcScale },
    { x: 0.90, w: 0.08, alpha: 0.45 * arcScale },
  ];

  const ribbonColor = Math.min(255, Math.round(244 * params.skyBrightness));
  for (const ribbon of brightRibbons) {
    if (ribbon.alpha <= 0.005) {
      continue;
    }
    const cx = ribbon.x * width;
    const halfW = ribbon.w * width * 0.5;
    const grad = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
    grad.addColorStop(0.0, `rgba(${ribbonColor}, ${ribbonColor}, 255, 0)`);
    grad.addColorStop(
      0.25,
      `rgba(${ribbonColor}, ${ribbonColor}, 255, ${ribbon.alpha})`
    );
    grad.addColorStop(
      0.75,
      `rgba(${ribbonColor}, ${ribbonColor}, 255, ${ribbon.alpha})`
    );
    grad.addColorStop(1.0, `rgba(${ribbonColor}, ${ribbonColor}, 255, 0)`);

    ctx.fillStyle = grad;
    ctx.fillRect(cx - halfW, 0, halfW * 2, height * 0.494);
    ctx.fillRect(
      cx - halfW,
      height * (creaseEnd + 0.008),
      halfW * 2,
      height * (1 - creaseEnd - 0.008)
    );
  }

  // Sinuous crisp liquid-mercury reflection arcs across longitude (2x scale for 2048x1024)
  if (arcScale > 0.005) {
    ctx.save();
    ctx.lineCap = "round";

    const drawSinuousArc = (
      yBase: number,
      amp: number,
      phase: number,
      lineWidth: number,
      strokeStyle: string
    ) => {
      ctx.beginPath();
      const steps = 64;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const x = t * width;
        const y =
          yBase +
          Math.sin(t * Math.PI * 4 + phase) * amp +
          Math.cos(t * Math.PI * 2 - phase) * (amp * 0.45);
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
    };

    const lightArcAlpha = Math.min(0.95, 0.9 * arcScale);
    const darkArcAlpha = Math.min(0.95, (0.4 + 0.55 * darkT) * arcScale);

    drawSinuousArc(
      height * 0.34,
      28 * arcResScale,
      0.3,
      12 * arcResScale,
      `rgba(245, 250, 255, ${lightArcAlpha})`
    );
    drawSinuousArc(
      height * 0.46,
      16 * arcResScale,
      1.1,
      7 * arcResScale,
      `rgba(16, 26, 44, ${darkArcAlpha})`
    );
    drawSinuousArc(
      height * 0.58,
      22 * arcResScale,
      2.2,
      10 * arcResScale,
      `rgba(245, 250, 255, ${lightArcAlpha * 0.9})`
    );
    drawSinuousArc(
      height * 0.68,
      18 * arcResScale,
      0.7,
      6 * arcResScale,
      `rgba(26, 40, 62, ${darkArcAlpha * 0.85})`
    );
    ctx.restore();
  }

  const canvasTex = new THREE.CanvasTexture(canvas);
  canvasTex.mapping = THREE.EquirectangularReflectionMapping;
  canvasTex.colorSpace = THREE.SRGBColorSpace;
  canvasTex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envMap = pmrem.fromEquirectangular(canvasTex);

  canvasTex.dispose();
  pmrem.dispose();

  return envMap;
}

function rgbString(r: number, g: number, b: number) {
  return `rgb(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)})`;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
) {
  return rgbString(
    THREE.MathUtils.lerp(a[0], b[0], t),
    THREE.MathUtils.lerp(a[1], b[1], t),
    THREE.MathUtils.lerp(a[2], b[2], t)
  );
}

function clampByte(value: number) {
  return Math.max(0, Math.min(255, Math.round(value)));
}
