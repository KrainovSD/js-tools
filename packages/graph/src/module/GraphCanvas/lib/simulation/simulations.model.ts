import type { LinkInterface, NodeInterface, NodeIterationPropsNoThisInterface } from "../../types";

export type SimulationInitArgs<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
> = {
  nodes: NodeInterface<NodeData>[];
  links: LinkInterface<NodeData, LinkData>[];
  idGetter: NodeIterationPropsNoThisInterface<NodeData, string | number>;
  config: ForceConfig;
  alpha?: number;
  maxFps: number;
};

export type SimulationEventType = "tick" | "end" | "error";

export type SimulationEventCallback<T extends SimulationEventType> = T extends "tick"
  ? (tickMs: number) => void
  : T extends "end"
    ? () => void
    : (error: unknown) => void;

export type SimulationCallbacks = { [T in SimulationEventType]: SimulationEventCallback<T>[] };

export interface GraphSimulation<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
> {
  readonly isWorker: boolean;
  init(args: SimulationInitArgs<NodeData, LinkData>): void;
  setConfig(config: ForceConfig): void;
  alpha(): number;
  alpha(value: number): this;
  alphaMin(): number;
  alphaMin(value: number): this;
  alphaDecay(): number;
  alphaDecay(value: number): this;
  alphaTarget(): number;
  alphaTarget(value: number): this;
  restart(): this;
  stop(): this;
  onFramePainted?(): void;
  on<T extends SimulationEventType>(type: T, callback: SimulationEventCallback<T>): this;
  precompute(maxTicks: number, maxTimeMs: number): Promise<number>;
  pin(node: NodeInterface<NodeData>, x: number, y: number): void;
  unpin(node: NodeInterface<NodeData>): void;
  destroy(): void;
}

export type ForceConfigValue = number | Float64Array;

export type ForceConfig = {
  forces: boolean;
  xForce: boolean;
  yForce: boolean;
  chargeForce: boolean;
  centerForce: boolean;
  collideForce: boolean;
  linkForce: boolean;
  linkDistance: ForceConfigValue;
  linkStrength: ForceConfigValue;
  linkIterations: number;
  chargeStrength: ForceConfigValue;
  chargeDistanceMin: number;
  chargeDistanceMax: number;
  chargeTheta: number;
  centerPosition: { x: number; y: number };
  centerStrength: number;
  xPosition: ForceConfigValue;
  xStrength: ForceConfigValue;
  yPosition: ForceConfigValue;
  yStrength: ForceConfigValue;
  collideRadius: Float64Array;
  collideStrength: number;
  collideIterations: number;
};

export type SimulationInitMessage = {
  type: "init";
  generation: number;
  xy: Float64Array;
  links: Uint32Array;
  config: ForceConfig;
  alpha: number;
  alphaMin: number;
  alphaDecay: number;
  alphaTarget: number;
  maxFps: number;
};

export type SimulationConfigMessage = {
  type: "config";
  config: ForceConfig;
};

export type SimulationAlphaMessage = {
  type: "alpha";
  value: number;
};

export type SimulationAlphaTargetMessage = {
  type: "alphaTarget";
  value: number;
};

export type SimulationAlphaDecayMessage = {
  type: "alphaDecay";
  value: number;
};

export type SimulationAlphaMinMessage = {
  type: "alphaMin";
  value: number;
};

export type SimulationRestartMessage = {
  type: "restart";
};

export type SimulationStopMessage = {
  type: "stop";
};

export type SimulationPrecomputeMessage = {
  type: "precompute";
  maxTicks: number;
  maxTimeMs: number;
};

export type SimulationPinMessage = {
  type: "pin";
  index: number;
  x: number;
  y: number;
};

export type SimulationUnpinMessage = {
  type: "unpin";
  index: number;
};

export type SimulationReturnMessage = {
  type: "return";
  xy: Float64Array;
};

export type SimulationMessage =
  | SimulationInitMessage
  | SimulationConfigMessage
  | SimulationAlphaMessage
  | SimulationAlphaMinMessage
  | SimulationAlphaDecayMessage
  | SimulationAlphaTargetMessage
  | SimulationRestartMessage
  | SimulationStopMessage
  | SimulationPrecomputeMessage
  | SimulationPinMessage
  | SimulationUnpinMessage
  | SimulationReturnMessage;

export type WorkerSimulationReadyMessage = {
  type: "ready";
};

export type WorkerSimulationPositionsMessage = {
  type: "tick" | "end" | "precomputed";
  generation: number;
  xy: Float64Array;
  alpha: number;
  tickMs?: number;
};

export type WorkerSimulationErrorMessage = {
  type: "error";
  message: string;
};

export type WorkerSimulationMessage =
  | WorkerSimulationReadyMessage
  | WorkerSimulationPositionsMessage
  | WorkerSimulationErrorMessage;
