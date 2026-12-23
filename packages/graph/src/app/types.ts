import type { LinkInterface, NodeInterface, NodeShape } from "@/module/GraphCanvas";
import type { GraphSettingsInputInterface } from "@/types";
import type {
  ForceSettingsInterface,
  GraphSettingsInterface,
  HighlightSettingsInterface,
  LinkOptionsInterface,
  LinkSettingsInterface,
  NodeOptionsInterface,
  NodeSettingsInterface,
} from "../module/GraphCanvas";

export type NodeData = {
  image?: string;
  text?: unknown;
  collapsed?: boolean;
  label?: string;
  shape?: NodeShape;
  alpha?: number;
  color?: string;
  size?: number;
  width?: number;
  height?: number;
  radius?: number;
  borderColor?: string;
  borderWidth?: number;
  textColor?: string;
  textSize?: number;
  textWidth?: number;
  textShiftX?: number;
  textShiftY?: number;
  labelColor?: string;
  labelSize?: number;
};
export type LinkData = {
  id?: string;
  alpha?: number;
  color?: string;
  width?: number;
  arrowAlpha?: number;
  arrowColor?: string;
  arrowSize?: number;
  arrowBorderColor?: string;
  arrowBorderWidth?: number;
  particleAlpha?: number;
  particleColor?: string;
  particleRadius?: number;
  particleBorderWidth?: number;
  particleBorderColor?: string;
};
export type GraphMode = "custom" | "performance" | "static";

export type Link = LinkInterface<NodeData, LinkData>;
export type Node = NodeInterface<NodeData>;
export type Graph = {
  nodes: Node[];
  links: Link[];
};
export type GraphSettings = {
  forceSettings: Partial<ForceSettingsInterface<NodeData, LinkData>>;
  graphSettings: Partial<GraphSettingsInterface<NodeData>>;
  linkOptions: Partial<LinkOptionsInterface<NodeData, LinkData>>;
  nodeOptions: Partial<NodeOptionsInterface<NodeData, LinkData>>;
  linkSettings: Partial<LinkSettingsInterface<NodeData, LinkData>>;
  nodeSettings: Partial<NodeSettingsInterface<NodeData, LinkData>>;
  highlightSettings: Partial<HighlightSettingsInterface>;
};

export type SettingsTemplateDiffInfo = {
  name: keyof GraphSettings;
  keys: string[];
};

type SettingsTemplateChildInterface = {
  id: string;
  label: string;
  open: boolean;
  inputs: GraphSettingsInputInterface<string>[];
  diffInfo: SettingsTemplateDiffInfo[];
  name: keyof GraphSettings;
};
type SettingsTemplateParentInterface = {
  id: string;
  label: string;
  open: boolean;
  diffInfo: SettingsTemplateDiffInfo[];
  children: SettingsTemplateInterface[];
};
export type SettingsTemplateInterface =
  | SettingsTemplateChildInterface
  | SettingsTemplateParentInterface;
