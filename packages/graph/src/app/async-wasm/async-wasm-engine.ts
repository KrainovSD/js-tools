import type { GraphSimulationWorkerEngine } from "@/module/GraphCanvas/lib/simulation/simulation-worker-host";
import type {
  ForceConfig,
  SimulationInitMessage,
} from "@/module/GraphCanvas/lib/simulation/simulations.model";
import { type ParallelPlan, ParallelWasmInstance } from "./engine-parallel";
import {
  CTL_ABORT,
  CTL_RUNNING,
  CTL_TURN,
  PARALLEL_THREADS,
  SabBarrier,
  type SabComputeWorkerInitMessage,
  readTickScript,
  runSabTickPhases,
} from "./parallel-shared";

type SabComputeWorkerReady = { type: "ready"; workerIndex: number };
type SabComputeWorkerError = { type: "error"; message: string };
type SabComputeWorkerReply = SabComputeWorkerReady | SabComputeWorkerError;

/**
 * SAB-parallel wasm engine. The host worker owns the shared WebAssembly.Memory
 * and acts as compute participant 0; nested workers 1..K-1 park on the TURN
 * counter and run the same phase script. tick() is synchronous — barriers use
 * Atomics.wait, which is legal inside a dedicated worker.
 */
export class AsyncWasmEngine implements GraphSimulationWorkerEngine {
  private instance: ParallelWasmInstance | undefined;
  private barrier: SabBarrier | undefined;
  private ctxPtr = 0;
  private workers: Worker[] = [];
  private currentAlphaMin = 0;
  private currentAlphaDecay = 0;
  private currentAlphaTarget = 0;
  private centerX = 0;
  private centerY = 0;
  private centerStrength = 0;
  private workerError: string | undefined;

  async init(message: SimulationInitMessage): Promise<void> {
    if (!self.crossOriginIsolated) {
      throw new Error(
        "async-wasm engine requires crossOriginIsolated (COOP/COEP headers); falling back",
      );
    }
    this.destroy();
    const n = message.xy.length / 4;
    const m = message.links.length / 2;
    const K = PARALLEL_THREADS;
    const instance = await ParallelWasmInstance.createCoordinator(n, m, K);
    instance.writeScene(message.xy, message.links);
    instance.applyConfig(message.config);
    instance.setTickParams(Number.isNaN(message.alpha) ? 1 : message.alpha, 0, 0);
    this.currentAlphaMin = message.alphaMin;
    this.currentAlphaDecay = message.alphaDecay;
    this.currentAlphaTarget = message.alphaTarget;
    this.centerX = message.config.centerPosition.x;
    this.centerY = message.config.centerPosition.y;
    this.centerStrength = message.config.centerStrength;
    this.workerError = undefined;
    this.instance = instance;
    /* Contexts for every participant are allocated here, sequentially: the
     * module's static heap pointer lives in the shared linear memory, so
     * parallel ctx_new calls from workers would race. */
    const ctxPtrs: number[] = [];
    for (let k = 0; k < K; k++) {
      ctxPtrs.push(instance.createCtx(k, k));
    }
    this.ctxPtr = ctxPtrs[0] ?? 0;
    this.barrier = new SabBarrier(instance.views.ctl, K, 0);
    try {
      await this.spawnWorkers(instance, K, ctxPtrs);
    } catch (error: unknown) {
      this.destroy();
      throw error;
    }
    Atomics.store(instance.views.ctl, CTL_RUNNING, 1);
  }

  applyConfig(config: ForceConfig): void {
    this.instance?.applyConfig(config);
    this.centerX = config.centerPosition.x;
    this.centerY = config.centerPosition.y;
    this.centerStrength = config.centerStrength;
  }

