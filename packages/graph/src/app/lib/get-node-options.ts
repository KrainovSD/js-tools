import type {
  GraphCanvas,
  NodeInterface,
  NodeIterationPropsInterface,
  NodeOptionsInterface,
} from "@/module/GraphCanvas";
import { fillTargetFromObject } from "@/module/GraphCanvas/lib/utils/fill-target";
import { HIGHLIGHT_COLOR, SELECT_COLOR } from "../constants";
import type { LinkData, Node, NodeData } from "../types";
import { getNumberSetting } from "./get-number-setting";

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
    const data = node.data;
    fillTargetFromObject(target, opts);
    target.alpha = data?.alpha ?? opts.alpha ?? target.alpha;
    target.color = data?.color ?? opts.color ?? target.color;
    target.shape = data?.shape ?? opts.shape ?? target.shape;
    target.radius = data?.radius ?? data?.size ?? opts.radius ?? target.radius;
    target.width = data?.width ?? data?.size ?? opts.width ?? target.width;
    target.height = data?.height ?? data?.size ?? opts.height ?? target.height;
    target.borderColor = highlight
      ? HIGHLIGHT_COLOR
      : selected
        ? SELECT_COLOR
        : (data?.borderColor ?? opts.borderColor ?? "transparent");
    target.borderWidth =
      highlight || selected ? 0.5 : (data?.borderWidth ?? opts.borderWidth ?? 0.2);
    target.textColor = data?.textColor ?? opts.textColor ?? target.textColor;
    target.textSize = getNumberSetting(data?.textSize, opts.textSize) ?? target.textSize;
    target.textWidth = getNumberSetting(data?.textWidth, opts.textWidth) ?? target.textWidth;
    target.textShiftX = data?.textShiftX ?? opts.textShiftX ?? target.textShiftX;
    target.textShiftY = data?.textShiftY ?? opts.textShiftY ?? target.textShiftY;
    target.labelColor = highlight
      ? HIGHLIGHT_COLOR
      : (data?.labelColor ?? opts.labelColor ?? target.labelColor);
    target.labelSize =
      data?.labelSize ?? opts.labelSize ?? (opts.shape === "text" ? 3.5 : target.labelSize);
    if (target.shape == "text") {
      target.label = data?.label ?? node.name ?? node.id.toString();
      target.text = null;
    } else if (data?.label != undefined) {
      target.label = data.label;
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
