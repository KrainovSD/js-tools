import { createRgbStringCache } from "@/lib";
import type { GraphCanvas } from "../GraphCanvas";
import { RollingStats } from "../lib";
import type {
  Area,
  DeferredDraw,
  DrawStylePools,
  LinkArrowDrawBatch,
  LinkArrowDrawStyleGroup,
  LinkArrowDrawStyleGroups,
  LinkDrawBatch,
  LinkDrawStyleGroup,
  LinkDrawStyleGroups,
  LinkParticleDrawBatch,
  LinkParticleDrawStyleGroup,
  NodeDrawBatch,
  NodeDrawStyleGroup,
  NodeDrawStyleGroups,
  NodeTextDrawBatch,
  NodeTextDrawStyleGroups,
  NodeTextDrawStylePools,
} from "../types";
import { getDrawLink, getParticles } from "./draw-links";
import { getDrawNode } from "./draw-nodes";

const COS_PI_6 = 0.8660254037844386;
const SIN_PI_6 = 0.5;

const EMPTY_DASH: number[] = [];

type StyleGroup<T> = { items: T[] };

function clearFlatBatchPooled<T>(batch: Record<string, StyleGroup<T>>, pool: T[]) {
  // eslint-disable-next-line guard-for-in
  for (const key in batch) {
    const items = batch[key].items;
    for (let i = 0; i < items.length; i++) {
      pool.push(items[i]);
    }
    items.length = 0;
  }
}

function clearBatchPooled<T, G extends StyleGroup<T>>(
  batch: Record<string, Map<number, G>>,
  pool: T[],
  groupPool: G[],
  mapPool: Map<number, G>[],
  keepGroups: boolean,
) {
  // eslint-disable-next-line guard-for-in
  for (const key in batch) {
    const groups = batch[key];
    for (const group of groups.values()) {
      const items = group.items;
      for (let i = 0; i < items.length; i++) {
        pool.push(items[i]);
      }
      items.length = 0;
      if (!keepGroups) {
        groupPool.push(group);
      }
    }
    if (!keepGroups) {
      groups.clear();
      mapPool.push(groups);
      delete batch[key];
    }
  }
}

function clearNestedBatchPooled<T, G extends StyleGroup<T>>(
  batch: Record<string, Record<string, Map<number, G>>>,
  pool: T[],
  groupPool: G[],
  mapPool: Map<number, G>[],
  recordPool: Record<string, Map<number, G>>[],
  keepGroups: boolean,
) {
  // eslint-disable-next-line guard-for-in
  for (const outerKey in batch) {
    const inner = batch[outerKey];
    // eslint-disable-next-line guard-for-in
    for (const innerKey in inner) {
      const groups = inner[innerKey];
      for (const group of groups.values()) {
        const items = group.items;
        for (let i = 0; i < items.length; i++) {
          pool.push(items[i]);
        }
        items.length = 0;
        if (!keepGroups) {
          groupPool.push(group);
        }
      }
      if (!keepGroups) {
        groups.clear();
        mapPool.push(groups);
        delete inner[innerKey];
      }
    }
    if (!keepGroups) {
      recordPool.push(inner);
      delete batch[outerKey];
    }
  }
}

