import type { GraphCanvas } from "../GraphCanvas";
import { extractLinkPointIds, linkIterationExtractor, linkOptionsGetter } from "../lib";
import type { LinkOptionsInterface } from "../types";

export function updateLinkCache<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  if (!this.context) return;
  const emptyCache = this.linkOptionsCache.length === 0;
  const groupMap: Record<string, number> = {};
  const groupSelfMap: Record<string, number> = {};
  for (let i = 0; i < this.links.length; i++) {
    const link = this.links[i];
    const cache = this.linkOptionsCache[i];
    const target =
      this.linkOptionsPool.pop() ?? ({} as Required<LinkOptionsInterface<NodeData, LinkData>>);
    const linkOptions = linkIterationExtractor(
      link,
      i,
      this.links,
      this,
      this.linkSettings.options ?? {},
      linkOptionsGetter,
      target,
    );
    this.linkOptionsCache[i] = linkOptions;
    if (!cache || linkOptions.color !== cache.color || linkOptions.width !== cache.width) {
      link._drawKeyBase = `${linkOptions.color}|${linkOptions.width}`;
    }
    if (
      !cache ||
      linkOptions.arrowColor !== cache.arrowColor ||
      linkOptions.arrowBorderColor !== cache.arrowBorderColor ||
      linkOptions.arrowBorderWidth !== cache.arrowBorderWidth
    ) {
      link._arrowDrawKeyBase = `${linkOptions.arrowBorderColor}|${linkOptions.arrowBorderWidth}|${linkOptions.arrowColor}`;
    }
    if (
      !cache ||
      linkOptions.particleColor !== cache.particleColor ||
      linkOptions.particleBorderColor !== cache.particleBorderColor ||
      linkOptions.particleBorderWidth !== cache.particleBorderWidth
    ) {
      link._particleDrawKey = `${linkOptions.particleBorderColor}|${linkOptions.particleBorderWidth}|${linkOptions.particleColor}`;
    }
    if (this.linkSettings.curve && emptyCache) {
      const { sourceId, targetId } = extractLinkPointIds(link);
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
  if (this.linkSettings.curve && emptyCache) {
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
