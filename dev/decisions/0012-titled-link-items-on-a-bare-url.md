# 0012. On a bare URL, the editor menu offers the titled link with or without the card marker, as the menu shown on a paste does

- Status: Proposed
- Date: 2026-12-16

## Context

Supersedes [0008](0008-card-only-titled-links.md).
0008 has the editor menu offer one item on a line that holds only a bare URL, which makes a card of it, adding the marker where the line is not in a folder chosen as [0002](0002-card-folders-chosen-in-settings.md) says.
A URL pasted on an empty line is offered two items in a menu shown on the paste, a titled link and a titled link with the card marker, the same in a chosen folder as elsewhere ([0011](0011-paste-menu-at-the-cursor.md), [phase 02](../plan/phase-02-paste-suggestions.md)).
0008's context and rejected alternatives still hold, and are not repeated here.

- The two menus offer the same items on a bare URL, so the same line is rewritten by one rule whichever menu it is picked from (a preference).
- With 0008's one item, a titled link without the marker outside a chosen folder, and a marked one in a chosen folder, each take a second pick, adding or removing the marker after the card is made.
- A titled link the first item leaves outside a chosen folder is not a card, so where its title could not be fetched, writing it again through an item offered on cards alone would take adding the marker first and removing it after.

## Decision

A link is shown as a card when the line holds only that link, written as `[name](URL)`, its name empty or not, followed by the comment `<!-- card -->` at the end of the line, or, in a folder chosen as 0002 says, with or without the marker.

- A bare URL is never a card, and neither is a link inside a sentence.
- On a line that holds only a bare URL, or a URL in angle brackets, the editor menu offers two items, a titled link and a titled link with the card marker, the same in a chosen folder as elsewhere, as the menu shown on a paste offers them.
  - Each rewrites the line as `[URL](URL)`, the URL as written and escaped as below being its name, so the line reads as its link where the plugin is absent.
  - The marker follows the item picked: the second ends the line with it, adding it where the line has none, and the first without it, removing one typed there.
  - Where the rewritten line would not be, by the rule that decides link-only lines, one titled link-only line to the same URL, a notice says so and the line is left as it was.
  - Each then writes the page's title as below, so the line holds a titled link whether or not the fetch succeeds.
- On a line that holds only a titled link, a card or not, the menu offers to write the page's title: it fetches the page and writes its title as the link's name, taking the first of `og:title` and `<title>` that is not empty, or, for a link that is not HTML, the file name at the end of the URL's path, decoded, with its runs of whitespace, line breaks included, collapsed to one space and escaped as Markdown and Obsidian's own inline syntax need for the name to read as that title.
  - It is written only where the line still holds the same link when the fetch returns, and the line to be written is, by the rule that decides link-only lines, one titled link-only line to the same URL whose name reads as the title; otherwise, and where the fetch fails or gives no title, a notice says so and the line is left as it was.
- On a line that holds only a titled link, the menu adds or removes the marker, and changes nothing else in the line.
- What the plugin fetches about the page is never written into the note, except the title the user asks a menu to write, which they see and can edit as any other text.
- The card's title is the text of the link as Obsidian's Reading view renders it, as [0010](0010-title-from-obsidian-rendering.md) settles; where that is empty, the card has none and shows its URL, as [0007](0007-draw-a-card-whatever-the-fetch-returns.md) has a link the plugin draws always drawn as a card.

## Rejected alternatives

- **Keeping 0008's one item on a bare URL**: the menu shown on a paste would rewrite the same line by another rule, and the second pick above would stay.
- **One item whose marker follows the folder, in both menus**: outside a chosen folder it could not write a titled link without the marker, and in a chosen folder it could not write a marked line, whose card takes the form set for marked lines rather than the folder's ([phase 01, R003](../plan/phase-01-cards.md#requirements--constraints)).
- **Two items outside a chosen folder, and the item without the marker alone in one**: the marker sets a card's form in a chosen folder too ([phase 01, R003](../plan/phase-01-cards.md#requirements--constraints)), so a marked line there is a choice of its own.
- **Writing the page's title offered on cards alone, as 0008 has it**: the retry above would take two more picks.

## Consequences

- **Dependencies added**: none.
- **Risks**: 0008's risks still hold, and are not repeated here, except that, where writing the page's title fails, the line made from a bare URL is left titled with its URL until the title is written again, shown as a card only where it is marked or in a chosen folder, and as a plain link elsewhere.
