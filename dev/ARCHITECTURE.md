# Architecture

## Bird's-eye view

Web Link Cards draws a card in place of a line that holds only a titled web link, `[name](URL)`, where the line ends with the marker `<!-- card -->` or its note sits under a folder chosen in the settings [0012], [0002].
Which lines are cards is decided from the note's Markdown source, the same way in both views: Live Preview draws each such line of the note being edited as a CodeMirror block widget, in place of the line or, while the selection touches it, below its Markdown, and Reading view's Markdown post-processor replaces the link Obsidian rendered for it, in embedded notes and hover previews too.
What a card shows is fetched from the linked page itself through `requestUrl` and cached per device in IndexedDB.
The plugin changes the note only when the user does one of these:

- picks an item of the editor menu, which writes a bare URL as a titled link, marked as a card or not, writes the page's title as a link's name, or adds or removes the marker;
- pastes one URL on an empty line, which the plugin writes in place of Obsidian's own paste before it shows a menu of the editor menu's items for a bare URL [0011].

## Code map

The modules sit in [`src/`](../src/), each with its tests beside it in a `.test.ts` file, except `main.ts`, `reading-view.ts` and `settings.ts`, which import Obsidian's runtime.
They are listed from the note's source to the views.

### Reading the note

- [`lines.ts`](../src/lines.ts): parses the note with `@lezer/markdown` and the `lezer` extensions of `@mnaoumov/obsidian-markdown-parser`, which read Obsidian's syntax, such as the frontmatter, `%%` comments and `$$` math.
  It finds the link-only lines of the note's top-level paragraphs (`findLinkLines`) and every web link the note renders, in source order (`readNote`), and knows nothing of the settings.
- [`cards.ts`](../src/cards.ts): the settings' shape and defaults (`readSettings`), and which link-only lines are cards, in which form (`cardLines`, `cardsOf`, `isInFolders`).
- [`pairing.ts`](../src/pairing.ts): Reading view's side of the same rules.
  It pairs the web links of a rendered section's source with the section's rendered links (`pairSection`), giving no card where the counts or a pair's URLs differ, and swaps a link for its card together with the line breaks around it (`replaceLinkLine`).

### Fetching and keeping a card's content

- [`fetcher.ts`](../src/fetcher.ts): one fetch of a link through the `requestUrl` it is given: the `HEAD`, the `GET` where needed, the 10-second limit, the page's decoding, its tags, and the image and icon URLs resolved and filtered by scheme (`fetchCard`).
- [`cache.ts`](../src/cache.ts): the per-device IndexedDB store (`CardCache`), the key an entry is kept under (`cacheKey`), and when a link is due to be fetched (`shouldFetch`).
- [`service.ts`](../src/service.ts): `CardService`, the one place a link's card state lives.
  It reads the cache, decides when to fetch, runs at most four fetches at once, keeps a failure met offline out of the cache, and tells its subscribers which link's state changed.

### Drawing cards

- [`card.ts`](../src/card.ts): `renderCard` draws a card's DOM from the line's part of it and the link's state, as text only, with its handling of clicks, selection, copying and the keyboard.
  What it needs from Obsidian, such as icons and notices, comes through `CardUi`.
- [`live-preview.ts`](../src/live-preview.ts): the editor extension.
  A state field holds a block widget for each card line of the note being edited, at the highest precedence, and a view plugin recomputes the lines on a settings change or a rename of the note.
  A key map, also at the highest precedence, moves the cursor onto a card line where an arrow key would move it past the widget.
  Each widget reads its link's state when CodeMirror builds it, starting to load the link only for a card in place of its line, so a link being typed on a line is not fetched, and redraws its own holder when that state changes.
- [`reading-view.ts`](../src/reading-view.ts): the Markdown post-processor, and `CardChild`, a card in rendered Markdown that redraws itself when its link's state, the rendered link's text, the settings or its note's path change.

### The menus, the settings and the wiring

- [`rewrite.ts`](../src/rewrite.ts): the line rewriting: adding and removing the marker, writing a bare URL as a titled link with or without the marker, and writing a title as the link's name, escaped.
- [`menu.ts`](../src/menu.ts): the editor menu's items, each of which reads its line again when clicked, among them the titled-link items for a bare URL, which the menu shown on a paste offers too (`addTitledLinkItems`).
- [`paste.ts`](../src/paste.ts): the paste handler (`offerTitledLink`).
  It reads the one web URL a paste holds (`pastedUrl`), takes the paste where, with one cursor and nothing selected, the line would then hold only that bare URL, writes the URL, and shows the titled-link items at the cursor, or at a fixed place in the window where the cursor's place cannot be told.
- [`views.ts`](../src/views.ts): an editor extension that keeps each editor's CodeMirror view, so the paste handler can place its menu by the view's coordinates for the cursor (`editorViews`).
- [`settings.ts`](../src/settings.ts): the settings tab.
- [`main.ts`](../src/main.ts): the plugin.
  It builds the service, hands Obsidian's functions to the other modules, renders each card's title for Live Preview, relays settings changes and renames to the views, and passes each paste to the paste handler.

## Invariants

