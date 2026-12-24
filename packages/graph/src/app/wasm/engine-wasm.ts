import type {
  ForceConfig,
  ForceConfigValue,
} from "@/module/GraphCanvas/lib/simulation/simulations.model";

const INITIAL_RADIUS = 10;
const INITIAL_ANGLE = Math.PI * (3 - Math.sqrt(5));

export type WasmExports = {
  mem_init(): void;
  wasm_alloc(bytes: number): number;
  layout(ptr: number): void;
  scene_new(n: number, m: number): number;
  force_tick(params: number): number;
};

export class WasmEngine {
  private readonly wasmUrl: URL;
  private module: WebAssembly.Module | undefined;
  private memory: WebAssembly.Memory | undefined;
  private wasm: WasmExports | undefined;
  private paramPtr = 0;
  private offsets: Record<string, number> = {};
  private n = 0;
  private m = 0;
  private xView: Float64Array | undefined;
  private yView: Float64Array | undefined;
  private fxView: Float64Array | undefined;
  private fyView: Float64Array | undefined;
  private linksView: Uint32Array | undefined;

  constructor(wasmUrl: URL | string) {
    this.wasmUrl = typeof wasmUrl === "string" ? new URL(wasmUrl) : wasmUrl;
  }

  async load(): Promise<void> {
    const bytes = await fetchWasmBytes(this.wasmUrl);
    this.module = await WebAssembly.compile(bytes);
  }

  createScene(
    nodeCount: number,
    linkCount: number,
    xy: Float64Array,
    links: Uint32Array,
    config: ForceConfig,
    alpha: number,
    alphaMin: number,
    alphaDecay: number,
    alphaTarget: number,
  ): void {
    const module = this.module;
    if (!module) {
      throw new Error("wasm engine module is not loaded — call load() first");
    }
    const n = nodeCount;
    const m = linkCount;
    const memory = new WebAssembly.Memory({ initial: 4 });
    const instance = new WebAssembly.Instance(module, { env: { memory } });
    const wasm = instance.exports as unknown as WasmExports;
    wasm.mem_init();
    const scratchPtr = wasm.wasm_alloc(256);
    wasm.layout(scratchPtr);
    const layoutView = new Int32Array(memory.buffer, scratchPtr, 96);
    const offsets: Record<string, number> = {};
    for (let i = 0; i < PARAM_FIELD_COUNT; i++) {
      const field = PARAM_FIELDS[i];
      const value = layoutView[i];
      if (!field || value === undefined || value < 0) break;
      offsets[field.name] = value;
    }
    const paramPtr = wasm.scene_new(n, m);
    this.memory = memory;
    this.wasm = wasm;
    this.offsets = offsets;
    this.paramPtr = paramPtr;
    this.n = n;
    this.m = m;
    const xView = this.pointerView("x", n);
    const yView = this.pointerView("y", n);
    const vxView = this.pointerView("vx", n);
    const vyView = this.pointerView("vy", n);
    const fxView = this.pointerView("fx", n);
    const fyView = this.pointerView("fy", n);
    const linksView = this.pointerArrayView("links", m * 2);
    this.xView = xView;
    this.yView = yView;
    this.fxView = fxView;
    this.fyView = fyView;
    this.linksView = linksView;
    for (let i = 0; i < n; i++) {
      xView[i] = xy[i * 4] ?? 0;
      yView[i] = xy[i * 4 + 1] ?? 0;
      fxView[i] = xy[i * 4 + 2] ?? NaN;
      fyView[i] = xy[i * 4 + 3] ?? NaN;
    }
    linksView.set(links);
    initializeStatePositions({
      n,
      x: xView,
      y: yView,
      vx: vxView,
      vy: vyView,
      fx: fxView,
      fy: fyView,
    });
    this.writeConfig(config);
    if (!Number.isNaN(alpha)) {
      this.setF64("alpha", alpha);
    } else {
      this.setF64("alpha", 1);
    }
    this.setF64("alphaMin", alphaMin);
    this.setF64("alphaDecay", alphaDecay);
    this.setF64("alphaTarget", alphaTarget);
  }

