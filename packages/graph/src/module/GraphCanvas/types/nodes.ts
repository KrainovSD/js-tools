import type { SimulationNodeDatum } from "d3-force";

export interface NodeInterface<NodeData extends Record<string, unknown>>
  extends SimulationNodeDatum {
  id: number | string;
  linkCount?: number;
  group?: number | string;
  neighbors?: (string | number)[];
  _radius?: number;
  _borderWidth?: number;
  _width?: number;
  _height?: number;
  _borderRadius?: number;
  _visible?: boolean;
  _shape?: NodeShape;
  name?: string;
  label?: string;
  drag?: boolean;
  highlight?: boolean;
  visible?: boolean;
  image?: HTMLImageElement | string;
  _selected?: boolean;
  data?: NodeData;
  _drawKeyBase?: string;
  _labelFontKey?: string;
  _labelTextKeyBase?: string;
  _textFontKey?: string;
  _textTextKeyBase?: string;
}

export type NodeShape = "circle" | "square" | "text";
export type TextStyleEnum = "normal" | "italic" | "oblique";
export type CachedNodeTextInterface = Record<string | number, string[] | undefined>;

export type NodeDrawBatch = {
  shape: NodeShape;
  x: number;
  y: number;
  radius: number;
  width: number;
  height: number;
  image: HTMLImageElement | undefined;
};

export type NodeDrawStyleGroup = {
  alpha: number;
  bcolor: string;
  width: number;
  color: string;
  items: NodeDrawBatch[];
};

export type NodeDrawStyleGroups = Record<string, Map<number, NodeDrawStyleGroup>>;

export type NodeTextDrawBatch = {
  text: string;
  x: number;
  y: number;
};

export type NodeTextDrawStyleGroup = {
  alpha: number;
  align: string;
  color: string;
  items: NodeTextDrawBatch[];
};

export type NodeTextDrawStyleGroups = Record<
  string,
  Record<string, Map<number, NodeTextDrawStyleGroup>>
>;

export type NodeTextDrawStylePools = {
  groups: NodeTextDrawStyleGroup[];
  maps: Map<number, NodeTextDrawStyleGroup>[];
  records: NodeTextDrawStyleGroups[string][];
};

export type DeferredDraw = () => void;
