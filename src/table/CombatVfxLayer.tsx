import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { combatVfxPrefs, combatVfxTestBus, type CombatVfxCategory, type CombatVfxEvent, type TableCombatVfxOptions } from "./combatVfxPrefs";
import { createVfxTextures } from "./vfx/textures";
import type { MapVfxProp } from "../session/useSession";
import { reducedMotion } from "../ui/accessibility";
import { rolling } from "../dice/diceStore";
import type { Camera, SceneEffect, EngineCtx } from "./vfx/scene";
import { type GpuParticle, ParticlePool } from "./vfx/particles";
import { buildEffectsForEvent } from "./vfx/combatEffects";
import { type PersistentHazard, buildPersistentHazard } from "./vfx/persistentHazards";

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
    const win = (host.ownerDocument.defaultView ?? window) as Window;
    const initQuality = combatVfxPrefs.effectiveQuality();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: initQuality !== "light",
        premultipliedAlpha: false,
        powerPreference: initQuality === "light" ? "low-power" : "high-performance",
      });
    } catch {
      return;
    }
    let contextLost = false;
    const onLost = (ev: Event) => { ev.preventDefault(); contextLost = true; };
    const onRestored = () => { contextLost = false; if (activeEffects.length > 0 || hazards.size > 0) startLoop(); };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    renderer.domElement.addEventListener("webglcontextrestored", onRestored);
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
      dpr = q === "light" ? 1 : Math.min(2, win.devicePixelRatio || 1);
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
      if (rafId || host.ownerDocument.hidden) return;
      lastTs = win.performance.now();
      const tick = (now: number) => {
        if (host.ownerDocument.hidden) {
          rafId = 0;
          return;
        }
        const dtMs = Math.min(64, Math.max(1, now - lastTs));
        lastTs = now;
        if (contextLost) {
          rafId = win.requestAnimationFrame(tick);
          return;
        }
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
          rafId = win.requestAnimationFrame(tick);
        } else {
          renderer.clear();
          rafId = 0;
        }
      };
      rafId = win.requestAnimationFrame(tick);
    };
    const onVis = () => {
      if (!host.ownerDocument.hidden && (activeEffects.length > 0 || hazards.size > 0)) startLoop();
    };
    host.ownerDocument.addEventListener("visibilitychange", onVis);

    const waiting = new Set<() => void>();
    enqueueRef.current = (ev: CombatVfxEvent) => {
      let cancel: (() => void) | undefined;
      const launch = () => {
        if (cancel) waiting.delete(cancel);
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
      if (ev.waitDice) {
        cancel = rolling.whenSettled(launch);
        if (cancel) waiting.add(cancel);
      } else launch();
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
      host.ownerDocument.removeEventListener("visibilitychange", onVis);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onRestored);
      enqueueRef.current = null;
      syncPropsRef.current = null;
      for (const cancel of waiting) cancel();
      waiting.clear();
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
      renderer.forceContextLoss();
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
