<script setup lang="ts">
  import { VUploadOutlined } from "@krainovsd/vue-icons";
  import {
    THEME_CONFIG,
    VFileDrop,
    VRadio,
    VText,
    VThemeProvider,
    useWatchDebug,
  } from "@krainovsd/vue-ui";
  import "@krainovsd/vue-ui/styles.css";
  import { computed, onMounted, onUnmounted, ref, shallowRef, useTemplateRef, watch } from "vue";
  import type {
    ForceSettingsInterface,
    GraphCanvas,
    GraphCanvasInterface,
    HighlightSettingsInterface,
    LinkOptionsInterface,
    LinkSettingsInterface,
    NodeOptionsInterface,
    NodeSettingsInterface,
  } from "../module/GraphCanvas";
  import Graph from "./components/Graph.vue";
  import Info from "./components/Info.vue";
  import Settings from "./components/Settings.vue";
  import ToolPanel from "./components/ToolPanel.vue";
  import { DEFAULT_SETTINGS } from "./constants";
  import "./global.scss";
  import { prepareData } from "./lib";
  import { customMock, d3Mock, infraMock, stressMock } from "./mock";
  import type { Graph as GraphData, GraphMode, LinkData, Node, NodeData } from "./types";

  const dataArray: {
    id: number;
    label: string;
    data: Pick<GraphCanvasInterface<NodeData, LinkData>, "nodes" | "links">;
  }[] = [
    { data: d3Mock, id: 1, label: "D3 example" },
    { data: stressMock, id: 2, label: "Стресс" },
    { data: infraMock, id: 3, label: "Инфра" },
    { data: customMock, id: 4, label: "Кастомный" },
  ];
  const dataRef = ref(1);
  const uploadedGraph = shallowRef<GraphData | null>(null);
  const hasDrag = ref(false);
  const dragController = new AbortController();

  const graphData = computed(
    () => uploadedGraph.value ?? dataArray.find((d) => d.id === dataRef.value)?.data,
  );
  const selectedNode = ref<Node | null>(null);

  async function importGraph(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as Partial<GraphData>;
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.links)) {
        console.error("Ожидается JSON вида { nodes: [...], links: [...] }");
        return;
      }
      selectedNode.value = null;
      uploadedGraph.value = prepareData(
        { nodes: parsed.nodes, links: parsed.links },
        { clone: false, label: undefined },
      );
      dataRef.value = 0;
    } catch (error) {
      console.error("Не удалось разобрать JSON графа", error);
    }
  }

  function onDropImport(files: File[]) {
    hasDrag.value = false;
    const file = files[0];
    if (file != undefined) {
      void importGraph(file);
    }
  }

  const modeArray: { id: GraphMode; label: string }[] = [
    { id: "custom", label: "Custom" },
    { id: "performance", label: "Performance" },
    { id: "static", label: "Static" },
  ];
  const modeRef = ref<GraphMode>("custom");

  const forceSettings = ref<Partial<ForceSettingsInterface<NodeData, LinkData>>>(
    DEFAULT_SETTINGS.forceSettings,
  );
  const highlightSettings = ref<Partial<HighlightSettingsInterface>>(
    DEFAULT_SETTINGS.highlightSettings,
  );
  const nodeSettings = ref<Partial<NodeSettingsInterface<NodeData, LinkData>>>(
    DEFAULT_SETTINGS.nodeSettings,
  );
  const linkSettings = ref<Partial<LinkSettingsInterface<NodeData, LinkData>>>(
    DEFAULT_SETTINGS.linkSettings,
  );
  const nodeOptions = ref<Partial<NodeOptionsInterface<NodeData, LinkData>>>(
    DEFAULT_SETTINGS.nodeOptions,
  );
  const linkOptions = ref<Partial<LinkOptionsInterface<NodeData, LinkData>>>(
    DEFAULT_SETTINGS.linkOptions,
  );

  const rootRef = useTemplateRef("root");

  type WorkerSimulationMode = "off" | "d3" | "wasm" | "async-wasm";

  const workerSimulationMode = ref<WorkerSimulationMode>("off");

  function makeSimulationWorkerFactory(mode: WorkerSimulationMode): (() => Worker) | undefined {
    if (mode === "d3") {
      return () =>
        new Worker(new URL("../module/GraphCanvas/simulation-worker", import.meta.url), {
          type: "module",
        });
    }
    if (mode === "wasm") {
      return () =>
        new Worker(new URL("./wasm/wasm-simulation-worker", import.meta.url), {
          type: "module",
        });
    }
    if (mode === "async-wasm") {
      return () =>
        new Worker(new URL("./async-wasm/async-wasm-simulation-worker", import.meta.url), {
          type: "module",
        });
    }
    return undefined;
  }

  const simulationWorker = computed({
    get: () => workerSimulationMode.value,
    set: (mode: WorkerSimulationMode) => {
      workerSimulationMode.value = mode;
      forceSettings.value = {
        ...forceSettings.value,
        simulationWorkerFactory: makeSimulationWorkerFactory(mode),
      };
    },
  });

  const graphRef = useTemplateRef<InstanceType<typeof Graph>>("graph");
  const graphController = computed<GraphCanvas<NodeData, LinkData> | undefined>(
    () => graphRef.value?.graphController as GraphCanvas<NodeData, LinkData> | undefined,
  );
  const avgFps = computed(() => graphRef.value?.avgFps ?? 0);
  const avgDraw = computed(() => graphRef.value?.avgDraw ?? 0);
  const avgSim = computed(() => graphRef.value?.avgSim ?? 0);

  watch(modeRef, () => {
    selectedNode.value = null;
  });

  function clearSettings() {
    workerSimulationMode.value = "off";
    forceSettings.value = DEFAULT_SETTINGS.forceSettings;
    highlightSettings.value = DEFAULT_SETTINGS.highlightSettings;
    nodeSettings.value = DEFAULT_SETTINGS.nodeSettings;
    linkSettings.value = DEFAULT_SETTINGS.linkSettings;
    nodeOptions.value = DEFAULT_SETTINGS.nodeOptions;
    linkOptions.value = DEFAULT_SETTINGS.linkOptions;
  }

  onMounted(() => {
    window.addEventListener(
      "dragenter",
      () => {
        hasDrag.value = true;
      },
      { signal: dragController.signal },
    );
  });

  onUnmounted(() => {
    dragController.abort();
  });

  watch(dataRef, (data) => {
    if (data !== 0) {
      uploadedGraph.value = null;
    }
  });

  useWatchDebug(
    () => ({ nodes: graphData.value?.nodes?.length, links: graphData.value?.links?.length }),
    {
      caption: "data",
    },
  );
