# 0011. A pasted URL is offered as a titled link through Obsidian's menu at the cursor, after the plugin takes the paste

- Status: Proposed
- Date: 2026-12-15

## Context

Pasting a URL on an empty line offers to turn it into a titled link, marked as a card or not, on a Mac, an iPad and an iPhone.
Obsidian tells a plugin of a paste through the `editor-paste` event, which lets the plugin take the paste by calling `preventDefault` ([`editor-paste`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L11177-L11184), checked 2026-12-15).
Its API has two ways to show choices at a point in the editor:

- `EditorSuggest` opens at the position its `onTrigger`, asked on each change, returns ([`EditorSuggestTriggerInfo`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L4170-L4180)); the `open` it inherits from `PopoverSuggest` takes no position.
- `Menu.showAtPosition` opens a menu at given screen coordinates.
  - `Editor` gives no screen coordinates of a position, while the CodeMirror view behind it does, through its `coordsAtPos`.
  - The published API reaches that view: an editor extension registered with `registerEditorExtension` is given the view, and reads the editor it belongs to through `editorInfoField` ([`editorInfoField`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L3916-L3920), [`MarkdownFileInfo.editor`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L5855-L5859)), as this plugin's own extension already reads the note's path through it.
  - CodeMirror's own published API also gives the view a node of the editor's DOM belongs to, through [`EditorView.findFromDOM`](https://codemirror.net/docs/ref/#view.EditorView^findFromDOM).
  - It is also reached through `editor.cm`, a property the type definitions leave out.

The four plugins found that offer a choice after a paste take three routes (their code at each default branch's head, read 2026-12-15):

- [Link Embed](https://github.com/Seraphli/obsidian-link-embed/blob/9912832/src/suggest.ts#L99-L151) arms an `EditorSuggest` from the paste handler and leaves the insertion to Obsidian.
- [Link or Card](https://github.com/yut0takagi/obsidian-link-or-card/blob/16d1dea/main.ts#L172-L221) and [Embed Link](https://github.com/exbob/obsidian-embed-link/blob/1120f31/src/paste/router.ts#L55-L64) take the paste, insert the URL, and show a `Menu`.
  - Link or Card places it at the coordinates the CodeMirror view gives for the cursor, and at a fixed place where it has none.
  - Embed Link places it by an `Editor.coordsAtPos` the type definitions leave out, and at a fixed place in the window where that is missing ([`paste-menu.ts`](https://github.com/exbob/obsidian-embed-link/blob/1120f31/src/ui/paste-menu.ts#L20-L41)), saying an `EditorSuggest` is unreliable once the paste is taken.
- [Paste Link As](https://github.com/llighter/paste-link-as/blob/9ecddfa/main.js#L7) builds its own popup, saying an `EditorSuggest` is not sure to open right after a paste.

A probe build was run on 2026-12-15 that offered the choices in either of two ways: an `EditorSuggest` armed by the paste handler, which left the insertion to Obsidian, or a `Menu` at the cursor, from `editor.cm`'s `coordsAtPos`, after taking the paste with `preventDefault` and inserting the URL itself:

- On the Mac, both opened right after the paste, took a click, and closed on Esc.
- On the iPad and the iPhone, both opened and took a tap, and a tap outside the `Menu` closed it without a pick (the tap outside as seen by the person running the probe, reported 2026-12-16).
- The `Menu` opened near the cursor on the Mac and the iPad, and on the iPhone as a sheet from the bottom of the screen, away from the coordinates given (as seen by the person running the probe, reported 2026-12-16).
- On the Mac, with Obsidian's Native menus setting on, Enter pressed while the `Menu` was open closed it without a pick, as Esc did, and a letter moved the focus to an item, which an Enter after it picked; no key reached the line (the probe's log and the person running it, 2026-12-16).
- On all three devices, the taken paste left the line holding the URL the plugin inserted and nothing of Obsidian's.
- On the iPad and the iPhone, the clipboard can hand the paste the URL twice, as text and as a URI differing by a trailing slash, as `https://obsidian.md` and `https://obsidian.md/`; where the paste was left to Obsidian, it inserted `[https://obsidian.md](https://obsidian.md/)`, so the armed `EditorSuggest` met a line that no longer held the bare URL.
- On the iPad, the armed `EditorSuggest` reopened about twenty times within a third of a second after one paste.

With every community plugin turned off on the iPad, a URL copied from Safari's address bar and pasted on an empty line still became a Markdown link (checked 2026-12-16), so the link is written by Obsidian's own paste.
The iPhone runs the same vault's plugins, of which only Excalidraw handles `editor-paste`, and only for its own clipboard data (each plugin's code read 2026-12-16), so the Markdown link it wrote while the probe left the paste to Obsidian is Obsidian's too.

## Decision

The plugin takes the paste of a URL it will offer to turn into a titled link, inserts the URL as written, and shows Obsidian's `Menu` with the choices at the cursor, placed by the coordinates the CodeMirror view behind the editor gives, reached through the published API rather than `editor.cm`; on the iPhone, Obsidian shows it as a sheet from the bottom of the screen instead.
Where the view gives none, the menu shows at a fixed place on the screen.
Dismissing the menu leaves the URL as pasted, where Obsidian's own paste on the iPad and the iPhone can write a Markdown link instead.

## Rejected alternatives

- **An `EditorSuggest` armed by the paste handler**: it leaves the insertion to Obsidian, which on the iPad and the iPhone can write a Markdown link in place of the URL, and on the iPad it reopened about twenty times within a third of a second after one paste.
- **A popup built by the plugin**: it would add its own keys, taps and looks, where Obsidian's `Menu` already handles them and matches the editor menu the plugin uses for its other items ([0005](0005-toggle-from-the-editor-menu.md)).
- **An `EditorSuggest` opened at the cursor after the plugin takes the paste and inserts the URL**: it was not probed, and Embed Link, above, says an `EditorSuggest` is unreliable once the paste is taken, where a `Menu` opened on every device.
  - It would place itself without the view, and letters typed after the paste would reach the line.
  - Enter would still pick a suggestion rather than reach the line, since a suggestion is picked by a keyboard event as well as a click ([`selectSuggestion`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L7594)), so the menu's key cost would change its form rather than go away.
- **A `Menu` at the cursor shown after Obsidian's own insertion, leaving the paste untaken**: it would keep another plugin's handling of the paste and Obsidian's own result on dismissal, but on the judgment, not checked on a device, that it costs more than it keeps:
  - Obsidian reports no event once its insertion lands, so the plugin would have to watch the editor's changes or wait to find it;
  - on the iPad and the iPhone the line would hold either the URL or Obsidian's Markdown link, whose name and URL can differ, so both would have to be read.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - While the menu is open on the Mac with Native menus on, keys typed after the paste go to it, as the context records, not to the line; this shows as those keys missing from the line, a line break included, and, after a letter and Enter, as the line rewritten as the item says and its title fetched.
  - The published route to the view was not probed, the probe having used `editor.cm`; where it gives no view for the pasted editor, this shows as the menu opening at the fixed place rather than at the cursor on the Mac and the iPad.
  - Taking the paste means the plugin, not Obsidian, writes what was pasted on such a line, so Obsidian's own handling of a paste, such as the Markdown link it writes on the iPad and the iPhone, or one a later release adds, does not apply to it.
  - Another plugin that acts on a paste leaves alone a paste already taken, as Obsidian asks of it, so where it runs after this one, its handling of a URL pasted on such a line stops; this shows as that plugin doing nothing there, as [Auto Link Title](https://github.com/zolrath/obsidian-auto-link-title/blob/6b9da36/main.ts#L160) would, which returns on a taken paste (checked 2026-12-16).
