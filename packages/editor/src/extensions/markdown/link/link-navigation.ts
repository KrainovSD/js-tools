import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { normalizeUrl } from "@/lib/utils";
import { getHeaderId } from "../header/header-lib";
import {
  CODE_OF_HASH,
  NAME_OF_AUTO_LINK,
  NAME_OF_LINK,
  NAME_OF_SHORT_LINK,
  NAME_OF_URL,
} from "../markdown-model";
import { MarkdownState } from "../markdown-state";
import { type LinkEntry, parseLink } from "./link-lib";

export type { LinkEntry } from "./link-lib";

export function getLinkAt(state: EditorState, pos: number): LinkEntry | undefined {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  while (node) {
    switch (node.name) {
      case NAME_OF_LINK:
        return parseLink(state, node);
      case NAME_OF_SHORT_LINK: {
        const text = state.doc.sliceString(node.from + 2, node.to - 2);
        return { from: node.from, to: node.to, text, url: text };
      }
      case NAME_OF_AUTO_LINK: {
        const url = state.doc.sliceString(node.from + 1, node.to - 1);
        return { from: node.from, to: node.to, text: url, url };
      }
      case NAME_OF_URL: {
        const url = state.doc.sliceString(node.from, node.to);
        return { from: node.from, to: node.to, text: url, url };
      }
      default:
        break;
    }
    node = node.parent;
  }
  return undefined;
}

export function navigateToHeader(view: EditorView, link: string, from: number, to: number) {
  const position = view.state
    .field(MarkdownState)
    .getHeaders(view.state, true)
    .find((header) => header.id === getHeaderId(link))?.lineStart;
  if (position == undefined) {
    view.dispatch({ selection: { anchor: from, head: to }, userEvent: "select" });
    view.focus();
    return;
  }
  view.dispatch({
    selection: { anchor: position, head: position },
    effects: EditorView.scrollIntoView(position, { y: "center" }),
  });
  view.focus();
}

export function openLinkAtCursor(view: EditorView): boolean {
  const entry = getLinkAt(view.state, view.state.selection.main.head);
  if (!entry) {
    return false;
  }
  if (entry.url.charCodeAt(0) === CODE_OF_HASH) {
    navigateToHeader(view, entry.url, entry.from + 1, entry.from + 1 + entry.text.length);
    return true;
  }
  window.open(normalizeUrl(entry.url), "_blank");
  return true;
}
