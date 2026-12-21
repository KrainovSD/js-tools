import { SimulationScheduler } from "@/module/GraphCanvas/lib/simulation/simulation-scheduler";
import type {
  SimulationMessage,
  WorkerSimulationMessage,
} from "@/module/GraphCanvas/lib/simulation/simulations.model";
import { WasmEngine } from "./engine-wasm";

const WASM_URL = new URL("./engine.wasm", import.meta.url);

const BUFFER_WAIT_TIMEOUT_MS = 250;

let engine: WasmEngine | undefined;

let engineNodeCount = 0;

let spareBuffer: Float64Array | undefined;

let bufferWait: ((buffer: Float64Array) => void) | undefined;

let generation = 0;

let emitPending = false;

let deferredEmit:
  | { type: "tick" | "end" | "precomputed"; tickMs?: number; gen: number }
  | undefined;

const scheduler = new SimulationScheduler(60, () => void runTick());

async function runTick() {
  if (!engine) return;
  try {
    const tickStart = performance.now();
    engine.tick();
    const tickMs = performance.now() - tickStart;
    await emitPositions("tick", generation, tickMs);
    if (engine.alpha() < engine.alphaMin()) {
      await emitPositions("end", generation);
    }
  } catch (error) {
    scheduler.stopTicker();
    scheduler.resetTicker();
    self.postMessage({ type: "error", message: String(error) } satisfies WorkerSimulationMessage);
  }
}

function takeBuffer(nodeCount: number): Promise<Float64Array> {
  if (spareBuffer) {
    return Promise.resolve(resolveBuffer(null, nodeCount * 2));
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      bufferWait = undefined;
      resolve(resolveBuffer(null, engineNodeCount * 2));
    }, BUFFER_WAIT_TIMEOUT_MS);
    bufferWait = (buffer: Float64Array) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      bufferWait = undefined;
      resolve(resolveBuffer(buffer, engineNodeCount * 2));
    };
  });
}

function resolveBuffer(outer: Float64Array | null, cap: number): Float64Array {
  if (!outer || outer.length !== cap) {
    if (spareBuffer && spareBuffer.length === cap) {
      outer = spareBuffer;
      spareBuffer = undefined;
    } else {
      outer = new Float64Array(cap);
    }
  }
  return outer;
}

let initChain: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<SimulationMessage>) => {
  if (event.data.type === "return") {
    handleReturn(event.data.xy);
    return;
  }
  initChain = initChain.then(() => handleMessage(event.data));
  initChain.catch((error: unknown) => {
    scheduler.stopTicker();
    scheduler.resetTicker();
    self.postMessage({ type: "error", message: String(error) } satisfies WorkerSimulationMessage);
  });
};

function handleReturn(buffer: Float64Array) {
  const wait = bufferWait;
  if (wait) {
    wait(buffer);
    return;
  }
  if (buffer.length === engineNodeCount * 2) {
    spareBuffer = buffer;
  }
}

async function handleMessage(message: SimulationMessage): Promise<void> {
  if (message.type === "init") {
    generation = message.generation;
    scheduler.maxFps = message.maxFps;
    scheduler.stopTicker();
    scheduler.resetTicker();
    const nodeCount = message.xy.length / 4;
    if (!spareBuffer || spareBuffer.length !== nodeCount * 2) {
      spareBuffer = new Float64Array(nodeCount * 2);
    }
    if (!engine) {
      const nextEngine = new WasmEngine(WASM_URL);
      await nextEngine.load();
      engine = nextEngine;
    } else {
      engine.destroy();
    }
    engine.createScene(
      message.xy.length / 4,
      message.links.length / 2,
      message.xy,
      message.links,
      message.config,
      message.alpha,
      message.alphaMin,
      message.alphaDecay,
      message.alphaTarget,
    );
    engineNodeCount = nodeCount;
    self.postMessage({ type: "ready" } satisfies WorkerSimulationMessage);
    return;
  }
  if (!engine) {
    return;
  }
  switch (message.type) {
    case "config": {
      engine.applyConfig(message.config);
      break;
    }
    case "alpha": {
      engine.alpha(message.value);
      break;
    }
    case "alphaMin": {
      engine.alphaMin(message.value);
      break;
    }
    case "alphaDecay": {
      engine.alphaDecay(message.value);
      break;
    }
    case "alphaTarget": {
      engine.alphaTarget(message.value);
      break;
    }
    case "restart": {
      scheduler.startTicker();
      break;
    }
    case "stop": {
      scheduler.stopTicker();
      scheduler.resetTicker();
      break;
    }
    case "pin": {
      engine.pin(message.index, message.x, message.y);
      break;
    }
    case "unpin": {
      engine.unpin(message.index);
      break;
    }
    case "precompute": {
      const startTime = performance.now();
      let ticks = 0;
      while (performance.now() - startTime < message.maxTimeMs && ticks < message.maxTicks) {
        engine.tick(1);
        ticks++;
        if (engine.alpha() <= engine.alphaMin()) break;
      }
      await emitPositions("precomputed", generation);
      break;
    }
    default: {
      break;
    }
  }
}

async function emitPositions(type: "tick" | "end" | "precomputed", gen: number, tickMs?: number) {
  if (!engine) {
    return;
  }
  scheduler.stopTicker();
  if (emitPending) {
    deferredEmit = { type, tickMs, gen };
    return;
  }
  emitPending = true;
  try {
    await sendState(type, gen, tickMs);
  } finally {
    emitPending = false;
    if (deferredEmit) {
      const deferred = deferredEmit;
      deferredEmit = undefined;
      await emitPositions(deferred.type, deferred.gen, deferred.tickMs);
    }
  }
}

async function sendState(type: "tick" | "end" | "precomputed", gen: number, tickMs?: number) {
  if (!engine) {
    return;
  }
  const nodeCount = engineNodeCount;
  const buffer = await takeBuffer(nodeCount);
  if (gen !== generation) {
    if (buffer.length === engineNodeCount * 2) {
      spareBuffer = buffer;
    }
    return;
  }
  engine.readXY(buffer);
  const message: WorkerSimulationMessage = {
    type,
    generation,
    xy: buffer,
    alpha: engine.alpha(),
    tickMs,
  };
  self.postMessage(message, { transfer: [buffer.buffer] });
  if (type == "tick") {
    scheduler.startTicker();
  }
}
