import type { ForceConfig } from "@/module/GraphCanvas/lib/simulation/simulations.model";
import { computeDerived, initializeStatePositions } from "../wasm/engine-wasm";
import type { ParallelPhaseRunner } from "./parallel-shared";

const PARALLEL_WASM_URL = new URL("./engine-parallel.wasm", import.meta.url);

let cachedModule: Promise<WebAssembly.Module> | undefined;

/**
 * The module is compiled with `-Wl,--shared-memory` and only links against a
 * shared WebAssembly.Memory — every instantiation (including throwaway layout
 * planning) provides one.
 */
export function getParallelModule(): Promise<WebAssembly.Module> {
  cachedModule ??= fetch(PARALLEL_WASM_URL)
    .then((response) => response.arrayBuffer())
    .then((bytes) => WebAssembly.compile(bytes));
  return cachedModule;
}

type ParallelExports = {
  mem_init(): void;
  mem_init_at(start: number): void;
  wasm_alloc(bytes: number): number;
  plan(n: number, m: number, K: number, out: number): void;
  shared_layout(out: number): void;
  shared_new(n: number, m: number, K: number): number;
  ctx_new(sharedPtr: number, workerIndex: number): number;
  phase_link(ctx: number): void;
  phase_xy_charge(ctx: number): void;
  phase_center(ctx: number): void;
  phase_integrate(ctx: number): void;
  phase_collide(ctx: number): void;
};

export type ParallelPlan = {
  heapBase: number;
  sharedSize: number;
  privateSize: number;
  pages: number;
};

export type ParallelSceneViews = {
  ctl: Int32Array;
  data: DataView;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  fx: Float64Array;
  fy: Float64Array;
  links: Uint32Array;
  linkDistances: Float64Array;
  linkStrengths: Float64Array;
  linkBias: Float64Array;
  chargeStrengths: Float64Array;
  collideRadii: Float64Array;
  xz: Float64Array;
  xStrengths: Float64Array;
  yz: Float64Array;
  yStrengths: Float64Array;
  px: Float64Array;
  py: Float64Array;
};

/**
 * Wrapper over one parallel-engine wasm instance (SAB mode: shared memory,
 * one instance per participant). `createCoordinator` allocates the scene,
 * workers attach to the existing shared block.
 */
export class ParallelWasmInstance implements ParallelPhaseRunner {
  readonly memory: WebAssembly.Memory;
  readonly plan: ParallelPlan;
  readonly sharedPtr: number;
  readonly n: number;
  readonly m: number;
  readonly K: number;
  readonly offsets: Record<string, number>;
  readonly views: ParallelSceneViews;
  private readonly wasm: ParallelExports;

  private constructor(
    memory: WebAssembly.Memory,
    wasm: ParallelExports,
    plan: ParallelPlan,
    sharedPtr: number,
    n: number,
    m: number,
    K: number,
  ) {
    this.memory = memory;
    this.wasm = wasm;
    this.plan = plan;
    this.sharedPtr = sharedPtr;
    this.n = n;
    this.m = m;
    this.K = K;

    const layoutPtr = wasm.wasm_alloc(256);
    wasm.shared_layout(layoutPtr);
    const layoutView = new Int32Array(memory.buffer, layoutPtr, 128);
    const offsets: Record<string, number> = {};
    const fieldNames: string[] = [
      "ctl",
      "alpha",
      "centerSx",
      "centerSy",
      "n",
      "m",
      "K",
      "x",
      "y",
      "vx",
      "vy",
      "fx",
      "fy",
      "links",
      "linkDistances",
      "linkStrengths",
      "linkBias",
      "chargeStrengths",
      "collideRadii",
      "xz",
      "xStrengths",
      "yz",
      "yStrengths",
      "px",
      "py",
      "chargeTheta",
      "chargeDistanceMin",
      "chargeDistanceMax",
      "collideStrength",
      "linkIterations",
      "collideIterations",
      "forces",
      "linkForce",
      "xForce",
      "yForce",
      "chargeForce",
      "centerForce",
      "collideForce",
    ];
    for (let i = 0; i < fieldNames.length; i++) {
      const value = layoutView[i];
      if (value === undefined || value < 0) break;
      offsets[fieldNames[i]] = value;
    }
    this.offsets = offsets;
    this.views = this.buildViews(n, m);
  }

  /** Plans memory layout with a throwaway instance and creates the shared scene. */
  static async createCoordinator(n: number, m: number, K: number): Promise<ParallelWasmInstance> {
    const plan = await planParallelLayout(n, m, K);
    const module = await getParallelModule();
    const memory = new WebAssembly.Memory({
      initial: plan.pages,
      maximum: plan.pages,
      shared: true,
    });
    const instance = new WebAssembly.Instance(module, { env: { memory } });
    const wasm = instance.exports as unknown as ParallelExports;
    wasm.mem_init_at(plan.heapBase);
    const sharedPtr = wasm.shared_new(n, m, K);
    if (sharedPtr === 0) {
      throw new Error("parallel wasm: failed to allocate shared scene");
    }
    return new ParallelWasmInstance(memory, wasm, plan, sharedPtr, n, m, K);
  }

