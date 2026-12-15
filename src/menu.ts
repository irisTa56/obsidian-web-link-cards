import type { Editor, Menu } from "obsidian";
import { type CardSettings, cardsOf, isInFolders } from "./cards.ts";
import type { Fetched } from "./fetcher.ts";
import { findLinkLines, type LinkLine } from "./lines.ts";
import { addMarker, makeCard, removeMarker, writeTitle } from "./rewrite.ts";
import type { CardService } from "./service.ts";

export interface MenuContext {
  settings: () => CardSettings;
  service: CardService;
  notice: (text: string) => void;
}

/**
 * Adds the items that make and unmake cards to the editor menu, by what the
 * cursor's line holds.
 */
export function addCardItems(menu: Menu, editor: Editor, path: string, context: MenuContext): void {
  const lineIndex = editor.getCursor().line;
  const line = linkLineAt(editor.getValue(), lineIndex);
  if (!line) return;
  const settings = context.settings();
  if (line.kind === "bare") {
    menu.addItem((item) =>
      item
        .setTitle("Make a card")
        .setIcon("square-dashed")
        .onClick(() => {
          // The note may have changed while the menu was open.
          const note = editor.getValue();
          const current = linkLineAt(note, lineIndex);
          if (current?.kind !== "bare") {
            context.notice(CHANGED);
            return;
          }
          const text = makeCard(note, lineIndex, isInFolders(path, context.settings().folders));
          if (text === undefined) {
            context.notice(
              "The line would not read as a link to the same URL, so it was left as it was.",
            );
            return;
          }
          editor.setLine(lineIndex, text);
          void writePageTitle(editor, lineIndex, current.url, context);
        }),
    );
    return;
  }
  const isCard = cardsOf([line], path, settings).length > 0;
  if (isCard) {
    menu.addItem((item) =>
      item
        .setTitle("Write the page's title")
        .setIcon("heading")
        .onClick(() => void writePageTitle(editor, lineIndex, line.url, context)),
    );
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
