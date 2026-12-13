import * as THREE from "three";
import { FLARE_FRAG, QUAD_VERT, SCORCH_FRAG, type VfxPalette } from "../combatVfxShaders";
import type { VfxTextures } from "./textures";
import { type GpuParticle, ParticlePool } from "./particles";
import { pointInPoly } from "./geometry";

// Full Three.js WebGL Combat & Spell Map VFX Engine.
// Renders in viewport pixel space with an OrthographicCamera mapped 1:1 to exact map world
// coordinates (camera.x, camera.y, camera.scale), so effects stay razor-sharp at any zoom
// and never exceed WebGL max texture limits even on huge battle maps.
// 0% CPU/GPU usage when idle: requestAnimationFrame halts the instant all active VFX finish.
export type Camera = { x: number; y: number; scale: number };

export type SceneEffect = {
  update: (now: number, dt: number) => boolean; // returns false when finished
  dispose: () => void;
};

export type EngineCtx = {
  scene: THREE.Scene;
  textures: VfxTextures;
  pools: Record<GpuParticle["kind"], ParticlePool>;
  gridSize: number;
  pxPerFt: number;
  quality: "full" | "light";
  addEffect: (fx: SceneEffect) => void;
};

export function rgbOf(v: [number, number, number]) {
  return new THREE.Vector3(v[0], v[1], v[2]);
}

export function makeShaderQuad(
  frag: string,
  uniforms: Record<string, THREE.IUniform>,
  w: number,
  h: number,
  renderOrder: number,
  blending: THREE.Blending = THREE.NormalBlending,
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  const mat = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: frag,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  return mesh;
}

