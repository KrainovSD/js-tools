import type { GraphCanvas } from "../GraphCanvas";
import { extractLinkPointIds, linkIterationExtractor, linkOptionsGetter } from "../lib";

export function updateLinkCache<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  if (!this.context) return;

  const current = this.areaTransform.k;
  if (
    this.linkSettings.smartCache &&
    this._lastLinkZoomK !== undefined &&
    this.linkOptionsCache.length > 0
  ) {
    const corner = this.linkSettings.linkScaleSwitch;
    const prev = this._lastLinkZoomK;
    this._lastLinkZoomK = current;
    if (!((prev <= corner && current >= corner) || (prev >= corner && current <= corner))) {
      return;
    }
    for (let i = 0; i < this.links.length; i++) {
      const link = this.links[i];
      const linkOptions = linkIterationExtractor(
        link,
        i,
        this.links,
        this,
        this.linkSettings.options ?? {},
        linkOptionsGetter,
      );
      const cache = this.linkOptionsCache[i];
      if (cache) {
        cache.color = linkOptions.color;
        cache.arrowColor = linkOptions.arrowColor;
        cache.width = linkOptions.width;
        link._drawKey = `${cache.alpha}|${cache.color}|${cache.width}`;
        link._arrowDrawKey = `${cache.arrowAlpha}|${cache.arrowBorderColor}|${cache.arrowBorderWidth}|${cache.arrowColor}`;
      }
    }
    return;
  }

  this._lastLinkZoomK = current;
  this.linkOptionsCache.length = 0;

  const groupMap: Record<string, number> = {};
  const groupSelfMap: Record<string, number> = {};
  for (let i = 0; i < this.links.length; i++) {
    const link = this.links[i];
    const { sourceId, targetId } = extractLinkPointIds(link);

    const linkOptions = linkIterationExtractor(
      link,
      i,
      this.links,
      this,
      this.linkSettings.options ?? {},
      linkOptionsGetter,
    );
    this.linkOptionsCache[i] = linkOptions;
    link._drawKey = `${linkOptions.alpha}|${linkOptions.color}|${linkOptions.width}`;
    link._arrowDrawKey = `${linkOptions.arrowAlpha}|${linkOptions.arrowBorderColor}|${linkOptions.arrowBorderWidth}|${linkOptions.arrowColor}`;
    link._particleDrawKey = `${linkOptions.particleBorderColor}|${linkOptions.particleBorderWidth}|${linkOptions.particleColor}`;
    if (this.linkSettings.curve) {
      const id = `${targetId}${sourceId}`;
      if (sourceId === targetId) {
        groupSelfMap[id] ??= 0;
        link._groupIndex = ++groupSelfMap[id];
        link._self = true;
        continue;
      }
      const reverseId = `${sourceId}${targetId}`;
      groupMap[reverseId] ??= 0;
      groupMap[reverseId]++;
      groupMap[id] ??= 0;
      link._groupIndex = indexToPosition(++groupMap[id]);
      link._self = false;
    }
  }
  if (this.linkSettings.curve) {
    for (const link of this.links) {
      const { sourceId, targetId } = extractLinkPointIds(link);
      const id = `${targetId}${sourceId}`;
      link._groupSize = link._self ? (groupSelfMap[id] ?? 1) : (groupMap[id] ?? 1);
    }
  }
}

function indexToPosition(n: number): number {
  if (n === 1) return 0;

  const index = n >> 1;
  return n & 1 ? -(index * 2) : index * 2;

  // return n & 1 ? -(n >> 1) : n >> 1;
}
