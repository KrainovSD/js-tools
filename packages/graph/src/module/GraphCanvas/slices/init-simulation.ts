import type { GraphCanvas } from "../GraphCanvas";
import { RollingStats } from "../lib";
import { MainSimulation } from "../lib/simulation/main-simulation";
import { resolveForceConfig } from "../lib/simulation/simulations.lib";
import type { GraphSimulation, SimulationInitArgs } from "../lib/simulation/simulations.model";
import { WorkerSimulation } from "../lib/simulation/worker-simulation";
import { initZoom } from "./init-zoom";

export function initSimulation<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  if (!this.simulation) {
    const tickStats = new RollingStats(60);
    let emittedTick = -1;
    const onTick = (tickMs: number) => {
      this._batchesDirty = true;
      this._nodeIndexDirty = true;
      tickStats.push(tickMs);
      const avgTickMs = Math.round(tickStats.avg * 100) / 100;
      if (avgTickMs !== emittedTick) {
        emittedTick = avgTickMs;
        this.listeners.onAvgSimulationChange?.(avgTickMs);
      }
      this.draw();
    };
    const onEnd = () => {
      this.listeners.onSimulationEnd?.call?.(this);
      if (this.area) {
        initZoom.call<
          GraphCanvas<NodeData, LinkData>,
          Parameters<typeof initZoom>,
          ReturnType<typeof initZoom>
        >(this, this.areaTransform);
      }
    };
    const onError = (error: unknown) => {
      console.warn("[graph] simulation failed", error);
      if (!this.forceSettings.simulationWorkerFactory) {
        return;
      }
      this._simulationWorkerFailed = true;
      this.simulation?.destroy();
      this.simulation = undefined;
      initSimulation.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof initSimulation>,
        ReturnType<typeof initSimulation>
      >(this);
      this.restart(1);
    };
    this._simulationFactory = this.forceSettings.simulationWorkerFactory ?? undefined;
    this.simulation = createSimulation({
      workerFactory: this._simulationWorkerFailed
        ? undefined
        : this.forceSettings.simulationWorkerFactory,
      nodes: this.nodes,
      links: this.links,
      idGetter: this.nodeSettings.idGetter.bind(this),
      config: resolveForceConfig(this.forceSettings, this.nodes, this.links, this.nodeOptionsCache),
      maxFps: this.graphSettings.maxFps,
      onTick,
      onEnd,
      onError,
    });
  }
}

export function initSimulationForces<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  this.simulation?.setConfig(
    resolveForceConfig(this.forceSettings, this.nodes, this.links, this.nodeOptionsCache),
  );
}

function createSimulation<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  args: SimulationInitArgs<NodeData, LinkData> & {
    workerFactory?: (() => Worker) | null;
    onTick: (tickMs: number) => void;
    onEnd: () => void;
    onError: (error: unknown) => void;
  },
): GraphSimulation<NodeData, LinkData> {
  if (args.workerFactory) {
    let worker: Worker | undefined;
    try {
      worker = args.workerFactory();
      const workerSimulation = new WorkerSimulation<NodeData, LinkData>(worker);
      workerSimulation.on("tick", args.onTick);
      workerSimulation.on("end", args.onEnd);
      workerSimulation.on("error", args.onError);
      workerSimulation.init(args);
      return workerSimulation;
    } catch (error) {
      worker?.terminate();
      console.warn("[graph] failed to start worker simulation, fallback to main thread", error);
    }
  }
  const mainSimulation = new MainSimulation<NodeData, LinkData>();
  mainSimulation.on("tick", args.onTick);
  mainSimulation.on("end", args.onEnd);
  mainSimulation.init(args);
  return mainSimulation;
}