export function initDraw<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  const drawStats = new RollingStats(60);
  let emittedFps = -1;
  let emittedDraw = -1;
  const nodeBatch: NodeDrawStyleGroups = {};
  const nodeImageBatch: NodeDrawStyleGroups = {};
  const textBatch: NodeTextDrawStyleGroups = {};
  const deferredNodeDraw: DeferredDraw[] = [];
  const deferredTextDraw: DeferredDraw[] = [];
  const linkBatch: LinkDrawStyleGroups = {};
  const particleBatch: Record<string, LinkParticleDrawStyleGroup> = {};
  const arrowBatch: LinkArrowDrawStyleGroups = {};
  const highlightedLinkIndexes: number[] = [];
  const area: Area = { left: 0, right: 0, top: 0, bottom: 0 };
  const linkItemPool: LinkDrawBatch[] = [];
  const arrowItemPool: LinkArrowDrawBatch[] = [];
  const nodeItemPool: NodeDrawBatch[] = [];
  const textItemPool: NodeTextDrawBatch[] = [];
  const particleItemPool: LinkParticleDrawBatch[] = [];
  const nodeStylePools: DrawStylePools<NodeDrawStyleGroup> = { groups: [], maps: [] };
  const textStylePools: NodeTextDrawStylePools = { groups: [], maps: [], records: [] };
  const linkStylePools: DrawStylePools<LinkDrawStyleGroup> = { groups: [], maps: [] };
  const arrowStylePools: DrawStylePools<LinkArrowDrawStyleGroup> = { groups: [], maps: [] };
  const rgbStringCache = createRgbStringCache();
  const drawNode = getDrawNode<NodeData, LinkData>(
    nodeBatch,
    nodeImageBatch,
    textBatch,
    deferredNodeDraw,
    deferredTextDraw,
    area,
    nodeItemPool,
    textItemPool,
    nodeStylePools,
    textStylePools,
    rgbStringCache,
  );
  const drawLink = getDrawLink<NodeData, LinkData>(
    linkBatch,
    arrowBatch,
    highlightedLinkIndexes,
    linkItemPool,
    arrowItemPool,
    linkStylePools,
    arrowStylePools,
    rgbStringCache,
  );
  const drawParticles = getParticles<NodeData, LinkData>(particleBatch, particleItemPool);
  let prevHighlightActive = false;

  function draw(this: GraphCanvas<NodeData, LinkData>) {
    const startTime = performance.now();
    render.call(this);
    drawStats.push(performance.now() - startTime, startTime);
    if (drawStats.count >= 2) {
      const spanSeconds = (startTime - drawStats.oldestTime) / 1000;
      const fps = spanSeconds > 0 ? (drawStats.count - 1) / spanSeconds : 0;
      const roundedFps = Math.round(fps * 10) / 10;
      const roundedDraw = Math.round(drawStats.avg * 100) / 100;
      if (roundedFps !== emittedFps) {
        emittedFps = roundedFps;
        this.listeners.onAvgFpsChange?.(roundedFps);
      }
      if (roundedDraw !== emittedDraw) {
        emittedDraw = roundedDraw;
        this.listeners.onAvgDrawChange?.(roundedDraw);
      }
    }
  }

  function render(this: GraphCanvas<NodeData, LinkData>) {
    if (!this.context) return;
    if (this.listeners.onDraw) {
      this.listeners.onDraw.call(this);
      return;
    }
    const highlightActive = !!this.highlightedNode || !!this.highlightedLink;
    const steadyHover =
      highlightActive &&
      this.highlightPositive &&
      this.highlightProgress === 1 &&
      !this.simulationWorking &&
      !this._zoomAnimating &&
      !this.isDragging &&
      !this.isSelecting;
    const useBatchesCache = steadyHover && !this._batchesDirty;
    const k = this.areaTransform.k;
    area.left = -this.areaTransform.x / k;
    area.right = (this.width - this.areaTransform.x) / k;
    area.top = -this.areaTransform.y / k;
    area.bottom = (this.height - this.areaTransform.y) / k;
    this.context.save();
    this.context.clearRect(0, 0, this.width, this.height);
    this.context.translate(this.areaTransform.x, this.areaTransform.y);
    this.context.scale(this.areaTransform.k, this.areaTransform.k);
    const prevHighlightActiveFrame = prevHighlightActive;
    prevHighlightActive = highlightActive;
    if (!useBatchesCache) {
      const keepGroups = !highlightActive && !prevHighlightActiveFrame;
      clearBatchPooled(
        nodeBatch,
        nodeItemPool,
        nodeStylePools.groups,
        nodeStylePools.maps,
        keepGroups,
      );
      clearBatchPooled(
        nodeImageBatch,
        nodeItemPool,
        nodeStylePools.groups,
        nodeStylePools.maps,
        keepGroups,
      );
      clearNestedBatchPooled(
        textBatch,
        textItemPool,
        textStylePools.groups,
        textStylePools.maps,
        textStylePools.records,
        keepGroups,
      );
      deferredNodeDraw.length = 0;
      deferredTextDraw.length = 0;
      clearBatchPooled(
        linkBatch,
        linkItemPool,
        linkStylePools.groups,
        linkStylePools.maps,
        keepGroups,
      );
      clearBatchPooled(
        arrowBatch,
        arrowItemPool,
        arrowStylePools.groups,
        arrowStylePools.maps,
        keepGroups,
      );
      highlightedLinkIndexes.length = 0;
      this._batchesDirty = !steadyHover;
      this.nodes.forEach(drawNode, this);
      this.links.forEach(drawLink, this);
    }
    clearFlatBatchPooled(particleBatch, particleItemPool);
    if (this.linkSettings.particles) {
      const now = performance.now();
      for (let i = 0; i < highlightedLinkIndexes.length; i++) {
        const index = highlightedLinkIndexes[i];
        drawParticles.call(this, this.links[index], index, now);
      }
    }
    paintLinkBatch(
      this.context,
      linkBatch,
      this.linkSettings.hairline
        ? this.linkSettings.hairlineWidth / (k * this.dpi)
        : Number.POSITIVE_INFINITY,
    );
    paintParticleBatch(this.context, particleBatch);
    paintArrowBatch(this.context, arrowBatch);
    paintNodeBatch(this.context, nodeBatch, this.nodeSettings.textNodeDebug);
    paintNodeImageBatch(this.context, nodeImageBatch);
    paintTextBatch(this.context, textBatch);
    deferredNodeDraw.forEach((draw) => draw());
    deferredTextDraw.forEach((draw) => draw());
    this.context.restore();

    /** selection rectangle */
    if (this.isSelecting && this.selectionRect) {
      const rect = this.selectionRect;
      const screenX = Math.min(rect.x1, rect.x2) * this.areaTransform.k + this.areaTransform.x;
      const screenY = Math.min(rect.y1, rect.y2) * this.areaTransform.k + this.areaTransform.y;
      const screenW = Math.abs(rect.x2 - rect.x1) * this.areaTransform.k;
      const screenH = Math.abs(rect.y2 - rect.y1) * this.areaTransform.k;

      this.context.fillStyle = "rgba(66, 133, 244, 0.2)";
      this.context.fillRect(screenX, screenY, screenW, screenH);
      this.context.strokeStyle = "rgba(66, 133, 244, 0.8)";
      this.context.lineWidth = 2;
      this.context.strokeRect(screenX, screenY, screenW, screenH);
    }
    this.listeners.onDrawFinished?.call?.(this);
  }

  return draw.bind(this);
}

