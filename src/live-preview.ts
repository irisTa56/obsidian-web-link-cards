import {
  type EditorState,
  type Extension,
  Prec,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Transaction,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  WidgetType,
} from "@codemirror/view";
import { cacheKey } from "./cache.ts";
import { type CardUi, renderCard } from "./card.ts";
import { type CardLine, type CardSettings, cardLines } from "./cards.ts";
import type { CardService } from "./service.ts";

/** Recomputes which lines are cards, as after the settings change. */
const recomputeCards = StateEffect.define<null>();

/** Tells the editor's focus, as CodeMirror's view gives it. */
const setFocused = StateEffect.define<boolean>();

/**
 * Whether the editor has focus. CodeMirror draws the cursor only then, so
 * only then does the selection show a line's Markdown: a note opened without
 * focus has its selection at the start, on no cursor anyone sees.
 */
const focused = StateField.define<boolean>({
  create: () => false,
  update: (value, transaction) =>
    transaction.effects.reduce((at, effect) => (effect.is(setFocused) ? effect.value : at), value),
});

export interface LivePreviewContext {
  settings: () => CardSettings;
  service: CardService;
  ui: CardUi;
  /** The text of the link Obsidian renders for `[name](URL)` as written, in the note at the path. */
  renderTitle: (link: string, path: string) => Promise<string>;
  /** Calls the listener whenever the settings change; gives the function that stops it. */
  onSettingsChange: (listener: () => void) => () => void;
  /** The path of the note an editor shows, if any, as Obsidian's editor state gives it. */
  pathOf: (state: EditorState) => string | undefined;
  /** Whether an editor is in Live Preview, as Obsidian's editor state gives it. */
  isLivePreview: (state: EditorState) => boolean;
  /** Calls the listener with a file's new and old paths whenever one moves or is renamed; gives the function that stops it. */
  onRename: (listener: (path: string, oldPath: string) => void) => () => void;
}

/** The titles rendered so far, by the link as written, and those being rendered. */
class Titles {
  private readonly done = new Map<string, string>();
  private readonly pending = new Map<string, Promise<string>>();
  private readonly render: LivePreviewContext["renderTitle"];

  constructor(render: LivePreviewContext["renderTitle"]) {
    this.render = render;
  }

  known(link: string): string | undefined {
    return this.done.get(link);
  }

  get(link: string, path: string): Promise<string> {
    let title = this.pending.get(link);
    if (!title) {
      title = this.render(link, path)
        .then(
          (text) => {
            this.done.set(link, text);
            return text;
          },
          (error: unknown) => {
            // Not kept, so a card built for the link later renders the title again.
            console.error("Web Link Cards could not render a card's title", error);
            return "";
          },
        )
        .finally(() => this.pending.delete(link));
      this.pending.set(link, title);
    }
    return title;
  }
}

/** What stops each drawn card's subscription to its link's state, by its holder. */
const unsubscribes = new WeakMap<HTMLElement, () => void>();

class CardWidget extends WidgetType {
  private readonly line: CardLine;
  /** The line's link as written, `[name](URL)`. */
  private readonly source: string;
  private readonly path: string;
  private readonly context: LivePreviewContext;
  private readonly titles: Titles;

  constructor(
    line: CardLine,
    source: string,
    path: string,
    context: LivePreviewContext,
    titles: Titles,
  ) {
    super();
    this.line = line;
    this.source = source;
    this.path = path;
    this.context = context;
    this.titles = titles;
  }

  override eq(other: CardWidget): boolean {
    return other.source === this.source && other.line.form === this.line.form;
  }

  // CodeMirror builds a widget only where it is drawn, near the viewport, so a
  // card's link is loaded and fetched as its card is drawn, as in Reading view.
  toDOM(view: EditorView): HTMLElement {
    const doc = view.dom.ownerDocument;
    const { service, ui } = this.context;
    // Obsidian sets every direct child of the editor's content to
    // `display: block` with no margin, so the card sits inside a holder.
    const holder = doc.createElement("div");
    holder.className = "wlc-holder";
    let title = this.titles.known(this.source);
    const draw = () => {
      // Until Obsidian has rendered the link, the card has no title.
      const link = { url: this.line.url, title: title ?? "", form: this.line.form };
      const card = renderCard(doc, link, service.state(this.line.url), ui, {
        onEdit: () => {
          // Puts the cursor at the end of the card's line, which shows its Markdown.
          const at = view.posAtDOM(holder);
          view.dispatch({ selection: { anchor: view.state.doc.lineAt(at).to } });
          view.focus();
        },
      });
      holder.replaceChildren(card);
    };
    draw();
    if (title === undefined) {
      void this.titles.get(this.source, this.path).then((rendered) => {
        title = rendered;
        if (!holder.isConnected) return;
        draw();
        view.requestMeasure();
      });
    }
    const key = cacheKey(this.line.url);
    const unsubscribe = service.subscribe((changed) => {
      if (changed !== undefined && changed !== key) return;
      draw();
      view.requestMeasure();
    });
    unsubscribes.set(holder, unsubscribe);
    return holder;
  }

