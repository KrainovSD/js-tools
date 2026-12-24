import { ParallelWasmInstance } from "./engine-parallel";
import { type SabComputeWorkerInitMessage, runSabWorkerLoop } from "./parallel-shared";

self.onmessage = (event: MessageEvent<SabComputeWorkerInitMessage>) => {
  const message = event.data;
  if (message.type !== "init") {
    return;
  }
  void ParallelWasmInstance.attachWorker(
    message.memory,
    message.plan,
    message.sharedPtr,
    message.n,
    message.m,
    message.K,
  ).then((instance) => {
    self.postMessage({ type: "ready", workerIndex: message.workerIndex });
    runSabWorkerLoop(instance, message.ctxPtr, message.workerIndex, (error: unknown) => {
      self.postMessage({ type: "error", message: String(error) });
    });
  });
};
