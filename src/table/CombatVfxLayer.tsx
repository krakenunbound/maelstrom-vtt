import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import {
  combatVfxPrefs,
  combatVfxTestBus,
  type CombatVfxCategory,
  type CombatVfxEvent,
  type TableCombatVfxOptions,
} from "./combatVfxPrefs";
import {
  BLAST_FRAG,
  BOLT_FRAG,
  FIRE_WHEEL_FRAG,
  FLAME_JET_FRAG,
  FLARE_FRAG,
  HEAL_FRAG,
  PORTAL_FRAG,
  QUAD_VERT,
  RUNE_TEX_FRAG,
  SAW_BLADE_FRAG,
  SCORCH_FRAG,
  SLASH_FRAG,
  SPIKE_TRAP_FRAG,
  buildRibbonGeometry,
  buildSlashGeometry,
  createVfxTextures,
  makeLightningPath,
  paletteFor,
  type VfxPalette,
  type VfxTextures,
} from "./combatVfxShaders";
import type { MapVfxProp } from "../session/useSession";
import { reducedMotion } from "../ui/accessibility";
import { rolling } from "../dice/diceStore";

// Full Three.js WebGL Combat & Spell Map VFX Engine.
// Renders in viewport pixel space with an OrthographicCamera mapped 1:1 to exact map world
// coordinates (camera.x, camera.y, camera.scale), so effects stay razor-sharp at any zoom
// and never exceed WebGL max texture limits even on huge battle maps.
// 0% CPU/GPU usage when idle: requestAnimationFrame halts the instant all active VFX finish.

type Camera = { x: number; y: number; scale: number };

type GpuParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  grow: number;
  life: number;
  age: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
  drag: number;
  gravity: number;
  swirl?: number;
  cx?: number;
  cy?: number;
  clip?: number[];
  kind: "spark" | "smoke" | "star" | "shard";
};

function pointInPoly(x: number, y: number, poly: number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function rayClipDist(ox: number, oy: number, angle: number, maxDist: number, clip?: number[]): number {
  if (!clip || clip.length < 6) return maxDist;
  const rx = Math.cos(angle);
  const ry = Math.sin(angle);
  let best = maxDist;
  for (let i = 0, j = clip.length - 2; i < clip.length; j = i, i += 2) {
    const cx = clip[j];
    const cy = clip[j + 1];
    const sx = clip[i] - cx;
    const sy = clip[i + 1] - cy;
    const denom = rx * sy - ry * sx;
    if (Math.abs(denom) < 1e-8) continue;
    const qx = cx - ox;
    const qy = cy - oy;
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * ry - qy * rx) / denom;
    if (t >= 0 && t < best && u >= -1e-4 && u <= 1 + 1e-4) best = t;
  }
  return best;
}

const MAX_PARTICLES_PER_KIND = 500;

const PARTICLE_VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale, 1.5, 160.0);
}
`;

const PARTICLE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
varying vec4 vColor;
void main() {
  vec4 tex = texture2D(uMap, gl_PointCoord);
  float a = tex.a * vColor.a;
  if (a < 0.008) discard;
  gl_FragColor = vec4(vColor.rgb * tex.rgb, a);
}
`;

class ParticlePool {
  kind: GpuParticle["kind"];
  items: GpuParticle[] = [];
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  points: THREE.Points;
  posArr = new Float32Array(MAX_PARTICLES_PER_KIND * 3);
  sizeArr = new Float32Array(MAX_PARTICLES_PER_KIND);
  colArr = new Float32Array(MAX_PARTICLES_PER_KIND * 4);
  posAttr: THREE.BufferAttribute;
  sizeAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
  lastDrawCount = 0;

  constructor(kind: GpuParticle["kind"], tex: THREE.Texture, renderOrder: number) {
    this.kind = kind;
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.sizeArr, 1).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colArr, 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("position", this.posAttr);
    this.geo.setAttribute("aSize", this.sizeAttr);
    this.geo.setAttribute("aColor", this.colAttr);
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: { uMap: { value: tex }, uScale: { value: 1 } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
  }

  spawn(p: GpuParticle) {
    if (this.items.length >= MAX_PARTICLES_PER_KIND) this.items.shift();
    this.items.push(p);
  }

  update(dt: number, pxScale: number): number {
    this.mat.uniforms.uScale.value = pxScale;
    if (this.items.length === 0) {
      if (this.lastDrawCount !== 0) {
        this.geo.setDrawRange(0, 0);
        this.lastDrawCount = 0;
      }
      return 0;
    }
    let write = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.items.splice(i, 1);
        continue;
      }
      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy *= dragPow;
      if (p.gravity) p.vy += p.gravity * dt;
      if (p.swirl && p.cx !== undefined && p.cy !== undefined) {
        const dx = p.x - p.cx;
        const dy = p.y - p.cy;
        const ang = p.swirl * dt;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        p.x = p.cx + dx * c - dy * s;
        p.y = p.cy + dx * s + dy * c;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.clip && !pointInPoly(p.x, p.y, p.clip)) {
        this.items.splice(i, 1);
        continue;
      }
      const frac = p.age / p.life;
      const fade = frac < 0.12 ? frac / 0.12 : 1 - (frac - 0.12) / 0.88;
      this.posArr[write * 3] = p.x;
      this.posArr[write * 3 + 1] = p.y;
      this.posArr[write * 3 + 2] = 0;
      this.sizeArr[write] = Math.max(1, p.size * (1 + p.grow * frac));
      this.colArr[write * 4] = p.r;
      this.colArr[write * 4 + 1] = p.g;
      this.colArr[write * 4 + 2] = p.b;
      this.colArr[write * 4 + 3] = p.alpha * fade;
      write++;
    }
    this.geo.setDrawRange(0, write);
    this.lastDrawCount = write;
    if (write > 0) {
      this.posAttr.clearUpdateRanges();
      this.posAttr.addUpdateRange(0, write * 3);
      this.posAttr.needsUpdate = true;
      this.sizeAttr.clearUpdateRanges();
      this.sizeAttr.addUpdateRange(0, write);
      this.sizeAttr.needsUpdate = true;
      this.colAttr.clearUpdateRanges();
      this.colAttr.addUpdateRange(0, write * 4);
      this.colAttr.needsUpdate = true;
    }
    return write;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

type SceneEffect = {
  update: (now: number, dt: number) => boolean; // returns false when finished
  dispose: () => void;
};

type EngineCtx = {
  scene: THREE.Scene;
  textures: VfxTextures;
  pools: Record<GpuParticle["kind"], ParticlePool>;
  gridSize: number;
  pxPerFt: number;
  quality: "full" | "light";
  addEffect: (fx: SceneEffect) => void;
};

function rgbOf(v: [number, number, number]) {
  return new THREE.Vector3(v[0], v[1], v[2]);
}

