import { presets } from "@krainovsd/presets/rollup";
import { defineConfig } from "rollup";

const DEV = process.env.NODE_ENV === "development";

export default defineConfig([
  presets.configs.library({
    input: {
      index: "./src/index.ts",
      "simulation-worker": "./src/module/GraphCanvas/simulation-worker.ts",
    },
    cjs: false,
    esm: true,
    singleton: false,
    compress: false,
    sourcemap: true,
    stats: DEV,
    withDeps: DEV,
  }),
  presets.configs.types({ input: "./tmp/index.d.ts", output: "./lib/index.d.ts" }),
  presets.configs.types({
    input: "./tmp/module/GraphCanvas/simulation-worker.d.ts",
    output: "./lib/simulation-worker.d.ts",
  }),
]);
