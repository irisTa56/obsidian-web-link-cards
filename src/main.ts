import {
  Component,
  editorInfoField,
  editorLivePreviewField,
  loadMathJax,
  MarkdownRenderer,
  MarkdownView,
  Menu,
  Notice,
  Plugin,
  requestUrl,
  setIcon,
} from "obsidian";
import { CardCache } from "./cache.ts";
import type { CardUi } from "./card.ts";
import { type CardSettings, DEFAULT_SETTINGS, isInFolders, readSettings } from "./cards.ts";
import { fetchCard } from "./fetcher.ts";
import { livePreviewCards } from "./live-preview.ts";
import { addCardItems } from "./menu.ts";
import { offerTitledLink } from "./paste.ts";
import { renderedLinks } from "./pairing.ts";
import { readingViewCards } from "./reading-view.ts";
import { CardService } from "./service.ts";
import { CardSettingTab, type SettingsHost } from "./settings.ts";
import { editorViews } from "./views.ts";

/** The most fetches run at once. */
const CONCURRENCY = 4;

export default class WebLinkCardsPlugin extends Plugin implements SettingsHost {
  settings: CardSettings = DEFAULT_SETTINGS;
  private service: CardService | undefined;
  private cache: CardCache | undefined;
  private readonly settingsListeners = new Set<() => void>();
  private readonly renameListeners = new Set<(path: string, oldPath: string) => void>();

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
    const context = {
      settings: () => this.settings,
      service,
      ui,
      onSettingsChange: (listener: () => void) => listen(this.settingsListeners, listener),
      onRename: (listener: (path: string, oldPath: string) => void) =>
        listen(this.renameListeners, listener),
    };

    this.registerEditorExtension(
      livePreviewCards({
        ...context,
        renderTitle: (link, path) => this.renderTitle(link, path),
        pathOf: (state) => state.field(editorInfoField, false)?.file?.path,
        isLivePreview: (state) => state.field(editorLivePreviewField, false) ?? false,
      }),
    );
    this.registerMarkdownPostProcessor(readingViewCards(context));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        for (const listener of this.renameListeners) listener(file.path, oldPath);
        // Reading view does not render a moved note again, though whether it
        // sits under a chosen folder decides its cards, there and where it is
        // embedded.
        const { folders } = this.settings;
        if (isInFolders(file.path, folders) !== isInFolders(oldPath, folders)) {
          this.rerenderReadingViews();
        }
      }),
    );
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, info) => {
        const path = info.file?.path;
        if (path !== undefined) addCardItems(menu, editor, path, { ...context, notice: ui.notice });
      }),
    );
    const views = editorViews((state) => state.field(editorInfoField, false)?.editor);
    this.registerEditorExtension(views.extension);
    this.registerEvent(
      this.app.workspace.on("editor-paste", (evt, editor) =>
        offerTitledLink(evt, editor, {
          ...context,
          notice: ui.notice,
          newMenu: () => new Menu(),
          cursorPlace: views.cursorPlace,
          window: () => activeWindow,
        }),
      ),
    );
    this.addSettingTab(new CardSettingTab(this.app, this));
  }

  override onunload(): void {
    this.cache?.close();
  }

  async saveSettings(settings: CardSettings): Promise<void> {
    this.settings = settings;
    // The open views follow the settings in use, whether or not they are saved.
    for (const listener of this.settingsListeners) listener();
    this.rerenderReadingViews();
    try {
      await this.saveData(settings);
    } catch (error) {
      console.error(error);
      new Notice("The settings could not be saved, so they last only until Obsidian closes.");
    }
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

  private rerenderReadingViews(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView) leaf.view.previewMode.rerender(true);
    });
  }
}

/** Adds the listener to the set, giving the function that removes it. */
function listen<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
