import { MarkdownRenderChild, type MarkdownPostProcessor } from "obsidian";
import { cacheKey } from "./cache.ts";
import { type CardUi, renderCard } from "./card.ts";
import type { CardLine, CardSettings } from "./cards.ts";
import { pairSection, renderedLinks } from "./pairing.ts";
import type { CardService } from "./service.ts";

export interface ReadingViewContext {
  settings: () => CardSettings;
  service: CardService;
  ui: CardUi;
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
      // The line break Markdown leaves beside the link would add a blank line.
      for (const sibling of [anchor.previousSibling, anchor.nextSibling]) {
        if (sibling?.nodeName === "BR") sibling.remove();
      }
      anchor.replaceWith(holder);
      ctx.addChild(new CardChild(holder, card, anchor, context));
    });
  };
}

/**
 * A card in rendered Markdown, titled with the text of the link Obsidian
 * rendered and redrawn whenever its link's state or that text changes.
 */
class CardChild extends MarkdownRenderChild {
  private readonly line: CardLine;
  /** The link the card replaced, which Obsidian may still render into. */
  private readonly anchor: HTMLAnchorElement;
  private readonly context: ReadingViewContext;

  constructor(
    containerEl: HTMLElement,
    line: CardLine,
    anchor: HTMLAnchorElement,
    context: ReadingViewContext,
  ) {
    super(containerEl);
    this.line = line;
    this.anchor = anchor;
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
  }

  private draw(): void {
    const link = {
      url: this.line.url,
      title: this.anchor.textContent ?? "",
      form: this.line.form,
    };
    const state = this.context.service.state(this.line.url);
    this.containerEl.replaceChildren(
      renderCard(this.containerEl.ownerDocument, link, state, this.context.ui),
    );
  }
}
