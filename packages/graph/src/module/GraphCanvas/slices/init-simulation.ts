import { getDrawTime, resetDrawTime } from "@/lib";
import type { GraphCanvas } from "../GraphCanvas";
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
    const onTick = () => {
      this._batchesDirty = true;
      this._nodeIndexDirty = true;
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
      if (this.graphSettings.showDrawTime) {
        getDrawTime();
        // eslint-disable-next-line no-console
        console.log(`nodes: ${this.nodes.length} | links: ${this.links.length}`);
        resetDrawTime();
      }
    };
    this.simulation = createSimulation({
      workerFactory: this.forceSettings.simulationWorkerFactory,
      nodes: this.nodes,
      links: this.links,
      idGetter: this.nodeSettings.idGetter.bind(this),
      config: resolveForceConfig(this.forceSettings, this.nodes, this.links, this.nodeOptionsCache),
      onTick,
      onEnd,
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
    onTick: () => void;
    onEnd: () => void;
  },
): GraphSimulation<NodeData, LinkData> {
  if (args.workerFactory) {
    try {
      const workerSimulation = new WorkerSimulation<NodeData, LinkData>(args.workerFactory());
      workerSimulation.on("tick", args.onTick);
      workerSimulation.on("end", args.onEnd);
      workerSimulation.init(args);
      return workerSimulation;
    } catch (error) {
      console.warn("[graph] failed to start worker simulation, fallback to main thread", error);
    }
  }
  const mainSimulation = new MainSimulation<NodeData, LinkData>();
  mainSimulation.on("tick", args.onTick);
  mainSimulation.on("end", args.onEnd);
  mainSimulation.init(args);
  return mainSimulation;
}
