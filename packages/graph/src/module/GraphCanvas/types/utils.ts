import type { GraphCanvas } from "../GraphCanvas";
import type { LinkInterface } from "./links";
import type { NodeInterface } from "./nodes";

export type NodeIterationPropsInterface<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
  Return = number,
  Target = unknown,
> = (
  this: GraphCanvas<NodeData, LinkData>,
  node: NodeInterface<NodeData>,
  i: number,
  nodes: NodeInterface<NodeData>[],
  target: Target,
) => Return;

export type LinkIterationPropsInterface<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
  Return = number,
  Target = unknown,
> = (
  this: GraphCanvas<NodeData, LinkData>,
  link: LinkInterface<NodeData, LinkData>,
  i: number,
  links: LinkInterface<NodeData, LinkData>[],
  target: Target,
) => Return;

export type NodeIterationPropsNoThisInterface<
  NodeData extends Record<string, unknown>,
  Return = number,
> = (node: NodeInterface<NodeData>, i: number, nodes: NodeInterface<NodeData>[]) => Return;

export type LinkIterationPropsNoThisInterface<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
  Return = number,
> = (
  link: LinkInterface<NodeData, LinkData>,
  i: number,
  links: LinkInterface<NodeData, LinkData>[],
) => Return;

export type Area = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};
