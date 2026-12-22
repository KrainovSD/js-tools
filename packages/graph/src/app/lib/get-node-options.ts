import type {
  GraphCanvas,
  NodeInterface,
  NodeIterationPropsInterface,
  NodeOptionsInterface,
} from "@/module/GraphCanvas";
import { fillTargetFromObject } from "@/module/GraphCanvas/lib/utils/fill-target";
import { HIGHLIGHT_COLOR, SELECT_COLOR } from "../constants";
import type { LinkData, Node, NodeData } from "../types";

export function getNodeOptions(
  opts: Partial<NodeOptionsInterface<NodeData, LinkData>>,
  selectedNode: Node | null,
  selectedNodes: Node[],
): NodeIterationPropsInterface<
  NodeData,
  LinkData,
  NodeOptionsInterface<NodeData, LinkData> | void,
  NodeOptionsInterface<NodeData, LinkData>
> {
  return function nodeOptions(
    this,
    node,
    _index,
    _nodes,
    target,
  ): NodeOptionsInterface<NodeData, LinkData> | void {
    const highlight = selectedNode?.id === node.id;
    const selected = selectedNodes.includes(node);
    if (node.name === "Cited Works 70") {
      node.visible = false;
    }
    fillTargetFromObject(target, opts);
    target.borderColor = highlight
      ? HIGHLIGHT_COLOR
      : selected
        ? SELECT_COLOR
        : (opts.borderColor ?? "transparent");
    target.borderWidth = highlight || selected ? 0.5 : (opts.borderWidth ?? 0.2);
    target.labelSize = opts.labelSize ?? (opts.shape === "text" ? 3.5 : undefined);
    if (target.shape == "text") {
      target.label = node.name ?? node.id.toString();
      target.text = null;
    }
    // target.nodeExtraDraw = nodeExtraDraw;
    return target;
  };
}

export function nodeExtraDraw(
  this: GraphCanvas<NodeData, LinkData>,
  node: NodeInterface<NodeData>,
) {
  if (!this.context) {
    return;
  }
  this.context.strokeStyle = "aqua";
  this.context.lineWidth = 1;
  this.context.beginPath();
  this.context.arc(node.x ?? 0, node.y ?? 0, (node._radius ?? 5) + 5, 0, 2 * Math.PI);
  this.context.stroke();
}
