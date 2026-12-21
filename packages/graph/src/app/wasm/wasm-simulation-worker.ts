import {
  type GraphSimulationWorkerEngine,
  SimulationWorkerHost,
} from "@/module/GraphCanvas/lib/simulation/simulation-worker-host";
import type {
  ForceConfig,
  SimulationInitMessage,
} from "@/module/GraphCanvas/lib/simulation/simulations.model";
import { WasmEngine } from "./engine-wasm";

const WASM_URL = new URL("./engine.wasm", import.meta.url);

class WasmWorkerSimulationEngine implements GraphSimulationWorkerEngine {
  private engine: WasmEngine | undefined;

  async init(message: SimulationInitMessage) {
    if (!this.engine) {
      const nextEngine = new WasmEngine(WASM_URL);
      await nextEngine.load();
      this.engine = nextEngine;
    } else {
      this.engine.destroy();
    }
    this.engine.createScene(
      message.xy.length / 4,
      message.links.length / 2,
      message.xy,
      message.links,
      message.config,
      message.alpha,
      message.alphaMin,
      message.alphaDecay,
      message.alphaTarget,
    );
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
    this.engine?.alpha(value);
  }

  setAlphaMin(value: number) {
    this.engine?.alphaMin(value);
  }

  setAlphaDecay(value: number) {
    this.engine?.alphaDecay(value);
  }

  setAlphaTarget(value: number) {
    this.engine?.alphaTarget(value);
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

export const simulationWorkerHost = new SimulationWorkerHost(new WasmWorkerSimulationEngine());
