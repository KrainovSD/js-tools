import type { GraphCanvas } from "../../GraphCanvas";
import type { LinkInterface, LinkIterationPropsInterface, LinkOptionsInterface } from "../../types";
import { fillTargetFromObject } from "./fill-target";

export function linkIterationExtractor<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  link: LinkInterface<NodeData, LinkData>,
  i: number,
  links: LinkInterface<NodeData, LinkData>[],
  state: GraphCanvas<NodeData, LinkData>,
  option:
    | LinkIterationPropsInterface<
        NodeData,
        LinkData,
        LinkOptionsInterface<NodeData, LinkData> | void,
        LinkOptionsInterface<NodeData, LinkData>
      >
    | LinkOptionsInterface<NodeData, LinkData>
    | undefined,
  optionConstantGetter:
    | LinkIterationPropsInterface<
        NodeData,
        LinkData,
        void,
        Required<LinkOptionsInterface<NodeData, LinkData>>
      >
    | Required<LinkOptionsInterface<NodeData, LinkData>>,
  target: Required<LinkOptionsInterface<NodeData, LinkData>>,
): Required<LinkOptionsInterface<NodeData, LinkData>> {
  if (typeof optionConstantGetter === "function") {
    optionConstantGetter.call(state, link, i, links, target);
  } else {
    fillTargetFromObject(target, optionConstantGetter);
  }
  if (typeof option === "function") {
    const customOptions = option.call(state, link, i, links, target);
    if (customOptions && typeof customOptions === "object" && customOptions !== target) {
      fillTargetFromObject(target, customOptions);
    }
  } else if (option) {
    fillTargetFromObject(target, option);
  }
  return target;
}
