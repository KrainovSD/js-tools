import { colorToRgb, extractRgb, fadeRgb, rgbAnimationByProgress } from "@/lib";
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

  if (highlightForNodeColor) {
    /** Color */
    const colorRgb = extractRgb(colorToRgb(color));
    const colorRgbHighlight = extractRgb(colorToRgb(highlightForNodeColor));
    if (colorRgb && colorRgbHighlight) {
      const colorFadeAnimation = rgbAnimationByProgress(
        colorRgb,
        colorRgbHighlight,
        highlightProgress,
      );
      color = `rgb(${colorFadeAnimation.r}, ${colorFadeAnimation.g}, ${colorFadeAnimation.b})`;
    }
  }
  if (nodeOptions.shape === "circle") {
    /** Radius */
    radiusInitial = animationByProgress(
      radiusInitial,
      highlightForNodeSizingAdditional,
      highlightProgress,
    );
  }
  if (nodeOptions.shape === "square" || nodeOptions.shape === "text") {
    /** Size */
    sizeCoefficient = animationByProgress(
      sizeCoefficient,
      highlightForNodeSizingAdditionalCoefficient,
      highlightProgress,
    );

    widthInitial *= sizeCoefficient;
    heightInitial *= sizeCoefficient;
  }

  if (highlightForNodeBorderColor) {
    /** Border Color */
    const colorRgb = extractRgb(colorToRgb(borderColor));
    const colorRgbHighlight = extractRgb(colorToRgb(highlightForNodeBorderColor));
    if (colorRgb && colorRgbHighlight) {
      const colorFadeAnimation = rgbAnimationByProgress(
        colorRgb,
        colorRgbHighlight,
        highlightProgress,
      );
      borderColor = `rgb(${colorFadeAnimation.r}, ${colorFadeAnimation.g}, ${colorFadeAnimation.b})`;
    }
  }
  /** Border Width */
  borderWidth = animationByProgress(
    borderWidth,
    highlightForNodeBorderSizingAdditional,
    highlightProgress,
  );

  /** Text Size */
  textSize = animationByProgress(textSize, highlightForTextSizingAdditional, highlightProgress);
  /** Text Shift X */
  textShiftX = animationByProgress(textShiftX, highlightForTextShiftXAdditional, highlightProgress);
  /** Text Shift Y */
  textShiftY = animationByProgress(textShiftY, highlightForTextShiftYAdditional, highlightProgress);
  /** Text Weight */
  textWeight = animationByProgress(textWeight, highlightForTextWeightAdditional, highlightProgress);

  /** Label Size */
  labelSize = animationByProgress(labelSize, highlightForLabelSizingAdditional, highlightProgress);
  /** Label Weight */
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
  result?: NodeFadeResult,
): NodeFadeResult {
  const out = result ?? { alpha: 0, color: "", textAlpha: 0, labelAlpha: 0 };
  let alpha = nodeOptions.alpha;
  let color = nodeOptions.color;
  let textAlpha = nodeOptions.textAlpha;
  let labelAlpha = nodeOptions.labelAlpha;

  /** Alpha */
  const alphaMin = highlightForNodeFadingMin < alpha ? highlightForNodeFadingMin : alpha;
  alpha = animationByProgress(alphaMin, alpha - alphaMin, 1 - highlightProgress);
  /** Text Alpha */
  const textAlphaMin =
    highlightForTextFadingMin < textAlpha ? highlightForTextFadingMin : textAlpha;
  textAlpha = animationByProgress(textAlphaMin, textAlpha - textAlphaMin, 1 - highlightProgress);
  /** Label Alpha */
  const labelAlphaMin =
    highlightForLabelFadingMin < labelAlpha ? highlightForLabelFadingMin : labelAlpha;
  labelAlpha = animationByProgress(
    labelAlphaMin,
    labelAlpha - labelAlphaMin,
    1 - highlightProgress,
  );
  if (highlightForNodeColorFading) {
    /** Color Fading */
    const colorRgb = extractRgb(colorToRgb(color));
    if (colorRgb) {
      const colorRgbFade = fadeRgb(colorRgb, highlightForNodeFadingMin);
      const colorFadeAnimation = rgbAnimationByProgress(colorRgb, colorRgbFade, highlightProgress);
      color = `rgb(${colorFadeAnimation.r}, ${colorFadeAnimation.g}, ${colorFadeAnimation.b})`;
      alpha = nodeOptions.alpha;
    }
  }

  out.alpha = alpha;
  out.color = color;
  out.textAlpha = textAlpha;
  out.labelAlpha = labelAlpha;
  return out;
}
