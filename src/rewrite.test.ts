import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { obsidianParser } from "@mnaoumov/obsidian-markdown-parser/lezer";
import { findLinkLines } from "./lines.ts";
import { addMarker, makeTitledLink, removeMarker, writeTitle } from "./rewrite.ts";

describe("addMarker and removeMarker", () => {
  it("change only the marker and the space before it", () => {
    assert.equal(addMarker("[A](https://a.com)"), "[A](https://a.com) <!-- card -->");
    assert.equal(removeMarker("[A](https://a.com) <!-- card -->"), "[A](https://a.com)");
    assert.equal(removeMarker("[A](https://a.com)  <!-- card -->"), "[A](https://a.com) ");
  });
});

/** The name of the titled link a single line holds, as written. */
function nameOf(line: string): string {
  const name = findLinkLines(line)[0]?.name;
  assert.ok(name, line);
  return line.slice(name.from, name.to);
}

/**
 * The syntax nodes the parser reads inside the name of the titled link a
 * single line holds, other than escapes: none where the name reads as text.
 */
function syntaxInName(line: string): string[] {
  const name = findLinkLines(line)[0]?.name;
  assert.ok(name, line);
  const found: string[] = [];
  obsidianParser.parse(line).iterate({
    enter: (node) => {
      if (node.from < name.from || node.to > name.to) return;
      if (node.name !== "Escape") found.push(node.name);
      return false;
    },
  });
  return found;
}

describe("writeTitle", () => {
  it("writes the title as the link's name, escaped so the name reads as the title", () => {
    const titles = [
      "Plain title",
      "Markdown *em* _u_ `code` [x](y) ~~s~~ ==h== \\ back",
      "HTML <b>bold</b> &amp; entity",
      "Obsidian %%comment%% $math$ [[wiki]] #tag ^block",
      "Table | cell ![image](z)",
    ];
    for (const title of titles) {
      const note = "Intro\n\n[old](https://a.com/x) <!-- card -->\n\nOutro";
      const line = writeTitle(note, 2, title);
      assert.ok(line !== undefined, title);
      assert.ok(line.endsWith("](https://a.com/x) <!-- card -->"), line);
      const [read] = findLinkLines(line);
      assert.deepEqual([read?.kind, read?.url], ["titled", "https://a.com/x"], line);
      assert.equal(nameOf(line).replace(/\\(.)/g, "$1"), title, line);
      assert.deepEqual(syntaxInName(line), [], line);
    }
  });

  it("collapses the title's runs of whitespace, line breaks included", () => {
    const line = writeTitle("[old](https://a.com)", 0, "  Two\n   lines\t here ");
    assert.equal(line, "[Two lines here](https://a.com)");
  });

  for (const [label, title] of [
    ["spaces", "    "],
    ["an ideographic space", "\u3000"],
    ["mixed whitespace", " \t\n\u3000 "],
    ["nothing", ""],
  ] as const) {
    it(`does not return a line with an empty name for a title of ${label}`, () => {
      const line = writeTitle("[a](https://a.com/) <!-- card -->", 0, title);
      if (line !== undefined) assert.equal(nameOf(line), "a", line);
    });
  }
});

describe("makeTitledLink", () => {
  it("rewrites a bare URL line as a titled link named with its URL, with the marker where asked", () => {
    const cases: [string, string][] = [
      ["https://a.com/x_y", "[https://a.com/x\\_y](https://a.com/x_y) <!-- card -->"],
      ["<https://a.com/>", "[https://a.com/](https://a.com/) <!-- card -->"],
      ["https://a.com/ <!-- card -->", "[https://a.com/](https://a.com/) <!-- card -->"],
      [
        "https://en.wikipedia.org/wiki/A_(b)",
        "[https://en.wikipedia.org/wiki/A\\_\\(b\\)](<https://en.wikipedia.org/wiki/A_(b)>) <!-- card -->",
      ],
    ];
    for (const [line, expected] of cases) {
      assert.equal(makeTitledLink(line, 0, true), expected, line);
    }
  });

  it("rewrites a bare URL line as a titled link with no marker where none is asked, removing a typed one", () => {
    const cases: [string, string][] = [
      ["https://a.com/", "[https://a.com/](https://a.com/)"],
      ["<https://a.com/>", "[https://a.com/](https://a.com/)"],
      ["https://a.com/ <!-- card -->", "[https://a.com/](https://a.com/)"],
      ["  https://a.com/ <!-- card -->", "  [https://a.com/](https://a.com/)"],
    ];
    for (const [line, expected] of cases) {
      assert.equal(makeTitledLink(line, 0, false), expected, line);
    }
  });

  it("gives nothing on a line that is not a bare URL line", () => {
    assert.equal(makeTitledLink("[A](https://a.com)", 0, true), undefined);
    assert.equal(makeTitledLink("text https://a.com", 0, false), undefined);
  });

  it("gives nothing where the rewritten line would not read as a titled link to the same URL", () => {
    // The backslash ending the URL would escape the parenthesis closing the link.
    assert.equal(makeTitledLink("https://a.com/x\\", 0, true), undefined);
    assert.equal(makeTitledLink("https://a.com/x\\", 0, false), undefined);
  });
});
