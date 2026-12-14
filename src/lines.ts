import type { SyntaxNode } from "@lezer/common";
import { GFM, type InlineContext, type MarkdownConfig, parser } from "@lezer/markdown";

const SPACE = /\s/;
/**
 * Text Markdown reads as nothing around a line's content: spaces and tabs, and
 * the carriage return that ends a line in a note with Windows line endings.
 */
const BLANK = /^[ \t]*\r?$/;
/** One object, as the parser pairs delimiters by their type's identity. */
const HIGHLIGHT = { resolve: "Highlight", mark: "HighlightMark" };

/**
 * Per paragraph, where a scan for the `$` or `$$` closing math found none.
 * Whether a `$` can close math does not depend on where the math opened, so no
 * later opener finds one either, and each paragraph is scanned once.
 */
const unclosed = new WeakMap<InlineContext, { inline?: number; display?: number }>();

/** Obsidian's inline syntax that Markdown lacks, read as Obsidian's Reading view reads it. */
const OBSIDIAN: MarkdownConfig = {
  defineNodes: ["Highlight", "HighlightMark", "InlineMath"],
  parseInline: [
    {
      // `==text==`, where no whitespace follows the opening `==` or precedes
      // the closing one; unlike GFM's `~~`, punctuation beside it changes nothing.
      name: "Highlight",
      parse(cx, next, pos) {
        if (next !== 61 || cx.char(pos + 1) !== 61 || cx.char(pos + 2) === 61) return -1;
        const before = cx.slice(pos - 1, pos);
        const after = cx.slice(pos + 2, pos + 3);
        const spaceBefore = before === "" || SPACE.test(before);
        const spaceAfter = after === "" || SPACE.test(after);
        return cx.addDelimiter(HIGHLIGHT, pos, pos + 2, !spaceAfter, !spaceBefore);
      },
    },
    {
      // `$$tex$$`, or `$tex$` where no space follows the opening `$` and the
      // closing one has no space before it and no digit after it. Math is read
      // before links and code inside it, and an escaped `$` neither opens nor
      // closes it.
      name: "InlineMath",
      parse(cx, next, pos) {
        if (next !== 36) return -1;
        const display = cx.char(pos + 1) === 36;
        const first = pos + (display ? 2 : 1);
        if (!display && (first >= cx.end || SPACE.test(cx.slice(first, first + 1)))) return -1;
        const kind = display ? "display" : "inline";
        const memo = unclosed.get(cx) ?? {};
        unclosed.set(cx, memo);
        const none = memo[kind];
        if (none !== undefined && first >= none) return -1;
        for (let at = first; at < cx.end; at++) {
          const char = cx.char(at);
          if (char === 92) {
            at++;
            continue;
          }
          if (char !== 36) continue;
          if (display) {
            if (cx.char(at + 1) !== 36) continue;
            return cx.addElement(cx.elt("InlineMath", pos, at + 2));
          }
          if (SPACE.test(cx.slice(at - 1, at)) || /\d/.test(cx.slice(at + 1, at + 2))) continue;
          return cx.addElement(cx.elt("InlineMath", pos, at + 1));
        }
        memo[kind] = first;
        return -1;
      },
    },
  ],
};

const markdown = parser.configure([GFM, OBSIDIAN]);

export interface LinkLine {
  /** The line's index in the note, counting from 0. */
  line: number;
  /** Offsets of the line's start and end in the note. */
  from: number;
  to: number;
  /** A titled link, `[name](URL)`, or a bare URL, `URL` or `<URL>`. */
  kind: "titled" | "bare";
  url: string;
  /** Whether the line ends with the marker `<!-- card -->`. */
  marked: boolean;
  /**
   * A titled link's name as Markdown reads it, as plain text with its runs of
   * ASCII whitespace collapsed, an image counting as no text; absent on a bare URL.
   */
  title?: string;
  /** Offsets in the note of a titled link's name, between its brackets. */
  name?: { from: number; to: number };
  /** Offsets in the note of the link itself, `[name](URL)`, `URL` or `<URL>`. */
  link: { from: number; to: number };
}

