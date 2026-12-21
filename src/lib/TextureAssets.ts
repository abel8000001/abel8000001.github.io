import * as THREE from "three";

export type TextureColorSpace = "srgb" | "data";

export class TextureAssets {
  private readonly loader = new THREE.TextureLoader();
  private readonly textures = new Set<THREE.Texture>();
  private readonly baseUrl: string;
  private readonly maxAnisotropy: number;

  constructor(baseUrl: string, maxAnisotropy: number) {
    this.baseUrl = baseUrl;
    this.maxAnisotropy = maxAnisotropy;
  }

  load(path: string, colorSpace: TextureColorSpace = "srgb") {
    const texture = this.loader.load(
      this.toAssetUrl(path),
      undefined,
      undefined,
      (error: unknown) => {
        console.error(`[textures] failed: ${path}`, error);
      }
    );

    texture.anisotropy = this.maxAnisotropy;
    texture.colorSpace =
      colorSpace === "srgb"
        ? THREE.SRGBColorSpace
        : THREE.NoColorSpace;

    this.textures.add(texture);

    return texture;
  }

  loadAsync(
    path: string,
    colorSpace: TextureColorSpace = "srgb"
  ): Promise<THREE.Texture> {
    return new Promise((resolve) => {
      const texture = this.loader.load(
        this.toAssetUrl(path),
        (loaded) => {
          resolve(loaded);
        },
        undefined,
        (error: unknown) => {
          console.error(`[textures] failed: ${path}`, error);
          resolve(texture);
        }
      );

      texture.anisotropy = this.maxAnisotropy;
      texture.colorSpace =
        colorSpace === "srgb"
          ? THREE.SRGBColorSpace
          : THREE.NoColorSpace;

      this.textures.add(texture);
    });
  }

  dispose() {
    for (const texture of this.textures) {
      texture.dispose();
    }

    this.textures.clear();
  }

  private toAssetUrl(path: string) {
    return `${this.baseUrl}${path}`;
  }
}
