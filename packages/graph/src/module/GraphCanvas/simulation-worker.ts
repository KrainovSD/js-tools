import { forceLink, forceSimulation } from "d3-force";
import type { ForceLink, Simulation } from "d3-force";
import { SimulationScheduler } from "./lib/simulation/simulation-scheduler";
import { applyForceConfig } from "./lib/simulation/simulations.lib";
import type {
  SimulationMessage,
  WorkerSimulationMessage,
} from "./lib/simulation/simulations.model";

type WorkerScope = {
  postMessage(message: unknown, options?: { transfer?: Transferable[] }): void;
  onmessage: ((this: WorkerScope, event: MessageEvent<SimulationMessage>) => void) | null;
};

const scope = self as unknown as WorkerScope;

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

let simulation: Simulation<WorkerNode, WorkerLink> | undefined;

let linkForce: ForceLink<WorkerNode, WorkerLink> | undefined;

let workerNodes: WorkerNode[] = [];

let spareBuffer: Float64Array | undefined;

let generation = 0;

const scheduler = new SimulationScheduler(60, runTick);

function runTick() {
  if (!simulation) return;
  try {
    const tickStart = performance.now();
    simulation.tick();
    const tickMs = performance.now() - tickStart;
    emitPositions("tick", tickMs);
    if (simulation.alpha() < simulation.alphaMin()) {
      emitPositions("end");
      return;
    }
    scheduler.scheduleTick();
  } catch (error) {
    scheduler.stopTicker();
    scope.postMessage({ type: "error", message: String(error) } satisfies WorkerSimulationMessage);
  }
}

function takeBuffer(nodeCount: number): Float64Array {
  if (spareBuffer && spareBuffer.length === nodeCount * 2) {
    const buffer = spareBuffer;
    spareBuffer = undefined;
    return buffer;
  }
  return new Float64Array(nodeCount * 2);
}

scope.onmessage = (event: MessageEvent<SimulationMessage>) => {
  try {
    handleMessage(event.data);
  } catch (error) {
    scope.postMessage({ type: "error", message: String(error) } satisfies WorkerSimulationMessage);
  }
};

function handleMessage(message: SimulationMessage) {
  if (message.type === "init") {
    generation = message.generation;
    scheduler.maxFps = message.maxFps;
    scheduler.stopTicker();
    const nodeCount = message.xy.length / 4;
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
    scope.postMessage({ type: "ready" } satisfies WorkerSimulationMessage);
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
      spareBuffer = message.xy;
      break;
    }
    case "precompute": {
      const startTime = performance.now();
      let ticks = 0;
      while (performance.now() - startTime < message.maxTimeMs && ticks < message.maxTicks) {
        simulation.tick(1);
        ticks++;
        if (simulation.alpha() <= simulation.alphaMin()) break;
      }
      emitPositions("precomputed");
      break;
    }
    default: {
      break;
    }
  }
}

function emitPositions(type: "tick" | "end" | "precomputed", tickMs?: number) {
  if (!simulation) {
    return;
  }
  const buffer = takeBuffer(workerNodes.length);
  for (let i = 0; i < workerNodes.length; i++) {
    buffer[i * 2] = workerNodes[i].x;
    buffer[i * 2 + 1] = workerNodes[i].y;
  }
  const message: WorkerSimulationMessage = {
    type,
    generation,
    xy: buffer,
    alpha: simulation.alpha(),
    tickMs,
  };
  scope.postMessage(message, { transfer: [buffer.buffer] });
}
