import {
  EditorSelection,
  type EditorState,
  findClusterBreak,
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
  Direction,
  EditorView,
  keymap,
  ViewPlugin,
  WidgetType,
} from "@codemirror/view";
import { cacheKey } from "./cache.ts";
import { type CardUi, renderCard } from "./card.ts";
import { type CardLine, type CardSettings, cardLines } from "./cards.ts";
import type { CardService } from "./service.ts";

/** Recomputes which lines are cards, as after the settings change. */
const recomputeCards = StateEffect.define<null>();

/** Tells the editor's focus, as `focusOf` reads it. */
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
  /** Whether the card replaces its line, and so has the button that shows the line's Markdown. */
  private readonly replaces: boolean;

  constructor(
    line: CardLine,
    source: string,
    path: string,
    context: LivePreviewContext,
    titles: Titles,
    replaces: boolean,
  ) {
    super();
    this.line = line;
    this.source = source;
    this.path = path;
    this.context = context;
    this.titles = titles;
    this.replaces = replaces;
  }

  override eq(other: CardWidget): boolean {
    return (
      other.source === this.source &&
      other.line.form === this.line.form &&
      other.replaces === this.replaces
    );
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
      // A card below its line's Markdown has the cursor on the line already.
      const onEdit = this.replaces
        ? () => {
            // Puts the cursor at the end of the card's line, which shows its Markdown.
            const at = view.posAtDOM(holder);
            view.dispatch({ selection: { anchor: view.state.doc.lineAt(at).to } });
            view.focus();
          }
        : undefined;
      // A card below its line's Markdown loads nothing, so a link being typed
      // on the line is fetched only once the card replaces the line.
      const state = this.replaces ? service.state(this.line.url) : service.peek(this.line.url);
      const card = renderCard(doc, link, state, ui, { onEdit });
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
 * Draws the card lines of the note being edited as block widgets, in Live
 * Preview only: below a line's Markdown while the focused editor's selection
 * touches it, and in place of the whole line otherwise; and moves the cursor
 * onto a card line with the arrow keys.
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
    // CodeMirror tells only focus on its content element itself, not on a
    // card inside it, and a state given to the view, as Obsidian gives one for
    // each note it opens in the editor, starts unfocused whatever the view's
    // focus, so the plugin reads the focus itself after each update and each
    // move of focus, and tells it when it differs.
    let pending: number | undefined;
    const differs = () => {
      const now = focusOf(view);
      return now !== undefined && now !== view.state.field(focused);
    };
    const sync = () => {
      if (pending !== undefined || !differs()) return;
      // A plugin may not dispatch while the view updates; focus moving between
      // elements blurs the first before focusing the next, so the plugin reads
      // the focus once both have run.
      pending = window.setTimeout(() => {
        pending = undefined;
        if (differs()) view.dispatch({ effects: setFocused.of(!view.state.field(focused)) });
      });
    };
    sync();
    // CodeMirror tells no focus leaving a card, which it never counted as the
    // editor's, and hands its plugins no event from inside one, whose widget
    // ignores events, so the plugin listens on the element itself.
    view.contentDOM.addEventListener("focusout", sync);
    const stops = [
      context.onSettingsChange(recompute),
      // A note moved into or out of a chosen folder changes which of its lines are cards.
      context.onRename((path) => {
        if (context.pathOf(view.state) === path) recompute();
      }),
      () => {
        view.contentDOM.removeEventListener("focusout", sync);
        window.clearTimeout(pending);
      },
    ];
    return { update: sync, destroy: () => stops.forEach((stop) => stop()) };
  });
  return [
    focused,
    // Obsidian's own decorations on link ranges otherwise win over a block
    // replacing a `[name](URL)` line, which then draws blank.
    Prec.highest(field),
    relay,
    Prec.highest(cardKeys((state) => state.field(field).lines)),
  ];
}

/**
 * Moves the cursor onto a card's line where an arrow key would move it past:
 * CodeMirror moves the cursor over a widget that replaces a whole line.
 */
