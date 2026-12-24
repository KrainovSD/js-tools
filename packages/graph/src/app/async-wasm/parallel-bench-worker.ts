import type { ForceConfig } from "@/module/GraphCanvas/lib/simulation/simulations.model";
import { WasmEngine } from "../wasm/engine-wasm";
import { AsyncWasmEngine } from "./async-wasm-engine";

const WASM_URL = new URL("../wasm/engine.wasm", import.meta.url);

type BenchRequest = {
  type: "run";
  ticks: number;
  warmup: number;
  xy: Float64Array;
  links: Uint32Array;
  config: ForceConfig;
};

export type BenchEngineReport = {
  name: string;
  ok: boolean;
  avgTickMs: number;
  maxDriftPercent?: number;
  error?: string;
};

export type BenchReport = {
  span: number;
  results: BenchEngineReport[];
};

const ALPHA_MIN = 0.001;
const ALPHA_DECAY = 1 - 0.001 ** (1 / 300);

function initMessage(
  xy: Float64Array,
  links: Uint32Array,
  config: ForceConfig,
): Parameters<AsyncWasmEngine["init"]>[0] {
  return {
    type: "init",
    generation: 0,
    xy,
    links,
    config,
    alpha: 1,
    alphaMin: ALPHA_MIN,
    alphaDecay: ALPHA_DECAY,
    alphaTarget: 0,
    maxFps: 60,
  };
}

function yieldToEvents(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** Runs `ticks` ticks of a sync engine, yielding to the event loop periodically. */
async function runSyncEngine(
  name: string,
  tick: () => void,
  readXY: (buffer: Float64Array) => void,
  n: number,
  ticks: number,
  warmup: number,
): Promise<{ positions: Float64Array; avgTickMs: number }> {
  const positions = new Float64Array(n * 2);
  for (let i = 0; i < warmup; i++) {
    tick();
    if (i % 25 === 24) {
      await yieldToEvents();
    }
  }
  let total = 0;
  for (let i = 0; i < ticks; i++) {
    const start = performance.now();
    tick();
    total += performance.now() - start;
    if (i % 25 === 24) {
      await yieldToEvents();
    }
  }
  readXY(positions);
  return { positions, avgTickMs: total / ticks };
}

function driftPercent(positions: Float64Array, reference: Float64Array): number {
  let maxDistance = 0;
  const count = Math.min(positions.length, reference.length) / 2;
  for (let i = 0; i < count; i++) {
    const dx = positions[i * 2] - reference[i * 2];
    const dy = positions[i * 2 + 1] - reference[i * 2 + 1];
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > maxDistance) {
      maxDistance = distance;
    }
  }
  return maxDistance;
}

async function run(request: BenchRequest): Promise<BenchReport> {
  const n = request.xy.length / 4;
  const results: BenchEngineReport[] = [];
  let span = 1;
  let reference: Float64Array | undefined;

  /* Reference: single-threaded wasm engine. */
  try {
    const engine = new WasmEngine(WASM_URL);
    await engine.load();
    engine.createScene(
      n,
      request.links.length / 2,
      request.xy.slice(),
      request.links.slice(),
      request.config,
      1,
      ALPHA_MIN,
      ALPHA_DECAY,
      0,
    );
    const run = await runSyncEngine(
      "wasm",
      () => engine.tick(),
      (buffer) => engine.readXY(buffer),
      n,
      request.ticks,
      request.warmup,
    );
    reference = run.positions;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = reference[i * 2];
      const y = reference[i * 2 + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    span = Math.max(maxX - minX, maxY - minY);
    results.push({ name: "wasm (reference)", ok: true, avgTickMs: run.avgTickMs });
    engine.destroy();
  } catch (error: unknown) {
    results.push({
      name: "wasm (reference)",
      ok: false,
      avgTickMs: 0,
      error: String(error),
    });
    return { span, results };
  }

  /* SAB-parallel engine (requires a dedicated worker — Atomics.wait). */
  try {
    const engine = new AsyncWasmEngine();
    await engine.init(initMessage(request.xy.slice(), request.links.slice(), request.config));
    const run = await runSyncEngine(
      "async-wasm",
      () => engine.tick(),
      (buffer) => engine.readXY(buffer),
      n,
      request.ticks,
      request.warmup,
    );
    const drift = driftPercent(run.positions, reference ?? run.positions);
    results.push({
      name: "async-wasm (SAB)",
      ok: true,
      avgTickMs: run.avgTickMs,
      maxDriftPercent: (100 * drift) / span,
    });
    engine.destroy();
  } catch (error: unknown) {
    results.push({
      name: "async-wasm (SAB)",
      ok: false,
      avgTickMs: 0,
      error: String(error),
    });
  }

  return { span, results };
}

self.onmessage = (event: MessageEvent<BenchRequest>) => {
  const request = event.data;
  if (request.type !== "run") {
    return;
  }
  void run(request).then((report: BenchReport) => {
    self.postMessage(report);
  });
};
