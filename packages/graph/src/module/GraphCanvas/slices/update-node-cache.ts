import type { GraphCanvas } from "../GraphCanvas";
import {
  nodeIterationExtractor,
  nodeOptionsGetter,
  nodeRadiusGetter,
  nodeSizeGetter,
} from "../lib";
import type { NodeOptionsInterface } from "../types";
import { getTextLines } from "./draw-text";

const EMPTY_LINES: string[] = [];

export function updateNodeCache<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  if (!this.context) return;
  for (let i = 0; i < this.nodes.length; i++) {
    const node = this.nodes[i];
    const cache = this.nodeOptionsCache[i];
    const target =
      this.nodeOptionsPool.pop() ?? ({} as Required<NodeOptionsInterface<NodeData, LinkData>>);
    const nodeOptions = nodeIterationExtractor(
      node,
      i,
      this.nodes,
      this,
      this.nodeSettings.options ?? {},
      nodeOptionsGetter,
      target,
    );
    this.nodeOptionsCache[i] = nodeOptions;
    if (!cache || nodeOptions.shape != cache.shape) {
      nodeIterationExtractor(
        node,
        i,
        this.nodes,
        this,
        this.nodeSettings.options ?? {},
        nodeOptionsGetter,
        target,
      );
    }
    let radius = nodeOptions.radius;
    let width = nodeOptions.width;
    let height = nodeOptions.height;
    let labelSize = nodeOptions.labelSize;
    if (nodeOptions.shape === "circle") {
      radius = nodeRadiusGetter({
        radiusFlexible: this.nodeSettings.nodeRadiusFlexible,
        radiusInitial: nodeOptions.radius,
        radiusIncrementByStep: this.nodeSettings.nodeRadiusIncrementByStep,
        radiusLinkCountForStep: this.nodeSettings.nodeRadiusLinkCountForStep,
        radiusMaxLinearSteps: this.nodeSettings.nodeRadiusMaxLinearSteps,
        radiusLogFactor: this.nodeSettings.nodeRadiusLogFactor,
        radiusLinkCountDividerForLog: this.nodeSettings.nodeRadiusLinkCountDividerForLog,
        linkCount: node.linkCount,
      });
    } else if (nodeOptions.shape === "square") {
      const size = nodeSizeGetter({
        heightInitial: nodeOptions.height,
        widthInitial: nodeOptions.width,
        linkCount: node.linkCount,
        sizeFlexible: this.nodeSettings.nodeSizeFlexible,
        sizeIncrementByStep: this.nodeSettings.nodeSizeIncrementByStep,
        sizeLinkCountForStep: this.nodeSettings.nodeSizeLinkCountForStep,
        sizeMaxLinearSteps: this.nodeSettings.nodeSizeMaxLinearSteps,
        sizeLogFactor: this.nodeSettings.nodeSizeLogFactor,
        sizeLinkCountDividerForLog: this.nodeSettings.nodeSizeLinkCountDividerForLog,
      });
      width = size.width;
      height = size.height;
    } else if (nodeOptions.shape === "text") {
      const size = nodeSizeGetter({
        heightInitial: nodeOptions.height,
        widthInitial: width,
        linkCount: node.linkCount,
        sizeFlexible: this.nodeSettings.nodeSizeFlexible,
        sizeIncrementByStep: this.nodeSettings.nodeSizeIncrementByStep,
        sizeLinkCountForStep: this.nodeSettings.nodeSizeLinkCountForStep,
        sizeMaxLinearSteps: this.nodeSettings.nodeSizeMaxLinearSteps,
        sizeLogFactor: this.nodeSettings.nodeSizeLogFactor,
        sizeLinkCountDividerForLog: this.nodeSettings.nodeSizeLinkCountDividerForLog,
      });
      labelSize *= size.additionalSizeCoefficient;
    }
    nodeOptions.width = node.visible === false ? 0 : width;
    nodeOptions.height = node.visible === false ? 0 : height;
    nodeOptions.radius = node.visible === false ? 0 : radius;
    nodeOptions.labelSize = labelSize;
    if (
      !cache ||
      nodeOptions.borderColor !== cache.borderColor ||
      nodeOptions.borderWidth !== cache.borderWidth ||
      nodeOptions.color !== cache.color
    ) {
      node._drawKeyBase = `${nodeOptions.borderColor}|${nodeOptions.borderWidth}|${nodeOptions.color}`;
    }
    const changedLabelFont =
      !cache ||
      nodeOptions.labelStyle !== cache.labelStyle ||
      nodeOptions.labelWeight !== cache.labelWeight ||
      nodeOptions.labelSize !== cache.labelSize ||
      nodeOptions.labelFont !== cache.labelFont;
    if (changedLabelFont) {
      node._labelFontKey = `${nodeOptions.labelStyle} normal ${nodeOptions.labelWeight} ${nodeOptions.labelSize}px ${nodeOptions.labelFont}`;
    }
    if (
      !cache ||
      nodeOptions.labelAlign !== cache.labelAlign ||
      nodeOptions.labelColor !== cache.labelColor
    ) {
      node._labelTextKeyBase = `${nodeOptions.labelAlign}|${nodeOptions.labelColor}`;
    }
    const labelVisibleChanged =
      nodeOptions.shape === "text" && !!cache && cache.width === 0 && nodeOptions.width !== 0;
    /** label */
    const cachedLabelLines = this.cachedNodeLabel[i];
    if (!nodeOptions.label) {
      this.cachedNodeLabel[i] = EMPTY_LINES;
    } else if (
      !cachedLabelLines ||
      cachedLabelLines.length === 0 ||
      !cache ||
      changedLabelFont ||
      nodeOptions.labelWidth !== cache.labelWidth ||
      nodeOptions.labelGap !== cache.labelGap ||
      nodeOptions.labelXPadding !== cache.labelXPadding ||
      nodeOptions.labelYPadding !== cache.labelYPadding ||
      nodeOptions.shape !== cache.shape ||
      labelVisibleChanged
    ) {
      if (nodeOptions.shape !== "text") {
        const { lines } = getTextLines({
          context: this.context,
          maxWidth: nodeOptions.labelWidth,
          text: nodeOptions.label,
          textAlign: nodeOptions.labelAlign,
          textColor: nodeOptions.labelColor,
          textFont: nodeOptions.labelFont,
          textSize: nodeOptions.labelSize,
          textStyle: nodeOptions.labelStyle,
          textWeight: nodeOptions.labelWeight,
        });
        this.cachedNodeLabel[i] = lines;
      } else {
        const textInfo = getTextLines({
          context: this.context,
          text: nodeOptions.label,
          textAlign: nodeOptions.labelAlign,
          textColor: nodeOptions.labelColor,
          textFont: nodeOptions.labelFont,
          textSize: nodeOptions.labelSize,
          maxWidth: nodeOptions.labelWidth,
          textStyle: nodeOptions.labelStyle,
          textWeight: nodeOptions.labelWeight,
        });
        const lines = textInfo.lines;
        nodeOptions.height =
          lines.length * nodeOptions.labelSize +
          (lines.length - 1) * nodeOptions.labelGap +
          nodeOptions.labelYPadding;
        nodeOptions.width = textInfo.currentMaxSize + nodeOptions.labelXPadding;
        if (node.visible === false) {
          nodeOptions.width = 0;
          nodeOptions.height = 0;
        }
        this.cachedNodeLabel[i] = lines;
      }
    } else if (nodeOptions.shape === "text" && cache.shape === "text") {
      nodeOptions.width = node.visible === false ? 0 : cache.width;
      nodeOptions.height = node.visible === false ? 0 : cache.height;
    }

    /** text */
    const changedTextFont =
      !cache ||
      nodeOptions.textStyle !== cache.textStyle ||
      nodeOptions.textWeight !== cache.textWeight ||
      nodeOptions.textSize !== cache.textSize ||
      nodeOptions.textFont !== cache.textFont;
    if (changedTextFont) {
      node._textFontKey = `${nodeOptions.textStyle} normal ${nodeOptions.textWeight} ${nodeOptions.textSize}px ${nodeOptions.textFont}`;
    }
    if (
      !cache ||
      nodeOptions.textAlign !== cache.textAlign ||
      nodeOptions.textColor !== cache.textColor
    ) {
      node._textTextKeyBase = `${nodeOptions.textAlign}|${nodeOptions.textColor}`;
    }
    const cachedTextLines = this.cachedNodeText[i];
    if (!nodeOptions.text) {
      this.cachedNodeText[i] = EMPTY_LINES;
    } else if (
      !cachedTextLines ||
      cachedTextLines.length === 0 ||
      !cache ||
      changedTextFont ||
      nodeOptions.textWidth !== cache.textWidth
    ) {
      const { lines } = getTextLines({
        context: this.context,
        maxWidth: nodeOptions.textWidth,
        text: nodeOptions.text,
        textAlign: nodeOptions.textAlign,
        textColor: nodeOptions.textColor,
        textFont: nodeOptions.textFont,
        textSize: nodeOptions.textSize,
        textStyle: nodeOptions.textStyle,
        textWeight: nodeOptions.textWeight,
      });
      this.cachedNodeText[i] = lines;
    }
  }
}
