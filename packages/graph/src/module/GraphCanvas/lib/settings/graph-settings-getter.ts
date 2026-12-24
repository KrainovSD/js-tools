import { GRAPH_SETTINGS } from "../../constants";
import type { GraphSettingsInterface } from "../../types/graph-settings";

export function graphSettingsGetter<NodeData extends Record<string, unknown>>(
  settings: GraphSettingsInterface<NodeData> | undefined,
  prevSettings?: Required<GraphSettingsInterface<NodeData>>,
): Required<GraphSettingsInterface<NodeData>> {
  const newSettings = { ...(prevSettings ?? GRAPH_SETTINGS), ...settings };
  newSettings.maxFps = Math.max(1, newSettings.maxFps);
  return newSettings;
}
