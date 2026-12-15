import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { type CardUi, renderCard } from "./card.ts";
import type { CardState } from "./service.ts";

function setup() {
  const { document } = new JSDOM("").window;
  const opened: string[] = [];
  const notices: string[] = [];
  const ui: CardUi = {
    setIcon: (element, icon) => element.setAttribute("data-icon", icon),
    notice: (text) => notices.push(text),
    open: (url) => opened.push(url),
  };
  return { document, ui, opened, notices };
}

const ready: CardState = {
  status: "ready",
  fetched: {
    kind: "page",
    title: "Page title",
    description: "A <b>bold</b> claim",
    images: ["https://a.com/og.png"],
    icons: ["https://a.com/icon.png"],
  },
};

describe("renderCard", () => {
  it("draws the full form: icon, the link's name, the URL as written, the description as text, and the image", () => {
    const { document, ui } = setup();
    const card = renderCard(
      document,
      { url: "https://a.com/x?y=1", title: "Name", form: "full" },
      ready,
      ui,
    );
    assert.equal(
      card.querySelector(".wlc-icon img")?.getAttribute("src"),
      "https://a.com/icon.png",
    );
    assert.equal(card.querySelector(".wlc-title")?.textContent, "Name");
    assert.equal(card.querySelector(".wlc-url")?.textContent, "https://a.com/x?y=1");
    assert.equal(card.querySelector(".wlc-description")?.textContent, "A <b>bold</b> claim");
    assert.equal(card.querySelector(".wlc-description b"), null);
    assert.equal(card.querySelector(".wlc-image img")?.getAttribute("src"), "https://a.com/og.png");
  });

  it("draws the list form without the description or the image, and no title where the name is empty", () => {
    const { document, ui } = setup();
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "", form: "list" },
      ready,
      ui,
    );
    assert.equal(
      card.querySelector(".wlc-icon img")?.getAttribute("src"),
      "https://a.com/icon.png",
    );
    assert.equal(card.querySelector(".wlc-title"), null);
    assert.equal(card.querySelector(".wlc-url")?.textContent, "https://a.com/");
    assert.equal(card.querySelector(".wlc-description"), null);
    assert.equal(card.querySelector(".wlc-image"), null);
  });

  it("tries the next icon or image where one does not load, ending at the generic icon or no image", () => {
    const { document, ui } = setup();
    const state: CardState = {
      status: "ready",
      fetched: {
        kind: "page",
        images: ["https://a.com/bad.png"],
        icons: ["https://a.com/1.png", "https://a.com/2.png"],
      },
    };
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "A", form: "full" },
      state,
      ui,
    );
    const fail = (selector: string) =>
      card.querySelector(selector)?.dispatchEvent(new document.defaultView!.Event("error"));
    fail(".wlc-icon img");
    assert.equal(card.querySelector(".wlc-icon img")?.getAttribute("src"), "https://a.com/2.png");
    fail(".wlc-icon img");
    assert.equal(card.querySelector(".wlc-icon img"), null);
    assert.equal(card.querySelector(".wlc-icon")?.getAttribute("data-icon"), "link");
    fail(".wlc-image img");
    assert.equal(card.querySelector(".wlc-image"), null);
  });

  it("shows a loading icon, a broken-link icon, or an icon for a file's kind, with no description or image", () => {
    const { document, ui } = setup();
    const icons: [CardState, string][] = [
      [{ status: "loading" }, "loader"],
      [{ status: "failed", reason: "HTTP 404" }, "unlink"],
      [
        {
          status: "ready",
          fetched: { kind: "file", contentType: "application/pdf", fileName: "a.pdf" },
        },
        "file-text",
      ],
      [
        { status: "ready", fetched: { kind: "file", contentType: "image/png", fileName: "a.png" } },
        "image",
      ],
      [
        { status: "ready", fetched: { kind: "file", contentType: "video/mp4", fileName: "a.mp4" } },
        "film",
      ],
      [
        {
          status: "ready",
          fetched: { kind: "file", contentType: "audio/mpeg", fileName: "a.mp3" },
        },
        "file-audio",
      ],
      [
        {
          status: "ready",
          fetched: { kind: "file", contentType: "text/plain", fileName: "a.txt" },
        },
        "file-text",
      ],
      [
        {
          status: "ready",
          fetched: { kind: "file", contentType: "application/zip", fileName: "a.zip" },
        },
        "file",
      ],
    ];
    for (const [state, icon] of icons) {
      const card = renderCard(
        document,
        { url: "https://a.com/f", title: "F", form: "full" },
        state,
        ui,
      );
      assert.equal(card.querySelector(".wlc-icon")?.getAttribute("data-icon"), icon, icon);
      assert.equal(card.querySelector(".wlc-description, .wlc-image"), null, icon);
      assert.equal(card.querySelector(".wlc-title")?.textContent, "F", icon);
      assert.equal(card.querySelector(".wlc-url")?.textContent, "https://a.com/f", icon);
    }
  });

  it("opens the link on a click, except on a failed card's icon, which gives the reason", () => {
    const { document, ui, opened, notices } = setup();
    const { MouseEvent } = document.defaultView!;
    const click = (target: Element | null | undefined) =>
      target?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    const failed = renderCard(
      document,
      { url: "https://a.com/", title: "A", form: "list" },
      { status: "failed", reason: "HTTP 404" },
      ui,
    );
    click(failed.querySelector(".wlc-icon"));
    assert.deepEqual([opened, notices], [[], ["HTTP 404"]]);
    click(failed.querySelector(".wlc-url"));
    assert.deepEqual(opened, ["https://a.com/"]);
  });

  it("opens no menu on a right-click", () => {
    const { document, ui } = setup();
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "A", form: "list" },
      ready,
      ui,
    );
    const event = new document.defaultView!.MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });
    let reachedParent = false;
    document.body.appendChild(card);
    document.body.addEventListener("contextmenu", () => (reachedParent = true));
    card.querySelector(".wlc-title")?.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(reachedParent, false);
  });

  it("gives a card of the note being edited a corner button that shows its Markdown instead of opening it", () => {
    const { document, ui, opened } = setup();
    let edited = 0;
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "A", form: "list" },
      ready,
      ui,
      {
        onEdit: () => edited++,
      },
    );
    const button = card.querySelector(".wlc-edit");
    button?.dispatchEvent(
      new document.defaultView!.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    assert.deepEqual([edited, opened], [1, []]);
    assert.equal(
      renderCard(
        document,
        { url: "https://a.com/", title: "A", form: "list" },
        ready,
        ui,
      ).querySelector(".wlc-edit"),
      null,
    );
  });

  it("opens no link on a click that ends selecting the card's text, but does on one elsewhere", () => {
    const { document, ui, opened } = setup();
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "Name", form: "full" },
      ready,
      ui,
    );
    document.body.append(card, document.createElement("p"));
    const selection = document.getSelection();
    selection?.selectAllChildren(card.querySelector(".wlc-title") as Element);
    card.click();
    assert.deepEqual(opened, []);
    selection?.selectAllChildren(document.querySelector("p") as Element);
    card.click();
    assert.deepEqual(opened, ["https://a.com/"]);
  });

  it("opens no link on a click ending a selection that began outside the card and ends inside it", () => {
    const { document, ui, opened } = setup();
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "Name", form: "full" },
      ready,
      ui,
    );
    const outside = document.createElement("p");
    outside.textContent = "outside";
    document.body.append(outside, card);
    const title = card.querySelector(".wlc-title") as Element;
    document.getSelection()?.setBaseAndExtent(outside, 0, title, 1);
    assert.ok(!card.contains(document.getSelection()?.anchorNode ?? null));
    assert.ok(card.contains(document.getSelection()?.focusNode ?? null));
    card.click();
    assert.deepEqual(opened, []);
  });

  it("copies the text selected in the card itself, keeping the copy from the editor around it", () => {
    const { document, ui } = setup();
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "Name", form: "full" },
      ready,
      ui,
    );
    const editor = document.createElement("div");
    editor.append(card);
    document.body.append(editor);
    let reachedEditor = false;
    editor.addEventListener("copy", () => {
      reachedEditor = true;
    });
    document.getSelection()?.selectAllChildren(card.querySelector(".wlc-title") as Element);
    const copied = new Map<string, string>();
    const event = Object.assign(
      new document.defaultView!.Event("copy", { bubbles: true, cancelable: true }),
      {
        clipboardData: { setData: (type: string, text: string) => copied.set(type, text) },
      },
    );
    card.querySelector(".wlc-title")?.dispatchEvent(event);
    assert.equal(copied.get("text/plain"), "Name");
    assert.ok(event.defaultPrevented);
    assert.equal(reachedEditor, false);
  });

  it("leaves the copy to the host where the selection runs between the card and the content after it, or is empty", () => {
    const { document, ui } = setup();
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "Name", form: "full" },
      ready,
      ui,
    );
    const editor = document.createElement("div");
    const after = document.createElement("p");
    after.textContent = "after";
    editor.append(card, after);
    document.body.append(editor);
    let reachedEditor: boolean;
    editor.addEventListener("copy", () => {
      reachedEditor = true;
    });
    const title = card.querySelector(".wlc-title") as Element;
    const selections: [string, () => void][] = [
      ["past the card", () => document.getSelection()?.setBaseAndExtent(title, 0, after, 1)],
      ["into the card", () => document.getSelection()?.setBaseAndExtent(after, 0, title, 1)],
      ["empty, in the card", () => document.getSelection()?.collapse(title, 0)],
    ];
    for (const [name, select] of selections) {
      reachedEditor = false;
      select();
      const selection = document.getSelection();
      assert.ok(
        card.contains(selection?.anchorNode ?? null) || card.contains(selection?.focusNode ?? null),
        name,
      );
      const copied = new Map<string, string>();
      const event = Object.assign(
        new document.defaultView!.Event("copy", { bubbles: true, cancelable: true }),
        {
          clipboardData: { setData: (type: string, text: string) => copied.set(type, text) },
        },
      );
      title.dispatchEvent(event);
      assert.ok(reachedEditor, `the host's copy listener runs: ${name}`);
      assert.equal(event.defaultPrevented, false, name);
      assert.equal(copied.size, 0, name);
    }
  });

  it("can be reached by Tab, is exposed as a link, and opens its URL on Enter as a click does", () => {
    const { document, ui, opened } = setup();
    const { KeyboardEvent } = document.defaultView!;
    const card = renderCard(
      document,
      { url: "https://a.com/", title: "A", form: "list" },
      ready,
      ui,
    );
    document.body.append(card);
    assert.equal(card.getAttribute("role"), "link");
    assert.ok(card.tabIndex >= 0, "the card is in the tab order");
    card.focus();
    assert.equal(document.activeElement, card);
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    card.dispatchEvent(enter);
    assert.deepEqual(opened, ["https://a.com/"]);
  });

  it("opens no link on an Enter pressed on the card's own controls", () => {
    const { document, ui, opened } = setup();
    const { KeyboardEvent } = document.defaultView!;
    const enter = () =>
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    let edited = 0;
    const editable = renderCard(
      document,
      { url: "https://a.com/", title: "A", form: "list" },
      ready,
      ui,
      { onEdit: () => edited++ },
    );
    const failed = renderCard(
      document,
      { url: "https://a.com/", title: "A", form: "list" },
      { status: "failed", reason: "HTTP 404" },
      ui,
    );
    editable.querySelector(".wlc-edit")?.dispatchEvent(enter());
    failed.querySelector(".wlc-icon")?.dispatchEvent(enter());
    assert.deepEqual(opened, []);
  });
});
