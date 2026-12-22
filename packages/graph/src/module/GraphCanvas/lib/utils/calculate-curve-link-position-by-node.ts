import type { NodeInterface } from "../../types";
import { type Point, getLinkPointByNode } from "./calculate-link-position-by-node";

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

const point: Point = { x: 0, y: 0 };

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
  getLinkPointByNode(sourceNode, xStart, yStart, xControl, yControl, 0, point);
  out.xStart = point.x;
  out.yStart = point.y;
  getLinkPointByNode(
    targetNode,
    xEnd,
    yEnd,
    xControl,
    yControl,
    arrowSize > 0 ? arrowSize * 0.9 : 0,
    point,
  );
  out.xEnd = point.x;
  out.yEnd = point.y;
  getLinkPointByNode(targetNode, xEnd, yEnd, xControl, yControl, 0, point);
  out.xEndArrow = point.x;
  out.yEndArrow = point.y;
  out.xControl = xControl;
  out.yControl = yControl;
  return out;
}
