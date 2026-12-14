import { memo, useId, useLayoutEffect, useRef, useState } from "react";

type Fog = { width: number; height: number; softness: number; explored: number[][]; vision: number[][] };

type FogRenderer = {
  api: "webgpu" | "webgl";
  draw: (fog: Fog) => boolean;
  dispose: () => void;
};

// Keep allocations bounded even for 16K imported maps.
const MASK_LIMIT = 2048;

function fillPolygons(context: CanvasRenderingContext2D, polygons: number[][], color: string) {
  context.fillStyle = color;
  for (const points of polygons) {
    if (points.length < 6) continue;
    context.beginPath();
    context.moveTo(points[0], points[1]);
    for (let index = 2; index + 1 < points.length; index += 2) context.lineTo(points[index], points[index + 1]);
    context.fill("evenodd");
  }
}

// Reusable 2D mask composer with cached `explored` offscreen canvas so dragging a token
// only blits explored memory and stamps current vision instead of re-filling up to 400 polygons.
function createMaskComposer(doc: Document) {
  const mask = doc.createElement("canvas");
  const context = mask.getContext("2d", { alpha: false });
  const exploredCanvas = doc.createElement("canvas");
  const exploredCtx = exploredCanvas.getContext("2d", { alpha: false });
  let cachedExplored: number[][] | null = null;
  let cachedW = 0;
  let cachedH = 0;
  let cachedWorldW = 0;
  let cachedWorldH = 0;

  return {
    mask,
    ok: Boolean(context && exploredCtx),
    compose({ width, height, explored, vision }: Fog) {
      if (!context || !exploredCtx) return { w: 1, h: 1, resized: false };
      const scale = Math.min(1, MASK_LIMIT / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const resized = mask.width !== w || mask.height !== h;
      if (resized) {
        mask.width = w;
        mask.height = h;
      }
      if (cachedExplored !== explored || cachedW !== w || cachedH !== h || cachedWorldW !== width || cachedWorldH !== height) {
        if (exploredCanvas.width !== w || exploredCanvas.height !== h) {
          exploredCanvas.width = w;
          exploredCanvas.height = h;
        }
        exploredCtx.resetTransform();
        exploredCtx.fillStyle = "#000";
        exploredCtx.fillRect(0, 0, w, h);
        exploredCtx.setTransform(w / width, 0, 0, h / height, 0, 0);
        fillPolygons(exploredCtx, explored, "#f00");
        cachedExplored = explored;
        cachedW = w;
        cachedH = h;
        cachedWorldW = width;
        cachedWorldH = height;
      }
      context.resetTransform();
      context.drawImage(exploredCanvas, 0, 0);
      context.setTransform(w / width, 0, 0, h / height, 0, 0);
      // Current sight belongs to both masks, even before the host saves it.
      fillPolygons(context, vision, "#ff0");
      return { w, h, resized };
    },
    dispose() {
      cachedExplored = null;
      mask.width = 0;
      mask.height = 0;
      exploredCanvas.width = 0;
      exploredCanvas.height = 0;
    },
  };
}

// Native WebGPU 2-pass 5-tap separable Gaussian blur (zero Three.js WebGPU bundle!).
const WGSL_FOG = /* wgsl */ `
struct Params {
  step: vec2<f32>,
  passMode: f32,
  _pad: f32,
};
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSampler: sampler;
@group(0) @binding(2) var<uniform> params: Params;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs(@builtin(vertex_index) idx: u32) -> VsOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0),
  );
  var out: VsOut;
  out.pos = vec4<f32>(p[idx], 0.0, 1.0);
  out.uv = vec2<f32>((p[idx].x + 1.0) * 0.5, (1.0 - p[idx].y) * 0.5);
  return out;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4<f32> {
  let near = params.step * 1.384615;
  let far = params.step * 3.230769;
  let c0 = textureSample(srcTex, srcSampler, in.uv).rg * 0.227027;
  let c1 = (textureSample(srcTex, srcSampler, in.uv + near).rg + textureSample(srcTex, srcSampler, in.uv - near).rg) * 0.316216;
  let c2 = (textureSample(srcTex, srcSampler, in.uv + far).rg + textureSample(srcTex, srcSampler, in.uv - far).rg) * 0.070270;
  let seen = c0 + c1 + c2;
  if (params.passMode < 0.5) {
    return vec4<f32>(seen, 0.0, 1.0);
  }
  let alpha = 1.0 - seen.r * (seen.g * 0.55 + 0.45);
  return vec4<f32>(0.0, 0.0, 0.0, alpha);
}
`;

// Minimal structural WebGPU constants/types so we never need @webgpu/types or three/webgpu.
const GPU_STAGE_FRAGMENT = 0x2;
const GPU_BUF_UNIFORM = 0x40;
const GPU_BUF_COPY_DST = 0x8;
const GPU_TEX_COPY_DST = 0x2;
const GPU_TEX_BINDING = 0x4;
const GPU_TEX_RENDER = 0x10;
type GpuTex = { createView(): unknown; destroy(): void };
type GpuBuf = { destroy(): void };
type GpuBind = unknown;
type GpuCtx = { configure(opts: unknown): void; getCurrentTexture(): GpuTex };
type GpuDevice = {
  lost: Promise<unknown>;
  destroy(): void;
  createShaderModule(d: unknown): unknown;
  createSampler(d: unknown): unknown;
  createBindGroupLayout(d: unknown): unknown;
  createPipelineLayout(d: unknown): unknown;
  createRenderPipeline(d: unknown): unknown;
  createBuffer(d: unknown): GpuBuf;
  createTexture(d: unknown): GpuTex;
  createBindGroup(d: unknown): GpuBind;
  createCommandEncoder(): {
    beginRenderPass(d: unknown): { setPipeline(p: unknown): void; setBindGroup(i: number, g: GpuBind): void; draw(n: number): void; end(): void };
    finish(): unknown;
  };
  queue: {
    copyExternalImageToTexture(src: unknown, dst: unknown, size: [number, number]): void;
    writeBuffer(buf: GpuBuf, offset: number, data: BufferSource): void;
    submit(cmds: unknown[]): void;
  };
};
type GpuNavigator = Navigator & {
  gpu?: {
    requestAdapter(): Promise<{ requestDevice(): Promise<GpuDevice | null> } | null>;
    getPreferredCanvasFormat(): string;
  };
};

async function createWebGPUFog(canvas: HTMLCanvasElement, onLost: () => void): Promise<FogRenderer | null> {
  const gpu = (navigator as GpuNavigator).gpu;
  if (!gpu) return null;
  const adapter = await gpu.requestAdapter().catch(() => null);
  if (!adapter) return null;
  const device = await adapter.requestDevice().catch(() => null);
  if (!device) return null;
  const ctx = canvas.getContext("webgpu") as GpuCtx | null;
  if (!ctx) {
    device.destroy();
    return null;
  }
  const composer = createMaskComposer(canvas.ownerDocument);
  if (!composer.ok) {
    device.destroy();
    return null;
  }
  const format = gpu.getPreferredCanvasFormat();
  let disposed = false;
  let deviceLost = false;
  void device.lost.then(() => {
    deviceLost = true;
    if (!disposed) onLost();
  });

  const module = device.createShaderModule({ code: WGSL_FOG });
  const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPU_STAGE_FRAGMENT, texture: { sampleType: "float" } },
      { binding: 1, visibility: GPU_STAGE_FRAGMENT, sampler: { type: "filtering" } },
      { binding: 2, visibility: GPU_STAGE_FRAGMENT, buffer: { type: "uniform" } },
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const makePipeline = (targetFormat: string) =>
    device.createRenderPipeline({
      layout,
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: targetFormat }] },
      primitive: { topology: "triangle-list" },
    });
  const horizPipeline = makePipeline("rgba8unorm");
  const finalPipeline = makePipeline(format);
  const uniformX = device.createBuffer({ size: 16, usage: GPU_BUF_UNIFORM | GPU_BUF_COPY_DST });
  const uniformY = device.createBuffer({ size: 16, usage: GPU_BUF_UNIFORM | GPU_BUF_COPY_DST });
  const uniformData = new Float32Array(4);

  let texW = 0;
  let texH = 0;
  let srcTex: GpuTex | null = null;
  let midTex: GpuTex | null = null;
  let bgX: GpuBind | null = null;
  let bgY: GpuBind | null = null;

  const ensureTargets = (w: number, h: number) => {
    if (texW === w && texH === h && srcTex && midTex && bgX && bgY) return;
    srcTex?.destroy();
    midTex?.destroy();
    canvas.width = w;
    canvas.height = h;
    ctx.configure({ device, format, alphaMode: "premultiplied" });
    srcTex = device.createTexture({
      size: [w, h],
      format: "rgba8unorm",
      usage: GPU_TEX_BINDING | GPU_TEX_COPY_DST | GPU_TEX_RENDER,
    });
    midTex = device.createTexture({
      size: [w, h],
      format: "rgba8unorm",
      usage: GPU_TEX_BINDING | GPU_TEX_RENDER,
    });
    bgX = device.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: srcTex.createView() },
        { binding: 1, resource: sampler },
        { binding: 2, resource: { buffer: uniformX } },
      ],
    });
    bgY = device.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: midTex.createView() },
        { binding: 1, resource: sampler },
        { binding: 2, resource: { buffer: uniformY } },
      ],
    });
    texW = w;
    texH = h;
  };

  return {
    api: "webgpu",
    draw(fog: Fog) {
      if (deviceLost || disposed) return false;
      const { w, h } = composer.compose(fog);
      ensureTargets(w, h);
      if (!srcTex || !midTex || !bgX || !bgY) return false;

      device.queue.copyExternalImageToTexture({ source: composer.mask }, { texture: srcTex }, [w, h]);
      uniformData[0] = fog.softness / (1.7 * fog.width);
      uniformData[1] = 0;
      uniformData[2] = 0;
      device.queue.writeBuffer(uniformX, 0, uniformData);
      uniformData[0] = 0;
      uniformData[1] = fog.softness / (1.7 * fog.height);
      uniformData[2] = 1;
      device.queue.writeBuffer(uniformY, 0, uniformData);

      const encoder = device.createCommandEncoder();
      const pass1 = encoder.beginRenderPass({
        colorAttachments: [{ view: midTex.createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
      });
      pass1.setPipeline(horizPipeline);
      pass1.setBindGroup(0, bgX);
      pass1.draw(3);
      pass1.end();

      const pass2 = encoder.beginRenderPass({
        colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: { r: 0, g: 0, b: 0, a: 0 } }],
      });
      pass2.setPipeline(finalPipeline);
      pass2.setBindGroup(0, bgY);
      pass2.draw(3);
      pass2.end();

      device.queue.submit([encoder.finish()]);
      return true;
    },
    dispose() {
      disposed = true;
      srcTex?.destroy();
      midTex?.destroy();
      uniformX.destroy();
      uniformY.destroy();
      composer.dispose();
      device.destroy();
    },
  };
}

