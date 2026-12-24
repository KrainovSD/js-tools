import type { ForceConfig } from "@/module/GraphCanvas/lib/simulation/simulations.model";
import type { BenchReport } from "../async-wasm/parallel-bench-worker";
import { infraMock } from "../mock";

export async function runParallelDriftBench(ticks = 500): Promise<void> {
  const nodes = infraMock.nodes;
  const links = infraMock.links;
  const n = nodes.length;
  const m = links.length;
  const indexById = new Map<unknown, number>();
  for (let i = 0; i < n; i++) {
    indexById.set(nodes[i]?.id ?? i, i);
  }
  const xy = new Float64Array(n * 4);
  xy.fill(NaN);
  const pairs = new Uint32Array(m * 2);
  for (let i = 0; i < m; i++) {
    pairs[i * 2] = indexById.get(links[i]?.source ?? 0) ?? 0;
    pairs[i * 2 + 1] = indexById.get(links[i]?.target ?? 0) ?? 0;
  }
  const collideRadius = new Float64Array(n);
  collideRadius.fill(8);
  const config: ForceConfig = {
    forces: true,
    xForce: true,
    yForce: true,
    chargeForce: true,
    centerForce: true,
    collideForce: true,
    linkForce: true,
    linkDistance: 30,
    linkStrength: 1,
    linkIterations: 1,
    chargeStrength: -40,
    chargeDistanceMin: 1,
    chargeDistanceMax: 800,
    chargeTheta: 1.1,
    centerPosition: { x: 0, y: 0 },
    centerStrength: 1,
    xPosition: 0,
    xStrength: 0.1,
    yPosition: 0,
    yStrength: 0.1,
    collideRadius,
    collideStrength: 0.1,
    collideIterations: 1,
  };

  const worker = new Worker(new URL("../async-wasm/parallel-bench-worker", import.meta.url), {
    type: "module",
  });
  try {
    const report = await new Promise<BenchReport>((resolve, reject) => {
      worker.onerror = (event: ErrorEvent) => reject(new Error(event.message));
      worker.onmessage = (event: MessageEvent<BenchReport>) => resolve(event.data);
      worker.postMessage({ type: "run", ticks, warmup: 50, xy, links: pairs, config });
    });
    // eslint-disable-next-line no-console
    console.log(`parallel drift bench: ${ticks} ticks, scene span ${report.span.toFixed(1)}`);
    // eslint-disable-next-line no-console
    console.table(
      report.results.map((result) => ({
        engine: result.name,
        "avg tick, ms": result.ok ? result.avgTickMs.toFixed(2) : "—",
        "max drift, %":
          result.maxDriftPercent === undefined ? "—" : result.maxDriftPercent.toFixed(3),
        pass:
          result.maxDriftPercent === undefined
            ? result.ok
              ? "—"
              : "FAIL"
            : result.maxDriftPercent < 2
              ? "PASS"
              : "FAIL",
        error: result.error ?? "",
      })),
    );
  } finally {
    worker.terminate();
  }
}
