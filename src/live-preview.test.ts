import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EditorSelection, EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration, Direction, EditorView } from "@codemirror/view";
import { JSDOM } from "jsdom";
import { type CardSettings, DEFAULT_SETTINGS } from "./cards.ts";
import { livePreviewCards } from "./live-preview.ts";
import type { Page } from "./fetcher.ts";
import { CardService } from "./service.ts";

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
window.document.createRange = () =>
  ({
    setStart() {},
    setEnd() {},
    getClientRects: () => [],
    getBoundingClientRect: () => window.document.body.getBoundingClientRect(),
  }) as unknown as Range;

const note = [
  "Intro",
  "",
  "[A](https://a.com/) <!-- card -->",
  "",
  "[B](https://b.com/) <!-- card -->",
  "",
  "[C](https://c.com/)",
].join("\n");

/** The editor lines that show a card line's Markdown. */
const markdownLines = (view: EditorView) =>
  [...view.dom.querySelectorAll<HTMLElement>(".cm-line")].filter((line) =>
    line.textContent?.includes("<!-- card -->"),
  );

/** Presses a key in the editor, as a keyboard would. */
const press = (view: EditorView, key: string, shiftKey = false) =>
  view.contentDOM.dispatchEvent(
    new window.KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }),
  );

/**
 * Gives pending timers a moment to run, before a check that something has not
 * changed; a check that something has changed waits with `eventually`.
 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/**
 * Retries `check` until it passes, or throws its last failure after a second:
 * a change of focus reaches the cards only through CodeMirror's timer and the
 * plugin's, which a loaded machine can hold past any fixed wait.
 */