function cardKeys(linesOf: (state: EditorState) => readonly CardLine[]): Extension {
  /** `down` for Down and Up; `right` for Right and Left, taken as on screen. */
  type Key = { down: boolean } | { right: boolean };
  const move = (key: Key, extend: boolean) => (view: EditorView) => {
    const { state } = view;
    if (state.selection.ranges.length > 1) return false;
    const { main } = state.selection;
    // A key without Shift first collapses a selection, which CodeMirror does.
    if (!extend && !main.empty) return false;
    const from = state.doc.lineAt(main.head);
    // Right moves toward a right-to-left line's start, as CodeMirror's key does.
    const forward =
      "down" in key ? key.down : key.right === (view.textDirectionAt(main.head) === Direction.LTR);
    // Where CodeMirror's own move keeps the cursor on its line, as between the
    // rows of a line that wraps or before a line's end, it passes no card.
    const next =
      "down" in key ? view.moveVertically(main, forward) : view.moveByChar(main, forward);
    if (state.doc.lineAt(next.head).number === from.number) return false;
    const to = state.doc.line(from.number + (forward ? 1 : -1));
    // A line the selection touches shows its Markdown, which the keys reach unaided.
    const card = linesOf(state).find((line) => line.from === to.from);
    if (card === undefined || isTouched(state, card)) return false;
    // A fold hides a card's line inside a block that starts on an earlier line.
    if (view.lineBlockAt(to.from).from !== to.from) return false;
    let at: number;
    let goal: number | undefined;
    if ("down" in key) {
      // The card's line is not laid out to place the cursor by its x, but the
      // next vertical move goes back to the column the cursor had.
      at = to.from + clusterStart(to.text, Math.min(main.head - from.from, to.length));
      goal = next.goalColumn ?? main.goalColumn;
    } else {
      at = forward ? to.from : to.to;
    }
    const range = extend
      ? EditorSelection.range(main.anchor, at, goal)
      : EditorSelection.cursor(at, 0, undefined, goal);
    view.dispatch({
      selection: EditorSelection.create([range]),
      scrollIntoView: true,
      userEvent: "select",
    });
    // The card below the line is drawn only by that update, and the view
    // learns its height only after, so the card is scrolled into sight by
    // where its drawn holder sits, as far as the line stays in sight.
    view.requestMeasure({
      read: (view) => {
        const { node } = view.domAtPos(to.from);
        const line = Array.from(view.contentDOM.children).find((child) => child.contains(node));
        const holder = line?.nextElementSibling;
        if (!line || !holder?.classList.contains("wlc-holder")) return 0;
        const visible = view.scrollDOM.getBoundingClientRect();
        const below = holder.getBoundingClientRect().bottom - visible.bottom;
        return Math.max(0, Math.min(below, line.getBoundingClientRect().top - visible.top));
      },
      write: (by, view) => {
        if (by > 0) view.scrollDOM.scrollTop += by;
      },
    });
    return true;
  };
  const bind = (name: string, key: Key) => ({
    key: name,
    run: move(key, false),
    shift: move(key, true),
  });
  return keymap.of([
    bind("ArrowDown", { down: true }),
    bind("ArrowUp", { down: false }),
    bind("ArrowRight", { right: true }),
    bind("ArrowLeft", { right: false }),
  ]);
}

/** The start of the character `at` falls in, or `at` where a character starts there. */
function clusterStart(text: string, at: number): number {
  const before = findClusterBreak(text, at, false);
  return findClusterBreak(text, before) === at ? at : before;
}

/**
 * Whether the editor has focus; undefined while a card in it has, which keeps
 * the lines as they were drawn, so a click on a card shifts no line under the
 * pointer before the click ends.
 */
function focusOf(view: EditorView): boolean | undefined {
  if (view.hasFocus) return true;
  const inCard =
    view.dom.ownerDocument.hasFocus() && view.contentDOM.contains(view.root.activeElement);
  return inCard ? undefined : false;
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
    const source = state.doc.sliceString(line.link.from, line.link.to);
    const touched = isTouched(state, line);
    const widget = new CardWidget(line, source, path, context, titles, !touched);
    // A line the selection touches shows its Markdown with the card below it,
    // as Obsidian keeps an embed drawn below its line's Markdown.
    if (touched) builder.add(line.to, line.to, Decoration.widget({ widget, block: true, side: 1 }));
    else builder.add(line.from, line.to, Decoration.replace({ widget, block: true }));
  }
  return builder.finish();
}
