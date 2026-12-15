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
import { editorInfoField, editorLivePreviewField } from "obsidian";
import { type CardUi, renderCard } from "./card.ts";
import { type CardLine, type CardSettings, cardLines } from "./cards.ts";
import type { CardService, CardState } from "./service.ts";

/**
 * Draws the cards again, each with its link's state now; a card whose state
 * is unchanged keeps what it drew.
 */
const redrawCards = StateEffect.define<null>();

/** Recomputes which lines are cards, as after the settings change. */
const recomputeCards = StateEffect.define<null>();

export interface LivePreviewContext {
  settings: () => CardSettings;
  service: CardService;
  ui: CardUi;
  /** The text of the link Obsidian renders for `[name](URL)` as written, in the note at the path. */
  renderTitle: (link: string, path: string) => Promise<string>;
  /** Calls the listener whenever the settings change; gives the function that stops it. */
  onSettingsChange: (listener: () => void) => () => void;
  /** Calls the listener with a file's new path whenever one moves or is renamed; gives the function that stops it. */
  onRename: (listener: (path: string) => void) => () => void;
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

class CardWidget extends WidgetType {
  private readonly line: CardLine;
  /** The line's link as written, `[name](URL)`. */
  private readonly source: string;
  private readonly path: string;
  private readonly state: CardState;
  private readonly context: LivePreviewContext;
  private readonly titles: Titles;

  constructor(
    line: CardLine,
    source: string,
    path: string,
    state: CardState,
    context: LivePreviewContext,
    titles: Titles,
  ) {
    super();
    this.line = line;
    this.source = source;
    this.path = path;
    this.state = state;
    this.context = context;
    this.titles = titles;
  }

  override eq(other: CardWidget): boolean {
    return (
      other.source === this.source &&
      other.line.form === this.line.form &&
      other.state === this.state
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const doc = view.dom.ownerDocument;
    // Obsidian sets every direct child of the editor's content to
    // `display: block` with no margin, so the card sits inside a holder.
    const holder = doc.createElement("div");
    holder.className = "wlc-holder";
    const draw = (title: string) => {
      const link = { url: this.line.url, title, form: this.line.form };
      const card = renderCard(doc, link, this.state, this.context.ui, {
        onEdit: () => {
          // Puts the cursor at the end of the card's line, which shows its Markdown.
          const at = view.posAtDOM(holder);
          view.dispatch({ selection: { anchor: view.state.doc.lineAt(at).to } });
          view.focus();
        },
      });
      holder.replaceChildren(card);
    };
    const known = this.titles.known(this.source);
    if (known !== undefined) {
      draw(known);
    } else {
      // Until Obsidian has rendered the link, the card has no title.
      draw("");
      void this.titles.get(this.source, this.path).then((title) => {
        if (!holder.isConnected) return;
        draw(title);
        view.requestMeasure();
      });
    }
    return holder;
  }

  // The card handles its own clicks and taps; the editor must not move the
  // cursor onto the line for them.
  override ignoreEvent(): boolean {
    return true;
  }
}

interface Cards {
  lines: CardLine[];
  /** The lines the selection touches, which show their Markdown. */
  touched: string;
  decorations: DecorationSet;
}

/**
 * Draws the card lines of the note being edited as block widgets replacing
 * each whole line while the selection is off it, in Live Preview only.
 */
export function livePreviewCards(context: LivePreviewContext): Extension {
  const titles = new Titles(context.renderTitle);
  const field = StateField.define<Cards>({
    create: (state) => compute(state, context, titles),
    update(value, transaction) {
      if (needsRecompute(transaction)) return compute(transaction.state, context, titles);
      const redraw = transaction.effects.some((effect) => effect.is(redrawCards));
      const touched = touchedLines(transaction.state, value.lines);
      if (!redraw && touched === value.touched) return value;
      return {
        lines: value.lines,
        touched,
        decorations: decorate(transaction.state, value.lines, context, titles),
      };
    },
    provide: (cards) => EditorView.decorations.from(cards, (value) => value.decorations),
  });
  // Each editor redraws its own cards, whichever view Obsidian built it for.
  const relay = ViewPlugin.define((view) => {
    const redraw = () => view.dispatch({ effects: redrawCards.of(null) });
    const recompute = () => view.dispatch({ effects: recomputeCards.of(null) });
    const stops = [
      context.service.subscribe(redraw),
      context.onSettingsChange(recompute),
      // A note moved into or out of a chosen folder changes which of its lines are cards.
      context.onRename((path) => {
        if (view.state.field(editorInfoField, false)?.file?.path === path) recompute();
      }),
    ];
    return { destroy: () => stops.forEach((stop) => stop()) };
  });
  // Obsidian's own decorations on link ranges otherwise win over a block
  // replacing a `[name](URL)` line, which then draws blank.
  return [Prec.highest(field), relay];
}

function needsRecompute(transaction: Transaction): boolean {
  return (
    transaction.docChanged ||
    transaction.effects.some((effect) => effect.is(recomputeCards)) ||
    transaction.startState.field(editorLivePreviewField, false) !==
      transaction.state.field(editorLivePreviewField, false)
  );
}

function compute(state: EditorState, context: LivePreviewContext, titles: Titles): Cards {
  const path = state.field(editorInfoField, false)?.file?.path;
  const livePreview = state.field(editorLivePreviewField, false) ?? false;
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
  return state.selection.ranges.some((range) => range.from <= line.to && range.to >= line.from);
}

function decorate(
  state: EditorState,
  lines: readonly CardLine[],
  context: LivePreviewContext,
  titles: Titles,
): DecorationSet {
  // Only a note with a path has card lines, as `compute` reads them.
  const path = state.field(editorInfoField, false)?.file?.path ?? "";
  const builder = new RangeSetBuilder<Decoration>();
  for (const line of lines) {
    if (isTouched(state, line)) continue;
    const source = state.doc.sliceString(line.link.from, line.link.to);
    const widget = new CardWidget(
      line,
      source,
      path,
      context.service.state(line.url),
      context,
      titles,
    );
    builder.add(line.from, line.to, Decoration.replace({ widget, block: true }));
  }
  return builder.finish();
}
