import { forceLink, forceSimulation } from "d3-force";
import type { ForceLink, Simulation } from "d3-force";
import { SimulationScheduler } from "./lib/simulation/simulation-scheduler";
import { applyForceConfig } from "./lib/simulation/simulations.lib";
import type {
  SimulationMessage,
  WorkerSimulationMessage,
} from "./lib/simulation/simulations.model";

type WorkerNode = {
  index: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
};

type WorkerLink = {
  index: number;
  source: number | WorkerNode;
  target: number | WorkerNode;
};

const BUFFER_WAIT_TIMEOUT_MS = 250;

let simulation: Simulation<WorkerNode, WorkerLink> | undefined;

let linkForce: ForceLink<WorkerNode, WorkerLink> | undefined;

let workerNodes: WorkerNode[] = [];

let spareBuffer: Float64Array | undefined;

let bufferWait: ((buffer: Float64Array) => void) | undefined;

let generation = 0;

let emitPending = false;

let deferredEmit:
  | { type: "tick" | "end" | "precomputed"; tickMs?: number; gen: number }
  | undefined;

const scheduler = new SimulationScheduler(60, () => void runTick());

async function runTick() {
  if (!simulation) {
    return;
  }
  try {
    const tickStart = performance.now();
    simulation.tick();
    const tickMs = performance.now() - tickStart;
    await emitPositions("tick", generation, tickMs);
    if (simulation.alpha() < simulation.alphaMin()) {
      await emitPositions("end", generation);
    }
  } catch (error) {
    scheduler.stopTicker();
    scheduler.resetTicker();
    self.postMessage({ type: "error", message: String(error) } satisfies WorkerSimulationMessage);
  }
}

function currentAlpha(): number {
  return simulation?.alpha() ?? 1;
}

function currentAlphaMin(): number {
  return simulation?.alphaMin() ?? 0;
}

function takeBuffer(nodeCount: number): Promise<Float64Array> {
  if (spareBuffer) {
    return Promise.resolve(resolveBuffer(null, nodeCount * 2));
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      bufferWait = undefined;
      resolve(resolveBuffer(null, workerNodes.length * 2));
    }, BUFFER_WAIT_TIMEOUT_MS);
    bufferWait = (buffer: Float64Array) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      bufferWait = undefined;
      resolve(resolveBuffer(buffer, workerNodes.length * 2));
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

self.onmessage = (event: MessageEvent<SimulationMessage>) => {
  try {
    handleMessage(event.data);
  } catch (error) {
    self.postMessage({ type: "error", message: String(error) } satisfies WorkerSimulationMessage);
  }
};

function handleMessage(message: SimulationMessage) {
  if (message.type === "init") {
    generation = message.generation;
    scheduler.maxFps = message.maxFps;
    scheduler.stopTicker();
    scheduler.resetTicker();
    const nodeCount = message.xy.length / 4;
    if (!spareBuffer || spareBuffer.length !== nodeCount * 2) {
      spareBuffer = new Float64Array(nodeCount * 2);
    }
    workerNodes = new Array(nodeCount);
    for (let i = 0; i < nodeCount; i++) {
      const rawFx = message.xy[i * 4 + 2];
      const rawFy = message.xy[i * 4 + 3];
      workerNodes[i] = {
        index: i,
        x: message.xy[i * 4] ?? 0,
        y: message.xy[i * 4 + 1] ?? 0,
        vx: 0,
        vy: 0,
        fx: rawFx == undefined || Number.isNaN(rawFx) ? null : rawFx,
        fy: rawFy == undefined || Number.isNaN(rawFy) ? null : rawFy,
      };
    }
    const linkCount = message.links.length / 2;
    const workerLinks: WorkerLink[] = new Array(linkCount);
    for (let i = 0; i < linkCount; i++) {
      workerLinks[i] = {
        index: i,
        source: message.links[i * 2] ?? 0,
        target: message.links[i * 2 + 1] ?? 0,
      };
    }
    linkForce = forceLink<WorkerNode, WorkerLink>(workerLinks);
    simulation = forceSimulation<WorkerNode, WorkerLink>(workerNodes)
      .force("link", linkForce)
      .alpha(message.alpha)
      .alphaMin(message.alphaMin)
      .alphaDecay(message.alphaDecay)
      .alphaTarget(message.alphaTarget)
      .stop();
    applyForceConfig(simulation, message.config, linkForce);
    self.postMessage({ type: "ready" } satisfies WorkerSimulationMessage);
    return;
  }
  if (!simulation) {
    return;
  }
  switch (message.type) {
    case "config": {
      applyForceConfig(simulation, message.config, linkForce);
      break;
    }
    case "alpha": {
      simulation.alpha(message.value);
      break;
    }
    case "alphaMin": {
      simulation.alphaMin(message.value);
      break;
    }
    case "alphaDecay": {
      simulation.alphaDecay(message.value);
      break;
    }
    case "alphaTarget": {
      simulation.alphaTarget(message.value);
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
      const node = workerNodes[message.index];
      if (node) {
        node.fx = message.x;
        node.fy = message.y;
      }
      break;
    }
    case "unpin": {
      const node = workerNodes[message.index];
      if (node) {
        node.fx = null;
        node.fy = null;
      }
      break;
    }
    case "return": {
      const buffer = message.xy;
      if (bufferWait) {
        bufferWait(buffer);
        break;
      }
      if (buffer.length === workerNodes.length * 2) {
        spareBuffer = buffer;
      }
      break;
    }
    case "precompute": {
      const startTime = performance.now();
      let ticks = 0;
      while (performance.now() - startTime < message.maxTimeMs && ticks < message.maxTicks) {
        simulation.tick(1);
        ticks++;
        if (currentAlpha() <= currentAlphaMin()) break;
      }
      void emitPositions("precomputed", generation);
      break;
    }
    default: {
      break;
    }
  }
}

async function emitPositions(type: "tick" | "end" | "precomputed", gen: number, tickMs?: number) {
  if (!simulation) {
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
  if (!simulation) {
    return;
  }
  const nodeCount = workerNodes.length;
  const buffer = await takeBuffer(nodeCount);
  if (gen !== generation) {
    if (buffer.length === workerNodes.length * 2) {
      spareBuffer = buffer;
    }
    return;
  }
  for (let i = 0; i < nodeCount; i++) {
    const node = workerNodes[i];
    if (!node) continue;
    buffer[i * 2] = node.x;
    buffer[i * 2 + 1] = node.y;
  }
  const message: WorkerSimulationMessage = {
    type,
    generation,
    xy: buffer,
    alpha: currentAlpha(),
    tickMs,
  };
  self.postMessage(message, { transfer: [buffer.buffer] });
  if (type == "tick") {
    scheduler.startTicker();
  }
}