  applyConfig(config: ForceConfig): void {
    this.writeConfig(config);
  }

  tick(iterations = 1): void {
    const wasm = this.wasm;
    if (!wasm) {
      return;
    }
    for (let k = 0; k < iterations; ++k) {
      wasm.force_tick(this.paramPtr);
    }
  }

  alpha(): number;
  alpha(value: number): void;
  alpha(value?: number): number | void {
    if (value === undefined) return this.getF64("alpha");
    this.setF64("alpha", value);
  }

  alphaMin(): number;
  alphaMin(value: number): void;
  alphaMin(value?: number): number | void {
    if (value === undefined) return this.getF64("alphaMin");
    this.setF64("alphaMin", value);
  }

  alphaDecay(): number;
  alphaDecay(value: number): void;
  alphaDecay(value?: number): number | void {
    if (value === undefined) return this.getF64("alphaDecay");
    this.setF64("alphaDecay", value);
  }

  alphaTarget(): number;
  alphaTarget(value: number): void;
  alphaTarget(value?: number): number | void {
    if (value === undefined) return this.getF64("alphaTarget");
    this.setF64("alphaTarget", value);
  }

  pin(index: number, x: number, y: number): void {
    const fx = this.fxView;
    const fy = this.fyView;
    if (fx) {
      fx[index] = x;
    }
    if (fy) {
      fy[index] = y;
    }
  }

  unpin(index: number): void {
    const fx = this.fxView;
    const fy = this.fyView;
    if (fx) {
      fx[index] = NaN;
    }
    if (fy) {
      fy[index] = NaN;
    }
  }

  readXY(target: Float64Array): void {
    const x = this.xView;
    const y = this.yView;
    if (!x || !y) {
      return;
    }
    const n = Math.min(this.n, target.length / 2);
    for (let i = 0; i < n; i++) {
      target[i * 2] = x[i];
      target[i * 2 + 1] = y[i];
    }
  }

  nodeX(index: number): number {
    return this.xView?.[index] ?? NaN;
  }

  nodeY(index: number): number {
    return this.yView?.[index] ?? NaN;
  }

  destroy(): void {
    this.memory = undefined;
    this.wasm = undefined;
    this.xView = undefined;
    this.yView = undefined;
    this.fxView = undefined;
    this.fyView = undefined;
    this.linksView = undefined;
    this.offsets = {};
    this.paramPtr = 0;
    this.n = 0;
    this.m = 0;
  }

  private fieldPtr(name: string): number {
    return this.paramPtr + (this.offsets[name] ?? 0);
  }

  private writePointer(name: string, value: number): void {
    const memory = this.memory;
    if (!memory) return;
    const view = new Int32Array(memory.buffer, this.fieldPtr(name), 1);
    view[0] = value;
  }

  private writeInt(name: string, value: number): void {
    this.writePointer(name, value);
  }

  private pointerValue(name: string): number {
    const memory = this.memory;
    const fieldOffset = this.offsets[name];
    if (!memory || fieldOffset === undefined) {
      return 0;
    }
    return new Int32Array(memory.buffer, this.paramPtr + fieldOffset, 1)[0] ?? 0;
  }

  private pointerView(name: string, length: number): Float64Array {
    const memory = this.memory;
    if (!memory) {
      throw new Error("wasm engine scene is not created");
    }
    return new Float64Array(memory.buffer, this.pointerValue(name), length);
  }

  private pointerArrayView(name: string, length: number): Uint32Array {
    const memory = this.memory;
    if (!memory) {
      throw new Error("wasm engine scene is not created");
    }
    return new Uint32Array(memory.buffer, this.pointerValue(name), length);
  }

  private writeU8(name: string, value: boolean | number): void {
    const memory = this.memory;
    if (!memory) {
      return;
    }
    const view = new Uint8Array(memory.buffer, this.fieldPtr(name), 1);
    view[0] = value ? 1 : 0;
  }

