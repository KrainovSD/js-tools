import { forceLink, forceSimulation } from "d3-force";
import type { ForceLink, Simulation } from "d3-force";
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

function takeBuffer(nodeCount: number): Float64Array {
  if (spareBuffer && spareBuffer.length === nodeCount * 2) {
    const buffer = spareBuffer;
    spareBuffer = undefined;
    return buffer;
  }
  return new Float64Array(nodeCount * 2);
}

scope.onmessage = (event: MessageEvent<SimulationMessage>) => {
  const message = event.data;
  if (message.type === "init") {
    const nodeCount = message.xy.length / 2;
    workerNodes = new Array(nodeCount);
    for (let i = 0; i < nodeCount; i++) {
      workerNodes[i] = {
        index: i,
        x: message.xy[i * 2] ?? 0,
        y: message.xy[i * 2 + 1] ?? 0,
        vx: 0,
        vy: 0,
        fx: null,
        fy: null,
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
      .on("tick", () => {
        emitPositions("tick");
      })
      .on("end", () => {
        emitPositions("end");
      })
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
      simulation.restart();
      break;
    }
    case "tick": {
      simulation.tick(1);
      break;
    }
    case "stop": {
      simulation.stop();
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
};

function emitPositions(type: "tick" | "end" | "precomputed") {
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
    xy: buffer,
    alpha: simulation.alpha(),
  };
  scope.postMessage(message, { transfer: [buffer.buffer] });
}
