import { COMMON_SETTINGS } from "../../constants";
import type { NodeInterface } from "../../types";

export type LinkPosition = {
  xStart: number;
  yStart: number;
  xEnd: number;
  yEnd: number;
  xEndArrow: number;
  yEndArrow: number;
  distance: number;
};

export type Point = {
  x: number;
  y: number;
};

const sourcePoint: Point = { x: 0, y: 0 };
const targetPoint: Point = { x: 0, y: 0 };
const targetPointArrow: Point = { x: 0, y: 0 };
const fixedPoint: Point = { x: 0, y: 0 };

export function calculateLinkPositionByNode<NodeData extends Record<string, unknown>>(
  xStart: number,
  yStart: number,
  xEnd: number,
  yEnd: number,
  sourceNode: NodeInterface<NodeData>,
  targetNode: NodeInterface<NodeData>,
  arrowSize = 0,
  result?: LinkPosition,
): LinkPosition {
  getLinkPointByNode(sourceNode, xStart, yStart, xEnd, yEnd, 0, sourcePoint);
  getLinkPointByNode(
    targetNode,
    xEnd,
    yEnd,
    xStart,
    yStart,
    arrowSize > 0 ? arrowSize * 0.9 : 0,
    targetPoint,
  );
  getLinkPointByNode(targetNode, xEnd, yEnd, xStart, yStart, 0, targetPointArrow);
  const distance = Math.sqrt(
    (targetPoint.x - sourcePoint.x) ** 2 + (targetPoint.y - sourcePoint.y) ** 2,
  );
  const out = result ?? {
    xStart: 0,
    yStart: 0,
    xEnd: 0,
    yEnd: 0,
    xEndArrow: 0,
    yEndArrow: 0,
    distance: 0,
  };
  out.xStart = sourcePoint.x;
  out.yStart = sourcePoint.y;
  out.xEnd = targetPoint.x;
  out.yEnd = targetPoint.y;
  out.xEndArrow = targetPointArrow.x;
  out.yEndArrow = targetPointArrow.y;
  out.distance = distance;
  return out;
}

export function getLinkPointByNode<NodeData extends Record<string, unknown>>(
  node: NodeInterface<NodeData>,
  x: number,
  y: number,
  toX: number,
  toY: number,
  arrowSize: number,
  out: Point,
) {
  switch (node._shape) {
    case "circle": {
      getCircleIntersection(
        x,
        y,
        (node._radius ?? COMMON_SETTINGS.nodeRadius) +
          (node._borderWidth ? node._borderWidth / 2 : 0),
        toX,
        toY,
        arrowSize,
        out,
      );
      break;
    }
    case "square":
    case "text": {
      getRectangleIntersection(
        x,
        y,
        (node._width ?? COMMON_SETTINGS.nodeSize) + (node._borderWidth ?? 0),
        (node._height ?? COMMON_SETTINGS.nodeSize) + (node._borderWidth ?? 0),
        toX,
        toY,
        arrowSize,
        node._shape === "text" ? 0 : (node._borderRadius ?? 0),
        out,
      );
      break;
    }
    default: {
      getCircleIntersection(
        x,
        y,
        node._radius ?? COMMON_SETTINGS.nodeRadius,
        toX,
        toY,
        arrowSize,
        out,
      );
    }
  }
}

function getCircleIntersection(
  x: number,
  y: number,
  radius: number,
  oppositeX: number,
  oppositeY: number,
  arrowSize: number,
  out: Point,
) {
  const dx = oppositeX - x;
  const dy = oppositeY - y;
  const dr = Math.sqrt(dx * dx + dy * dy);
  const r = radius + arrowSize;
  out.x = x + (dx * r) / dr;
  out.y = y + (dy * r) / dr;
}

function getRectangleIntersection(
  x: number,
  y: number,
  width: number,
  height: number,
  oppositeX: number,
  oppositeY: number,
  arrowSize: number,
  borderRadius: number,
  out: Point,
) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const dx = oppositeX - x;
  const dy = oppositeY - y;
  let relX: number, relY: number;
  if (Math.abs(dx) <= halfWidth && Math.abs(dy) <= halfHeight) {
    const distToRight = halfWidth - dx;
    const distToLeft = halfWidth + dx;
    const distToTop = halfHeight - dy;
    const distToBottom = halfHeight + dy;
    const minDist = Math.min(distToRight, distToLeft, distToTop, distToBottom);
    relX = minDist === distToRight ? halfWidth : minDist === distToLeft ? -halfWidth : dx;
    relY = minDist === distToTop ? halfHeight : minDist === distToBottom ? -halfHeight : dy;
  } else {
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    if (halfWidth * absDy < halfHeight * absDx) {
      relX = dx > 0 ? halfWidth : -halfWidth;
      relY = (relX * dy) / dx;
      if (Math.abs(relY) > halfHeight) {
        relY = dy > 0 ? halfHeight : -halfHeight;
        relX = (relY * dx) / dy;
      }
    } else {
      relY = dy > 0 ? halfHeight : -halfHeight;
      relX = (relY * dx) / dy;
      if (Math.abs(relX) > halfWidth) {
        relX = dx > 0 ? halfWidth : -halfWidth;
        relY = (relX * dy) / dx;
      }
    }
  }
  if (
    borderRadius > 0 &&
    squareRadiusFix(relX, relY, halfWidth, halfHeight, borderRadius, fixedPoint)
  ) {
    relX = fixedPoint.x;
    relY = fixedPoint.y;
  }
  if (arrowSize > 0) {
    const edgeDist = Math.sqrt(relX * relX + relY * relY);
    const scale = (edgeDist + arrowSize) / edgeDist;
    relX *= scale;
    relY *= scale;
  }
  out.x = x + relX;
  out.y = y + relY;
}

