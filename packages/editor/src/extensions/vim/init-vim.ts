import { type Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { drawSelection } from "@codemirror/view";
import { NewLineNumbers } from "./new-line-numbers";

type VimApi = {
  map: (lhs: string, rhs: string, ctx: "normal" | "insert" | "visual") => void;
  unmap: (lhs: string, ctx: "normal" | "insert" | "visual" | undefined) => void;
  defineAction: (name: string, fn: (cm: { cm6: EditorView }) => void) => void;
  mapCommand: (
    keys: string,
    type: string,
    name: string,
    args: Record<string, unknown> | undefined,
    extra: Record<string, unknown>,
  ) => void;
  vimKeyFromEvent: (e: KeyboardEvent, vim?: unknown) => string | undefined;
};
export type VimMode = "normal" | "insert" | "visual";
export type VimMapping = [string, string, VimMode];
export type VimUnMapping = [string, VimMode | undefined];
export type VimOptions = {
  mappings?: VimMapping[];
  unMappings?: VimUnMapping[];
};
export type VimGetter = (enabled: boolean) => Promise<Extension>;

export function NewVim(opts: VimOptions | undefined): VimGetter {
  const mergedSettings: VimOptions = {
    mappings: [...(DefaultOptions.mappings ?? []), ...(opts?.mappings ?? [])],
    unMappings: [...(DefaultOptions.unMappings ?? []), ...(opts?.unMappings ?? [])],
  };
  return async (enabled) => {
    if (!enabled) return [];
    const { vim, Vim } = await import("@replit/codemirror-vim");
    registerVimMappings(Vim as VimApi, mergedSettings);
    return [vim({ status: true }), drawSelection(), NewLineNumbers()];
  };
}

let vimMappingsRegistered = false;

const DefaultOptions: VimOptions = {
  mappings: [
    ["H", "4h", "normal"],
    ["L", "4l", "normal"],
    ["J", "4j", "normal"],
    ["K", "4k", "normal"],
    ["H", "4h", "visual"],
    ["L", "4l", "visual"],
    ["J", "4j", "visual"],
    ["K", "4k", "visual"],
    ["jk", "<Esc>", "insert"],
  ],
  unMappings: [["<Space>", undefined]],
};

function registerVimMappings(vimApi: VimApi, settings: VimOptions) {
  if (vimMappingsRegistered) return;
  vimMappingsRegistered = true;
  disableLayoutTransliteration(vimApi);
  for (const r of settings?.mappings ?? []) {
    vimApi.map(r[0], r[1], r[2]);
  }
  for (const r of settings?.unMappings ?? []) {
    vimApi.unmap(r[0], r[1]);
  }
  vimApi.defineAction("openLink", (cm) => {
    void import("@/extensions/markdown/link/link-navigation").then((module) => {
      module.openLinkAtCursor(cm.cm6);
    });
  });
  vimApi.mapCommand("<Space>gd", "action", "openLink", undefined, { context: "normal" });
}

function disableLayoutTransliteration(vimApi: VimApi) {
  const original = vimApi.vimKeyFromEvent;
  vimApi.vimKeyFromEvent = (event, vim) => {
    if (event.key?.length !== 1 || event.key.charCodeAt(0) <= 128) {
      return original(event, vim);
    }
    const stripped: KeyboardEvent = {
      key: event.key,
      code: "",
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
    } as KeyboardEvent;
    return original(stripped, vim);
  };
}