/** The inline nodes a link-only line holds, by the kind of line each makes. */
const KINDS: Record<string, LinkLine["kind"] | undefined> = {
  Link: "titled",
  URL: "bare",
  Autolink: "bare",
};

export const MARKER = "<!-- card -->";

/**
 * Finds the note's link-only lines: a line of a top-level paragraph holding
 * one `http` or `https` link and, at most, the marker after it.
 */
export function findLinkLines(source: string): LinkLine[] {
  return readNote(source).linkLines;
}

/** An `http` or `https` link the note renders as a link, wherever it sits. */
export interface WebLink {
  line: number;
  url: string;
}

export interface Note {
  linkLines: LinkLine[];
  /** Every web link the note renders, in the order the source holds them. */
  webLinks: WebLink[];
}

export function readNote(source: string): Note {
  const tree = markdown.parse(source);
  const lineStarts = startsOfLines(source);
  const hidden = hiddenLines(source, tree.topNode, lineStarts);
  return {
    linkLines: linkLinesOf(source, tree.topNode, lineStarts, hidden),
    webLinks: webLinksOf(source, tree.topNode, lineStarts, hidden),
  };
}

function webLinksOf(
  source: string,
  top: SyntaxNode,
  lineStarts: number[],
  hidden: Set<number>,
): WebLink[] {
  const links: WebLink[] = [];
  top.cursor().iterate((node) => {
    if (node.name === "Image") return false;
    if (!KINDS[node.name]) return undefined;
    const urlNode = urlNodeOf(source, node.node);
    const line = lineAt(lineStarts, node.from);
    if (urlNode && !hidden.has(line)) {
      const url = urlOf(source, urlNode);
      if (url !== undefined && isWebUrl(url)) links.push({ line, url });
    }
    return false;
  });
  return links;
}

/**
 * The node holding a link's destination: the bare URL itself, or, in a titled
 * link, the URL after its name, which may hold a URL of its own.
 */
function urlNodeOf(source: string, link: SyntaxNode): SyntaxNode | null {
  if (link.name === "URL") return link;
  const name = link.name === "Link" ? nameRange(source, link) : undefined;
  for (let child = link.firstChild; child; child = child.nextSibling) {
    if (child.name === "URL" && (!name || child.from >= name.to)) return child;
  }
  return null;
}

/**
 * The URL as Obsidian renders it: a link's destination with its backslash
 * escapes and entities resolved, as CommonMark reads them, and a bare URL or an
 * autolink as written, since CommonMark reads none in them; undefined where it
 * holds a named entity the plugin does not know.
 */
