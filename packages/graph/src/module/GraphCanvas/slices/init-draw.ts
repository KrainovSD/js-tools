import { setDrawTime } from "@/lib";
import type { GraphCanvas } from "../GraphCanvas";
import type {
  Area,
  DeferredDraw,
  LinkArrowDrawBatch,
  LinkDrawBatch,
  LinkParticleDrawBatch,
  NodeDrawBatch,
  NodeTextDrawBatch,
} from "../types";
import { getDrawLink, getParticles } from "./draw-links";
import { getDrawNode } from "./draw-nodes";

const COS_PI_6 = 0.8660254037844386;
const SIN_PI_6 = 0.5;

function clearBatch<T>(batch: Record<string, T[]>) {
  // eslint-disable-next-line guard-for-in
  for (const key in batch) {
    batch[key].length = 0;
  }
}

function clearNestedBatch<T>(batch: Record<string, Record<string, T[]>>) {
  // eslint-disable-next-line guard-for-in
  for (const outerKey in batch) {
    const inner = batch[outerKey];
    // eslint-disable-next-line guard-for-in
    for (const innerKey in inner) {
      inner[innerKey].length = 0;
    }
  }
}

export function initDraw<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  const nodeBatch: Record<string, NodeDrawBatch[]> = {};
  const nodeImageBatch: Record<string, NodeDrawBatch[]> = {};
  const textBatch: Record<string, Record<string, NodeTextDrawBatch[]>> = {};
  const deferredNodeDraw: DeferredDraw[] = [];
  const deferredTextDraw: DeferredDraw[] = [];
  const linkBatch: Record<string, LinkDrawBatch[]> = {};
  const particleBatch: Record<string, LinkParticleDrawBatch[]> = {};
  const arrowBatch: Record<string, LinkArrowDrawBatch[]> = {};
  const highlightedLinkIndexes: number[] = [];

  function draw(this: GraphCanvas<NodeData, LinkData>) {
    if (!this.context) return;
    if (this.listeners.onDraw) {
      this.listeners.onDraw.call(this);
      return;
    }
    const steadyHover =
      (!!this.highlightedNode || !!this.highlightedLink) &&
      this.highlightPositive &&
      this.highlightProgress === 1 &&
      !this.simulationWorking &&
      !this._zoomAnimating &&
      !this.isDragging &&
      !this.isSelecting;
    const useBatchesCache = steadyHover && !this._batchesDirty;
    clearBatch(particleBatch);
    const k = this.areaTransform.k;
    const area: Area = {
      left: -this.areaTransform.x / k,
      right: (this.width - this.areaTransform.x) / k,
      top: -this.areaTransform.y / k,
      bottom: (this.height - this.areaTransform.y) / k,
    };
    this.context.save();
    this.context.clearRect(0, 0, this.width, this.height);
    this.context.translate(this.areaTransform.x, this.areaTransform.y);
    this.context.scale(this.areaTransform.k, this.areaTransform.k);
    if (!useBatchesCache) {
      clearBatch(nodeBatch);
      clearBatch(nodeImageBatch);
      clearNestedBatch(textBatch);
      deferredNodeDraw.length = 0;
      deferredTextDraw.length = 0;
      clearBatch(linkBatch);
      clearBatch(arrowBatch);
      highlightedLinkIndexes.length = 0;
      this._batchesDirty = !steadyHover;
      this.nodes.forEach(
        getDrawNode<NodeData, LinkData>(
          nodeBatch,
          nodeImageBatch,
          textBatch,
          deferredNodeDraw,
          deferredTextDraw,
          area,
        ),
        this,
      );
      this.links.forEach(
        getDrawLink<NodeData, LinkData>(linkBatch, arrowBatch, highlightedLinkIndexes),
        this,
      );
    }
    if (this.linkSettings.particles) {
      const drawParticles = getParticles<NodeData, LinkData>(particleBatch, performance.now());
      for (let i = 0; i < highlightedLinkIndexes.length; i++) {
        const index = highlightedLinkIndexes[i];
        drawParticles.call(this, this.links[index], index);
      }
    }
    paintLinkBatch(this.context, linkBatch);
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

  if (this.graphSettings.showDrawTime) {
    return setDrawTime(draw.bind(this), this.graphSettings.showDrawTimeEveryTick);
  }

  return draw.bind(this);
}