  /** Attaches an already-allocated shared block (SAB compute workers). */
  static async attachWorker(
    memory: WebAssembly.Memory,
    plan: ParallelPlan,
    sharedPtr: number,
    n: number,
    m: number,
    K: number,
  ): Promise<ParallelWasmInstance> {
    const module = await getParallelModule();
    const instance = new WebAssembly.Instance(module, { env: { memory } });
    const wasm = instance.exports as unknown as ParallelExports;
    /* The constructor allocates a layout scratch; without this the fresh
     * instance's heap pointer is 0 and the scratch would clobber static data.
     * It must also not land in any private slot — every slot may already hold
     * a context the coordinator pre-allocated — so the heap points at the
     * slack region after all K slots for the scratch. */
    wasm.mem_init_at(align16(sharedPtr + plan.sharedSize + K * plan.privateSize));
    return new ParallelWasmInstance(memory, wasm, plan, sharedPtr, n, m, K);
  }

  /** Allocates a private region (Ctx + quadtree buffers) at slot k. */
  createCtx(privateSlot: number, workerIndex: number): number {
    /* All participants share one linear memory, hence one static heap pointer —
     * the caller must serialize createCtx calls (the SAB engine allocates every
     * participant's context up front and hands out pointers). */
    this.wasm.mem_init_at(this.privateStart(privateSlot));
    const ctxPtr = this.wasm.ctx_new(this.sharedPtr, workerIndex);
    if (ctxPtr === 0) {
      throw new Error("parallel wasm: failed to allocate worker context");
    }
    return ctxPtr;
  }

  /** Start of private region `k` (right after the shared block). */
  privateStart(privateSlot: number): number {
    const start = align16(this.sharedPtr + this.plan.sharedSize);
    return start + privateSlot * this.plan.privateSize;
  }

  /** Fills node/link state and runs the shared phyllotaxis initialization. */
  writeScene(xy: Float64Array, links: Uint32Array): void {
    const views = this.views;
    const n = this.n;
    const m = this.m;
    for (let i = 0; i < n; i++) {
      views.x[i] = xy[i * 4] ?? 0;
      views.y[i] = xy[i * 4 + 1] ?? 0;
      views.fx[i] = xy[i * 4 + 2] ?? NaN;
      views.fy[i] = xy[i * 4 + 3] ?? NaN;
    }
    views.links.set(links.subarray(0, m * 2));
    initializeStatePositions({
      n,
      x: views.x,
      y: views.y,
      vx: views.vx,
      vy: views.vy,
      fx: views.fx,
      fy: views.fy,
    });
  }

  applyConfig(config: ForceConfig): void {
    const views = this.views;
    const derived = computeDerived(config, this.n, this.m, views.links);
    copyWithFill(views.linkDistances, derived.linkDistances, NaN);
    copyWithFill(views.linkStrengths, derived.linkStrengths, NaN);
    copyWithFill(views.linkBias, derived.linkBias, NaN);
    copyWithFill(views.chargeStrengths, derived.chargeStrengths, NaN);
    copyWithFill(views.collideRadii, derived.collideRadii, 0);
    copyWithFill(views.xz, derived.xz, NaN);
    copyWithFill(views.xStrengths, derived.xStrengths, NaN);
    copyWithFill(views.yz, derived.yz, NaN);
    copyWithFill(views.yStrengths, derived.yStrengths, NaN);

    this.setF64("chargeTheta", config.chargeTheta);
    this.setF64("chargeDistanceMin", config.chargeDistanceMin);
    this.setF64("chargeDistanceMax", config.chargeDistanceMax);
    this.setF64("collideStrength", config.collideStrength);
    this.writeInt("linkIterations", config.linkIterations);
    this.writeInt("collideIterations", config.collideIterations);
    this.writeFlag("forces", config.forces);
    this.writeFlag("linkForce", config.linkForce);
    this.writeFlag("xForce", config.xForce);
    this.writeFlag("yForce", config.yForce);
    this.writeFlag("chargeForce", config.chargeForce);
    this.writeFlag("centerForce", config.centerForce);
    this.writeFlag("collideForce", config.collideForce);
  }

  setTickParams(alpha: number, centerSx: number, centerSy: number): void {
    this.setF64("alpha", alpha);
    this.setF64("centerSx", centerSx);
    this.setF64("centerSy", centerSy);
  }

