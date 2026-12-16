# Phase 02: Paste suggestions

- Status: Closed 2026-12-16
- Roadmap: [Paste suggestions](../ROADMAP.md#phases)

## Goal

On a Mac, an iPad and an iPhone, pasting a URL on an empty line offers, in a menu shown on the paste, to turn it into a link titled with the page's title, marked as a card or not, so copying a URL and pasting it is enough to add a bookmark or a card.
The editor menu offers the same choice on a line that holds only a bare URL, so a URL already in a note becomes either in the same way.

## Requirements & Constraints

- **R001**: A paste is offered the choice of R002 where all of these hold, and is left to Obsidian otherwise ([0011](../decisions/0011-paste-menu-at-the-cursor.md)):
  - no other handler has taken the paste already, as Obsidian asks of a plugin ([`editor-paste`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L11177-L11184), checked 2026-12-15);
  - there is one cursor, nothing is selected, and the cursor's line holds only spaces and tabs;
  - what is pasted is one `http` or `https` URL and nothing else, read from the clipboard's text, or from its URI list where the text is empty (A002);
    - where both hold a URL, the text's is taken, on the judgment, not checked against any source, that the text is the string the user meant to copy;
  - the line with the URL in it reads as a line holding only a bare URL by the rule that decides link-only lines for cards ([phase 01, R001](phase-01-cards.md#requirements--constraints)), so no choice is offered in a list item, a quote, a code block, the frontmatter, a comment or a math block.
- **R002**: Where R001 holds, the plugin writes the URL as pasted and shows a menu at the cursor, or at a fixed place on the screen where it cannot tell the cursor's position, which on the iPhone Obsidian shows as a sheet from the bottom of the screen instead (A001), with two items, the same in a note under a chosen folder as elsewhere ([0011](../decisions/0011-paste-menu-at-the-cursor.md)):
  - **Titled link**: rewrites the line as `[URL](URL)` at once, then writes the page's title as the link's name;
    - where the rewritten line would not read as one titled link-only line to the same URL, a notice says so and the line keeps the URL as pasted, as [0012](../decisions/0012-titled-link-items-on-a-bare-url.md) has the editor menu do;
    - the title is written as the editor menu's "Write the page's title" writes it, escaped, and only where the line still reads as that link when the fetch returns ([phase 01, R007](phase-01-cards.md#requirements--constraints));
    - where the title cannot be fetched, a notice gives the reason and the line keeps the link with the URL as its name.
  - **Titled link with the card marker**: the same, with a space and `<!-- card -->` at the line's end.
- **R003**: The title is fetched through the plugin's card service, so a card drawn for the line after a successful fetch takes what that fetch cached rather than fetching the page again.
- **R004**: The README says what pasting a URL on an empty line offers, and what the editor menu offers on each line it acts on, as R006 and R007 change it.
- **R005**: The paste suggestion runs on desktop and mobile, so it calls no Node or Electron API.
- **R006**: On a line that holds only a bare URL, or a URL in angle brackets, the editor menu offers R002's two items in place of phase 01's item that makes a card of it, each rewriting the line and writing the title as R002 says, "Titled link" removing a marker typed after the URL ([0012](../decisions/0012-titled-link-items-on-a-bare-url.md)).
- **R007**: The editor menu offers phase 01's item that writes the page's title on every line that holds only a titled link, a card or not, so a title that could not be fetched for a "Titled link" outside the chosen folders can be written again ([0012](../decisions/0012-titled-link-items-on-a-bare-url.md)).

### Out of scope

- Dropping a URL into the editor: Obsidian reports a drop as an event of its own, and the roadmap asks for pasting only.
- A paste holding more than a URL, or more than one URL.
- A setting that turns the suggestion off (see Decisions).

## Assumptions & Risks

- **A001**: On the Mac, the iPad and the iPhone, Obsidian's `editor-paste` event reaches the plugin before the paste is inserted, `preventDefault` keeps Obsidian from inserting it, and a `Menu` shown then takes a click or a tap.
  - It opens at the coordinates the CodeMirror view behind the editor gives for the cursor on the Mac and the iPad, and as a sheet from the bottom of the screen on the iPhone.
  - It closes without a pick on Esc or Enter on the Mac, with Obsidian's Native menus setting on, and on a tap outside it on the iPad and the iPhone, leaving the URL in the line.
  - On the Mac, with that setting on, a letter typed while it is open moves the focus to an item rather than reaching the line, and an Enter after it picks that item.
  - Source: a probe build run on 2026-12-15, and on 2026-12-16 for where the menu opened, the tap outside and the keys, as seen on each device ([0011](../decisions/0011-paste-menu-at-the-cursor.md)).
  - Risk: the probe reached the view through `editor.cm`, while the plugin reaches it through the published API ([0011](../decisions/0011-paste-menu-at-the-cursor.md)); where that gives no view for the pasted editor, this is noticed by the menu opening at the fixed place on the screen rather than at the cursor on the Mac and the iPad.
- **A002**: On the iPad and the iPhone, a paste can hand the URL as text and as a URI list differing by a trailing slash, or as a URI list alone with the text empty, as a copy from Safari's share sheet did once.
  - Source: the same probe build, 2026-12-15; [Auto Link Title, issue #120](https://github.com/zolrath/obsidian-auto-link-title/issues/120) reports the empty text on iOS (open, checked 2026-12-15).
  - Risk: a paste whose URL comes in neither, noticed by a URL pasted on an empty line on a device offering no menu.

## Decisions

- [0011. A pasted URL is offered as a titled link through Obsidian's menu at the cursor, after the plugin takes the paste](../decisions/0011-paste-menu-at-the-cursor.md)
- [0012. On a bare URL, the editor menu offers the titled link with or without the card marker, as the menu shown on a paste does](../decisions/0012-titled-link-items-on-a-bare-url.md)
- Built into this plugin rather than left to a plugin that already acts on a pasted URL, because none of the plugins [0011](../decisions/0011-paste-menu-at-the-cursor.md) names as offering a choice after a paste can be set to add text after the link it writes, which the card marker needs (their code at each default branch's head, read 2026-12-15), and which items to offer follows this plugin's rules for cards; the title fetch also reuses the card's cache (R003).
- The same two items in a chosen folder as elsewhere, rather than leaving out the marker item there, because the marker sets a card's form in a chosen folder too ([phase 01, R003](phase-01-cards.md#requirements--constraints)).
- No item that keeps the URL as pasted, because dismissing the menu does that.
- No item that marks the bare URL without a title, because only a titled link is drawn as a card ([0012](../decisions/0012-titled-link-items-on-a-bare-url.md)), and a card for `[URL](URL)` is titled with the URL ([0010](../decisions/0010-title-from-obsidian-rendering.md)).
- `[URL](URL)` written at once and its name replaced when the title arrives, rather than the bare URL kept until then, so the line shows the choice took effect while the title is fetched, in the same order as phase 01's editor menu made a card of a bare URL.
- The suggestion offered only where the line reads as a bare link-only line (R001), rather than on any empty line, so it is offered where the titled link it writes is a line the plugin can draw as a card, and its editor menu items reach.
- No setting to turn the suggestion off, rather than one, because dismissing the menu leaves the URL as pasted and R001 already narrows where it shows (a judgment, not checked against any source, that this keeps it from getting in the way).

## Dependencies

None.

## Done when

- **Pasting a URL on an empty line offers the two items on the Mac, the iPad and the iPhone, and each rewrites the line as R002 says** — verifies R001, R002, R005, A001.
  - On each device, a URL copied in a browser and pasted on an empty line shows the menu, at the cursor on the Mac and the iPad and as a sheet on the iPhone, the line holding the URL as copied.
  - "Titled link" leaves `[title](URL)`, and "Titled link with the card marker" leaves the same with `<!-- card -->`, drawn as a card in the marked lines' form in a note outside the chosen folders.
  - In a note under a chosen folder, "Titled link" leaves a line drawn in the chosen folders' form, and the marker item one drawn in the marked lines' form.
  - Esc on the Mac, and a tap outside the menu on the iPad and the iPhone, leave the URL.
  - Check: unit tests over the line rewriting, and over where the menu shows with and without the cursor's position, at the fixed place where it has none; a note is pasted into on each device and its lines compared with the list above.
  - Evidence: `src/paste.test.ts` (the URL written as pasted with the two items, an item's rewrite, and the menu at the cursor or, where the cursor's place cannot be told, at the fixed place), `src/views.test.ts` (the cursor's place read from the editor's CodeMirror view, and none without a view) and `src/menu.test.ts` (the lines each titled-link item leaves, outside the chosen folders and under one) pass in `mise run qa:test` on 158b9b4, and `tsc` checks `src/` without Node's types in `mise run qa:ts` (R005).
  - Evidence: on the Mac, the iPad and the iPhone, 2026-12-16, a URL copied from the browser's address bar and pasted on an empty line showed the menu with the two items, at the cursor on the Mac and the iPad and as a sheet from the bottom of the screen on the iPhone, with the line holding the URL; Esc on the Mac, with Obsidian's Native menus setting on, and a tap outside the menu on the iPad and the iPhone left the URL.
    - On the Mac, both items were picked in a note outside the chosen folders and in one under a chosen folder, and left the lines and card forms listed above; on the iPad and the iPhone, the item tapped rewrote the line as it says.
    - The menu opening at the cursor on the Mac and the iPad shows that the published route to the CodeMirror view gives the pasted editor's view, which A001's risk left to be seen.
- **On the iPad and the iPhone, a URL copied through Safari's share sheet is offered the same menu** — verifies R001, A002.
  - Check: unit tests read the URL from a clipboard holding only a URI list, and from one holding text and a URI list that differ by a trailing slash; a URL copied through the share sheet is pasted on each device.
  - Evidence: `src/paste.test.ts` (the URL a paste holds: the URI list's where the text is empty, its comment lines skipped, and the text's where the two differ by a trailing slash) passes on 158b9b4.
  - Evidence: on the iPad and the iPhone, 2026-12-16, a URL copied with the Copy action of Safari's share sheet and pasted on an empty line showed the same menu.
- **Where R001 does not hold, a paste is left as Obsidian makes it** — verifies R001.
  - A URL pasted in a list item, a quote or a code block, on a line holding text, over a selection, with more than one cursor, or with other text, shows no menu, and neither does a paste another handler has taken.
  - Check: unit tests over R001's conditions, given a note, the cursor and the clipboard; a list item and a code block are pasted into on the Mac.
  - Evidence: `src/paste.test.ts` (a paste left to Obsidian: one another handler took, text that is not one URL, a selection, more than one cursor, a line holding text, a list item, a quote, a fenced or indented code block, the frontmatter, a comment and a math block) passes on 158b9b4.
  - Evidence: on the Mac, 2026-12-16, a URL pasted in a list item and in a fenced code block showed no menu, and was pasted as Obsidian pastes it.
- **A title that cannot be fetched leaves the link with the URL as its name, and a successful one is fetched once** — verifies R002, R003.
  - A URL to a host that does not resolve, chosen as "Titled link with the card marker", leaves `[URL](URL) <!-- card -->` and a notice with the reason.
  - A URL chosen as "Titled link with the card marker" is fetched once for its title, as phase 01's fetch reads a link, and its card is drawn without fetching the page again.
  - Check: unit tests with a stub for `requestUrl` count the requests the title's fetch and the card's drawing make together, against one fetch's; the unresolvable host is pasted on the Mac.
  - Evidence: `src/service.test.ts` (a page's title fetched and then drawn as a card sends the requests of one fetch, on this device and after a restart) and `src/menu.test.ts` (a title that cannot be fetched keeps the titled link with the URL as its name, and the notice gives the reason) pass on 158b9b4.
  - Evidence: on the Mac, 2026-12-16, `https://nonexistent.invalid/` pasted on an empty line and chosen as "Titled link with the card marker" left `[https://nonexistent.invalid/](https://nonexistent.invalid/) <!-- card -->` and a notice giving the reason.
- **On a line that holds only a bare URL, the editor menu offers the same two items, and each rewrites the line as R002 says** — verifies R006, R007.
  - In a note outside the chosen folders and in one under a chosen folder, each item leaves the line R002's items leave after a paste, and the item that made a card of a bare URL is no longer offered.
  - On a bare URL with `<!-- card -->` typed after it, "Titled link" leaves the titled link without the marker.
  - On a titled link-only line that is not a card, the item that writes the page's title is offered and writes it.
  - Check: unit tests over the items offered on a bare URL and on a titled link that is not a card, and the lines each leaves; the editor menu is used on a bare URL on the Mac, in a note outside the chosen folders and in one under a chosen folder.
  - Evidence: `src/menu.test.ts` (only the two titled-link items on a bare URL, outside the chosen folders and under one, the lines each leaves, a typed marker removed by "Titled link", and the page's title offered and written on a titled line that is not a card) passes on 158b9b4.
  - Evidence: on the Mac, 2026-12-16, each item of the editor menu, used on a bare URL in a note outside the chosen folders and in one under a chosen folder, left the line and the card form listed above.
- **The README describes the paste suggestion and the editor menu's items** — verifies R004.
  - Check: the README is read.
  - Evidence: the README, read at 158b9b4, says in its usage section what pasting one URL on an empty line offers and where, and what the editor menu offers on a bare URL, a titled link and a card, and in its network section that writing a title through either menu requests the page.

## Open questions

None.
