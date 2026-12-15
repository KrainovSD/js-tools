import { isBoolean } from "@krainovsd/js-helpers";
import { greatest } from "d3-array";
import { drag as d3Drag } from "d3-drag";
import { select as d3Select } from "d3-selection";
import type { GraphCanvas } from "../GraphCanvas";
import type { DragEventInterface } from "../types";

export function initDnd<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
>(this: GraphCanvas<NodeData, LinkData>, staticMode: boolean = false) {
  if (!this.area || !this.nodes) throw new Error("bad init data");

  const dragHandler = d3Drag<HTMLCanvasElement, unknown>()
    .subject((event: DragEventInterface<NodeData>) => {
      if (this.listeners.onDragSubject) {
        return this.listeners.onDragSubject.call(this, event);
      }

      const mouseEvent = event.sourceEvent as MouseEvent | TouchEvent;
      const [pointerX, pointerY] = this.getPointerAreaPosition(mouseEvent);

      return greatest(this.nodes, (node) => {
        if (!node.x || !node.y || (isBoolean(node.drag) && !node.drag)) return undefined;

        return this.graphSettings.dragPlaceCoefficient(node, pointerX, pointerY);
      });
    })
    .on("start", (event: DragEventInterface<NodeData>) => {
      this.listeners.onStartDragFinished?.call?.(this, event);
    })
    .on("drag", (event: DragEventInterface<NodeData>) => {
      if (!this.isDragging) {
        this.isDragging = true;
        if (this.simulation) this.simulation.alphaTarget(0.3).restart();
      }
      this._nodeIndexDirty = true;
      const mouseEvent = event.sourceEvent as MouseEvent | TouchEvent;
      const [pointerX, pointerY] = this.getPointerAreaPosition(mouseEvent);
      if (this._translateExtent) {
        const x = Math.max(
          this._translateExtent[0][0],
          Math.min(this._translateExtent[1][0], pointerX),
        );
        const y = Math.max(
          this._translateExtent[0][1],
          Math.min(this._translateExtent[1][1], pointerY),
        );
        if (staticMode) {
          event.subject.x = x;
          event.subject.y = y;
        } else {
          event.subject.fx = x;
          event.subject.fy = y;
        }
      } else if (staticMode) {
        event.subject.x = pointerX;
        event.subject.y = pointerY;
      } else {
        event.subject.fx = pointerX;
        event.subject.fy = pointerY;
      }
      this.listeners.onMoveDragFinished?.call?.(this, event);
    })
    .on("end", (event: DragEventInterface<NodeData>) => {
      this.isDragging = false;

      if (!event.active && this.simulation) this.simulation.alphaTarget(0);

      const sourceEvent = event.sourceEvent as MouseEvent | TouchEvent;
      if (sourceEvent.altKey) {
        const [pointerX, pointerY] = this.getPointerAreaPosition(sourceEvent);
        if (this._translateExtent) {
          event.subject.fx = Math.max(
            this._translateExtent[0][0],
            Math.min(this._translateExtent[1][0], pointerX),
          );
          event.subject.fy = Math.max(
            this._translateExtent[0][1],
            Math.min(this._translateExtent[1][1], pointerY),
          );
        } else {
          event.subject.fx = pointerX;
          event.subject.fy = pointerY;
        }
      } else {
        event.subject.fx = null;
        event.subject.fy = null;
      }

      this.listeners.onEndDragFinished?.call?.(this, event);
    });

  d3Select(this.area).call(dragHandler);
}
