import * as THREE from "three";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Font } from "three/addons/loaders/FontLoader.js";
import type { SceneObject } from "../types/SceneObject";

export type TextRing = SceneObject;

export type TextRingConfig = {
  font: Font;
  text: string;
  separator?: string;
  repeats?: number;
  autoScale?: boolean;
  radius?: number;
  size?: number;
  depth?: number;
  letterSpacingRatio?: number;
  spaceAdvanceRatio?: number;
  separatorGapRatio?: number;
  color?: number;
  metalness?: number;
  roughness?: number;
  tiltDegrees?: number;
  rotationSpeed?: number;
  curveSegments?: number;
  bevelSegments?: number;
};

type CachedGlyph = {
  geometry: TextGeometry;
  width: number;
  halfWidth: number;
};

type PlacedGlyph = {
  glyph: CachedGlyph;
  xCenter: number;
};

type StringLayout = {
  items: PlacedGlyph[];
  width: number;
};

type RingCache = {
  cache: Map<string, CachedGlyph>;
  phrase: StringLayout;
  separator: StringLayout | null;
  yBaselineShift: number;
  halfHeight: number;
  dispose: () => void;
};

export function createTextRing({
  font,
  text,
  separator = "",
  repeats = 2,
  autoScale = true,
  radius = 1.12,
  size = 0.11,
  depth = 0.05,
  letterSpacingRatio = 0.14,
  spaceAdvanceRatio = 0.65,
  separatorGapRatio = 0.95,
  color = 0xc7d4e5,
  metalness = 1,
  roughness = 0.12,
  tiltDegrees = 0,
  rotationSpeed = -0.25,
  curveSegments = 11,
  bevelSegments = 4,
}: TextRingConfig): TextRing {
  const group = new THREE.Group();
  const ringPivot = new THREE.Group();
  ringPivot.rotation.x = THREE.MathUtils.degToRad(tiltDegrees);
  group.add(ringPivot);

  const cleanText = text.trim();
  const cleanSep = separator.trim();
  const repeatCount = Math.max(1, Math.round(repeats));
  const slotArc = (Math.PI * 2 * radius) / repeatCount;

  const buildCacheForScale = (glyphSize: number, glyphDepth: number): RingCache => {
    const cache = new Map<string, CachedGlyph>();
    const letterSpacing = glyphSize * letterSpacingRatio;
    const spaceAdvance = glyphSize * spaceAdvanceRatio;

    let globalMinY = Infinity;
    let globalMaxY = -Infinity;

    for (const char of `${cleanText}${cleanSep}`) {
      if (char === " " || cache.has(char)) {
        continue;
      }

      const geometry = createGlyphGeometry(
        char,
        font,
        glyphSize,
        glyphDepth,
        curveSegments,
        bevelSegments
      );

      if (geometry.attributes.position.count === 0) {
        geometry.dispose();
        continue;
      }

      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      if (!box) {
        geometry.dispose();
        continue;
      }

      const width = box.max.x - box.min.x;
      const xCenter = (box.max.x + box.min.x) * 0.5;
      const zCenter = (box.max.z + box.min.z) * 0.5;

      // Center on X and Z while preserving shared typographic baseline Y
      geometry.translate(-xCenter, 0, -zCenter);
      geometry.computeBoundingBox();

      if (geometry.boundingBox) {
        globalMinY = Math.min(globalMinY, geometry.boundingBox.min.y);
        globalMaxY = Math.max(globalMaxY, geometry.boundingBox.max.y);
      }

      cache.set(char, {
        geometry,
        width,
        halfWidth: Math.max(width * 0.5, glyphSize * 0.15),
      });
    }

    const layoutString = (str: string): StringLayout => {
      const items: PlacedGlyph[] = [];
      let cursorX = 0;
      let endedWithGlyph = false;

      for (const char of str) {
        if (char === " ") {
          cursorX += spaceAdvance;
          endedWithGlyph = false;
          continue;
        }

        const glyph = cache.get(char);
        if (!glyph) {
          cursorX += spaceAdvance;
          endedWithGlyph = false;
          continue;
        }

        items.push({
          glyph,
          xCenter: cursorX + glyph.width * 0.5,
        });
        cursorX += glyph.width + letterSpacing;
        endedWithGlyph = true;
      }

      const width = endedWithGlyph
        ? Math.max(0, cursorX - letterSpacing)
        : cursorX;

      return { items, width };
    };

    const phrase = layoutString(cleanText);
    const sepLayout = cleanSep ? layoutString(cleanSep) : null;

    const yBaselineShift =
      Number.isFinite(globalMinY) && Number.isFinite(globalMaxY)
        ? -(globalMinY + globalMaxY) * 0.5
        : 0;
    const halfHeight =
      Number.isFinite(globalMinY) && Number.isFinite(globalMaxY)
        ? Math.max((globalMaxY - globalMinY) * 0.5, glyphSize * 0.25)
        : glyphSize * 0.5;

    return {
      cache,
      phrase,
      separator: sepLayout,
      yBaselineShift,
      halfHeight,
      dispose() {
        for (const entry of cache.values()) {
          entry.geometry.dispose();
        }
        cache.clear();
      },
    };
  };

  // Stage 1: Measure width cheaply from 2D shapes so beveled 3D glyphs build once
  let finalSize = size;
  let finalDepth = depth;

  if (autoScale) {
    const widthCache = new Map<string, number>();
    const phraseWidth = measureStringWidth(
      cleanText,
      font,
      size,
      letterSpacingRatio,
      spaceAdvanceRatio,
      widthCache
    );
    if (phraseWidth > 0) {
      const sepWidth = cleanSep
        ? measureStringWidth(
            cleanSep,
            font,
            size,
            letterSpacingRatio,
            spaceAdvanceRatio,
            widthCache
          )
        : 0;
      const sepMargin = cleanSep ? 2 * size * separatorGapRatio : size * 1.2;
      const neededSlotArc = phraseWidth + sepWidth + sepMargin;

      if (neededSlotArc > 0) {
        const scaleFactor = THREE.MathUtils.clamp(
          slotArc / neededSlotArc,
          0.35,
          1.65
        );
        finalSize = size * scaleFactor;
        finalDepth = depth * scaleFactor;
      }
    }
  }

  const ringData = buildCacheForScale(finalSize, finalDepth);

  // Stage 2 & 3: Exact 360° slot placement + cylindrical bending
  const bentGeometries: THREE.BufferGeometry[] = [];
  const slotAngle = (Math.PI * 2) / repeatCount;

  const appendLayoutAtAngle = (layout: StringLayout, angleOffset: number) => {
    const halfSpan = layout.width * 0.5;
    for (const item of layout.items) {
      const bent = bendGlyphOntoCylinder(
        item.glyph.geometry,
        item.xCenter - halfSpan,
        ringData.yBaselineShift,
        item.glyph.halfWidth,
        ringData.halfHeight,
        radius,
        angleOffset
      );
      bentGeometries.push(bent);
    }
  };

  for (let k = 0; k < repeatCount; k += 1) {
    appendLayoutAtAngle(ringData.phrase, k * slotAngle);
    if (ringData.separator && ringData.separator.items.length > 0) {
      appendLayoutAtAngle(ringData.separator, (k + 0.5) * slotAngle);
    }
  }

  ringData.dispose();

  const material = new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity: 2.5,
  });

  let mergedGeometry: THREE.BufferGeometry | null = null;
  let mesh: THREE.Mesh | null = null;

  if (bentGeometries.length > 0) {
    mergedGeometry = mergeGeometries(bentGeometries, false);
    for (const g of bentGeometries) {
      g.dispose();
    }

    if (mergedGeometry) {
      mesh = new THREE.Mesh(mergedGeometry, material);
      ringPivot.add(mesh);
    }
  }

  const update = (elapsed: number, _delta: number) => {
    if (mesh) {
      mesh.rotation.y = elapsed * -rotationSpeed;
    }
  };

  const dispose = () => {
    mergedGeometry?.dispose();
    material.dispose();
  };

  return {
    group,
    update,
    dispose,
  };
}

