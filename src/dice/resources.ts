import type * as THREE from "three";

// A texture can belong to a pack, several materials and multiple dice in
// different scenes at once. Eviction releases only the cache's reference.
type Resource = { dispose(): void };
const owners = new WeakMap<Resource, number>();
function retain(resource: Resource) {
  owners.set(resource, (owners.get(resource) ?? 0) + 1);
}
function release(resource: Resource) {
  const count = owners.get(resource);
  if (!count) return;
  if (count > 1) owners.set(resource, count - 1);
  else {
    owners.delete(resource);
    resource.dispose();
  }
}

export class ResourceCache<T> extends Map<string, T> {
  constructor(private limit: number, private resources: (value: T) => Resource[]) {
    super();
  }
  override get(key: string) {
    const value = super.get(key);
    if (value !== undefined) {
      super.delete(key);
      super.set(key, value);
    }
    return value;
  }
  override set(key: string, value: T): this {
    for (const resource of this.resources(value)) retain(resource);
    this.delete(key);
    super.set(key, value);
    if (this.size > this.limit) this.delete(this.keys().next().value!);
    return this;
  }
  override delete(key: string) {
    const value = super.get(key);
    if (!super.delete(key)) return false;
    for (const resource of this.resources(value!)) release(resource);
    return true;
  }
  override clear() {
    for (const key of this.keys()) this.delete(key);
  }
}

function addMaterial(result: Set<Resource>, material: THREE.Material) {
  if (result.has(material)) return;
  const { map, bumpMap, emissiveMap } = material as THREE.MeshStandardMaterial;
  result.add(material);
  if (map) result.add(map);
  if (bumpMap) result.add(bumpMap);
  if (emissiveMap) result.add(emissiveMap);
}

export function materialResources(material: THREE.Material | null): Resource[] {
  if (!material) return [];
  const result = new Set<Resource>();
  addMaterial(result, material);
  return [...result];
}

export function meshResources(meshes: THREE.Mesh[]) {
  const result = new Set<Resource>();
  for (const mesh of meshes) {
    result.add(mesh.geometry);
    if (Array.isArray(mesh.material)) mesh.material.forEach(material => addMaterial(result, material));
    else addMaterial(result, mesh.material);
  }
  return [...result];
}

// All three renderers add and remove complete dice. Pin only resources with
// cache owners. The fixed shape, plane and jewel geometry lives for the app.
export function protectDie(group: THREE.Group) {
  let live: Resource[] = [];
  group.addEventListener("added", () => {
    live = meshResources(group.children as THREE.Mesh[]).filter(resource => owners.has(resource));
    for (const resource of live) retain(resource);
  });
  group.addEventListener("removed", () => {
    for (const resource of live) release(resource);
    live = [];
  });
}
