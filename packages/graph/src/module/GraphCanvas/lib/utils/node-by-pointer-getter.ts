import type { Quadtree } from "d3-quadtree";
import type { NodeInterface } from "../../types";
import { isOverlapsNode } from "./is-overlaps-node";

export type NodeByPointerGetterOptions<NodeData extends Record<string, unknown>> = {
  pointerX: number;
  pointerY: number;
  nodes: NodeInterface<NodeData>[];
  quadtree?: Quadtree<NodeInterface<NodeData>>;
  maxExtent?: number;
};

export function nodeByPointerGetter<NodeData extends Record<string, unknown>>({
  pointerX,
  pointerY,
  nodes,
  quadtree,
  maxExtent,
}: NodeByPointerGetterOptions<NodeData>): NodeInterface<NodeData> | undefined {
  if (quadtree && maxExtent != undefined) {
    let best: NodeInterface<NodeData> | undefined;
    let bestIndex = -1;
    const x0 = pointerX - maxExtent;
    const x1 = pointerX + maxExtent;
    const y0 = pointerY - maxExtent;
    const y1 = pointerY + maxExtent;
    quadtree.visit((quad, qx0, qy0, qx1, qy1) => {
      if (quad.length == undefined && quad.data != undefined) {
        const node = quad.data as NodeInterface<NodeData>;
        if (
          node.index != undefined &&
          node.index > bestIndex &&
          isOverlapsNode(node, pointerX, pointerY, undefined)
        ) {
          best = node;
          bestIndex = node.index;
        }
      }
      return qx0 > x1 || qx1 < x0 || qy0 > y1 || qy1 < y0;
    });
    return best;
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (isOverlapsNode(nodes[i], pointerX, pointerY, undefined)) return nodes[i];
  }
  return undefined;
}
