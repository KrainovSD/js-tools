import { colorToRgb, extractRgb, rgbAnimationByProgress } from "@/lib";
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
    /** Highlighted */
    arrowAlpha = 1;
  }

  if (highlightForLinkColor) {
    /** Color */
    const colorRgb = extractRgb(colorToRgb(color));
    const colorRgbHighlight = extractRgb(colorToRgb(highlightForLinkColor));
    if (colorRgb && colorRgbHighlight) {
      const colorFadeAnimation = rgbAnimationByProgress(
        colorRgb,
        colorRgbHighlight,
        highlightProgress,
      );
      color = `rgb(${colorFadeAnimation.r}, ${colorFadeAnimation.g}, ${colorFadeAnimation.b})`;
    }
  }
  if (highlightForArrowColor && arrowVisible) {
    /** Arrow Color */
    const colorRgb = extractRgb(colorToRgb(arrowColor));
    const colorRgbHighlight = extractRgb(colorToRgb(highlightForArrowColor));
    if (colorRgb && colorRgbHighlight) {
      const colorFadeAnimation = rgbAnimationByProgress(
        colorRgb,
        colorRgbHighlight,
        highlightProgress,
      );
      arrowColor = `rgb(${colorFadeAnimation.r}, ${colorFadeAnimation.g}, ${colorFadeAnimation.b})`;
    }
  }
  if (highlightForArrowBorderColor && arrowVisible) {
    /** Arrow Border Color */
    const colorRgb = extractRgb(colorToRgb(arrowBorderColor));
    const colorRgbHighlight = extractRgb(colorToRgb(highlightForArrowBorderColor));
    if (colorRgb && colorRgbHighlight) {
      const colorFadeAnimation = rgbAnimationByProgress(
        colorRgb,
        colorRgbHighlight,
        highlightProgress,
      );
      arrowBorderColor = `rgb(${colorFadeAnimation.r}, ${colorFadeAnimation.g}, ${colorFadeAnimation.b})`;
    }
  }

  const width = animationByProgress(
    linkOptions.width,
    highlightForLinkSizeAdditional,
    highlightProgress,
  );
  if (arrowVisible) {
    arrowSize = animationByProgress(arrowSize, highlightForArrowSizeAdditional, highlightProgress);
    arrowBorderWidth = animationByProgress(
      arrowBorderWidth,
      highlightForArrowBorderSizingAdditional,
      highlightProgress,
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
