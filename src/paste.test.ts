import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Editor, Menu } from "obsidian";
import { DEFAULT_SETTINGS } from "./cards.ts";
import type { Fetched } from "./fetcher.ts";
import { offerTitledLink, type PasteContext, pastedUrl } from "./paste.ts";
import type { CardService } from "./service.ts";

/** A clipboard holding the given data, by format. */
function clipboard(data: Record<string, string>) {
  return { getData: (format: string) => data[format] ?? "" };
}

describe("the URL a paste holds", () => {
  it("is the text, where it is one web URL", () => {
    assert.equal(pastedUrl(clipboard({ "text/plain": "https://a.com/" })), "https://a.com/");
  });

  it("is the text without the whitespace around it", () => {
    assert.equal(pastedUrl(clipboard({ "text/plain": " https://a.com/\n" })), "https://a.com/");
  });

  it("is the URI list's URI where the text is empty", () => {
    const data = { "text/plain": "", "text/uri-list": "https://a.com/" };
    assert.equal(pastedUrl(clipboard(data)), "https://a.com/");
  });

  it("skips the URI list's comment lines", () => {
    const data = { "text/uri-list": "# from Safari\r\nhttps://a.com/\r\n" };
    assert.equal(pastedUrl(clipboard(data)), "https://a.com/");
  });

  it("is the text's where the text and the URI list differ by a trailing slash", () => {
    const data = { "text/plain": "https://a.com", "text/uri-list": "https://a.com/" };
    assert.equal(pastedUrl(clipboard(data)), "https://a.com");
  });

  it("is none where the text is not a URL, whatever the URI list holds", () => {
    const data = { "text/plain": "see https://a.com/", "text/uri-list": "https://a.com/" };
    assert.equal(pastedUrl(clipboard(data)), undefined);
  });

  it("is none for more than one URL", () => {
    assert.equal(
      pastedUrl(clipboard({ "text/plain": "https://a.com/ https://b.com/" })),
      undefined,
    );
    const list = { "text/uri-list": "https://a.com/\r\nhttps://b.com/" };
    assert.equal(pastedUrl(clipboard(list)), undefined);
  });

  it("is none for a URL that is not http or https", () => {
    assert.equal(pastedUrl(clipboard({ "text/plain": "ftp://a.com/" })), undefined);
    assert.equal(pastedUrl(clipboard({ "text/uri-list": "file:///a.txt" })), undefined);
  });

  it("is none for an empty clipboard, or none at all", () => {
    assert.equal(pastedUrl(clipboard({})), undefined);
    assert.equal(pastedUrl(null), undefined);
  });
});

interface Paste {
  /** The note, with `|` where the cursor is, or `|...|` around the selection. */
  note: string;
  data?: Record<string, string>;
  /** More cursors than the one the note marks. */
  cursors?: number;
  taken?: boolean;
  /** Where the cursor shows; none where that cannot be told. */
  place?: { x: number; y: number } | null;
}

const cursorDocument = { name: "the cursor's" } as unknown as Document;
const windowDocument = { name: "the window's" } as unknown as Document;

