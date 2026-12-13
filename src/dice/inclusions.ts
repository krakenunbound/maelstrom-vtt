import * as THREE from "three";
import type { DiceInclusion } from "./diceStore";
import { meshResources, ResourceCache } from "./resources";
import { crystalGeometry, inclusionMaterial } from "./gilded";
import { type ShapeKind, model } from "./dieGeometry";

// Deterministic hash for repeatable 3D inclusion scatter inside each die shape.
function incRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Radius inside the die shape where suspended 3D inclusions fit comfortably without poking through faces.
function innerRadius(kind: ShapeKind) {
  return kind === "d4" ? 0.36 : kind === "d8" ? 0.44 : kind === "d10" || kind === "d100" || kind === "d100tens" ? 0.42 : 0.52;
}

// 3D objects suspended inside clear/translucent glass dice (nebula, crystal, ember, goldleaf, kraken, shards).
export const inclusionCache = new ResourceCache<THREE.Mesh[]>(24, meshResources);
export function inclusionMeshes(kind: ShapeKind, inclusion: DiceInclusion, body: string, accent: string) {
  const key = `${kind}|${inclusion}|${body}|${accent}`;
  let found = inclusionCache.get(key);
  if (!found) {
    const r = innerRadius(kind);
    const safeAccent = accent || "#4cc8ff";
    const rand = incRng(kind.length * 911 + inclusion.charCodeAt(0) * 131 + (parseInt(safeAccent.slice(1), 16) || 0));
    const list: THREE.Mesh[] = [];
    const main = new THREE.Color(safeAccent);
    const tint = new THREE.Color(body || "#1a2840");

    if (inclusion === "crystal") {
      const geo = crystalGeometry(model(kind).shape, body);
      const coreMat = inclusionMaterial(safeAccent, 0.85);
      coreMat.userData.pulse = { base: 0.85, amount: 0.24 };
      const heartMat = inclusionMaterial("#f5fbff", 1.35);
      heartMat.vertexColors = false;
      heartMat.color.copy(main).lerp(new THREE.Color("#ffffff"), 0.65);
      heartMat.userData.pulse = { base: 1.35, amount: 0.24 };
      const core = new THREE.Mesh(geo, coreMat);
      core.scale.setScalar(0.58);
      const heart = new THREE.Mesh(geo, heartMat);
      heart.scale.setScalar(0.32);
      list.push(core, heart);
    } else if (inclusion === "nebula") {
      // Multi-lobe swirling luminous cosmic cloud + bright filament core + suspended starlight motes.
      const lobeGeo = new THREE.IcosahedronGeometry(r * 0.52, 1);
      const pos = lobeGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const warp = 0.78 + 0.34 * Math.sin(vx * 7.2 + vy * 5.4) * Math.cos(vz * 6.1);
        pos.setXYZ(i, vx * warp, vy * warp, vz * warp);
      }
      lobeGeo.computeVertexNormals();
      const outerCloud = new THREE.MeshStandardMaterial({
        color: main.clone().lerp(tint, 0.3),
        emissive: main.clone().lerp(tint, 0.25),
        emissiveIntensity: 0.95,
        roughness: 0.3,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      });
      outerCloud.userData.pulse = { base: 0.95, amount: 0.22 };
      const innerCloud = new THREE.MeshStandardMaterial({
        color: main.clone().lerp(new THREE.Color("#ffffff"), 0.35),
        emissive: main,
        emissiveIntensity: 1.65,
        roughness: 0.18,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      innerCloud.userData.pulse = { base: 1.65, amount: 0.28 };
      const heartMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#ffffff"), 0.72), transparent: true, opacity: 0.92, depthWrite: false });
      const offsets: [number, number, number, number, THREE.Material][] = [
        [0, 0, 0, 1.0, outerCloud],
        [r * 0.22, r * 0.14, -r * 0.12, 0.74, innerCloud],
        [-r * 0.2, -r * 0.14, r * 0.16, 0.68, innerCloud],
        [r * 0.08, -r * 0.18, -r * 0.18, 0.56, outerCloud],
        [0, 0.03, 0, 0.38, heartMat],
      ];
      for (const [ox, oy, oz, sc, mat] of offsets) {
        const m = new THREE.Mesh(lobeGeo, mat);
        m.position.set(ox, oy, oz);
        m.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        m.scale.set(sc * 1.15, sc * 0.85, sc);
        list.push(m);
      }
      const starGeo = new THREE.OctahedronGeometry(r * 0.055, 0);
      const starMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#ffffff"), 0.8) });
      for (let i = 0; i < 16; i++) {
        const s = new THREE.Mesh(starGeo, starMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.28 + rand() * 0.56);
        s.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        s.scale.setScalar(0.55 + rand() * 0.85);
        list.push(s);
      }
    } else if (inclusion === "ember") {
      // Glowing molten coal core + incandescent inner flame + floating sparks.
      const coreGeo = new THREE.DodecahedronGeometry(r * 0.42, 0);
      const coalMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color("#2a0c08"),
        emissive: main,
        emissiveIntensity: 1.1,
        roughness: 0.7,
        metalness: 0.1,
      });
      coalMat.userData.pulse = { base: 1.1, amount: 0.32 };
      const flameMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#fff2b8"), 0.55), transparent: true, opacity: 0.88, depthWrite: false });
      const core = new THREE.Mesh(coreGeo, coalMat);
      core.rotation.set(0.4, 0.8, 0.2);
      const inner = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.28, 0), flameMat);
      list.push(core, inner);
      const sparkGeo = new THREE.TetrahedronGeometry(r * 0.075, 0);
      const sparkMat = new THREE.MeshBasicMaterial({ color: main.clone().lerp(new THREE.Color("#ffe599"), 0.45) });
      for (let i = 0; i < 14; i++) {
        const sp = new THREE.Mesh(sparkGeo, sparkMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.44 + rand() * 0.4);
        sp.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        sp.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        sp.scale.setScalar(0.5 + rand() * 0.9);
        list.push(sp);
      }
    } else if (inclusion === "goldleaf") {
      // Shimmering 3D metallic gold/silver foil flakes drifting at varied angles inside clear glass.
      const flakeGeo = new THREE.CircleGeometry(r * 0.16, 5);
      const foilMat = new THREE.MeshStandardMaterial({
        color: main,
        emissive: main,
        emissiveIntensity: 0.28,
        metalness: 1,
        roughness: 0.14,
        side: THREE.DoubleSide,
      });
      for (let i = 0; i < 24; i++) {
        const f = new THREE.Mesh(flakeGeo, foilMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.12 + rand() * 0.68);
        f.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        f.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        f.scale.set(0.45 + rand() * 0.9, 0.35 + rand() * 0.75, 1);
        list.push(f);
      }
    } else if (inclusion === "kraken") {
      // Coiled 3D abyssal tentacle spiral + glowing bioluminescent pearls suspended inside sea glass.
      const tentMat = new THREE.MeshStandardMaterial({
        color: tint.clone().multiplyScalar(0.55).lerp(new THREE.Color("#183238"), 0.45),
        emissive: main,
        emissiveIntensity: 0.22,
        roughness: 0.35,
        metalness: 0.35,
      });
      const pearlMat = new THREE.MeshStandardMaterial({
        color: main.clone().lerp(new THREE.Color("#ffffff"), 0.45),
        emissive: main,
        emissiveIntensity: 1.25,
        roughness: 0.15,
      });
      pearlMat.userData.pulse = { base: 1.25, amount: 0.25 };
      const segGeo = new THREE.SphereGeometry(r * 0.14, 10, 8);
      for (let i = 0; i < 14; i++) {
        const t = i / 13;
        const ang = t * Math.PI * 2.7;
        const rad = r * (0.48 * (1 - t * 0.55));
        const y = (t - 0.5) * r * 0.85;
        const seg = new THREE.Mesh(segGeo, tentMat);
        seg.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        seg.scale.setScalar(1.05 - t * 0.62);
        list.push(seg);
        if (i % 2 === 0 && i < 12) {
          const pearl = new THREE.Mesh(segGeo, pearlMat);
          pearl.position.set(Math.cos(ang) * (rad + r * 0.09), y, Math.sin(ang) * (rad + r * 0.09));
          pearl.scale.setScalar(0.32);
          list.push(pearl);
        }
      }
    } else {
      // "shards": floating faceted crystal prisms suspended at varied angles inside glass.
      const shardGeo = new THREE.OctahedronGeometry(r * 0.17, 0);
      const shardMat = new THREE.MeshPhysicalMaterial({
        color: main,
        emissive: main,
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.2,
        clearcoat: 1,
      });
      shardMat.userData.pulse = { base: 0.65, amount: 0.2 };
      for (let i = 0; i < 12; i++) {
        const sh = new THREE.Mesh(shardGeo, shardMat);
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const dist = r * (0.14 + rand() * 0.58);
        sh.position.set(dist * Math.sin(phi) * Math.cos(theta), dist * Math.sin(phi) * Math.sin(theta), dist * Math.cos(phi));
        sh.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
        sh.scale.set(0.55 + rand() * 0.45, 1.0 + rand() * 0.75, 0.55 + rand() * 0.45);
        list.push(sh);
      }
    }
    for (const m of list) m.renderOrder = 1;
    inclusionCache.set(key, list);
    found = list;
  }
  return found.map((mesh) => {
    const copy = new THREE.Mesh(mesh.geometry, mesh.material);
    copy.position.copy(mesh.position);
    copy.rotation.copy(mesh.rotation);
    copy.scale.copy(mesh.scale);
    copy.renderOrder = mesh.renderOrder;
    return copy;
  });
}
