# 0006. Live Preview draws the lines of the note being edited as CodeMirror decorations, with a button that returns a card to its Markdown

- Status: Proposed
- Date: 2026-12-12

## Context

Obsidian's editor is CodeMirror 6, and Live Preview is that editor with the Markdown rendered in place.
CodeMirror owns the editor's DOM: it watches that DOM and reads a change it did not make as the user's input.

- A node appended straight into a line's DOM in the editor was written into the note by CodeMirror (a probe build run on the Mac, 2026-12-13).
- CodeMirror draws DOM that is not text in the editor through widget decorations ([CodeMirror reference, `WidgetType`](https://codemirror.net/docs/ref/#view.WidgetType), checked 2026-12-13), and Obsidian lets a plugin add decorations through an editor extension given to `registerEditorExtension` ([Editor extensions](https://docs.obsidian.md/Plugins/Editor/Editor+extensions), [Decorations](https://docs.obsidian.md/Plugins/Editor/Decorations), checked 2026-12-13).
- A probe build that replaced each marked link-only line with a widget was run on the Mac and the iPad on 2026-12-12:
  - The widget showed while the cursor was off the line, and the line's Markdown came back with the cursor on it.
  - A click or a tap on the widget opened the browser and never put the cursor on the line, and the arrow keys moved past it to the next line, reaching the line only on a note's first line.
  - A button in the widget's corner that moved the cursor to the end of the line turned the card back into its Markdown, and on the iPad the editor menu then showed the line's items; this settles what [0005](0005-toggle-from-the-editor-menu.md) left unchecked.
  - In Reading view, which does not render the comment, a Markdown post-processor read the line's `<!-- card -->` from the note's source through the section it was given, and replaced the marked links, as Obsidian points a plugin that changes Reading view to a post-processor ([Editor extensions](https://docs.obsidian.md/Plugins/Editor/Editor+extensions), checked 2026-12-13); a probe on 2026-12-13 found the same on the Mac and the iPad in a note embedded in another, in Live Preview and Reading view, and on the Mac in a hover preview.
- Obsidian's embedded PDF has a control named "Edit this block" for changing the embed's link, the precedent for the card's corner button ([PDFs](https://obsidian.md/help/Linking+notes+and+files/PDFs), checked 2026-12-13).
- A right-click on a card on the Mac opens the editor menu for the cursor's line, not the card's (a probe build, 2026-12-13).
- Obsidian draws a line that holds only an embed by replacing the whole line, its end included, while the cursor is off it, so a widget placed at the end of such a line is hidden (a probe build run on the Mac, 2026-12-13).
- Cards a post-processor drew in a note embedded in another, in Live Preview, left both notes' text as it was, read from their files after the probe runs (Mac, 2026-12-13).

## Decision

In Live Preview, a card for a line of the note being edited is a CodeMirror block widget decoration that replaces the link's whole line while the cursor is off it, provided from a state field given to the editor through `registerEditorExtension`, since decorations a view plugin computes may not introduce block widgets ([CodeMirror reference, `EditorView.decorations`](https://codemirror.net/docs/ref/#view.EditorView%5Edecorations), checked 2026-12-13).
The plugin never adds, moves or removes a node in the editor's lines itself.
These cards behave as follows:

- The card has a button in its corner that puts the cursor at the end of the line, which shows the line's Markdown.
- On a card whose fetch failed, a tap or a click on its broken-link icon shows the failure's reason instead of opening the link.
- A click or a tap anywhere else on the card opens the link.

Reading view draws cards through a Markdown post-processor, whose output CodeMirror does not watch, and Obsidian applies the same post-processor to embedded notes and hover previews, so cards show there too; it pairs the links of the section Obsidian gives it with the rendered links in order, replacing them only where the counts and every pair's URLs agree, and where Obsidian gives no section, it leaves the links as Obsidian shows them.
These cards have no corner button, since no line of the note being edited is theirs; a tap opens the link, except on a failed card's broken-link icon.

A right-click on any card opens no menu, so that no menu's items act on another line; a card in an embedded note sits inside the editor of the note showing it.

## Rejected alternatives

- **Adding the card to the editor's DOM after Obsidian renders the line**: CodeMirror writes such a node into the note, as the probe showed.
- **Keeping the line's Markdown visible and drawing the card below it**: the cursor reaches the line as any other, but every card shows its link twice, and a folder of bookmarks takes twice the height.
- **Letting the arrow keys stop on the card's line**: the corner button already reaches the line on every device, so the keys would be a second route to it, and editing a card's line from the keyboard alone is not needed (a preference).
- **Replacing only the link and the marker with a widget inside the line, which stays an ordinary editor line**: a probe build run on the Mac and the iPad on 2026-12-13 found that a tap beside the card and the arrow keys put the cursor on the line, that a tap inside the card opened the link once the card kept the editor from placing the cursor there, and that a `[name](URL)` line drew as a card only once the widget took precedence over Obsidian's own drawing of the link.
  It needs a strip beside every card to tap, where the button keeps the card the line's full width and says what it does (a preference), and fitting that strip to every card would take more adjustment of the look (a judgment, not checked against any source).

## Consequences

- **Dependencies added**: `@codemirror/view`, `@codemirror/state`, and `@codemirror/language` for the syntax tree of the note's Markdown, which Obsidian supplies at run time ([the sample plugin's build](https://github.com/obsidianmd/obsidian-sample-plugin/blob/master/esbuild.config.mjs) leaves them out of the bundle); the plugin imports from them and bundles none of their code.
- **Risks**:
  - A later Obsidian release that draws link-only lines differently could hide a widget that replaces one, as it hides a widget at the end of a line that holds only an embed; this shows as cards missing in Live Preview while Reading view still shows them.
  - The keys do not reach a card's line except on a note's first line, so editing a card's line takes the corner button, pressed by pointing; this shows to anyone editing notes from the keyboard alone.
  - A later Obsidian release that opens the editor menu before a card's own handler runs would open it on a right-click on a card; this shows as a menu opening there.
  - A context in which Obsidian gives the post-processor no section shows its marked links as plain links; this shows in that context on either device.
