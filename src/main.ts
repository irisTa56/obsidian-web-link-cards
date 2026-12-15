import type { StateEffect } from "@codemirror/state";
import {
  Component,
  loadMathJax,
  MarkdownRenderer,
  MarkdownView,
  Notice,
  Plugin,
  requestUrl,
  setIcon,
} from "obsidian";
import { CardCache } from "./cache.ts";
import type { CardUi } from "./card.ts";
import { type CardSettings, DEFAULT_SETTINGS, readSettings } from "./cards.ts";
import { fetchCard } from "./fetcher.ts";
import { livePreviewCards, recomputeCards, redrawCards } from "./live-preview.ts";
import { addCardItems } from "./menu.ts";
import { renderedLinks } from "./pairing.ts";
import { readingViewCards } from "./reading-view.ts";
import { CardService } from "./service.ts";
import { CardSettingTab, type SettingsHost } from "./settings.ts";

/** The most fetches run at once. */
const CONCURRENCY = 4;

export default class WebLinkCardsPlugin extends Plugin implements SettingsHost {
  settings: CardSettings = DEFAULT_SETTINGS;
  private service: CardService | undefined;
  private cache: CardCache | undefined;

  override async onload(): Promise<void> {
    this.settings = readSettings(await this.loadData());
    this.cache = await this.openCache();
    const service = new CardService({
      cache: this.cache,
      fetch: (url) =>
        fetchCard(url, {
          request: (params) => requestUrl(params),
          parseHtml: (html) => new DOMParser().parseFromString(html, "text/html"),
        }),
      now: () => Date.now(),
      online: () => window.navigator.onLine,
      concurrency: CONCURRENCY,
    });
    this.service = service;
    // Back online, the cards on screen fetch the links that failed while offline.
    this.registerDomEvent(window, "online", () => service.redrawAll());
    const ui: CardUi = {
      setIcon: (element, icon) => setIcon(element, icon),
      notice: (text) => new Notice(text),
      open: (url) => window.open(url, "_blank"),
    };
    const context = { settings: () => this.settings, service, ui };

    this.registerEditorExtension(
      livePreviewCards({ ...context, renderTitle: (link, path) => this.renderTitle(link, path) }),
    );
    this.registerMarkdownPostProcessor(readingViewCards(context));
    this.register(service.subscribe(() => this.dispatchToEditors(redrawCards.of(null))));
    // A note moved into or out of a chosen folder changes which of its lines are cards.
    this.registerEvent(
      this.app.vault.on("rename", () => this.dispatchToEditors(recomputeCards.of(null))),
    );
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, info) => {
        const path = info.file?.path;
        if (path !== undefined) addCardItems(menu, editor, path, { ...context, notice: ui.notice });
      }),
    );
    this.addSettingTab(new CardSettingTab(this.app, this));
  }

  override onunload(): void {
    this.cache?.close();
  }

  async saveSettings(settings: CardSettings): Promise<void> {
    this.settings = settings;
    await this.saveData(settings);
    this.dispatchToEditors(recomputeCards.of(null));
    this.rerenderReadingViews();
  }

  async clearCache(): Promise<void> {
    try {
      await this.service?.clear();
    } catch (error) {
      console.error("Web Link Cards could not clear its cache", error);
      new Notice("The cache of cards on this device could not be cleared.");
      return;
    }
    this.rerenderReadingViews();
    new Notice("The cache of cards on this device was cleared.");
  }

  /**
   * The text of the link Obsidian renders for `[name](URL)`, as Reading view
   * shows it: math in the name is rendered once MathJax has loaded.
   */
  private async renderTitle(link: string, path: string): Promise<string> {
    // Obsidian writes math only between dollar signs, so a link with none
    // renders whole without waiting for MathJax to load.
    if (link.includes("$")) await loadMathJax();
    const element = createDiv();
    const component = new Component();
    component.load();
    try {
      await MarkdownRenderer.render(this.app, link, element, path, component);
      return renderedLinks(element)[0]?.textContent ?? "";
    } finally {
      component.unload();
    }
  }

  /** Opens the device's cache, or none where IndexedDB is unavailable, so cards still draw. */
  private async openCache(): Promise<CardCache | undefined> {
    try {
      return await CardCache.open(`web-link-cards/${this.app.vault.getName()}`, {
        indexedDB: window.indexedDB,
        now: () => Date.now(),
      });
    } catch (error) {
      console.error("Web Link Cards could not open its cache", error);
      return undefined;
    }
  }

  private dispatchToEditors(effect: StateEffect<null>) {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!(leaf.view instanceof MarkdownView)) return;
      // The editor's CodeMirror view, which Obsidian's API does not type.
      const editorView = (
        leaf.view.editor as unknown as { cm?: { dispatch: (spec: object) => void } }
      ).cm;
      editorView?.dispatch({ effects: effect });
    });
  }

  private rerenderReadingViews(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView) leaf.view.previewMode.rerender(true);
    });
  }
}