function makeShaderQuad(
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
function makeClippedMesh(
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

function spawnRadialBurst(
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

function spawnDirectionalSparks(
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
function addRuneRing(ctx: EngineCtx, x: number, y: number, radius: number, pal: VfxPalette, durationMs: number, spinSpeed = 1.4): SceneEffect {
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
function addScorchDecal(ctx: EngineCtx, x: number, y: number, radius: number, pal: VfxPalette, durationMs: number, cracks = 1): SceneEffect {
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
function addFlare(ctx: EngineCtx, x: number, y: number, radius: number, pal: VfxPalette, durationMs: number, rays = 4): SceneEffect {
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

// Build complete choreographed SceneEffects for an incoming CombatVfxEvent.
function buildEffectsForEvent(ev: CombatVfxEvent, ctx: EngineCtx): SceneEffect[] {
  const out: SceneEffect[] = [];
  const gs = ctx.gridSize;
  const pal = paletteFor(ev.style);
  const mult = (ev.intensity === "subtle" ? 0.65 : ev.intensity === "cinematic" ? 1.38 : 1.0) * (ctx.quality === "light" ? 0.55 : 1.0);
  const targets = ev.to?.length ? ev.to : ev.area ? [{ x: ev.area.x, y: ev.area.y, size: gs }] : [];
  const fromPt = ev.from ?? (targets[0] ? { x: targets[0].x - gs * 2.4, y: targets[0].y + gs * 0.4, size: gs } : null);

  // Add extra Crit sunburst overlay if crit is flagged!
  const addCritBurst = (tx: number, ty: number, span: number) => {
    if (!ev.crit) return;
    const cPal = paletteFor("crit");
    ctx.addEffect(addFlare(ctx, tx, ty, span * 1.45, cPal, 760, 8));
    spawnRadialBurst(ctx, tx, ty, Math.round(45 * mult), span * 4.4, cPal, "star", 1.15);
  };

  // 1. Area-of-Effect Spell Blast (Fireball, Cone of Cold, Lightning Line, Cube)
  if (ev.area) {
    const a = ev.area;
    const radPx = Math.max(gs * 1.1, (a.size || 20) * ctx.pxPerFt);
    const angRad = ((a.angle || 0) * Math.PI) / 180;
    const isLine = a.shape === "line";

    if (fromPt) out.push(addRuneRing(ctx, fromPt.x, fromPt.y, gs * 0.85, pal, 650, 2.6));

    if (isLine) {
      const ex = a.x + Math.cos(angRad) * radPx;
      const ey = a.y + Math.sin(angRad) * radPx;
      out.push(...buildLightningEffect(ctx, a.x, a.y, ex, ey, Math.max(gs * 0.75, (a.width || 5) * ctx.pxPerFt), pal, mult));
    } else {
      const hasComet = Boolean(fromPt && a.shape === "circle" && Math.hypot(a.x - fromPt.x, a.y - fromPt.y) > gs * 0.6);
      const cometMs = hasComet ? 260 : 0;
      const blastMs = 1280;
      const shapeCode = a.shape === "cone" ? 1 : a.shape === "square" ? 2 : 0;
      const spreadHalf = (((a.spread || 53) * Math.PI) / 180) / 2;

      // Optional blazing comet streaking from caster to blast center before detonation!
      if (hasComet && fromPt) {
        const cometMesh = makeShaderQuad(
          BLAST_FRAG,
          {
            uProgress: { value: 0.2 },
            uSeed: { value: Math.random() * 10 },
            uShape: { value: 0 },
            uSpread: { value: 0.5 },
            uIntensity: { value: 1.15 },
            uCore: { value: rgbOf(pal.core) },
            uMid: { value: rgbOf(pal.mid) },
            uOuter: { value: rgbOf(pal.outer) },
            uDark: { value: rgbOf(pal.dark) },
          },
          gs * 0.95,
          gs * 0.95,
          8,
        );
        ctx.scene.add(cometMesh);
        const start = performance.now();
        let trailAcc = 0;
        out.push({
          update(now, dt) {
            const p = (now - start) / cometMs;
            if (p >= 1) return false;
            const cx = fromPt.x + (a.x - fromPt.x) * p;
            const cy = fromPt.y + (a.y - fromPt.y) * p;
            cometMesh.position.set(cx, cy, 0);
            trailAcc += dt;
            if (trailAcc > 0.015) {
              trailAcc = 0;
              spawnRadialBurst(ctx, cx, cy, Math.max(2, Math.round(4 * mult)), gs * 1.1, pal, "spark", 0.75);
              spawnRadialBurst(ctx, cx, cy, 1, gs * 0.5, pal, "smoke", 0.55);
            }
            return true;
          },
          dispose() {
            ctx.scene.remove(cometMesh);
            cometMesh.geometry.dispose();
            (cometMesh.material as THREE.Material).dispose();
          },
        });
      }

      // Volumetric fBM Detonation Quad + Scorch Decal + Particle Explosion
      const quadW = a.shape === "cone" ? radPx * 1.15 : radPx * 2.25;
      const quadH = a.shape === "cone" ? radPx * 1.65 : radPx * 2.25;
      const blastMesh = makeShaderQuad(
        BLAST_FRAG,
        {
          uProgress: { value: 0 },
          uSeed: { value: Math.random() * 20 },
          uShape: { value: shapeCode },
          uSpread: { value: spreadHalf },
          uIntensity: { value: ev.intensity === "subtle" ? 0.8 : ev.intensity === "cinematic" ? 1.25 : 1.05 },
          uCore: { value: rgbOf(pal.core) },
          uMid: { value: rgbOf(pal.mid) },
          uOuter: { value: rgbOf(pal.outer) },
          uDark: { value: rgbOf(pal.dark) },
        },
        quadW,
        quadH,
        6,
      );
      if (a.shape === "cone") {
        blastMesh.position.set(a.x + Math.cos(angRad) * (quadW * 0.45), a.y + Math.sin(angRad) * (quadW * 0.45), 0);
        blastMesh.rotation.z = angRad;
      } else {
        blastMesh.position.set(a.x, a.y, 0);
        if (a.shape === "square") blastMesh.rotation.z = angRad;
      }
      blastMesh.visible = false;
      ctx.scene.add(blastMesh);
      const start = performance.now();
      let detonated = false;

      out.push({
        update(now) {
          const elapsed = now - start - cometMs;
          if (elapsed < 0) return true;
          const p = elapsed / blastMs;
          if (p >= 1) return false;
          if (!detonated) {
            detonated = true;
            blastMesh.visible = true;
            // Spawn scorch decal + burst sparks + billowing smoke
            if (a.shape === "circle" || a.shape === "square") {
              ctx.addEffect(addScorchDecal(ctx, a.x, a.y, radPx * 0.92, pal, 2100, ev.style === "fire" || ev.style === "lightning" ? 1 : 0.4));
              ctx.addEffect(addFlare(ctx, a.x, a.y, radPx * 0.85, pal, 520, 6));
            }
            const sparkKind = ev.style === "cold" ? "shard" : ev.style === "radiant" || ev.style === "arcane" ? "star" : "spark";
            spawnRadialBurst(ctx, a.x, a.y, Math.round(78 * mult), radPx * 2.2, pal, sparkKind, 1.15);
            spawnRadialBurst(ctx, a.x, a.y, Math.round(24 * mult), radPx * 1.15, pal, "smoke", 1.25);
          }
          (blastMesh.material as THREE.ShaderMaterial).uniforms.uProgress.value = p;
          return true;
        },
        dispose() {
          ctx.scene.remove(blastMesh);
          blastMesh.geometry.dispose();
          (blastMesh.material as THREE.Material).dispose();
        },
      });
    }
    return out;
  }

  // 2. Per-target combat effects
  for (const tgt of targets) {
    const span = Math.max(gs * 0.85, tgt.size || gs);
    const sx = fromPt ? fromPt.x : tgt.x - span * 2.4;
    const sy = fromPt ? fromPt.y : tgt.y;
    const dx = tgt.x - sx;
    const dy = tgt.y - sy;
    const angle = Math.atan2(dy, dx);

    // MISS / PARRY
    if (ev.miss && !["arrow", "bolt", "thrown", "laser", "missile"].includes(ev.style)) {
      const px = tgt.x - Math.cos(angle) * span * 0.45;
      const py = tgt.y - Math.sin(angle) * span * 0.45;
      const mPal = paletteFor("miss");
      out.push(addFlare(ctx, px, py, span * 0.85, mPal, 460, 4));
      spawnDirectionalSparks(ctx, px, py, angle + Math.PI, 2.2, Math.round(32 * mult), span * 3.6, mPal, "spark");
      continue;
    }

    // MELEE: SLASH
    if (ev.style === "slash") {
      const sGeo = buildSlashGeometry(span * 0.92, 0.34, Math.PI * 1.18, 40);
      const sMat = new THREE.ShaderMaterial({
        vertexShader: QUAD_VERT,
        fragmentShader: SLASH_FRAG,
        uniforms: {
          uProgress: { value: 0 },
          uSeed: { value: Math.random() * 10 },
          uCore: { value: rgbOf(pal.core) },
          uMid: { value: rgbOf(pal.mid) },
          uOuter: { value: rgbOf(pal.outer) },
          uDark: { value: rgbOf(pal.dark) },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(sGeo, sMat);
      mesh.position.set(tgt.x, tgt.y, 0);
      mesh.rotation.z = angle;
      mesh.renderOrder = 7;
      ctx.scene.add(mesh);

      const dur = ev.crit ? 680 : 540;
      const start = performance.now();
      let hitBurst = false;
      out.push({
        update(now) {
          const p = (now - start) / dur;
          if (p >= 1) return false;
          sMat.uniforms.uProgress.value = p;
          if (!hitBurst && p >= 0.22) {
            hitBurst = true;
            ctx.addEffect(addFlare(ctx, tgt.x, tgt.y, span * 0.72, pal, 340, 4));
            spawnDirectionalSparks(ctx, tgt.x, tgt.y, angle + 0.55, 1.35, Math.round((ev.crit ? 62 : 42) * mult), span * 4.1, pal, "spark");
            addCritBurst(tgt.x, tgt.y, span);
          }
          return true;
        },
        dispose() {
          ctx.scene.remove(mesh);
          sGeo.dispose();
          sMat.dispose();
        },
      });
      continue;
    }

    // MELEE: PIERCE
    if (ev.style === "pierce") {
      const start = performance.now();
      const dur = 480;
      const pts = [
        { x: tgt.x - Math.cos(angle) * span * 1.35, y: tgt.y - Math.sin(angle) * span * 1.35 },
        { x: tgt.x + Math.cos(angle) * span * 0.55, y: tgt.y + Math.sin(angle) * span * 0.55 },
      ];
      const geo = buildRibbonGeometry(pts, span * 0.28, true);
      const mat = new THREE.ShaderMaterial({
        vertexShader: QUAD_VERT,
        fragmentShader: BOLT_FRAG,
        uniforms: {
          uProgress: { value: 0 },
          uTime: { value: 0 },
          uSeed: { value: Math.random() * 10 },
          uBranch: { value: 0 },
          uCore: { value: rgbOf(pal.core) },
          uMid: { value: rgbOf(pal.mid) },
          uOuter: { value: rgbOf(pal.outer) },
          uDark: { value: rgbOf(pal.dark) },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 7;
      ctx.scene.add(mesh);
      out.push(addFlare(ctx, tgt.x, tgt.y, span * 0.85, pal, 400, 4));
      spawnDirectionalSparks(ctx, tgt.x, tgt.y, angle, 0.85, Math.round(38 * mult), span * 4.5, pal, "spark");
      addCritBurst(tgt.x, tgt.y, span);
      out.push({
        update(now) {
          const p = (now - start) / dur;
          if (p >= 1) return false;
          mat.uniforms.uProgress.value = p;
          mat.uniforms.uTime.value = p * 2;
          return true;
        },
        dispose() {
          ctx.scene.remove(mesh);
          geo.dispose();
          mat.dispose();
        },
      });
      continue;
    }

    // MELEE: BLUNT
    if (ev.style === "blunt") {
      out.push(addScorchDecal(ctx, tgt.x, tgt.y, span * 1.05, pal, 1650, 1.4));
      out.push(addFlare(ctx, tgt.x, tgt.y, span * 0.95, pal, 460, 6));
      spawnRadialBurst(ctx, tgt.x, tgt.y, Math.round(42 * mult), span * 3.4, pal, "spark", 1.0);
      spawnRadialBurst(ctx, tgt.x, tgt.y, Math.round(14 * mult), span * 1.6, pal, "smoke", 0.9);
      addCritBurst(tgt.x, tgt.y, span);
      continue;
    }

    // RANGED: ARROW / BOLT / THROWN
    if (ev.style === "arrow" || ev.style === "bolt" || ev.style === "thrown") {
      const missOffX = ev.miss ? -Math.sin(angle) * span * 0.65 : 0;
      const missOffY = ev.miss ? Math.cos(angle) * span * 0.65 : 0;
      const ex = tgt.x + missOffX;
      const ey = tgt.y + missOffY;
      const dist = Math.hypot(ex - sx, ey - sy);
      const flyMs = Math.max(210, Math.min(460, dist * 0.65));
      const stickMs = ev.miss ? 140 : 420;
      const totalMs = flyMs + stickMs;
      const arrowLen = Math.max(span * 1.45, 92);

      const aGeo = new THREE.PlaneGeometry(arrowLen, arrowLen * 0.38);
      const aMat = new THREE.MeshBasicMaterial({
        map: ctx.textures.arrow,
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const aMesh = new THREE.Mesh(aGeo, aMat);
      aMesh.renderOrder = 8;
      ctx.scene.add(aMesh);

      // Slipstream ribbon behind the arrow
      let trailMesh: THREE.Mesh | null = null;
      const trailMat = new THREE.ShaderMaterial({
        vertexShader: QUAD_VERT,
        fragmentShader: BOLT_FRAG,
        uniforms: {
          uProgress: { value: 0.25 },
          uTime: { value: 0 },
          uSeed: { value: 1 },
          uBranch: { value: 0.45 },
          uCore: { value: rgbOf(pal.core) },
          uMid: { value: rgbOf(pal.mid) },
          uOuter: { value: rgbOf(pal.outer) },
          uDark: { value: rgbOf(pal.dark) },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const start = performance.now();
      let impacted = false;
      const arcLift = Math.min(span * 0.55, dist * 0.08);
      const trailPts: { x: number; y: number }[] = [];

      out.push({
        update(now) {
          const elapsed = now - start;
          if (elapsed >= totalMs) return false;
          if (elapsed < flyMs) {
            const ft = elapsed / flyMs;
            const lift = Math.sin(ft * Math.PI) * arcLift;
            const cx = sx + (ex - sx) * ft;
            const cy = sy + (ey - sy) * ft - lift;
            const nextFt = Math.min(1, ft + 0.04);
            const nx = sx + (ex - sx) * nextFt;
            const ny = sy + (ey - sy) * nextFt - Math.sin(nextFt * Math.PI) * arcLift;
            const rot = Math.atan2(ny - cy, nx - cx);
            aMesh.position.set(cx, cy, 0);
            aMesh.rotation.z = rot;
            trailPts.push({ x: cx, y: cy });
            if (trailPts.length > 10) trailPts.shift();
            if (trailPts.length >= 2) {
              if (trailMesh) {
                ctx.scene.remove(trailMesh);
                trailMesh.geometry.dispose();
              }
              const rGeo = buildRibbonGeometry(trailPts, span * 0.16, true);
              trailMesh = new THREE.Mesh(rGeo, trailMat);
              trailMesh.renderOrder = 6;
              ctx.scene.add(trailMesh);
            }
          } else {
            const sp = (elapsed - flyMs) / stickMs;
            if (!impacted) {
              impacted = true;
              if (trailMesh) {
                ctx.scene.remove(trailMesh);
                trailMesh.geometry.dispose();
                trailMesh = null;
              }
              ctx.addEffect(addFlare(ctx, ex, ey, span * (ev.miss ? 0.55 : 0.78), ev.miss ? paletteFor("miss") : pal, 380, 4));
              spawnDirectionalSparks(ctx, ex, ey, angle + Math.PI, 1.5, Math.round((ev.miss ? 18 : 34) * mult), span * 3.4, ev.miss ? paletteFor("miss") : pal, "spark");
              addCritBurst(ex, ey, span);
            }
            // Brief realistic arrow shudder as it sticks into target
            const quiver = Math.sin(sp * 38) * 0.12 * (1 - sp);
            aMesh.position.set(ex - Math.cos(angle) * arrowLen * 0.25, ey - Math.sin(angle) * arrowLen * 0.25, 0);
            aMesh.rotation.z = angle + quiver;
            aMat.opacity = 1 - Math.max(0, (sp - 0.45) / 0.55);
          }
          return true;
        },
        dispose() {
          ctx.scene.remove(aMesh);
          aGeo.dispose();
          aMat.dispose();
          if (trailMesh) {
            ctx.scene.remove(trailMesh);
            trailMesh.geometry.dispose();
          }
          trailMat.dispose();
        },
      });
      continue;
    }

    // RANGED: LASER / BLASTER
    if (ev.style === "laser") {
      out.push(...buildLaserEffect(ctx, sx, sy, tgt.x, tgt.y, span, pal, mult));
      addCritBurst(tgt.x, tgt.y, span);
      continue;
    }

    // SPELL: MAGIC MISSILE (4 braided homing arcane darts!)
    if (ev.style === "missile") {
      if (fromPt) out.push(addRuneRing(ctx, sx, sy, span * 0.72, pal, 520, 2.8));
      const dartCount = ctx.quality === "light" ? 3 : 4;
      for (let d = 0; d < dartCount; d++) {
        const delay = d * 75;
        const side = (d % 2 === 0 ? 1 : -1) * (0.65 + (d >> 1) * 0.55) * span;
        out.push(buildHomingDart(ctx, sx, sy, tgt.x, tgt.y, side, delay, span, pal, mult));
      }
      continue;
    }

    // SPELL: LIGHTNING BOLT (multi-branch flickering volumetric plasma arcs!)
    if (ev.style === "lightning") {
      if (fromPt) out.push(addRuneRing(ctx, sx, sy, span * 0.78, pal, 520, 3.2));
      out.push(...buildLightningEffect(ctx, sx, sy, tgt.x, tgt.y, span * 0.55, pal, mult));
      out.push(addScorchDecal(ctx, tgt.x, tgt.y, span * 0.85, pal, 1600, 1.1));
      addCritBurst(tgt.x, tgt.y, span);
      continue;
    }

    // HEALING / BUFF PILLAR + ROTATING SACRED RUNE RING
    if (ev.style === "heal" || ev.style === "buff") {
      out.push(addRuneRing(ctx, tgt.x, tgt.y, span * 0.96, pal, 1320, 1.35));
      const healMesh = makeShaderQuad(
        HEAL_FRAG,
        {
          uProgress: { value: 0 },
          uTime: { value: 0 },
          uCore: { value: rgbOf(pal.core) },
          uMid: { value: rgbOf(pal.mid) },
          uOuter: { value: rgbOf(pal.outer) },
          uDark: { value: rgbOf(pal.dark) },
        },
        span * 2.5,
        span * 2.5,
        6,
      );
      healMesh.position.set(tgt.x, tgt.y, 0);
      ctx.scene.add(healMesh);
      const start = performance.now();
      const dur = 1280;
      // Spawn swirling upward healing star motes
      const moteCount = Math.round(52 * mult);
      for (let i = 0; i < moteCount; i++) {
        const a = (i / moteCount) * Math.PI * 2 + Math.random() * 0.5;
        const r = span * (0.18 + Math.random() * 0.62);
        const pick = i % 3 === 0 ? pal.core : i % 3 === 1 ? pal.mid : pal.outer;
        ctx.pools.star.spawn({
          x: tgt.x + Math.cos(a) * r,
          y: tgt.y + Math.sin(a) * r + span * 0.15,
          vx: (Math.random() - 0.5) * span * 0.18,
          vy: -span * (0.75 + Math.random() * 0.85),
          size: 10 + Math.random() * 14,
          grow: -0.25,
          life: 0.75 + Math.random() * 0.55,
          age: 0,
          r: pick[0],
          g: pick[1],
          b: pick[2],
          alpha: 0.95,
          drag: 0.98,
          gravity: 0,
          swirl: 2.1,
          cx: tgt.x,
          cy: tgt.y,
          kind: "star",
        });
      }
      out.push({
        update(now) {
          const p = (now - start) / dur;
          if (p >= 1) return false;
          const u = (healMesh.material as THREE.ShaderMaterial).uniforms;
          u.uProgress.value = p;
          u.uTime.value = (now - start) / 1000;
          return true;
        },
        dispose() {
          ctx.scene.remove(healMesh);
          healMesh.geometry.dispose();
          (healMesh.material as THREE.Material).dispose();
        },
      });
      continue;
    }

    // SINGLE-TARGET ELEMENTAL / ARCANE SPELL (comet flight + volumetric fBM detonation!)
    if (fromPt) out.push(addRuneRing(ctx, sx, sy, span * 0.75, pal, 520, 2.4));
    const singleArea: CombatVfxEvent = {
      ...ev,
      area: { shape: "circle", x: tgt.x, y: tgt.y, size: Math.max(10, (span * 1.15) / ctx.pxPerFt), angle: 0 },
      to: [tgt],
    };
    out.push(...buildEffectsForEvent(singleArea, ctx));
    addCritBurst(tgt.x, tgt.y, span);
  }

  return out;
}

// Multi-branch flickering volumetric Three.js Lightning Bolt
function buildLightningEffect(
  ctx: EngineCtx,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  pal: VfxPalette,
  mult: number,
): SceneEffect[] {
  const out: SceneEffect[] = [];
  const dur = 820;
  const start = performance.now();
  const group = new THREE.Group();
  group.renderOrder = 8;
  ctx.scene.add(group);

  const mainMat = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: BOLT_FRAG,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uSeed: { value: Math.random() * 10 },
      uBranch: { value: 0 },
      uCore: { value: rgbOf(pal.core) },
      uMid: { value: rgbOf(pal.mid) },
      uOuter: { value: rgbOf(pal.outer) },
      uDark: { value: rgbOf(pal.dark) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const branchMat = mainMat.clone();
  branchMat.uniforms = {
    ...THREE.UniformsUtils.clone(mainMat.uniforms),
    uBranch: { value: 1 },
  };

  const clearMeshes = () => {
    while (group.children.length) {
      const m = group.children.pop() as THREE.Mesh;
      m.geometry.dispose();
    }
  };

  const rebuildForks = () => {
    clearMeshes();
    const dist = Math.hypot(x2 - x1, y2 - y1) || 1;
    const mainPts = makeLightningPath(x1, y1, x2, y2, Math.min(width * 0.95, dist * 0.14), 16);
    const mainMesh = new THREE.Mesh(buildRibbonGeometry(mainPts, Math.max(18, width * 0.65), true), mainMat);
    mainMesh.renderOrder = 8;
    group.add(mainMesh);

    // Secondary bright overlapping arc for richer volumetric core
    const secPts = makeLightningPath(x1, y1, x2, y2, Math.min(width * 1.15, dist * 0.18), 14);
    const secMesh = new THREE.Mesh(buildRibbonGeometry(secPts, Math.max(10, width * 0.34), true), branchMat);
    secMesh.renderOrder = 8;
    group.add(secMesh);

    // 5-7 forked sub-branches shooting off the main trunk!
    const forks = ctx.quality === "light" ? 4 : 7;
    const baseAng = Math.atan2(y2 - y1, x2 - x1);
    for (let f = 0; f < forks; f++) {
      const idx = 2 + Math.floor(Math.random() * (mainPts.length - 4));
      const root = mainPts[idx];
      const fAng = baseAng + (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.75);
      const fLen = dist * (0.16 + Math.random() * 0.24);
      const fPts = makeLightningPath(root.x, root.y, root.x + Math.cos(fAng) * fLen, root.y + Math.sin(fAng) * fLen, width * 0.32, 6);
      const fMesh = new THREE.Mesh(buildRibbonGeometry(fPts, Math.max(7, width * 0.24), true), branchMat);
      fMesh.renderOrder = 7;
      group.add(fMesh);
    }

    // Electrocution arcs crackling around the target!
    const cageCount = ctx.quality === "light" ? 2 : 4;
    for (let c = 0; c < cageCount; c++) {
      const a0 = Math.random() * Math.PI * 2;
      const a1 = a0 + 1.4 + Math.random() * 1.2;
      const r = Math.max(24, width * 0.95);
      const cPts = makeLightningPath(x2 + Math.cos(a0) * r, y2 + Math.sin(a0) * r, x2 + Math.cos(a1) * r, y2 + Math.sin(a1) * r, r * 0.38, 6);
      const cMesh = new THREE.Mesh(buildRibbonGeometry(cPts, Math.max(6, width * 0.2), true), branchMat);
      cMesh.renderOrder = 8;
      group.add(cMesh);
    }
  };

  rebuildForks();
  out.push(addFlare(ctx, x1, y1, width * 0.9, pal, 420, 6));
  out.push(addFlare(ctx, x2, y2, width * 1.65, pal, 640, 8));
  spawnRadialBurst(ctx, x2, y2, Math.round(62 * mult), width * 5.2, pal, "spark", 0.95);
  spawnRadialBurst(ctx, x2, y2, Math.round(12 * mult), width * 2.0, pal, "smoke", 0.75);

  let lastSeedStep = 0;
  out.push({
    update(now) {
      const elapsed = now - start;
      const p = elapsed / dur;
      if (p >= 1) return false;
      const step = Math.floor(elapsed / 115);
      if (step !== lastSeedStep && p < 0.75) {
        lastSeedStep = step;
        rebuildForks();
      }
      mainMat.uniforms.uProgress.value = p;
      mainMat.uniforms.uTime.value = elapsed / 1000;
      branchMat.uniforms.uProgress.value = p;
      branchMat.uniforms.uTime.value = elapsed / 1000;
      return true;
    },
    dispose() {
      clearMeshes();
      ctx.scene.remove(group);
      mainMat.dispose();
      branchMat.dispose();
    },
  });
  return out;
}

function buildLaserEffect(
  ctx: EngineCtx,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  span: number,
  pal: VfxPalette,
  mult: number,
): SceneEffect[] {
  const out: SceneEffect[] = [];
  const pts = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
  const geo = buildRibbonGeometry(pts, Math.max(16, span * 0.32), false);
  const mat = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: BOLT_FRAG,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uSeed: { value: 3 },
      uBranch: { value: 0 },
      uCore: { value: rgbOf(pal.core) },
      uMid: { value: rgbOf(pal.mid) },
      uOuter: { value: rgbOf(pal.outer) },
      uDark: { value: rgbOf(pal.dark) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 8;
  ctx.scene.add(mesh);
  out.push(addFlare(ctx, x1, y1, span * 0.6, pal, 280, 4));
  out.push(addFlare(ctx, x2, y2, span * 1.05, pal, 460, 6));
  spawnRadialBurst(ctx, x2, y2, Math.round(42 * mult), span * 3.8, pal, "spark", 0.9);
  const start = performance.now();
  const dur = 480;
  out.push({
    update(now) {
      const p = (now - start) / dur;
      if (p >= 1) return false;
      mat.uniforms.uProgress.value = p;
      mat.uniforms.uTime.value = (now - start) / 1000;
      return true;
    },
    dispose() {
      ctx.scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  });
  return out;
}

function buildHomingDart(
  ctx: EngineCtx,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  curveOffset: number,
  delayMs: number,
  span: number,
  pal: VfxPalette,
  mult: number,
): SceneEffect {
  const start = performance.now() + delayMs;
  const flyMs = 460;
  const ang = Math.atan2(ty - sy, tx - sx);
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);
  const trailPts: { x: number; y: number }[] = [];
  let trailMesh: THREE.Mesh | null = null;
  const trailMat = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: BOLT_FRAG,
    uniforms: {
      uProgress: { value: 0.25 },
      uTime: { value: 0 },
      uSeed: { value: Math.random() * 10 },
      uBranch: { value: 0 },
      uCore: { value: rgbOf(pal.core) },
      uMid: { value: rgbOf(pal.mid) },
      uOuter: { value: rgbOf(pal.outer) },
      uDark: { value: rgbOf(pal.dark) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  let hit = false;
  return {
    update(now) {
      const elapsed = now - start;
      if (elapsed < 0) return true;
      const p = elapsed / flyMs;
      if (p >= 1) {
        if (!hit) {
          hit = true;
          spawnRadialBurst(ctx, tx, ty, Math.round(18 * mult), span * 2.8, pal, "star", 0.85);
        }
        return false;
      }
      const bend = Math.sin(p * Math.PI) * curveOffset;
      const cx = sx + (tx - sx) * p + nx * bend;
      const cy = sy + (ty - sy) * p + ny * bend;
      trailPts.push({ x: cx, y: cy });
      if (trailPts.length > 14) trailPts.shift();
      if (trailPts.length >= 2) {
        if (trailMesh) {
          ctx.scene.remove(trailMesh);
          trailMesh.geometry.dispose();
        }
        trailMesh = new THREE.Mesh(buildRibbonGeometry(trailPts, Math.max(12, span * 0.24), true), trailMat);
        trailMesh.renderOrder = 8;
        ctx.scene.add(trailMesh);
      }
      trailMat.uniforms.uTime.value = elapsed / 1000;
      return true;
    },
    dispose() {
      if (trailMesh) {
        ctx.scene.remove(trailMesh);
        trailMesh.geometry.dispose();
      }
      trailMat.dispose();
    },
  };
}

// Persistent animated map hazard instance managed in the same Three.js scene.
type PersistentHazard = {
  prop: MapVfxProp;
  group: THREE.Group;
  update: (nowSec: number, dt: number, calm: boolean, ctx: EngineCtx) => void;
  dispose: () => void;
};

function hazardCycleEnvelope(prop: MapVfxProp, nowSec: number): { active: number; telegraph: number } {
  if (!prop.active) return { active: 0, telegraph: 0 };
  if (!prop.cycle) return { active: 1, telegraph: 0 };
  const period = Math.max(1.2, prop.cycleSeconds || 4);
  const t = ((nowSec / period) + (prop.phase || 0)) % 1;
  // 0.00..0.48: active burst; 0.48..0.55: shutoff; 0.85..1.00: ember/warning telegraph before next burst!
  if (t < 0.06) return { active: t / 0.06, telegraph: 1 };
  if (t < 0.48) return { active: 1, telegraph: 0 };
  if (t < 0.56) return { active: 1 - (t - 0.48) / 0.08, telegraph: 0 };
  if (t > 0.84) return { active: 0, telegraph: (t - 0.84) / 0.16 };
  return { active: 0, telegraph: 0 };
}

function buildPersistentHazard(prop: MapVfxProp, ctx: EngineCtx): PersistentHazard {
  const group = new THREE.Group();
  const pal = paletteFor(prop.palette || "fire");
  const disposables: { dispose: () => void }[] = [];
  const rad = Math.max(24, prop.radius || 140);
  const angRad = ((prop.angle || 0) * Math.PI) / 180;
  let particleAcc = 0;

  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  let update: PersistentHazard["update"] = () => undefined;

  if (prop.kind === "fire-wheel") {
    let spinAngle = angRad;
    const mesh = makeClippedMesh(
      FIRE_WHEEL_FRAG,
      {
        uTime: { value: 0 },
        uAngle: { value: spinAngle },
        uSpokes: { value: Math.max(2, prop.spokes || 4) },
        uActive: { value: prop.active ? 1 : 0 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      rad * 2,
      rad * 2,
      prop.x,
      prop.y,
      0,
      prop.x,
      prop.y,
      prop.clip,
      5,
    );
    track(mesh.geometry);
    track(mesh.material as THREE.Material);
    group.add(mesh);
    update = (nowSec, dt, calm, eCtx) => {
      const { active } = hazardCycleEnvelope(prop, nowSec);
      const u = (mesh.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = calm ? 0.5 : nowSec * (prop.speed || 1);
      u.uActive.value = active;
      if (!calm && active > 0.1) {
        spinAngle += dt * (prop.speed || 1) * 1.15;
        u.uAngle.value = spinAngle;
        particleAcc += dt;
        if (particleAcc > (eCtx.quality === "light" ? 0.18 : 0.08)) {
          particleAcc = 0;
          const spokes = Math.max(2, prop.spokes || 4);
          const idx = Math.floor(Math.random() * spokes);
          const a = spinAngle + (idx * Math.PI * 2) / spokes;
          const maxR = rayClipDist(prop.x, prop.y, a, rad, prop.clip);
          if (maxR > 18) {
            const r = Math.min(maxR - 4, rad * (0.45 + Math.random() * 0.45));
            spawnRadialBurst(eCtx, prop.x + Math.cos(a) * r, prop.y + Math.sin(a) * r, 2, rad * 0.55, pal, "spark", 0.7, prop.clip);
          }
        }
      }
    };
  } else if (prop.kind === "flame-jet" || prop.kind === "steam-vent") {
    const jetLen = rad * 2.1;
    const jetW = rad * 0.95;
    // Offset quad so nozzle sits exactly at (prop.x, prop.y) and fires along angRad!
    const mesh = makeClippedMesh(
      FLAME_JET_FRAG,
      {
        uTime: { value: 0 },
        uActive: { value: prop.active ? 1 : 0 },
        uTelegraph: { value: 0 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      jetLen,
      jetW,
      prop.x + Math.cos(angRad) * (jetLen * 0.45),
      prop.y + Math.sin(angRad) * (jetLen * 0.45),
      angRad,
      prop.x,
      prop.y,
      prop.clip,
      5,
    );
    track(mesh.geometry);
    track(mesh.material as THREE.Material);
    group.add(mesh);
    update = (nowSec, dt, calm, eCtx) => {
      const { active, telegraph } = hazardCycleEnvelope(prop, nowSec);
      const u = (mesh.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = calm ? 0.5 : nowSec * (prop.speed || 1);
      u.uActive.value = active;
      u.uTelegraph.value = telegraph;
      if (!calm && active > 0.3) {
        particleAcc += dt;
        if (particleAcc > (eCtx.quality === "light" ? 0.16 : 0.07)) {
          particleAcc = 0;
          const pKind = prop.kind === "steam-vent" ? "smoke" : "spark";
          const maxJet = rayClipDist(prop.x, prop.y, angRad, jetLen, prop.clip);
          if (maxJet > 16) {
            const off = Math.min(14, maxJet * 0.4);
            spawnDirectionalSparks(eCtx, prop.x + Math.cos(angRad) * off, prop.y + Math.sin(angRad) * off, angRad, 0.42, 2, jetLen * 1.15, pal, pKind, prop.clip);
          }
        }
      }
    };
  } else if (prop.kind === "spike-trap") {
    const mesh = makeClippedMesh(
      SPIKE_TRAP_FRAG,
      {
        uExtend: { value: prop.active ? 1 : 0 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      rad * 1.45,
      rad * 1.45,
      prop.x,
      prop.y,
      angRad,
      prop.x,
      prop.y,
      prop.clip,
      4,
    );
    track(mesh.geometry);
    track(mesh.material as THREE.Material);
    group.add(mesh);
    update = (nowSec) => {
      const { active } = hazardCycleEnvelope(prop, nowSec);
      // Snap sharply out like mechanical spring-loaded dungeon spikes!
      const sharp = active > 0.01 ? Math.pow(active, 0.35) : 0;
      (mesh.material as THREE.ShaderMaterial).uniforms.uExtend.value = sharp;
    };
  } else if (prop.kind === "saw-blade") {
    let spinAngle = 0;
    const mesh = makeClippedMesh(
      SAW_BLADE_FRAG,
      {
        uTime: { value: 0 },
        uAngle: { value: 0 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      rad * 1.7,
      rad * 1.7,
      prop.x,
      prop.y,
      0,
      prop.x,
      prop.y,
      prop.clip,
      5,
    );
    track(mesh.geometry);
    track(mesh.material as THREE.Material);
    group.add(mesh);
    update = (nowSec, dt, calm, eCtx) => {
      const { active } = hazardCycleEnvelope(prop, nowSec);
      mesh.visible = prop.active;
      if (!calm && active > 0.1) {
        spinAngle += dt * (prop.speed || 1) * 7.5 * active;
        (mesh.material as THREE.ShaderMaterial).uniforms.uAngle.value = spinAngle;
        particleAcc += dt;
        if (particleAcc > (eCtx.quality === "light" ? 0.22 : 0.1)) {
          particleAcc = 0;
          const a = Math.random() * Math.PI * 2;
          const maxR = rayClipDist(prop.x, prop.y, a, rad * 0.72, prop.clip);
          if (maxR > 12) {
            const r = Math.min(maxR - 2, rad * 0.72);
            const px = prop.x + Math.cos(a) * r;
            const py = prop.y + Math.sin(a) * r;
            spawnDirectionalSparks(eCtx, px, py, a + Math.PI * 0.5, 0.5, 2, rad * 1.8, paletteFor("miss"), "spark", prop.clip);
          }
        }
      }
    };
  } else if (prop.kind === "tesla-arc") {
    const x1 = prop.x;
    const y1 = prop.y;
    const x2 = prop.x2 ?? prop.x + Math.round(rad * 1.6);
    const y2 = prop.y2 ?? prop.y;
    // Two forged metal Tesla coil pylons at both ends
    const postGeo = track(new THREE.CircleGeometry(Math.max(10, rad * 0.13), 20));
    const postMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.25, 0.32), side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
    const capGeo = track(new THREE.CircleGeometry(Math.max(5, rad * 0.065), 16));
    const capMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.mid[0], pal.mid[1], pal.mid[2]), side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
    for (const [px, py] of [[x1, y1], [x2, y2]]) {
      const pMesh = new THREE.Mesh(postGeo, postMat);
      pMesh.position.set(px, py, 0);
      pMesh.renderOrder = 6;
      const cMesh = new THREE.Mesh(capGeo, capMat);
      cMesh.position.set(px, py, 0);
      cMesh.renderOrder = 7;
      group.add(pMesh, cMesh);
    }

    const arcGroup = new THREE.Group();
    group.add(arcGroup);
    const mainMat = track(new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: BOLT_FRAG,
      uniforms: {
        uProgress: { value: 0.3 },
        uTime: { value: 0 },
        uSeed: { value: Math.random() * 10 },
        uBranch: { value: 0 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const branchMat = track(mainMat.clone());
    branchMat.uniforms = { ...THREE.UniformsUtils.clone(mainMat.uniforms), uBranch: { value: 1 } };

    const clearArcs = () => {
      while (arcGroup.children.length) {
        const m = arcGroup.children.pop() as THREE.Mesh;
        m.geometry.dispose();
      }
    };
    const rebuildArcs = (quality: "full" | "light") => {
      clearArcs();
      const dist = Math.hypot(x2 - x1, y2 - y1) || 1;
      const jitter = Math.min(rad * 0.42, dist * 0.16);
      const pts = makeLightningPath(x1, y1, x2, y2, jitter, 14);
      const m1 = new THREE.Mesh(buildRibbonGeometry(pts, Math.max(14, rad * 0.22), true), mainMat);
      m1.renderOrder = 8;
      arcGroup.add(m1);
      const pts2 = makeLightningPath(x1, y1, x2, y2, jitter * 1.25, 12);
      const m2 = new THREE.Mesh(buildRibbonGeometry(pts2, Math.max(8, rad * 0.12), true), branchMat);
      m2.renderOrder = 8;
      arcGroup.add(m2);
      const forks = quality === "light" ? 2 : 4;
      const baseAng = Math.atan2(y2 - y1, x2 - x1);
      for (let f = 0; f < forks; f++) {
        const idx = 2 + Math.floor(Math.random() * (pts.length - 4));
        const root = pts[idx];
        const fAng = baseAng + (Math.random() < 0.5 ? 1 : -1) * (0.55 + Math.random() * 0.7);
        const fLen = dist * (0.14 + Math.random() * 0.18);
        const fPts = makeLightningPath(root.x, root.y, root.x + Math.cos(fAng) * fLen, root.y + Math.sin(fAng) * fLen, jitter * 0.4, 5);
        const fm = new THREE.Mesh(buildRibbonGeometry(fPts, Math.max(6, rad * 0.09), true), branchMat);
        fm.renderOrder = 7;
        arcGroup.add(fm);
      }
    };
    if (!prop.arcBlocked) rebuildArcs(ctx.quality);
    let lastArcTick = 0;
    update = (nowSec, dt, calm, eCtx) => {
      const { active } = hazardCycleEnvelope(prop, nowSec);
      const showArc = active > 0.05 && !prop.arcBlocked;
      arcGroup.visible = showArc;
      if (showArc) {
        mainMat.uniforms.uTime.value = calm ? 0 : nowSec * (prop.speed || 1);
        branchMat.uniforms.uTime.value = calm ? 0 : nowSec * (prop.speed || 1);
        if (!calm) {
          const tick = Math.floor(nowSec * (prop.speed || 1) * 9);
          if (tick !== lastArcTick) {
            lastArcTick = tick;
            rebuildArcs(eCtx.quality);
          }
          particleAcc += dt;
          if (particleAcc > (eCtx.quality === "light" ? 0.25 : 0.12)) {
            particleAcc = 0;
            const end = Math.random() < 0.5 ? [x1, y1] : [x2, y2];
            spawnRadialBurst(eCtx, end[0], end[1], 2, rad * 0.8, pal, "spark", 0.65);
          }
        }
      }
    };
    disposables.push({ dispose: clearArcs });
  } else if (prop.kind === "portal") {
    let runeAngle = 0;
    const mesh = makeClippedMesh(
      PORTAL_FRAG,
      {
        uTime: { value: 0 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      rad * 2,
      rad * 2,
      prop.x,
      prop.y,
      0,
      prop.x,
      prop.y,
      prop.clip,
      4,
    );
    track(mesh.geometry);
    track(mesh.material as THREE.Material);
    const runeMesh = makeClippedMesh(
      RUNE_TEX_FRAG,
      {
        uMap: { value: ctx.textures.rune },
        uColor: { value: rgbOf(pal.core) },
        uOpacity: { value: 0.65 },
        uAngle: { value: 0 },
      },
      rad * 1.95,
      rad * 1.95,
      prop.x,
      prop.y,
      0,
      prop.x,
      prop.y,
      prop.clip,
      5,
    );
    track(runeMesh.geometry);
    track(runeMesh.material as THREE.Material);
    group.add(mesh, runeMesh);
    update = (nowSec, dt, calm, eCtx) => {
      const { active } = hazardCycleEnvelope(prop, nowSec);
      group.visible = active > 0.05;
      if (active > 0.05) {
        (mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = calm ? 0.5 : nowSec * (prop.speed || 1);
        if (!calm) {
          runeAngle -= dt * (prop.speed || 1) * 0.75;
          (runeMesh.material as THREE.ShaderMaterial).uniforms.uAngle.value = runeAngle;
          particleAcc += dt;
          if (particleAcc > (eCtx.quality === "light" ? 0.25 : 0.12)) {
            particleAcc = 0;
            const a = Math.random() * Math.PI * 2;
            const maxR = rayClipDist(prop.x, prop.y, a, rad * 0.85, prop.clip);
            if (maxR > 16) {
              const r = Math.min(maxR - 4, rad * (0.4 + Math.random() * 0.45));
              eCtx.pools.star.spawn({
                x: prop.x + Math.cos(a) * r,
                y: prop.y + Math.sin(a) * r,
                vx: -Math.cos(a) * rad * 0.35,
                vy: -Math.sin(a) * rad * 0.35,
                size: 8 + Math.random() * 8,
                grow: -0.4,
                life: 0.85,
                age: 0,
                r: pal.core[0],
                g: pal.core[1],
                b: pal.core[2],
                alpha: 0.9,
                drag: 0.97,
                gravity: 0,
                swirl: 2.2 * (prop.speed || 1),
                cx: prop.x,
                cy: prop.y,
                clip: prop.clip,
                kind: "star",
              });
            }
          }
        }
      }
    };
  } else if (prop.kind === "brazier" || prop.kind === "geyser") {
    const mesh = makeClippedMesh(
      BLAST_FRAG,
      {
        uProgress: { value: 0.35 },
        uSeed: { value: Math.random() * 10 },
        uShape: { value: 0 },
        uSpread: { value: 0.5 },
        uIntensity: { value: 0.92 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      rad * 1.6,
      rad * 1.6,
      prop.x,
      prop.y,
      0,
      prop.x,
      prop.y,
      prop.clip,
      5,
    );
    track(mesh.geometry);
    track(mesh.material as THREE.Material);
    group.add(mesh);
    update = (nowSec, dt, calm, eCtx) => {
      const { active } = hazardCycleEnvelope(prop, nowSec);
      mesh.visible = active > 0.05;
      if (active > 0.05) {
        const u = (mesh.material as THREE.ShaderMaterial).uniforms;
        // Animate smoothly inside the sweet-spot turbulent flame band (0.28..0.46)
        u.uProgress.value = prop.kind === "geyser" ? 0.2 + ((nowSec * (prop.speed || 1) * 0.45) % 0.65) : 0.32 + Math.sin(nowSec * 3.8 * (prop.speed || 1)) * 0.08;
        u.uSeed.value = calm ? 1.0 : (nowSec * 0.25 * (prop.speed || 1));
        if (!calm) {
          particleAcc += dt;
          if (particleAcc > (eCtx.quality === "light" ? 0.24 : 0.1)) {
            particleAcc = 0;
            spawnRadialBurst(eCtx, prop.x, prop.y, 2, rad * 0.75, pal, "spark", 0.72, prop.clip);
            if (Math.random() < 0.45) spawnRadialBurst(eCtx, prop.x, prop.y, 1, rad * 0.4, pal, "smoke", 0.65, prop.clip);
          }
        }
      }
    };
  } else if (prop.kind === "rune-circle") {
    let runeAngle = 0;
    const runeMesh = makeClippedMesh(
      RUNE_TEX_FRAG,
      {
        uMap: { value: ctx.textures.rune },
        uColor: { value: rgbOf(pal.mid) },
        uOpacity: { value: 0.85 },
        uAngle: { value: 0 },
      },
      rad * 2,
      rad * 2,
      prop.x,
      prop.y,
      0,
      prop.x,
      prop.y,
      prop.clip,
      4,
    );
    track(runeMesh.geometry);
    track(runeMesh.material as THREE.Material);
    const auraMesh = makeClippedMesh(
      HEAL_FRAG,
      {
        uProgress: { value: 0.42 },
        uTime: { value: 0 },
        uCore: { value: rgbOf(pal.core) },
        uMid: { value: rgbOf(pal.mid) },
        uOuter: { value: rgbOf(pal.outer) },
        uDark: { value: rgbOf(pal.dark) },
      },
      rad * 2.1,
      rad * 2.1,
      prop.x,
      prop.y,
      0,
      prop.x,
      prop.y,
      prop.clip,
      3,
    );
    track(auraMesh.geometry);
    track(auraMesh.material as THREE.Material);
    group.add(auraMesh, runeMesh);
    update = (nowSec, dt, calm) => {
      const { active } = hazardCycleEnvelope(prop, nowSec);
      group.visible = active > 0.05;
      if (active > 0.05) {
        (auraMesh.material as THREE.ShaderMaterial).uniforms.uTime.value = calm ? 0.5 : nowSec * (prop.speed || 1);
        const ru = (runeMesh.material as THREE.ShaderMaterial).uniforms;
        ru.uOpacity.value = 0.68 + Math.sin(nowSec * 2.5) * 0.18;
        if (!calm) {
          runeAngle += dt * (prop.speed || 1) * 0.45;
          ru.uAngle.value = runeAngle;
        }
      }
    };
  }

  ctx.scene.add(group);
  return {
    prop,
    group,
    update,
    dispose() {
      ctx.scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}

export function CombatVfxLayer({
  camera,
  sceneId,
  gridSize,
  gridDistance,
  events,
  mapVfxProps = [],
  vision = null,
  tableOptions,
  sampleOrigin,
  sampleTarget,
}: {
  camera: Camera;
  sceneId: string;
  gridSize: number;
  gridDistance: number;
  events: CombatVfxEvent[];
  mapVfxProps?: MapVfxProp[];
  vision?: number[][] | null;
  tableOptions?: Partial<TableCombatVfxOptions>;
  sampleOrigin: { x: number; y: number };
  sampleTarget: { x: number; y: number };
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const visionRef = useRef<number[][] | null>(vision ?? null);
  visionRef.current = vision ?? null;
  const lastClipCssRef = useRef<string>("");
  const lastHiddenRef = useRef<boolean>(false);
  const propsRef = useRef({ tableOptions, gridSize, gridDistance, sceneId, sampleOrigin, sampleTarget });
  propsRef.current = { tableOptions, gridSize, gridDistance, sceneId, sampleOrigin, sampleTarget };
  const seenRef = useRef<Set<string>>(new Set());
  const enqueueRef = useRef<((ev: CombatVfxEvent) => void) | null>(null);
  const syncPropsRef = useRef<((list: MapVfxProp[]) => void) | null>(null);
  const prefsSnap = useSyncExternalStore(combatVfxPrefs.subscribe, combatVfxPrefs.get);

  // Clip the player WebGL overlay to their live LOS vision polygons so hazards,
  // spells, and sparks never render on top of Fog of War or behind walls.
  const syncVisionClip = () => {
    const host = hostRef.current;
    if (!host) return;
    const vis = visionRef.current;
    if (vis == null) {
      if (lastHiddenRef.current) {
        host.style.visibility = "";
        lastHiddenRef.current = false;
      }
      if (lastClipCssRef.current !== "") {
        host.style.clipPath = "";
        lastClipCssRef.current = "";
      }
      return;
    }
    if (vis.length === 0) {
      if (!lastHiddenRef.current) {
        host.style.visibility = "hidden";
        lastHiddenRef.current = true;
      }
      return;
    }
    if (lastHiddenRef.current) {
      host.style.visibility = "";
      lastHiddenRef.current = false;
    }
    const cam = cameraRef.current;
    const parts: string[] = [];
    for (const poly of vis) {
      if (!poly || poly.length < 6) continue;
      let d = `M${(cam.x + poly[0] * cam.scale).toFixed(1)} ${(cam.y + poly[1] * cam.scale).toFixed(1)}`;
      for (let i = 2; i + 1 < poly.length; i += 2) {
        d += ` L${(cam.x + poly[i] * cam.scale).toFixed(1)} ${(cam.y + poly[i + 1] * cam.scale).toFixed(1)}`;
      }
      parts.push(d + " Z");
    }
    const css = parts.length ? `path("${parts.join(" ")}")` : "";
    if (css !== lastClipCssRef.current) {
      host.style.clipPath = css;
      lastClipCssRef.current = css;
    }
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: "high-performance" });
    } catch {
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.inset = "0";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.pointerEvents = "none";
    renderer.domElement.setAttribute("data-combat-vfx-layer", "");
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const view = new THREE.OrthographicCamera(0, 1, 0, 1, -100, 100);
    const textures = createVfxTextures();
    const pools: Record<GpuParticle["kind"], ParticlePool> = {
      smoke: new ParticlePool("smoke", textures.smoke, 4),
      spark: new ParticlePool("spark", textures.spark, 10),
      star: new ParticlePool("star", textures.star, 11),
      shard: new ParticlePool("shard", textures.shard, 10),
    };
    scene.add(pools.smoke.points, pools.spark.points, pools.star.points, pools.shard.points);

    const activeEffects: SceneEffect[] = [];
    const hazards = new Map<string, { sig: string; inst: PersistentHazard }>();
    let vpW = 1;
    let vpH = 1;
    let dpr = 1;
    let rafId = 0;
    let lastTs = 0;

    const syncViewport = () => {
      vpW = Math.max(1, host.clientWidth);
      vpH = Math.max(1, host.clientHeight);
      const q = combatVfxPrefs.effectiveQuality();
      dpr = q === "light" ? 1 : Math.min(2, window.devicePixelRatio || 1);
      renderer.setPixelRatio(dpr);
      renderer.setSize(vpW, vpH, false);
    };

    const syncCamera = () => {
      const cam = cameraRef.current;
      const scale = Math.max(0.05, cam.scale || 1);
      view.left = -cam.x / scale;
      view.right = (vpW - cam.x) / scale;
      view.top = -cam.y / scale;
      view.bottom = (vpH - cam.y) / scale;
      view.updateProjectionMatrix();
      syncVisionClip();
      return scale;
    };

    syncViewport();
    const ro = new ResizeObserver(syncViewport);
    ro.observe(host);

    const startLoop = () => {
      if (rafId) return;
      lastTs = performance.now();
      const tick = (now: number) => {
        const dtMs = Math.min(64, Math.max(1, now - lastTs));
        lastTs = now;
        if (activeEffects.length > 0) combatVfxPrefs.reportFrameMs(dtMs);
        const dt = dtMs / 1000;
        const camScale = syncCamera();
        const pxScale = camScale * dpr;

        for (let i = activeEffects.length - 1; i >= 0; i--) {
          if (!activeEffects[i].update(now, dt)) {
            activeEffects[i].dispose();
            activeEffects.splice(i, 1);
          }
        }

        const nowSec = now / 1000;
        const calm = reducedMotion();
        const { gridSize: gs, gridDistance: gd } = propsRef.current;
        const frameCtx: EngineCtx = {
          scene,
          textures,
          pools,
          gridSize: gs,
          pxPerFt: gs / Math.max(1, gd || 5),
          quality: combatVfxPrefs.effectiveQuality(),
          addEffect: (fx) => activeEffects.push(fx),
        };
        for (const h of hazards.values()) {
          h.inst.update(nowSec, dt, calm, frameCtx);
        }

        const pCount =
          pools.smoke.update(dt, pxScale) +
          pools.spark.update(dt, pxScale) +
          pools.star.update(dt, pxScale) +
          pools.shard.update(dt, pxScale);

        if (activeEffects.length > 0 || hazards.size > 0 || pCount > 0) {
          renderer.render(scene, view);
          rafId = requestAnimationFrame(tick);
        } else {
          renderer.clear();
          rafId = 0;
        }
      };
      rafId = requestAnimationFrame(tick);
    };

    enqueueRef.current = (ev: CombatVfxEvent) => {
      const launch = () => {
        syncViewport();
        const { gridSize: gs, gridDistance: gd } = propsRef.current;
        const engineCtx: EngineCtx = {
          scene,
          textures,
          pools,
          gridSize: gs,
          pxPerFt: gs / Math.max(1, gd || 5),
          quality: combatVfxPrefs.effectiveQuality(),
          addEffect: (fx) => activeEffects.push(fx),
        };
        const created = buildEffectsForEvent(ev, engineCtx);
        if (created.length > 0) {
          activeEffects.push(...created);
          startLoop();
        }
      };
      if (ev.waitDice) rolling.whenSettled(launch);
      else launch();
    };

    syncPropsRef.current = (list: MapVfxProp[]) => {
      syncViewport();
      const { gridSize: gs, gridDistance: gd } = propsRef.current;
      const eCtx: EngineCtx = {
        scene,
        textures,
        pools,
        gridSize: gs,
        pxPerFt: gs / Math.max(1, gd || 5),
        quality: combatVfxPrefs.effectiveQuality(),
        addEffect: (fx) => activeEffects.push(fx),
      };
      const wanted = new Set<string>();
      for (const prop of list) {
        wanted.add(prop.id);
        const sig = JSON.stringify(prop);
        const cur = hazards.get(prop.id);
        if (cur && cur.sig === sig) continue;
        if (cur) cur.inst.dispose();
        hazards.set(prop.id, { sig, inst: buildPersistentHazard(prop, eCtx) });
      }
      for (const [id, cur] of hazards) {
        if (!wanted.has(id)) {
          cur.inst.dispose();
          hazards.delete(id);
        }
      }
      if (hazards.size > 0) startLoop();
      else if (activeEffects.length === 0) renderer.clear();
    };

    return () => {
      enqueueRef.current = null;
      syncPropsRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      for (const fx of activeEffects) fx.dispose();
      activeEffects.length = 0;
      for (const h of hazards.values()) h.inst.dispose();
      hazards.clear();
      pools.smoke.dispose();
      pools.spark.dispose();
      pools.star.dispose();
      pools.shard.dispose();
      textures.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // Keep player LOS clip-path locked to camera & vision even between WebGL animation ticks.
  useLayoutEffect(() => {
    syncVisionClip();
  }, [vision, camera]);

  // Sync persistent animated map hazards & environmental VFX props
  useEffect(() => {
    syncPropsRef.current?.(mapVfxProps ?? []);
  }, [mapVfxProps, sceneId, prefsSnap]);

  // Enqueue incoming synced Combat VFX events
  useEffect(() => {
    for (const ev of events) {
      if (seenRef.current.has(ev.id)) continue;
      seenRef.current.add(ev.id);
      if (seenRef.current.size > 400) seenRef.current = new Set([...seenRef.current].slice(-200));
      if (ev.sceneId !== sceneId) continue;
      if (!combatVfxPrefs.shouldPlay(tableOptions, ev.category, Boolean(ev.localTest))) continue;
      enqueueRef.current?.(ev);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, sceneId, tableOptions, prefsSnap]);

  // Listen for local test previews triggered from Settings (works even when table VFX is off!)
  useEffect(() => {
    return combatVfxTestBus.subscribe((kind) => {
      const { sceneId: sid, gridSize: gs, sampleOrigin: fromPt, sampleTarget: toPt, tableOptions: tOpts } = propsRef.current;
      const intensity = tOpts?.intensity ?? "standard";
      const base: Omit<CombatVfxEvent, "category" | "style"> = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        sceneId: sid,
        intensity,
        from: { x: fromPt.x, y: fromPt.y, size: gs },
        to: [{ x: toPt.x, y: toPt.y, size: gs }],
        localTest: true,
        at: Date.now(),
      };
      const mapKind: Record<string, Partial<CombatVfxEvent>> = {
        melee: { category: "melee", style: "slash", label: "Longsword" },
        ranged: { category: "ranged", style: "arrow", label: "Longbow" },
        fireball: { category: "spells", style: "fire", label: "Fireball", area: { shape: "circle", x: toPt.x, y: toPt.y, size: 20, angle: 0 } },
        lightning: { category: "spells", style: "lightning", label: "Lightning Bolt" },
        cold: { category: "spells", style: "cold", label: "Cone of Cold", area: { shape: "cone", x: fromPt.x, y: fromPt.y, size: 25, angle: (Math.atan2(toPt.y - fromPt.y, toPt.x - fromPt.x) * 180) / Math.PI, spread: 53 } },
        missile: { category: "spells", style: "missile", label: "Magic Missile" },
        healing: { category: "healing", style: "heal", label: "Cure Wounds" },
        miss: { category: "misses", style: "miss", miss: true, label: "Parry" },
        crit: { category: "crits", style: "slash", crit: true, label: "Critical Hit" },
      };
      const spec = mapKind[kind] ?? mapKind.melee;
      enqueueRef.current?.({ ...base, category: (spec.category ?? "melee") as CombatVfxCategory, style: spec.style ?? "slash", ...spec });
    });
  }, []);

  return (
    <div
      ref={hostRef}
      className="combat-vfx-host"
      style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden", zIndex: 12 }}
      aria-hidden="true"
    />
  );
}
export default CombatVfxLayer;
