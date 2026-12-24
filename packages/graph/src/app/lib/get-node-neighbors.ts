import { cloneDeep } from "@krainovsd/js-helpers";
import { type GraphCanvasInterface, prepareGraph } from "@/module/GraphCanvas";
import type { LinkData, NodeData } from "../types";

type PrepareDataOptions = {
  clone?: boolean;
  label?: string;
};

export function prepareData(
  data: Pick<GraphCanvasInterface<NodeData, LinkData>, "nodes" | "links">,
  options: PrepareDataOptions = {},
) {
  const { clone = true, label = "+5" } = options;
  const links = clone ? cloneDeep(data.links) : data.links;
  const nodes = clone ? cloneDeep(data.nodes) : data.nodes;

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
