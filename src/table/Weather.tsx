import { useEffect, useRef, type CSSProperties } from "react";
import * as THREE from "three";
import { combatVfxPrefs } from "./combatVfxPrefs";

import type { WeatherType } from "./weatherTypes";

export type { WeatherType };

type Camera = { x: number; y: number; scale: number };

// How each kind of weather is made: falling particles, a moving haze, or both.
const KINDS: Record<Exclude<WeatherType, "none">, { count: number; speed: number; size: number; color: string; streak: boolean; rise?: boolean; haze?: [number, number, number, number]; caustic?: boolean; flash?: boolean; spin?: boolean }> = {
  rain: { count: 900, speed: 900, size: 1.4, color: "#a9c8ff", streak: true },
  storm: { count: 1800, speed: 1300, size: 1.6, color: "#b8d0ff", streak: true, haze: [0.08, 0.09, 0.12, 0.25], flash: true },
  snow: { count: 700, speed: 60, size: 4, color: "#ffffff", streak: false },
  blizzard: { count: 1800, speed: 260, size: 3.4, color: "#f4f8ff", streak: false, haze: [0.9, 0.93, 0.97, 0.28] },
  fog: { count: 0, speed: 0, size: 0, color: "#fff", streak: false, haze: [0.82, 0.84, 0.88, 0.55] },
  clouds: { count: 0, speed: 0, size: 0, color: "#000", streak: false, haze: [0.0, 0.0, 0.02, -0.45] },
  sandstorm: { count: 1400, speed: 700, size: 2, color: "#d9b27a", streak: true, haze: [0.74, 0.56, 0.32, 0.5] },
  embers: { count: 260, speed: 70, size: 3.2, color: "#ff8a2b", streak: false, rise: true },
  ash: { count: 500, speed: 45, size: 2.6, color: "#8d8a86", streak: false },
  leaves: { count: 120, speed: 80, size: 7, color: "#b9862f", streak: false, spin: true },
  water: { count: 0, speed: 0, size: 0, color: "#fff", streak: false, caustic: true },
};

