import type { RgbStringCache } from "@/lib";
import type { GraphCanvas } from "../GraphCanvas";
import { calculateLinkPositionByNode, getParticlePosition, linkFade, linkHighlight } from "../lib";
import { calculateCurveLinkPositionByNode } from "../lib/utils/calculate-curve-link-position-by-node";
import type { CurveLinkPosition } from "../lib/utils/calculate-curve-link-position-by-node";
import type { LinkPosition } from "../lib/utils/calculate-link-position-by-node";
import { approximateQuadraticBezierLength } from "../lib/utils/get-particle-position";
import type { GetParticlePositionOptions } from "../lib/utils/get-particle-position";
import type { LinkFadeResult, LinkHighlightResult } from "../lib/utils/link-highlight";
import type {
  DrawStylePools,
  LinkArrowDrawBatch,
  LinkArrowDrawStyleGroup,
  LinkArrowDrawStyleGroups,
  LinkDrawBatch,
  LinkDrawStyleGroup,
  LinkDrawStyleGroups,
  LinkInterface,
  LinkOptionsInterface,
  LinkParticle,
  LinkParticleDrawBatch,
  LinkParticleDrawStyleGroup,
} from "../types";

export function getDrawLink<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  linkBatch: LinkDrawStyleGroups,
  arrowBatch: LinkArrowDrawStyleGroups,
  highlightedLinkIndexes: number[],
  linkItemPool: LinkDrawBatch[],
  arrowItemPool: LinkArrowDrawBatch[],
  linkStylePools: DrawStylePools<LinkDrawStyleGroup>,
  arrowStylePools: DrawStylePools<LinkArrowDrawStyleGroup>,
  rgbCache: RgbStringCache,
) {
  const curvePosition: CurveLinkPosition = {
    xStart: 0,
    yStart: 0,
    xEnd: 0,
    yEnd: 0,
    xControl: 0,
    yControl: 0,
    xEndArrow: 0,
    yEndArrow: 0,
  };
  const straightPosition: LinkPosition = {
    xStart: 0,
    yStart: 0,
    xEnd: 0,
    yEnd: 0,
    xEndArrow: 0,
    yEndArrow: 0,
    distance: 0,
  };
  const fadeResult: LinkFadeResult = { alpha: 0, arrowAlpha: 0 };
  const highlightResult: LinkHighlightResult = {
    arrowAlpha: 0,
    color: "",
    width: 0,
    arrowColor: "",
    arrowSize: 0,
    arrowBorderWidth: 0,
    arrowBorderColor: "",
  };
  const linkKeyCache = new Map<string, Map<number, string>>();
  const arrowKeyCache = new Map<string, Map<number, Map<string, string>>>();
  const extraLinkOptionsCache = new WeakMap<
    LinkInterface<NodeData, LinkData>,
    {
      source: Required<LinkOptionsInterface<NodeData, LinkData>>;
      extra: Required<LinkOptionsInterface<NodeData, LinkData>>;
    }
  >();

  return function drawLink(
    this: GraphCanvas<NodeData, LinkData>,
    link: LinkInterface<NodeData, LinkData>,
    index: number,
  ) {
    if (
      !this.context ||
      typeof link.source !== "object" ||
      typeof link.target !== "object" ||
      !link.source.x ||
      !link.source.y ||
      !link.target.x ||
      !link.target.y
    )
      return;

    if (
      (link.visible != undefined && !link.visible) ||
      (link.source.visible != undefined && !link.source.visible) ||
      (link.target.visible != undefined && !link.target.visible)
    )
      return;

    if (!link.source._visible && !link.target._visible) return;

    const linkOptions = this.linkOptionsCache[index];
    if (!linkOptions) return;

    if (linkOptions.drawLink) {
      linkOptions.drawLink.call(this, link, linkOptions);

      return;
    }

    let alpha = linkOptions.alpha;
    let color = linkOptions.color;
    let width = linkOptions.width;
    let arrowAlpha = this.linkSettings.arrowByHighlight ? 0 : linkOptions.arrowAlpha;
    let arrowColor = linkOptions.arrowColor;
    let arrowSize = linkOptions.arrowSize;
    let arrowBorderWidth = linkOptions.arrowBorderWidth;
    let arrowBorderColor = linkOptions.arrowBorderColor;
    let linkStyleCached = true;
    let arrowStyleCached = true;

    const currentNodeHighlighted =
      this.highlightedNode &&
      (this.highlightedNode.id == link.source.id || this.highlightedNode.id == link.target.id);
    /** Highlight */
    if (this.highlightedNeighbors && this.highlightedNode) {
      /** By Node Not Highlight */
      if (!currentNodeHighlighted) {
        const fade = linkFade(
          linkOptions,
          this.highlightProgress,
          this.linkSettings.arrow,
          this.linkSettings.arrowByHighlight,
          this.highlightSettings.highlightByNodeForLinkFadingMin,
          this.highlightSettings.highlightByNodeForArrowFadingMin,
          fadeResult,
        );
        alpha = fade.alpha;
        arrowAlpha = fade.arrowAlpha;
      } else {
        const highlight = linkHighlight(
          linkOptions,
          this.highlightProgress,
          this.linkSettings.arrow,
          this.linkSettings.arrowByHighlight,
          this.highlightSettings.highlightByNodeForLinkColor,
          this.highlightSettings.highlightByNodeForLinkSizeAdditional,
          this.highlightSettings.highlightByNodeForArrowColor,
          this.highlightSettings.highlightByNodeForArrowBorderColor,
          this.highlightSettings.highlightByNodeForArrowSizeAdditional,
          this.highlightSettings.highlightByNodeForArrowBorderSizingAdditional,
          rgbCache,
          highlightResult,
        );
        arrowAlpha = highlight.arrowAlpha;
        color = highlight.color;
        width = highlight.width;
        arrowColor = highlight.arrowColor;
        arrowSize = highlight.arrowSize;
        arrowBorderWidth = highlight.arrowBorderWidth;
        arrowBorderColor = highlight.arrowBorderColor;
      }
    }

    const currentLinkHighlighted = this.highlightedLink === link;
    if (this.highlightedNeighbors && this.highlightedLink) {
      /** By Link Not Highlight */
      if (!currentLinkHighlighted) {
        const fade = linkFade(
          linkOptions,
          this.highlightProgress,
          this.linkSettings.arrow,
          this.linkSettings.arrowByHighlight,
          this.highlightSettings.highlightByLinkForLinkFadingMin,
          this.highlightSettings.highlightByLinkForArrowFadingMin,
          fadeResult,
        );
        alpha = fade.alpha;
        arrowAlpha = fade.arrowAlpha;
      } else {
        /** By Link Highlight */
        const highlight = linkHighlight(
          linkOptions,
          this.highlightProgress,
          this.linkSettings.arrow,
          this.linkSettings.arrowByHighlight,
          this.highlightSettings.highlightByLinkForLinkColor,
          this.highlightSettings.highlightByLinkForLinkSizeAdditional,
          this.highlightSettings.highlightByLinkForArrowColor,
          this.highlightSettings.highlightByLinkForArrowBorderColor,
          this.highlightSettings.highlightByLinkForArrowSizeAdditional,
          this.highlightSettings.highlightByLinkForArrowBorderSizingAdditional,
          rgbCache,
          highlightResult,
        );
        arrowAlpha = highlight.arrowAlpha;
        color = highlight.color;
        width = highlight.width;
        arrowColor = highlight.arrowColor;
        arrowSize = highlight.arrowSize;
        arrowBorderWidth = highlight.arrowBorderWidth;
        arrowBorderColor = highlight.arrowBorderColor;
      }
    }

    /** Link */
    if (color !== linkOptions.color || width !== linkOptions.width) {
      linkStyleCached = false;
    }
    if (
      arrowColor !== linkOptions.arrowColor ||
      arrowBorderColor !== linkOptions.arrowBorderColor ||
      arrowBorderWidth !== linkOptions.arrowBorderWidth
    ) {
      arrowStyleCached = false;
    }
    const linkBase =
      linkStyleCached && link._drawKeyBase
        ? link._drawKeyBase
        : getLinkStyleKey(linkKeyCache, color, width);
    let alphaGroups = linkBatch[linkBase];
    if (!alphaGroups) {
      alphaGroups = linkStylePools.maps.pop() ?? new Map();
      linkBatch[linkBase] = alphaGroups;
    }
    let linkGroup = alphaGroups.get(alpha);
    if (!linkGroup) {
      linkGroup = linkStylePools.groups.pop() ?? { alpha, color, width, items: [] };
      linkGroup.alpha = alpha;
      linkGroup.color = color;
      linkGroup.width = width;
      alphaGroups.set(alpha, linkGroup);
    }
    let xStart = link.source.x;
    let yStart = link.source.y;
    let xEnd = link.target.x;
    let yEnd = link.target.y;
    let xControl = 0;
    let yControl = 0;
    let xEndArrow = xEnd;
    let yEndArrow = yEnd;
    let linkDistance = 0;
    const isHasArrow = this.linkSettings.arrow && arrowAlpha > 0;
    if (!this.linkSettings.curve) {
      if (
        this.linkSettings.prettyDraw ||
        (this.linkSettings.arrow && arrowAlpha > 0) ||
        (this.particles && (currentNodeHighlighted || currentLinkHighlighted))
      ) {
        const position = calculateLinkPositionByNode(
          xStart,
          yStart,
          xEnd,
          yEnd,
          link.source,
          link.target,
          isHasArrow ? arrowSize : 0,
          straightPosition,
        );
        xStart = position.xStart;
        xEnd = position.xEnd;
        yStart = position.yStart;
        yEnd = position.yEnd;
        xEndArrow = position.xEndArrow;
        yEndArrow = position.yEndArrow;
        linkDistance = position.distance;
      }
      link._x1 = xStart;
      link._y1 = yStart;
      link._x2 = xEnd;
      link._y2 = yEnd;
      link._ax = xEndArrow;
      link._ay = yEndArrow;
      link._distance = linkDistance;
      const item = linkItemPool.pop() ?? {
        curve: false,
        xStart: 0,
        yStart: 0,
        xEnd: 0,
        yEnd: 0,
        xControl: 0,
        yControl: 0,
      };
      item.curve = false;
      item.xStart = xStart;
      item.yStart = yStart;
      item.xEnd = xEnd;
      item.yEnd = yEnd;
      item.xControl = xControl;
      item.yControl = yControl;
      linkGroup.items.push(item);
    } else {
      const position = calculateCurveLinkPositionByNode(
        xStart,
        yStart,
        xEnd,
        yEnd,
        link.source,
        link.target,
        link._groupIndex ?? 0,
        isHasArrow ? arrowSize : 0,
        curvePosition,
      );
      xStart = position.xStart;
      yStart = position.yStart;
      xEnd = position.xEnd;
      yEnd = position.yEnd;
      xControl = position.xControl;
      yControl = position.yControl;
      xEndArrow = position.xEndArrow;
      yEndArrow = position.yEndArrow;
      if (this.linkSettings.particles && (currentNodeHighlighted || currentLinkHighlighted)) {
        linkDistance = approximateQuadraticBezierLength(
          position.xStart,
          position.yStart,
          position.xControl,
          position.yControl,
          position.xEnd,
          position.yEnd,
        );
      }
      link._x1 = position.xStart;
      link._y1 = position.yStart;
      link._x2 = position.xEnd;
      link._y2 = position.yEnd;
      link._cx = position.xControl;
      link._cy = position.yControl;
      link._ax = position.xEndArrow;
      link._ay = position.yEndArrow;
      link._distance = linkDistance;
      const item = linkItemPool.pop() ?? {
        curve: false,
        xStart: 0,
        yStart: 0,
        xEnd: 0,
        yEnd: 0,
        xControl: 0,
        yControl: 0,
      };
      item.curve = true;
      item.xStart = xStart;
      item.yStart = yStart;
      item.xEnd = xEnd;
      item.yEnd = yEnd;
      item.xControl = xControl;
      item.yControl = yControl;
      linkGroup.items.push(item);
    }

    if (currentLinkHighlighted || currentNodeHighlighted) {
      highlightedLinkIndexes.push(index);
    }

    /** Arrow */
    if (this.linkSettings.arrow && arrowAlpha > 0) {
      let angle = 0;
      if (!this.linkSettings.curve) {
        angle = Math.atan2(yEndArrow - yStart, xEndArrow - xStart);
      } else {
        const tangentX = 2 * (xEndArrow - xControl);
        const tangentY = 2 * (yEndArrow - yControl);
        if (Math.abs(tangentX) < 0.001 && Math.abs(tangentY) < 0.001) {
          angle = Math.atan2(yEndArrow - yControl, xEndArrow - xControl);
        } else {
          angle = Math.atan2(tangentY, tangentX);
        }
      }
      const arrowBase =
        arrowStyleCached && link._arrowDrawKeyBase
          ? link._arrowDrawKeyBase
          : getArrowStyleKey(arrowKeyCache, arrowBorderColor, arrowBorderWidth, arrowColor);
      let arrowAlphaGroups = arrowBatch[arrowBase];
      if (!arrowAlphaGroups) {
        arrowAlphaGroups = arrowStylePools.maps.pop() ?? new Map();
        arrowBatch[arrowBase] = arrowAlphaGroups;
      }
      let arrowGroup = arrowAlphaGroups.get(arrowAlpha);
      if (!arrowGroup) {
        arrowGroup = arrowStylePools.groups.pop() ?? {
          alpha: arrowAlpha,
          bcolor: arrowBorderColor,
          width: arrowBorderWidth,
          color: arrowColor,
          items: [],
        };
        arrowGroup.alpha = arrowAlpha;
        arrowGroup.bcolor = arrowBorderColor;
        arrowGroup.width = arrowBorderWidth;
        arrowGroup.color = arrowColor;
        arrowAlphaGroups.set(arrowAlpha, arrowGroup);
      }
      const arrowItem = arrowItemPool.pop() ?? { x: 0, y: 0, size: 0, angle: 0 };
      arrowItem.x = xEndArrow;
      arrowItem.y = yEndArrow;
      arrowItem.size = arrowSize;
      arrowItem.angle = angle;
      arrowGroup.items.push(arrowItem);
    }
    if (linkOptions.drawExtraLink) {
      let cachedExtra = extraLinkOptionsCache.get(link);
      if (!cachedExtra || cachedExtra.source !== linkOptions) {
        cachedExtra = { source: linkOptions, extra: { ...linkOptions, alpha } };
        extraLinkOptionsCache.set(link, cachedExtra);
      }
      cachedExtra.extra.alpha = alpha;
      linkOptions.drawExtraLink.call(this, link, cachedExtra.extra);
    }
  };
}

