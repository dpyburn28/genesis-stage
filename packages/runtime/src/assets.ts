import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Assets, LoadedAsset, RegisteredDefinition } from "@gen-stage/contract";

export interface ParsedAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

/** Loads and parses one model URL. Injectable so tests can avoid real files. */
export type AssetLoader = (url: string) => Promise<ParsedAsset>;

export function loadGLTFAsset(url: string): Promise<ParsedAsset> {
  return new GLTFLoader().loadAsync(url).then((gltf) => ({
    scene: gltf.scene,
    animations: gltf.animations,
  }));
}

function disposeObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of list) {
      if (!material) continue;
      materials.add(material);
      for (const value of Object.values(material as unknown as Record<string, unknown>)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

/**
 * Caches parsed model assets for the life of one composition runtime. Assets are
 * keyed by `definitionId/name`, so separate packages may reuse a local asset name.
 * The cache outlives composition reloads; clear it with `dispose()` on teardown.
 */
export class RuntimeAssets {
  private readonly cache = new Map<string, LoadedAsset>();
  private readonly loader: AssetLoader;

  constructor(loader: AssetLoader = loadGLTFAsset) {
    this.loader = loader;
  }

  private key(definitionId: string, name: string): string {
    return `${definitionId}/${name}`;
  }

  /** Preloads every asset declared by the supplied definitions and their bundle members. */
  async preloadDefinitions(definitions: Iterable<RegisteredDefinition>): Promise<void> {
    const pending = new Set<string>();
    const jobs: Promise<void>[] = [];
    for (const definition of definitions) {
      const members = "members" in definition ? definition.members : [definition];
      for (const member of members) {
        for (const [name, url] of Object.entries(member.assets ?? {})) {
          const key = this.key(member.id, name);
          if (pending.has(key) || this.cache.has(key)) continue;
          pending.add(key);
          jobs.push(this.load(member.id, name, url));
        }
      }
    }
    await Promise.all(jobs);
  }

  private async load(definitionId: string, name: string, url: string): Promise<void> {
    const parsed = await this.loader(url);
    const materials = new Set<string>();
    parsed.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of list) {
        if (material?.name) materials.add(material.name);
      }
    });
    this.cache.set(this.key(definitionId, name), {
      scene: parsed.scene,
      animations: parsed.animations,
      materials: [...materials],
      dispose: () => disposeObject(parsed.scene),
    });
  }

  /** A per-definition view handed to `create`. */
  scope(definitionId: string): Assets {
    return {
      require: (name) => {
        const asset = this.cache.get(this.key(definitionId, name));
        if (!asset) {
          throw new Error(`Asset "${name}" for definition "${definitionId}" was not preloaded`);
        }
        return asset;
      },
      has: (name) => this.cache.has(this.key(definitionId, name)),
    };
  }

  has(definitionId: string, name: string): boolean {
    return this.cache.has(this.key(definitionId, name));
  }

  dispose(): void {
    for (const asset of this.cache.values()) asset.dispose();
    this.cache.clear();
  }
}
