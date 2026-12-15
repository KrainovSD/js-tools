import type { GraphCanvas } from "../GraphCanvas";
import { calculateLinkPositionByNode, getParticlePosition, linkFade, linkHighlight } from "../lib";
import { calculateCurveLinkPositionByNode } from "../lib/utils/calculate-curve-link-position-by-node";
import type { CurveLinkPosition } from "../lib/utils/calculate-curve-link-position-by-node";
import type { LinkPosition } from "../lib/utils/calculate-link-position-by-node";
import { approximateQuadraticBezierLength } from "../lib/utils/get-particle-position";
import type {
  LinkArrowDrawBatch,
  LinkArrowDrawStyleGroup,
  LinkDrawBatch,
  LinkDrawStyleGroup,
  LinkInterface,
  LinkParticle,
  LinkParticleDrawBatch,
  LinkParticleDrawStyleGroup,
} from "../types";

export function getDrawLink<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  linkBatch: Record<string, LinkDrawStyleGroup>,
  arrowBatch: Record<string, LinkArrowDrawStyleGroup>,
  highlightedLinkIndexes: number[],
  linkItemPool: LinkDrawBatch[],
  arrowItemPool: LinkArrowDrawBatch[],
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

    const currentNodeHighlighted =
      this.highlightedNode &&
      (this.highlightedNode.id == link.source.id || this.highlightedNode.id == link.target.id);
    /** Highlight */
    if (this.highlightedNeighbors && this.highlightedNode) {
      /** By Node Not Highlight */
      if (!currentNodeHighlighted) {
        const fadeOptions = linkFade({
          arrow: this.linkSettings.arrow,
          arrowByHighlight: this.linkSettings.arrowByHighlight,
          linkOptions,
          highlightProgress: this.highlightProgress,
          highlightForArrowFadingMin: this.highlightSettings.highlightByNodeForArrowFadingMin,
          highlightForLinkFadingMin: this.highlightSettings.highlightByNodeForLinkFadingMin,
        });
        alpha = fadeOptions.alpha;
        arrowAlpha = fadeOptions.arrowAlpha;
      } else {
        const highlightOptions = linkHighlight({
          arrow: this.linkSettings.arrow,
          arrowByHighlight: this.linkSettings.arrowByHighlight,
          linkOptions,
          highlightProgress: this.highlightProgress,
          highlightForArrowBorderColor: this.highlightSettings.highlightByNodeForArrowBorderColor,
          highlightForArrowBorderSizingAdditional:
            this.highlightSettings.highlightByNodeForArrowBorderSizingAdditional,
          highlightForArrowColor: this.highlightSettings.highlightByNodeForArrowColor,
          highlightForArrowSizeAdditional:
            this.highlightSettings.highlightByNodeForArrowSizeAdditional,
          highlightForLinkColor: this.highlightSettings.highlightByNodeForLinkColor,
          highlightForLinkSizeAdditional:
            this.highlightSettings.highlightByNodeForLinkSizeAdditional,
        });
        arrowAlpha = highlightOptions.arrowAlpha;
        color = highlightOptions.color;
        width = highlightOptions.width;
        arrowColor = highlightOptions.arrowColor;
        arrowSize = highlightOptions.arrowSize;
        arrowBorderWidth = highlightOptions.arrowBorderWidth;
        arrowBorderColor = highlightOptions.arrowBorderColor;
      }
    }

    const currentLinkHighlighted = this.highlightedLink === link;
    if (this.highlightedNeighbors && this.highlightedLink) {
      /** By Link Not Highlight */
      if (!currentLinkHighlighted) {
        const fadeOptions = linkFade({
          arrow: this.linkSettings.arrow,
          arrowByHighlight: this.linkSettings.arrowByHighlight,
          linkOptions,
          highlightProgress: this.highlightProgress,
          highlightForArrowFadingMin: this.highlightSettings.highlightByLinkForArrowFadingMin,
          highlightForLinkFadingMin: this.highlightSettings.highlightByLinkForLinkFadingMin,
        });
        alpha = fadeOptions.alpha;
        arrowAlpha = fadeOptions.arrowAlpha;
      } else {
        /** By Link Highlight */
        const highlightOptions = linkHighlight({
          arrow: this.linkSettings.arrow,
          arrowByHighlight: this.linkSettings.arrowByHighlight,
          linkOptions,
          highlightProgress: this.highlightProgress,
          highlightForArrowBorderColor: this.highlightSettings.highlightByLinkForArrowBorderColor,
          highlightForArrowBorderSizingAdditional:
            this.highlightSettings.highlightByLinkForArrowBorderSizingAdditional,
          highlightForArrowColor: this.highlightSettings.highlightByLinkForArrowColor,
          highlightForArrowSizeAdditional:
            this.highlightSettings.highlightByLinkForArrowSizeAdditional,
          highlightForLinkColor: this.highlightSettings.highlightByLinkForLinkColor,
          highlightForLinkSizeAdditional:
            this.highlightSettings.highlightByLinkForLinkSizeAdditional,
        });
        arrowAlpha = highlightOptions.arrowAlpha;
        color = highlightOptions.color;
        width = highlightOptions.width;
        arrowColor = highlightOptions.arrowColor;
        arrowSize = highlightOptions.arrowSize;
        arrowBorderWidth = highlightOptions.arrowBorderWidth;
        arrowBorderColor = highlightOptions.arrowBorderColor;
      }
    }

    /** Link */
    const highlightActive =
      !!this.highlightedNeighbors && (!!this.highlightedNode || !!this.highlightedLink);
    const linkBatchKey = highlightActive
      ? `${alpha}|${color}|${width}`
      : (link._drawKey ?? `${alpha}|${color}|${width}`);
    let linkGroup = linkBatch[linkBatchKey];
    if (!linkGroup) {
      linkGroup = { alpha, color, width, items: [] };
      linkBatch[linkBatchKey] = linkGroup;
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
      const arrowBatchKey =
        highlightActive || this.linkSettings.arrowByHighlight
          ? `${arrowAlpha}|${arrowBorderColor}|${arrowBorderWidth}|${arrowColor}`
          : (link._arrowDrawKey ??
            `${arrowAlpha}|${arrowBorderColor}|${arrowBorderWidth}|${arrowColor}`);
      let arrowGroup = arrowBatch[arrowBatchKey];
      if (!arrowGroup) {
        arrowGroup = {
          alpha: arrowAlpha,
          bcolor: arrowBorderColor,
          width: arrowBorderWidth,
          color: arrowColor,
          items: [],
        };
        arrowBatch[arrowBatchKey] = arrowGroup;
      }
      const arrowItem = arrowItemPool.pop() ?? { x: 0, y: 0, size: 0, angle: 0 };
      arrowItem.x = xEndArrow;
      arrowItem.y = yEndArrow;
      arrowItem.size = arrowSize;
      arrowItem.angle = angle;
      arrowGroup.items.push(arrowItem);
    }
    if (linkOptions.drawExtraLink) {
      linkOptions.drawExtraLink.call(this, link, { ...linkOptions, alpha });
    }
  };
}

export function getParticles<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  particleBatch: Record<string, LinkParticleDrawStyleGroup>,
  particleItemPool: LinkParticleDrawBatch[],
) {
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
      `${linkOptions.particleBorderColor}|${linkOptions.particleBorderWidth}|${linkOptions.particleColor}`;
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
    this.particles[index].forEach((particle, _, particles) => {
      if (!this.context) return;
      getParticlePosition({
        distance: link._distance ?? 0,
        particle,
        totalCount: particles.length,
        xEnd: link._x2 ?? 0,
        xStart: link._x1 ?? 0,
        yEnd: link._y2 ?? 0,
        yStart: link._y1 ?? 0,
        xControl: link._cx ?? 0,
        yControl: link._cy ?? 0,
        speed,
        now,
      });
      if (particle.x != undefined && particle.y != undefined) {
        const particleItem = particleItemPool.pop() ?? { x: 0, y: 0, r: 0 };
        particleItem.x = particle.x;
        particleItem.y = particle.y;
        particleItem.r = linkOptions.particleRadius;
        particleGroup.items.push(particleItem);
      }
    });
  };
}
