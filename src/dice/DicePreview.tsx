import { useEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { DiceLook } from "./diceStore";
import { createEffects } from "./effects";
import { sparkColors } from "./gilded";
import { dicePerf } from "./perf";
import { reducedMotion } from "../ui/accessibility";
import { buildDie, model, pulseDice, type ShapeKind } from "./models";

// The dice settings' preview: a die (a d20 unless another is picked) in the chosen look, tumbling on a small
// loop so its effect trails behind it; now and then it lands on a 20 and
// flares, as a natural 20 does on the table. Respects dicePerf so laptops/tablets stay smooth.
export default function DicePreview({ look, kind = "d20" }: { look: DiceLook; kind?: ShapeKind }) {
  const host = useRef<HTMLDivElement>(null);
  const quality = useSyncExternalStore(dicePerf.subscribe, dicePerf.effective);
  const lookRef = useRef(look);
  const rebuild = useRef<() => void>(() => undefined);
  lookRef.current = look;
  const kindRef = useRef(kind);
  kindRef.current = kind;

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const light = quality === "light";
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !light, powerPreference: light ? "default" : "high-performance" });
    } catch {
      return;
    }
    if (!light && dicePerf.mode() === "auto") dicePerf.inspectRenderer(renderer.getContext());
    renderer.setPixelRatio(light ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = light ? 1.15 : 1.05;
    if ("transmissionResolutionScale" in renderer) {
      (renderer as THREE.WebGLRenderer & { transmissionResolutionScale: number }).transmissionResolutionScale = light ? 0.25 : 0.5;
    }
    element.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    let pmrem: THREE.PMREMGenerator | null = null;
    let lighting: THREE.WebGLRenderTarget | null = null;
    if (!light) {
      pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      lighting = pmrem.fromScene(room, 0.04);
      room.dispose();
      scene.environment = lighting.texture;
      scene.add(new THREE.HemisphereLight("#f7e8cf", "#20232a", 1.4));
    } else {
      scene.add(new THREE.HemisphereLight("#fff3dc", "#2a2f3a", 1.8));
      const rim = new THREE.DirectionalLight("#c9dcff", 1.0);
      rim.position.set(-3, 2, -2);
      scene.add(rim);
    }
    const key = new THREE.DirectionalLight("#ffe6bd", light ? 2.5 : 2.2);
    key.position.set(2, 5, 3);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 2.2, 4.4);
    camera.lookAt(0, 0.1, 0);
    const effects = createEffects(scene);

    let die: THREE.Group | null = null;
    let ready = false;
    let builtLook: DiceLook | null = null;
    let builtKind: ShapeKind | null = null;
    const compiling = new Set<Promise<unknown>>();
    rebuild.current = () => {
      if (builtLook === lookRef.current && builtKind === kindRef.current) return;
      builtLook = lookRef.current;
      builtKind = kindRef.current;
      if (die) scene.remove(die);
      die = buildDie(kindRef.current, lookRef.current, model(kindRef.current).shape.values);
      die.scale.setScalar(1.25);
      scene.add(die);
      // Let Chrome finish new shaders in parallel before the first draw. An
      // older set finishing late must never start drawing the newer set early.
      ready = !renderer.extensions.has("KHR_parallel_shader_compile");
      if (!ready) {
        const current = die;
        const job = renderer.compileAsync(scene, camera);
        compiling.add(job);
        const finish = () => {
          compiling.delete(job);
          if (current === die) ready = true;
        };
        job.then(finish, finish);
      }
    };
    rebuild.current();

    const resize = () => {
      const size = Math.max(80, element.clientWidth);
      renderer.setSize(size, size, false);
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      effects.setScale(size * renderer.getPixelRatio(), camera.fov);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);

    const last = new THREE.Vector3();
    let hasLast = false;
    let frame = 0;
    let previous = performance.now();
    let lastDraw = 0;
    let slowFrames = 0;
    let flaredAt = 0;
    let contextLost = false;
    const onLost = (ev: Event) => { ev.preventDefault(); contextLost = true; };
    const onRestored = () => { contextLost = false; };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    renderer.domElement.addEventListener("webglcontextrestored", onRestored);
    const tick = (now: number) => {
      if (element.ownerDocument.hidden) {
        frame = 0;
        previous = now;
        slowFrames = 0;
        return;
      }
      frame = requestAnimationFrame(tick);
      if (!ready || contextLost) {
        previous = now;
        slowFrames = 0;
        return;
      }
      // Cap preview at ~30fps in Light mode to save laptop GPU/battery.
      if (light && now - lastDraw < 32) return;
      const rawMs = now - previous;
      lastDraw = now;
      const dt = Math.min(0.05, rawMs / 1000);
      previous = now;
      if (!light && dicePerf.mode() === "auto") {
        if (rawMs > 55 && rawMs < 500) slowFrames += 1;
        else slowFrames = 0;
        if (slowFrames >= 8) {
          dicePerf.reportSlow();
          return;
        }
      }
      const t = now / 1000;
      if (die) {
        die.position.set(Math.cos(t * 1.4) * 0.75, 0.15 + Math.abs(Math.sin(t * 2.8)) * 0.25, Math.sin(t * 1.4) * 0.45);
        die.rotation.set(t * 1.9, t * 1.3, t * 0.7);
        pulseDice(die, t);
        if (hasLast) {
          const dx = die.position.x - last.x;
          const dy = die.position.y - last.y;
          const dz = die.position.z - last.z;
          effects.emit(lookRef.current.effect, die.position.x, die.position.y, die.position.z, Math.hypot(dx, dy, dz) * 1.6, sparkColors(lookRef.current), { x: dx, y: dy, z: dz });
        }
        last.copy(die.position);
        hasLast = true;
        if (lookRef.current.crit !== false && now - flaredAt > 6000 && !reducedMotion()) {
          flaredAt = now;
          effects.flare("high", die.position.x, die.position.y - 0.2, die.position.z);
        }
      }
      effects.update(dt);
      renderer.render(scene, camera);
    };
    const onVis = () => {
      if (!element.ownerDocument.hidden && !frame) {
        previous = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    element.ownerDocument.addEventListener("visibilitychange", onVis);
    if (!element.ownerDocument.hidden) frame = requestAnimationFrame(tick);
    return () => {
      element.ownerDocument.removeEventListener("visibilitychange", onVis);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onRestored);
      cancelAnimationFrame(frame);
      observer.disconnect();
      const lastDie = die;
      die = null;
      rebuild.current = () => undefined;
      renderer.domElement.remove();
      // Three polls each program until ready. Keep its context valid while it does so.
      const dispose = () => {
        if (lastDie) scene.remove(lastDie);
        effects.dispose();
        lighting?.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        pmrem?.dispose();
      };
      if (compiling.size) void Promise.allSettled(compiling).then(dispose);
      else dispose();
    };
  }, [quality]);

  useEffect(() => {
    rebuild.current();
  }, [kind, look.theme, look.body, look.ink, look.accent, look.material, look.effect, look.font, look.texture, look.glowTexture, look.pips, look.dieColors, look.inclusion, look.emblem]);

  return <div className="dice-preview" ref={host} aria-hidden="true" />;
}
