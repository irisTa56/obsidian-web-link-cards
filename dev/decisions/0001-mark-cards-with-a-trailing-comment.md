# 0001. A trailing `<!-- card -->` comment marks a link as a card

- Status: Accepted
- Date: 2026-12-12

## Context

The person wants a few chosen links in a note shown as cards, and every other link left as a link.
They want to switch a link between the two on a Mac, an iPad and an iPhone, and their notes to stay readable where the plugin is not installed.

- Obsidian has comments of its own, `%%…%%`, which only Obsidian hides; its help points to an HTML comment, `<!-- … -->`, to hide text in other apps as well ([Basic formatting syntax, "Comments"](https://obsidian.md/help/syntax), checked 2026-12-12).
- Obsidian on the Mac treats both forms as comments, in Live Preview and in Reading view (checked 2026-12-12).
- [Glance](https://github.com/mariomile/obsidian-glance) sizes a card with an Obsidian comment, `%%glance:compact%%`, but cards every link that stands alone on a line, marked or not, and neither its README nor its settings offer a way to leave one out ([README](https://github.com/mariomile/obsidian-glance/blob/391cb21/README.md#L25-L27), [`src/settings.ts`](https://github.com/mariomile/obsidian-glance/blob/391cb21/src/settings.ts), checked 2026-12-11).
  - It also takes the page's title before the link's name, which it falls back to only when the page gives none ([`src/metadata.ts`](https://github.com/mariomile/obsidian-glance/blob/391cb21/src/metadata.ts#L127), checked 2026-12-11).
- A card whose content is written into the note keeps whatever the fetch returned.
  - Auto Card Link writes a card as a `cardlink` code block holding the fetched title, description and image ([README](https://github.com/nekoshita/obsidian-auto-card-link/blob/main/README.md), checked 2026-12-12).
  - On iOS, Auto Card Link wrote a YouTube card with the generic title "YouTube", a generic description and no image, where macOS fetched the full card, and the incomplete card stayed in the note ([issue #69](https://github.com/nekoshita/obsidian-auto-card-link/issues/69), checked 2026-12-11).

## Decision

A link is shown as a card when the line holds only that link, as a bare URL or as `[name](URL)`, followed by the comment `<!-- card -->` at the end of the line.

- A link inside a sentence is never a card.
- Switching a card on or off adds or removes the marker and changes nothing else in the line.
- What the plugin fetches about the page is never written into the note.
  The one exception is a titled link the person asks for, `[title](URL)`, whose name is the page's title written once as the link's text, where the person sees it and can edit it as any text of their own.
- The card's title is the link's name where the line gives one, and otherwise the page's title.
  - So a bookmark can be given a name of the person's own, and that name shows as the link's text where the plugin is absent.

## Rejected alternatives

- **Card every link-only line by default, with or without a marker to leave one out**: Glance cards every such line with no way to leave one out, and the person turned it down because most of the links alone on a line in their notes are not meant as cards (a preference).
- **A code block holding the card**: the note no longer reads as a link without the plugin, and the fetched content is fixed in the note.
- **A callout around the link that holds the fetched title, description and image**: the fetched content is fixed in the note, as Auto Card Link's code blocks fix it, with the iOS failure above, and switching it on or off rewrites the lines around the link rather than a few characters.
- **An Obsidian comment, `%%card%%`**: other apps, which do not know the syntax, show it as text beside the link, where an HTML comment is hidden; the person prefers standard Markdown (a preference).
- **`<!-- card:name -->` to name a card**: comments do not show in Reading view, so the name would vanish where the plugin is absent, and the text after `card:` would collide with later options, such as one that picks a card's size.
- **Prefer the page's title over the link's name, as Glance does**: a name the person wrote would be overridden by one they did not choose.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - A line the person meant as a card is not drawn as one when it holds anything besides the link and the marker, such as a list bullet; this shows as a plain link.
  - That the iPad and the iPhone hide an HTML comment is not checked; its failure shows as `<!-- card -->` beside the link there wherever no card is drawn.
