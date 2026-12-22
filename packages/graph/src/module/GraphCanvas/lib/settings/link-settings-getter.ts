import type { GraphCanvas } from "../../GraphCanvas";
import { LINK_OPTIONS, LINK_SETTINGS } from "../../constants";
import type {
  GraphLinkSettingsInterface,
  LinkInterface,
  LinkOptionsInterface,
  LinkSettingsInterface,
} from "../../types";
import { fillTargetFromObject } from "../utils/fill-target";

export function linkSettingsGetter<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  settings: LinkSettingsInterface<NodeData, LinkData> | undefined,
  prevSettings?: GraphLinkSettingsInterface<NodeData, LinkData>,
): GraphLinkSettingsInterface<NodeData, LinkData> {
  return { ...(prevSettings ?? LINK_SETTINGS), ...settings };
}

export function linkOptionsGetter<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  this: GraphCanvas<NodeData, LinkData>,
  _link: LinkInterface<NodeData, LinkData>,
  _i: number,
  _links: LinkInterface<NodeData, LinkData>[],
  target: Required<LinkOptionsInterface<NodeData, LinkData>>,
): void {
  fillTargetFromObject(target, LINK_OPTIONS);
  target.drawLink = null;
  target.drawExtraLink = null;
}