/** Pastes into a note and returns what came of it. */
function paste({
  note,
  data = { "text/plain": "https://a.com/" },
  cursors = 1,
  taken = false,
  place = { x: 10, y: 20 },
}: Paste) {
  const from = note.indexOf("|");
  const to = note.indexOf("|", from + 1);
  const selected = to !== -1;
  const plain = note.replaceAll("|", "");
  const lines = plain.split("\n");
  const line = plain.slice(0, from).split("\n").length - 1;
  const ch = from - plain.lastIndexOf("\n", from - 1) - 1;
  const editor = {
    getValue: () => lines.join("\n"),
    getLine: (n: number) => lines[n] ?? "",
    setLine: (n: number, text: string) => {
      lines[n] = text;
    },
    getCursor: () => ({ line, ch }),
    listSelections: () =>
      Array.from({ length: cursors }, () => ({ anchor: { line, ch }, head: { line, ch } })),
    somethingSelected: () => selected,
    replaceSelection: (text: string) => {
      const current = lines[line] ?? "";
      lines[line] = current.slice(0, ch) + text + current.slice(ch);
    },
  };
  const event = {
    clipboardData: clipboard(data),
    defaultPrevented: taken,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
  const items = new Map<string, () => void>();
  const shown: { x: number; y: number; doc: Document | undefined }[] = [];
  const menu = {
    addItem: (build: (item: unknown) => void) => {
      let title = "";
      const item = {
        setTitle: (t: string) => ((title = t), item),
        setIcon: () => item,
        onClick: (fn: () => void) => items.set(title, fn),
      };
      build(item);
      return menu;
    },
    showAtPosition: (position: { x: number; y: number }, doc?: Document) => {
      shown.push({ ...position, doc });
      return menu;
    },
  };
  const context: PasteContext = {
    settings: () => DEFAULT_SETTINGS,
    service: {
      fetchForTitle: () => new Promise<Fetched>(() => {}),
    } as unknown as CardService,
    notice: () => {},
    newMenu: () => menu as unknown as Menu,
    cursorPlace: () => (place ? { ...place, doc: cursorDocument } : undefined),
    window: () =>
      ({ innerWidth: 300, innerHeight: 600, document: windowDocument }) as unknown as Window,
  };
  offerTitledLink(event as unknown as ClipboardEvent, editor as unknown as Editor, context);
  return { lines, taken: event.defaultPrevented, items, shown };
}

describe("a URL pasted on an empty line", () => {
  it("is written as pasted, with a menu of the titled link items", () => {
    const result = paste({ note: "Intro\n\n|\n\nOutro" });
    assert.equal(result.taken, true);
    assert.deepEqual(result.lines, ["Intro", "", "https://a.com/", "", "Outro"]);
    assert.deepEqual([...result.items.keys()], ["Titled link", "Titled link with the card marker"]);
    assert.equal(result.shown.length, 1);
  });

  it("is rewritten by an item as the editor menu's would", () => {
    const result = paste({ note: "|", data: { "text/plain": "https://a.com/" } });
    result.items.get("Titled link with the card marker")?.();
    assert.deepEqual(result.lines, ["[https://a.com/](https://a.com/) <!-- card -->"]);
  });
});

describe("the menu shown on a paste", () => {
  it("is at the cursor", () => {
    const result = paste({ note: "|", place: { x: 10, y: 20 } });
    assert.deepEqual(result.shown, [{ x: 10, y: 20, doc: cursorDocument }]);
  });

  it("is at a fixed place in the window where the cursor's place cannot be told", () => {
    const result = paste({ note: "|", place: null });
    assert.deepEqual(result.shown, [{ x: 150, y: 200, doc: windowDocument }]);
  });
});

describe("a paste left to Obsidian", () => {
  const cases: [string, Paste][] = [
    ["one another handler took", { note: "|", taken: true }],
    ["of text that is not one URL", { note: "|", data: { "text/plain": "a https://a.com/" } }],
    ["over a selection", { note: "|https://b.com/|" }],
    ["over a selection of spaces", { note: "|  |" }],
    ["with more than one cursor", { note: "|", cursors: 2 }],
    ["on a line holding text", { note: "See |" }],
    ["between angle brackets", { note: "<|>" }],
    ["before a card marker", { note: "|<!-- card -->" }],
    ["in a list item", { note: "- |" }],
    ["in a quote", { note: "> |" }],
    ["in a fenced code block", { note: "```\n|\n```" }],
    ["indented as code", { note: "    |" }],
    ["in the frontmatter", { note: "---\n|\n---\nBody" }],
    ["in a comment", { note: "%%\n|\n%%" }],
    ["in a math block", { note: "$$\n|\n$$" }],
    ["after a tab, which indents it as code", { note: "\t|" }],
    [
      "of a URL Markdown would not read whole",
      { note: "|", data: { "text/plain": "https://a.com/." } },
    ],
  ];
  for (const [name, input] of cases) {
    it(`is ${name}`, () => {
      const result = paste(input);
      assert.equal(result.taken, input.taken ?? false);
      assert.deepEqual(result.lines, input.note.replaceAll("|", "").split("\n"));
      assert.equal(result.shown.length, 0);
    });
  }

  it("is not one on a line of spaces, which the URL is written after", () => {
    const result = paste({ note: "  |" });
    assert.equal(result.taken, true);
    assert.deepEqual(result.lines, ["  https://a.com/"]);
  });

  it("is not one on the line after a paragraph's, which reads as a link-only line", () => {
    const result = paste({ note: "Text\n|" });
    assert.equal(result.taken, true);
    assert.deepEqual(result.lines, ["Text", "https://a.com/"]);
  });
});