// Native WebGL2 2-pass 5-tap separable Gaussian blur (zero Three.js bundle!).
const GL_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = (p + 1.0) * 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const GL_FS = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uStep;
uniform int uMode;
out vec4 fragColor;
void main() {
  vec2 near = uStep * 1.384615;
  vec2 far = uStep * 3.230769;
  vec2 seen = texture(uTex, vUv).rg * 0.227027
    + (texture(uTex, vUv + near).rg + texture(uTex, vUv - near).rg) * 0.316216
    + (texture(uTex, vUv + far).rg + texture(uTex, vUv - far).rg) * 0.070270;
  if (uMode == 0) {
    fragColor = vec4(seen, 0.0, 1.0);
  } else {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0 - seen.r * (seen.g * 0.55 + 0.45));
  }
}`;

function createWebGLFog(canvas: HTMLCanvasElement): FogRenderer | null {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
  if (!gl) return null;
  const composer = createMaskComposer(canvas.ownerDocument);
  if (!composer.ok) return null;

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, GL_VS);
  const fs = compile(gl.FRAGMENT_SHADER, GL_FS);
  const prog = vs && fs ? gl.createProgram() : null;
  if (!vs || !fs || !prog) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    composer.dispose();
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    composer.dispose();
    return null;
  }

  const uTex = gl.getUniformLocation(prog, "uTex");
  const uStep = gl.getUniformLocation(prog, "uStep");
  const uMode = gl.getUniformLocation(prog, "uMode");
  const vao = gl.createVertexArray();
  const makeTex = () => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  };
  const srcTex = makeTex();
  const midTex = makeTex();
  const fbo = gl.createFramebuffer();
  let texW = 0;
  let texH = 0;

  return {
    api: "webgl",
    draw(fog: Fog) {
      if (gl.isContextLost()) return false;
      const { w, h } = composer.compose(fog);
      if (canvas.width !== w || canvas.height !== h || texW !== w || texH !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.bindTexture(gl.TEXTURE_2D, midTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, midTex, 0);
        texW = w;
        texH = h;
      }

      gl.viewport(0, 0, w, h);
      gl.disable(gl.BLEND);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uTex, 0);

      // Upload mask flipped vertically so WebGL UV (0,0)=bottom matches canvas top-down coordinates.
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, composer.mask);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

      // Pass 1: horizontal blur -> midTex
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.uniform2f(uStep, fog.softness / (1.7 * fog.width), 0);
      gl.uniform1i(uMode, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: vertical blur + fog alpha -> screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, midTex);
      gl.uniform2f(uStep, 0, fog.softness / (1.7 * fog.height));
      gl.uniform1i(uMode, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose() {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(srcTex);
      gl.deleteTexture(midTex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      composer.dispose();
    },
  };
}

async function createFogRenderer(canvas: HTMLCanvasElement, onLost: () => void): Promise<FogRenderer | null> {
  if ("gpu" in navigator && (navigator as GpuNavigator).gpu) {
    const webgpu = await createWebGPUFog(canvas, onLost);
    if (webgpu) return webgpu;
  }
  return createWebGLFog(canvas);
}

function FogFallback({ width, height, softness, explored, vision }: Fog) {
  const id = useId();
  const draw = (polygons: number[][]) => polygons.map((points, index) => (
    <polygon key={index} points={points.join(" ")} fill="#000" />
  ));
  return (
    <svg className="overlay sight" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <filter id={`${id}-soft`} filterUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <feGaussianBlur stdDeviation={softness} />
        </filter>
        <mask id={`${id}-explored`}>
          <rect width={width} height={height} fill="#fff" />
          <g filter={`url(#${id}-soft)`}>{draw([...explored, ...vision])}</g>
        </mask>
        <mask id={`${id}-now`}>
          <rect width={width} height={height} fill="#fff" />
          <g filter={`url(#${id}-soft)`}>{draw(vision)}</g>
        </mask>
      </defs>
      <rect width={width} height={height} fill="#000" mask={`url(#${id}-explored)`} />
      <rect width={width} height={height} fill="#000" fillOpacity={0.55} mask={`url(#${id}-now)`} />
    </svg>
  );
}

