# 0006. Live Preview draws cards only through CodeMirror decorations, with a button that returns a card to its Markdown

- Status: Proposed
- Date: 2026-12-12

## Context

Obsidian's editor is CodeMirror 6, and Live Preview is that editor with the Markdown rendered in place.
CodeMirror owns the editor's DOM: it watches that DOM and reads a change it did not make as the user's input.

- An earlier prototype of the person's that added a link to the editor's DOM directly made CodeMirror write text into the note over and over, and the same prototype drawing through a decoration worked on the Mac and the iPad (the person's account).
- CodeMirror's widget decorations are its own way to put DOM that is not text into the editor ([CodeMirror reference, `WidgetType`](https://codemirror.net/docs/ref/#view.WidgetType), checked 2026-12-13), and Obsidian lets a plugin add them through `registerEditorExtension` ([Editor extensions](https://docs.obsidian.md/Plugins/Editor/Editor+extensions), checked 2026-12-13).
- A probe build that replaced each marked link-only line with a widget was tried by the person on the Mac and the iPad on 2026-12-12:
  - The widget showed while the cursor was off the line, and the line's Markdown came back with the cursor on it.
  - The arrow keys moved past the widget to the next line, and a click or a tap on it opened the browser, so the cursor could not be put on the line, except on a note's first line.
  - A button in the widget's corner that moved the cursor to the end of the line turned the card back into its Markdown, and on the iPad the editor menu then showed the line's items.
- Obsidian gives an embedded PDF the same control, a button named "Edit this block" ([PDFs](https://obsidian.md/help/Linking+notes+and+files/PDFs), checked 2026-12-12).
- Obsidian draws a line that holds only an embed by replacing the whole line, its end included, while the cursor is off it, so a widget placed at the end of such a line is hidden (the person's earlier prototype).

## Decision

In Live Preview, a card is a CodeMirror widget decoration that replaces the link's line while the cursor is off it, given to the editor through `registerEditorExtension`.
The plugin never adds, moves or removes a node in the editor's DOM itself.

- The card has a button in its corner that puts the cursor at the end of the line, which shows the line's Markdown, as "Edit this block" does for an embedded PDF.
- A click or a tap anywhere else on the card opens the link.
- Reading view draws cards through a Markdown post-processor, whose output CodeMirror does not watch.

## Rejected alternatives

- **Adding the card to the editor's DOM after Obsidian renders the line**: this is what wrote text into the note in the prototype.
- **Keeping the line's Markdown visible and drawing the card below it**: the cursor reaches the line as any other, but every card shows its link twice, and a folder of bookmarks takes twice the height.
- **Letting the arrow keys stop on the card's line**: it does not reach the line by a tap, which the iPad needs.

## Consequences

- **Dependencies added**: `@codemirror/view` and `@codemirror/state`, which Obsidian supplies at run time; the plugin imports from them and bundles none of their code.
- **Risks**:
  - A later Obsidian release that draws link-only lines differently could hide a widget that replaces one, as it hides a widget at the end of a line that holds only an embed; this shows as cards missing in Live Preview while Reading view still shows them.
