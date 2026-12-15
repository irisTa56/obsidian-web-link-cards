import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { JSDOM } from "jsdom";
import { DEFAULT_SETTINGS } from "./cards.ts";
import { livePreviewCards } from "./live-preview.ts";
import { CardService } from "./service.ts";

// CodeMirror's view reads the browser's globals when an editor is built.
const { window } = new JSDOM("", { pretendToBeVisual: true });
for (const name of [
  "window",
  "document",
  "Node",
  "HTMLElement",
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
].join("\n");

function setup() {
  const service = new CardService({
    cache: undefined,
    fetch: () => new Promise(() => {}),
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
  const extension = livePreviewCards({
    settings: () => DEFAULT_SETTINGS,
    service,
    ui: { setIcon() {}, notice() {}, open() {} },
    renderTitle: async () => "Title",
    onSettingsChange: () => () => {},
    onRename: () => () => {},
    pathOf: () => "Notes/a.md",
    isLivePreview: () => true,
  });
  const create = () => EditorState.create({ doc: note, extensions: extension });
  return { service, read, listeners: () => listeners, create };
}

describe("livePreviewCards", () => {
  it("reads no link's state until a card is drawn", () => {
    const { read, create } = setup();
    create();
    assert.deepEqual(read, []);
  });

  it("follows the state of each drawn card's link, and stops for a card no longer drawn", () => {
    const { read, listeners, create } = setup();
    const view = new EditorView({ state: create(), parent: window.document.body });
    assert.deepEqual([...new Set(read)].sort(), ["https://a.com/", "https://b.com/"]);
    assert.equal(listeners(), 2);
    // The cursor on a card's line shows its Markdown in place of the card.
    view.dispatch({ selection: { anchor: note.indexOf("[A]") + 1 } });
    assert.equal(listeners(), 1);
    view.dispatch({ selection: { anchor: 0 } });
    assert.equal(listeners(), 2);
    view.destroy();
    assert.equal(listeners(), 0);
  });
});