async function eventually(check: () => void) {
  const end = Date.now() + 1000;
  for (;;) {
    try {
      return check();
    } catch (error) {
      if (Date.now() >= end) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/**
 * Focuses an editor whose line `card`, `note`'s first card line by default, is a
 * card, and waits until its cards know it, as the cursor on that line showing
 * its Markdown tells; leaves the cursor at the start.
 */
async function focusEditor(view: EditorView, card = 3) {
  view.dispatch({ selection: { anchor: view.state.doc.line(card).from } });
  view.focus();
  await eventually(() => assert.equal(markdownLines(view).length, 1));
  view.dispatch({ selection: { anchor: 0 } });
}

/** Stands in for Obsidian's editor mode, which a transaction can switch. */
const setLivePreview = StateEffect.define<boolean>();
const livePreviewMode = StateField.define<boolean>({
  create: () => true,
  update: (value, transaction) =>
    transaction.effects.find((effect) => effect.is(setLivePreview))?.value ?? value,
});

function setup(doc = note) {
  const fetched: string[] = [];
  const answers = new Map<string, (page: Page) => void>();
  const service = new CardService({
    cache: undefined,
    fetch: (url) => {
      fetched.push(url);
      return new Promise((resolve) => answers.set(url, resolve));
    },
    now: () => 0,
    online: () => true,
    concurrency: 4,
  });
  const read: string[] = [];
  const state = service.state.bind(service);
  service.state = (url) => {
    read.push(url);
    return state(url);
  };
  let listeners = 0;
  const subscribe = service.subscribe.bind(service);
  service.subscribe = (listener) => {
    listeners++;
    const stop = subscribe(listener);
    return () => {
      listeners--;
      stop();
    };
  };
  let settings: CardSettings = DEFAULT_SETTINGS;
  let path = "Notes/a.md";
  const settingsListeners = new Set<() => void>();
  const renameListeners = new Set<(path: string, oldPath: string) => void>();
  const extension = livePreviewCards({
    settings: () => settings,
    service,
    ui: { setIcon() {}, notice() {}, open() {} },
    renderTitle: async () => "Title",
    onSettingsChange: (listener) => {
      settingsListeners.add(listener);
      return () => settingsListeners.delete(listener);
    },
    onRename: (listener) => {
      renameListeners.add(listener);
      return () => renameListeners.delete(listener);
    },
    pathOf: () => path,
    isLivePreview: (state) => state.field(livePreviewMode, false) ?? false,
  });
  const create = () => EditorState.create({ doc, extensions: [livePreviewMode, extension] });
  return {
    service,
    fetched,
    /** Answers the fetch of a link with a page. */
    answer: (url: string, page: Page) => answers.get(url)?.(page),
    read,
    listeners: () => listeners,
    create,
    open: () => new EditorView({ state: create(), parent: window.document.body }),
    changeSettings: (next: CardSettings) => {
      settings = next;
      for (const listener of settingsListeners) listener();
    },
    move: (next: string) => {
      const old = path;
      path = next;
      for (const listener of renameListeners) listener(next, old);
    },
  };
}

describe("livePreviewCards", () => {
  it("reads no link's state until a card is drawn", () => {
    const { read, create } = setup();
    create();
    assert.deepEqual(read, []);
  });

  it("follows the state of each drawn card's link, and stops for a card no longer drawn", async () => {
    const { read, listeners, create } = setup();
    const view = new EditorView({ state: create(), parent: window.document.body });
    await focusEditor(view);
    assert.deepEqual([...new Set(read)].sort(), ["https://a.com/", "https://b.com/"]);
    assert.equal(listeners(), 2);
    // The cursor on a card's line keeps its card drawn below the Markdown.
    view.dispatch({ selection: { anchor: note.indexOf("[A]") + 1 } });
    assert.equal(listeners(), 2);
    view.dispatch({ effects: setLivePreview.of(false) });
    assert.equal(listeners(), 0);
    view.dispatch({ effects: setLivePreview.of(true) });
    assert.equal(listeners(), 2);
    view.destroy();
    assert.equal(listeners(), 0);
  });

  it("draws each card again in the form new settings give it", () => {
    const { open, changeSettings } = setup();
    const view = open();
    assert.equal(view.dom.querySelectorAll(".wlc-full").length, 2);
    changeSettings({ ...DEFAULT_SETTINGS, markedForm: "list" });
    assert.equal(view.dom.querySelectorAll(".wlc-full").length, 0);
    assert.equal(view.dom.querySelectorAll(".wlc-list").length, 2);
    view.destroy();
  });

  it("makes cards of the unmarked lines once the note moves into a chosen folder", () => {
    const { open, changeSettings, move } = setup();
    const view = open();
    changeSettings({ ...DEFAULT_SETTINGS, folders: ["Cards"] });
    assert.equal(view.dom.querySelectorAll(".wlc-card").length, 2);
    move("Cards/a.md");
    assert.equal(view.dom.querySelectorAll(".wlc-card").length, 3);
    view.destroy();
  });

  it("draws cards only in Live Preview", () => {
    const { open } = setup();
    const view = open();
    view.dispatch({ effects: setLivePreview.of(false) });
    assert.equal(view.dom.querySelectorAll(".wlc-card").length, 0);
    view.dispatch({ effects: setLivePreview.of(true) });
    assert.equal(view.dom.querySelectorAll(".wlc-card").length, 2);
    view.destroy();
  });

  it("draws a card on the first line of a note opened without focus", () => {
    const { open } = setup(["[A](https://a.com/) <!-- card -->", "", "Text"].join("\n"));
    const view = open();
    assert.equal(view.state.selection.main.head, 0);
    assert.equal(view.dom.querySelectorAll(".wlc-card").length, 1);
    assert.equal(markdownLines(view).length, 0);
    view.destroy();
  });

  it("keeps the first line's card when a card takes focus in a note opened without focus", async () => {
    const { open } = setup(
      ["[A](https://a.com/) <!-- card -->", "", "[B](https://b.com/) <!-- card -->"].join("\n"),
    );
    const view = open();
    // Each card is drawn again once its title renders.
    await settle();
    const cards = view.dom.querySelectorAll<HTMLElement>(".wlc-card");
    assert.equal(cards.length, 2);
    cards[1]?.focus();
    await settle();
    assert.equal(window.document.activeElement, cards[1]);
    assert.equal(markdownLines(view).length, 0);
    view.destroy();
  });

  it("shows the Markdown of the cursor's line only while the editor has focus", async () => {
    const { open } = setup();
    const view = open();
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
    assert.equal(markdownLines(view).length, 0);
    view.focus();
    await eventually(() => assert.equal(markdownLines(view).length, 1));
    view.contentDOM.blur();
    await eventually(() => assert.equal(markdownLines(view).length, 0));
    view.destroy();
  });

  it("shows a card's Markdown from its corner button in an editor without focus", async () => {
    const { open } = setup();
    const view = open();
    const button = view.dom.querySelectorAll(".wlc-edit")[0] as HTMLElement;
    button.click();
    assert.equal(view.state.selection.main.head, view.state.doc.line(3).to);
    await eventually(() => assert.equal(markdownLines(view).length, 1));
    view.destroy();
  });

  it("shows the Markdown of the cursor's line in an editor given a new state while focused", async () => {
    const { open, create } = setup();
    const view = open();
    await focusEditor(view);
    view.setState(create());
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
    await eventually(() => assert.equal(markdownLines(view).length, 1));
    view.destroy();
  });

  it("shows a line's Markdown with its card below it while the cursor is at either end of it", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    const line = view.state.doc.line(3);
    for (const at of [line.from, line.to]) {
      view.dispatch({ selection: { anchor: at } });
      const shown = markdownLines(view);
      assert.equal(shown.length, 1, `cursor at ${at}`);
      assert.equal(shown[0]?.textContent, line.text);
      const below = shown[0]?.nextElementSibling;
      assert.ok(below?.querySelector(".wlc-card"), `card below the line, cursor at ${at}`);
      assert.equal(view.dom.querySelectorAll(".wlc-card").length, 2);
    }
    view.destroy();
  });

  it("keeps the Markdown of the cursor's line while focus is on a card in the editor, until focus leaves it", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
    assert.equal(markdownLines(view).length, 1);
    const card = view.dom.querySelector(".wlc-card") as HTMLElement;
    card.focus();
    await settle();
    assert.equal(window.document.activeElement, card);
    assert.equal(markdownLines(view).length, 1);
    card.blur();
    await eventually(() => assert.equal(markdownLines(view).length, 0));
    view.destroy();
  });

  it("draws a card below its line's Markdown as its link is known, and again as that changes", async () => {
    const { open, answer } = setup();
    const view = open();
    await focusEditor(view);
    const page: Page = { kind: "page", title: "T", description: "About", images: [], icons: [] };
    const described = () =>
      markdownLines(view)[0]?.nextElementSibling?.querySelector(".wlc-description") ?? null;
    answer("https://a.com/", page);
    await eventually(() => assert.equal(view.dom.querySelectorAll(".wlc-description").length, 1));
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
    assert.ok(described(), "the card below a fetched link's line");
    view.dispatch({ selection: { anchor: view.state.doc.line(5).from } });
    assert.equal(described(), null);
    answer("https://b.com/", page);
    await eventually(() => assert.ok(described(), "the card below once its link is fetched"));
    view.destroy();
  });

  it("fetches no link typed on a card's line until the cursor leaves the line", async () => {
    const { open, fetched } = setup();
    const view = open();
    await focusEditor(view);
    const end = note.indexOf("https://a.com/") + "https://a.com/".length;
    view.dispatch({ selection: { anchor: end } });
    for (const [at, text] of [
      [end, "x"],
      [end + 1, "y"],
    ] as const) {
      view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + 1 } });
    }
    await settle();
    assert.deepEqual(
      fetched.filter((url) => url.startsWith("https://a.com/x")),
      [],
    );
    view.dispatch({ selection: { anchor: 0 } });
    await eventually(() => assert.ok(fetched.includes("https://a.com/xy")));
    view.destroy();
  });

  it("moves the cursor down onto a card's line", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    view.dispatch({ selection: { anchor: view.state.doc.line(2).from } });
    press(view, "ArrowDown");
    assert.equal(view.state.doc.lineAt(view.state.selection.main.head).number, 3);
    assert.equal(markdownLines(view).length, 1);
    view.destroy();
  });

  it("keeps the column the cursor goes back to when it moves onto a card's line", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    const goal = 123;
    view.dispatch({
      selection: EditorSelection.create([
        EditorSelection.cursor(view.state.doc.line(2).from, 0, undefined, goal),
      ]),
    });
    press(view, "ArrowDown");
    assert.equal(view.state.selection.main.goalColumn, goal);
    view.dispatch({
      selection: EditorSelection.create([
        EditorSelection.range(0, view.state.doc.line(2).from, goal),
      ]),
    });
    press(view, "ArrowDown", true);
    assert.equal(view.state.selection.main.goalColumn, goal);
    view.destroy();
  });

  it("moves the cursor up onto a card's line", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    view.dispatch({ selection: { anchor: view.state.doc.line(4).from } });
    press(view, "ArrowUp");
    assert.equal(view.state.doc.lineAt(view.state.selection.main.head).number, 3);
    view.destroy();
  });

  it("moves the cursor across a line's end onto a card's line, either way", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    const card = view.state.doc.line(3);
    view.dispatch({ selection: { anchor: view.state.doc.line(2).to } });
    press(view, "ArrowRight");
    assert.equal(view.state.selection.main.head, card.from);
    view.dispatch({ selection: { anchor: view.state.doc.line(4).from } });
    press(view, "ArrowLeft");
    assert.equal(view.state.selection.main.head, card.to);
    view.destroy();
  });

  it("moves the cursor between the rows of a wrapped line above a card's line, not onto it", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    const above = view.state.doc.line(2);
    view.dispatch({ selection: { anchor: above.from } });
    // jsdom lays nothing out, so this stands in for CodeMirror moving the cursor
    // from a wrapped line's first row to its next, which stays in the line.
    view.moveVertically = (range) => EditorSelection.cursor(range.head);
    press(view, "ArrowDown");
    assert.equal(view.state.selection.main.head, above.from);
    view.destroy();
  });

  it("leaves a key without Shift on a selection to the editor, beside a card's line too", async () => {
    const { open } = setup(["hello", "[A](https://a.com/) <!-- card -->", "world"].join("\n"));
    const view = open();
    await focusEditor(view, 2);
    const world = view.state.doc.line(3);
    for (const [anchor, head, key] of [
      [0, 5, "ArrowRight"],
      [world.to, world.from, "ArrowLeft"],
      [0, 5, "ArrowDown"],
      [world.to, world.from, "ArrowUp"],
    ] as const) {
      view.dispatch({ selection: { anchor, head } });
      // The editor's own handling, which collapses the selection, is not loaded here.
      assert.equal(press(view, key), true, `${key} handled`);
      assert.deepEqual(view.state.selection.main.toJSON(), { anchor, head }, key);
    }
    view.destroy();
  });

  it("leaves to the editor a key that moves no cursor past a card's line", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    // CodeMirror reports what a key's handler throws only to its exception sink.
    const thrown: unknown[] = [];
    view.dispatch({
      effects: StateEffect.appendConfig.of([
        EditorState.allowMultipleSelections.of(true),
        EditorView.exceptionSink.of((error) => thrown.push(error)),
      ]),
    });
    const { doc } = view.state;
    const cases: [string, EditorSelection, string, boolean?][] = [
      ["first line, up", EditorSelection.single(0), "ArrowUp"],
      ["last line, down", EditorSelection.single(doc.length), "ArrowDown"],
      [
        "a selection already over the card's line",
        EditorSelection.single(doc.line(4).from, doc.line(2).from),
        "ArrowDown",
        true,
      ],
      [
        "several cursors",
        EditorSelection.create([
          EditorSelection.cursor(doc.line(2).from),
          EditorSelection.cursor(doc.line(6).from),
        ]),
        "ArrowDown",
      ],
    ];
    for (const [name, selection, key, shift] of cases) {
      view.dispatch({ selection });
      assert.equal(press(view, key, shift), true, name);
      assert.ok(view.state.selection.eq(selection), name);
    }
    assert.deepEqual(thrown, []);
    view.destroy();
  });

  it("leaves a key in the middle of a line beside a card's line to the editor", async () => {
    const { open } = setup(["hello", "[A](https://a.com/) <!-- card -->", "world"].join("\n"));
    const view = open();
    await focusEditor(view, 2);
    for (const [at, key] of [
      [2, "ArrowRight"],
      [view.state.doc.line(3).from + 2, "ArrowLeft"],
    ] as const) {
      view.dispatch({ selection: { anchor: at } });
      assert.equal(press(view, key), true, key);
      assert.equal(view.state.selection.main.head, at, key);
    }
    view.destroy();
  });

  it("puts the cursor on a card's line at the column it had on the line before", async () => {
    const { open } = setup(["hello", "[A](https://a.com/) <!-- card -->"].join("\n"));
    const view = open();
    await focusEditor(view, 2);
    view.dispatch({ selection: { anchor: 3 } });
    press(view, "ArrowDown");
    assert.equal(view.state.selection.main.head, view.state.doc.line(2).from + 3);
    view.destroy();
  });

  it("puts the cursor on a card's line at a character's start, not inside an emoji", async () => {
    const { open } = setup(["hello", "[😀A](https://a.com/) <!-- card -->"].join("\n"));
    const view = open();
    await focusEditor(view, 2);
    view.dispatch({ selection: { anchor: 2 } });
    press(view, "ArrowDown");
    assert.equal(view.state.selection.main.head, view.state.doc.line(2).from + 1);
    view.destroy();
  });

  it("moves across a line's end by the key's direction on screen in a right-to-left line", async () => {
    const { open } = setup(["שלום", "[A](https://a.com/) <!-- card -->"].join("\n"));
    const view = open();
    await focusEditor(view, 2);
    // jsdom computes no direction, so this stands in for a right-to-left note.
    view.textDirectionAt = () => Direction.RTL;
    view.dispatch({ selection: { anchor: 4 } });
    // The line's end is its left edge on screen, so Right moves back into the line.
    assert.equal(press(view, "ArrowRight"), true);
    assert.equal(view.state.selection.main.head, 4);
    press(view, "ArrowLeft");
    assert.equal(view.state.selection.main.head, view.state.doc.line(2).from);
    view.destroy();
  });

  it("leaves a card's line hidden in a folded section to the editor", async () => {
    const { open } = setup(["# H", "[A](https://a.com/) <!-- card -->", "end"].join("\n"));
    const view = open();
    await focusEditor(view, 2);
    // A fold hides the lines after its heading's end behind one replaced range.
    const fold = Decoration.replace({}).range(view.state.doc.line(1).to, view.state.doc.line(2).to);
    view.dispatch({
      effects: StateEffect.appendConfig.of(EditorView.decorations.of(Decoration.set(fold))),
    });
    assert.equal(press(view, "ArrowDown"), true);
    assert.equal(view.state.selection.main.head, 0);
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
    assert.equal(press(view, "ArrowUp"), true);
    assert.equal(view.state.selection.main.head, view.state.doc.line(3).from);
    view.destroy();
  });

  it("extends the selection onto a card's line with Shift", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    const anchor = view.state.doc.line(2).from;
    view.dispatch({ selection: { anchor } });
    press(view, "ArrowDown", true);
    const { main } = view.state.selection;
    assert.equal(main.anchor, anchor);
    assert.equal(view.state.doc.lineAt(main.head).number, 3);
    view.destroy();
  });

  it("draws no corner button on a card below its line's Markdown", async () => {
    const { open } = setup();
    const view = open();
    await focusEditor(view);
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
    const below = markdownLines(view)[0]?.nextElementSibling;
    assert.ok(below?.querySelector(".wlc-card"));
    assert.equal(below?.querySelector(".wlc-edit"), null);
    assert.equal(view.dom.querySelectorAll(".wlc-edit").length, 1);
    view.destroy();
  });
});
