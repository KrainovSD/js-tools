import { cloneDeep } from "@krainovsd/js-helpers";
import { type GraphCanvasInterface, prepareGraph } from "@/module/GraphCanvas";
import type { LinkData, NodeData } from "../types";

export function prepareData(
  data: Pick<GraphCanvasInterface<NodeData, LinkData>, "nodes" | "links">,
  label = "+5",
) {
  const links = cloneDeep(data.links);
  const nodes = cloneDeep(data.nodes);

  if (label != undefined) {
    nodes.forEach((node) => {
      node.label = label;
    });
  }

  prepareGraph({
    neighbors: true,
    links,
    nodes,
  });

  return {
    nodes,
    links,
  };
}
