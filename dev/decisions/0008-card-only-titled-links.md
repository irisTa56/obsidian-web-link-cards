# 0008. Only a titled link is drawn as a card, and marking a bare URL writes the page's title

- Status: Proposed
- Date: 2026-12-13

## Context

Supersedes [0001](0001-mark-cards-with-a-trailing-comment.md).
0001 drew a bare URL as a card too, so a card took its title from the link's name where the line gave one and from the page otherwise, and needed a stand-in where the page gave none.
A card is now drawn only for a titled link, so its title is always the link's name, and the editor menu writes that name when it makes a card of a bare URL.
The same holds in a folder chosen as [0002](0002-card-folders-chosen-in-settings.md) says: a bare URL there stays a plain link until the menu writes its title.
0001's context and rejected alternatives still hold, and are not repeated here.

- Bookmarks, in the folders chosen for cards too, are kept as titled links (a preference).

## Decision

A link is shown as a card when the line holds only that link, written as `[name](URL)` with a name that reads as text, followed by the comment `<!-- card -->` at the end of the line.

- A bare URL is never a card, and neither is a link inside a sentence.
- On a line that holds only a bare URL, the editor menu offers to make it a card: it fetches the page and writes the link as `[title](URL)`, taking the title from `og:title` and then `<title>`, or, for a link that is not HTML, the file name at the end of the URL's path, decoded, with its runs of whitespace, line breaks included, collapsed to one space and escaped as Markdown and Obsidian's own inline syntax need for the name to read as that title, and adds the marker where the line is not in a chosen folder and has none.
  - It is written only where the line still holds the same bare URL when the fetch returns, and the line to be written is, by the rule that decides link-only lines, one titled link-only line to the same URL whose name reads as the title; otherwise, and where the fetch fails or gives no title, a notice says so and the line is left as it was.
- On a line that holds only a titled link, the menu adds or removes the marker, and changes nothing else in the line.
- What the plugin fetches about the page is never written into the note, except the title written when a bare URL is made a card, which the user sees and can edit as any other text.
- The card's title is the link's name as Markdown reads it.

## Rejected alternatives

- **Drawing a bare URL as a card too, as 0001 did**: a card would take its title from the page, with a stand-in where the page gives none or cannot be fetched, while bookmarks are titled links already.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - A line holding anything besides the link and the marker, such as a list bullet, is not drawn as a card; this shows as a plain link.
  - A bare URL with the marker typed by hand stays a plain link; this shows as a plain link where a card was meant.
  - Making a card of a bare URL needs the page, so it fails offline or on a site that cannot be fetched; this shows as the notice.
  - A site that answers a mobile device with a more generic page gives a generic title, which is written into the note when a bare URL is made a card on the iPad or iPhone; this shows as that title in the line, where the user can edit it.
  - That the iPad and the iPhone hide an HTML comment where no card is drawn is not checked; its failure shows as `<!-- card -->` beside the link there.
