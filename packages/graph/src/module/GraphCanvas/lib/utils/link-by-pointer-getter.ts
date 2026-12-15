import { isObject } from "@krainovsd/js-helpers";
import type { LinkInterface } from "../../types";

export type LinkByPointerGetterOptions<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
> = {
  pointerX: number;
  pointerY: number;
  links: LinkInterface<NodeData, LinkData>[];
  linkHoverExtraZone: number;
  curve: boolean;
};

export function linkByPointerGetter<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>({
  pointerX,
  pointerY,
  links,
  linkHoverExtraZone,
  curve,
}: LinkByPointerGetterOptions<NodeData, LinkData>): LinkInterface<NodeData, LinkData> | undefined {
  for (let i = links.length - 1; i >= 0; i--) {
    const link = links[i];
    if (
      !isObject(link.source) ||
      !isObject(link.target) ||
      link.source.visible === false ||
      link.target.visible === false
    )
      continue;
    const x1 = (link._x1 ?? link.source.x) as number;
    const y1 = (link._y1 ?? link.source.y) as number;
    const x2 = (link._x2 ?? link.target.x) as number;
    const y2 = (link._y2 ?? link.target.y) as number;
    const cx = link._cx ?? 0;
    const cy = link._cy ?? 0;
    const isHit = curve
      ? hitTestQuadratic(pointerX, pointerY, x1, y1, cx, cy, x2, y2, linkHoverExtraZone)
      : isNearLink(pointerX, pointerY, x1, y1, x2, y2, linkHoverExtraZone);
    if (isHit) return link;
  }
  return undefined;
}

function isNearLink(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  threshold = 2,
) {
  const A = px - x1;
  const B = py - y1;
  const C = x2 - x1;
  const D = y2 - y1;

  const dot = A * C + B * D;
  const lenSq = C * C + D * D;
  let param = -1;

  if (lenSq !== 0) {
    param = dot / lenSq;
  }

  let xx, yy;

  if (param < 0) {
    xx = x1;
    yy = y1;
  } else if (param > 1) {
    xx = x2;
    yy = y2;
  } else {
    xx = x1 + param * C;
    yy = y1 + param * D;
  }

  const dx = px - xx;
  const dy = py - yy;

  return Math.sqrt(dx * dx + dy * dy) <= threshold;
}

function hitTestQuadratic(
  px: number,
  py: number,
  x0: number,
  y0: number,
  xc: number,
  yc: number,
  x2: number,
  y2: number,
  tol: number,
): boolean {
  let minX = x0 < x2 ? x0 : x2;
  let maxX = x0 > x2 ? x0 : x2;
  let minY = y0 < y2 ? y0 : y2;
  let maxY = y0 > y2 ? y0 : y2;
  const denomX = x0 - 2 * xc + x2;
  const denomY = y0 - 2 * yc + y2;
  if (denomX !== 0) {
    const t = (x0 - xc) / denomX;
    if (t > 0 && t < 1) {
      const mt = 1 - t;
      const x = mt * mt * x0 + 2 * mt * t * xc + t * t * x2;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  if (denomY !== 0) {
    const t = (y0 - yc) / denomY;
    if (t > 0 && t < 1) {
      const mt = 1 - t;
      const y = mt * mt * y0 + 2 * mt * t * yc + t * t * y2;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (px < minX - tol || px > maxX + tol || py < minY - tol || py > maxY + tol) {
    return false;
  }
  const tol2 = tol * tol;
  if (isNearQuadraticTol(0, px, py, x0, y0, xc, yc, x2, y2, tol2)) return true;
  if (isNearQuadraticTol(1, px, py, x0, y0, xc, yc, x2, y2, tol2)) return true;
  const ax = x0 - 2 * xc + x2;
  const ay = y0 - 2 * yc + y2;
  const bx = 2 * (xc - x0);
  const by = 2 * (yc - y0);
  const ex = x0 - px;
  const ey = y0 - py;
  const a = 2 * (ax * ax + ay * ay);
  const b = 3 * (ax * bx + ay * by);
  const c = bx * bx + by * by + 2 * (ax * ex + ay * ey);
  const d = bx * ex + by * ey;
  if (a !== 0) {
    const bn = b / a;
    const cn = c / a;
    const dn = d / a;
    const p = cn - (bn * bn) / 3;
    const q = (2 * bn * bn * bn) / 27 - (bn * cn) / 3 + dn;
    const disc = (q * q) / 4 + (p * p * p) / 27;
    if (disc > 0) {
      const sqrtDisc = Math.sqrt(disc);
      let t = Math.cbrt(-q / 2 + sqrtDisc) + Math.cbrt(-q / 2 - sqrtDisc) - bn / 3;
      t = polishCubicRoot(t, a, b, c, d);
      if (isNearQuadraticTol(t, px, py, x0, y0, xc, yc, x2, y2, tol2)) return true;
    } else {
      const m = 2 * Math.sqrt(-p / 3);
      const angle = Math.acos(Math.max(-1, Math.min(1, (3 * q) / (p * m)))) / 3;
      for (let k = 0; k < 3; k++) {
        let t = m * Math.cos(angle - (2 * Math.PI * k) / 3) - bn / 3;
        t = polishCubicRoot(t, a, b, c, d);
        if (isNearQuadraticTol(t, px, py, x0, y0, xc, yc, x2, y2, tol2)) return true;
      }
    }
  } else if (c !== 0) {
    const t = -d / c;
    if (isNearQuadraticTol(t, px, py, x0, y0, xc, yc, x2, y2, tol2)) return true;
  }
  return false;
}

function polishCubicRoot(t: number, a: number, b: number, c: number, d: number): number {
  for (let i = 0; i < 2; i++) {
    if (!(t >= 0 && t <= 1)) return t;
    const f = ((a * t + b) * t + c) * t + d;
    const df = (3 * a * t + 2 * b) * t + c;
    if (df === 0) return t;
    const next = t - f / df;
    if (!(next >= 0 && next <= 1)) return t;
    t = next;
  }
  return t;
}

function isNearQuadraticTol(
  t: number,
  px: number,
  py: number,
  x0: number,
  y0: number,
  xc: number,
  yc: number,
  x2: number,
  y2: number,
  tol2: number,
): boolean {
  if (!(t >= 0 && t <= 1)) return false;
  const mt = 1 - t;
  const x = mt * mt * x0 + 2 * mt * t * xc + t * t * x2;
  const y = mt * mt * y0 + 2 * mt * t * yc + t * t * y2;
  const dx = px - x;
  const dy = py - y;
  return dx * dx + dy * dy <= tol2;
}