function paintLinkBatch(
  context: CanvasRenderingContext2D,
  batch: LinkDrawStyleGroups,
  hairlineWidth: number,
) {
  // eslint-disable-next-line guard-for-in
  for (const base in batch) {
    for (const group of batch[base].values()) {
      context.beginPath();
      context.globalAlpha = group.alpha;
      context.strokeStyle = group.color;
      context.lineWidth = Math.min(group.width, hairlineWidth);
      context.setLineDash(EMPTY_DASH);
      const items = group.items;
      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        if (!item.curve) {
          context.moveTo(item.xStart, item.yStart);
          context.lineTo(item.xEnd, item.yEnd);
        } else {
          context.moveTo(item.xStart, item.yStart);
          context.quadraticCurveTo(item.xControl, item.yControl, item.xEnd, item.yEnd);
        }
      }
      context.stroke();
    }
  }
}

function paintParticleBatch(
  context: CanvasRenderingContext2D,
  batch: Record<string, LinkParticleDrawStyleGroup>,
) {
  // eslint-disable-next-line guard-for-in
  for (const key in batch) {
    const group = batch[key];
    context.beginPath();
    context.globalAlpha = 1;
    context.strokeStyle = group.bcolor;
    context.lineWidth = group.width;
    context.fillStyle = group.color;
    const items = group.items;
    for (let j = 0; j < items.length; j++) {
      const item = items[j];
      context.moveTo(item.x + item.r, item.y);
      context.arc(item.x, item.y, item.r, 0, Math.PI * 2);
    }
    context.fill();
    if (group.width > 0) {
      context.stroke();
    }
  }
}