  private setF64(name: string, value: number): void {
    const memory = this.memory;
    if (!memory) {
      return;
    }
    const view = new DataView(memory.buffer);
    view.setFloat64(this.fieldPtr(name), value, true);
  }

  private getF64(name: string): number {
    const memory = this.memory;
    if (!memory) {
      return NaN;
    }
    const view = new DataView(memory.buffer);
    return view.getFloat64(this.fieldPtr(name), true);
  }

  private writeConfig(config: ForceConfig): void {
    const links = this.linksView;
    if (!links) {
      return;
    }
    const derived = computeDerived(config, this.n, this.m, links);
    this.copyArray("linkDistances", derived.linkDistances, NaN);
    this.copyArray("linkStrengths", derived.linkStrengths, NaN);
    this.copyArray("linkBias", derived.linkBias, NaN);
    this.copyArray("chargeStrengths", derived.chargeStrengths, NaN);
    this.copyArray("collideRadii", derived.collideRadii, 0);
    this.copyArray("xz", derived.xz, NaN);
    this.copyArray("xStrengths", derived.xStrengths, NaN);
    this.copyArray("yz", derived.yz, NaN);
    this.copyArray("yStrengths", derived.yStrengths, NaN);

    this.writeInt("linkIterations", config.linkIterations);
    this.setF64("chargeTheta", config.chargeTheta);
    this.setF64("chargeDistanceMin", config.chargeDistanceMin);
    this.setF64("chargeDistanceMax", config.chargeDistanceMax);
    this.setF64("centerX", config.centerPosition.x);
    this.setF64("centerY", config.centerPosition.y);
    this.setF64("centerStrength", config.centerStrength);
    this.setF64("collideStrength", config.collideStrength);
    this.writeInt("collideIterations", config.collideIterations);
    this.writeU8("forces", config.forces);
    this.writeU8("linkForce", config.linkForce);
    this.writeU8("xForce", config.xForce);
    this.writeU8("yForce", config.yForce);
    this.writeU8("chargeForce", config.chargeForce);
    this.writeU8("centerForce", config.centerForce);
    this.writeU8("collideForce", config.collideForce);
  }

  private copyArray(name: string, source: Float64Array, fill: number): void {
    const memory = this.memory;
    if (!memory) {
      return;
    }
    const target = new Float64Array(memory.buffer, this.pointerValue(name), this.arrayLength(name));
    const count = Math.min(target.length, source.length);
    for (let i = 0; i < count; i++) {
      target[i] = source[i];
    }
    for (let i = count; i < target.length; i++) {
      target[i] = fill;
    }
  }

  private arrayLength(name: string): number {
    switch (name) {
      case "linkDistances":
      case "linkStrengths":
      case "linkBias":
        return this.m;
      default:
        return this.n;
    }
  }
}

async function fetchWasmBytes(url: URL): Promise<ArrayBuffer> {
  const response = await fetch(url);
  return response.arrayBuffer();
}

type FieldKind = "i32" | "u32" | "u8" | "f64" | "ptr";

type FieldDesc = { name: string; kind: FieldKind };

