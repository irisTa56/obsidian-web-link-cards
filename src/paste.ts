import type { Editor, Menu } from "obsidian";
import { findLinkLines, isWebUrl } from "./lines.ts";
import { addTitledLinkItems, type MenuContext } from "./menu.ts";

export interface PasteContext extends MenuContext {
  newMenu: () => Menu;
  /** Where the editor's cursor shows, and the document it shows in; undefined where that cannot be told. */
  cursorPlace: (editor: Editor) => { x: number; y: number; doc: Document } | undefined;
  /** The window the paste is made in. */
  window: () => Window;
}

/**
 * Takes the paste of a URL on an empty line, writes the URL as pasted, and
 * shows a menu of the items that write it as a titled link; leaves any other
 * paste to Obsidian.
 */
export function offerTitledLink(evt: ClipboardEvent, editor: Editor, context: PasteContext): void {
  if (evt.defaultPrevented) return;
  const url = pastedUrl(evt.clipboardData);
  if (url === undefined || !offered(editor, url)) return;
  evt.preventDefault();
  editor.replaceSelection(url);
  const menu = context.newMenu();
  addTitledLinkItems(menu, editor, editor.getCursor().line, context);
  const place = context.cursorPlace(editor);
  if (place) {
    menu.showAtPosition({ x: place.x, y: place.y }, place.doc);
    return;
  }
  const win = context.window();
  menu.showAtPosition({ x: win.innerWidth / 2, y: win.innerHeight / 3 }, win.document);
}

/**
 * Whether the URL, pasted at the one cursor on a line of spaces and tabs with
 * nothing selected, makes the line one that holds only the bare URL.
 */
function offered(editor: Editor, url: string): boolean {
  if (editor.listSelections().length !== 1 || editor.somethingSelected()) return false;
  const { line, ch } = editor.getCursor();
  const text = editor.getLine(line);
  if (!/^[ \t]*$/.test(text)) return false;
  const lines = editor.getValue().split("\n");
  lines[line] = text.slice(0, ch) + url + text.slice(ch);
  const read = findLinkLines(lines.join("\n")).find((linkLine) => linkLine.line === line);
  return read?.kind === "bare" && read.url === url;
}

/** The part of a paste's clipboard the plugin reads. */
export interface Clipboard {
  getData(format: string): string;
}

/**
 * The one `http` or `https` URL the paste holds and nothing else, read from
 * its text, or from its URI list where the text is empty.
 */
export function pastedUrl(clipboard: Clipboard | null): string | undefined {
  if (!clipboard) return undefined;
  const text = clipboard.getData("text/plain").trim();
  // Where both hold a URL, the text is taken as the string the user copied.
  const candidates = text
    ? [text]
    : clipboard
        .getData("text/uri-list")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"));
  if (candidates.length !== 1) return undefined;
  const [url = ""] = candidates;
  return !/\s/.test(url) && isWebUrl(url) ? url : undefined;
}
