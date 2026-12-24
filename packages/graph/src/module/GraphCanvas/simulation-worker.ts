import { forceLink, forceSimulation } from "d3-force";
import type { ForceLink, Simulation } from "d3-force";
import {
  type GraphSimulationWorkerEngine,
  SimulationWorkerHost,
} from "./lib/simulation/simulation-worker-host";
import { applyForceConfig } from "./lib/simulation/simulations.lib";
import type { ForceConfig, SimulationInitMessage } from "./lib/simulation/simulations.model";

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

const INITIAL_RADIUS = 10;
const INITIAL_ANGLE = Math.PI * (3 - Math.sqrt(5));

class D3WorkerSimulationEngine implements GraphSimulationWorkerEngine {
  private simulation: Simulation<WorkerNode, WorkerLink> | undefined;
  private linkForce: ForceLink<WorkerNode, WorkerLink> | undefined;
  private nodes: WorkerNode[] = [];

  init(message: SimulationInitMessage) {
    const nodeCount = message.xy.length / 4;
    this.nodes = new Array(nodeCount);
    for (let i = 0; i < nodeCount; i++) {
      const rawFx = message.xy[i * 4 + 2];
      const rawFy = message.xy[i * 4 + 3];
      const fx = rawFx == undefined || Number.isNaN(rawFx) ? null : rawFx;
      const fy = rawFy == undefined || Number.isNaN(rawFy) ? null : rawFy;
      let x = message.xy[i * 4] ?? 0;
      let y = message.xy[i * 4 + 1] ?? 0;
      if (fx != undefined) {
        x = fx;
      }
      if (fy != undefined) {
        y = fy;
      }
      if (Number.isNaN(x) || Number.isNaN(y)) {
        const radius = INITIAL_RADIUS * Math.sqrt(0.5 + i);
        const angle = i * INITIAL_ANGLE;
        x = radius * Math.cos(angle);
        y = radius * Math.sin(angle);
      }
      this.nodes[i] = {
        index: i,
        x,
        y,
        vx: 0,
        vy: 0,
        fx,
        fy,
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
    this.linkForce = forceLink<WorkerNode, WorkerLink>(workerLinks);
    this.simulation = forceSimulation<WorkerNode, WorkerLink>(this.nodes)
      .force("link", this.linkForce)
      .alpha(message.alpha)
      .alphaMin(message.alphaMin)
      .alphaDecay(message.alphaDecay)
      .alphaTarget(message.alphaTarget)
      .stop();
    applyForceConfig(this.simulation, message.config, this.linkForce);
  }

  applyConfig(config: ForceConfig) {
    if (this.simulation) {
      applyForceConfig(this.simulation, config, this.linkForce);
    }
  }

  tick() {
    this.simulation?.tick();
  }

  alpha(): number {
    return this.simulation?.alpha() ?? 1;
  }

  alphaMin(): number {
    return this.simulation?.alphaMin() ?? 0;
  }

  setAlpha(value: number) {
    this.simulation?.alpha(value);
  }

  setAlphaMin(value: number) {
    this.simulation?.alphaMin(value);
  }

  setAlphaDecay(value: number) {
    this.simulation?.alphaDecay(value);
  }

  setAlphaTarget(value: number) {
    this.simulation?.alphaTarget(value);
  }

  pin(index: number, x: number, y: number) {
    const node = this.nodes[index];
    if (node) {
      node.fx = x;
      node.fy = y;
    }
  }

  unpin(index: number) {
    const node = this.nodes[index];
    if (node) {
      node.fx = null;
      node.fy = null;
    }
  }

  readXY(buffer: Float64Array) {
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      if (!node) continue;
      buffer[i * 2] = node.x;
      buffer[i * 2 + 1] = node.y;
    }
  }
}

export const simulationWorkerHost = new SimulationWorkerHost(new D3WorkerSimulationEngine());