function paintLinkBatch(context: CanvasRenderingContext2D, batch: Record<string, LinkDrawBatch[]>) {
  const keys = Object.keys(batch);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const group = batch[key];
    const [alpha, color, width] = key.split("|");
    context.beginPath();
    context.globalAlpha = +alpha;
    context.strokeStyle = color;
    context.lineWidth = +width;
    context.setLineDash([]);
    for (let j = 0; j < group.length; j++) {
      const item = group[j];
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

function paintParticleBatch(
  context: CanvasRenderingContext2D,
  batch: Record<string, LinkParticleDrawBatch[]>,
) {
  const keys = Object.keys(batch);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const group = batch[key];
    const [bcolor, width, color] = key.split("|");
    context.beginPath();
    context.globalAlpha = 1;
    context.strokeStyle = bcolor;
    context.lineWidth = +width;
    context.fillStyle = color;
    for (let j = 0; j < group.length; j++) {
      const item = group[j];
      context.moveTo(item.x + item.r, item.y);
      context.arc(item.x, item.y, item.r, 0, Math.PI * 2);
    }
    context.fill();
    if (+width > 0) {
      context.stroke();
    }
  }
}

function paintArrowBatch(
  context: CanvasRenderingContext2D,
  batch: Record<string, LinkArrowDrawBatch[]>,
) {
  const keys = Object.keys(batch);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const group = batch[key];
    const [alpha, bcolor, width, color] = key.split("|");
    context.beginPath();
    context.globalAlpha = +alpha;
    context.strokeStyle = bcolor;
    context.lineWidth = +width;
    context.fillStyle = color;
    for (let j = 0; j < group.length; j++) {
      const item = group[j];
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
    if (+width > 0) {
      context.stroke();
    }
  }
}

function paintNodeBatch(
  context: CanvasRenderingContext2D,
  batch: Record<string, NodeDrawBatch[]>,
  textNodeDebug: boolean,
) {
  const keys = Object.keys(batch);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const group = batch[key];
    const [alpha, bcolor, width, color] = key.split("|");
    context.beginPath();
    context.globalAlpha = +alpha;
    context.strokeStyle = bcolor;
    context.lineWidth = +width;
    context.fillStyle = color;
    for (let j = 0; j < group.length; j++) {
      const item = group[j];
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
    if (+width > 0) {
      context.stroke();
    }
  }
}

function paintNodeImageBatch(
  context: CanvasRenderingContext2D,
  batch: Record<string, NodeDrawBatch[]>,
) {
  const keys = Object.keys(batch);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const group = batch[key];
    const [alpha, bcolor, width, color] = key.split("|");
    context.globalAlpha = +alpha;
    context.strokeStyle = bcolor;
    context.lineWidth = +width;
    context.fillStyle = color;
    for (let j = 0; j < group.length; j++) {
      const item = group[j];
      if (!item.image) continue;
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
      if (+width > 0) {
        context.stroke();
      }
    }
  }
}

function paintTextBatch(
  context: CanvasRenderingContext2D,
  batch: Record<string, Record<string, NodeTextDrawBatch[]>>,
) {
  const keys = Object.keys(batch);
  for (let i = 0; i < keys.length; i++) {
    const font = keys[i];
    const fontGroup = batch[font];
    const innerKeys = Object.keys(fontGroup);
    context.font = font;
    for (let j = 0; j < innerKeys.length; j++) {
      const key = innerKeys[j];
      const group = fontGroup[key];
      const [alpha, align, color] = key.split("|");
      context.globalAlpha = +alpha;
      context.textAlign = align as CanvasTextAlign;
      context.fillStyle = color;
      for (let k = 0; k < group.length; k++) {
        const item = group[k];
        context.fillText(item.text, item.x, item.y);
      }
    }
  }
}
