import * as THREE from "three";
import { type CombatVfxEvent } from "../combatVfxPrefs";
import { BLAST_FRAG, BOLT_FRAG, HEAL_FRAG, QUAD_VERT, SLASH_FRAG, paletteFor } from "../combatVfxShaders";
import { buildRibbonGeometry, buildSlashGeometry } from "./ribbons";
import { type SceneEffect, type EngineCtx, rgbOf, makeShaderQuad, spawnRadialBurst, spawnDirectionalSparks, addRuneRing, addScorchDecal, addFlare } from "./scene";
import { buildLightningEffect, buildLaserEffect, buildHomingDart } from "./projectiles";

// Build complete choreographed SceneEffects for an incoming CombatVfxEvent.
export function buildEffectsForEvent(ev: CombatVfxEvent, ctx: EngineCtx): SceneEffect[] {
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