function measureStringWidth(
  str: string,
  font: Font,
  glyphSize: number,
  letterSpacingRatio: number,
  spaceAdvanceRatio: number,
  widthCache: Map<string, number>
): number {
  const letterSpacing = glyphSize * letterSpacingRatio;
  const spaceAdvance = glyphSize * spaceAdvanceRatio;
  const bevelPadding = 2 * Math.min(glyphSize * 0.05, 0.005);

  let cursorX = 0;
  let endedWithGlyph = false;

  for (const char of str) {
    if (char === " ") {
      cursorX += spaceAdvance;
      endedWithGlyph = false;
      continue;
    }

    let charWidth = widthCache.get(char);
    if (charWidth === undefined) {
      const shapes = font.generateShapes(char, glyphSize);
      let minX = Infinity;
      let maxX = -Infinity;

      for (const shape of shapes) {
        for (const pt of shape.getPoints(4)) {
          if (pt.x < minX) minX = pt.x;
          if (pt.x > maxX) maxX = pt.x;
        }
      }

      charWidth =
        Number.isFinite(minX) && Number.isFinite(maxX)
          ? Math.max(0, maxX - minX) + bevelPadding
          : 0;
      widthCache.set(char, charWidth);
    }

    if (charWidth <= 0) {
      cursorX += spaceAdvance;
      endedWithGlyph = false;
      continue;
    }

    cursorX += charWidth + letterSpacing;
    endedWithGlyph = true;
  }

  return endedWithGlyph ? Math.max(0, cursorX - letterSpacing) : cursorX;
}

