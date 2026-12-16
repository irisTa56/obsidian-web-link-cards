import { findLinkLines, MARKER } from "./lines.ts";

/** Adds a space and the marker at the line's end. */
export function addMarker(line: string): string {
  return `${line} ${MARKER}`;
}

/** Removes the marker and the one space before it, leaving the rest. */
export function removeMarker(line: string): string {
  const at = line.lastIndexOf(MARKER);
  if (at === -1) return line;
  const from = line[at - 1] === " " ? at - 1 : at;
  return line.slice(0, from) + line.slice(at + MARKER.length);
}

/**
 * The characters escaped in a written name: Markdown's inline syntax and
 * Obsidian's own, such as `%%` comments, `$` math, `==` highlights and `[[`.
 */
const SYNTAX = /[\\`*_[\]()<>&~=$%#^|!]/g;

/** Escapes text so a link's name reads as it, in Markdown and in Obsidian. */
export function escapeName(text: string): string {
  return text.replace(SYNTAX, (char) => `\\${char}`);
}

/**
 * The line rewritten with the title as its titled link's name, its whitespace
 * collapsed and escaped; undefined where the title holds nothing but
 * whitespace, the line is not a titled link-only line, or the rewritten line
 * would not read as one titled link-only line to the same URL.
 */
export function writeTitle(note: string, lineIndex: number, title: string): string | undefined {
  const target = findLinkLines(note).find((line) => line.line === lineIndex);
  if (target?.kind !== "titled" || !target.name) return undefined;
  const collapsed = title.replace(/\s+/g, " ").trim();
  if (!collapsed) return undefined;
  const text =
    note.slice(target.from, target.name.from) +
    escapeName(collapsed) +
    note.slice(target.name.to, target.to);
  return readsAs(note, target, text) ? text : undefined;
}

/**
 * The bare URL line rewritten as `[URL](URL)`, the URL as written and escaped
 * being its name, ending with the marker where asked and with none where not,
 * a marker typed after the URL removed then; undefined where the line is not a
 * bare URL line, or the rewritten line would not read as one titled link-only
 * line to the same URL.
 */
export function makeTitledLink(
  note: string,
  lineIndex: number,
  marked: boolean,
): string | undefined {
  const target = findLinkLines(note).find((line) => line.line === lineIndex);
  if (target?.kind !== "bare") return undefined;
  const destination = /[\s()<>]/.test(target.url) ? `<${target.url}>` : target.url;
  let text =
    note.slice(target.from, target.link.from) +
    `[${escapeName(target.url)}](${destination})` +
    note.slice(target.link.to, target.to);
  if (marked && !target.marked) text = addMarker(text);
  if (!marked && target.marked) text = removeMarker(text);
  return readsAs(note, target, text) ? text : undefined;
}

/** Whether the note, the line replaced, reads it as one titled link-only line to the URL. */
function readsAs(
  note: string,
  target: { line: number; from: number; to: number; url: string },
  text: string,
): boolean {
  const rewritten = note.slice(0, target.from) + text + note.slice(target.to);
  const read = findLinkLines(rewritten).find((line) => line.line === target.line);
  return read?.kind === "titled" && read.url === target.url;
}
