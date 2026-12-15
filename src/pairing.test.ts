import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { pairSection, renderedLinks, replaceLinkLine } from "./pairing.ts";

const settings = { folders: [], markedForm: "full", folderForm: "list" } as const;

describe("pairSection", () => {
  it("pairs the section's links with the rendered ones in order, giving each card line's card", () => {
    const note = [
      "Intro with [inline](https://inline.com) link",
      "",
      "[A](https://a.com) <!-- card -->",
      "https://bare.com",
      "- [item](https://item.com) <!-- card -->",
    ].join("\n");
    const rendered = [
      "https://inline.com/",
      "https://a.com/",
      "https://bare.com/",
      "https://item.com/",
    ];
    const paired = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 4 }, rendered);
    assert.deepEqual(
      paired.map((card) => card?.url),
      [undefined, "https://a.com", undefined, undefined],
    );
  });

  it("replaces nothing where the counts or a pair's URLs differ", () => {
    const note = "[A](https://a.com) <!-- card -->\n[B](https://b.com) <!-- card -->";
    const section = { lineStart: 0, lineEnd: 1 };
    const pair = (rendered: string[]) =>
      pairSection(note, "n.md", settings, section, rendered).map((card) => card?.url);
    assert.deepEqual(pair(["https://a.com/"]), [undefined]);
    assert.deepEqual(pair(["https://a.com/", "https://other.com/"]), [undefined, undefined]);
    assert.deepEqual(pair(["https://a.com/", "https://b.com/"]), [
      "https://a.com",
      "https://b.com",
    ]);
  });

  it("gives no card where Obsidian renders more links than the section's source has", () => {
    const note = "[A](https://a.com/) <!-- card -->\n[B](https://b.com/) <!-- card -->";
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 1 }, [
      "https://a.com/",
      "https://b.com/",
      "https://extra.com/",
    ]);
    assert.deepEqual(cards, [undefined, undefined, undefined]);
  });

  it("pairs only the lines of the section", () => {
    const note = "[A](https://a.com) <!-- card -->\n\n[B](https://b.com) <!-- card -->";
    const cards = pairSection(note, "n.md", settings, { lineStart: 2, lineEnd: 2 }, [
      "https://b.com/",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      ["https://b.com"],
    );
  });

  it("pairs no line past the section's end", () => {
    const note = "[A](https://a.com) <!-- card -->\n\n[B](https://b.com) <!-- card -->";
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 0 }, [
      "https://a.com/",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      ["https://a.com"],
    );
  });

  it("counts no link in a comment, which Reading view renders no anchor for", () => {
    const note = "%% [C](https://c.com) %%\n[A](https://a.com) <!-- card -->";
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 1 }, [
      "https://a.com/",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      ["https://a.com"],
    );
  });

  it("matches a URL Obsidian renders percent-encoded", () => {
    const note = "[A](<https://a.com/a b?q=é>) <!-- card -->";
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 0 }, [
      "https://a.com/a%20b?q=%C3%A9",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      ["https://a.com/a b?q=é"],
    );
  });

  it("pairs a link whose destination holds an escape or an entity with its rendered href", () => {
    const note = "[A](https://x.com/a\\_b?x=1&amp;y=2) <!-- card -->";
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 0 }, [
      "https://x.com/a_b?x=1&y=2",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      ["https://x.com/a_b?x=1&y=2"],
    );
  });
});

describe("pairSection with inline math", () => {
  // The section is the whole note, as Obsidian gives a note of one section.
  const urls = (note: string, rendered: string[]) => {
    const section = { lineStart: 0, lineEnd: note.split("\n").length - 1 };
    return pairSection(note, "n.md", settings, section, rendered).map((card) => card?.url);
  };

  it("does not count a link inside inline math as one of the section's web links", () => {
    const note = "x $[q](https://q.com)$ y\n\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(urls(note, ["https://a.com/"]), ["https://a.com"]);
  });

  it("counts a link inside inline math across lines, as Live Preview shows it, so Reading view's math draws no card", () => {
    const note = "x $a\n[q](https://q.com) y$ z\n\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(urls(note, ["https://a.com/"]), [undefined]);
  });

  it("counts the link whose name holds the math, not the one inside it", () => {
    const note = "[a $[q](https://q.com)$ b](https://x.com/10)\n\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(urls(note, ["https://x.com/10", "https://a.com/"]), [
      undefined,
      "https://a.com",
    ]);
  });
});

describe("pairSection with Obsidian's syntax on a link's line", () => {
  const urls = (note: string, rendered: string[]) => {
    const section = { lineStart: 0, lineEnd: note.split("\n").length - 1 };
    return pairSection(note, "n.md", settings, section, rendered).map((card) => card?.url);
  };

  it("still counts a link on a line that also holds a comment or math", () => {
    const note = [
      "[A](https://a.com) <!-- card -->",
      "[B](https://b.com) %% memo %%",
      "[C](https://c.com) $x$",
      "[D](https://d.com) <!-- card -->",
    ].join("\n");
    const rendered = ["https://a.com/", "https://b.com/", "https://c.com/", "https://d.com/"];
    assert.deepEqual(urls(note, rendered), [
      "https://a.com",
      undefined,
      undefined,
      "https://d.com",
    ]);
  });
});

