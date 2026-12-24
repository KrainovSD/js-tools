import type { LinkInterface, NodeInterface, NodeIterationPropsNoThisInterface } from "../../types";
import type {
  ForceConfig,
  GraphSimulation,
  SimulationCallbacks,
  SimulationEventCallback,
  SimulationEventType,
  SimulationInitArgs,
  SimulationMessage,
  WorkerSimulationMessage,
} from "./simulations.model";

export class WorkerSimulation<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
> implements GraphSimulation<NodeData, LinkData>
{
  readonly isWorker = true;
  private readonly worker: Worker;
  private nodes: NodeInterface<NodeData>[] = [];
  private nodeIndexes = new Map<NodeInterface<NodeData>, number>();
  private nodeCount = 0;
  private alphaValue = 0;
  private alphaMinValue = 0.001;
  private alphaDecayValue = 1 - 0.001 ** (1 / 300);
  private alphaTargetValue = 0;
  private readonly callbacks: SimulationCallbacks = {
    tick: [],
    end: [],
    error: [],
  };
  private precomputeResolve: ((alpha: number) => void) | undefined;
  private heldBuffer: Float64Array | undefined;
  private generation = 0;
  private inited = false;
  private terminated = false;

  constructor(worker: Worker) {
    this.worker = worker;
    this.worker.onmessage = (event: MessageEvent<WorkerSimulationMessage>) => {
      this.onWorkerMessage(event.data);
    };
    this.worker.onerror = (event: ErrorEvent) => {
      console.warn(`[graph] simulation worker failed: ${event.message}`);
      this.handleWorkerFailure(event.message);
    };
  }

  private handleWorkerFailure(error: unknown) {
    if (this.terminated) {
      return;
    }
    this.terminated = true;
    this.heldBuffer = undefined;
    try {
      this.worker.terminate();
    } catch (error) {
      console.warn("[graph] failed to terminate simulation worker", error);
    }
    const resolve = this.precomputeResolve;
    this.precomputeResolve = undefined;
    resolve?.(this.alphaValue);
    for (const callback of this.callbacks.error) {
      callback(error);
    }
  }

  private applyPositions(xy: Float64Array) {
    for (let i = 0; i < this.nodeCount; i++) {
      const node = this.nodes[i];
      if (!node) continue;
      if (node.fx != undefined) {
        continue;
      }
      node.x = xy[i * 2] ?? 0;
      node.y = xy[i * 2 + 1] ?? 0;
    }
  }

  private onWorkerMessage(message: WorkerSimulationMessage) {
    switch (message.type) {
      case "ready": {
        break;
      }
      case "tick": {
        if (message.generation !== this.generation) {
          this.returnBuffer(message.xy);
          break;
        }
        this.applyPositions(message.xy);
        this.alphaValue = message.alpha;
        this.heldBuffer = message.xy;
        if (this.callbacks.tick) {
          for (const callback of this.callbacks.tick) callback(message.tickMs ?? 0);
        }
        break;
      }
      case "end": {
        if (message.generation !== this.generation) {
          this.returnBuffer(message.xy);
          break;
        }
        this.applyPositions(message.xy);
        this.alphaValue = message.alpha;
        this.heldBuffer = message.xy;
        if (this.callbacks.end) {
          for (const callback of this.callbacks.end) callback();
        }
        break;
      }
      case "precomputed": {
        if (message.generation !== this.generation) {
          this.returnBuffer(message.xy);
          break;
        }
        this.applyPositions(message.xy);
        this.alphaValue = message.alpha;
        this.heldBuffer = message.xy;
        const resolve = this.precomputeResolve;
        this.precomputeResolve = undefined;
        resolve?.(message.alpha);
        break;
      }
      case "error": {
        console.warn(`[graph] simulation worker error: ${message.message}`);
        this.handleWorkerFailure(message.message);
        break;
      }
      default: {
        break;
      }
    }
  }

  onFramePainted(): void {
    const buffer = this.heldBuffer;
    if (!buffer) {
      return;
    }
    this.heldBuffer = undefined;
    this.returnBuffer(buffer);
  }

  private returnBuffer(xy: Float64Array) {
    if (this.terminated) return;
    try {
      this.worker.postMessage({ type: "return", xy } satisfies SimulationMessage, [xy.buffer]);
    } catch (error) {
      console.warn("[graph] failed to return simulation buffer", error);
    }
  }

  private post(message: SimulationMessage, transfer?: Transferable[]) {
    if (this.terminated) return;
    try {
      this.worker.postMessage(message, transfer ?? []);
    } catch (error) {
      console.warn("[graph] failed to post to simulation worker", error);
    }
  }

  init(args: SimulationInitArgs<NodeData, LinkData>) {
    const linkPairs = buildLinkPairs(args.nodes, args.links, args.idGetter);
    const xy = this.buildNodeXYFxFy(args.nodes);
    this.nodes = args.nodes;
    this.nodeCount = args.nodes.length;
    this.nodeIndexes.clear();
    for (let i = 0; i < this.nodeCount; i++) {
      const node = args.nodes[i];
      if (!node) continue;
      this.nodeIndexes.set(node, i);
    }
    this.alphaValue = args.alpha ?? 0;
    this.inited = true;
    this.generation += 1;
    this.post(
      {
        type: "init",
        generation: this.generation,
        xy,
        links: linkPairs,
        config: args.config,
        alpha: this.alphaValue,
        alphaMin: this.alphaMinValue,
        alphaDecay: this.alphaDecayValue,
        alphaTarget: this.alphaTargetValue,
        maxFps: args.maxFps,
      },
      [xy.buffer, linkPairs.buffer],
    );
  }

  private buildNodeXYFxFy(nodes: NodeInterface<NodeData>[]): Float64Array {
    const xy = new Float64Array(nodes.length * 4);
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (!node) continue;
      xy[i * 4] = node.x ?? Number.NaN;
      xy[i * 4 + 1] = node.y ?? Number.NaN;
      xy[i * 4 + 2] = node.fx ?? Number.NaN;
      xy[i * 4 + 3] = node.fy ?? Number.NaN;
    }
    return xy;
  }

  setConfig(config: ForceConfig) {
    this.post({ type: "config", config });
  }

  pin(node: NodeInterface<NodeData>, x: number, y: number) {
    node.x = x;
    node.y = y;
    node.fx = x;
    node.fy = y;
    const index = this.nodeIndexes.get(node);
    if (index == undefined) {
      return;
    }
    this.post({ type: "pin", index, x, y });
  }

  unpin(node: NodeInterface<NodeData>) {
    node.fx = null;
    node.fy = null;
    const index = this.nodeIndexes.get(node);
    if (index == undefined) {
      return;
    }
    this.post({ type: "unpin", index });
  }

  precompute(maxTicks: number, maxTimeMs: number): Promise<number> {
    return new Promise<number>((resolve) => {
      this.precomputeResolve?.(this.alphaValue);
      this.precomputeResolve = resolve;
      this.post({ type: "precompute", maxTicks, maxTimeMs });
    });
  }

  destroy() {
    if (this.terminated) {
      return;
    }
    this.terminated = true;
    this.heldBuffer = undefined;
    const resolve = this.precomputeResolve;
    this.precomputeResolve = undefined;
    resolve?.(this.alphaValue);
    try {
      this.worker.terminate();
    } catch (error) {
      console.warn("[graph] failed to terminate simulation worker", error);
    }
  }

  alpha(): number;
  alpha(value: number): this;
  alpha(value?: number): number | this {
    if (value === undefined) {
      return this.alphaValue;
    }
    this.alphaValue = value;
    if (this.inited) {
      this.post({ type: "alpha", value });
    }
    return this;
  }

  alphaMin(): number;
  alphaMin(value: number): this;
  alphaMin(value?: number): number | this {
    if (value === undefined) {
      return this.alphaMinValue;
    }
    this.alphaMinValue = value;
    if (this.inited) {
      this.post({ type: "alphaMin", value });
    }
    return this;
  }

  alphaDecay(): number;
  alphaDecay(value: number): this;
  alphaDecay(value?: number): number | this {
    if (value === undefined) {
      return this.alphaDecayValue;
    }
    this.alphaDecayValue = value;
    if (this.inited) {
      this.post({ type: "alphaDecay", value });
    }
    return this;
  }

  alphaTarget(): number;
  alphaTarget(value: number): this;
  alphaTarget(value?: number): number | this {
    if (value === undefined) {
      return this.alphaTargetValue;
    }
    this.alphaTargetValue = value;
    if (this.inited) {
      this.post({ type: "alphaTarget", value });
    }
    return this;
  }

  restart(): this {
    this.post({ type: "restart" });
    return this;
  }

  stop(): this {
    this.post({ type: "stop" });
    return this;
  }

  on<T extends SimulationEventType>(type: T, callback: SimulationEventCallback<T>): this {
    this.callbacks[type].push(callback);
    return this;
  }
}

