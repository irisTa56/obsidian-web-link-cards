import type { EditorState, Extension } from "@codemirror/state";
import { type EditorView, ViewPlugin } from "@codemirror/view";

export interface EditorViews<E extends object> {
  /** The editor extension that keeps each editor's CodeMirror view. */
  extension: Extension;
  /**
   * Where the editor's cursor shows on the screen, and the document it shows
   * in; undefined where the editor has no view, or the view cannot tell.
   */
  cursorPlace: (editor: E) => { x: number; y: number; doc: Document } | undefined;
}

/**
 * Keeps the CodeMirror view behind each editor, the editor read from the
 * view's state, so the cursor's place on the screen can be told from an
 * editor, which gives none itself.
 */
export function editorViews<E extends object>(
  editorOf: (state: EditorState) => E | undefined,
): EditorViews<E> {
  const views = new WeakMap<E, EditorView>();
  const extension = ViewPlugin.define((view) => {
    const editor = editorOf(view.state);
    if (editor) views.set(editor, view);
    return {
      destroy: () => {
        if (editor && views.get(editor) === view) views.delete(editor);
      },
    };
  });
  return {
    extension,
    cursorPlace: (editor) => {
      const view = views.get(editor);
      const coords = view?.coordsAtPos(view.state.selection.main.head);
      if (!view || !coords) return undefined;
      return { x: coords.left, y: coords.bottom, doc: view.dom.ownerDocument };
    },
  };
}
