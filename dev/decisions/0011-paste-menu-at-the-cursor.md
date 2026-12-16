# 0011. A pasted URL is offered as a titled link through Obsidian's menu at the cursor, after the plugin takes the paste

- Status: Proposed
- Date: 2026-12-15

## Context

Pasting a URL on an empty line offers to turn it into a titled link, marked as a card or not, on a Mac, an iPad and an iPhone.
Obsidian tells a plugin of a paste through the `editor-paste` event, which lets the plugin take the paste by calling `preventDefault` ([`editor-paste`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L11177-L11184), checked 2026-12-15).
Its API has two ways to show choices at a point in the editor, and neither can be placed at the cursor through the published API alone:

- `EditorSuggest` opens where the plugin's `onTrigger`, asked on each change, places it; the `open` it inherits from `PopoverSuggest` takes no position.
- `Menu.showAtPosition` opens a menu at given screen coordinates, while `Editor` gives no screen coordinates of a position; the CodeMirror view behind it, which does, is reached through `editor.cm`, a property its type definitions leave out.

Plugins that already offer a choice after a paste take one of three routes (their code at each default branch's head, read 2026-12-15):

- [Link Embed](https://github.com/Seraphli/obsidian-link-embed/blob/9912832/src/suggest.ts#L99-L151) arms an `EditorSuggest` from the paste handler and leaves the insertion to Obsidian.
- [Link or Card](https://github.com/yut0takagi/obsidian-link-or-card/blob/16d1dea/main.ts#L213-L221) and [Embed Link](https://github.com/exbob/obsidian-embed-link/blob/1120f31/src/ui/paste-menu.ts#L20-L38) take the paste, insert the URL, and show a `Menu` at the cursor.
- [Paste Link As](https://github.com/llighter/paste-link-as/blob/9ecddfa/main.js#L7) builds its own popup, saying an `EditorSuggest` is not sure to open right after a paste.

A probe build was run on 2026-12-15 that offered the choices in either of two ways: an `EditorSuggest` armed by the paste handler, which left the insertion to Obsidian, or a `Menu` at the cursor, from `editor.cm`'s `coordsAtPos`, after taking the paste with `preventDefault` and inserting the URL itself:

- On the Mac, both opened right after the paste, took a click, and closed on Esc.
- On the iPad and the iPhone, both opened and took a tap.
- The `Menu` opened near the cursor on the Mac and the iPad, and on the iPhone as a sheet from the bottom of the screen, away from the coordinates given (as seen by the person running the probe, reported 2026-12-16).
- On the Mac, Enter pressed while the `Menu` was open closed it without a pick, as Esc did, and a letter moved the focus to an item, which an Enter after it picked; no key reached the line (the probe's log and the person running it, 2026-12-16).
- On all three devices, the taken paste left the line holding the URL the plugin inserted and nothing of Obsidian's.
- On the iPad and the iPhone, the clipboard can hand the paste the URL twice, as text and as a URI differing by a trailing slash, as `https://obsidian.md` and `https://obsidian.md/`; where the paste was left to Obsidian, it inserted `[https://obsidian.md](https://obsidian.md/)`, so the armed `EditorSuggest` met a line that no longer held the bare URL.
- On the iPad, the armed `EditorSuggest` reopened about twenty times within a third of a second after one paste.

With every community plugin turned off on the iPad, a URL copied from Safari's address bar and pasted on an empty line still became a Markdown link (checked 2026-12-16), so the link is written by Obsidian's own paste.

## Decision

The plugin takes the paste of a URL it will offer to turn into a titled link, inserts the URL as written, and shows Obsidian's `Menu` with the choices at the cursor, placed by the coordinates `editor.cm` gives; on the iPhone, Obsidian shows it as a sheet from the bottom of the screen instead.
Where `editor.cm` gives none, the menu shows at a fixed place on the screen.
Dismissing the menu leaves the URL as pasted, where Obsidian's own paste on the iPad and the iPhone can write a Markdown link instead.

## Rejected alternatives

- **An `EditorSuggest` armed by the paste handler**: it leaves the insertion to Obsidian, which on the iPad and the iPhone can write a Markdown link in place of the URL, and on the iPad it reopened about twenty times within a third of a second after one paste.
- **A popup built by the plugin**: it would still take its position from `editor.cm`, and would add its own keys, taps and looks, where Obsidian's `Menu` already handles them and matches the editor menu the plugin uses for its other items ([0005](0005-toggle-from-the-editor-menu.md)).
- **A `Menu` at the cursor shown after Obsidian's own insertion, leaving the paste untaken**: it would keep another plugin's handling of the paste and Obsidian's own result on dismissal, but on the judgment, not checked on a device, that it costs more than it keeps:
  - Obsidian reports no event once its insertion lands, so the plugin would have to watch the editor's changes or wait to find it;
  - on the iPad and the iPhone the line would hold either the URL or Obsidian's Markdown link, whose name and URL can differ, so both would have to be read;
  - dismissing the menu would leave Obsidian's Markdown link where it wrote one, not the URL that was pasted.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - While the menu is open, keys typed after the paste go to it, not to the line: Enter closes it without adding a line break, and a letter moves the focus to an item, which a following Enter picks; this shows as those keys missing from the line, and, after a letter and Enter, as the line rewritten as the item says and its title fetched.
  - `editor.cm` is not part of Obsidian's published API, so a release can drop or change it; this shows as the menu opening at the fixed place rather than at the cursor.
  - Taking the paste means the plugin, not Obsidian, writes what was pasted on such a line, so Obsidian's own handling of a paste, such as the Markdown link it writes on the iPad and the iPhone, or one a later release adds, does not apply to it.
  - Another plugin that acts on a paste leaves alone a paste already taken, as Obsidian asks of it, so where it runs after this one, its handling of a URL pasted on such a line stops; this shows as that plugin doing nothing there, as [Auto Link Title](https://github.com/zolrath/obsidian-auto-link-title/blob/6b9da36/main.ts#L160) would, which returns on a taken paste (checked 2026-12-16).
