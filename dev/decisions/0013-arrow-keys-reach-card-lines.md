# 0013. In Live Preview, the arrow keys reach a card's line, and the card stays drawn below the line's Markdown while the cursor is on it

- Status: Accepted
- Date: 2026-12-17

## Context

Supersedes [0006](0006-draw-cards-through-decorations.md).
Under 0006, a card replaces its link's whole line while the cursor is off the line and gives way to the line's Markdown while the cursor is on it, and the arrow keys move past a card's line, reaching it only on a note's first line, so the card's corner button is the way to the line.
0006's context still holds, and is not repeated here.
Of its rejected alternatives, letting the arrow keys stop on the card's line is taken up here, the in-line widget is weighed again below, and the others still hold.
Its rejection of keeping the line's Markdown visible with the card drawn below it, since every card would show its link twice, still holds for the lines the selection does not touch, which the card goes on replacing; on a line the selection touches, the line's Markdown shows either way, and only whether the card stays drawn below it is decided here.

- In Live Preview, Obsidian shows the Markdown of a line the cursor is on, such as a heading's, and the arrow keys move the cursor onto such a line (Obsidian on the Mac, checked 2026-12-17).
- A line that holds only an embed, written as `![name](URL)` to a video, is reached by the arrow keys, and while the cursor is on it Obsidian shows the line's Markdown and keeps the embed drawn below it (Obsidian on the Mac, checked 2026-12-17).
- A build that drew a card as a block widget after a marked `[name](URL)` line while the selection touched it, the editor having focus, showed the line's Markdown with the card directly below it, and the card alone again once the cursor left the line (a probe build run on the Mac, 2026-12-17).
- A build that added its own handling of the arrow keys, ahead of Obsidian's, moved the cursor onto a whole-line card's line with up and down from the lines beside it, with right at the end of the line above and with left at the start of the line below, and extended the selection onto it with Shift; down from that line then moved past the card below to the next line (a probe build run on the Mac, 2026-12-17).
- A card the cursor turns into its Markdown changes the note's height by the card's height less the line's Markdown's, and one kept below the Markdown changes it by the Markdown's height alone, so moving through a folder of bookmarks with the arrow keys shifts the lines below by a line's Markdown at each card rather than by nearly a card (as the layout gives it, not measured).
- Cards behave on the keys as Obsidian's own drawing of a line does (a preference).

## Decision

In Live Preview, a card for a line of the note being edited is drawn through CodeMirror decorations provided from a state field given to the editor through `registerEditorExtension`, since decorations a view plugin computes may not introduce block widgets ([CodeMirror reference, `EditorView.decorations`](https://codemirror.net/docs/ref/#view.EditorView%5Edecorations), checked 2026-12-13).
The plugin never adds, moves or removes a node in the editor's lines itself.

- While the editor has focus and the selection touches the line, the line shows its Markdown and the card is drawn below it; otherwise the card replaces the whole line.
- The arrow keys move the cursor onto a card's line as onto any other line, up and down from the lines beside it and left and right across a line's end, and with Shift extend the selection onto it the same way.
- A card replacing its line has a button in its corner that puts the cursor at the end of the line, which shows the line's Markdown, so a device without those keys reaches the line too; a card drawn below its line's Markdown has none, since the cursor is already on the line.
- On a card whose fetch failed, a tap or a click on its broken-link icon shows the failure's reason instead of opening the link.
- A click or a tap anywhere else on the card opens the link.

Reading view draws cards through a Markdown post-processor, whose output CodeMirror does not watch, and Obsidian applies the same post-processor to embedded notes and hover previews, so cards show there too; it pairs the links of the section Obsidian gives it with the rendered links in order, replacing them only where the counts and every pair's URLs agree, and where Obsidian gives no section, it leaves the links as Obsidian shows them.
These cards have no corner button, since no line of the note being edited is theirs; a tap opens the link, except on a failed card's broken-link icon.

A right-click on any card opens no menu, so that no menu's items act on another line, and a card is handled alike wherever it is drawn.

## Rejected alternatives

- **Keeping 0006's keys, which move past a card's line**: a card's line is then the one line of a note the keys do not reach, unlike a heading's or an embed's, and editing it from the keyboard takes pointing at the corner button.
- **Letting the keys reach the line, with the card giving way to the Markdown as under 0006**: moving through a folder of bookmarks with the arrow keys shrinks and regrows each card in turn, shifting the lines below by a card's height less the line's Markdown's each time, where Obsidian keeps an embed drawn below its line.
- **Replacing only the link and the marker with a widget inside the line, which stays an ordinary editor line**: the keys reached such a line with no handling of the plugin's in 0006's probe, but the card then leaves a strip beside it to tap for the cursor, which adds a second place to choose between on every card line, where a card the line's full width leaves only the card (a preference).
- **Drawing the card below only the line the selection's head is on, replacing the other lines the selection touches**: Select all would change the note's height by one line's Markdown alone, but the lines inside the selection would stay cards, so the selection would cover Markdown the note does not show, where the plugin already shows the Markdown of every line the selection touches.

## Consequences

- **Dependencies added**: none; the plugin goes on importing from `@codemirror/view` and `@codemirror/state`, which Obsidian supplies at run time, and bundles none of their code.
- **Risks**:
  - A later Obsidian release that draws link-only lines differently could hide a widget that replaces one, or a card drawn below one, as it hides a widget at the end of a line that holds only an embed; this shows as cards missing in Live Preview while Reading view still shows them.
  - CodeMirror moved the cursor past a widget that replaces a whole line in 0006's probe, so the keys reach a line such a card replaces only through handling the plugin adds; a key that Obsidian or another plugin binds to the same motion ahead of the plugin's would still move past it, which shows as that key skipping a card's line.
  - Other keys that move the cursor across lines, such as moving by a word or a page, are not covered, so they may still move past a card's line.
  - A selection that touches several card lines, such as Select all or a long selection extended with Shift, shows each of them as its Markdown with the card below, so those links show twice and take the height of both while the selection lasts; this shows as tall, doubled cards under such a selection.
  - A later Obsidian release that opens the editor menu before a card's own handler runs would open it on a right-click on a card; this shows as a menu opening there.
  - A context in which Obsidian gives the post-processor no section shows its marked links as plain links; this shows in that context on either device.
