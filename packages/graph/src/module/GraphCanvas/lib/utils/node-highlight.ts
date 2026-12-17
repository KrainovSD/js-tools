import { RGB_ANIMATION_STEPS, quantizeProgress } from "@/lib";
import type { RgbStringCache } from "@/lib";
import type { NodeOptionsInterface } from "../../types";
import { animationByProgress } from "./animation-by-progress";

export type NodeHighlightResult = {
  color: string;
  borderColor: string;
  borderWidth: number;
  radiusInitial: number;
  widthInitial: number;
  heightInitial: number;
  textSize: number;
  textShiftX: number;
  textShiftY: number;
  textWeight: number;
  labelSize: number;
  labelWeight: number;
  sizeCoefficient: number;
};

export type NodeFadeResult = {
  alpha: number;
  color: string;
  textAlpha: number;
  labelAlpha: number;
};

export function nodeHighlight<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  nodeOptions: Required<NodeOptionsInterface<NodeData, LinkData>>,
  highlightProgress: number,
  highlightForNodeColor: string | null,
  highlightForNodeSizingAdditional: number,
  highlightForNodeSizingAdditionalCoefficient: number,
  highlightForNodeBorderColor: string | null,
  highlightForNodeBorderSizingAdditional: number,
  highlightForTextSizingAdditional: number,
  highlightForTextShiftXAdditional: number,
  highlightForTextShiftYAdditional: number,
  highlightForTextWeightAdditional: number,
  highlightForLabelSizingAdditional: number,
  highlightForLabelWeightAdditional: number,
  rgbCache: RgbStringCache,
  result?: NodeHighlightResult,
): NodeHighlightResult {
  const out = result ?? {
    color: "",
    borderColor: "",
    borderWidth: 0,
    radiusInitial: 0,
    widthInitial: 0,
    heightInitial: 0,
    textSize: 0,
    textShiftX: 0,
    textShiftY: 0,
    textWeight: 0,
    labelSize: 0,
    labelWeight: 0,
    sizeCoefficient: 1,
  };
  let color = nodeOptions.color;
  let borderColor = nodeOptions.borderColor;
  let borderWidth = nodeOptions.borderWidth;
  let radiusInitial = nodeOptions.radius;
  let widthInitial = nodeOptions.width;
  let heightInitial = nodeOptions.height;
  let textSize = nodeOptions.textSize;
  let textShiftX = nodeOptions.textShiftX;
  let textShiftY = nodeOptions.textShiftY;
  let textWeight = nodeOptions.textWeight;
  let labelSize = nodeOptions.labelSize;
  let labelWeight = nodeOptions.labelWeight;
  let sizeCoefficient = 1;
  const progress = quantizeProgress(highlightProgress, RGB_ANIMATION_STEPS);
  if (highlightForNodeColor) {
    const animated = rgbCache.animated(color, highlightForNodeColor, progress);
    if (animated) {
      color = animated;
    }
  }
  if (nodeOptions.shape === "circle") {
    radiusInitial = animationByProgress(
      radiusInitial,
      highlightForNodeSizingAdditional,
      highlightProgress,
    );
  }
  if (nodeOptions.shape === "square" || nodeOptions.shape === "text") {
    sizeCoefficient = animationByProgress(
      sizeCoefficient,
      highlightForNodeSizingAdditionalCoefficient,
      highlightProgress,
    );
    widthInitial *= sizeCoefficient;
    heightInitial *= sizeCoefficient;
  }
  if (highlightForNodeBorderColor) {
    const animated = rgbCache.animated(borderColor, highlightForNodeBorderColor, progress);
    if (animated) {
      borderColor = animated;
    }
  }
  borderWidth = animationByProgress(borderWidth, highlightForNodeBorderSizingAdditional, progress);
  textSize = animationByProgress(textSize, highlightForTextSizingAdditional, highlightProgress);
  textShiftX = animationByProgress(textShiftX, highlightForTextShiftXAdditional, highlightProgress);
  textShiftY = animationByProgress(textShiftY, highlightForTextShiftYAdditional, highlightProgress);
  textWeight = animationByProgress(textWeight, highlightForTextWeightAdditional, highlightProgress);
  labelSize = animationByProgress(labelSize, highlightForLabelSizingAdditional, highlightProgress);
  labelWeight = animationByProgress(
    labelWeight,
    highlightForLabelWeightAdditional,
    highlightProgress,
  );
  out.color = color;
  out.borderColor = borderColor;
  out.borderWidth = borderWidth;
  out.radiusInitial = radiusInitial;
  out.widthInitial = widthInitial;
  out.heightInitial = heightInitial;
  out.textSize = textSize;
  out.textShiftX = textShiftX;
  out.textShiftY = textShiftY;
  out.textWeight = textWeight;
  out.labelSize = labelSize;
  out.labelWeight = labelWeight;
  out.sizeCoefficient = sizeCoefficient;
  return out;
}

export function nodeFade<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  nodeOptions: Required<NodeOptionsInterface<NodeData, LinkData>>,
  highlightProgress: number,
  highlightForNodeFadingMin: number,
  highlightForTextFadingMin: number,
  highlightForLabelFadingMin: number,
  highlightForNodeColorFading: boolean,
  rgbCache: RgbStringCache,
  result?: NodeFadeResult,
): NodeFadeResult {
  const out = result ?? { alpha: 0, color: "", textAlpha: 0, labelAlpha: 0 };
  let alpha = nodeOptions.alpha;
  let color = nodeOptions.color;
  let textAlpha = nodeOptions.textAlpha;
  let labelAlpha = nodeOptions.labelAlpha;
  const alphaMin = highlightForNodeFadingMin < alpha ? highlightForNodeFadingMin : alpha;
  alpha = animationByProgress(alphaMin, alpha - alphaMin, 1 - highlightProgress);
  const textAlphaMin =
    highlightForTextFadingMin < textAlpha ? highlightForTextFadingMin : textAlpha;
  textAlpha = animationByProgress(textAlphaMin, textAlpha - textAlphaMin, 1 - highlightProgress);
  const labelAlphaMin =
    highlightForLabelFadingMin < labelAlpha ? highlightForLabelFadingMin : labelAlpha;
  labelAlpha = animationByProgress(
    labelAlphaMin,
    labelAlpha - labelAlphaMin,
    1 - highlightProgress,
  );
  if (highlightForNodeColorFading) {
    const animated = rgbCache.faded(
      color,
      highlightForNodeFadingMin,
      quantizeProgress(highlightProgress, RGB_ANIMATION_STEPS),
    );
    if (animated) {
      color = animated;
      alpha = nodeOptions.alpha;
    }
  }
  out.alpha = alpha;
  out.color = color;
  out.textAlpha = textAlpha;
  out.labelAlpha = labelAlpha;
  return out;
}