function buildLinkPairs<NodeData extends Record<string, unknown>>(
  nodes: NodeInterface<NodeData>[],
  links: LinkInterface<NodeData, Record<string, unknown>>[],
  idGetter: NodeIterationPropsNoThisInterface<NodeData, string | number>,
): Uint32Array {
  const idByNode = new Map<NodeInterface<NodeData>, string | number>();
  const nodeIndexById = new Map<string | number, number>();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node) {
      continue;
    }
    const id = idGetter(node, i, nodes);
    idByNode.set(node, id);
    nodeIndexById.set(id, i);
  }
  const pairs = new Uint32Array(links.length * 2);
  for (let i = 0; i < links.length; i++) {
    const link = links[i];
    if (!link) {
      continue;
    }
    const sourceId =
      typeof link.source === "object" ? idByNode.get(link.source) : (link.source ?? undefined);
    const targetId =
      typeof link.target === "object" ? idByNode.get(link.target) : (link.target ?? undefined);
    const sourceIndex = sourceId == undefined ? undefined : nodeIndexById.get(sourceId);
    const targetIndex = targetId == undefined ? undefined : nodeIndexById.get(targetId);
    if (sourceIndex == undefined || targetIndex == undefined) {
      throw new Error(
        `node not found: ${sourceIndex == undefined ? String(sourceId) : String(targetId)}`,
      );
    }
    pairs[i * 2] = sourceIndex;
    pairs[i * 2 + 1] = targetIndex;
  }
  return pairs;
}