// The host supplies both sets of polygons. This layer only composites them.
export const FogOfWar = memo(function FogOfWar({ width, height, softness, explored, vision }: Fog) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const gpu = useRef<FogRenderer | null>(null);
  const latest = useRef<Fog>({ width, height, softness, explored, vision });
  const [api, setApi] = useState<"webgpu" | "webgl" | null>(null);
  const redraw = () => {
    try {
      const active = gpu.current;
      setApi(active?.draw(latest.current) ? active.api : null);
    } catch {
      setApi(null);
    }
  };
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let live = true;
    const lost = (event?: Event) => {
      event?.preventDefault?.();
      setApi(null);
    };
    const init = () => {
      void createFogRenderer(element, () => {
        if (live) setApi(null);
      }).then((renderer) => {
        if (!live) {
          renderer?.dispose();
          return;
        }
        gpu.current?.dispose();
        gpu.current = renderer;
        redraw();
      }).catch(() => {
        if (live) setApi(null);
      });
    };
    const restored = () => {
      if (live) init();
    };
    element.addEventListener("webglcontextlost", lost);
    element.addEventListener("webglcontextrestored", restored);
    init();
    return () => {
      live = false;
      element.removeEventListener("webglcontextlost", lost);
      element.removeEventListener("webglcontextrestored", restored);
      gpu.current?.dispose();
      gpu.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    latest.current = { width, height, softness, explored, vision };
    redraw();
  }, [width, height, softness, explored, vision]);
  return (
    <>
      <canvas ref={canvas} className="overlay sight" style={{ width, height, visibility: api ? "visible" : "hidden" }} data-fog-renderer={api ?? undefined} aria-hidden="true" />
      {api ? null : <FogFallback {...{ width, height, softness, explored, vision }} />}
    </>
  );
});
