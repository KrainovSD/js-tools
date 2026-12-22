import type { ZoomTransform } from "d3-zoom";
import { colorGetter } from "@/lib";
import type { GraphCanvas } from "../../GraphCanvas";
import { NODE_OPTIONS, NODE_SETTINGS } from "../../constants";
import type {
  GraphNodeSettingsInterface,
  NodeInterface,
  NodeOptionsInterface,
  NodeSettingsInterface,
} from "../../types";
import { fillTargetFromObject } from "../utils/fill-target";

export function nodeSettingsGetter<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  settings: NodeSettingsInterface<NodeData, LinkData> | undefined,
  prevNodeSettings?: GraphNodeSettingsInterface<NodeData, LinkData>,
): GraphNodeSettingsInterface<NodeData, LinkData> {
  const result = {
    ...(prevNodeSettings ?? NODE_SETTINGS),
    idGetter: nodeIdGetter,
    ...settings,
  };
  if (!result.textScaleSteps || result.textScaleSteps.length === 0) {
    const step = (result.textScaleMax - result.textScaleMin) / 9;
    const steps: number[] = [];
    for (let i = 0; i < 10; i++) {
      steps.push(result.textScaleMin + i * step);
    }
    result.textScaleSteps = steps;
  }
  return result as Required<Omit<NodeSettingsInterface<NodeData, LinkData>, "options">> &
    Pick<NodeSettingsInterface<NodeData, LinkData>, "options">;
}

const color = colorGetter();

export function nodeOptionsGetter<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  this: GraphCanvas<NodeData, LinkData>,
  node: NodeInterface<NodeData>,
  index: number,
  _nodes: NodeInterface<NodeData>[],
  target: Required<NodeOptionsInterface<NodeData, LinkData>>,
): void {
  const { textShiftY, textSize } = nodeTextSizeGetter(this.areaTransform, this.nodeSettings);
  const shape = this.nodeOptionsCache[index]?.shape;
  fillTargetFromObject(target, NODE_OPTIONS);
  target.color = color(String(node.group ?? "_DEFAULT"));
  target.text =
    shape === "text" || this.areaTransform.k < this.nodeSettings.textScaleMin
      ? null
      : (node.name ?? node.id.toString());
  target.textShiftY = textShiftY;
  target.textSize = textSize;
  target.label = shape === "text" ? (node.name ?? null) : (node.label ?? null);
  target.nodeDraw = null;
  target.nodeExtraDraw = null;
  target.textDraw = null;
  target.textExtraDraw = null;
}

export function nodeTextSizeGetter<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  transform: ZoomTransform | undefined,
  nodeSettings: GraphNodeSettingsInterface<NodeData, LinkData>,
) {
  let textSize: number = nodeSettings.textSizeMin;
  let textShiftY: number = nodeSettings.textShiftYMin;

  if (transform) {
    let steppedK = Number.NEGATIVE_INFINITY;
    const steps = nodeSettings.textScaleSteps;
    if (steps && steps.length > 0) {
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        if (step <= transform.k && step > steppedK) {
          steppedK = step;
        }
      }
    } else {
      steppedK = transform.k;
    }
    if (steppedK >= nodeSettings.textScaleMax) {
      textSize = nodeSettings.textSizeMax;
      textShiftY = nodeSettings.textShiftYMax;
    } else if (steppedK > nodeSettings.textScaleMin) {
      textSize =
        nodeSettings.textSizeMin +
        ((steppedK - nodeSettings.textScaleMin) *
          (nodeSettings.textSizeMax - nodeSettings.textSizeMin)) /
          (nodeSettings.textScaleMax - nodeSettings.textScaleMin);
      textShiftY =
        nodeSettings.textShiftYMin +
        ((steppedK - nodeSettings.textScaleMin) *
          (nodeSettings.textShiftYMax - nodeSettings.textShiftYMin)) /
          (nodeSettings.textScaleMax - nodeSettings.textScaleMin);
    }
  }

  return { textSize, textShiftY };
}

export type NodeRadiusGetterOptions = {
  linkCount: number | undefined;
  radiusFlexible: boolean;
  radiusInitial: number;
  radiusLinkCountForStep: number;
  radiusIncrementByStep: number;
  radiusMaxLinearSteps: number;
  radiusLogFactor: number;
  radiusLinkCountDividerForLog: number;
};

export function nodeRadiusGetter({
  radiusFlexible,
  linkCount,
  radiusInitial,
  radiusIncrementByStep,
  radiusLinkCountDividerForLog,
  radiusLinkCountForStep,
  radiusLogFactor,
  radiusMaxLinearSteps,
}: NodeRadiusGetterOptions) {
  if (!radiusFlexible || !linkCount) return radiusInitial;
  const steps = linkCount / radiusLinkCountForStep;
  if (steps < radiusMaxLinearSteps) {
    return steps * radiusIncrementByStep + radiusInitial;
  }
  return (
    radiusInitial +
    radiusMaxLinearSteps * radiusIncrementByStep +
    radiusLogFactor * Math.log10(linkCount / radiusLinkCountDividerForLog)
  );
}

export type NodeSizeGetterOptions = {
  linkCount: number | undefined;
  sizeFlexible: boolean;
  widthInitial: number;
  heightInitial: number;
  sizeLinkCountForStep: number;
  sizeIncrementByStep: number;
  sizeMaxLinearSteps: number;
  sizeLogFactor: number;
  sizeLinkCountDividerForLog: number;
};

export function nodeSizeGetter({
  heightInitial,
  linkCount,
  sizeFlexible,
  widthInitial,
  sizeIncrementByStep,
  sizeLinkCountDividerForLog,
  sizeLinkCountForStep,
  sizeLogFactor,
  sizeMaxLinearSteps,
}: NodeSizeGetterOptions) {
  let additionalSizeCoefficient = 1;
  if (sizeFlexible && linkCount != undefined) {
    const steps = linkCount / sizeLinkCountForStep;
    if (steps < sizeMaxLinearSteps) {
      additionalSizeCoefficient += steps * sizeIncrementByStep;
    } else {
      additionalSizeCoefficient +=
        sizeMaxLinearSteps * sizeIncrementByStep +
        sizeLogFactor * Math.log10(linkCount / sizeLinkCountDividerForLog);
    }
  }

  return {
    width: widthInitial * additionalSizeCoefficient,
    height: heightInitial * additionalSizeCoefficient,
    additionalSizeCoefficient,
  };
}

export function nodeIdGetter<NodeData extends Record<string, unknown>>(
  node: NodeInterface<NodeData>,
) {
  return node.id;
}
