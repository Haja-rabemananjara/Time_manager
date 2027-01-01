import type * as THREE from "three";

type Renderable = THREE.Object3D & {
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
};

/**
 * Releases the geometries, materials and textures of every mesh under root.
 * Shared resources may be disposed more than once; three.js ignores repeats.
 */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    const item = node as Renderable;
    item.geometry?.dispose();

    const materials = Array.isArray(item.material)
      ? item.material
      : item.material
        ? [item.material]
        : [];

    for (const material of materials) {
      const { map } = material as THREE.Material & {
        map?: THREE.Texture | null;
      };
      map?.dispose();
      material.dispose();
    }
  });
}