const HAZE_SHADER = `
  precision highp float;
  uniform vec2 uResolution;
  uniform vec3 uCamera;
  uniform float uTime;
  uniform float uWarpTime;
  uniform vec2 uDrift;
  uniform vec2 uFlow;
  uniform vec2 uWind;
  uniform vec4 uColor;
  uniform float uIntensity;
  uniform float uAmount;
  uniform float uSpeed;
  uniform float uCaustic;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  vec2 hash2(vec2 p) {
    return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
  }
  float waterCaustic(vec2 p, float t) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = hash2(n + g);
        o = 0.5 + 0.42 * sin(t + 6.2831 * o);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; }
        else if (d < d2) { d2 = d; }
      }
    }
    float edge = sqrt(d2) - sqrt(d1);
    return smoothstep(0.24, 0.0, edge);
  }
  void main() {
    vec2 screen = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
    vec2 world = (screen - uCamera.xy) / uCamera.z;
    if (uCaustic > 0.5) {
      // Crisp animated water surface: directional flowing ripples + Voronoi caustic web
      // + specular glints, leaving the painted river/lake artwork cleanly visible beneath.
      vec2 fwd = normalize(uWind + vec2(1e-5, 0.0));
      vec2 perp = vec2(-fwd.y, fwd.x);
      vec2 river = vec2(dot(world, fwd), dot(world, perp));
      float amt = clamp(uAmount, 0.05, 1.0);
      float cellScale = mix(64.0, 40.0, amt);
      float phase = uTime * (0.75 + 1.45 * uSpeed);
      vec2 flowShift = uFlow * 1.4;

      // Two overlapping caustic networks drifting along the current
      vec2 cp1 = (world / cellScale) - flowShift;
      vec2 cp2 = (world / (cellScale * 1.55)) - flowShift * 0.65 + vec2(11.3, 4.7);
      float c1 = waterCaustic(cp1, phase);
      float c2 = waterCaustic(cp2, -phase * 0.8 + 1.9);
      float caustic = clamp(c1 * 0.68 + c2 * 0.52, 0.0, 1.0);

      // Directional surface wavelets flowing along uWind (Direction)
      float flowDist = dot(uFlow, fwd) * 4.5;
      float w1 = sin(river.x * 0.10 - flowDist + sin(river.y * 0.055 + phase * 0.45) * 1.65);
      float w2 = sin(river.x * 0.17 - flowDist * 1.45 - sin(river.y * 0.085 - phase * 0.35) * 1.35);
      float wave = w1 * 0.6 + w2 * 0.4;
      float crest = pow(clamp(wave * 0.5 + 0.5, 0.0, 1.0), 4.0);
      float trough = pow(clamp(-wave * 0.5 + 0.5, 0.0, 1.0), 3.0);
      float glint = pow(caustic, 2.2) * (0.45 + 0.55 * crest);

      // Translucent water colors: dark cool troughs, bright aqua caustics, white-cyan highlights
      vec3 troughCol = vec3(0.02, 0.14, 0.22);
      vec3 causticCol = vec3(0.42, 0.84, 0.96);
      vec3 glintCol = vec3(0.86, 0.97, 1.0);

      float strength = clamp(0.45 + 0.55 * uIntensity, 0.3, 1.0) * (0.5 + 0.5 * amt);
      float aTrough = trough * 0.22 * strength;
      float aRipple = (caustic * 0.42 + crest * 0.26 + glint * 0.40) * strength;
      float outA = clamp(aTrough + aRipple, 0.0, 0.78);
      vec3 rippleCol = mix(causticCol, glintCol, clamp(glint * 1.3 + crest * 0.5, 0.0, 1.0));
      vec3 outCol = outA > 0.001 ? (troughCol * aTrough + rippleCol * aRipple) / outA : causticCol;
      gl_FragColor = vec4(outCol, outA);
      return;
    }
    vec2 drift = uDrift;
    vec2 p = world / 420.0 - drift;
    float warp = fbm(p * 0.75 + uWarpTime);
    float n = fbm(p + warp * 0.9);
    float cover = mix(0.62, 0.28, clamp(uAmount, 0.0, 1.0));
    float density = smoothstep(cover, min(0.95, cover + 0.42), n) * uIntensity;
    if (uColor.a < 0.0) {
      // Clouds: both soft drifting cloud shadows below and translucent wispy clouds overhead.
      vec2 ps = (world + vec2(95.0, 75.0)) / 420.0 - drift;
      float ns = fbm(ps + warp * 0.9);
      float shadow = smoothstep(cover, min(0.95, cover + 0.44), ns) * uIntensity * 0.42;
      float puff = smoothstep(cover + 0.04, min(0.96, cover + 0.40), n) * uIntensity * 0.56;
      vec3 cloudCol = mix(vec3(0.76, 0.81, 0.88), vec3(0.96, 0.98, 1.0), smoothstep(0.45, 0.82, n));
      vec3 shadowCol = vec3(0.04, 0.06, 0.11);
      float outA = clamp(puff + shadow * (1.0 - puff), 0.0, 0.82);
      vec3 outCol = outA > 0.001 ? (cloudCol * puff + shadowCol * shadow * (1.0 - puff)) / outA : cloudCol;
      gl_FragColor = vec4(outCol, outA);
    } else {
      gl_FragColor = vec4(uColor.rgb, density * uColor.a);
    }
  }
`;

