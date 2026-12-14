import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findLinkLines, isWebUrl, readNote } from "./lines.ts";

describe("findLinkLines", () => {
  it("finds a marked titled link-only line", () => {
    const lines = findLinkLines("[Example](https://example.com) <!-- card -->");
    assert.deepEqual(
      lines.map(({ line, kind, url, marked }) => ({ line, kind, url, marked })),
      [{ line: 0, kind: "titled", url: "https://example.com", marked: true }],
    );
  });

  it("judges each line of a paragraph on its own", () => {
    const source = [
      "Some text",
      "[A](https://a.com) <!-- card -->",
      "[B](https://b.com)",
      "[C](https://c.com) and more",
      "More text [D](https://d.com)",
    ].join("\n");
    assert.deepEqual(
      findLinkLines(source).map(({ line, from, to, url, marked }) => ({
        line,
        from,
        to,
        url,
        marked,
      })),
      [
        { line: 1, from: 10, to: 42, url: "https://a.com", marked: true },
        { line: 2, from: 43, to: 61, url: "https://b.com", marked: false },
      ],
    );
  });

  it("takes only http and https links", () => {
    const source = [
      "[note](Some%20note.md) <!-- card -->",
      "[app](obsidian://open?vault=v) <!-- card -->",
      "[mail](mailto:a@example.com) <!-- card -->",
      "[file](file:///tmp/a) <!-- card -->",
      "[plain](http://example.com) <!-- card -->",
      "[loud](HTTPS://EXAMPLE.COM) <!-- card -->",
    ].join("\n\n");
    assert.deepEqual(
      findLinkLines(source).map(({ url }) => url),
      ["http://example.com", "HTTPS://EXAMPLE.COM"],
    );
  });

  it("reads a destination in angle brackets without them", () => {
    assert.deepEqual(
      findLinkLines("[A](<https://example.com/a b>)").map(({ url }) => url),
      ["https://example.com/a b"],
    );
  });

  it("finds bare URL lines, plain or in angle brackets", () => {
    const source = "https://a.com\n<https://b.com> <!-- card -->\nhttps://c.com and text";
    assert.deepEqual(
      findLinkLines(source).map(({ kind, url, marked }) => ({ kind, url, marked })),
      [
        { kind: "bare", url: "https://a.com", marked: false },
        { kind: "bare", url: "https://b.com", marked: true },
      ],
    );
  });

  it("leaves out lines Markdown puts in a block other than a top-level paragraph", () => {
    const blocks = [
      "- [A](https://a.com) <!-- card -->",
      "- item\n[A](https://a.com) <!-- card -->",
      "> [A](https://a.com) <!-- card -->",
      "> quote\n[A](https://a.com) <!-- card -->",
      "> [!note]\n> [A](https://a.com) <!-- card -->",
      "# [A](https://a.com) <!-- card -->",
      "[A](https://a.com) <!-- card -->\n---",
      "[A](https://a.com) <!-- card -->\n===",
      "| a |\n| - |\n| [A](https://a.com) <!-- card --> |",
      "```\n[A](https://a.com) <!-- card -->\n```",
      "    [A](https://a.com) <!-- card -->",
    ];
    for (const block of blocks) assert.deepEqual(findLinkLines(block), [], block);
  });

  it("leaves out lines in the frontmatter, a comment or a math block", () => {
    const notes = [
      "---\nsource: [A](https://a.com) <!-- card -->\n\n[A](https://a.com) <!-- card -->\n\n---",
      "%%\n[A](https://a.com) <!-- card -->\n%%",
      "%% start\n\n[A](https://a.com) <!-- card -->\n\nend %%",
      "<!--\n[A](https://a.com) <!-- card -->\n-->",
      "$$\n[A](https://a.com) <!-- card -->\n$$",
      "[A](https://a.com) %%note%%",
    ];
    for (const note of notes) assert.deepEqual(findLinkLines(note), [], note);
  });

  it("finds lines after the frontmatter, a comment or a math block", () => {
    const note = [
      "---",
      "tags: [a]",
      "---",
      "[A](https://a.com) <!-- card -->",
      "",
      "%% hidden %%",
      "",
      "$$",
      "x",
      "$$",
      "",
      "[B](https://b.com)",
    ].join("\n");
    assert.deepEqual(
      findLinkLines(note).map(({ line, url }) => ({ line, url })),
      [
        { line: 3, url: "https://a.com" },
        { line: 11, url: "https://b.com" },
      ],
    );
  });

  it("reads %% and $$ inside code as code", () => {
    const note = "```\n%%timeit\n```\n\n`$$`\n\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(
      findLinkLines(note).map(({ line }) => line),
      [6],
    );
  });

  it("reads %% in inline code as code", () => {
    const note = "Use `%%` for comments\n\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(
      findLinkLines(note).map(({ line }) => line),
      [2],
    );
  });

  it("closes no comment at a %% in code inside it", () => {
    const note = "%% a `%%` b %%\n\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(
      findLinkLines(note).map(({ line }) => line),
      [2],
    );
  });

  it("opens no comment at a %% in the frontmatter", () => {
    const note = "---\ntitle: a %% b\n---\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(
      findLinkLines(note).map(({ line }) => line),
      [3],
    );
  });

  it("reads a titled link's name as plain text, as Markdown reads it", () => {
    const names = {
      "[Plain name](https://a.com)": "Plain name",
      "[a \\] b](https://a.com)": "a ] b",
      "[*em* and **strong** and `code`](https://a.com)": "em and strong and code",
      "[~~gone~~ &amp; <b>bold</b>](https://a.com)": "gone & bold",
      "[![alt](https://a.com/i.png)](https://a.com)": "",
      "[](https://a.com)": "",
      "[  spaced   out  ](https://a.com)": "spaced out",
    };
    for (const [line, title] of Object.entries(names)) {
      assert.equal(findLinkLines(line)[0]?.title, title, line);
    }
  });

  it("reads a URL inside a name as the name's text, not as the destination", () => {
    const [line] = findLinkLines("[https://a.com/x\\_y](https://b.com/)");
    assert.deepEqual([line?.url, line?.title], ["https://b.com/", "https://a.com/x_y"]);
  });

  it("reads no line whose http(s) URL does not parse as a URL", () => {
    for (const url of ["https://", "http://%zz", "https://[", "http://"]) {
      for (const source of [`[x](${url}) <!-- card -->`, `[x](${url})`, `<${url}>`]) {
        assert.deepEqual(findLinkLines(source), [], source);
        assert.deepEqual(readNote(source).webLinks, [], source);
      }
      assert.equal(isWebUrl(url), false, url);
    }
  });

  it("reads a link destination as CommonMark resolves it: a backslash escape", () => {
    const source = "[a](https://x.com/a\\_b?x=1) <!-- card -->";
    assert.equal(findLinkLines(source)[0]?.url, "https://x.com/a_b?x=1");
    assert.deepEqual(
      readNote(source).webLinks.map((link) => link.url),
      ["https://x.com/a_b?x=1"],
    );
  });

  it("reads a link destination as CommonMark resolves it: an entity", () => {
    const source = "[a](https://x.com/a?x=1&amp;y=2) <!-- card -->";
    assert.equal(findLinkLines(source)[0]?.url, "https://x.com/a?x=1&y=2");
    assert.deepEqual(
      readNote(source).webLinks.map((link) => link.url),
      ["https://x.com/a?x=1&y=2"],
    );
  });

  // Passes before the fix as well; it guards the autolink against over-unescaping.
  it("keeps the text of an autolink literally, as CommonMark resolves no escapes or entities in it", () => {
    const urls = ["https://x.com/a\\_b?x=1", "https://x.com/a?x=1&amp;y=2"];
    for (const url of urls) {
      assert.equal(findLinkLines(`<${url}>`)[0]?.url, url, url);
      assert.deepEqual(
        readNote(`<${url}>`).webLinks.map((link) => link.url),
        [url],
        url,
      );
    }
  });
});