  alpha(): number {
    return this.getF64("alpha");
  }

  setAlpha(value: number): void {
    this.setF64("alpha", value);
  }

  phaseLink(ctxPtr: number): void {
    this.wasm.phase_link(ctxPtr);
  }

  phaseXyCharge(ctxPtr: number): void {
    this.wasm.phase_xy_charge(ctxPtr);
  }

  phaseCenter(ctxPtr: number): void {
    this.wasm.phase_center(ctxPtr);
  }

  phaseIntegrate(ctxPtr: number): void {
    this.wasm.phase_integrate(ctxPtr);
  }

  phaseCollide(ctxPtr: number): void {
    this.wasm.phase_collide(ctxPtr);
  }

  private buildViews(n: number, m: number): ParallelSceneViews {
    const buffer = this.memory.buffer;
    /* Layout offsets are relative to the Shared block, not to the linear
     * memory — every access must go through sharedPtr. */
    const base = this.sharedPtr;
    const need = (name: string): number => {
      const value = this.offsets[name];
      if (value === undefined) {
        throw new Error(`parallel wasm: shared layout misses field ${name}`);
      }
      return base + value;
    };
    const data = new DataView(buffer);
    /* Array fields in Shared hold addresses of heap allocations, not inline
     * data — dereference the pointer before mapping a typed view. */
    const ptr = (name: string, alignment: number): number => {
      const address = data.getInt32(need(name), true);
      if (address <= 0 || address % alignment !== 0) {
        throw new Error(`parallel wasm: bad ${name} pointer ${address}`);
      }
      return address;
    };
    const f64 = (name: string, length: number): Float64Array =>
      new Float64Array(buffer, ptr(name, 8), length);
    const views: ParallelSceneViews = {
      ctl: new Int32Array(buffer, need("ctl"), 16),
      data,
      x: f64("x", n),
      y: f64("y", n),
      vx: f64("vx", n),
      vy: f64("vy", n),
      fx: f64("fx", n),
      fy: f64("fy", n),
      links: new Uint32Array(buffer, ptr("links", 4), m * 2),
      linkDistances: f64("linkDistances", m),
      linkStrengths: f64("linkStrengths", m),
      linkBias: f64("linkBias", m),
      chargeStrengths: f64("chargeStrengths", n),
      collideRadii: f64("collideRadii", n),
      xz: f64("xz", n),
      xStrengths: f64("xStrengths", n),
      yz: f64("yz", n),
      yStrengths: f64("yStrengths", n),
      px: f64("px", n),
      py: f64("py", n),
    };
    return views;
  }

  private setF64(name: string, value: number): void {
    this.views.data.setFloat64(this.sharedPtr + (this.offsets[name] ?? 0), value, true);
  }

  private getF64(name: string): number {
    return this.views.data.getFloat64(this.sharedPtr + (this.offsets[name] ?? 0), true);
  }

  writeInt(name: string, value: number): void {
    this.views.data.setInt32(this.sharedPtr + (this.offsets[name] ?? 0), value, true);
  }

  readInt(name: string): number {
    return this.views.data.getInt32(this.sharedPtr + (this.offsets[name] ?? 0), true);
  }

  writeFlag(name: string, value: boolean): void {
    this.views.data.setUint8(this.sharedPtr + (this.offsets[name] ?? 0), value ? 1 : 0);
  }

  readFlag(name: string): boolean {
    return this.views.data.getUint8(this.sharedPtr + (this.offsets[name] ?? 0)) !== 0;
  }
}

/** Plans layout via a throwaway instance (C is authoritative for sizes). */
async function planParallelLayout(n: number, m: number, K: number): Promise<ParallelPlan> {
  const module = await getParallelModule();
  /* Shared modules link only against shared memory; this throwaway instance
   * never grows past its initial size. */
  const memory = new WebAssembly.Memory({ initial: 4, maximum: 4, shared: true });
  const instance = new WebAssembly.Instance(module, { env: { memory } });
  const wasm = instance.exports as unknown as ParallelExports;
  wasm.mem_init();
  const out = wasm.wasm_alloc(16);
  wasm.plan(n, m, K, out);
  const view = new Int32Array(memory.buffer, out, 4);
  return {
    heapBase: view[0] ?? 0,
    sharedSize: view[1] ?? 0,
    privateSize: view[2] ?? 0,
    pages: view[3] ?? 4,
  };
}

function copyWithFill(target: Float64Array, source: Float64Array, fill: number): void {
  const count = Math.min(target.length, source.length);
  for (let i = 0; i < count; i++) {
    target[i] = source[i];
  }
  for (let i = count; i < target.length; i++) {
    target[i] = fill;
  }
}

function align16(value: number): number {
  return (value + 15) & ~15;
}
