import { isNumber } from "@krainovsd/js-helpers";
import type { RgbStringCache } from "@/lib";
import type { GraphCanvas } from "../GraphCanvas";
import { isNodeVisible, nodeFade, nodeHighlight } from "../lib";
import type { NodeFadeResult, NodeHighlightResult } from "../lib/utils/node-highlight";
import type {
  Area,
  DeferredDraw,
  DrawStylePools,
  NodeDrawBatch,
  NodeDrawStyleGroup,
  NodeDrawStyleGroups,
  NodeInterface,
  NodeTextDrawBatch,
  NodeTextDrawStyleGroups,
  NodeTextDrawStylePools,
} from "../types";

export function getDrawNode<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  nodeBatch: NodeDrawStyleGroups,
  nodeImageBatch: NodeDrawStyleGroups,
  textBatch: NodeTextDrawStyleGroups,
  deferredNodeRender: DeferredDraw[],
  deferredTextRender: DeferredDraw[],
  area: Area,
  nodeItemPool: NodeDrawBatch[],
  textItemPool: NodeTextDrawBatch[],
  nodeStylePools: DrawStylePools<NodeDrawStyleGroup>,
  textStylePools: NodeTextDrawStylePools,
  rgbCache: RgbStringCache,
) {
  const fadingResult: NodeFadeResult = { alpha: 0, color: "", textAlpha: 0, labelAlpha: 0 };
  const highlightResult: NodeHighlightResult = {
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
  const nodeKeyCache = new Map<string, Map<number, Map<string, string>>>();
  return function drawNode(
    this: GraphCanvas<NodeData, LinkData>,
    node: NodeInterface<NodeData>,
    index: number,
  ) {
    if (!this.context || !node.x || !node.y) return;
    if (node.visible != undefined && !node.visible) {
      node._radius = 0;
      node._width = 0;
      node._height = 0;
      return;
    }
    const nodeOptions = this.nodeOptionsCache[index];
    if (!nodeOptions) return;
    if (nodeOptions.nodeDraw && nodeOptions.textDraw) {
      deferredNodeRender.push(() => {
        if (nodeOptions.nodeDraw) {
          nodeOptions.nodeDraw.bind(this)(node, nodeOptions);
        }
      });
      deferredTextRender.push(() => {
        if (nodeOptions.textDraw) {
          nodeOptions.textDraw.bind(this)(node, nodeOptions);
        }
      });
      return;
    }
    let radius = nodeOptions.radius;
    let width = nodeOptions.width;
    let height = nodeOptions.height;
    let alpha = nodeOptions.alpha;
    let color = nodeOptions.color;
    let borderColor = nodeOptions.borderColor;
    let borderWidth = nodeOptions.borderWidth;
    let textAlpha = nodeOptions.textAlpha;
    let textSize = nodeOptions.textSize;
    let textShiftX = nodeOptions.textShiftX;
    let textShiftY = nodeOptions.textShiftY;
    let textWeight = nodeOptions.textWeight;
    let labelSize = nodeOptions.labelSize;
    let labelWeight = nodeOptions.labelWeight;
    let labelAlpha = nodeOptions.labelAlpha;
    let nodeStyleCached = true;
    let nodeFontCached = true;
    /** Highlight */
    if (this.highlightedNeighbors && this.highlightedNode) {
      /** By Node Not Highlight */
      if (!this.highlightedNeighbors.has(node.id) && this.highlightedNode.id != node.id) {
        const fading = nodeFade(
          nodeOptions,
          this.highlightProgress,
          this.highlightSettings.highlightByNodeForNodeFadingMin,
          this.highlightSettings.highlightByNodeForTextFadingMin,
          this.highlightSettings.highlightByNodeForLabelFadingMin,
          this.highlightSettings.highlightByNodeForNodeColorFading,
          rgbCache,
          fadingResult,
        );
        alpha = fading.alpha;
        color = fading.color;
        textAlpha = fading.textAlpha;
        labelAlpha = fading.labelAlpha;
      } else if (
        !this.highlightSettings.highlightByNodeOnlyRoot ||
        (this.highlightSettings.highlightByNodeOnlyRoot && this.highlightedNode.id === node.id)
      ) {
        /** By Node Highlight */
        const highlight = nodeHighlight(
          nodeOptions,
          this.highlightProgress,
          this.highlightSettings.highlightByNodeForNodeColor,
          this.highlightSettings.highlightByNodeForNodeSizingAdditional,
          this.highlightSettings.highlightByNodeForNodeSizingAdditionalCoefficient,
          this.highlightSettings.highlightByNodeForNodeBorderColor,
          this.highlightSettings.highlightByNodeForNodeBorderSizingAdditional,
          this.highlightSettings.highlightByNodeForTextSizingAdditional,
          this.highlightSettings.highlightByNodeForTextShiftXAdditional,
          this.highlightSettings.highlightByNodeForTextShiftYAdditional,
          this.highlightSettings.highlightByNodeForTextWeightAdditional,
          this.highlightSettings.highlightByNodeForLabelSizingAdditional,
          this.highlightSettings.highlightByNodeForLabelWeightAdditional,
          rgbCache,
          highlightResult,
        );
        color = highlight.color;
        borderColor = highlight.borderColor;
        borderWidth = highlight.borderWidth;
        radius = highlight.radiusInitial;
        width = highlight.widthInitial;
        height = highlight.heightInitial;
        textSize = highlight.textSize;
        textShiftX = highlight.textShiftX;
        textShiftY = highlight.textShiftY;
        textWeight = highlight.textWeight;
        labelSize = highlight.labelSize;
        labelWeight = highlight.labelWeight;
      }
    }
    if (this.highlightedNeighbors && this.highlightedLink) {
      /** By Link Not Highlight */
      if (
        !this.highlightedNeighbors.has(node.id) &&
        this.highlightedLink.source !== node &&
        this.highlightedLink.target !== node
      ) {
        const fading = nodeFade(
          nodeOptions,
          this.highlightProgress,
          this.highlightSettings.highlightByLinkForNodeFadingMin,
          this.highlightSettings.highlightByLinkForTextFadingMin,
          this.highlightSettings.highlightByLinkForLabelFadingMin,
          this.highlightSettings.highlightByLinkForNodeColorFading,
          rgbCache,
          fadingResult,
        );
        alpha = fading.alpha;
        color = fading.color;
        textAlpha = fading.textAlpha;
        labelAlpha = fading.labelAlpha;
      } else {
        /** By Link Highlight */

        const highlight = nodeHighlight(
          nodeOptions,
          this.highlightProgress,
          this.highlightSettings.highlightByLinkForNodeColor,
          this.highlightSettings.highlightByLinkForNodeSizingAdditional,
          this.highlightSettings.highlightByLinkForNodeSizingAdditionalCoefficient,
          this.highlightSettings.highlightByLinkForNodeBorderColor,
          this.highlightSettings.highlightByLinkForNodeBorderSizingAdditional,
          this.highlightSettings.highlightByLinkForTextSizingAdditional,
          this.highlightSettings.highlightByLinkForTextShiftXAdditional,
          this.highlightSettings.highlightByLinkForTextShiftYAdditional,
          this.highlightSettings.highlightByLinkForTextWeightAdditional,
          this.highlightSettings.highlightByLinkForLabelSizingAdditional,
          this.highlightSettings.highlightByLinkForLabelWeightAdditional,
          rgbCache,
          highlightResult,
        );
        color = highlight.color;
        borderColor = highlight.borderColor;
        borderWidth = highlight.borderWidth;
        radius = highlight.radiusInitial;
        width = highlight.widthInitial;
        height = highlight.heightInitial;
        textSize = highlight.textSize;
        textShiftX = highlight.textShiftX;
        textShiftY = highlight.textShiftY;
        textWeight = highlight.textWeight;
        labelSize = highlight.labelSize;
        labelWeight = highlight.labelWeight;
      }
    }
    node._radius = radius;
    node._borderWidth = borderWidth;
    node._width = width;
    node._height = height;
    node._borderRadius =
      isNumber(nodeOptions.borderRadius) && nodeOptions.borderRadius > 0
        ? Math.min(nodeOptions.borderRadius, nodeOptions.width / 2, nodeOptions.height / 2)
        : 0;
    node._shape = nodeOptions.shape ?? "circle";
    if (!isNodeVisible(node, area)) {
      node._visible = false;
      return;
    }
    node._visible = true;

    if (
      color !== nodeOptions.color ||
      borderColor !== nodeOptions.borderColor ||
      borderWidth !== nodeOptions.borderWidth
    ) {
      nodeStyleCached = false;
    }
    if (
      labelSize !== nodeOptions.labelSize ||
      labelWeight !== nodeOptions.labelWeight ||
      textSize !== nodeOptions.textSize ||
      textWeight !== nodeOptions.textWeight
    ) {
      nodeFontCached = false;
    }
    const nodeBase =
      nodeStyleCached && node._drawKeyBase
        ? node._drawKeyBase
        : getNodeStyleKey(nodeKeyCache, borderColor, borderWidth, color);
    const shapeBatch = node.image ? nodeImageBatch : nodeBatch;
    let alphaGroups = shapeBatch[nodeBase];
    if (!alphaGroups) {
      alphaGroups = nodeStylePools.maps.pop() ?? new Map();
      shapeBatch[nodeBase] = alphaGroups;
    }
    let nodeGroup = alphaGroups.get(alpha);
    if (!nodeGroup) {
      nodeGroup = nodeStylePools.groups.pop() ?? {
        alpha,
        bcolor: borderColor,
        width,
        color,
        items: [],
      };
      nodeGroup.alpha = alpha;
      nodeGroup.bcolor = borderColor;
      nodeGroup.width = borderWidth;
      nodeGroup.color = color;
      alphaGroups.set(alpha, nodeGroup);
    }
    let image: HTMLImageElement | undefined;
    if (node.image) {
      if (node.image instanceof HTMLImageElement) {
        image = node.image;
      } else {
        const URL = String(node.image);
        let cachedImage = this.cachedImages[URL];
        if (!cachedImage) {
          cachedImage = new Image();
          cachedImage.src = URL;
          this.cachedImages[URL] = cachedImage;
        }
        image = cachedImage;
      }
    }
    const nodeItem = nodeItemPool.pop() ?? {
      shape: nodeOptions.shape,
      x: 0,
      y: 0,
      radius: 0,
      width: 0,
      height: 0,
      image: undefined,
    };
    nodeItem.shape = nodeOptions.shape;
    nodeItem.x = node.x;
    nodeItem.y = node.y;
    nodeItem.radius = nodeOptions.shape === "square" ? (node._borderRadius ?? 0) : radius;
    nodeItem.width = width;
    nodeItem.height = height;
    nodeItem.image = image;
    nodeGroup.items.push(nodeItem);
    const labelLines = this.cachedNodeLabel[index];
    if (labelLines && labelLines.length > 0) {
      const lineStep = labelSize + nodeOptions.labelGap;
      let y = node.y + labelSize / 3;
      if (nodeOptions.shape == "text") {
        y = node.y + labelSize / 4 - ((labelLines.length - 1) * lineStep) / 2;
      }
      const font = nodeFontCached
        ? (node._labelFontKey ??
          `${nodeOptions.labelStyle} normal ${labelWeight} ${labelSize}px ${nodeOptions.labelFont}`)
        : `${nodeOptions.labelStyle} normal ${labelWeight} ${labelSize}px ${nodeOptions.labelFont}`;
      textBatch[font] ??= textStylePools.records.pop() ?? {};
      const fontBatch = textBatch[font];
      const labelBase =
        node._labelTextKeyBase ?? `${nodeOptions.labelAlign}|${nodeOptions.labelColor}`;
      let labelGroups = fontBatch[labelBase];
      if (!labelGroups) {
        labelGroups = textStylePools.maps.pop() ?? new Map();
        fontBatch[labelBase] = labelGroups;
      }
      let textGroup = labelGroups.get(labelAlpha);
      if (!textGroup) {
        textGroup = textStylePools.groups.pop() ?? {
          alpha: labelAlpha,
          align: "",
          color: "",
          items: [],
        };
        textGroup.alpha = labelAlpha;
        textGroup.align = nodeOptions.labelAlign;
        textGroup.color = nodeOptions.labelColor;
        labelGroups.set(labelAlpha, textGroup);
      }
      for (let i = 0; i < labelLines.length; i++) {
        const line = labelLines[i];
        const textItem = textItemPool.pop() ?? { text: "", x: 0, y: 0 };
        textItem.text = line;
        textItem.x = node.x;
        textItem.y = y + i * lineStep;
        textGroup.items.push(textItem);
      }
    }
    if (nodeOptions.nodeExtraDraw) {
      deferredNodeRender.push(() => {
        nodeOptions?.nodeExtraDraw?.bind?.(this)?.(node, {
          ...nodeOptions,
          radius,
          alpha,
          color,
          textAlpha,
          textSize,
          textShiftX,
          textShiftY,
          textWeight,
        });
      });
    }
    const textLines = this.cachedNodeText[index];
    if (textLines && textLines.length > 0) {
      if (nodeOptions.textDraw) {
        deferredTextRender.push(() => {
          nodeOptions?.textDraw?.bind?.(this)?.(node, {
            ...nodeOptions,
            radius,
            alpha,
            color,
            textAlpha,
            textSize,
            textShiftX,
            textShiftY,
            textWeight,
          });
        });
      }
      let y = node.y + textShiftY;
      if (nodeOptions.shape === "circle") {
        y += radius;
      }
      if (nodeOptions.shape === "square" || nodeOptions.shape === "text") {
        y += height / 2;
      }
      const font = nodeFontCached
        ? (node._textFontKey ??
          `${nodeOptions.textStyle} normal ${textWeight} ${textSize}px ${nodeOptions.textFont}`)
        : `${nodeOptions.textStyle} normal ${textWeight} ${textSize}px ${nodeOptions.textFont}`;
      textBatch[font] ??= textStylePools.records.pop() ?? {};
      const fontBatch = textBatch[font];
      const textBase = node._textTextKeyBase ?? `${nodeOptions.textAlign}|${nodeOptions.textColor}`;
      let textGroups = fontBatch[textBase];
      if (!textGroups) {
        textGroups = textStylePools.maps.pop() ?? new Map();
        fontBatch[textBase] = textGroups;
      }
      let textGroup = textGroups.get(textAlpha);
      if (!textGroup) {
        textGroup = textStylePools.groups.pop() ?? {
          alpha: textAlpha,
          align: "",
          color: "",
          items: [],
        };
        textGroup.alpha = textAlpha;
        textGroup.align = nodeOptions.textAlign;
        textGroup.color = nodeOptions.textColor;
        textGroups.set(textAlpha, textGroup);
      }
      for (let i = 0; i < textLines.length; i++) {
        const line = textLines[i];
        const textItem = textItemPool.pop() ?? { text: "", x: 0, y: 0 };
        textItem.text = line;
        textItem.x = node.x + textShiftX;
        textItem.y = y + i * textSize + i * nodeOptions.textGap;
        textGroup.items.push(textItem);
      }
      if (nodeOptions.textExtraDraw) {
        deferredTextRender.push(() => {
          nodeOptions?.textExtraDraw?.bind?.(this)?.(node, {
            ...nodeOptions,
            radius,
            alpha,
            color,
            textAlpha,
            textSize,
            textShiftX,
            textShiftY,
            textWeight,
          });
        });
      }
    }
  };
}

function getNodeStyleKey(
  cache: Map<string, Map<number, Map<string, string>>>,
  borderColor: string,
  borderWidth: number,
  color: string,
): string {
  let byWidth = cache.get(borderColor);
  if (!byWidth) {
    byWidth = new Map();
    cache.set(borderColor, byWidth);
  }
  let byColor = byWidth.get(borderWidth);
  if (!byColor) {
    byColor = new Map();
    byWidth.set(borderWidth, byColor);
  }
  let key = byColor.get(color);
  if (!key) {
    key = `${borderColor}|${borderWidth}|${color}`;
    byColor.set(color, key);
  }
  return key;
}
