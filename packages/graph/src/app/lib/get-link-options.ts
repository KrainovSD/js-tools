import type {
  GraphCanvas,
  LinkIterationPropsInterface,
  LinkOptionsInterface,
} from "@/module/GraphCanvas";
import { fillTargetFromObject } from "@/module/GraphCanvas/lib/utils/fill-target";
import type { LinkData, NodeData } from "../types";

export function getLinkOptions(
  opts: Partial<LinkOptionsInterface<NodeData, LinkData>>,
): LinkIterationPropsInterface<
  NodeData,
  LinkData,
  LinkOptionsInterface<NodeData, LinkData> | void,
  LinkOptionsInterface<NodeData, LinkData>
> {
  return function getLinkOptions(
    this: GraphCanvas<NodeData, LinkData>,
    _link,
    _index,
    _links,
    target,
  ) {
    fillTargetFromObject(target, opts);
  };
}
