# 0008. Only a titled link is drawn as a card, and the editor menu writes the page's title as its name

- Status: Superseded by [0012](0012-titled-link-items-on-a-bare-url.md)
- Date: 2026-12-13

## Context

Supersedes [0001](0001-mark-cards-with-a-trailing-comment.md).
0001 drew a bare URL as a card too, so a card took its title from the link's name where the line gave one and from the page otherwise.
A card is now drawn only for a titled link, `[name](URL)`, so its title is always the link's name, and the editor menu writes that name from the page.
The same holds in a folder chosen as [0002](0002-card-folders-chosen-in-settings.md) says: a bare URL there stays a plain link until the menu makes it a titled link.
0001's context and rejected alternatives still hold, and are not repeated here.

- Bookmarks, in the folders chosen for cards too, are kept as titled links (a preference).

## Decision

A link is shown as a card when the line holds only that link, written as `[name](URL)`, its name empty or not, followed by the comment `<!-- card -->` at the end of the line, or, in a folder chosen as 0002 says, with or without the marker.

- A bare URL is never a card, and neither is a link inside a sentence.
- On a line that holds only a bare URL, or a URL in angle brackets, the editor menu offers to make it a card.
  - It rewrites the line as `[URL](URL)`, the URL as written and escaped as below being its name, so the line reads as its link where the plugin is absent, and adds the marker where the line is not in a chosen folder and has none; where the rewritten line would not be, by the rule that decides link-only lines, one titled link-only line to the same URL, a notice says so and the line is left as it was.
  - It then writes the page's title as below, so the line is a card whether or not the fetch succeeds.
- On a line drawn as a card, the menu offers to write the page's title: it fetches the page and writes its title as the link's name, taking the first of `og:title` and `<title>` that is not empty, or, for a link that is not HTML, the file name at the end of the URL's path, decoded, with its runs of whitespace, line breaks included, collapsed to one space and escaped as Markdown and Obsidian's own inline syntax need for the name to read as that title.
  - It is written only where the line still holds the same link when the fetch returns, and the line to be written is, by the rule that decides link-only lines, one titled link-only line to the same URL whose name reads as the title; otherwise, and where the fetch fails or gives no title, a notice says so and the line is left as it was.
- On a line that holds only a titled link, the menu adds or removes the marker, and changes nothing else in the line.
- What the plugin fetches about the page is never written into the note, except the title the user asks the menu to write, which they see and can edit as any other text.
- The card's title is the link's name as Markdown reads it, an image in it counting as no text; where that is empty, the card has none and shows its URL, as [0007](0007-draw-a-card-whatever-the-fetch-returns.md) has a link the plugin draws always drawn as a card.

## Rejected alternatives

- **Drawing a bare URL as a card too, as 0001 did**: its card would take its title from whatever each fetch returns, where a title written once into the line, which the user sees and can edit, is preferred (a preference).
- **Writing `[](URL)` when making a card of a bare URL**: the line shows nothing where the plugin is absent, so the note no longer reads without it.
- **Writing `[🔗](URL)` when making a card of a bare URL**: where the plugin is absent, the line shows a link whose destination cannot be read, and keeping 🔗 off the card's title would take a rule of its own; `[URL](URL)` shows the URL twice on a card whose title is not yet written, which the item that writes the page's title mends.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - A line holding anything besides the link and the marker, such as a list bullet, is not drawn as a card; this shows as a plain link.
  - A bare URL with the marker typed by hand stays a plain link; this shows as a plain link where a card was meant.
  - Writing the page's title needs the page, so it fails offline or on a site that cannot be fetched; this shows as the notice, with a card made from a bare URL left titled with its URL until the title is written again.
  - YouTube answers an iPad with a page whose `<title>` is the generic "YouTube" while its `og:title`, in its `<body>`, gives the video's title (requests with curl giving an iPad's and the Mac app's user agents, 2026-12-13), which `og:title`, taken first wherever it sits in the page, answers; a site whose page for a mobile device gives a generic title and no `og:title` has that title written into the note when the menu writes the title on the iPad or iPhone, where it shows in the line and the user can edit it.
  - That the iPad and the iPhone hide an HTML comment where no card is drawn is not checked; its failure shows as `<!-- card -->` beside the link there.