function squareRadiusFix(
  relX: number,
  relY: number,
  halfWidth: number,
  halfHeight: number,
  borderRadius: number,
  out: Point,
): boolean {
  const epsilon = 1e-6;
  const absX = Math.abs(relX);
  const absY = Math.abs(relY);
  let side: string | null = null;
  if (absX >= halfWidth - epsilon) {
    side = relX > 0 ? "right" : "left";
  } else if (absY >= halfHeight - epsilon) {
    side = relY > 0 ? "top" : "bottom";
  }
  if (side) {
    const topBound = halfHeight - borderRadius;
    const bottomBound = -topBound;
    const rightBound = halfWidth - borderRadius;
    const leftBound = -rightBound;
    switch (side) {
      case "right":
        if (relY > topBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "right-top",
            out,
          );
        } else if (relY < bottomBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "right-bottom",
            out,
          );
        }
        break;
      case "left":
        if (relY > topBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "left-top",
            out,
          );
        } else if (relY < bottomBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "left-bottom",
            out,
          );
        }
        break;
      case "top":
        if (relX > rightBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "top-right",
            out,
          );
        } else if (relX < leftBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "top-left",
            out,
          );
        }
        break;
      case "bottom":
        if (relX > rightBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "bottom-right",
            out,
          );
        } else if (relX < leftBound) {
          return intersectWithCircle(
            relX,
            relY,
            halfWidth,
            halfHeight,
            borderRadius,
            "bottom-left",
            out,
          );
        }
        break;
      default:
        break;
    }
  }
  return false;
}

function intersectWithCircle(
  relX: number,
  relY: number,
  halfWidth: number,
  halfHeight: number,
  r: number,
  corner:
    | "right-top"
    | "right-bottom"
    | "left-top"
    | "left-bottom"
    | "top-right"
    | "top-left"
    | "bottom-right"
    | "bottom-left",
  out: Point,
): boolean {
  switch (corner) {
    case "top-right":
      corner = "right-top";
      break;
    case "bottom-right":
      corner = "right-bottom";
      break;
    case "top-left":
      corner = "left-top";
      break;
    case "bottom-left":
      corner = "left-bottom";
      break;
    default:
      break;
  }
  let cx: number, cy: number;
  switch (corner) {
    case "right-top":
      cx = halfWidth - r;
      cy = halfHeight - r;
      break;
    case "right-bottom":
      cx = halfWidth - r;
      cy = -halfHeight + r;
      break;
    case "left-top":
      cx = -halfWidth + r;
      cy = halfHeight - r;
      break;
    case "left-bottom":
      cx = -halfWidth + r;
      cy = -halfHeight + r;
      break;
    default:
      return false;
  }
  const a = relX ** 2 + relY ** 2;
  if (a === 0) {
    return false;
  }
  const b = -2 * (relX * cx + relY * cy);
  const c = cx ** 2 + cy ** 2 - r ** 2;
  const discriminant = b ** 2 - 4 * a * c;
  if (discriminant < 0) {
    return false;
  }
  const sqrtD = Math.sqrt(discriminant);
  const t2 = (-b - sqrtD) / (2 * a);
  const t1 = (-b + sqrtD) / (2 * a);
  const t = t2 > 0 ? t2 : t1 > 0 ? t1 : null;
  if (t === null || t >= 1) {
    return false;
  }
  const x = t * relX;
  const y = t * relY;
  let valid = false;
  switch (corner) {
    case "right-top":
      valid = x >= cx && y >= cy;
      break;
    case "right-bottom":
      valid = x >= cx && y <= cy;
      break;
    case "left-top":
      valid = x <= cx && y >= cy;
      break;
    case "left-bottom":
      valid = x <= cx && y <= cy;
      break;
    default:
      break;
  }
  if (!valid) {
    return false;
  }
  out.x = x;
  out.y = y;
  return true;
}
