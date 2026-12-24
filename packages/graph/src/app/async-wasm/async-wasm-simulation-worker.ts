import type { GraphSimulationWorkerEngine } from "@/module/GraphCanvas/lib/simulation/simulation-worker-host";
import { SimulationWorkerHost } from "@/module/GraphCanvas/lib/simulation/simulation-worker-host";
import type {
  ForceConfig,
  SimulationInitMessage,
} from "@/module/GraphCanvas/lib/simulation/simulations.model";
import { AsyncWasmEngine } from "./async-wasm-engine";

class AsyncWasmWorkerSimulationEngine implements GraphSimulationWorkerEngine {
  private engine: AsyncWasmEngine | undefined;

  async init(message: SimulationInitMessage) {
    if (this.engine) {
      this.engine.destroy();
    } else {
      this.engine = new AsyncWasmEngine();
    }
    await this.engine.init(message);
  }

  applyConfig(config: ForceConfig) {
    this.engine?.applyConfig(config);
  }

  tick() {
    this.engine?.tick();
  }

  alpha(): number {
    return this.engine?.alpha() ?? 1;
  }

  alphaMin(): number {
    return this.engine?.alphaMin() ?? 0;
  }

  setAlpha(value: number) {
    this.engine?.setAlpha(value);
  }

  setAlphaMin(value: number) {
    this.engine?.setAlphaMin(value);
  }

  setAlphaDecay(value: number) {
    this.engine?.setAlphaDecay(value);
  }

  setAlphaTarget(value: number) {
    this.engine?.setAlphaTarget(value);
  }

  pin(index: number, x: number, y: number) {
    this.engine?.pin(index, x, y);
  }

  unpin(index: number) {
    this.engine?.unpin(index);
  }

  readXY(buffer: Float64Array) {
    this.engine?.readXY(buffer);
  }
}

export const simulationWorkerHost = new SimulationWorkerHost(new AsyncWasmWorkerSimulationEngine());
