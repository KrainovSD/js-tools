import type { ZoomTransform } from "d3-zoom";
import type { GraphCanvas } from "../GraphCanvas";
import { nodeTextSizeGetter } from "../lib/settings/node-settings-getter";
import { getTextLines } from "./draw-text";

const EMPTY_LINES: string[] = [];

export function updateNodeCacheZoom<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>, prevTransform: ZoomTransform) {
  if (!this.context) {
    return;
  }
  const settings = this.nodeSettings;
  const transform = this.areaTransform;
  const prev = nodeTextSizeGetter(prevTransform, settings);
  const next = nodeTextSizeGetter(transform, settings);
  const prevVisible = prevTransform.k >= settings.textScaleMin;
  const nextVisible = transform.k >= settings.textScaleMin;
  const sizeChanged = next.textSize !== prev.textSize || next.textShiftY !== prev.textShiftY;
  const visibilityChanged = nextVisible !== prevVisible;
  if (!sizeChanged && !visibilityChanged) {
    return;
  }
  for (let i = 0; i < this.nodes.length; i++) {
    const node = this.nodes[i];
    const target = this.nodeOptionsCache[i];
    if (!target) {
      continue;
    }
    if (sizeChanged) {
      target.textSize = next.textSize;
      target.textShiftY = next.textShiftY;
    }
    if (visibilityChanged) {
      if (!nextVisible) {
        target.text = null;
        this.cachedNodeText[i] = EMPTY_LINES;
        continue;
      }
      target.text = node.name ?? node.id.toString();
    }
    if (target.text && (sizeChanged || (visibilityChanged && nextVisible))) {
      node._textFontKey = `${target.textStyle} normal ${target.textWeight} ${target.textSize}px ${target.textFont}`;
      const { lines } = getTextLines({
        context: this.context,
        maxWidth: target.textWidth,
        text: target.text,
        textAlign: target.textAlign,
        textColor: target.textColor,
        textFont: target.textFont,
        textSize: target.textSize,
        textStyle: target.textStyle,
        textWeight: target.textWeight,
      });
      this.cachedNodeText[i] = lines;
    }
  }
}
