import { isArray } from "@krainovsd/js-helpers";
import type { Quadtree } from "d3-quadtree";
import { select as d3Select } from "d3-selection";
import { ZoomTransform, zoom, zoomIdentity } from "d3-zoom";
import { GRAPH_CACHE_TYPE } from "./constants";
import {
  computeGraphBounds,
  extractLinkPointIds,
  forceSettingsGetter,
  graphSettingsGetter,
  highlightSettingsGetter,
  linkSettingsGetter,
  listenersGetter,
  nodeSettingsGetter,
} from "./lib";
import { resolveForceConfig } from "./lib/simulation/simulations.lib";
import {
  exportToSvgSlice,
  initArea,
  initDnd,
  initDraw,
  initPointer,
  initResize,
  initSelection,
  initSimulation,
  initSimulationForces,
  initZoom,
  updateLinkCache,
  updateNodeCache,
  updateNodeCacheZoom,
} from "./slices";
import type {
  ForceSettingsInterface,
  GraphCanvasCacheKeys,
  GraphCanvasInterface,
  GraphCanvasSimulation,
  GraphLinkSettingsInterface,
  GraphNodeSettingsInterface,
  GraphSettingsInterface,
  HighlightSettingsInterface,
  LinkInterface,
  LinkOptionsInterface,
  LinkParticle,
  ListenersInterface,
  NodeInterface,
  NodeOptionsInterface,
  PrecomputeForceSettingsInterface,
  ZoomEventInterface,
} from "./types";

export class GraphCanvas<
  NodeData extends Record<string, unknown>,
  LinkData extends Record<string, unknown>,
