import { findLinkLines, type LinkLine } from "./lines.ts";

export type CardForm = "full" | "list";

export interface CardSettings {
  /** Folders under which every titled link-only line is a card. */
  folders: readonly string[];
  /** The form of a marked line's card. */
  markedForm: CardForm;
  /** The form of an unmarked line's card in a chosen folder. */
  folderForm: CardForm;
}

export const DEFAULT_SETTINGS: CardSettings = {
  folders: [],
  markedForm: "full",
  folderForm: "list",
};

/** Settings read from `data.json`, keeping only values of the right shape. */
export function readSettings(data: unknown): CardSettings {
  const saved = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const form = (value: unknown, fallback: CardForm): CardForm =>
    value === "full" || value === "list" ? value : fallback;
  const folders = Array.isArray(saved.folders)
    ? saved.folders.filter((folder): folder is string => typeof folder === "string")
    : DEFAULT_SETTINGS.folders;
  return {
    folders,
    markedForm: form(saved.markedForm, DEFAULT_SETTINGS.markedForm),
    folderForm: form(saved.folderForm, DEFAULT_SETTINGS.folderForm),
  };
}

export interface CardLine extends LinkLine {
  kind: "titled";
  title: string;
  form: CardForm;
}

/**
 * The lines of a note drawn as cards: a marked titled link-only line anywhere,
 * in the marked form, and an unmarked one in a note under a chosen folder, in
 * the folder form.
 */
export function cardLines(source: string, path: string, settings: CardSettings): CardLine[] {
  return cardsOf(findLinkLines(source), path, settings);
}

export function cardsOf(
  linkLines: readonly LinkLine[],
  path: string,
  settings: CardSettings,
): CardLine[] {
  const inFolder = isInFolders(path, settings.folders);
  const cards: CardLine[] = [];
  for (const line of linkLines) {
    if (line.kind !== "titled" || line.title === undefined) continue;
    if (!line.marked && !inFolder) continue;
    const form = line.marked ? settings.markedForm : settings.folderForm;
    cards.push({ ...line, kind: "titled", title: line.title, form });
  }
  return cards;
}

export function isInFolders(path: string, folders: readonly string[]): boolean {
  return folders.some((folder) => {
    if (folder.trim() === "") return false;
    // The vault root, which Obsidian writes as `/`, holds every note.
    const prefix = folder.trim().replace(/^\/+|\/+$/g, "");
    return prefix === "" || path.startsWith(`${prefix}/`);
  });
}