const PARAM_FIELDS: FieldDesc[] = [
  { name: "n", kind: "i32" },
  { name: "m", kind: "i32" },
  { name: "x", kind: "ptr" },
  { name: "y", kind: "ptr" },
  { name: "vx", kind: "ptr" },
  { name: "vy", kind: "ptr" },
  { name: "fx", kind: "ptr" },
  { name: "fy", kind: "ptr" },
  { name: "links", kind: "ptr" },
  { name: "linkDistances", kind: "ptr" },
  { name: "linkStrengths", kind: "ptr" },
  { name: "linkBias", kind: "ptr" },
  { name: "chargeStrengths", kind: "ptr" },
  { name: "collideRadii", kind: "ptr" },
  { name: "xz", kind: "ptr" },
  { name: "xStrengths", kind: "ptr" },
  { name: "yz", kind: "ptr" },
  { name: "yStrengths", kind: "ptr" },
  { name: "alpha", kind: "f64" },
  { name: "alphaMin", kind: "f64" },
  { name: "alphaDecay", kind: "f64" },
  { name: "alphaTarget", kind: "f64" },
  { name: "linkIterations", kind: "i32" },
  { name: "chargeTheta", kind: "f64" },
  { name: "chargeDistanceMin", kind: "f64" },
  { name: "chargeDistanceMax", kind: "f64" },
  { name: "centerX", kind: "f64" },
  { name: "centerY", kind: "f64" },
  { name: "centerStrength", kind: "f64" },
  { name: "collideStrength", kind: "f64" },
  { name: "collideIterations", kind: "i32" },
  { name: "forces", kind: "u8" },
  { name: "linkForce", kind: "u8" },
  { name: "xForce", kind: "u8" },
  { name: "yForce", kind: "u8" },
  { name: "chargeForce", kind: "u8" },
  { name: "centerForce", kind: "u8" },
  { name: "collideForce", kind: "u8" },
  { name: "manyBodyTree", kind: "ptr" },
  { name: "collideTree", kind: "ptr" },
  { name: "randomState", kind: "u32" },
];

const PARAM_FIELD_COUNT = PARAM_FIELDS.length;

export type DerivedArrays = {
  linkDistances: Float64Array;
  linkStrengths: Float64Array;
  linkBias: Float64Array;
  chargeStrengths: Float64Array;
  collideRadii: Float64Array;
  xz: Float64Array;
  xStrengths: Float64Array;
  yz: Float64Array;
  yStrengths: Float64Array;
};

function toArrayValue(value: ForceConfigValue, n: number): Float64Array {
  if (typeof value === "number") {
    const array = new Float64Array(n);
    array.fill(value);
    return array;
  }
  return value;
}

export function computeDerived(
  config: ForceConfig,
  n: number,
  m: number,
  links: Uint32Array,
): DerivedArrays {
  const linkDistances = toArrayValue(config.linkDistance, m);
  const linkStrengths = toArrayValue(config.linkStrength, m);
  const counts = new Float64Array(n);
  for (let i = 0; i < m; ++i) {
    counts[links[i * 2] ?? 0] += 1;
    counts[links[i * 2 + 1] ?? 0] += 1;
  }
  const linkBias = new Float64Array(m);
  for (let i = 0; i < m; ++i) {
    const s = links[i * 2] ?? 0;
    const t = links[i * 2 + 1] ?? 0;
    linkBias[i] = counts[s] / (counts[s] + counts[t]);
  }
  const chargeStrengths = toArrayValue(config.chargeStrength, n);
  const xz = toArrayValue(config.xPosition, n);
  const xStrengths = toArrayValue(config.xStrength, n);
  const yz = toArrayValue(config.yPosition, n);
  const yStrengths = toArrayValue(config.yStrength, n);
  for (let i = 0; i < n; ++i) {
    if (Number.isNaN(xz[i])) xStrengths[i] = 0;
    if (Number.isNaN(yz[i])) yStrengths[i] = 0;
  }
  return {
    linkDistances,
    linkStrengths,
    linkBias,
    chargeStrengths,
    collideRadii: config.collideRadius,
    xz,
    xStrengths,
    yz,
    yStrengths,
  };
}

export type InitState = {
  n: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  fx: Float64Array;
  fy: Float64Array;
};

export function initializeStatePositions(state: InitState): void {
  for (let i = 0; i < state.n; ++i) {
    if (!Number.isNaN(state.fx[i])) state.x[i] = state.fx[i];
    if (!Number.isNaN(state.fy[i])) state.y[i] = state.fy[i];
    if (Number.isNaN(state.x[i]) || Number.isNaN(state.y[i])) {
      const radius = INITIAL_RADIUS * Math.sqrt(0.5 + i);
      const angle = i * INITIAL_ANGLE;
      state.x[i] = radius * Math.cos(angle);
      state.y[i] = radius * Math.sin(angle);
    }
    if (Number.isNaN(state.vx[i]) || Number.isNaN(state.vy[i])) {
      state.vx[i] = 0;
      state.vy[i] = 0;
    }
  }
}
