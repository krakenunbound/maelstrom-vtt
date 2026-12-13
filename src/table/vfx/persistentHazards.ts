import * as THREE from "three";
import { BLAST_FRAG, BOLT_FRAG, FIRE_WHEEL_FRAG, FLAME_JET_FRAG, HEAL_FRAG, PORTAL_FRAG, QUAD_VERT, RUNE_TEX_FRAG, SAW_BLADE_FRAG, SPIKE_TRAP_FRAG, paletteFor } from "../combatVfxShaders";
import { buildRibbonGeometry, makeLightningPath } from "./ribbons";
import type { MapVfxProp } from "../../session/useSession";
import { type EngineCtx, rgbOf, makeClippedMesh, spawnRadialBurst, spawnDirectionalSparks } from "./scene";
import { rayClipDist } from "./geometry";

// Persistent animated map hazard instance managed in the same Three.js scene.
export type PersistentHazard = {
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

export function buildPersistentHazard(prop: MapVfxProp, ctx: EngineCtx): PersistentHazard {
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