function urlOf(source: string, urlNode: SyntaxNode): string | undefined {
  const written = source.slice(urlNode.from, urlNode.to);
  if (urlNode.parent?.name !== "Link") return written;
  let known = true;
  // One pass, so an escaped `&` starts no entity.
  const url = written
    .replace(/^<(.*)>$/s, "$1")
    .replace(
      /\\([!-/:-@[-`{-~])|&(?:#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g,
      (match, escaped?: string) => {
        const decoded = escaped ?? decodeEntity(match);
        if (decoded === undefined) known = false;
        return decoded ?? match;
      },
    );
  return known ? url : undefined;
}

function linkLinesOf(
  source: string,
  top: SyntaxNode,
  lineStarts: number[],
  hidden: Set<number>,
): LinkLine[] {
  const found: LinkLine[] = [];
  for (let block = top.firstChild; block; block = block.nextSibling) {
    if (block.name !== "Paragraph") continue;
    const inline: SyntaxNode[] = [];
    for (let child = block.firstChild; child; child = child.nextSibling) inline.push(child);
    // The inline nodes come in order, so each line's are found from where the
    // previous line's search stopped.
    let next = 0;
    let line = lineAt(lineStarts, block.from);
    for (; line < lineStarts.length && lineStarts[line]! < block.to; line++) {
      const from = lineStarts[line]!;
      const to = Math.min(endOfLine(source, lineStarts, line), block.to);
      while (next < inline.length && inline[next]!.from < from) next++;
      if (hidden.has(line)) continue;
      const onLine: SyntaxNode[] = [];
      for (let i = next; i < inline.length && inline[i]!.from <= to; i++) {
        if (inline[i]!.to <= to) onLine.push(inline[i]!);
      }
      const linkLine = readLine(source, line, from, to, onLine);
      if (linkLine) found.push(linkLine);
    }
  }
  return found;
}

function readLine(
  source: string,
  line: number,
  from: number,
  to: number,
  nodes: SyntaxNode[],
): LinkLine | undefined {
  const [link, marker, ...rest] = nodes;
  if (!link || rest.length > 0) return undefined;
  if (marker && (marker.name !== "Comment" || source.slice(marker.from, marker.to) !== MARKER)) {
    return undefined;
  }
  const end = marker ? marker.to : link.to;
  const outside = source.slice(from, link.from) + source.slice(link.to, marker?.from ?? link.to);
  if (!BLANK.test(outside) || !BLANK.test(source.slice(end, to))) return undefined;
  const kind = KINDS[link.name];
  if (!kind) return undefined;
  const urlNode = urlNodeOf(source, link);
  if (!urlNode) return undefined;
  const url = urlOf(source, urlNode);
  if (url === undefined || !isWebUrl(url)) return undefined;
  const linkLine: LinkLine = {
    line,
    from,
    to,
    kind,
    url,
    marked: marker !== undefined,
    link: { from: link.from, to: link.to },
  };
  const name = kind === "titled" ? nameRange(source, link) : undefined;
  if (name) {
    const title = readText(source, link, name.from, name.to);
    // A name the plugin cannot read as Obsidian renders it draws no card.
    if (title === undefined) return undefined;
    linkLine.name = name;
    // HTML collapses only ASCII whitespace; a no-break or ideographic space shows as written.
    linkLine.title = title.replace(/[ \t\n\r\f]+/g, " ").replace(/^ | $/g, "");
  }
  return linkLine;
}

/** Whether the URL is one the plugin draws: an `http` or `https` URL that parses. */
export function isWebUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  // Not `URL.canParse`, which the WebView of iOS before 17 lacks.
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

function startsOfLines(source: string): number[] {
  const starts = [0];
  for (let i = source.indexOf("\n"); i !== -1; i = source.indexOf("\n", i + 1)) starts.push(i + 1);
  return starts;
}

/** The line holding the offset, found by binary search over the lines' starts. */
function lineAt(starts: number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (starts[mid]! <= offset) low = mid;
    else high = mid - 1;
  }
  return low;
}

function endOfLine(source: string, starts: number[], line: number): number {
  const next = starts[line + 1];
  return next === undefined ? source.length : next - 1;
}

/** Nodes whose text Obsidian reads as code, where `%%` and `$$` open nothing. */
const CODE = new Set(["FencedCode", "CodeBlock", "InlineCode"]);

/**
 * The lines that any part of the frontmatter, a `%%` comment or `$$` math
 * touches: Obsidian's syntax, which the Markdown parser does not know. A `%%`
 * left open, or a `$$` left open at the start of a line, hides the rest of the
 * note.
 */
function hiddenLines(source: string, top: SyntaxNode, lineStarts: number[]): Set<number> {
  const ranges: [number, number][] = [];
  const frontmatter = /^---\r?\n(?:.*\r?\n)*?---[ \t]*(?:\r?\n|$)/.exec(source);
  if (frontmatter) ranges.push([0, frontmatter[0].length - 1]);
  const code: [number, number][] = [];
  top.cursor().iterate((node) => {
    if (CODE.has(node.name)) {
      code.push([node.from, node.to]);
      return false;
    }
    return undefined;
  });
  // The code ranges come in order and do not overlap, so a binary search finds
  // the one that could hold an offset.
  const inCode = (offset: number) => {
    let low = 0;
    let high = code.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const [from, to] = code[mid]!;
      if (offset < from) high = mid - 1;
      else if (offset >= to) low = mid + 1;
      else return true;
    }
    return false;
  };
  const start = ranges[0]?.[1] ?? 0;
  const delimiters = /%%|\$\$/g;
  delimiters.lastIndex = start;
  for (let open = delimiters.exec(source); open; open = delimiters.exec(source)) {
    if (inCode(open.index)) continue;
    let close = source.indexOf(open[0], open.index + 2);
    while (close !== -1 && inCode(close)) close = source.indexOf(open[0], close + 2);
    // A `$$` inside a line opens math only up to the end of its paragraph, where
    // Obsidian reads it as text if nothing closes it.
    if (open[0] === "$$" && !startsLine(source, open.index)) {
      const paragraphEnd = /\r?\n[ \t]*\r?\n/g;
      paragraphEnd.lastIndex = open.index;
      const end = paragraphEnd.exec(source)?.index ?? source.length;
      if (close === -1 || close > end) {
        delimiters.lastIndex = open.index + 2;
        continue;
      }
    }
    const end = close === -1 ? source.length : close + 2;
    ranges.push([open.index, end - 1]);
    delimiters.lastIndex = end;
  }
  const lines = new Set<number>();
  for (const [from, to] of ranges) {
    const last = lineAt(lineStarts, to);
    for (let line = lineAt(lineStarts, from); line <= last; line++) lines.add(line);
  }
  return lines;
}

/** Whether only spaces come before the offset on its line. */
function startsLine(source: string, offset: number): boolean {
  return BLANK.test(source.slice(source.lastIndexOf("\n", offset - 1) + 1, offset));
}

/** Inline nodes that add nothing to the text a name reads as. */
const SILENT = new Set([
  "LinkMark",
  "EmphasisMark",
  "CodeMark",
  "StrikethroughMark",
  "HighlightMark",
  "HTMLTag",
  "Comment",
  "Image",
]);

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

function nameRange(source: string, link: SyntaxNode): { from: number; to: number } | undefined {
  const open = link.firstChild;
  let close = open?.nextSibling;
  while (close && !(close.name === "LinkMark" && source[close.from] === "]")) {
    close = close.nextSibling;
  }
  return open && close ? { from: open.to, to: close.from } : undefined;
}

/**
 * The text as Markdown reads it; undefined where it holds a named entity the
 * plugin does not know, or math, which Obsidian renders as no text.
 */
function readText(
  source: string,
  parent: SyntaxNode,
  from: number,
  to: number,
): string | undefined {
  let text = "";
  let at = from;
  for (let child = parent.firstChild; child; child = child.nextSibling) {
    if (child.to <= from || child.from >= to) continue;
    text += source.slice(at, child.from);
    at = child.to;
    if (SILENT.has(child.name)) continue;
    if (child.name === "InlineMath") return undefined;
    let part: string | undefined;
    if (child.name === "Escape") part = source.slice(child.from + 1, child.to);
    else if (child.name === "URL") part = unescape(source.slice(child.from, child.to));
    else if (child.name === "Entity") part = decodeEntity(source.slice(child.from, child.to));
    else part = readText(source, child, child.from, child.to);
    if (part === undefined) return undefined;
    text += part;
  }
  return text + source.slice(at, to);
}

/**
 * Resolves backslash escapes in a URL the parser found inside a name, where it
 * reads no escapes, though the name's text resolves them.
 */
function unescape(text: string): string {
  return text.replace(/\\([!-/:-@[-`{-~])/g, "$1");
}

/** The character an entity stands for; undefined for a named entity the plugin does not know. */
function decodeEntity(entity: string): string | undefined {
  const body = entity.slice(1, -1);
  const code = /^#x([0-9a-f]+)$/i.exec(body)?.[1] ?? /^#([0-9]+)$/.exec(body)?.[1];
  if (code !== undefined) {
    const point = Number.parseInt(code, body[1] === "x" || body[1] === "X" ? 16 : 10);
    const valid = point > 0 && point <= 0x10ffff && (point < 0xd800 || point > 0xdfff);
    return valid ? String.fromCodePoint(point) : "\ufffd";
  }
  return ENTITIES[body];
}