> {
  /** initial data */

  protected nodes: NodeInterface<NodeData>[];
  protected links: LinkInterface<NodeData, LinkData>[];
  protected particles: (LinkParticle[] | undefined)[] = [];
  protected width: number;
  protected height: number;
  protected root: HTMLElement;
  protected container: HTMLDivElement | undefined | null;
  protected area: HTMLCanvasElement | null | undefined;

  /** settings */

  protected graphSettings: Required<GraphSettingsInterface<NodeData>>;
  protected forceSettings: Required<ForceSettingsInterface<NodeData, LinkData>>;
  protected highlightSettings: Required<HighlightSettingsInterface>;
  protected nodeSettings: GraphNodeSettingsInterface<NodeData, LinkData>;
  protected linkSettings: GraphLinkSettingsInterface<NodeData, LinkData>;
  protected listeners: ListenersInterface<NodeData, LinkData>;

  /** service */

  protected context: CanvasRenderingContext2D | null | undefined;
  protected simulation: GraphCanvasSimulation<NodeData, LinkData> | undefined;
  protected _simulationWorkerFailed = false;
  protected _simulationFactory: (() => Worker) | undefined;
  protected areaTransform: ZoomTransform = zoomIdentity;
  protected _translateExtent: [[number, number], [number, number]] | undefined;
  protected _pendingZoomEvent: ZoomEventInterface | undefined;
  protected _zoomEventRafId: number | undefined;
  protected draw: (this: GraphCanvas<NodeData, LinkData>) => void;
  protected instantDraw: (this: GraphCanvas<NodeData, LinkData>) => void;
  protected eventAbortController: AbortController;
  protected resizeObserver: ResizeObserver | undefined;
  protected cachedImages: Record<string, HTMLImageElement | undefined> = {};
  protected cachedNodeText: (string[] | undefined)[] = [];
  protected cachedNodeLabel: (string[] | undefined)[] = [];
  protected linkOptionsCache: (Required<LinkOptionsInterface<NodeData, LinkData>> | undefined)[] =
    [];
  protected nodeOptionsCache: (Required<NodeOptionsInterface<NodeData, LinkData>> | undefined)[] =
    [];
  protected linkOptionsPool: Required<LinkOptionsInterface<NodeData, LinkData>>[] = [];
  protected nodeOptionsPool: Required<NodeOptionsInterface<NodeData, LinkData>>[] = [];
  protected isDragging: boolean = false;
  protected highlightedNode: NodeInterface<NodeData> | null = null;
  protected highlightedLink: LinkInterface<NodeData, LinkData> | null = null;
  protected highlightedNeighbors: Set<string | number> | null = null;
  protected _highlightedNeighborsBuffer: Set<string | number> = new Set<string | number>();
  protected _pointerAreaPosition: [number, number] = [0, 0];
  protected highlightProgress: number = 1;
  protected highlightStart: number | null = null;
  protected highlightPositive: boolean = false;
  protected _highlightAnimationFrameId: number | undefined;
  protected _highlightStartProgress: number = 0;
  protected _highlightDelta: number = 0;
  protected _highlightDuration: number = 0;
  protected selectionAbortController: AbortController | undefined;
  protected _zoomAnimating: boolean = false;
  protected _zoomAnimationRafId: number | undefined;
  protected _debouncedDrawId: NodeJS.Timeout | undefined;
  protected _batchesDirty: boolean = true;
  protected _nodeIndex: Quadtree<NodeInterface<NodeData>> | undefined;
  protected _nodeIndexDirty: boolean = true;
  protected _nodeIndexMaxExtent: number = 0;
  protected _nodeIndexPoints: NodeInterface<NodeData>[] = [];
  protected _initialized: boolean = false;
  protected _infiniteSimulation: boolean = false;
  protected _infiniteSimulationAlpha: number = 0.3;
  protected _infiniteSimulationAlphaDecay: number = 1;
  protected isSelecting: boolean = false;
  protected selectionRect: { x1: number; y1: number; x2: number; y2: number } | null = null;
  protected areaRect: DOMRect | undefined;

  protected get simulationWorking() {
    const simulationAlpha = this.simulation?.alpha() ?? 0;
    const simulationAlphaMin = this.simulation?.alphaMin() ?? 0;
    const simulationAlphaDecay = this.simulation?.alphaDecay() ?? 0;
    const force = (simulationAlpha - simulationAlphaMin) / simulationAlphaDecay;

    return force > 0;
  }

  constructor({
    links,
    nodes,
    root,
    forceSettings,
    linkSettings,
    listeners,
    nodeSettings,
    graphSettings,
    highlightSettings,
  }: GraphCanvasInterface<NodeData, LinkData>) {
    // root.style.position = "relative";
    root.style.overflow = "hidden";

    this.root = root;

    this.forceSettings = forceSettingsGetter(forceSettings);
    this.linkSettings = linkSettingsGetter(linkSettings);
    this.nodeSettings = nodeSettingsGetter(nodeSettings);
    this.listeners = listenersGetter(listeners);
    this.graphSettings = graphSettingsGetter(graphSettings);
    this.highlightSettings = highlightSettingsGetter(highlightSettings);

    this.eventAbortController = new AbortController();

    this.nodes = nodes;
    this.links = links;
    this.height = 0;
    this.width = 0;

    const draw = initDraw.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initDraw>,
      ReturnType<typeof initDraw>
    >(this);
    this.draw = this.initSmartDraw(draw);
    this.instantDraw = draw;
  }

  get dpi() {
    return devicePixelRatio;
  }

  getData = (): Pick<GraphCanvasInterface<NodeData, LinkData>, "nodes" | "links"> => {
    return {
      links: this.links,
      nodes: this.nodes,
    };
  };

  fitToView = (
    margin: number = this.graphSettings.zoomToFitMargin,
    duration: number = this.graphSettings.zoomAnimationDuration,
  ) => {
    const area = this.area;
    if (!area) return;

    const bounds = computeGraphBounds(this.nodes);
    if (!bounds) return;

    const graphWidth = bounds.maxX - bounds.minX;
    const graphHeight = bounds.maxY - bounds.minY;
    if (graphWidth === 0 || graphHeight === 0) return;
    const graphCenterX = bounds.minX + graphWidth / 2;
    const graphCenterY = bounds.minY + graphHeight / 2;
    const scale = (1 - margin) / Math.max(graphWidth / this.width, graphHeight / this.height);

    const clampedScale = Math.min(scale, this.graphSettings.zoomExtent?.[1] ?? scale);
    const target = zoomIdentity
      .translate(this.width / 2, this.height / 2)
      .scale(clampedScale)
      .translate(-graphCenterX, -graphCenterY);
    if (!this.graphSettings.zoomAnimation) {
      this.areaTransform = target;
      zoom<HTMLCanvasElement, unknown>().transform(d3Select(area), target);
      this.clearCache(true);
      this.tick();
      return;
    }
    this.animateZoom(area, target, this.areaTransform, duration);
  };

  focusOnNode = (
    nodeId: string | number,
    scale: number = this.graphSettings.zoomToNodeScale,
    duration: number = this.graphSettings.zoomAnimationDuration,
  ) => {
    const area = this.area;
    if (!area) return;

    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    if (node.x == undefined || node.y == undefined) return;

    const target = zoomIdentity
      .translate(this.width / 2, this.height / 2)
      .scale(scale)
      .translate(-node.x, -node.y);
    if (!this.graphSettings.zoomAnimation) {
      this.areaTransform = target;
      zoom<HTMLCanvasElement, unknown>().transform(d3Select(area), target);
      this.clearCache(true);
      this.tick();
      return;
    }
    this.animateZoom(area, target, this.areaTransform, duration);
  };

  exportToSvg = (filename: string = "graph.svg", fit: boolean = false) => {
    exportToSvgSlice.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof exportToSvgSlice>,
      ReturnType<typeof exportToSvgSlice>
    >(this, filename, fit);
  };

  changeData = (
    options: Pick<Partial<GraphCanvasInterface<NodeData, LinkData>>, "links" | "nodes">,
    alpha: number = 0.5,
    clearCache: boolean | GraphCanvasCacheKeys[] = true,
    precompute: boolean = false,
  ) => {
    if (options.links != undefined) this.links = options.links;
    if (options.nodes != undefined) {
      this.nodes = options.nodes;
      this.reconcileImagesCache();
      this._nodeIndex = undefined;
      this._nodeIndexDirty = true;
    }
    if (options.nodes != undefined || options.links != undefined) {
      this.updateData(alpha, clearCache, precompute);
    }
  };

  changeSettings = (
    options: Omit<
      Partial<GraphCanvasInterface<NodeData, LinkData>>,
      "links" | "nodes" | "listeners"
    >,
    clearCache: boolean | GraphCanvasCacheKeys[] = true,
    precompute: boolean = false,
  ) => {
    if (options.graphSettings) {
      this.graphSettings = graphSettingsGetter(options.graphSettings, this.graphSettings);
      const draw = initDraw.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof initDraw>,
        ReturnType<typeof initDraw>
      >(this);
      this.draw = this.initSmartDraw(draw);
      this.instantDraw = draw;
      initZoom.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof initZoom>,
        ReturnType<typeof initZoom>
      >(this, this.areaTransform);
    }
    if (options.forceSettings) {
      this.forceSettings = forceSettingsGetter(options.forceSettings, this.forceSettings);
    }
    if (options.highlightSettings) {
      this.highlightSettings = highlightSettingsGetter(
        options.highlightSettings,
        this.highlightSettings,
      );

      if (clearCache === true) {
        this.clearCache([
          GRAPH_CACHE_TYPE.NodeOptions,
          GRAPH_CACHE_TYPE.NodeText,
          GRAPH_CACHE_TYPE.NodeLabel,
          GRAPH_CACHE_TYPE.LinkOptions,
        ]);
      } else {
        this.clearCache(clearCache);
      }
    }
    if (options.linkSettings) {
      this.linkSettings = linkSettingsGetter(options.linkSettings, this.linkSettings);

      if (clearCache) {
        this.clearCache([GRAPH_CACHE_TYPE.LinkOptions]);
      } else {
        this.clearCache(clearCache);
      }
    }
    if (options.nodeSettings) {
      this.nodeSettings = nodeSettingsGetter(options.nodeSettings, this.nodeSettings);

      if (clearCache) {
        this.clearCache([
          GRAPH_CACHE_TYPE.NodeOptions,
          GRAPH_CACHE_TYPE.NodeText,
          GRAPH_CACHE_TYPE.NodeLabel,
        ]);
      } else {
        this.clearCache(clearCache);
      }
      initSimulationForces.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof initSimulationForces>,
        ReturnType<typeof initSimulationForces>
      >(this);
    }

    if (options.forceSettings) {
      return void this.updateSimulation(precompute);
    }

    this.tick();
  };

  updateRect = () => {
    if (!this.area) return;
    this.areaRect = this.area.getBoundingClientRect();
  };

  updateSize = () => {
    if (!this.area) return;

    const { width, height } = this.root.getBoundingClientRect();
    this.width = width;
    this.height = height;
    this.area.width = this.dpi * this.width;
    this.area.height = this.dpi * this.height;
    this.updateRect();
    this.context = this.area.getContext("2d");
    if (!this.context) throw new Error("couldn't create canvas context");
    this.context.scale(this.dpi, this.dpi);
    this._batchesDirty = true;
    this.instantDraw();
  };

  clearNodeOptionsCache = () => {
    for (let i = 0; i < this.nodeOptionsCache.length; i++) {
      const nodeOptions = this.nodeOptionsCache[i];
      if (nodeOptions) {
        this.nodeOptionsPool.push(nodeOptions);
      }
    }
    this.nodeOptionsCache.length = 0;
    this._nodeIndexDirty = true;
  };

  clearLinkOptionsCache = () => {
    for (let i = 0; i < this.linkOptionsCache.length; i++) {
      const linkOptions = this.linkOptionsCache[i];
      if (linkOptions) {
        this.linkOptionsPool.push(linkOptions);
      }
    }
    this.linkOptionsCache.length = 0;
  };

  clearCache = (keys: boolean | GraphCanvasCacheKeys[]) => {
    this._batchesDirty = true;
    if (keys === true) {
      this.clearNodeOptionsCache();
      this.clearLinkOptionsCache();
      this.cachedNodeLabel.length = 0;
      this.cachedNodeText.length = 0;
    } else if (isArray(keys)) {
      for (const key of keys) {
        switch (key) {
          case GRAPH_CACHE_TYPE.NodeText: {
            this.cachedNodeText.length = 0;
            break;
          }
          case GRAPH_CACHE_TYPE.NodeLabel: {
            this.cachedNodeLabel.length = 0;
            break;
          }
          case GRAPH_CACHE_TYPE.NodeOptions: {
            this.clearNodeOptionsCache();
            break;
          }
          case GRAPH_CACHE_TYPE.LinkOptions: {
            this.clearLinkOptionsCache();
            break;
          }
          default: {
            break;
          }
        }
      }
    }

    updateNodeCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateNodeCache>,
      ReturnType<typeof updateNodeCache>
    >(this);
    updateLinkCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateLinkCache>,
      ReturnType<typeof updateLinkCache>
    >(this);
  };

  protected reconcileImagesCache = () => {
    const cached = Object.keys(this.cachedImages);
    if (cached.length === 0) return;

    const actualImages = new Set<string>();
    for (const node of this.nodes) {
      if (node.image && !(node.image instanceof HTMLImageElement))
        actualImages.add(String(node.image));
    }
    for (const url of cached) {
      if (!actualImages.has(url)) delete this.cachedImages[url];
    }
  };

  tick = () => {
    if (!this.simulationWorking) {
      this.draw();
    }
  };

  restart = (alpha?: number, options?: Partial<PrecomputeForceSettingsInterface>) => {
    if (!this.simulation) return;

    const settings: Required<PrecomputeForceSettingsInterface> = {
      precompute: options?.precompute ?? this.forceSettings.precompute,
      precomputeMaxTimeMs: options?.precomputeMaxTimeMs ?? this.forceSettings?.precomputeMaxTimeMs,
      precomputeMaxTicks:
        options?.precomputeMaxTicks ?? this.forceSettings?.precomputeMaxTicks ?? 300,
      precomputeDisableForcesAfter:
        options?.precomputeDisableForcesAfter ??
        this.forceSettings?.precomputeDisableForcesAfter ??
        false,
    };
    const nextAlpha = this._infiniteSimulation ? this._infiniteSimulationAlpha : (alpha ?? 1);
    if (!settings.precompute) {
      this.simulation.alpha(nextAlpha).restart();
      return;
    }
    if (settings.precomputeDisableForcesAfter) {
      this.forceSettings = forceSettingsGetter({ forces: true }, this.forceSettings);
    }
    initSimulationForces.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initSimulationForces>,
      ReturnType<typeof initSimulationForces>
    >(this);
    this.simulation.stop();
    this.simulation.alpha(nextAlpha);
    const simulation = this.simulation;
    void simulation
      .precompute(settings.precomputeMaxTicks, settings.precomputeMaxTimeMs)
      .then(() => {
        if (this.simulation !== simulation) return;
        if (settings.precomputeDisableForcesAfter) {
          this.forceSettings = forceSettingsGetter({ forces: false }, this.forceSettings);
          initSimulationForces.call<
            GraphCanvas<NodeData, LinkData>,
            Parameters<typeof initSimulationForces>,
            ReturnType<typeof initSimulationForces>
          >(this);
        }
        this._nodeIndexDirty = true;
        simulation.restart();
        this.tick();
      });
  };

  startSimulation = (alpha: number = 0.3) => {
    if (!this.simulation || this._infiniteSimulation) return;
    this._infiniteSimulationAlphaDecay = this.simulation.alphaDecay();
    this._infiniteSimulationAlpha = alpha;
    this._infiniteSimulation = true;
    this.simulation.alphaTarget(0).alpha(alpha).alphaDecay(0).restart();
  };

  stopSimulation = () => {
    if (!this.simulation || !this._infiniteSimulation) return;
    this._infiniteSimulation = false;
    this.simulation.alphaTarget(0).alphaDecay(this._infiniteSimulationAlphaDecay);
  };

  create = () => {
    this.init();
  };

  protected clearState = () => {
    if (this._zoomAnimationRafId != undefined) {
      cancelAnimationFrame(this._zoomAnimationRafId);
      this._zoomAnimationRafId = undefined;
    }
    if (this._zoomEventRafId != undefined) {
      cancelAnimationFrame(this._zoomEventRafId);
      this._zoomEventRafId = undefined;
    }
    this._pendingZoomEvent = undefined;
    this._zoomAnimating = false;
    if (this._debouncedDrawId != undefined) {
      clearTimeout(this._debouncedDrawId);
      this._debouncedDrawId = undefined;
    }
    this._nodeIndex = undefined;
    this._nodeIndexDirty = true;
    this._nodeIndexPoints.length = 0;
    if (this.simulation) {
      this.simulation.destroy();
      this.simulation = undefined;
    }
    this._infiniteSimulation = false;
    this.cachedImages = {};
    this.particles.length = 0;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.root.replaceChildren();
    this.area = undefined;
    this.context = undefined;
    this.container = undefined;
    this.eventAbortController.abort();
    this.eventAbortController = new AbortController();
    if (this._highlightAnimationFrameId != undefined) {
      cancelAnimationFrame(this._highlightAnimationFrameId);
      this._highlightAnimationFrameId = undefined;
    }
    this.selectionAbortController?.abort();
    this.selectionAbortController = undefined;
    this.isDragging = false;
    this.highlightedNode = null;
    this.highlightedLink = null;
    this.highlightedNeighbors = null;
    this.highlightProgress = 0;
    this.highlightStart = null;
    this.highlightPositive = false;
    this.isSelecting = false;
    this.selectionRect = null;
    this.clearNodeOptionsCache();
    this.clearLinkOptionsCache();
    this.cachedNodeLabel.length = 0;
    this.cachedNodeText.length = 0;
    this._batchesDirty = true;
    this._nodeIndexDirty = true;
  };

  destroy = () => {
    this._initialized = false;
    this.clearState();
  };

  precompute = () => {
    initArea.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initArea>,
      ReturnType<typeof initArea>
    >(this);
    updateNodeCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateNodeCache>,
      ReturnType<typeof updateNodeCache>
    >(this);
    updateLinkCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateLinkCache>,
      ReturnType<typeof updateLinkCache>
    >(this);
    initSimulation.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initSimulation>,
      ReturnType<typeof initSimulation>
    >(this);
    this.restart(1);
  };

  protected initSmartDraw = (draw: ReturnType<typeof initDraw>) => {
    const frameInterval = 1000 / this.graphSettings.maxFps;
    let lastDraw = 0;
    return () => {
      if (this._debouncedDrawId != undefined) {
        return;
      }
      const elapsed = performance.now() - lastDraw;
      if (elapsed < frameInterval) {
        this._debouncedDrawId = setTimeout(() => {
          this._debouncedDrawId = undefined;
          lastDraw = performance.now();
          draw();
          this.simulation?.onFramePainted?.();
        }, frameInterval - elapsed);
        return;
      }
      lastDraw = performance.now();
      draw();
      this.simulation?.onFramePainted?.();
    };
  };

  protected getPointerAreaPosition = (event: MouseEvent | TouchEvent) => {
    const position = this._pointerAreaPosition;
    let localX: number;
    let localY: number;
    if ("offsetX" in event) {
      // localX = event.offsetX;
      // localY = event.offsetY;
      const rect = this.areaRect;
      if (!rect) {
        position[0] = 0;
        position[1] = 0;
        return position;
      }
      localX = event.clientX - rect.left;
      localY = event.clientY - rect.top;
    } else {
      const rect = this.areaRect;
      if (!rect) {
        position[0] = 0;
        position[1] = 0;
        return position;
      }
      const clientX = event.touches[0]?.clientX ?? event.changedTouches[0]?.clientX;
      const clientY = event.touches[0]?.clientY ?? event.changedTouches[0]?.clientY;
      localX = clientX - rect.left;
      localY = clientY - rect.top;
    }
    position[0] = (localX - this.areaTransform.x) / this.areaTransform.k;
    position[1] = (localY - this.areaTransform.y) / this.areaTransform.k;
    return position;
  };

  protected updateSimulation = (precompute: boolean = false) => {
    if (!this.simulation) {
      return;
    }
    const simulationFactory = this.forceSettings.simulationWorkerFactory ?? undefined;
    if (simulationFactory !== this._simulationFactory) {
      this._simulationWorkerFailed = false;
      this._simulationFactory = simulationFactory;
      this.simulation.destroy();
      this.simulation = undefined;
      initSimulation.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof initSimulation>,
        ReturnType<typeof initSimulation>
      >(this);
      this.restart(1, { precompute });
      return;
    }
    initSimulationForces.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initSimulationForces>,
      ReturnType<typeof initSimulationForces>
    >(this);
    this.restart(1, { precompute });
  };

  protected init = () => {
    if (this._initialized) return;
    this._initialized = true;
    initArea.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initArea>,
      ReturnType<typeof initArea>
    >(this);
    updateNodeCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateNodeCache>,
      ReturnType<typeof updateNodeCache>
    >(this);
    updateLinkCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateLinkCache>,
      ReturnType<typeof updateLinkCache>
    >(this);
    initSimulation.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initSimulation>,
      ReturnType<typeof initSimulation>
    >(this);
    this.restart(1);
    initDnd.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initDnd>,
      ReturnType<typeof initDnd>
    >(this);
    initZoom.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initZoom>,
      ReturnType<typeof initZoom>
    >(this);
    initResize.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initResize>,
      ReturnType<typeof initResize>
    >(this);
    initSelection.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initSelection>,
      ReturnType<typeof initSelection>
    >(this);
    initPointer.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof initPointer>,
      ReturnType<typeof initPointer>
    >(this);
    updateNodeCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateNodeCache>,
      ReturnType<typeof updateNodeCache>
    >(this);
    updateLinkCache.call<
      GraphCanvas<NodeData, LinkData>,
      Parameters<typeof updateLinkCache>,
      ReturnType<typeof updateLinkCache>
    >(this);
    this.tick();
  };

  protected updateData = (
    alpha: number = 0.5,
    clearCache: boolean | GraphCanvasCacheKeys[] = true,
    precompute: boolean = false,
  ) => {
    if (clearCache) {
      this.clearCache(clearCache);
    }
    if (this.simulation) {
      this.simulation.init({
        nodes: this.nodes,
        links: this.links,
        idGetter: this.nodeSettings.idGetter,
        config: resolveForceConfig(
          this.forceSettings,
          this.nodes,
          this.links,
          this.nodeOptionsCache,
        ),
        maxFps: this.graphSettings.maxFps,
      });
      this.restart(alpha, { precompute });
      initZoom.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof initZoom>,
        ReturnType<typeof initZoom>
      >(this, this.areaTransform);
    }
  };

  protected animateHighlight = (
    node: NodeInterface<NodeData> | undefined,
    link: LinkInterface<NodeData, LinkData> | undefined,
    baseDuration: number = this.highlightSettings.highlightDuration,
  ) => {
    let positive = true;
    if (node && (this.highlightedNode !== node || !this.highlightPositive)) {
      this.highlightedNode = node;
      const neighbors = this._highlightedNeighborsBuffer;
      neighbors.clear();
      if (node.neighbors) {
        for (const neighborId of node.neighbors) {
          neighbors.add(neighborId);
        }
      }
      this.highlightedNeighbors = neighbors;
      this.particles.length = 0;
      this.highlightedLink = null;
      this.highlightProgress = 0;
      this.highlightStart = performance.now();
      this._batchesDirty = true;
    } else if (link && (this.highlightedLink !== link || !this.highlightPositive)) {
      const { sourceId, targetId } = extractLinkPointIds(link);
      this.highlightProgress = 0;
      this.highlightedLink = link;
      const neighbors = this._highlightedNeighborsBuffer;
      neighbors.clear();
      neighbors.add(sourceId);
      neighbors.add(targetId);
      this.highlightedNeighbors = neighbors;
      this.particles.length = 0;
      this.highlightedNode = null;
      this.highlightStart = performance.now();
      this._batchesDirty = true;
    } else if (!node && !link && this.highlightPositive) {
      positive = false;
    } else {
      return;
    }
    this.highlightPositive = positive;
    this.highlightStart = performance.now();
    this._highlightStartProgress = this.highlightProgress;
    const targetProgress = positive ? 1 : 0;
    this._highlightDelta = targetProgress - this.highlightProgress;
    this._highlightDuration = baseDuration * Math.abs(this._highlightDelta);
    if (this._highlightAnimationFrameId != undefined) {
      return;
    }
    this._highlightAnimationFrameId = requestAnimationFrame(this.animateHighlightFrame);
  };

  protected animateHighlightFrame = () => {
    this._highlightAnimationFrameId = undefined;
    const elapsed = performance.now() - (this.highlightStart ?? 0);
    const t = this._highlightDuration === 0 ? 1 : Math.min(elapsed / this._highlightDuration, 1);
    const current = this._highlightStartProgress + this._highlightDelta * t;
    const eased = current < 0.5 ? 4 * current * current * current : 1 - (-2 * current + 2) ** 3 / 2;
    this.highlightProgress = eased;
    if (t < 1 || (this.highlightPositive && this.linkSettings.particles)) {
      this._highlightAnimationFrameId = requestAnimationFrame(this.animateHighlightFrame);
      this.draw();
    } else if (this.highlightPositive) {
    } else {
      this.highlightedNode = null;
      this.highlightedLink = null;
      this.highlightedNeighbors = null;
      this.highlightStart = null;
      this.particles.length = 0;
      this.tick();
    }
  };

  protected onZoom = () => {
    this._zoomEventRafId = undefined;
    const event = this._pendingZoomEvent;
    this._pendingZoomEvent = undefined;
    if (!event) {
      return;
    }
    if (this._zoomAnimating) {
      return;
    }
    this.listeners.onZoom?.call?.(this, event);
    const oldTransform = this.areaTransform;
    this.areaTransform = event.transform;
    if (this.areaTransform.k !== oldTransform.k) {
      if (this.graphSettings.smartCache && this.nodeOptionsCache.length > 0) {
        updateNodeCacheZoom.call<
          GraphCanvas<NodeData, LinkData>,
          Parameters<typeof updateNodeCacheZoom>,
          ReturnType<typeof updateNodeCacheZoom>
        >(this, oldTransform);
      } else {
        updateLinkCache.call<
          GraphCanvas<NodeData, LinkData>,
          Parameters<typeof updateLinkCache>,
          ReturnType<typeof updateLinkCache>
        >(this);
        updateNodeCache.call<
          GraphCanvas<NodeData, LinkData>,
          Parameters<typeof updateNodeCache>,
          ReturnType<typeof updateNodeCache>
        >(this);
      }
    }
    this._batchesDirty = true;
    this.tick();
  };

  protected animateZoom = (
    area: HTMLCanvasElement,
    target: ZoomTransform,
    start: ZoomTransform,
    duration: number,
  ) => {
    this._zoomAnimating = true;
    const startTime = performance.now();
    const animate = () => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const x = start.x + (target.x - start.x) * eased;
      const y = start.y + (target.y - start.y) * eased;
      const k = start.k + (target.k - start.k) * eased;

      this.areaTransform = new ZoomTransform(k, x, y);
      zoom<HTMLCanvasElement, unknown>().transform(d3Select(area), this.areaTransform);
      updateLinkCache.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof updateLinkCache>,
        ReturnType<typeof updateLinkCache>
      >(this);
      updateNodeCache.call<
        GraphCanvas<NodeData, LinkData>,
        Parameters<typeof updateNodeCache>,
        ReturnType<typeof updateNodeCache>
      >(this);
      this.tick();

      if (t < 1) {
        this._zoomAnimationRafId = requestAnimationFrame(animate);
      } else {
        this._zoomAnimationRafId = undefined;
        this._zoomAnimating = false;
        this.clearCache(true);
        this.tick();
      }
    };
    this._zoomAnimationRafId = requestAnimationFrame(animate);
  };
}
