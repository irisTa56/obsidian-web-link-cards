import { MarkdownRenderChild, type MarkdownPostProcessor } from "obsidian";
import { cacheKey } from "./cache.ts";
import { type CardUi, renderCard } from "./card.ts";
import { type CardLine, type CardSettings, cardsOf } from "./cards.ts";
import { pairSection, renderedLinks, replaceLinkLine } from "./pairing.ts";
import type { CardService } from "./service.ts";

export interface ReadingViewContext {
  settings: () => CardSettings;
  service: CardService;
  ui: CardUi;
  /** Calls the listener whenever the settings change; gives the function that stops it. */
  onSettingsChange: (listener: () => void) => () => void;
  /** Calls the listener with a file's new and old paths whenever one moves or is renamed; gives the function that stops it. */
  onRename: (listener: (path: string, oldPath: string) => void) => () => void;
}

/**
 * Replaces each rendered link whose source line is a card line with its card,
 * pairing the section's source links with the rendered ones in order. Obsidian
 * applies it to Reading view, embedded notes and hover previews alike.
 */
export function readingViewCards(context: ReadingViewContext): MarkdownPostProcessor {
  return (element, ctx) => {
    const section = ctx.getSectionInfo(element);
    if (!section) return;
    const anchors = renderedLinks(element);
    const hrefs = anchors.map((anchor) => anchor.getAttribute("href") ?? "");
    const cards = pairSection(section.text, ctx.sourcePath, context.settings(), section, hrefs);
    cards.forEach((card, i) => {
      const anchor = anchors[i];
      if (!card || !anchor) return;
      const holder = createDiv({ cls: "wlc-holder" });
      replaceLinkLine(anchor, holder);
      ctx.addChild(new CardChild(holder, card, anchor, ctx.sourcePath, context));
    });
  };
}

/**
 * A card in rendered Markdown, titled with the text of the link Obsidian
 * rendered and redrawn whenever its link's state, that text, the settings or
 * its note's path change.
 */
class CardChild extends MarkdownRenderChild {
  private readonly line: CardLine;
  /** The link the card replaced, which Obsidian may still render into. */
  private readonly anchor: HTMLAnchorElement;
  /** The note the line belongs to, whose folder decides whether it is a card. */
  private path: string;
  private readonly context: ReadingViewContext;

  constructor(
    containerEl: HTMLElement,
    line: CardLine,
    anchor: HTMLAnchorElement,
    path: string,
    context: ReadingViewContext,
  ) {
    super(containerEl);
    this.line = line;
    this.anchor = anchor;
    this.path = path;
    this.context = context;
  }

  override onload(): void {
    this.draw();
    const key = cacheKey(this.line.url);
    const unsubscribe = this.context.service.subscribe((changed) => {
      if (changed === undefined || changed === key) this.draw();
    });
    this.register(unsubscribe);
    // Obsidian renders math in the link once MathJax has loaded, which may be
    // after the card is drawn.
    const observer = new MutationObserver(() => this.draw());
    observer.observe(this.anchor, { subtree: true, childList: true, characterData: true });
    this.register(() => observer.disconnect());
    // Obsidian offers no way to render again a note embedded in Live Preview,
    // so the card follows the settings and its note's moves itself.
    this.register(this.context.onSettingsChange(() => this.draw()));
    // A note moved into or out of a chosen folder changes whether the line is a card.
    this.register(
      this.context.onRename((path, oldPath) => {
        if (oldPath !== this.path) return;
        this.path = path;
        this.draw();
      }),
    );
  }

  private draw(): void {
    const card = cardsOf([this.line], this.path, this.context.settings())[0];
    if (!card) {
      this.containerEl.replaceChildren(this.anchor);
      return;
    }
    const link = {
      url: this.line.url,
      title: this.anchor.textContent ?? "",
      form: card.form,
    };
    const state = this.context.service.state(this.line.url);
    this.containerEl.replaceChildren(
      renderCard(this.containerEl.ownerDocument, link, state, this.context.ui),
    );
  }
}