</script>

<template>
  <VThemeProvider :theme-config="THEME_CONFIG" :theme="'dark'" :font-size="14">
    <div ref="root" :class="$style.base">
      <VFileDrop
        :class="[$style.fileDrop, hasDrag && $style.fileDrop_active]"
        @leave="hasDrag = false"
        @upload="onDropImport"
      >
        <template #over>
          <div :class="$style.mask">
            <VUploadOutlined />
          </div>
        </template>
      </VFileDrop>
      <div :class="$style.data">
        <VText :size="'small'" :type="'secondary'"> Тип: </VText>
        <VRadio
          v-for="mode in modeArray"
          :key="mode.id"
          v-model="modeRef"
          :name="'mode'"
          :value="mode.id"
        >
          {{ mode.label }}
        </VRadio>
        <div :class="$style.separator" />

        <VText :size="'small'" :type="'secondary'"> Данные: </VText>
        <VRadio
          v-for="data in dataArray"
          :key="data.id"
          v-model="dataRef"
          :name="'data'"
          :value="data.id"
        >
          {{ data.label }}
        </VRadio>
      </div>
      <div :class="$style.stats">
        fps: {{ avgFps.toFixed(2) }} | draw: {{ avgDraw.toFixed(2) }} ms | sim:
        {{ avgSim.toFixed(2) }} ms
      </div>
      <Graph
        v-if="graphData"
        ref="graph"
        v-model:selected-node="selectedNode"
        :graph="graphData"
        :mode="modeRef"
        :force-settings="forceSettings"
        :highlight-settings="highlightSettings"
        :link-options="linkOptions"
        :link-settings="linkSettings"
        :node-options="nodeOptions"
        :node-settings="nodeSettings"
      />
      <Settings
        v-if="modeRef === 'custom'"
        v-model:force-settings="forceSettings"
        v-model:highlight-settings="highlightSettings"
        v-model:link-options="linkOptions"
        v-model:link-settings="linkSettings"
        v-model:node-options="nodeOptions"
        v-model:node-settings="nodeSettings"
        :root="rootRef"
        @cancel="clearSettings"
      />
      <Info :mount-root="rootRef" :selected-node="selectedNode" />
      <ToolPanel v-model:worker-simulation="simulationWorker" :graph-controller="graphController" />
    </div>
  </VThemeProvider>
</template>

<style lang="scss" module>
  .base {
    display: flex;
    gap: var(--ksd-padding);
    width: 100%;
    height: 100%;
  }

  .data {
    position: absolute;
    padding: var(--ksd-padding);
    bottom: 20px;
    left: 20px;
    display: flex;
    flex-direction: column;
    gap: var(--ksd-padding-xxs);
    background-color: #1f1f1f;
    border: 1px solid var(--ksd-border-color);
    z-index: 1;
  }

  .separator {
    height: 1px;
    background-color: var(--ksd-border-color);
    margin: var(--ksd-padding-xxs) 0;
  }

  .mask {
    display: flex;
    width: 100%;
    height: 100%;
    background: var(--ksd-bg-mask-color);
    align-items: center;
    justify-content: center;
    pointer-events: none;
    font-size: 50px;
    color: var(--ksd-accent-color);
  }

  .fileDrop {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 2;

    &_active {
      pointer-events: all;
    }
  }

  .stats {
    position: absolute;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    padding: var(--ksd-padding-xxs) var(--ksd-padding);
    background-color: #1f1f1f;
    border: 1px solid var(--ksd-border-color);
    border-radius: var(--ksd-border-radius);
    z-index: 1;
  }
</style>
