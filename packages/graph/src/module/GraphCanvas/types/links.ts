import type { SimulationLinkDatum } from "d3-force";
import type { NodeInterface } from "./nodes";

export interface LinkInterface<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
> extends SimulationLinkDatum<NodeInterface<NodeData>> {
  data?: LinkData;
  highlight?: boolean;
  visible?: boolean;
  _selected?: boolean;
  _groupIndex?: number;
  _groupSize?: number;
  _self?: boolean;
  // x start
  _x1?: number;
  // y start
  _y1?: number;
  // x end
  _x2?: number;
  // y end
  _y2?: number;
  // x control curve
  _cx?: number;
  // y control curve
  _cy?: number;
  // x arrow
  _ax?: number;
  // y arrow
  _ay?: number;
  _distance?: number;
  _drawKeyBase?: string;
  _arrowDrawKeyBase?: string;
  _particleDrawKey?: string;
}

export type LinkParticle = {
  index: number;
  x?: number;
  y?: number;
  _distanceTraveled?: number;
  _lastDistance?: number;
  _lastTime?: number;
};

export type LinkDrawBatch = {
  curve: boolean;
  xStart: number;
  yStart: number;
  xEnd: number;
  yEnd: number;
  xControl: number;
  yControl: number;
};

export type LinkDrawStyleGroup = {
  alpha: number;
  color: string;
  width: number;
  items: LinkDrawBatch[];
};

export type LinkDrawStyleGroups = Record<string, Map<number, LinkDrawStyleGroup>>;

export type LinkParticleDrawBatch = {
  x: number;
  y: number;
  r: number;
};

export type LinkParticleDrawStyleGroup = {
  bcolor: string;
  width: number;
  color: string;
  items: LinkParticleDrawBatch[];
};

export type LinkArrowDrawBatch = {
  x: number;
  y: number;
  size: number;
  angle: number;
};

export type LinkArrowDrawStyleGroup = {
  alpha: number;
  bcolor: string;
  width: number;
  color: string;
  items: LinkArrowDrawBatch[];
};

export type LinkArrowDrawStyleGroups = Record<string, Map<number, LinkArrowDrawStyleGroup>>;
