import { RGB_ANIMATION_STEPS, quantizeProgress } from "@/lib";
import type { RgbStringCache } from "@/lib";
import type { LinkOptionsInterface } from "../../types";
import { animationByProgress } from "./animation-by-progress";

export type LinkHighlightResult = {
  arrowAlpha: number;
  color: string;
  width: number;
  arrowColor: string;
  arrowSize: number;
  arrowBorderWidth: number;
  arrowBorderColor: string;
};

export type LinkFadeResult = {
  alpha: number;
  arrowAlpha: number;
};

export function linkHighlight<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  linkOptions: Required<LinkOptionsInterface<NodeData, LinkData>>,
  highlightProgress: number,
  arrow: boolean,
  arrowByHighlight: boolean,
  highlightForLinkColor: string | null,
  highlightForLinkSizeAdditional: number,
  highlightForArrowColor: string | null,
  highlightForArrowBorderColor: string | null,
  highlightForArrowSizeAdditional: number,
  highlightForArrowBorderSizingAdditional: number,
  rgbCache: RgbStringCache,
  result?: LinkHighlightResult,
): LinkHighlightResult {
  const arrowVisible = arrow && !arrowByHighlight;
  const out = result ?? {
    arrowAlpha: 0,
    color: "",
    width: 0,
    arrowColor: "",
    arrowSize: 0,
    arrowBorderWidth: 0,
    arrowBorderColor: "",
  };
  let arrowAlpha = arrowByHighlight ? 0 : linkOptions.arrowAlpha;
  let color = linkOptions.color;
  let arrowColor = linkOptions.arrowColor;
  let arrowBorderColor = linkOptions.arrowBorderColor;
  let arrowSize = linkOptions.arrowSize;
  let arrowBorderWidth = linkOptions.arrowBorderWidth;
  if (arrow && arrowByHighlight) {
    arrowAlpha = 1;
  }
  const progress = quantizeProgress(highlightProgress, RGB_ANIMATION_STEPS);
  if (highlightForLinkColor) {
    const animated = rgbCache.animated(color, highlightForLinkColor, progress);
    if (animated) {
      color = animated;
    }
  }
  if (highlightForArrowColor && arrowVisible) {
    const animated = rgbCache.animated(arrowColor, highlightForArrowColor, progress);
    if (animated) {
      arrowColor = animated;
    }
  }
  if (highlightForArrowBorderColor && arrowVisible) {
    const animated = rgbCache.animated(arrowBorderColor, highlightForArrowBorderColor, progress);
    if (animated) {
      arrowBorderColor = animated;
    }
  }
  const width = animationByProgress(linkOptions.width, highlightForLinkSizeAdditional, progress);
  if (arrowVisible) {
    arrowSize = animationByProgress(arrowSize, highlightForArrowSizeAdditional, progress);
    arrowBorderWidth = animationByProgress(
      arrowBorderWidth,
      highlightForArrowBorderSizingAdditional,
      progress,
    );
  }
  out.arrowAlpha = arrowAlpha;
  out.color = color;
  out.width = width;
  out.arrowColor = arrowColor;
  out.arrowSize = arrowSize;
  out.arrowBorderWidth = arrowBorderWidth;
  out.arrowBorderColor = arrowBorderColor;
  return out;
}

export function linkFade<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  linkOptions: Required<LinkOptionsInterface<NodeData, LinkData>>,
  highlightProgress: number,
  arrow: boolean,
  arrowByHighlight: boolean,
  highlightForLinkFadingMin: number,
  highlightForArrowFadingMin: number,
  result?: LinkFadeResult,
): LinkFadeResult {
  const out = result ?? { alpha: 0, arrowAlpha: 0 };
  const alpha = linkOptions.alpha;
  const arrowAlpha = arrowByHighlight ? 0 : linkOptions.arrowAlpha;
  const alphaMin = highlightForLinkFadingMin < alpha ? highlightForLinkFadingMin : alpha;
  out.alpha = animationByProgress(alphaMin, alpha - alphaMin, 1 - highlightProgress);
  if (arrow && !arrowByHighlight) {
    const arrowAlphaMin =
      highlightForArrowFadingMin < arrowAlpha ? highlightForArrowFadingMin : arrowAlpha;
    out.arrowAlpha = animationByProgress(
      arrowAlphaMin,
      arrowAlpha - arrowAlphaMin,
      1 - highlightProgress,
    );
  } else {
    out.arrowAlpha = arrowAlpha;
  }
  return out;
}
