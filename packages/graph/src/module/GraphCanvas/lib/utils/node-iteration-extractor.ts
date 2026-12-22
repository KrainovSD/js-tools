import type { GraphCanvas } from "../../GraphCanvas";
import type { NodeInterface, NodeIterationPropsInterface, NodeOptionsInterface } from "../../types";
import { fillTargetFromObject } from "./fill-target";

export function nodeIterationExtractor<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  node: NodeInterface<NodeData>,
  i: number,
  nodes: NodeInterface<NodeData>[],
  state: GraphCanvas<NodeData, LinkData>,
  option:
    | NodeIterationPropsInterface<
        NodeData,
        LinkData,
        NodeOptionsInterface<NodeData, LinkData> | void,
        NodeOptionsInterface<NodeData, LinkData>
      >
    | NodeOptionsInterface<NodeData, LinkData>
    | undefined,
  optionConstantGetter:
    | NodeIterationPropsInterface<
        NodeData,
        LinkData,
        void,
        Required<NodeOptionsInterface<NodeData, LinkData>>
      >
    | Required<NodeOptionsInterface<NodeData, LinkData>>,
  target: Required<NodeOptionsInterface<NodeData, LinkData>>,
): Required<NodeOptionsInterface<NodeData, LinkData>> {
  if (typeof optionConstantGetter === "function") {
    optionConstantGetter.call(state, node, i, nodes, target);
  } else {
    fillTargetFromObject(target, optionConstantGetter);
  }

  if (typeof option === "function") {
    const customOptions = option.call(state, node, i, nodes, target);
    if (customOptions && typeof customOptions === "object" && customOptions !== target) {
      fillTargetFromObject(target, customOptions);
    }
  } else if (option) {
    fillTargetFromObject(target, option);
  }

  return target;
}