// Weather over the map (three.js). Particles fall in screen space with the
// wind; haze, cloud shadows and water are anchored to the map, so they move
// when the view is panned or zoomed.
// mask: the GM's painted areas as a picture (CSS mask-image) and where it sits on screen.
export function Weather({ type, intensity, direction, camera, amount = 1, speed = 0.5, mask, rect }: { type: WeatherType; intensity: number; direction: number; camera: Camera; amount?: number; speed?: number; mask?: CSSProperties; rect?: { left: number; top: number; width: number; height: number } }) {
  const host = useRef<HTMLDivElement>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  // Live slider parameters read inside the animation loop so dragging intensity, direction,
  // amount, or speed updates uniforms and draw range in place without recreating WebGL contexts.
  const paramsRef = useRef({ intensity, direction, amount, speed });
  paramsRef.current = { intensity, direction, amount, speed };

  const active = type !== "none" && (!rect || (rect.width > 0 && rect.height > 0));
  useEffect(() => {
    const element = host.current;
    if (!element || type === "none" || !active) return;
    const kind = KINDS[type];
    const win = (element.ownerDocument.defaultView ?? window) as Window;
    const lightGpu = combatVfxPrefs.effectiveQuality() === "light";
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: false, powerPreference: lightGpu ? "low-power" : "default" });
    } catch {
      return; // No WebGL: the map works without weather.
    }
    // Pure haze/fog/clouds/water layers are low-frequency FBM shaders: cap DPR on HiDPI & older GPUs
    // while keeping every weather effect visually intact.
    const dpr = kind.count === 0 ? (lightGpu ? 0.75 : 1) : lightGpu ? 1 : Math.min(2, win.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    let contextLost = false;
    const onLost = (ev: Event) => { ev.preventDefault(); contextLost = true; };
    const onRestored = () => { contextLost = false; };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    renderer.domElement.addEventListener("webglcontextrestored", onRestored);
    element.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const view = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10);
    let width = 1;
    let height = 1;
    const resize = () => {
      width = Math.max(1, element.clientWidth);
      height = Math.max(1, element.clientHeight);
      renderer.setSize(width, height, false);
      view.right = width;
      view.bottom = height;
      view.updateProjectionMatrix();
      hazeUniforms.uResolution.value.set(width * renderer.getPixelRatio(), height * renderer.getPixelRatio());
    };

    const init = paramsRef.current;
    const initAngle = (init.direction * Math.PI) / 180;
    const wind = new THREE.Vector2(Math.cos(initAngle), Math.sin(initAngle));
    const driftAcc = new THREE.Vector2(0, 0);
    const flowAcc = new THREE.Vector2(0, 0);
    let warpTimeAcc = 0;
    const hazeUniforms = {
      uResolution: { value: new THREE.Vector2(1, 1) },
      uCamera: { value: new THREE.Vector3(0, 0, 1) },
      uTime: { value: 0 },
      uWarpTime: { value: 0 },
      uDrift: { value: driftAcc },
      uFlow: { value: flowAcc },
      uWind: { value: wind },
      uColor: { value: new THREE.Vector4(...(kind.haze ?? [0, 0, 0, 0])) },
      uIntensity: { value: 0.35 + init.intensity * 0.65 },
      uAmount: { value: Math.max(0.05, init.amount) },
      uSpeed: { value: Math.max(0.05, init.speed) },
      uCaustic: { value: kind.caustic ? 1 : 0 },
    };
    const disposables: { dispose: () => void }[] = [];
    if (kind.haze || kind.caustic) {
      const geometry = new THREE.PlaneGeometry(2, 2);
      const material = new THREE.ShaderMaterial({
        uniforms: hazeUniforms,
        vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: HAZE_SHADER,
        transparent: true,
        depthTest: false,
        blending: THREE.NormalBlending,
      });
      const quad = new THREE.Mesh(geometry, material);
      quad.frustumCulled = false;
      quad.renderOrder = 0;
      scene.add(quad);
      disposables.push(geometry, material);
    }
    resize();

    // Particles: positions in screen pixels, each with its own speed and sway.
    // Pre-allocate to the kind's baseline capacity and grow only if sliders exceed it,
    // updating drawRange and active buffer prefix in place so sliders never tear down WebGL.
    const particleScale = lightGpu ? 0.6 : 1;
    const countFor = (intVal: number, amtVal: number) => (kind.count > 0 ? Math.max(12, Math.round(kind.count * particleScale * (0.25 + intVal * 0.75) * Math.max(0.05, amtVal))) : 0);
    const floatsPerParticle = kind.streak ? 6 : 3;
    const vertsPerParticle = kind.streak ? 2 : 1;
    let capacity = kind.count > 0 ? Math.max(kind.count, countFor(init.intensity, init.amount)) : 0;
    let positions = new Float32Array(capacity * floatsPerParticle);
    let seeds = new Float32Array(capacity * 3);
    const seedRange = (from: number, to: number) => {
      for (let index = from; index < to; index += 1) {
        seeds[index * 3] = Math.random() * width;
        seeds[index * 3 + 1] = Math.random() * height;
        seeds[index * 3 + 2] = 0.6 + Math.random() * 0.8;
      }
    };
    seedRange(0, capacity);

    let particles: THREE.Object3D | null = null;
    let lineMaterial: THREE.LineBasicMaterial | null = null;
    const geometry = new THREE.BufferGeometry();
    let posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", posAttr);
    geometry.setDrawRange(0, 0);
    disposables.push(geometry);
    if (kind.count > 0) {
      const color = new THREE.Color(kind.color);
      if (kind.streak) {
        lineMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 + init.intensity * 0.3 });
        particles = new THREE.LineSegments(geometry, lineMaterial);
        disposables.push(lineMaterial);
      } else {
        const material = new THREE.ShaderMaterial({
          uniforms: { uColor: { value: color }, uSize: { value: kind.size * renderer.getPixelRatio() }, uLeaf: { value: kind.spin ? 1 : 0 } },
          vertexShader: "uniform float uSize; void main() { gl_PointSize = uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader: `uniform vec3 uColor; uniform float uLeaf; void main() {
            vec2 c = gl_PointCoord - 0.5;
            float d = uLeaf > 0.5 ? length(c * vec2(1.0, 2.2)) : length(c);
            float a = smoothstep(0.5, 0.15, d);
            gl_FragColor = vec4(uColor, a * 0.85);
          }`,
          transparent: true,
          depthTest: false,
          blending: type === "embers" ? THREE.AdditiveBlending : THREE.NormalBlending,
        });
        particles = new THREE.Points(geometry, material);
        disposables.push(material);
      }
      particles.frustumCulled = false;
      particles.renderOrder = 1;
      scene.add(particles);
    }

    const ensureCapacity = (needed: number) => {
      if (needed <= capacity) return;
      const nextCap = Math.max(needed, Math.ceil(capacity * 1.5));
      const nextPositions = new Float32Array(nextCap * floatsPerParticle);
      const nextSeeds = new Float32Array(nextCap * 3);
      nextPositions.set(positions);
      nextSeeds.set(seeds);
      const prevCap = capacity;
      capacity = nextCap;
      positions = nextPositions;
      seeds = nextSeeds;
      seedRange(prevCap, capacity);
      posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute("position", posAttr);
    };

    const Observer = (element.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver ?? ResizeObserver;
    const observer = new Observer(resize);
    observer.observe(element);
    let frame = 0;
    // That window's own clock: a popped-out window's starts when it opened.
    let last = win.performance.now();
    let flash = 0;
    let flashLit = false;
    const start = last;
    const fall = type === "embers" ? -1 : 1;
    const tick = (now: number) => {
      if (element.ownerDocument.hidden) {
        frame = 0;
        return;
      }
      frame = win.requestAnimationFrame(tick);
      if (contextLost) {
        last = now;
        return;
      }
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const t = (now - start) / 1000;
      const p = paramsRef.current;
      const curAngle = (p.direction * Math.PI) / 180;
      wind.set(Math.cos(curAngle), Math.sin(curAngle));
      const curSpeed = Math.max(0.05, p.speed);
      driftAcc.x += wind.x * dt * (0.04 + 0.22 * curSpeed);
      driftAcc.y += wind.y * dt * (0.04 + 0.22 * curSpeed);
      flowAcc.x += wind.x * dt * (0.22 + 1.15 * curSpeed);
      flowAcc.y += wind.y * dt * (0.22 + 1.15 * curSpeed);
      warpTimeAcc += dt * (0.015 + 0.04 * curSpeed);

      const cam = cameraRef.current;
      const dpr = renderer.getPixelRatio();
      hazeUniforms.uTime.value = t;
      hazeUniforms.uWarpTime.value = warpTimeAcc;
      hazeUniforms.uCamera.value.set(cam.x * dpr, cam.y * dpr, cam.scale * dpr);
      hazeUniforms.uIntensity.value = 0.35 + p.intensity * 0.65;
      hazeUniforms.uAmount.value = Math.max(0.05, p.amount);
      hazeUniforms.uSpeed.value = curSpeed;

      // Falling things drift with the wind; rain and sand are driven hard by it.
      if (kind.count > 0) {
        const count = countFor(p.intensity, p.amount);
        ensureCapacity(count);
        if (lineMaterial) lineMaterial.opacity = 0.35 + p.intensity * 0.3;
        const pace = 0.25 + p.speed * 1.75 * (0.5 / 0.5875);
        const drift = kind.streak ? 0.45 : 0.25;
        const speedPace = kind.speed * pace;
        const wxDrift = wind.x * speedPace * drift;
        const wyStep = fall * speedPace + wind.y * speedPace * drift;
        for (let index = 0; index < count; index += 1) {
          const i3 = index * 3;
          const s = seeds[i3 + 2];
          const sway = kind.streak ? 0 : Math.sin(t * 1.3 + index) * 24;
          let x = seeds[i3] + (wxDrift * s + sway) * dt;
          let y = seeds[i3 + 1] + wyStep * s * dt;
          if (y > height + 20) y -= height + 40;
          if (y < -20) y += height + 40;
          if (x > width + 20) x -= width + 40;
          if (x < -20) x += width + 40;
          seeds[i3] = x;
          seeds[i3 + 1] = y;
          if (kind.streak) {
            const length = 0.018 * kind.speed * s;
            const o = index * 6;
            positions[o] = x;
            positions[o + 1] = y;
            positions[o + 2] = 0;
            positions[o + 3] = x - wind.x * length * drift;
            positions[o + 4] = y - length;
            positions[o + 5] = 0;
          } else {
            positions[i3] = x;
            positions[i3 + 1] = y;
            positions[i3 + 2] = 0;
          }
        }
        geometry.setDrawRange(0, count * vertsPerParticle);
        if (count > 0) {
          posAttr.clearUpdateRanges();
          posAttr.addUpdateRange(0, count * floatsPerParticle);
          posAttr.needsUpdate = true;
        }
      }
      if (kind.flash) {
        if (flash <= 0 && Math.random() < dt * 0.08 * (0.5 + p.intensity)) flash = 0.35;
        flash = Math.max(0, flash - dt);
        if (flash > 0) {
          flashLit = true;
          element.style.backgroundColor = `rgba(220, 230, 255, ${Math.min(0.45, flash * 1.4)})`;
        } else if (flashLit) {
          flashLit = false;
          element.style.backgroundColor = "transparent";
        }
      }
      renderer.render(scene, view);
    };
    const onVis = () => {
      if (!element.ownerDocument.hidden && !frame) {
        last = win.performance.now();
        frame = win.requestAnimationFrame(tick);
      }
    };
    element.ownerDocument.addEventListener("visibilitychange", onVis);
    if (!element.ownerDocument.hidden) frame = win.requestAnimationFrame(tick);
    return () => {
      element.ownerDocument.removeEventListener("visibilitychange", onVis);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onRestored);
      win.cancelAnimationFrame(frame);
      observer.disconnect();
      element.style.backgroundColor = "transparent";
      for (const item of disposables) item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [active, type]);

  if (!active) return null;
  const boxStyle: CSSProperties | undefined = rect
    ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: "auto", bottom: "auto", ...mask }
    : mask;
  return <div className="weather" ref={host} data-weather={type} data-masked={mask ? "true" : undefined} aria-hidden="true" style={boxStyle} />;
}