  tick(): void {
    const instance = this.instance;
    const barrier = this.barrier;
    if (!instance || !barrier) {
      return;
    }
    if (this.workerError !== undefined) {
      throw new Error(`async-wasm compute worker failed: ${this.workerError}`);
    }
    const ctl = instance.views.ctl;
    if (Atomics.load(ctl, CTL_ABORT) !== 0) {
      throw new Error("async-wasm compute worker aborted");
    }
    let alpha = instance.alpha();
    alpha += (this.currentAlphaTarget - alpha) * this.currentAlphaDecay;
    let sx = 0;
    let sy = 0;
    if (instance.readFlag("forces") && instance.readFlag("centerForce")) {
      const x = instance.views.x;
      const y = instance.views.y;
      let sumX = 0;
      let sumY = 0;
      for (let i = 0; i < instance.n; i++) {
        sumX += x[i];
        sumY += y[i];
      }
      sx = (sumX / instance.n - this.centerX) * this.centerStrength;
      sy = (sumY / instance.n - this.centerY) * this.centerStrength;
    }
    instance.setTickParams(alpha, sx, sy);
    Atomics.add(ctl, CTL_TURN, 1);
    Atomics.notify(ctl, CTL_TURN, Number.POSITIVE_INFINITY);
    const script = readTickScript(instance.readFlag("forces"), instance.readInt("linkIterations"));
    runSabTickPhases(instance, this.ctxPtr, script, barrier);
  }

  alpha(): number {
    return this.instance?.alpha() ?? 1;
  }

  alphaMin(): number {
    return this.currentAlphaMin;
  }

  setAlpha(value: number): void {
    this.instance?.setAlpha(value);
  }

  setAlphaMin(value: number): void {
    this.currentAlphaMin = value;
  }

  setAlphaDecay(value: number): void {
    this.currentAlphaDecay = value;
  }

  setAlphaTarget(value: number): void {
    this.currentAlphaTarget = value;
  }

  pin(index: number, x: number, y: number): void {
    const instance = this.instance;
    if (!instance) return;
    instance.views.fx[index] = x;
    instance.views.fy[index] = y;
  }

  unpin(index: number): void {
    const instance = this.instance;
    if (!instance) return;
    instance.views.fx[index] = NaN;
    instance.views.fy[index] = NaN;
  }

  readXY(buffer: Float64Array): void {
    const instance = this.instance;
    if (!instance) return;
    const x = instance.views.x;
    const y = instance.views.y;
    const count = Math.min(instance.n, buffer.length / 2);
    for (let i = 0; i < count; i++) {
      buffer[i * 2] = x[i];
      buffer[i * 2 + 1] = y[i];
    }
  }

  destroy(): void {
    const instance = this.instance;
    if (instance) {
      const ctl = instance.views.ctl;
      Atomics.store(ctl, CTL_RUNNING, 0);
      Atomics.notify(ctl, CTL_TURN, Number.POSITIVE_INFINITY);
    }
    for (const worker of this.workers) {
      worker.terminate();
    }
    this.workers = [];
    this.instance = undefined;
    this.barrier = undefined;
    this.ctxPtr = 0;
  }

  private spawnWorkers(
    instance: ParallelWasmInstance,
    K: number,
    ctxPtrs: number[],
  ): Promise<void> {
    const plan: ParallelPlan = instance.plan;
    return new Promise<void>((resolve, reject) => {
      let pending = K - 1;
      const handleReady = () => {
        pending -= 1;
        if (pending === 0) {
          resolve();
        }
      };
      const handleMessage = (event: MessageEvent<SabComputeWorkerReply>) => {
        const message = event.data;
        if (message.type === "ready") {
          handleReady();
          return;
        }
        this.workerError = message.message;
        reject(new Error(message.message));
      };
      const handleError = (event: ErrorEvent) => {
        this.workerError = event.message;
        reject(new Error(event.message));
      };
      for (let k = 1; k < K; k++) {
        const worker = new Worker(new URL("./wasm-sab-compute-worker", import.meta.url), {
          type: "module",
        });
        this.workers.push(worker);
        worker.onmessage = handleMessage;
        worker.onerror = handleError;
        worker.postMessage({
          type: "init",
          memory: instance.memory,
          plan,
          sharedPtr: instance.sharedPtr,
          n: instance.n,
          m: instance.m,
          K,
          ctxPtr: ctxPtrs[k] ?? 0,
          workerIndex: k,
        } satisfies SabComputeWorkerInitMessage);
      }
    });
  }
}
