import { quadtree as d3Quadtree } from "d3-quadtree";
import type { GraphCanvas } from "../GraphCanvas";
import { linkByPointerGetter, nodeByPointerGetter as nodeByPointerGetterOriginal } from "../lib";
import type { LinkInterface, NodeInterface } from "../types";

export function initPointer<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  if (!this.area || !this.nodes) throw new Error("bad init data");

  let hoverRafId: number | undefined;
  let lastHoverEvent: MouseEvent | TouchEvent | undefined;

  function scheduleHover(this: GraphCanvas<NodeData, LinkData>, event: MouseEvent | TouchEvent) {
    lastHoverEvent = event;
    if (hoverRafId != undefined) return;
    hoverRafId = requestAnimationFrame(() => {
      hoverRafId = undefined;
      const pending = lastHoverEvent;
      lastHoverEvent = undefined;
      if (pending) onHover.call(this, pending);
    });
  }

  function onHover(this: GraphCanvas<NodeData, LinkData>, event: MouseEvent | TouchEvent) {
    if (!this.area || this.isSelecting) return;
    const [pointerX, pointerY] = this.getPointerAreaPosition(event);
    let currentNode: NodeInterface<NodeData> | undefined;
    let currentLink: LinkInterface<NodeData, LinkData> | undefined;
    const hasHoverListener = !!this.listeners.onHover;
    const checkHighlightNode = this.highlightSettings.highlightByHoverNode && !this.isDragging;
    const checkHighlightLink = this.highlightSettings.highlightByHoverLink && !this.isDragging;
    let highlightNode = true;
    let highlightLink = true;
    if (checkHighlightNode || hasHoverListener) {
      currentNode = nodeByPointer.call<
        GraphCanvas<NodeData, LinkData>,
        [pointerX: number, pointerY: number],
        NodeInterface<NodeData> | undefined
      >(this, pointerX, pointerY);
      if (currentNode?.highlight != undefined) highlightNode = currentNode.highlight;
    }
    const needLink =
      (checkHighlightLink && !(currentNode && highlightNode)) ||
      (hasHoverListener && !currentNode && (!checkHighlightNode || !checkHighlightLink));
    if (needLink) {
      currentLink = linkByPointerGetter({
        pointerX,
        pointerY,
        linkHoverExtraZone: this.highlightSettings.linkHoverExtraZone,
        links: this.links,
        curve: this.linkSettings.curve,
      });
      if (currentLink?.highlight != undefined) highlightLink = currentLink?.highlight;
    }
    if (currentNode && highlightNode) {
      this.area.style.cursor = "pointer";
    } else if (checkHighlightLink && currentLink && highlightLink) {
      this.area.style.cursor = "pointer";
    } else {
      this.area.style.cursor = "default";
    }
    this.animateHighlight(
      highlightNode ? currentNode : undefined,
      highlightLink ? currentLink : undefined,
    );
    if (this.listeners.onHover) {
      this.listeners.onHover.call(this, event, currentNode, currentLink);
    }
  }
  function onWheelClick(this: GraphCanvas<NodeData, LinkData>, event: MouseEvent | TouchEvent) {
    if (
      this.isDragging ||
      !this.listeners.onWheelClick ||
      !("button" in event) ||
      event.button !== 1
    )
      return;
    const [pointerX, pointerY] = this.getPointerAreaPosition(event);
    const currentNode = nodeByPointerGetterOriginal({
      pointerX,
      pointerY,
      nodes: this.nodes,
    });
    if (!currentNode) {
      const [pointerX, pointerY] = this.getPointerAreaPosition(event);
      const currentLink = linkByPointerGetter({
        pointerX,
        pointerY,
        linkHoverExtraZone: this.highlightSettings.linkHoverExtraZone,
        links: this.links,
        curve: this.linkSettings.curve,
      });
      return void this.listeners.onWheelClick.call(this, event, undefined, currentLink);
    }
    return void this.listeners.onWheelClick.call(this, event, currentNode, undefined);
  }
  function onRightClick(this: GraphCanvas<NodeData, LinkData>, event: MouseEvent) {
    if (!this.listeners.onContextMenu) return;
    const [pointerX, pointerY] = this.getPointerAreaPosition(event);
    const currentNode = nodeByPointerGetterOriginal({
      pointerX,
      pointerY,
      nodes: this.nodes,
    });
    if (!currentNode) {
      const [pointerX, pointerY] = this.getPointerAreaPosition(event);
      const currentLink = linkByPointerGetter({
        pointerX,
        pointerY,
        linkHoverExtraZone: this.highlightSettings.linkHoverExtraZone,
        links: this.links,
        curve: this.linkSettings.curve,
      });
      return void this.listeners.onContextMenu.call(this, event, undefined, currentLink);
    }
    return void this.listeners.onContextMenu.call(this, event, currentNode, undefined);
  }
  function onDoubleClick(this: GraphCanvas<NodeData, LinkData>, event: MouseEvent | TouchEvent) {
    if (!this.listeners.onDoubleClick) return;

    const [pointerX, pointerY] = this.getPointerAreaPosition(event);
    const currentNode = nodeByPointerGetterOriginal({
      pointerX,
      pointerY,
      nodes: this.nodes,
    });
    if (!currentNode) {
      const [pointerX, pointerY] = this.getPointerAreaPosition(event);
      const currentLink = linkByPointerGetter({
        pointerX,
        pointerY,
        linkHoverExtraZone: this.highlightSettings.linkHoverExtraZone,
        links: this.links,
        curve: this.linkSettings.curve,
      });
      return void this.listeners.onDoubleClick.call(this, event, undefined, currentLink);
    }
    return void this.listeners.onDoubleClick.call(this, event, currentNode, undefined);
  }
  function onClick(this: GraphCanvas<NodeData, LinkData>, event: MouseEvent | TouchEvent) {
    if (this.isDragging || !this.listeners.onClick || ("button" in event && event.button !== 0))
      return;
    const [pointerX, pointerY] = this.getPointerAreaPosition(event);
    const currentNode = nodeByPointerGetterOriginal({
      pointerX,
      pointerY,
      nodes: this.nodes,
    });
    if (!currentNode) {
      const [pointerX, pointerY] = this.getPointerAreaPosition(event);
      const currentLink = linkByPointerGetter({
        pointerX,
        pointerY,
        linkHoverExtraZone: this.highlightSettings.linkHoverExtraZone,
        links: this.links,
        curve: this.linkSettings.curve,
      });
      return void this.listeners.onClick.call(this, event, undefined, currentLink);
    }
    return void this.listeners.onClick.call(this, event, currentNode, undefined);
  }

  /** hover */
  this.area.addEventListener("mousemove", scheduleHover.bind(this), {
    signal: this.eventAbortController.signal,
  });
  this.area.addEventListener("touchmove", scheduleHover.bind(this), {
    signal: this.eventAbortController.signal,
  });

  /** dblclick */
  this.area.addEventListener("dblclick", onDoubleClick.bind(this), {
    signal: this.eventAbortController.signal,
  });

  /** wheel click */
  this.area.addEventListener("mousedown", onWheelClick.bind(this), {
    signal: this.eventAbortController.signal,
  });

  /** click */
  this.area.addEventListener("click", onClick.bind(this), {
    signal: this.eventAbortController.signal,
  });

  /** right click */
  this.area.addEventListener("contextmenu", onRightClick.bind(this), {
    signal: this.eventAbortController.signal,
  });

  this.area.addEventListener(
    "pointerleave",
    () => {
      if (hoverRafId != undefined) {
        cancelAnimationFrame(hoverRafId);
        hoverRafId = undefined;
      }
      lastHoverEvent = undefined;
      this.animateHighlight(undefined, undefined);
    },
    { signal: this.eventAbortController.signal },
  );
}