describe("on a WebView without URL.canParse", () => {
  /** Runs the body with `URL.canParse` removed, restoring it after. */
  function withoutCanParse(body: () => void) {
    const original = Object.getOwnPropertyDescriptor(URL, "canParse");
    delete (URL as unknown as Record<string, unknown>).canParse;
    try {
      body();
    } finally {
      if (original) Object.defineProperty(URL, "canParse", original);
    }
  }

  it("still reads a link line, and rejects an unparsable one", () => {
    withoutCanParse(() => {
      assert.deepEqual(
        findLinkLines("[a](https://a.com/) <!-- card -->").map(({ url }) => url),
        ["https://a.com/"],
      );
      assert.deepEqual(readNote("[a](https://a.com/) <!-- card -->").webLinks.length, 1);
      assert.deepEqual(findLinkLines("[x](https://) <!-- card -->"), []);
    });
  });
});

describe("named HTML entities the plugin does not know", () => {
  it("never reads a title that differs from what Obsidian renders", () => {
    const lines = findLinkLines("[Caf&eacute;](https://x.com/) <!-- card -->");
    assert.ok(lines.length === 0 || lines[0]?.title === "Café", `title: ${lines[0]?.title}`);
  });

  it("never reads a URL that differs from what Obsidian renders", () => {
    const lines = findLinkLines("[a](https://x.com/?a=1&copy;b) <!-- card -->");
    assert.ok(
      lines.length === 0 || lines[0]?.url === "https://x.com/?a=1©b",
      `url: ${lines[0]?.url}`,
    );
  });

  it("still decodes the known entities", () => {
    const lines = findLinkLines("[A &amp; B](https://x.com/?a=1&amp;b=2) <!-- card -->");
    assert.equal(lines[0]?.title, "A & B");
    assert.equal(lines[0]?.url, "https://x.com/?a=1&b=2");
  });
});

