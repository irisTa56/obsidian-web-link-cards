import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EditorState, StateField } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { JSDOM } from "jsdom";
import { editorViews } from "./views.ts";

// CodeMirror's view reads the browser's globals when an editor is built.
const { window } = new JSDOM("", { pretendToBeVisual: true });
for (const name of [
  "window",
  "document",
  "Node",
  "HTMLElement",
  "Window",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const) {
  Object.defineProperty(globalThis, name, { value: window[name], configurable: true });
}
// jsdom lays nothing out, so every range of text is given one rectangle.
const rect = { left: 12, right: 12, top: 30, bottom: 46, width: 0, height: 16, x: 12, y: 30 };
window.document.createRange = () =>
  ({
    setStart() {},
    setEnd() {},
    getClientRects: () => [rect],
    getBoundingClientRect: () => rect,
  }) as unknown as Range;

/** The editor a CodeMirror state belongs to, as Obsidian's `editorInfoField` gives it. */
const editorField = StateField.define<object | undefined>({
  create: () => undefined,
  update: (value) => value,
});

const views = editorViews<object>((state) => state.field(editorField, false));

/** Builds a CodeMirror view of a line holding a URL, the cursor after it, for the editor. */
function openView(editor: object): EditorView {
  return new EditorView({
    state: EditorState.create({
      doc: "https://a.com/",
      selection: { anchor: 14 },
      extensions: [editorField.init(() => editor), views.extension],
    }),
    parent: window.document.body,
  });
}

describe("where an editor's cursor shows", () => {
  it("is where its CodeMirror view shows the cursor, in the view's document", () => {
    const editor = {};
    const view = openView(editor);
    assert.deepEqual(views.cursorPlace(editor), { x: 12, y: 46, doc: window.document });
    view.destroy();
  });

  it("cannot be told for an editor with no view", () => {
    const view = openView({});
    assert.equal(views.cursorPlace({}), undefined);
    view.destroy();
  });

  it("cannot be told once the editor's view is gone", () => {
    const editor = {};
    openView(editor).destroy();
    assert.equal(views.cursorPlace(editor), undefined);
  });
});
