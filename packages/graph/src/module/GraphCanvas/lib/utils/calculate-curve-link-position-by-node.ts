import { COMMON_SETTINGS } from "../../constants";
import type { NodeInterface } from "../../types";

export const CURVE_OFFSET_RATIO = 0.12;

export type CurveLinkPosition = {
  xStart: number;
  yStart: number;
  xEnd: number;
  yEnd: number;
  xControl: number;
  yControl: number;
  xEndArrow: number;
  yEndArrow: number;
};

const point = { x: 0, y: 0 };

export function calculateCurveLinkPositionByNode<NodeData extends Record<string, unknown>>(
  xStart: number,
  yStart: number,
  xEnd: number,
  yEnd: number,
  sourceNode: NodeInterface<NodeData>,
  targetNode: NodeInterface<NodeData>,
  groupIndex: number,
  arrowSize: number = 0,
  result?: CurveLinkPosition,
): CurveLinkPosition {
  const sourceRadius =
    (sourceNode._radius ?? COMMON_SETTINGS.nodeRadius) + (sourceNode._borderWidth ?? 0) * 0.5;
  const targetRadius =
    (targetNode._radius ?? COMMON_SETTINGS.nodeRadius) + (targetNode._borderWidth ?? 0) * 0.5;
  const effectiveTargetRadius = targetRadius + arrowSize * 0.9;
  const mx = (xStart + xEnd) * 0.5;
  const my = (yStart + yEnd) * 0.5;
  const dx = xEnd - xStart;
  const dy = yEnd - yStart;
  const lenSq = dx * dx + dy * dy;
  const len = lenSq > 0 ? Math.sqrt(lenSq) : 1;
  const nx = -dy / len;
  const ny = dx / len;
  const offset = CURVE_OFFSET_RATIO * len * groupIndex;
  const xControl = mx + nx * offset;
  const yControl = my + ny * offset;
  const out = result ?? {
    xStart: 0,
    yStart: 0,
    xEnd: 0,
    yEnd: 0,
    xControl: 0,
    yControl: 0,
    xEndArrow: 0,
    yEndArrow: 0,
  };
  adjustPointInto(xStart, yStart, xControl, yControl, sourceRadius, point);
  out.xStart = point.x;
  out.yStart = point.y;
  adjustPointInto(xEnd, yEnd, xControl, yControl, effectiveTargetRadius, point);
  out.xEnd = point.x;
  out.yEnd = point.y;
  adjustPointInto(xEnd, yEnd, xControl, yControl, targetRadius, point);
  out.xEndArrow = point.x;
  out.yEndArrow = point.y;
  out.xControl = xControl;
  out.yControl = yControl;
  return out;
}

function adjustPointInto(
  x: number,
  y: number,
  xControl: number,
  yControl: number,
  radius: number,
  out: { x: number; y: number },
) {
  const dxToControl = xControl - x;
  const dyToControl = yControl - y;
  const distToControl = Math.sqrt(dxToControl * dxToControl + dyToControl * dyToControl) || 1;
  out.x = x + (dxToControl / distToControl) * radius;
  out.y = y + (dyToControl / distToControl) * radius;
}
