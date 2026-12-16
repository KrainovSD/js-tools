import { forceCenter, forceCollide, forceManyBody, forceX, forceY } from "d3-force";
import type { ForceLink, Simulation, SimulationLinkDatum, SimulationNodeDatum } from "d3-force";
import type {
  ForceSettingsInterface,
  LinkInterface,
  LinkIterationPropsNoThisInterface,
  NodeInterface,
  NodeIterationPropsNoThisInterface,
  NodeOptionsInterface,
} from "../../types";
import type { ForceConfig, ForceConfigValue } from "./simulations.model";

export function resolveForceConfig<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  forceSettings: Required<ForceSettingsInterface<NodeData, LinkData>>,
  nodes: NodeInterface<NodeData>[],
  links: LinkInterface<NodeData, LinkData>[],
  nodeOptionsCache: (Required<NodeOptionsInterface<NodeData, LinkData>> | undefined)[],
): ForceConfig {
  const forces = forceSettings.forces;
  return {
    forces,
    xForce: forces && forceSettings.xForce,
    yForce: forces && forceSettings.yForce,
    chargeForce: forces && forceSettings.chargeForce,
    centerForce: forces && forceSettings.centerForce,
    collideForce: forces && forceSettings.collideForce,
    linkForce: forces && forceSettings.linkForce,
    xPosition: forces ? resolveNodeValue(forceSettings.xPosition, nodes) : 0,
    xStrength: forces ? resolveNodeValue(forceSettings.xStrength, nodes) : 0,
    yPosition: forces ? resolveNodeValue(forceSettings.yPosition, nodes) : 0,
    yStrength: forces ? resolveNodeValue(forceSettings.yStrength, nodes) : 0,
    chargeStrength:
      forces && forceSettings.chargeForce
        ? resolveNodeValue(forceSettings.chargeStrength, nodes)
        : 0,
    chargeDistanceMin: forceSettings.chargeDistanceMin,
    chargeDistanceMax: forceSettings.chargeDistanceMax,
    chargeTheta: forceSettings.chargeTheta,
    centerPosition: {
      x: forceSettings.centerPosition.x ?? 0,
      y: forceSettings.centerPosition.y ?? 0,
    },
    centerStrength: forceSettings.centerStrength,
    linkDistance:
      forces && forceSettings.linkForce ? resolveLinkValue(forceSettings.linkDistance, links) : 0,
    linkStrength:
      forces && forceSettings.linkForce ? resolveLinkValue(forceSettings.linkStrength, links) : 0,
    linkIterations: forceSettings.linkIterations,
    collideRadius:
      forces && forceSettings.collideForce
        ? resolveCollideRadii(forceSettings, nodes, nodeOptionsCache)
        : new Float64Array(nodes.length),
    collideStrength: forceSettings.collideStrength,
    collideIterations: forceSettings.collideIterations,
  };
}

export function buildLinkPairs<NodeData extends Record<string, unknown>>(
  nodes: NodeInterface<NodeData>[],
  links: LinkInterface<NodeData, Record<string, unknown>>[],
  idGetter: NodeIterationPropsNoThisInterface<NodeData, string | number>,
): Uint32Array {
  const idByNode = new Map<NodeInterface<NodeData>, string | number>();
  const nodeIndexById = new Map<string | number, number>();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node) {
      continue;
    }
    const id = idGetter(node, i, nodes);
    idByNode.set(node, id);
    nodeIndexById.set(id, i);
  }
  const pairs = new Uint32Array(links.length * 2);
  for (let i = 0; i < links.length; i++) {
    const link = links[i];
    if (!link) {
      continue;
    }
    const sourceId =
      typeof link.source === "object" ? idByNode.get(link.source) : (link.source ?? undefined);
    const targetId =
      typeof link.target === "object" ? idByNode.get(link.target) : (link.target ?? undefined);
    const sourceIndex = sourceId == undefined ? undefined : nodeIndexById.get(sourceId);
    const targetIndex = targetId == undefined ? undefined : nodeIndexById.get(targetId);
    if (sourceIndex == undefined || targetIndex == undefined) {
      throw new Error(
        `node not found: ${sourceIndex == undefined ? String(sourceId) : String(targetId)}`,
      );
    }
    pairs[i * 2] = sourceIndex;
    pairs[i * 2 + 1] = targetIndex;
  }
  return pairs;
}

