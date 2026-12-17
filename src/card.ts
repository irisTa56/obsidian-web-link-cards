import type { CardForm } from "./cards.ts";
import type { CardState } from "./service.ts";

/** What a card needs from Obsidian, given so the card can be drawn in tests. */
export interface CardUi {
  setIcon: (element: HTMLElement, icon: string) => void;
  notice: (text: string) => void;
  /** Opens the URL in the system's default browser. */
  open: (url: string) => void;
}

/** The line's part of a card: its link, its name as read, and its form. */
export interface CardLink {
  url: string;
  title: string;
  form: CardForm;
}

export interface CardOptions {
  /** Given on a card in place of its line in the note being edited: its corner button shows the line's Markdown. */
  onEdit?: () => void;
}

/** Draws a card for the link in the state its fetch left it in, as text only. */
export function renderCard(
  doc: Document,
  link: CardLink,
  state: CardState,
  ui: CardUi,
  options: CardOptions = {},
): HTMLElement {
  const card = element(doc, "div", `wlc-card wlc-${link.form}`);
  card.addEventListener("click", (event) => {
    event.preventDefault();
    // A click that ends selecting the card's text is for copying it.
    if (selectionIn(card) !== undefined) return;
    ui.open(link.url);
  });
  // As the link it replaces could, the card takes focus and opens on Enter.
  card.setAttribute("role", "link");
  card.tabIndex = 0;
  card.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.target !== card) return;
    event.preventDefault();
    ui.open(link.url);
  });
  // The editor around a card in Live Preview copies its own selection, not the
  // text selected in the card, so the card copies that text itself. A selection
  // reaching past the card is the host's to copy.
  card.addEventListener("copy", (event) => {
    const selection = doc.getSelection();
    if (!selection || selection.isCollapsed || !event.clipboardData) return;
    if (!card.contains(selection.anchorNode) || !card.contains(selection.focusNode)) return;
    event.clipboardData.setData("text/plain", selection.toString());
    event.preventDefault();
    event.stopPropagation();
  });
  // The editor menu a right-click opens acts on the cursor's line, not the card's.
  card.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  const icon = card.appendChild(element(doc, "div", "wlc-icon"));
  const body = card.appendChild(element(doc, "div", "wlc-body"));
  if (link.title) body.appendChild(element(doc, "div", "wlc-title", link.title));
  body.appendChild(element(doc, "div", "wlc-url", link.url));
  if (state.status === "loading") ui.setIcon(icon, "loader");
  if (state.status === "failed") {
    ui.setIcon(icon, "unlink");
    icon.classList.add("wlc-failed");
    icon.setAttribute("aria-label", state.reason);
    icon.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      ui.notice(state.reason);
    });
  }
  if (state.status === "ready" && state.fetched.kind === "file") {
    ui.setIcon(icon, fileIcon(state.fetched.contentType));
  }
  if (state.status === "ready" && state.fetched.kind === "page") {
    const page = state.fetched;
    loadImage(doc, icon, page.icons, () => ui.setIcon(icon, "link"));
    if (link.form === "full" && page.description) {
      body.appendChild(element(doc, "div", "wlc-description", page.description));
    }
    if (link.form === "full" && page.images.length > 0) {
      const image = card.appendChild(element(doc, "div", "wlc-image"));
      loadImage(doc, image, page.images, () => image.remove());
    }
  }
  if (options.onEdit) {
    const onEdit = options.onEdit;
    const button = card.appendChild(element(doc, "div", "wlc-edit"));
    button.setAttribute("aria-label", "Edit the line");
    ui.setIcon(button, "code-2");
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onEdit();
    });
  }
  return card;
}

/** Obsidian's icon for a file of the type. */
function fileIcon(contentType: string): string {
  if (contentType === "application/pdf") return "file-text";
  if (contentType.startsWith("image/")) return "image";
  if (contentType.startsWith("video/")) return "film";
  if (contentType.startsWith("audio/")) return "file-audio";
  if (contentType.startsWith("text/")) return "file-text";
  return "file";
}

/**
 * Shows the first of the URLs that loads as an image, trying each in turn, and
 * calls `none` where none does.
 */
function loadImage(
  doc: Document,
  holder: HTMLElement,
  urls: readonly string[],
  none: () => void,
): void {
  const [first, ...rest] = urls;
  if (first === undefined) {
    none();
    return;
  }
  const image = holder.appendChild(doc.createElement("img"));
  image.setAttribute("referrerpolicy", "no-referrer");
  image.addEventListener("error", () => {
    image.remove();
    loadImage(doc, holder, rest, none);
  });
  image.setAttribute("src", first);
}

function element(doc: Document, tag: string, className: string, text?: string): HTMLElement {
  const created = doc.createElement(tag);
  created.className = className;
  if (text !== undefined) created.textContent = text;
  return created;
}

/** The text selected within the element, or none where nothing in it is selected. */
function selectionIn(element: HTMLElement): string | undefined {
  const selection = element.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed) return undefined;
  const inside = element.contains(selection.anchorNode) || element.contains(selection.focusNode);
  return inside ? selection.toString() : undefined;
}
