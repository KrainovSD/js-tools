import type { EditorView } from "@codemirror/view";

export function moveLineUp(view: EditorView): boolean {
  return moveLine(view, -1);
}

export function moveLineDown(view: EditorView): boolean {
  return moveLine(view, 1);
}

function moveLine(view: EditorView, direction: -1 | 1): boolean {
  const { state } = view;
  const range = state.selection.main;
  const fromLine = state.doc.lineAt(range.from);
  const toLine = state.doc.lineAt(range.to);
  const targetNumber = direction === 1 ? toLine.number + 1 : fromLine.number - 1;
  if (targetNumber < 1 || targetNumber > state.doc.lines) return false;
  const targetLine = state.doc.line(targetNumber);

  const blockText = state.doc.sliceString(fromLine.from, toLine.to);
  const from = direction === 1 ? fromLine.from : targetLine.from;
  const to = direction === 1 ? targetLine.to : toLine.to;
  const insert =
    direction === 1 ? `${targetLine.text}\n${blockText}` : `${blockText}\n${targetLine.text}`;
  const shift = (targetLine.text.length + 1) * direction;

  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: range.anchor + shift, head: range.head + shift },
    scrollIntoView: true,
    userEvent: "move.line",
  });
  return true;
}