export function applyForceConfig<
  NodeDatum extends SimulationNodeDatum,
  LinkDatum extends SimulationLinkDatum<NodeDatum>,
>(
  simulation: Simulation<NodeDatum, LinkDatum>,
  config: ForceConfig,
  linkForce?: ForceLink<NodeDatum, LinkDatum>,
): void {
  if (!config.forces || !config.xForce) {
    simulation.force("x", null);
  } else {
    simulation.force(
      "x",
      forceX<NodeDatum>(toForceValue(config.xPosition)).strength(toForceValue(config.xStrength)),
    );
  }
  if (!config.forces || !config.yForce) {
    simulation.force("y", null);
  } else {
    simulation.force(
      "y",
      forceY<NodeDatum>(toForceValue(config.yPosition)).strength(toForceValue(config.yStrength)),
    );
  }
  if (!config.forces || !config.chargeForce) {
    simulation.force("charge", null);
  } else {
    simulation.force(
      "charge",
      forceManyBody<NodeDatum>()
        .strength(toForceValue(config.chargeStrength))
        .distanceMax(config.chargeDistanceMax || Infinity)
        .distanceMin(config.chargeDistanceMin)
        .theta(config.chargeTheta),
    );
  }
  if (!config.forces || !config.centerForce) {
    simulation.force("center", null);
  } else {
    simulation.force(
      "center",
      forceCenter<NodeDatum>(config.centerPosition.x, config.centerPosition.y).strength(
        config.centerStrength,
      ),
    );
  }

  if (linkForce) {
    if (!config.forces || !config.linkForce) {
      linkForce.distance(0).strength(0).iterations(0);
    } else {
      linkForce
        .distance(toForceValue(config.linkDistance))
        .strength(toForceValue(config.linkStrength))
        .iterations(config.linkIterations);
    }
  }

  if (!config.forces || !config.collideForce) {
    simulation.force("collide", null);
  } else {
    simulation.force(
      "collide",
      forceCollide<NodeDatum>()
        .radius((_node, index) => config.collideRadius[index] ?? 0)
        .strength(config.collideStrength)
        .iterations(config.collideIterations),
    );
  }
}

function resolveNodeValue<NodeData extends Record<string, unknown>>(
  value: NodeIterationPropsNoThisInterface<NodeData> | number | null | undefined,
  nodes: NodeInterface<NodeData>[],
): ForceConfigValue {
  if (typeof value === "function") {
    const resolved = new Float64Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      resolved[i] = value(nodes[i], i, nodes) ?? 0;
    }
    return resolved;
  }
  return value ?? 0;
}

function resolveLinkValue<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  value: LinkIterationPropsNoThisInterface<NodeData, LinkData> | number | null | undefined,
  links: LinkInterface<NodeData, LinkData>[],
): ForceConfigValue {
  if (typeof value === "function") {
    const resolved = new Float64Array(links.length);
    for (let i = 0; i < links.length; i++) {
      resolved[i] = value(links[i], i, links) ?? 0;
    }
    return resolved;
  }
  return value ?? 0;
}

function toForceValue(
  value: ForceConfigValue,
): number | ((node: unknown, index: number, nodes: unknown[]) => number) {
  if (typeof value === "number") return value;
  return (_node, index) => value[index] ?? 0;
}

function resolveCollideRadii<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  forceSettings: Required<ForceSettingsInterface<NodeData, LinkData>>,
  nodes: NodeInterface<NodeData>[],
  nodeOptionsCache: (Required<NodeOptionsInterface<NodeData, LinkData>> | undefined)[],
): Float64Array {
  const resolved = new Float64Array(nodes.length);
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const nodeOptions = nodeOptionsCache[i];
    if (!node || !nodeOptions) continue;
    switch (nodeOptions.shape) {
      case "square":
      case "text": {
        resolved[i] =
          Math.sqrt(nodeOptions.width ** 2 + nodeOptions.height ** 2) / 2 +
          forceSettings.collideAdditionalRadius;
        break;
      }
      default: {
        if (forceSettings.collideRadius) {
          if (typeof forceSettings.collideRadius === "function") {
            resolved[i] = forceSettings.collideRadius(node, i, nodes) ?? 0;
            break;
          }
          resolved[i] = forceSettings.collideRadius;
          break;
        }
        resolved[i] = nodeOptions.radius + forceSettings.collideAdditionalRadius;
      }
    }
  }
  return resolved;
}
