import * as THREE from "three";
import { pointInPoly } from "./geometry";

export type GpuParticle = {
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

export class ParticlePool {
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
