import { type CardLine, type CardSettings, cardsOf } from "./cards.ts";
import { isWebUrl, readNote, type WebLink } from "./lines.ts";

/** The lines of the note a rendered section covers, as Obsidian gives them. */
export interface SectionLines {
  lineStart: number;
  lineEnd: number;
}

/**
 * Pairs the web links of a section's source, in order, with the hrefs of the
 * section's rendered web links, and gives, for each rendered link, the card
 * its source line makes, if any. Where the counts or any pair's URLs differ,
 * the pairing is unsure, so no link gets a card.
 */
export function pairSection(
  source: string,
  path: string,
  settings: CardSettings,
  section: SectionLines,
  renderedHrefs: readonly string[],
): (CardLine | undefined)[] {
  if (renderedHrefs.length === 0) return [];
  const { webLinks, cards } = readNoteOnce(source, path, settings);
  const links = webLinks.slice(
    firstAtOrAfter(webLinks, section.lineStart),
    firstAtOrAfter(webLinks, section.lineEnd + 1),
  );
  const none = renderedHrefs.map(() => undefined);
  if (links.length !== renderedHrefs.length) return none;
  if (links.some((link, i) => !sameUrl(link.url, renderedHrefs[i]!))) return none;
  return links.map((link) => cards.get(link.line));
}

function sameUrl(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

function normalize(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

/**
 * The web links rendered in a section, leaving out those of a note embedded in
 * it. Obsidian may hand over a section already placed inside an embed, so only
 * an embed within the section counts.
 */
export function renderedLinks(section: HTMLElement): HTMLAnchorElement[] {
  return [...section.querySelectorAll("a")].filter((anchor) => {
    const embed = anchor.closest(".internal-embed, .markdown-embed");
    return (
      isWebUrl(anchor.getAttribute("href") ?? "") && (embed === null || !section.contains(embed))
    );
  });
}

/** The index of the first link on or after the line; the links come in source order. */
function firstAtOrAfter(links: readonly WebLink[], line: number): number {
  let low = 0;
  let high = links.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (links[mid]!.line < line) low = mid + 1;
    else high = mid;
  }
  return low;
}

interface ReadNote {
  source: string;
  path: string;
  settings: CardSettings;
  webLinks: WebLink[];
  /** The note's cards by their line. */
  cards: Map<number, CardLine>;
}

/**
 * The last note read and its cards, kept because Obsidian renders a note's
 * sections one by one and each would otherwise read the whole note again.
 * Settings are compared by identity, so changed settings must be a new object.
 */
let lastRead: ReadNote | undefined;

function readNoteOnce(source: string, path: string, settings: CardSettings): ReadNote {
  if (lastRead?.source !== source || lastRead.path !== path || lastRead.settings !== settings) {
    const note = readNote(source);
    const cards = new Map(cardsOf(note.linkLines, path, settings).map((card) => [card.line, card]));
    lastRead = { source, path, settings, webLinks: note.webLinks, cards };
  }
  return lastRead;
}

/** Replaces the rendered link of a card line with the card's element, dropping the line breaks Markdown leaves around the line. */
export function replaceLinkLine(anchor: HTMLAnchorElement, holder: HTMLElement): void {
  // A line break left beside the card would add a blank line; the marker
  // renders as a comment, and the line's ends as whitespace, between them.
  lineBreakFrom(anchor, (node) => node.previousSibling)?.remove();
  lineBreakFrom(anchor, (node) => node.nextSibling)?.remove();
  anchor.replaceWith(holder);
}

/** The first `<br>` beside the node in one direction, past whitespace and comments only. */
function lineBreakFrom(
  node: ChildNode,
  step: (node: ChildNode) => ChildNode | null,
): ChildNode | undefined {
  for (let sibling = step(node); sibling; sibling = step(sibling)) {
    if (sibling.nodeName === "BR") return sibling;
    const blank =
      sibling.nodeType === sibling.COMMENT_NODE ||
      (sibling.nodeType === sibling.TEXT_NODE && sibling.textContent?.trim() === "");
    if (!blank) return undefined;
  }
  return undefined;
}