function nodeByPointer<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(
  this: GraphCanvas<NodeData, LinkData>,
  pointerX: number,
  pointerY: number,
): NodeInterface<NodeData> | undefined {
  const nodes = this.nodes;
  if (
    !nodes ||
    this.nodeOptionsCache.length !== nodes.length ||
    this.simulationWorking ||
    this.isDragging
  ) {
    return nodeByPointerGetterOriginal({ pointerX, pointerY, nodes });
  }
  if (this._nodeIndexDirty || !this._nodeIndex) {
    buildNodeIndex.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof buildNodeIndex>,
      ReturnType<typeof buildNodeIndex>
    >(this);
  }
  return nodeByPointerGetterOriginal({
    pointerX,
    pointerY,
    nodes,
    quadtree: this._nodeIndex,
    maxExtent: this._nodeIndexMaxExtent,
  });
}

function buildNodeIndex<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>) {
  const sizing = this.highlightSettings.highlightByNodeForNodeSizingAdditional;
  const coeff = Math.max(
    1,
    this.highlightSettings.highlightByNodeForNodeSizingAdditionalCoefficient,
  );
  let maxExtent = 0;
  const points: NodeInterface<NodeData>[] = [];
  for (let i = 0; i < this.nodes.length; i++) {
    const node = this.nodes[i];
    if (node.x == undefined || node.y == undefined) continue;
    const options = this.nodeOptionsCache[i];
    if (!options) continue;
    node.index ??= i;
    const shape = options.shape ?? "circle";
    const extent =
      shape === "circle"
        ? options.radius + Math.max(0, sizing)
        : (Math.max(options.width, options.height) / 2) * (1 + Math.max(0, coeff));
    if (extent > maxExtent) maxExtent = extent;
    points.push(node);
  }
  this._nodeIndexMaxExtent = maxExtent;
  this._nodeIndex = d3Quadtree<NodeInterface<NodeData>>()
    .x((node) => node.x ?? 0)
    .y((node) => node.y ?? 0)
    .addAll(points);
  this._nodeIndexDirty = false;
}