describe("renderedLinks", () => {
  const html = (body: string) => new JSDOM(`<body>${body}</body>`).window.document;

  it("takes the web links of the section, leaving out those of a note embedded in it", () => {
    const doc = html(
      '<div id="s"><a href="https://a.com">a</a><a href="#x">x</a>' +
        '<div class="internal-embed markdown-embed"><a href="https://nested.com">n</a></div></div>',
    );
    const section = doc.getElementById("s") as HTMLElement;
    assert.deepEqual(
      renderedLinks(section).map((anchor) => anchor.getAttribute("href")),
      ["https://a.com"],
    );
  });

  it("keeps the links of a section rendered while already inside an embed", () => {
    const doc = html(
      '<div class="internal-embed markdown-embed"><div id="s"><a href="http://a.com/">a</a></div></div>',
    );
    const section = doc.getElementById("s") as HTMLElement;
    assert.deepEqual(
      renderedLinks(section).map((anchor) => anchor.getAttribute("href")),
      ["http://a.com/"],
    );
  });

  it("gives the card of a card line whose section also holds an image", () => {
    const note = "[a](https://x.com) <!-- card -->\n![img](https://x.com/a.png)";
    const paired = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 1 }, [
      "https://x.com/",
    ]);
    assert.deepEqual(
      paired.map((card) => card?.url),
      ["https://x.com"],
    );
  });
});

describe("pairSection with reference-style links", () => {
  it("pairs a card line beside a usage whose definition lies outside the section", () => {
    const note = [
      "[A](https://a.com) <!-- card -->",
      "see [ref][r]",
      "",
      "[r]: https://b.com",
    ].join("\n");
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 1 }, [
      "https://a.com/",
      "https://b.com/",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      ["https://a.com", undefined],
    );
  });

  it("counts the definition inside the section as none and the usage as its URL", () => {
    // A definition cannot interrupt a paragraph, so a blank line comes before it.
    const note = ["see [r]", "[A](https://a.com) <!-- card -->", "", "[r]: https://b.com"].join(
      "\n",
    );
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 3 }, [
      "https://b.com/",
      "https://a.com/",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      [undefined, "https://a.com"],
    );
  });

  it("pairs a section holding a definition, which renders no anchor", () => {
    const note = ["[r]: https://b.com", "", "[A](https://a.com) <!-- card -->"].join("\n");
    const cards = pairSection(note, "n.md", settings, { lineStart: 0, lineEnd: 2 }, [
      "https://a.com/",
    ]);
    assert.deepEqual(
      cards.map((card) => card?.url),
      ["https://a.com"],
    );
  });
});

describe("replaceLinkLine", () => {
  const paragraph = (inner: string) => {
    const document = new JSDOM(`<body><p>${inner}</p></body>`).window.document;
    const p = document.querySelector("p") as HTMLElement;
    const anchor = p.querySelector("a") as HTMLAnchorElement;
    const holder = document.createElement("div");
    holder.className = "card";
    return { p, anchor, holder };
  };

  it("drops the br after the marker comment and keeps the next line's text", () => {
    const { p, anchor, holder } = paragraph(
      '<a href="https://github.com">GitHub</a> <!-- card -->\n<br>A line of text directly after a marked line.',
    );
    replaceLinkLine(anchor, holder);
    assert.equal(p.querySelector("br"), null);
    assert.equal(p.querySelector("a"), null);
    assert.ok(p.contains(holder));
    assert.match(p.textContent ?? "", /A line of text directly after a marked line\./);
  });

  it("drops the br before the link and keeps the previous line's text", () => {
    const { p, anchor, holder } = paragraph(
      'text<br>\n<a href="https://github.com">GitHub</a> <!-- card -->',
    );
    replaceLinkLine(anchor, holder);
    assert.equal(p.querySelector("br"), null);
    assert.equal(p.querySelector("a"), null);
    assert.ok(p.contains(holder));
    assert.match(p.textContent ?? "", /text/);
  });

  it("drops the brs on both sides of a card line between two lines", () => {
    const { p, anchor, holder } = paragraph(
      'before<br>\n<a href="https://github.com">GitHub</a> <!-- card -->\n<br>after',
    );
    replaceLinkLine(anchor, holder);
    assert.equal(p.querySelector("br"), null);
    assert.equal(p.querySelector("a"), null);
    assert.ok(p.contains(holder));
    assert.match(p.textContent ?? "", /before/);
    assert.match(p.textContent ?? "", /after/);
  });
});
