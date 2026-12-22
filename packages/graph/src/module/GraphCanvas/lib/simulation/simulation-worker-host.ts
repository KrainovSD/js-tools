import { SimulationScheduler } from "./simulation-scheduler";
import type {
  ForceConfig,
  SimulationInitMessage,
  SimulationMessage,
  WorkerSimulationMessage,
} from "./simulations.model";

const BUFFER_WAIT_TIMEOUT_MS = 250;

type EmitType = "tick" | "end" | "precomputed";

type DeferredEmit = { type: EmitType; tickMs?: number; gen: number };

export interface GraphSimulationWorkerEngine {
  init(message: SimulationInitMessage): void | Promise<void>;
  applyConfig(config: ForceConfig): void;
  tick(): void | Promise<void>;
  alpha(): number;
  alphaMin(): number;
  setAlpha(value: number): void;
  setAlphaMin(value: number): void;
  setAlphaDecay(value: number): void;
  setAlphaTarget(value: number): void;
  pin(index: number, x: number, y: number): void;
  unpin(index: number): void;
  readXY(buffer: Float64Array): void;
}

export class SimulationWorkerHost {
  private readonly engine: GraphSimulationWorkerEngine;
  private readonly scheduler: SimulationScheduler;
  private spareBuffer: Float64Array | undefined;
  private bufferWait: ((buffer: Float64Array) => void) | undefined;
  private nodeCount = 0;
  private generation = 0;
  private emitPending = false;
  private deferredEmit: DeferredEmit | undefined;
  private inited = false;
  private eventChain: Promise<void> = Promise.resolve();

  constructor(engine: GraphSimulationWorkerEngine, defaultFps = 60) {
    this.engine = engine;
    this.scheduler = new SimulationScheduler(defaultFps, () => void this.runTick());
    self.onmessage = (event: MessageEvent<SimulationMessage>) => {
      this.onMessage(event.data);
    };
  }

  private onMessage(message: SimulationMessage) {
    if (message.type === "return") {
      this.handleReturn(message.xy);
      return;
    }
    this.eventChain = this.eventChain.then(() => this.handleMessage(message));
    this.eventChain.catch((error: unknown) => {
      this.scheduler.stopTicker();
      this.scheduler.resetTicker();
      this.postError(error);
    });
  }

  private async handleMessage(message: SimulationMessage): Promise<void> {
    if (message.type === "init") {
      this.inited = false;
      this.generation = message.generation;
      this.scheduler.maxFps = message.maxFps;
      this.scheduler.stopTicker();
      this.scheduler.resetTicker();
      const nodeCount = message.xy.length / 4;
      if (!this.spareBuffer || this.spareBuffer.length !== nodeCount * 2) {
        this.spareBuffer = new Float64Array(nodeCount * 2);
      }
      this.nodeCount = nodeCount;
      await this.engine.init(message);
      this.inited = true;
      self.postMessage({ type: "ready" } satisfies WorkerSimulationMessage);
      return;
    }
    if (!this.inited) {
      return;
    }
    switch (message.type) {
      case "config": {
        this.engine.applyConfig(message.config);
        break;
      }
      case "alpha": {
        this.engine.setAlpha(message.value);
        break;
      }
      case "alphaMin": {
        this.engine.setAlphaMin(message.value);
        break;
      }
      case "alphaDecay": {
        this.engine.setAlphaDecay(message.value);
        break;
      }
      case "alphaTarget": {
        this.engine.setAlphaTarget(message.value);
        break;
      }
      case "restart": {
        this.scheduler.startTicker();
        break;
      }
      case "stop": {
        this.scheduler.stopTicker();
        this.scheduler.resetTicker();
        break;
      }
      case "pin": {
        this.engine.pin(message.index, message.x, message.y);
        break;
      }
      case "unpin": {
        this.engine.unpin(message.index);
        break;
      }
      case "precompute": {
        const startTime = performance.now();
        let ticks = 0;
        while (performance.now() - startTime < message.maxTimeMs && ticks < message.maxTicks) {
          await this.engine.tick();
          ticks++;
          if (this.engine.alpha() <= this.engine.alphaMin()) break;
        }
        void this.emitPositions("precomputed", this.generation);
        break;
      }
      default: {
        break;
      }
    }
  }

  private async runTick() {
    if (!this.inited) {
      return;
    }
    try {
      const tickStart = performance.now();
      await this.engine.tick();
      const tickMs = performance.now() - tickStart;
      await this.emitPositions("tick", this.generation, tickMs);
      if (this.engine.alpha() < this.engine.alphaMin()) {
        await this.emitPositions("end", this.generation);
      }
    } catch (error) {
      this.scheduler.stopTicker();
      this.scheduler.resetTicker();
      this.postError(error);
    }
  }

  private async emitPositions(type: EmitType, gen: number, tickMs?: number) {
    if (!this.inited) {
      return;
    }
    this.scheduler.stopTicker();
    if (this.emitPending) {
      this.deferredEmit = { type, tickMs, gen };
      return;
    }
    this.emitPending = true;
    try {
      await this.sendState(type, gen, tickMs);
    } finally {
      this.emitPending = false;
      if (this.deferredEmit) {
        const deferred = this.deferredEmit;
        this.deferredEmit = undefined;
        await this.emitPositions(deferred.type, deferred.gen, deferred.tickMs);
      }
    }
  }

  private async sendState(type: EmitType, gen: number, tickMs?: number) {
    if (!this.inited) {
      return;
    }
    const buffer = await this.takeBuffer(this.nodeCount);
    if (gen !== this.generation) {
      if (buffer.length === this.nodeCount * 2) {
        this.spareBuffer = buffer;
      }
      return;
    }
    this.engine.readXY(buffer);
    const message: WorkerSimulationMessage = {
      type,
      generation: this.generation,
      xy: buffer,
      alpha: this.engine.alpha(),
      tickMs,
    };
    self.postMessage(message, { transfer: [buffer.buffer] });
    if (type === "tick") {
      this.scheduler.startTicker();
    }
  }

  private takeBuffer(nodeCount: number): Promise<Float64Array> {
    if (this.spareBuffer) {
      return Promise.resolve(this.resolveBuffer(null, nodeCount * 2));
    }
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        this.bufferWait = undefined;
        resolve(this.resolveBuffer(null, this.nodeCount * 2));
      }, BUFFER_WAIT_TIMEOUT_MS);
      this.bufferWait = (buffer: Float64Array) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        this.bufferWait = undefined;
        resolve(this.resolveBuffer(buffer, this.nodeCount * 2));
      };
    });
  }

  private resolveBuffer(outer: Float64Array | null, cap: number): Float64Array {
    if (!outer || outer.length !== cap) {
      if (this.spareBuffer && this.spareBuffer.length === cap) {
        outer = this.spareBuffer;
        this.spareBuffer = undefined;
      } else {
        outer = new Float64Array(cap);
      }
    }
    return outer;
  }

  private handleReturn(buffer: Float64Array) {
    const wait = this.bufferWait;
    if (wait) {
      wait(buffer);
      return;
    }
    if (buffer.length === this.nodeCount * 2) {
      this.spareBuffer = buffer;
    }
  }

  private postError(error: unknown) {
    self.postMessage({ type: "error", message: String(error) } satisfies WorkerSimulationMessage);
  }
}
