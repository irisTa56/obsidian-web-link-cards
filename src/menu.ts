import type { Editor, Menu } from "obsidian";
import { type CardSettings, cardsOf } from "./cards.ts";
import type { Fetched } from "./fetcher.ts";
import { findLinkLines, type LinkLine } from "./lines.ts";
import { addMarker, makeTitledLink, removeMarker, writeTitle } from "./rewrite.ts";
import type { CardService } from "./service.ts";

export interface MenuContext {
  settings: () => CardSettings;
  service: CardService;
  notice: (text: string) => void;
}

/**
 * Adds the plugin's items to the editor menu, by what the cursor's line holds:
 * on a bare URL, ones that write it as a titled link, with the card marker or
 * without; on a titled link, ones that write the page's title, fetch the card
 * again where the line is a card, and add or remove the marker.
 */
export function addCardItems(menu: Menu, editor: Editor, path: string, context: MenuContext): void {
  const lineIndex = editor.getCursor().line;
  const line = linkLineAt(editor.getValue(), lineIndex);
  if (!line) return;
  const settings = context.settings();
  if (line.kind === "bare") {
    addTitledLinkItems(menu, editor, lineIndex, context);
    return;
  }
  menu.addItem((item) =>
    item
      .setTitle("Write the page's title")
      .setIcon("heading")
      .onClick(() => void writePageTitle(editor, lineIndex, line.url, context)),
  );
  if (cardsOf([line], path, settings).length > 0) {
    menu.addItem((item) =>
      item
        .setTitle("Fetch the card again")
        .setIcon("refresh-cw")
        .onClick(() => void refetch(line.url, context)),
    );
  }
  menu.addItem((item) =>
    item
      .setTitle(line.marked ? "Remove the card marker" : "Add the card marker")
      .setIcon("square-dashed")
      .onClick(() => {
        const current = linkLineAt(editor.getValue(), lineIndex);
        if (current?.kind !== "titled") {
          context.notice(CHANGED);
          return;
        }
        // The item does what its title said, which the line may already show.
        if (current.marked !== line.marked) return;
        const text = editor.getLine(lineIndex);
        editor.setLine(lineIndex, line.marked ? removeMarker(text) : addMarker(text));
      }),
  );
}

/**
 * Adds the items that write the bare URL line as a titled link, with the card
 * marker or without.
 */
export function addTitledLinkItems(
  menu: Menu,
  editor: Editor,
  lineIndex: number,
  context: MenuContext,
): void {
  menu.addItem((item) =>
    item
      .setTitle("Titled link")
      .setIcon("link")
      .onClick(() => writeTitledLink(editor, lineIndex, false, context)),
  );
  menu.addItem((item) =>
    item
      .setTitle("Titled link with the card marker")
      .setIcon("square-dashed")
      .onClick(() => writeTitledLink(editor, lineIndex, true, context)),
  );
}

/**
 * Rewrites the bare URL line as a link named with its URL, with the marker or
 * without, then writes the page's title as its name.
 */
function writeTitledLink(
  editor: Editor,
  lineIndex: number,
  marked: boolean,
  context: MenuContext,
): void {
  // The note may have changed while the menu was open.
  const note = editor.getValue();
  const current = linkLineAt(note, lineIndex);
  if (current?.kind !== "bare") {
    context.notice(CHANGED);
    return;
  }
  const text = makeTitledLink(note, lineIndex, marked);
  if (text === undefined) {
    context.notice("The line would not read as a link to the same URL, so it was left as it was.");
    return;
  }
  editor.setLine(lineIndex, text);
  void writePageTitle(editor, lineIndex, current.url, context);
}

const CHANGED = "The line changed while the menu was open, so it was left as it was.";

function linkLineAt(note: string, lineIndex: number): LinkLine | undefined {
  return findLinkLines(note).find((line) => line.line === lineIndex);
}

/**
 * Fetches the page and writes its title as the line's link name, where the
 * line still holds the same link when the fetch returns.
 */
async function writePageTitle(
  editor: Editor,
  lineIndex: number,
  url: string,
  context: MenuContext,
): Promise<void> {
  const fetched = await context.service.fetchForTitle(url);
  const title = titleOf(fetched);
  if (fetched.kind === "failed") {
    context.notice(`The page's title could not be fetched: ${fetched.reason}`);
    return;
  }
  if (!title) {
    context.notice("The page gives no title.");
    return;
  }
  const note = editor.getValue();
  const current = linkLineAt(note, lineIndex);
  const text = current?.url === url ? writeTitle(note, lineIndex, title) : undefined;
  if (text === undefined) {
    context.notice(
      "The line no longer holds the link, or would not read as it, so it was left as it was.",
    );
    return;
  }
  editor.setLine(lineIndex, text);
}

function titleOf(fetched: Fetched): string | undefined {
  const title =
    fetched.kind === "page" ? fetched.title : fetched.kind === "file" ? fetched.fileName : "";
  // A title of whitespace alone names nothing.
  return title?.trim() ? title : undefined;
}

async function refetch(url: string, context: MenuContext): Promise<void> {
  const fetched = await context.service.refetch(url);
  if (fetched.kind === "failed") context.notice(`The card could not be fetched: ${fetched.reason}`);
}