// Build a shader mesh clipped to a star-shaped world LOS polygon around (ox, oy).
// When clip is present, builds a single-draw-call triangle fan in world space with
// exact quad-local UVs so spinning or directional hazards stop razor-sharp at walls.
export function makeClippedMesh(
  frag: string,
  uniforms: Record<string, THREE.IUniform>,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rot: number,
  ox: number,
  oy: number,
  clip: number[] | undefined,
  renderOrder: number,
  blending: THREE.Blending = THREE.NormalBlending,
): THREE.Mesh {
  if (!clip || clip.length < 6) {
    const mesh = makeShaderQuad(frag, uniforms, w, h, renderOrder, blending);
    mesh.position.set(cx, cy, 0);
    mesh.rotation.z = rot;
    return mesh;
  }
  const n = clip.length >> 1;
  const positions = new Float32Array((n + 1) * 3);
  const uvs = new Float32Array((n + 1) * 2);
  const indices: number[] = [];
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const writeVertex = (idx: number, wx: number, wy: number) => {
    positions[idx * 3] = wx;
    positions[idx * 3 + 1] = wy;
    positions[idx * 3 + 2] = 0;
    const dx = wx - cx;
    const dy = wy - cy;
    const lx = dx * cosR + dy * sinR;
    const ly = -dx * sinR + dy * cosR;
    uvs[idx * 2] = lx / w + 0.5;
    uvs[idx * 2 + 1] = ly / h + 0.5;
  };
  writeVertex(0, ox, oy);
  for (let k = 0; k < n; k++) {
    writeVertex(k + 1, clip[k * 2], clip[k * 2 + 1]);
    indices.push(0, k + 1, ((k + 1) % n) + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: frag,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  return mesh;
}

export function spawnRadialBurst(
  ctx: EngineCtx,
  x: number,
  y: number,
  count: number,
  speed: number,
  pal: VfxPalette,
  kind: GpuParticle["kind"] = "spark",
  sizeMul = 1,
  clip?: number[],
) {
  const pool = ctx.pools[kind];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = speed * (0.28 + Math.random() * 0.95);
    const pick = i % 4 === 0 ? pal.core : i % 4 === 1 ? pal.mid : i % 4 === 2 ? pal.outer : pal.dark;
    const px = x + (Math.random() - 0.5) * 6;
    const py = y + (Math.random() - 0.5) * 6;
    if (clip && !pointInPoly(px, py, clip)) continue;
    pool.spawn({
      x: px,
      y: py,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: (kind === "smoke" ? 26 + Math.random() * 28 : 8 + Math.random() * 14) * sizeMul,
      grow: kind === "smoke" ? 1.45 : -0.35,
      life: kind === "smoke" ? 0.9 + Math.random() * 0.7 : 0.42 + Math.random() * 0.52,
      age: 0,
      r: kind === "smoke" ? pal.dark[0] * 0.8 + 0.08 : pick[0],
      g: kind === "smoke" ? pal.dark[1] * 0.8 + 0.08 : pick[1],
      b: kind === "smoke" ? pal.dark[2] * 0.8 + 0.08 : pick[2],
      alpha: kind === "smoke" ? 0.48 : 0.95,
      drag: kind === "smoke" ? 0.94 : 0.91,
      gravity: kind === "smoke" ? -18 : 0,
      clip,
      kind,
    });
  }
}

export function spawnDirectionalSparks(
  ctx: EngineCtx,
  x: number,
  y: number,
  dirAngle: number,
  spreadRad: number,
  count: number,
  speed: number,
  pal: VfxPalette,
  kind: GpuParticle["kind"] = "spark",
  clip?: number[],
) {
  if (clip && !pointInPoly(x, y, clip)) return;
  const pool = ctx.pools[kind];
  for (let i = 0; i < count; i++) {
    const a = dirAngle + (Math.random() - 0.5) * spreadRad;
    const spd = speed * (0.35 + Math.random() * 0.95);
    const pick = i % 3 === 0 ? pal.core : i % 3 === 1 ? pal.mid : pal.outer;
    pool.spawn({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: 7 + Math.random() * 12,
      grow: -0.45,
      life: 0.34 + Math.random() * 0.38,
      age: 0,
      r: pick[0],
      g: pick[1],
      b: pick[2],
      alpha: 0.96,
      drag: 0.9,
      gravity: 0,
      clip,
      kind,
    });
  }
}

// Helper: brief arcane rune ring flashing under caster or target.
export function addRuneRing(ctx: EngineCtx, x: number, y: number, radius: number, pal: VfxPalette, durationMs: number, spinSpeed = 1.4): SceneEffect {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: ctx.textures.rune,
    color: new THREE.Color(pal.mid[0], pal.mid[1], pal.mid[2]),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, 0);
  mesh.renderOrder = 3;
  ctx.scene.add(mesh);
  const start = performance.now();
  return {
    update(now, dt) {
      const p = (now - start) / durationMs;
      if (p >= 1) return false;
      const fade = p < 0.16 ? p / 0.16 : 1 - (p - 0.16) / 0.84;
      const scale = 0.72 + Math.min(1, p * 2.5) * 0.34;
      mesh.scale.set(scale, scale, 1);
      mesh.rotation.z += spinSpeed * dt;
      mat.opacity = fade * 0.86;
      return true;
    },
    dispose() {
      ctx.scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}

// Helper: ground scorch / shatter crater decal.
export function addScorchDecal(ctx: EngineCtx, x: number, y: number, radius: number, pal: VfxPalette, durationMs: number, cracks = 1): SceneEffect {
  const mesh = makeShaderQuad(
    SCORCH_FRAG,
    {
      uProgress: { value: 0 },
      uSeed: { value: Math.random() * 10 },
      uCracks: { value: cracks },
      uGlow: { value: rgbOf(pal.mid) },
      uDark: { value: rgbOf(pal.dark) },
    },
    radius * 2.1,
    radius * 2.1,
    1,
  );
  mesh.position.set(x, y, 0);
  ctx.scene.add(mesh);
  const start = performance.now();
  return {
    update(now) {
      const p = (now - start) / durationMs;
      if (p >= 1) return false;
      (mesh.material as THREE.ShaderMaterial).uniforms.uProgress.value = p;
      return true;
    },
    dispose() {
      ctx.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
  };
}

// Helper: anamorphic starburst / parry / crit flare.
export function addFlare(ctx: EngineCtx, x: number, y: number, radius: number, pal: VfxPalette, durationMs: number, rays = 4): SceneEffect {
  const mesh = makeShaderQuad(
    FLARE_FRAG,
    {
      uProgress: { value: 0 },
      uRays: { value: rays },
      uCore: { value: rgbOf(pal.core) },
      uMid: { value: rgbOf(pal.mid) },
      uOuter: { value: rgbOf(pal.outer) },
      uDark: { value: rgbOf(pal.dark) },
    },
    radius * 2.4,
    radius * 2.4,
    9,
  );
  mesh.position.set(x, y, 0);
  mesh.rotation.z = Math.random() * 0.6;
  ctx.scene.add(mesh);
  const start = performance.now();
  return {
    update(now) {
      const p = (now - start) / durationMs;
      if (p >= 1) return false;
      (mesh.material as THREE.ShaderMaterial).uniforms.uProgress.value = p;
      return true;
    },
    dispose() {
      ctx.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
  };
}
