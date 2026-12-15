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

  it("reads a titled line whatever its name holds, giving the name's offsets and no title", () => {
    for (const name of [
      "Plain name",
      "a \\] b",
      "*em* and `code` &amp; <b>bold</b>",
      "![alt](https://a.com/i.png)",
      "",
      "a ==b== c",
      "a $h$ i",
      "a $$h$$ i",
      "a $[q](https://q.com)$ b",
      "Caf&eacute;",
      "&#xD800;",
      "n\u00a0\u00a0m",
    ]) {
      const source = `[${name}](https://x.com/n) <!-- card -->`;
      const [line] = findLinkLines(source);
      assert.deepEqual(
        line && [line.url, source.slice(line.name!.from, line.name!.to), "title" in line],
        ["https://x.com/n", name, false],
        name,
      );
    }
  });

  it("reads a URL inside a name as part of the name, not as the destination", () => {
    assert.equal(findLinkLines("[https://a.com/x\\_y](https://b.com/)")[0]?.url, "https://b.com/");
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
  it("never reads a URL that differs from what Obsidian renders", () => {
    const lines = findLinkLines("[a](https://x.com/?a=1&copy;b) <!-- card -->");
    assert.ok(
      lines.length === 0 || lines[0]?.url === "https://x.com/?a=1©b",
      `url: ${lines[0]?.url}`,
    );
  });

  it("reads no link for a name that is a property of Object.prototype", () => {
    for (const name of ["constructor", "toString", "hasOwnProperty"]) {
      const source = `[a](https://x.com/?q=&${name};) <!-- card -->`;
      assert.deepEqual(findLinkLines(source), [], `link line for &${name};`);
      assert.deepEqual(readNote(source).webLinks, [], `web link for &${name};`);
    }
  });

  it("still decodes the known entities in a URL", () => {
    const lines = findLinkLines("[A &amp; B](https://x.com/?a=1&amp;b=2) <!-- card -->");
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

describe("the frontmatter, `%%` comments and `$$` math through findLinkLines", () => {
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

  it("ends every link line before its line ending, wherever it sits in its paragraph", () => {
    const a = "[a](https://a.com) <!-- card -->";
    const b = "[b](https://b.com) <!-- card -->";
    const c = "[c](https://c.com) <!-- card -->";
    const sources = [
      `${a}\r\n${b}\r\n${c}`,
      `${a}\r\n${b}\r\n${c}\r\n`,
      `${a}\r\n${b}\r\n${c}\r\n\r\ntext\r\n`,
      `${a}\r\n\r\n${b}\r\n\r\n${c}`,
      `${a}\n${b}\n${c}`,
      `${a}\n${b}\n${c}\n\ntext\n`,
    ];
    for (const source of sources) {
      assert.deepEqual(
        findLinkLines(source).map((l) => source.slice(l.from, l.to)),
        [a, b, c],
        JSON.stringify(source),
      );
    }
  });

  it("hides the lines of a frontmatter that ends in CRLF", () => {
    const source = `---\r\nurl: ${card}\r\n---\r\n[b](https://y.com) <!-- card -->`;
    assert.deepEqual(
      findLinkLines(source).map((l) => l.url),
      ["https://y.com"],
    );
  });
});

describe("the marker's text", () => {
  it("is exactly `<!-- card -->`", () => {
    for (const marker of ["<!-- todo -->", "<!--card-->"]) {
      assert.deepEqual(findLinkLines(`[a](https://x.com) ${marker}`), [], marker);
    }
  });
});

describe("Obsidian's whitespace beside a link", () => {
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
});

describe("numeric entities Obsidian reads as U+FFFD in a URL", () => {
  it("reads U+0000, a surrogate and a code point past U+10FFFF as U+FFFD", () => {
    for (const entity of ["&#0;", "&#xD800;", "&#x110000;", "&#12345678;"]) {
      const source = `[t](https://a.com/${entity}) <!-- card -->`;
      assert.equal(findLinkLines(source)[0]?.url, "https://a.com/\ufffd", entity);
    }
  });
});

describe("reference definitions sharing a label", () => {
  const urls = (source: string) => readNote(source).webLinks.map((link) => link.url);

  it("takes the first definition", () => {
    assert.deepEqual(urls("[a]\n\n[a]: https://x.com\n[a]: https://y.com"), ["https://x.com"]);
  });

  it("takes the first even where the plugin cannot read its URL", () => {
    assert.deepEqual(urls("[a]\n\n[a]: https://u.com/&zzz;\n[a]: https://v.com"), []);
  });

  it("matches labels by case folding, as `[ẞ]` matches `[SS]:`", () => {
    assert.deepEqual(urls("[ẞ]\n\n[SS]: https://s.com"), ["https://s.com"]);
  });
});

describe("reference-style links", () => {
  const urls = (source: string) => readNote(source).webLinks.map(({ url }) => url);

  it("counts a definition as no web link", () => {
    assert.deepEqual(urls("[r]: https://b.com"), []);
  });

  it("counts a usage, full, collapsed or shortcut, with its definition's URL", () => {
    const definition = "\n\n[r]: https://b.com";
    const twice = ["https://b.com", "https://b.com"];
    assert.deepEqual(urls(`see [ref][r] and [ref][r]${definition}`), twice);
    assert.deepEqual(urls(`see [r][] and [r][]${definition}`), twice);
    assert.deepEqual(urls(`see [r] and [r]${definition}`), twice);
  });

  it("matches a label case-insensitively with whitespace runs collapsed", () => {
    assert.deepEqual(urls("see [x][Foo   Bar] and [FOO BAR][]\n\n[foo bar]: https://b.com"), [
      "https://b.com",
      "https://b.com",
    ]);
  });

  it("counts a usage before its definition, on the usage's line", () => {
    assert.deepEqual(readNote("a\nsee [x][r]\n\n[r]: https://b.com").webLinks, [
      { line: 1, url: "https://b.com" },
    ]);
  });

  it("holds the links that render, in source order", () => {
    const source = [
      "[r]: https://b.com",
      "[A](https://a.com) <!-- card -->",
      "",
      "see [r] and [x][s] and [none]",
      "",
      "[s]: https://c.com",
    ].join("\n");
    assert.deepEqual(urls(source), ["https://a.com", "https://b.com", "https://c.com"]);
  });

  it("counts no usage whose label has no definition", () => {
    assert.deepEqual(urls("see [x] and [x][y]\n\n[r]: https://b.com"), []);
  });
});
