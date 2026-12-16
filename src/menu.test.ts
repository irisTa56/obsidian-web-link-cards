import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Editor, Menu } from "obsidian";
import { DEFAULT_SETTINGS } from "./cards.ts";
import type { Fetched } from "./fetcher.ts";
import { addCardItems, type MenuContext } from "./menu.ts";
import type { CardService } from "./service.ts";

/** Opens the menu on a note and returns the click handler of the titled item. */
function setup(initial: string, cursorLine: number) {
  const lines = initial.split("\n");
  const editor = {
    getValue: () => lines.join("\n"),
    getCursor: () => ({ line: cursorLine, ch: 0 }),
    getLine: (n: number) => lines[n] ?? "",
    setLine: (n: number, text: string) => {
      lines[n] = text;
    },
  };
  let resolveFetch: (fetched: Fetched) => void = () => {};
  const notices: string[] = [];
  const context: MenuContext = {
    settings: () => DEFAULT_SETTINGS,
    service: {
      fetchForTitle: () => new Promise<Fetched>((resolve) => (resolveFetch = resolve)),
    } as unknown as CardService,
    notice: (text) => notices.push(text),
  };
  const clicks = new Map<string, () => void>();
  const menu = {
    addItem: (build: (item: unknown) => void) => {
      let title = "";
      const item = {
        setTitle: (t: string) => ((title = t), item),
        setIcon: () => item,
        onClick: (fn: () => void) => clicks.set(title, fn),
      };
      build(item);
      return menu;
    },
  };
  addCardItems(menu as unknown as Menu, editor as unknown as Editor, "n.md", context);
  const click = clicks.get("Write the page's title");
  assert.ok(click, "the menu offers to write the title");
  const answer = async (fetched: Fetched) => {
    resolveFetch(fetched);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { lines, click, answer, notices };
}

const titled: Fetched = { kind: "page", title: "Real", images: [], icons: [] };

describe("writing the page's title", () => {
  it("writes the title where the line still holds the link", async () => {
    const { lines, click, answer, notices } = setup("[a](https://a.com/) <!-- card -->", 0);
    click();
    await answer(titled);
    assert.equal(lines[0], "[Real](https://a.com/) <!-- card -->");
    assert.deepEqual(notices, []);
  });

  it("leaves the line alone, with a notice, when it became a different link", async () => {
    const { lines, click, answer, notices } = setup("[a](https://a.com/) <!-- card -->", 0);
    click();
    lines[0] = "[b](https://b.com/) <!-- card -->";
    await answer(titled);
    assert.equal(lines[0], "[b](https://b.com/) <!-- card -->");
    assert.equal(notices.length, 1);
  });

  it("leaves the lines alone, with a notice, when the link moved to another line", async () => {
    const { lines, click, answer, notices } = setup("[a](https://a.com/) <!-- card -->", 0);
    click();
    lines.unshift("text", "");
    await answer(titled);
    assert.equal(lines[2], "[a](https://a.com/) <!-- card -->");
    assert.equal(lines[0], "text");
    assert.equal(notices.length, 1);
  });
});

/** Opens the menu on a note and returns the items it offers, by title, with the fakes behind it. */
function open(initial: string, cursorLine = 0, path = "n.md", settings = DEFAULT_SETTINGS) {
  const lines = initial.split("\n");
  const editor = {
    getValue: () => lines.join("\n"),
    getCursor: () => ({ line: cursorLine, ch: 0 }),
    getLine: (n: number) => lines[n] ?? "",
    setLine: (n: number, text: string) => {
      lines[n] = text;
    },
  };
  const notices: string[] = [];
  const asked: string[] = [];
  const refetched: string[] = [];
  const results = {
    title: { kind: "page", title: "Real", images: [], icons: [] } as Fetched,
    refetch: { kind: "failed", reason: "HTTP 503" } as Fetched,
  };
  const context: MenuContext = {
    settings: () => settings,
    service: {
      fetchForTitle: async (url: string) => {
        asked.push(url);
        return results.title;
      },
      refetch: async (url: string) => {
        refetched.push(url);
        return results.refetch;
      },
    } as unknown as CardService,
    notice: (text) => notices.push(text),
  };
  const clicks = new Map<string, () => void>();
  const menu = {
    addItem: (build: (item: unknown) => void) => {
      let title = "";
      const item = {
        setTitle: (t: string) => ((title = t), item),
        setIcon: () => item,
        onClick: (fn: () => void) => clicks.set(title, fn),
      };
      build(item);
      return menu;
    },
  };
  addCardItems(menu as unknown as Menu, editor as unknown as Editor, path, context);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { lines, titles: [...clicks.keys()], clicks, notices, asked, refetched, results, settle };
}

const inCards = { ...DEFAULT_SETTINGS, folders: ["cards"] };
const TITLED = "Titled link";
const TITLED_CARD = "Titled link with the card marker";

describe("the items of the editor menu", () => {
  for (const [label, path, settings] of [
    ["outside the chosen folders", "n.md", DEFAULT_SETTINGS],
    ["under a chosen folder", "cards/n.md", inCards],
  ] as const) {
    it(`offers only the two titled-link items on a bare URL line ${label}`, () => {
      assert.deepEqual(open("https://a.com/", 0, path, settings).titles, [TITLED, TITLED_CARD]);
    });

    for (const [item, written] of [
      [TITLED, "[https://a.com/](https://a.com/)"],
      [TITLED_CARD, "[https://a.com/](https://a.com/) <!-- card -->"],
    ] as const) {
      it(`writes the titled link and then its title on "${item}" ${label}`, async () => {
        const m = open("https://a.com/", 0, path, settings);
        m.clicks.get(item)?.();
        assert.equal(m.lines[0], written);
        await m.settle();
        assert.deepEqual(m.asked, ["https://a.com/"]);
        assert.equal(m.lines[0], written.replace("[https://a.com/]", "[Real]"));
        assert.deepEqual(m.notices, []);
      });
    }
  }

  it(`removes a marker typed after the bare URL on "Titled link"`, async () => {
    const m = open("https://a.com/ <!-- card -->");
    m.clicks.get(TITLED)?.();
    await m.settle();
    assert.equal(m.lines[0], "[Real](https://a.com/)");
  });

  it(`keeps the one marker typed after the bare URL on "Titled link with the card marker"`, async () => {
    const m = open("https://a.com/ <!-- card -->");
    m.clicks.get(TITLED_CARD)?.();
    await m.settle();
    assert.equal(m.lines[0], "[Real](https://a.com/) <!-- card -->");
  });

  for (const item of [TITLED, TITLED_CARD]) {
    it(`writes nothing and shows a notice on "${item}" where the bare URL line would not read as a link`, async () => {
      const m = open("https://a.com/a]b");
      m.clicks.get(item)?.();
      await m.settle();
      assert.equal(m.lines[0], "https://a.com/a]b");
      assert.deepEqual(m.asked, []);
      assert.equal(m.notices.length, 1);
    });
  }

  it(`keeps the titled link and gives the reason on "${TITLED_CARD}" where the title cannot be fetched`, async () => {
    const m = open("https://a.com/");
    m.results.title = { kind: "failed", reason: "getaddrinfo ENOTFOUND a.com" };
    m.clicks.get(TITLED_CARD)?.();
    await m.settle();
    assert.equal(m.lines[0], "[https://a.com/](https://a.com/) <!-- card -->");
    assert.deepEqual(m.notices, [
      "The page's title could not be fetched: getaddrinfo ENOTFOUND a.com",
    ]);
  });

  it("offers nothing on a line that holds no link-only line", () => {
    assert.deepEqual(open("some text").titles, []);
    assert.deepEqual(open("text https://a.com/").titles, []);
  });

  it("offers the title on every titled line, and the refetch only on one that is a card", () => {
    const card = open("[a](https://a.com/) <!-- card -->");
    assert.deepEqual(card.titles.sort(), [
      "Fetch the card again",
      "Remove the card marker",
      "Write the page's title",
    ]);
    const plain = open("[a](https://a.com/)");
    assert.deepEqual(plain.titles.sort(), ["Add the card marker", "Write the page's title"]);
  });

  it("writes the page's title on a titled line that is not a card, adding no marker", async () => {
    const m = open("[a](https://a.com/)");
    m.clicks.get("Write the page's title")?.();
    await m.settle();
    assert.equal(m.lines[0], "[Real](https://a.com/)");
    assert.deepEqual(m.notices, []);
  });

  it("offers the title and the refetch on an unmarked titled line under a chosen folder", () => {
    const m = open("[a](https://a.com/)", 0, "cards/n.md", inCards);
    assert.deepEqual(m.titles.sort(), [
      "Add the card marker",
      "Fetch the card again",
      "Write the page's title",
    ]);
  });

  it("adds the marker to an unmarked line, leaving the rest as it was", () => {
    const m = open("[a](https://a.com/)");
    m.clicks.get("Add the card marker")?.();
    assert.equal(m.lines[0], "[a](https://a.com/) <!-- card -->");
  });

  it("removes the marker and the space before it from a marked line", () => {
    const m = open("[a](https://a.com/) <!-- card -->");
    m.clicks.get("Remove the card marker")?.();
    assert.equal(m.lines[0], "[a](https://a.com/)");
  });

  it("writes the page's title on a card, with no refetch", async () => {
    const m = open("[a](https://a.com/) <!-- card -->");
    m.clicks.get("Write the page's title")?.();
    await m.settle();
    assert.equal(m.lines[0], "[Real](https://a.com/) <!-- card -->");
    assert.deepEqual(m.refetched, []);
  });

  it("fetches the card again, and says why where that fails", async () => {
    const m = open("[a](https://a.com/) <!-- card -->");
    m.clicks.get("Fetch the card again")?.();
    await m.settle();
    assert.deepEqual(m.refetched, ["https://a.com/"]);
    assert.deepEqual(m.notices, ["The card could not be fetched: HTTP 503"]);
    assert.equal(m.lines[0], "[a](https://a.com/) <!-- card -->");
  });

  it("shows no notice where fetching the card again succeeds", async () => {
    const m = open("[a](https://a.com/) <!-- card -->");
    m.results.refetch = { kind: "page", title: "Real", images: [], icons: [] };
    m.clicks.get("Fetch the card again")?.();
    await m.settle();
    assert.deepEqual(m.notices, []);
  });
});

describe("writing the title where the page gives none", () => {
  it("leaves the line as it was and shows a notice where the page gives no title", async () => {
    const m = open("[a](https://a.com/) <!-- card -->");
    m.results.title = { kind: "page", images: [], icons: [] };
    m.clicks.get("Write the page's title")?.();
    await m.settle();
    assert.equal(m.lines[0], "[a](https://a.com/) <!-- card -->");
    assert.equal(m.notices.length, 1);
  });

  it("writes the decoded file name as the title of a link to a file", async () => {
    const m = open("[a](https://a.com/My%20Report.pdf) <!-- card -->");
    m.results.title = { kind: "file", contentType: "application/pdf", fileName: "My Report.pdf" };
    m.clicks.get("Write the page's title")?.();
    await m.settle();
    assert.equal(m.lines[0], "[My Report.pdf](https://a.com/My%20Report.pdf) <!-- card -->");
    assert.deepEqual(m.notices, []);
  });

  for (const blank of ["    ", "\u3000", " \t\u3000 "]) {
    const shown = JSON.stringify(blank);
    it(`leaves the line as it was and shows a notice for a page title of ${shown}`, async () => {
      const m = open("[a](https://a.com/) <!-- card -->");
      m.results.title = { kind: "page", title: blank, images: [], icons: [] };
      m.clicks.get("Write the page's title")?.();
      await m.settle();
      assert.equal(m.lines[0], "[a](https://a.com/) <!-- card -->");
      assert.equal(m.notices.length, 1);
    });

    it(`keeps the titled link and shows a notice for a file name of ${shown}`, async () => {
      const m = open("https://a.com/x.pdf");
      m.results.title = { kind: "file", contentType: "application/pdf", fileName: blank };
      m.clicks.get(TITLED_CARD)?.();
      await m.settle();
      assert.equal(m.lines[0], "[https://a.com/x.pdf](https://a.com/x.pdf) <!-- card -->");
      assert.equal(m.notices.length, 1);
    });
  }
});

describe("items acting on the line as it stands when clicked", () => {
  const marker = /<!-- card -->/g;
  const markers = (line: string) => line.match(marker)?.length ?? 0;

  it("does not write a second marker when one was added after the menu was built", () => {
    const m = open("[a](https://a.com/)");
    m.lines[0] = "[a](https://a.com/) <!-- card -->";
    m.clicks.get("Add the card marker")?.();
    assert.equal(markers(m.lines[0] ?? ""), 1);
  });

  it("leaves no marker on the line when removing one that was already removed", () => {
    const m = open("[a](https://a.com/) <!-- card -->");
    m.lines[0] = "[a](https://a.com/)";
    m.clicks.get("Remove the card marker")?.();
    assert.equal(markers(m.lines[0] ?? ""), 0);
    assert.equal(m.lines[0], "[a](https://a.com/)");
  });

  it("adds the marker to the line as it is now, not as it was", () => {
    const m = open("[a](https://a.com/)");
    m.lines[0] = "[b](https://b.com/)";
    m.clicks.get("Add the card marker")?.();
    assert.equal(m.lines[0], "[b](https://b.com/) <!-- card -->");
  });

  it("leaves a line that no longer holds a link as it is when adding the marker", () => {
    const m = open("[a](https://a.com/)");
    m.lines[0] = "some text now";
    m.clicks.get("Add the card marker")?.();
    assert.equal(m.lines[0], "some text now");
  });

  it("leaves a line that no longer holds a link as it is when removing the marker", () => {
    const m = open("[a](https://a.com/) <!-- card -->");
    m.lines[0] = "some text <!-- card -->";
    m.clicks.get("Remove the card marker")?.();
    assert.equal(m.lines[0], "some text <!-- card -->");
  });

  it("never writes the old URL when the bare URL was replaced by another before writing the titled link", async () => {
    const m = open("https://a.com/");
    m.lines[0] = "https://b.com/";
    m.clicks.get(TITLED_CARD)?.();
    await m.settle();
    assert.ok(!(m.lines[0] ?? "").includes("a.com"), `the line was ${m.lines[0]}`);
    assert.ok(!m.asked.includes("https://a.com/"), `asked ${m.asked.join(", ")}`);
  });

  it("leaves a line that no longer holds a bare URL as it is when writing the titled link", async () => {
    const m = open("https://a.com/");
    m.lines[0] = "I replaced it with text";
    m.clicks.get(TITLED_CARD)?.();
    await m.settle();
    assert.equal(m.lines[0], "I replaced it with text");
    assert.deepEqual(m.asked, []);
  });

  it("leaves a line that became a card as it is when writing the titled link", async () => {
    const m = open("https://a.com/");
    m.lines[0] = "[a](https://a.com/) <!-- card -->";
    m.clicks.get(TITLED_CARD)?.();
    await m.settle();
    assert.equal(m.lines[0], "[a](https://a.com/) <!-- card -->");
  });

  it("does not touch another line that now sits where the note's old text was", async () => {
    const m = open("https://a.com/\nkept");
    m.lines[1] = "changed";
    m.lines[0] = "https://b.com/";
    m.clicks.get(TITLED_CARD)?.();
    await m.settle();
    assert.equal(m.lines[1], "changed");
  });
});