describe("readNote with an image beside a card line", () => {
  it("does not count the image as a web link", () => {
    const note = readNote("[a](https://x.com) <!-- card -->\n![img](https://x.com/a.png)");
    assert.equal(note.webLinks.length, 1);
    assert.equal(note.webLinks[0]?.url, "https://x.com");
  });
});

describe("hiddenLines through findLinkLines", () => {
  const card = "[b](https://y.com) <!-- card -->";
  const urls = (source: string) => findLinkLines(source).map(({ url }) => url);

  it("reads a card after a `$$` in the middle of a paragraph that no `$$` closes", () => {
    assert.deepEqual(urls(`a $$ b\n\n${card}`), ["https://y.com"]);
  });

  it("reads a card between two unclosed mid-line `$$` in different paragraphs", () => {
    assert.deepEqual(urls(`a $$ b\n\n${card}\n\nc $$ d`), ["https://y.com"]);
  });

  it("reads no card after a line-start `$$` left unclosed", () => {
    assert.deepEqual(urls(`$$ price\n\n${card}`), []);
  });

  it("reads a card after a `$$` that an ideographic space puts off the line's start", () => {
    const note = "\u3000$$ x\n\n[A](https://a.com) <!-- card -->";
    assert.deepEqual(
      findLinkLines(note).map(({ line }) => line),
      [2],
    );
  });

  it("reads no card after an indented line-start `$$` left unclosed", () => {
    assert.deepEqual(urls(`  $$ price\n\n${card}`), []);
  });

  it("reads no card after a `$$` alone on a line left unclosed", () => {
    assert.deepEqual(urls(`x\n$$\n\n${card}`), []);
  });

  it("reads no card inside inline math that a `$$` closes within the paragraph", () => {
    assert.deepEqual(urls(`a $$ b\n${card}\nc $$ d`), []);
  });
});

describe("Windows line endings", () => {
  const card = "[a](https://x.com) <!-- card -->";

  it("reads a `$$` inside a line, unclosed before its paragraph ends, as text", () => {
    const crlf = `a $$ b\r\n\r\n${card}\r\n\r\nlater $$ x\r\n`;
    const lf = crlf.replaceAll("\r\n", "\n");
    const read = (source: string) => {
      const note = readNote(source);
      return { cards: note.linkLines.map((l) => l.url), links: note.webLinks.map((l) => l.url) };
    };
    assert.deepEqual(read(lf), { cards: ["https://x.com"], links: ["https://x.com"] });
    assert.deepEqual(read(crlf), read(lf));
  });

  it("hides the lines of a frontmatter that ends in CRLF", () => {
    const source = `---\r\nurl: ${card}\r\n---\r\n[b](https://y.com) <!-- card -->`;
    assert.deepEqual(
      findLinkLines(source).map((l) => l.url),
      ["https://y.com"],
    );
  });
});