function paintArrowBatch(context: CanvasRenderingContext2D, batch: LinkArrowDrawStyleGroups) {
  // eslint-disable-next-line guard-for-in
  for (const base in batch) {
    for (const group of batch[base].values()) {
      context.beginPath();
      context.globalAlpha = group.alpha;
      context.strokeStyle = group.bcolor;
      context.lineWidth = group.width;
      context.fillStyle = group.color;
      const items = group.items;
      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        context.moveTo(item.x, item.y);
        const cosA = Math.cos(item.angle);
        const sinA = Math.sin(item.angle);
        const cos1 = cosA * COS_PI_6 + sinA * SIN_PI_6;
        const sin1 = sinA * COS_PI_6 - cosA * SIN_PI_6;
        const cos2 = cosA * COS_PI_6 - sinA * SIN_PI_6;
        const sin2 = sinA * COS_PI_6 + cosA * SIN_PI_6;
        context.lineTo(item.x - item.size * cos1, item.y - item.size * sin1);
        context.lineTo(item.x - item.size * cos2, item.y - item.size * sin2);
        context.closePath();
      }
      context.fill();
      if (group.width > 0) {
        context.stroke();
      }
    }
  }
}

function paintNodeBatch(
  context: CanvasRenderingContext2D,
  batch: NodeDrawStyleGroups,
  textNodeDebug: boolean,
) {
  // eslint-disable-next-line guard-for-in
  for (const base in batch) {
    for (const group of batch[base].values()) {
      context.beginPath();
      context.globalAlpha = group.alpha;
      context.strokeStyle = group.bcolor;
      context.lineWidth = group.width;
      context.fillStyle = group.color;
      const items = group.items;
      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        switch (item.shape) {
          case "circle": {
            context.moveTo(item.x + item.radius, item.y);
            context.arc(item.x, item.y, item.radius, 0, 2 * Math.PI);
            break;
          }
          case "square": {
            context.roundRect(
              item.x - item.width / 2,
              item.y - item.height / 2,
              item.width,
              item.height,
              item.radius,
            );
            break;
          }
          case "text": {
            // eslint-disable-next-line max-depth -- it's okay chill
            if (textNodeDebug) {
              context.rect(
                item.x - item.width / 2,
                item.y - item.height / 2,
                item.width,
                item.height,
              );
            }
            break;
          }
          default: {
          }
        }
      }
      context.fill();
      if (group.width > 0) {
        context.stroke();
      }
    }
  }
}

function paintNodeImageBatch(context: CanvasRenderingContext2D, batch: NodeDrawStyleGroups) {
  // eslint-disable-next-line guard-for-in
  for (const base in batch) {
    for (const group of batch[base].values()) {
      context.globalAlpha = group.alpha;
      context.strokeStyle = group.bcolor;
      context.lineWidth = group.width;
      context.fillStyle = group.color;
      const items = group.items;
      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        if (!item.image) {
          continue;
        }
        context.beginPath();
        switch (item.shape) {
          case "circle": {
            context.arc(item.x, item.y, item.radius, 0, 2 * Math.PI);
            context.closePath();
            context.save();
            context.clip();
            context.drawImage(
              item.image,
              item.x - item.radius,
              item.y - item.radius,
              item.radius * 2,
              item.radius * 2,
            );
            context.restore();
            break;
          }
          case "square": {
            context.roundRect(
              item.x - item.width / 2,
              item.y - item.height / 2,
              item.width,
              item.height,
              item.radius,
            );
            context.closePath();
            context.save();
            context.clip();
            context.drawImage(
              item.image,
              item.x - item.width / 2,
              item.y - item.height / 2,
              item.width,
              item.height,
            );
            context.restore();
            break;
          }
          default: {
            continue;
          }
        }
        if (group.width > 0) {
          context.stroke();
        }
      }
    }
  }
}

function paintTextBatch(context: CanvasRenderingContext2D, batch: NodeTextDrawStyleGroups) {
  // eslint-disable-next-line guard-for-in
  for (const font in batch) {
    const fontGroup = batch[font];
    context.font = font;
    // eslint-disable-next-line guard-for-in
    for (const base in fontGroup) {
      for (const group of fontGroup[base].values()) {
        context.globalAlpha = group.alpha;
        context.textAlign = group.align as CanvasTextAlign;
        context.fillStyle = group.color;
        const items = group.items;
        for (let k = 0; k < items.length; k++) {
          const item = items[k];
          context.fillText(item.text, item.x, item.y);
        }
      }
    }
  }
}
