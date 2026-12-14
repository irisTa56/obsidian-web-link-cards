import { type CardLine, type CardSettings, cardsOf } from "./cards.ts";
import { isWebUrl, readNote } from "./lines.ts";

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
  const note = readNoteOnce(source);
  const inSection = ({ line }: { line: number }) =>
    line >= section.lineStart && line <= section.lineEnd;
  const links = note.webLinks.filter(inSection);
  const none = renderedHrefs.map(() => undefined);
  if (links.length !== renderedHrefs.length) return none;
  if (links.some((link, i) => !sameUrl(link.url, renderedHrefs[i]!))) return none;
  const cards = new Map(cardsOf(note.linkLines, path, settings).map((card) => [card.line, card]));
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

/**
 * The last note read, kept because Obsidian renders a note's sections one by
 * one and each would otherwise parse the whole note again.
 */
let lastRead: { source: string; note: ReturnType<typeof readNote> } | undefined;

function readNoteOnce(source: string): ReturnType<typeof readNote> {
  if (lastRead?.source !== source) lastRead = { source, note: readNote(source) };
  return lastRead.note;
}
