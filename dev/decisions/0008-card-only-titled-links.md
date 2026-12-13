# 0008. Only a titled link is drawn as a card, and marking a bare URL writes the page's title

- Status: Proposed
- Date: 2026-12-13

## Context

Supersedes [0001](0001-mark-cards-with-a-trailing-comment.md).
0001 drew a bare URL as a card too, so a card took its title from the link's name where the line gave one and from the page otherwise, and needed a stand-in where the page gave none.
A card is now drawn only for a titled link, so its title is always the link's name, and the editor menu writes that name when it marks a bare URL.
0001's context and rejected alternatives still hold, and are not repeated here.

- Bookmarks, in the folders chosen for cards too, are kept as titled links (a preference).

## Decision

A link is shown as a card when the line holds only that link, written as `[name](URL)` with a name, followed by the comment `<!-- card -->` at the end of the line.

- A bare URL is never a card, and neither is a link inside a sentence.
- Marking a line from the editor menu adds the marker; on a line that holds only a bare URL, it first fetches the page and writes the link as `[title](URL)`, taking the title from `og:title` and then `<title>`, or, for a link that is not HTML, the file name at the end of the URL's path, decoded; where the fetch fails or gives no title, a notice says so and the line is left as it was.
- Removing the marker removes it and the space before it, and changes nothing else in the line.
- What the plugin fetches about the page is never written into the note, except the title written when a bare URL is marked, which the user sees and can edit as any other text.
- The card's title is the link's name.

## Rejected alternatives

- **Drawing a bare URL as a card too, as 0001 did**: a card would take its title from the page, with a stand-in where the page gives none or cannot be fetched, while bookmarks are titled links already.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - A line holding anything besides the link and the marker, such as a list bullet, is not drawn as a card; this shows as a plain link.
  - A bare URL with the marker typed by hand stays a plain link; this shows as a plain link where a card was meant.
  - Marking a bare URL needs the page, so it fails offline or on a site that cannot be fetched; this shows as the notice.
  - That the iPad and the iPhone hide an HTML comment where no card is drawn is not checked; its failure shows as `<!-- card -->` beside the link there.