function createGlyphGeometry(
  char: string,
  font: Font,
  size: number,
  depth: number,
  curveSegments: number,
  bevelSegments: number
) {
  return new TextGeometry(char, {
    font,
    size,
    depth,
    curveSegments,
    bevelEnabled: true,
    bevelThickness: Math.min(depth * 0.42, 0.018),
    bevelSize: Math.min(size * 0.05, 0.005),
    bevelSegments,
  });
}

function bendGlyphOntoCylinder(
  source: THREE.BufferGeometry,
  xOffset: number,
  yOffset: number,
  glyphHalfWidth: number,
  halfHeight: number,
  radius: number,
  angleOffset: number
): THREE.BufferGeometry {
  const geom = source.clone();
  const posAttr = geom.attributes.position as THREE.BufferAttribute;
  const normAttr = geom.attributes.normal as THREE.BufferAttribute;

  for (let i = 0; i < posAttr.count; i += 1) {
    const localX = posAttr.getX(i);
    const vx = localX + xOffset;
    const vy = posAttr.getY(i) + yOffset;
    const vz = posAttr.getZ(i);

    const angle = vx / radius + angleOffset;
    const r = radius + vz;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);

    posAttr.setXYZ(i, r * sinA, vy, r * cosA);

    if (normAttr) {
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);

      // Convex liquid-drop dome curvature across X and Y on front-facing strokes
      const xNorm = THREE.MathUtils.clamp(localX / glyphHalfWidth, -1, 1);
      const yNorm = THREE.MathUtils.clamp(vy / halfHeight, -1, 1);
      const frontWeight = nz > 0.1 ? (nz - 0.1) / 0.9 : 0;

      const domedNx = nx + xNorm * 0.16 * frontWeight;
      const domedNy = ny + yNorm * 0.34 * frontWeight;
      const invLen = 1 / Math.hypot(domedNx, domedNy, nz);

      const nnx = domedNx * invLen;
      const nny = domedNy * invLen;
      const nnz = nz * invLen;

      // Rotate smooth bevel normal around Y without recomputing flat triangle normals
      normAttr.setXYZ(
        i,
        nnx * cosA + nnz * sinA,
        nny,
        -nnx * sinA + nnz * cosA
      );
    }
  }

  posAttr.needsUpdate = true;
  if (normAttr) {
    normAttr.needsUpdate = true;
  }

  return geom;
}
