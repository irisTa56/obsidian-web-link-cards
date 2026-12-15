import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardLines, readSettings } from "./cards.ts";

const settings = { folders: ["Bookmarks"], markedForm: "full", folderForm: "list" } as const;

describe("cardLines", () => {
  it("draws marked titled lines in the marked form, wherever the note is", () => {
    const note =
      "[A](https://a.com) <!-- card -->\n\n[B](https://b.com)\n\nhttps://c.com <!-- card -->";
    for (const path of ["Notes/n.md", "Bookmarks/n.md"]) {
      const cards = cardLines(note, path, settings);
      assert.deepEqual(
        cards.filter((card) => card.marked).map(({ url, form }) => ({ url, form })),
        [{ url: "https://a.com", form: "full" }],
        path,
      );
    }
  });

  it("draws unmarked titled lines in the folder form, only under a chosen folder", () => {
    const note = "[B](https://b.com)\nhttps://c.com";
    const forms = (path: string) =>
      cardLines(note, path, settings).map(({ url, form }) => ({ url, form }));
    assert.deepEqual(forms("Bookmarks/n.md"), [{ url: "https://b.com", form: "list" }]);
    assert.deepEqual(forms("Bookmarks/Deep/n.md"), [{ url: "https://b.com", form: "list" }]);
    assert.deepEqual(forms("Bookmarks2/n.md"), []);
    assert.deepEqual(forms("Notes/n.md"), []);
  });

  it("takes a folder with or without slashes around it, and ignores an empty one", () => {
    const note = "[B](https://b.com)";
    const count = (folders: string[]) =>
      cardLines(note, "Bookmarks/n.md", { ...settings, folders }).length;
    assert.equal(count(["/Bookmarks/"]), 1);
    assert.equal(count([""]), 0);
  });

  it("draws no card for a line whose http(s) URL does not parse as a URL", () => {
    for (const url of ["https://", "http://%zz", "https://["]) {
      assert.deepEqual(cardLines(`[x](${url}) <!-- card -->`, "n.md", settings), [], url);
    }
  });
});

describe("readSettings", () => {
  it("gives the defaults on a fresh install, and keeps only saved values of the right shape", () => {
    assert.deepEqual(readSettings(null), { folders: [], markedForm: "full", folderForm: "list" });
    assert.deepEqual(
      readSettings({ folders: ["A", 3, "B"], markedForm: "list", folderForm: "tiny" }),
      {
        folders: ["A", "B"],
        markedForm: "list",
        folderForm: "list",
      },
    );
  });
});

describe("the vault root as a card folder", () => {
  const note = "[B](https://b.com)";

  it("covers every note, as the entry `/` Obsidian writes for the root", () => {
    for (const path of ["a/b.md", "b.md"]) {
      const cards = cardLines(note, path, { ...settings, folders: ["/"] });
      assert.deepEqual(
        cards.map(({ url, form }) => ({ url, form })),
        [{ url: "https://b.com", form: "list" }],
        path,
      );
    }
  });

  it("is not meant by an empty entry", () => {
    for (const path of ["a/b.md", "b.md"]) {
      assert.deepEqual(cardLines(note, path, { ...settings, folders: [""] }), [], path);
    }
  });
});
