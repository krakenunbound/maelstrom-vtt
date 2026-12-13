import * as THREE from "three";
import { BOLT_FRAG, QUAD_VERT, type VfxPalette } from "../combatVfxShaders";
import { buildRibbonGeometry, makeLightningPath } from "./ribbons";
import { type SceneEffect, type EngineCtx, rgbOf, spawnRadialBurst, addFlare } from "./scene";

// Multi-branch flickering volumetric Three.js Lightning Bolt
export function buildLightningEffect(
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

export function buildLaserEffect(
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

export function buildHomingDart(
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