- Which lines are cards is decided from the note's source and path, in both views: `lines.ts` finds the link-only lines in the source, and `cards.ts` picks the cards among them by the marker, the note's path and the settings; neither view reads Obsidian's editor syntax tree or metadata cache for it.
- The plugin never adds, moves or removes a node in the editor's lines; Live Preview draws cards only through decorations [0013].
- A card's title is the text of the link Obsidian renders, taken from Reading view's link or from `MarkdownRenderer.render`, never from a reading of the plugin's own [0010].
- What a page gives is drawn as text, never as HTML or Markdown, and a card loads an image or icon URL only where it is `http`, `https` or a `data:` image.
- Nothing fetched is written into the note, except a title the user asks a menu to write [0012].
- The plugin contacts only the hosts [0007] names, and no metadata or favicon service [0009].
- A link's card state lives in `CardService` alone; each drawn card subscribes to it and redraws itself.
- Live Preview first reads a link's state, which starts its fetch, when CodeMirror builds the card's widget, which it does near the viewport, so opening a note fetches only the cards near the screen; a built widget reads the state again on each redraw, which fetches the link where it has come due.
- The plugin calls no Node or Electron API, so it runs on mobile; `tsc` checks `src/` without Node's types.

## Boundaries and outside-visible behavior

- **Obsidian and the plugin**: `main.ts`, `reading-view.ts` and `settings.ts` import Obsidian's runtime module.
  The other modules take what they need from Obsidian as functions and types, so they load, and are tested, under Node.
- **The network**: pages are requested through `requestUrl`, and a card loads the image and icons a page names as images, with no referrer.
  The README's network section lists the hosts contacted and what each is sent.
- **Storage**: what is fetched is kept in an IndexedDB database per device and vault, and never travels through the vault's sync [0004]; `data.json` holds only the settings.

The behavior below rests, at least in part, on Obsidian's runtime, such as its layout, its taps and its rendering, which the tests do not reach; the plans of [phase 01](plan/phase-01-cards.md#done-when) and [phase 02](plan/phase-02-paste-suggestions.md#done-when) record on which device each was checked:

- In Live Preview, a card line shows its Markdown with the card below it while the editor has focus and the selection touches the line, and shows as the card alone otherwise, so a note opened without focus draws its first line as a card; the arrow keys move the cursor onto a card line, and the corner button of a card shown alone puts the cursor at the line's end [0013].
- A single tap on a card opens the link on the iPad, and a right-click on a card opens no menu on the Mac [0013].
- Text selected in a card, by dragging on the Mac or by a long press on the iPad, opens nothing and can be copied.
- Cards show in notes embedded in another and in hover previews, where the folder of the note the lines belong to decides.
- A card's title is the text of the link Reading view renders, in both views, math included, also in the first note opened after Obsidian starts [0010].
- In Reading view, a card line whose name holds a tag or a footnote, which Obsidian moves out of the link, shows the moved-out part as text after the card; Live Preview replaces the whole line, so that part does not show there.
- A settings change redraws the cards on screen in their new form, or turns them back into links.
- A long URL is cut at its end to fit one line, by the card's styles.
- A note moved into or out of a chosen folder gains or loses its folder cards in both views and where it is embedded.
- A note embedded in Live Preview is not rendered again on a settings change or a move, so there:
  - its existing cards follow, in their new form or back into links;
  - a line that newly becomes a card shows only once the note is rendered again, as the code reads;
  - a card that turns back into a link between lines of text runs on with them on one line until then, as the code reads.
- On the iPad and the iPhone, the editor menu opens through the command "Show context menu under cursor" and shows the plugin's items [0005].
- A URL pasted on an empty line shows the menu at the cursor on the Mac and the iPad, and as a sheet from the bottom of the screen on the iPhone; Esc on the Mac, with Obsidian's Native menus setting on, and a tap outside the menu on the iPad and the iPhone, close it and leave the URL [0011].
- On the iPad and the iPhone, a URL copied through Safari's share sheet is offered the same menu.
- The parser that decides link-only lines differs from Live Preview's own reading in a few constructs, such as a `%%` or `$$` left open past a blank line and a line after an HTML tag, so a card can show there on a line Live Preview shows as code, comment or math, or not show on one it shows as a link.
- A link inside inline math spanning lines shows as a card in Live Preview, and as Obsidian renders it in Reading view, where the pairing fails.
- `requestUrl` follows a redirect, so a link to an `http://` address that redirects to `https://` shows the card of the page it lands on.
- What is fetched survives Obsidian restarting; when the device comes back online, the cards on screen fetch again the links that failed while it was offline.

## Cross-cutting concerns

- **Testing**: `mise run qa:test` runs the `.test.ts` files with Node's test runner, using `fake-indexeddb` for the cache and `jsdom` for the DOM, `live-preview.test.ts` building a real CodeMirror editor in it.
  What rests on Obsidian's runtime is checked on the devices, as listed above.
- **Failure**: a failed fetch is a card state, drawn as a card with a broken-link icon, not an error; a cache that cannot open, read or write leaves cards drawing from their fetches.
- **Settings**: a change applies to the open views before it is saved, and a failed save says so in a notice.
- **The editor's modules**: `@codemirror/state` and `@codemirror/view` stay at the exact versions `obsidian` pins as its peers, which Obsidian supplies at run time; they are moved by hand with `obsidian`, so Dependabot leaves them out.

[0002]: decisions/0002-card-folders-chosen-in-settings.md
[0004]: decisions/0004-cache-in-per-device-indexeddb.md
[0005]: decisions/0005-toggle-from-the-editor-menu.md
[0013]: decisions/0013-arrow-keys-reach-card-lines.md
[0007]: decisions/0007-draw-a-card-whatever-the-fetch-returns.md
[0011]: decisions/0011-paste-menu-at-the-cursor.md
[0012]: decisions/0012-titled-link-items-on-a-bare-url.md
[0009]: decisions/0009-no-external-favicon-service.md
[0010]: decisions/0010-title-from-obsidian-rendering.md