  override destroy(dom: HTMLElement): void {
    unsubscribes.get(dom)?.();
  }

  // The card handles its own clicks and taps; the editor must not move the
  // cursor onto the line for them.
  override ignoreEvent(): boolean {
    return true;
  }
}

interface Cards {
  lines: CardLine[];
  /** The lines the selection touches while the editor has focus, which show their Markdown. */
  touched: string;
  decorations: DecorationSet;
}

/**
 * Draws the card lines of the note being edited as block widgets replacing
 * each whole line while the selection is off it or the editor has no focus,
 * in Live Preview only.
 */
export function livePreviewCards(context: LivePreviewContext): Extension {
  const titles = new Titles(context.renderTitle);
  const field = StateField.define<Cards>({
    create: (state) => compute(state, context, titles),
    update(value, transaction) {
      if (needsRecompute(transaction, context)) return compute(transaction.state, context, titles);
      const touched = touchedLines(transaction.state, value.lines);
      if (touched === value.touched) return value;
      return {
        lines: value.lines,
        touched,
        decorations: decorate(transaction.state, value.lines, context, titles),
      };
    },
    provide: (cards) => EditorView.decorations.from(cards, (value) => value.decorations),
  });
  // Each editor recomputes its own cards, whichever view Obsidian built it for.
  const relay = ViewPlugin.define((view) => {
    const recompute = () => view.dispatch({ effects: recomputeCards.of(null) });
    // A state given to the view, as Obsidian gives one for each note it opens
    // in the editor, starts unfocused whatever the view's focus, and CodeMirror
    // tells a change of focus only, so the plugin carries the view's focus over.
    let syncing = false;
    const sync = () => {
      if (syncing || view.hasFocus === view.state.field(focused)) return;
      syncing = true;
      // A plugin may not dispatch while the view updates.
      queueMicrotask(() => {
        syncing = false;
        const hasFocus = view.hasFocus;
        if (hasFocus !== view.state.field(focused))
          view.dispatch({ effects: setFocused.of(hasFocus) });
      });
    };
    sync();
    const stops = [
      context.onSettingsChange(recompute),
      // A note moved into or out of a chosen folder changes which of its lines are cards.
      context.onRename((path) => {
        if (context.pathOf(view.state) === path) recompute();
      }),
    ];
    return { update: sync, destroy: () => stops.forEach((stop) => stop()) };
  });
  return [
    focused,
    EditorView.focusChangeEffect.of((_state, focusing) => setFocused.of(focusing)),
    // Obsidian's own decorations on link ranges otherwise win over a block
    // replacing a `[name](URL)` line, which then draws blank.
    Prec.highest(field),
    relay,
  ];
}

function needsRecompute(transaction: Transaction, context: LivePreviewContext): boolean {
  return (
    transaction.docChanged ||
    transaction.effects.some((effect) => effect.is(recomputeCards)) ||
    context.isLivePreview(transaction.startState) !== context.isLivePreview(transaction.state)
  );
}

function compute(state: EditorState, context: LivePreviewContext, titles: Titles): Cards {
  const path = context.pathOf(state);
  const livePreview = context.isLivePreview(state);
  const lines =
    livePreview && path !== undefined
      ? cardLines(state.doc.toString(), path, context.settings())
      : [];
  return {
    lines,
    touched: touchedLines(state, lines),
    decorations: decorate(state, lines, context, titles),
  };
}

function touchedLines(state: EditorState, lines: readonly CardLine[]): string {
  return lines
    .filter((line) => isTouched(state, line))
    .map((line) => line.line)
    .join(",");
}

function isTouched(state: EditorState, line: CardLine): boolean {
  if (!state.field(focused)) return false;
  return state.selection.ranges.some((range) => range.from <= line.to && range.to >= line.from);
}

function decorate(
  state: EditorState,
  lines: readonly CardLine[],
  context: LivePreviewContext,
  titles: Titles,
): DecorationSet {
  // Only a note with a path has card lines, as `compute` reads them.
  const path = context.pathOf(state) ?? "";
  const builder = new RangeSetBuilder<Decoration>();
  for (const line of lines) {
    if (isTouched(state, line)) continue;
    const source = state.doc.sliceString(line.link.from, line.link.to);
    const widget = new CardWidget(line, source, path, context, titles);
    builder.add(line.from, line.to, Decoration.replace({ widget, block: true }));
  }
  return builder.finish();
}