describe("a numeric entity in a link name", () => {
  const titleOf = (name: string) =>
    findLinkLines(`[${name}](https://x.com) <!-- card -->`)[0]?.title;

  it("reads a surrogate code point as U+FFFD", () => {
    assert.equal(titleOf("&#xD800;"), "�");
  });

  it("reads a code point beyond U+10FFFF and U+0000 as U+FFFD", () => {
    assert.equal(titleOf("&#x110000;"), "�");
    assert.equal(titleOf("&#0;"), "�");
  });
});

describe("the marker's text", () => {
  it("is exactly `<!-- card -->`", () => {
    for (const marker of ["<!-- todo -->", "<!--card-->"]) {
      assert.deepEqual(findLinkLines(`[a](https://x.com) ${marker}`), [], marker);
    }
  });
});

describe("Obsidian's highlight and inline math in a link name", () => {
  const read = (name: string) => findLinkLines(`[${name}](https://x.com/n) <!-- card -->`);
  const titleOf = (name: string) => read(name)[0]?.title;

  it("reads the text Obsidian renders for a name holding a highlight", () => {
    const cases: [string, string][] = [
      ["a ==b== c", "a b c"],
      ["a==b==c", "abc"],
      ["==b==c==", "bc=="],
      ["a ==**b**== c", "a b c"],
      ["a == b == c", "a == b == c"],
      ["a ==b c", "a ==b c"],
      ["a \\==b== c", "a ==b== c"],
      ["a `==b==` c", "a ==b== c"],
    ];
    for (const [name, title] of cases) {
      assert.equal(titleOf(name), title, name);
    }
  });

  it("reads no line where the name holds inline math", () => {
    for (const name of [
      "a $h$ i",
      "$x$y z",
      "x$a$ b",
      "a $`x`$ b",
      "$a\\$b$ c",
      "a $$h$$ i",
      "a $[q](https://q.com)$ b",
    ]) {
      assert.deepEqual(read(name), [], name);
    }
  });

  it("keeps the text title of a name that is not inline math", () => {
    const cases: [string, string][] = [
      ["$5 and $6", "$5 and $6"],
      ["a $ h$ i", "a $ h$ i"],
      ["a $h $ i", "a $h $ i"],
      ["a $h$5 i", "a $h$5 i"],
      ["a \\$h$ i", "a $h$ i"],
    ];
    for (const [name, title] of cases) {
      assert.equal(titleOf(name), title, name);
    }
  });
});

describe("Obsidian's whitespace around and inside a link name", () => {
  it("reads no line where a space Markdown does not strip sits beside the link", () => {
    for (const line of [
      "\u3000[q](https://q.com) <!-- card -->",
      "\u00a0[q](https://q.com) <!-- card -->",
      "[q](https://q.com)\u3000<!-- card -->",
      "[q](https://q.com)\u00a0<!-- card -->",
    ]) {
      assert.deepEqual(findLinkLines(line), [], JSON.stringify(line));
    }
  });

  it("still collapses ASCII spaces, tabs and newlines in a name", () => {
    assert.equal(findLinkLines("[n  \t m](https://x.com) <!-- card -->")[0]?.title, "n m");
  });

  it("keeps the spaces Obsidian neither collapses nor trims in a name", () => {
    const cases: [string, string][] = [
      ["n\u00a0\u00a0m", "n\u00a0\u00a0m"],
      ["p\u3000\u3000q", "p\u3000\u3000q"],
      ["\u3000n\u3000", "\u3000n\u3000"],
    ];
    for (const [name, title] of cases) {
      assert.equal(
        findLinkLines(`[${name}](https://x.com) <!-- card -->`)[0]?.title,
        title,
        JSON.stringify(name),
      );
    }
  });
});

describe("Obsidian's highlight flanking and escaped dollars in a link name", () => {
  const read = (name: string) => findLinkLines(`[${name}](https://x.com) <!-- card -->`);

  it("highlights beside punctuation as Obsidian does", () => {
    const cases: [string, string][] = [
      ["a==(b)== c", "a(b) c"],
      ["(==b==)", "(b)"],
      ["x ==(b)== y", "x (b) y"],
      ["a ==b==. c", "a b. c"],
    ];
    for (const [name, title] of cases) {
      assert.equal(read(name)[0]?.title, title, name);
    }
  });

  it("reads an escaped dollar as text, and a lone dollar inside display math as math", () => {
    assert.equal(read("$a\\$ b")[0]?.title, "$a$ b");
    assert.deepEqual(read("$$a$b$$ c"), []);
  });
});
