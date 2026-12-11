import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { DiceLook } from "./diceStore";
import { createEffects } from "./effects";
import { sparkColors } from "./gilded";
import { reducedMotion } from "../ui/accessibility";
import { buildDie, model, pulseDice, type ShapeKind } from "./models";

// The dice settings' preview: a die (a d20 unless another is picked) in the chosen look, tumbling on a small
// loop so its effect trails behind it; now and then it lands on a 20 and
// flares, as a natural 20 does on the table.
export default function DicePreview({ look, kind = "d20" }: { look: DiceLook; kind?: ShapeKind }) {
  const host = useRef<HTMLDivElement>(null);
  const lookRef = useRef(look);
  const rebuild = useRef<() => void>(() => undefined);
  lookRef.current = look;
  const kindRef = useRef(kind);
  kindRef.current = kind;

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    element.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const lighting = pmrem.fromScene(room, 0.04);
    room.dispose();
    scene.environment = lighting.texture;
    scene.add(new THREE.HemisphereLight("#f7e8cf", "#20232a", 1.4));
    const key = new THREE.DirectionalLight("#ffe6bd", 2.2);
    key.position.set(2, 5, 3);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 2.2, 4.4);
    camera.lookAt(0, 0.1, 0);
    const effects = createEffects(scene);

    let die: THREE.Group | null = null;
    rebuild.current = () => {
      if (die) scene.remove(die);
      die = buildDie(kindRef.current, lookRef.current, model(kindRef.current).shape.values);
      die.scale.setScalar(1.25);
      scene.add(die);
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
    let flaredAt = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (element.ownerDocument.hidden) {
        previous = now;
        return;
      }
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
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
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      effects.dispose();
      lighting.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      pmrem.dispose();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => {
    rebuild.current();
  }, [kind, look.theme, look.body, look.ink, look.accent, look.material, look.effect, look.font, look.texture, look.glowTexture, look.pips, look.dieColors, look.inclusion, look.emblem]);

  return <div className="dice-preview" ref={host} aria-hidden="true" />;
}