function getLinkStyleKey(
  cache: Map<string, Map<number, string>>,
  color: string,
  width: number,
): string {
  let byWidth = cache.get(color);
  if (!byWidth) {
    byWidth = new Map();
    cache.set(color, byWidth);
  }
  let key = byWidth.get(width);
  if (!key) {
    key = `${color}|${width}`;
    byWidth.set(width, key);
  }
  return key;
}

function getArrowStyleKey(
  cache: Map<string, Map<number, Map<string, string>>>,
  outerColor: string,
  width: number,
  innerColor: string,
): string {
  let byWidth = cache.get(outerColor);
  if (!byWidth) {
    byWidth = new Map();
    cache.set(outerColor, byWidth);
  }
  let byColor = byWidth.get(width);
  if (!byColor) {
    byColor = new Map();
    byWidth.set(width, byColor);
  }
  let key = byColor.get(innerColor);
  if (!key) {
    key = `${outerColor}|${width}|${innerColor}`;
    byColor.set(innerColor, key);
  }
  return key;
}

export function getParticles<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  particleBatch: Record<string, LinkParticleDrawStyleGroup>,
  particleItemPool: LinkParticleDrawBatch[],
) {
  const particleOptions: GetParticlePositionOptions = {
    particle: { index: 0 },
    xStart: 0,
    yStart: 0,
    xEnd: 0,
    yEnd: 0,
    xControl: 0,
    yControl: 0,
    distance: 0,
    totalCount: 0,
    speed: 0,
    now: 0,
  };
  const particleKeyCache = new Map<string, Map<number, Map<string, string>>>();
  return function drawParticles(
    this: GraphCanvas<NodeData, LinkData>,
    link: LinkInterface<NodeData, LinkData>,
    index: number,
    now: number,
  ) {
    const linkOptions = this.linkOptionsCache[index];
    if (!link._distance || !linkOptions) {
      return;
    }
    const speed = (1 / this.linkSettings.particleSpeedByDistance) * (1 + 0.5);
    if (!this.particles[index]) {
      const particleCount = Math.max(
        1,
        Math.floor((link._distance ?? 0) / this.linkSettings.particleCountByDistance),
      );
      const particles: LinkParticle[] = [];
      for (let i = 0; i < particleCount; i++) {
        const particle: LinkParticle = {
          index: i,
        };
        particles.push(particle);
      }
      this.particles[index] = particles;
    }
    const particleBatchKey =
      link._particleDrawKey ??
      getArrowStyleKey(
        particleKeyCache,
        linkOptions.particleBorderColor,
        linkOptions.particleBorderWidth,
        linkOptions.particleColor,
      );
    let particleGroup = particleBatch[particleBatchKey];
    if (!particleGroup) {
      particleGroup = {
        bcolor: linkOptions.particleBorderColor,
        width: linkOptions.particleBorderWidth,
        color: linkOptions.particleColor,
        items: [],
      };
      particleBatch[particleBatchKey] = particleGroup;
    }
    const particles = this.particles[index];
    particleOptions.distance = link._distance ?? 0;
    particleOptions.totalCount = particles.length;
    particleOptions.speed = speed;
    particleOptions.now = now;
    particleOptions.xEnd = link._x2 ?? 0;
    particleOptions.xStart = link._x1 ?? 0;
    particleOptions.yEnd = link._y2 ?? 0;
    particleOptions.yStart = link._y1 ?? 0;
    particleOptions.xControl = link._cx ?? 0;
    particleOptions.yControl = link._cy ?? 0;
    for (let i = 0; i < particles.length; i++) {
      const particle = particles[i];
      if (!this.context) continue;
      particleOptions.particle = particle;
      getParticlePosition(particleOptions);
      if (particle.x != undefined && particle.y != undefined) {
        const particleItem = particleItemPool.pop() ?? { x: 0, y: 0, r: 0 };
        particleItem.x = particle.x;
        particleItem.y = particle.y;
        particleItem.r = linkOptions.particleRadius;
        particleGroup.items.push(particleItem);
      }
    }
  };
}
