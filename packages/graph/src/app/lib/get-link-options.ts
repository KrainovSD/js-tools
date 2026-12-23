import type {
  GraphCanvas,
  LinkIterationPropsInterface,
  LinkOptionsInterface,
} from "@/module/GraphCanvas";
import { fillTargetFromObject } from "@/module/GraphCanvas/lib/utils/fill-target";
import type { LinkData, NodeData } from "../types";
import { getNumberSetting } from "./get-number-setting";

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
    link,
    _index,
    _links,
    target,
  ) {
    fillTargetFromObject(target, opts);
    const data = link.data;
    target.alpha = data?.alpha ?? opts.alpha ?? target.alpha;
    target.color = data?.color ?? opts.color ?? target.color;
    target.width = getNumberSetting(data?.width, opts.width) ?? target.width;
    target.arrowAlpha = data?.arrowAlpha ?? opts.arrowAlpha ?? target.arrowAlpha;
    target.arrowColor = data?.arrowColor ?? data?.color ?? opts.arrowColor ?? target.arrowColor;
    target.arrowSize = getNumberSetting(data?.arrowSize, opts.arrowSize) ?? target.arrowSize;
    target.arrowBorderColor =
      data?.arrowBorderColor ?? data?.color ?? opts.arrowBorderColor ?? target.arrowBorderColor;
    target.arrowBorderWidth =
      getNumberSetting(data?.arrowBorderWidth, opts.arrowBorderWidth) ?? target.arrowBorderWidth;
    target.particleAlpha = data?.particleAlpha ?? opts.particleAlpha ?? target.particleAlpha;
    target.particleColor =
      data?.particleColor ?? data?.color ?? opts.particleColor ?? target.particleColor;
    target.particleRadius =
      getNumberSetting(data?.particleRadius, opts.particleRadius) ?? target.particleRadius;
    target.particleBorderWidth =
      getNumberSetting(data?.particleBorderWidth, opts.particleBorderWidth) ??
      target.particleBorderWidth;
    target.particleBorderColor =
      data?.particleBorderColor ??
      data?.color ??
      opts.particleBorderColor ??
      target.particleBorderColor;
  };
}
