import type { ParallelPlan, ParallelWasmInstance } from "./engine-parallel";

/** Number of parallel compute participants (coordinator is worker 0). */
export const PARALLEL_THREADS = 4;

/** Control block (Shared.ctl, Int32Array[16]) slots. */
export const CTL_TURN = 0;
export const CTL_PHASE = 1;
export const CTL_RUNNING = 2;
export const CTL_ABORT = 3;

const BARRIER_TIMEOUT_MS = 5000;
const WORKER_POLL_MS = 1000;

export type ParallelPhase = "link" | "xy_charge" | "center" | "integrate" | "collide";

export type TickScriptStep = ParallelPhase | "barrier";
export type TickScript = TickScriptStep[];

export type StripeBounds = { start: number; end: number };

/** init payload from the SAB coordinator to a nested compute worker. */
export type SabComputeWorkerInitMessage = {
  type: "init";
  memory: WebAssembly.Memory;
  plan: ParallelPlan;
  sharedPtr: number;
  n: number;
  m: number;
  K: number;
  /** Context pre-allocated by the coordinator (private region slot = workerIndex). */
  ctxPtr: number;
  workerIndex: number;
};

/** Floor stripe bounds identical to C ctx_new: [k*count/K, (k+1)*count/K). */
export function stripeBounds(count: number, k: number, K: number): StripeBounds {
  return {
    start: Math.floor((count * k) / K),
    end: Math.floor((count * (k + 1)) / K),
  };
}

/**
 * Builds the per-tick phase script from shared flags. Every participant derives
 * the same script from the same shared memory, so barrier counts stay in sync.
 * Sub-flags of xy/charge forces are checked inside phase_xy_charge, so the
 * phase is always scheduled while forces are enabled. Phase order mirrors the
 * reference engine.c force_tick: sequential link (coordinator only) →
 * parallel charge → center shift → sequential collide (coordinator only,
 * all collideIterations inside) → integrate.
 */
export function readTickScript(forces: boolean, linkIterations: number): TickScript {
  const script: TickScript = [];
  if (forces) {
    const linkCount = Math.max(0, Math.floor(linkIterations));
    for (let l = 0; l < linkCount; l++) {
      script.push("link", "barrier");
    }
    script.push("xy_charge", "barrier");
  }
  script.push("center", "barrier", "collide", "barrier", "integrate", "barrier");
  return script;
}

export interface ParallelPhaseRunner {
  phaseLink(ctxPtr: number): void;
  phaseXyCharge(ctxPtr: number): void;
  phaseCenter(ctxPtr: number): void;
  phaseIntegrate(ctxPtr: number): void;
  phaseCollide(ctxPtr: number): void;
}

/**
 * Monotonic-phase barrier over Shared.ctl[CTL_PHASE]. Every participant adds 1;
 * the last one notifies all waiters. `expected` advances by `count` per pass,
 * so spurious wakeups and late arrivals at the next barrier are harmless.
 */
export class SabBarrier {
  private expected: number;

  constructor(
    private readonly ctl: Int32Array,
    private readonly count: number,
    baseline = 0,
  ) {
    this.expected = baseline;
  }

  wait(): void {
    const target = this.expected + this.count;
    const arrived = Atomics.add(this.ctl, CTL_PHASE, 1) + 1;
    if (arrived < target) {
      for (;;) {
        if (Atomics.load(this.ctl, CTL_ABORT) !== 0) {
          throw new Error("parallel simulation aborted by another worker");
        }
        const current = Atomics.load(this.ctl, CTL_PHASE);
        if (current >= target) {
          break;
        }
        const result = Atomics.wait(this.ctl, CTL_PHASE, current, BARRIER_TIMEOUT_MS);
        if (result === "timed-out") {
          throw new Error("parallel simulation barrier timeout");
        }
      }
    } else {
      Atomics.notify(this.ctl, CTL_PHASE, Number.POSITIVE_INFINITY);
    }
    this.expected = target;
  }
}

/** Runs one tick's phase script for a single participant. */
export function runSabTickPhases(
  instance: ParallelPhaseRunner,
  ctxPtr: number,
  script: TickScript,
  barrier: SabBarrier,
): void {
  for (const step of script) {
    switch (step) {
      case "link":
        instance.phaseLink(ctxPtr);
        break;
      case "xy_charge":
        instance.phaseXyCharge(ctxPtr);
        break;
      case "center":
        instance.phaseCenter(ctxPtr);
        break;
      case "integrate":
        instance.phaseIntegrate(ctxPtr);
        break;
      case "collide":
        instance.phaseCollide(ctxPtr);
        break;
      case "barrier":
        barrier.wait();
        break;
      default:
        break;
    }
  }
}

/**
 * Compute-worker event loop: parks on the TURN counter and executes the tick
 * script for every turn the coordinator publishes. Exits when RUNNING drops to
 * 0 (polled via the 1s wait timeout) or an error is thrown.
 */
export function runSabWorkerLoop(
  instance: ParallelWasmInstance,
  ctxPtr: number,
  workerIndex: number,
  onError: (error: unknown) => void,
): void {
  const views = instance.views;
  const ctl = views.ctl;
  try {
    const barrier = new SabBarrier(ctl, PARALLEL_THREADS, Atomics.load(ctl, CTL_PHASE));
    let parkedTurn = Atomics.load(ctl, CTL_TURN);
    for (;;) {
      const result = Atomics.wait(ctl, CTL_TURN, parkedTurn, WORKER_POLL_MS);
      if (result === "timed-out") {
        if (Atomics.load(ctl, CTL_RUNNING) === 0) {
          self.close();
          return;
        }
        parkedTurn = Atomics.load(ctl, CTL_TURN);
        continue;
      }
      if (Atomics.load(ctl, CTL_RUNNING) === 0) {
        self.close();
        return;
      }
      parkedTurn = Atomics.load(ctl, CTL_TURN);
      const script = readTickScript(
        instance.readFlag("forces"),
        instance.readInt("linkIterations"),
      );
      runSabTickPhases(instance, ctxPtr, script, barrier);
    }
  } catch (error: unknown) {
    Atomics.store(ctl, CTL_ABORT, 1);
    Atomics.notify(ctl, CTL_PHASE, Number.POSITIVE_INFINITY);
    onError(error);
  }
}
