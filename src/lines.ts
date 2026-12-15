import type { SyntaxNode } from "@lezer/common";
import { obsidianParser } from "@mnaoumov/obsidian-markdown-parser/lezer";

/** Text Markdown reads as nothing around a line's content: spaces and tabs. */
const BLANK = /^[ \t]*$/;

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
  const tree = obsidianParser.parse(source);
  const lineStarts = startsOfLines(source);
  return {
    linkLines: linkLinesOf(source, tree.topNode, lineStarts),
    webLinks: webLinksOf(source, tree.topNode, lineStarts),
  };
}

function webLinksOf(source: string, top: SyntaxNode, lineStarts: number[]): WebLink[] {
  const definitions = definitionsOf(source, top);
  const links: WebLink[] = [];
  top.cursor().iterate((node) => {
    // A definition renders no anchor; the links that use it do.
    if (node.name === "Image" || node.name === "LinkReference") return false;
    if (!KINDS[node.name]) return undefined;
    const urlNode = urlNodeOf(source, node.node);
    const url = urlNode ? urlOf(source, urlNode) : referencedUrl(source, node.node, definitions);
    if (url !== undefined && isWebUrl(url))
      links.push({ line: lineAt(lineStarts, node.from), url });
    return false;
  });
  return links;
}

/**
 * The note's link reference definitions, `[label]: URL`, by their normalized
 * label; where two share a label, the first counts, as CommonMark reads them.
 * A definition whose URL the plugin cannot read is kept as undefined, so a
 * later one does not take its place.
 */
function definitionsOf(source: string, top: SyntaxNode): Map<string, string | undefined> {
  const definitions = new Map<string, string | undefined>();
  top.cursor().iterate((node) => {
    if (node.name !== "LinkReference") return undefined;
    const label = node.node.getChild("LinkLabel");
    const urlNode = node.node.getChild("URL");
    if (label && urlNode) {
      const key = normalizeLabel(source.slice(label.from + 1, label.to - 1));
      if (!definitions.has(key)) definitions.set(key, urlOf(source, urlNode));
    }
    return false;
  });
  return definitions;
}

/**
 * The URL a reference link, `[name][label]`, `[name][]` or `[name]`, takes from
 * its definition; undefined where it is an inline link or no definition matches,
 * as such a link renders no anchor.
 */
function referencedUrl(
  source: string,
  link: SyntaxNode,
  definitions: Map<string, string | undefined>,
): string | undefined {
  if (link.name !== "Link") return undefined;
  for (let child = link.firstChild; child; child = child.nextSibling) {
    if (child.name === "LinkMark" && source[child.from] === "(") return undefined;
  }
  const label = link.getChild("LinkLabel");
  const name = nameRange(source, link);
  const text =
    label && label.to - label.from > 2
      ? source.slice(label.from + 1, label.to - 1)
      : name && source.slice(name.from, name.to);
  return text === undefined ? undefined : definitions.get(normalizeLabel(text));
}

/** A label as CommonMark matches it: trimmed, whitespace runs collapsed, case folded. */
function normalizeLabel(label: string): string {
  return label
    .trim()
    .replace(/[ \t\r\n]+/g, " ")
    .toLowerCase()
    .toUpperCase();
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
  const parent = urlNode.parent?.name;
  if (parent !== "Link" && parent !== "LinkReference") return written;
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

function linkLinesOf(source: string, top: SyntaxNode, lineStarts: number[]): LinkLine[] {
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
      let to = Math.min(endOfLine(source, lineStarts, line), block.to);
      // A line of a note with Windows line endings ends before its `\r`.
      if (source[to - 1] === "\r") to--;
      while (next < inline.length && inline[next]!.from < from) next++;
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
  if (name) linkLine.name = name;
  return linkLine;
}

/** Whether the URL is one the plugin draws: an `http` or `https` URL that parses. */
export function isWebUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  // Not `URL.canParse`, which older WebViews that Obsidian mobile runs on lack.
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

const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", "\u00a0"],
]);

function nameRange(source: string, link: SyntaxNode): { from: number; to: number } | undefined {
  const open = link.firstChild;
  let close = open?.nextSibling;
  while (close && !(close.name === "LinkMark" && source[close.from] === "]")) {
    close = close.nextSibling;
  }
  return open && close ? { from: open.to, to: close.from } : undefined;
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
  return ENTITIES.get(body);
}
