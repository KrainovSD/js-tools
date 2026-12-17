import type { ForceLink, Simulation } from "d3-force";
import { forceLink, forceSimulation } from "d3-force";
import type { LinkInterface, NodeInterface } from "../../types";
import { SimulationScheduler } from "./simulation-scheduler";
import { applyForceConfig } from "./simulations.lib";
import type {
  ForceConfig,
  GraphSimulation,
  SimulationCallbacks,
  SimulationEventCallback,
  SimulationEventType,
  SimulationInitArgs,
} from "./simulations.model";

export class MainSimulation<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
> implements GraphSimulation<NodeData, LinkData>
{
  readonly isWorker = false;

  private readonly simulation: Simulation<
    NodeInterface<NodeData>,
    LinkInterface<NodeData, LinkData>
  >;

  private readonly linkForce: ForceLink<NodeInterface<NodeData>, LinkInterface<NodeData, LinkData>>;

  private readonly callbacks: SimulationCallbacks = {
    tick: [],
    end: [],
    error: [],
  };

  private readonly scheduler = new SimulationScheduler(60, () => this.runTick());

  constructor() {
    this.linkForce = forceLink<NodeInterface<NodeData>, LinkInterface<NodeData, LinkData>>([]);
    this.simulation = forceSimulation<NodeInterface<NodeData>, LinkInterface<NodeData, LinkData>>()
      .force("link", this.linkForce)
      .stop();
  }

  init(args: SimulationInitArgs<NodeData, LinkData>) {
    this.scheduler.stopTicker();
    this.scheduler.maxFps = args.maxFps;
    this.simulation.nodes(args.nodes);
    this.linkForce.links(args.links).id(args.idGetter);
    if (args.alpha != undefined) {
      this.simulation.alpha(args.alpha);
    }
    this.setConfig(args.config);
  }

  setConfig(config: ForceConfig) {
    applyForceConfig(this.simulation, config, this.linkForce);
  }

  alpha(): number;
  alpha(value: number): this;
  alpha(value?: number): number | this {
    if (value === undefined) {
      return this.simulation.alpha();
    }
    this.simulation.alpha(value);
    return this;
  }

  alphaMin(): number;
  alphaMin(value: number): this;
  alphaMin(value?: number): number | this {
    if (value === undefined) {
      return this.simulation.alphaMin();
    }
    this.simulation.alphaMin(value);
    return this;
  }

  alphaDecay(): number;
  alphaDecay(value: number): this;
  alphaDecay(value?: number): number | this {
    if (value === undefined) {
      return this.simulation.alphaDecay();
    }
    this.simulation.alphaDecay(value);
    return this;
  }

  alphaTarget(): number;
  alphaTarget(value: number): this;
  alphaTarget(value?: number): number | this {
    if (value === undefined) {
      return this.simulation.alphaTarget();
    }
    this.simulation.alphaTarget(value);
    return this;
  }

  private runTick() {
    const tickStart = performance.now();
    this.simulation.tick();
    const tickMs = performance.now() - tickStart;
    for (const callback of this.callbacks.tick) {
      callback(tickMs);
    }
    if (this.simulation.alpha() < this.simulation.alphaMin()) {
      for (const callback of this.callbacks.end) {
        callback();
      }
      return;
    }
    this.scheduler.scheduleTick();
  }

  restart(): this {
    this.scheduler.startTicker();
    return this;
  }

  stop(): this {
    this.scheduler.stopTicker();
    return this;
  }

  on<T extends SimulationEventType>(type: T, callback: SimulationEventCallback<T>): this {
    this.callbacks[type].push(callback);
    return this;
  }

  precompute(maxTicks: number, maxTimeMs: number): Promise<number> {
    const startTime = performance.now();
    let ticks = 0;
    while (performance.now() - startTime < maxTimeMs && ticks < maxTicks) {
      this.simulation.tick();
      ticks++;
      if (this.simulation.alpha() <= this.simulation.alphaMin()) break;
    }
    return Promise.resolve(this.simulation.alpha());
  }

  pin(node: NodeInterface<NodeData>, x: number, y: number) {
    node.fx = x;
    node.fy = y;
  }

  unpin(node: NodeInterface<NodeData>) {
    node.fx = null;
    node.fy = null;
  }

  destroy() {
    this.scheduler.stopTicker();
    this.simulation.stop();
  }
}
