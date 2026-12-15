# 0010. A card's title is the text Obsidian renders for the link

- Status: Proposed
- Date: 2026-12-15

## Context

[0008](0008-card-only-titled-links.md) makes a card's title the link's name as Markdown reads it, an image in it counting as no text, and the [phase plan](../plan/phase-01-cards.md) wants it the same in both views.
0008 leaves open whose reading that is, and this record settles it.
Reading view hands the plugin the link Obsidian has already rendered, while Live Preview draws a card in place of a line it has not rendered as a link, so the title there has to come from somewhere else.

- Obsidian reads a name with syntax CommonMark lacks, each with rules of its own, which a reading of the plugin's own would have to copy one by one and follow as Obsidian changes them (notes rendered in Reading view on the Mac, Obsidian 1.15.1, 2026-12-14 and 2026-12-15):
  - `==b==` is highlighted even inside a word, `== b ==` is not, and `===b===` shows "=b=";
  - `$h$` is math only with no space inside its dollars and no digit after the closing one, so `$5 and $6` is text.
- `MarkdownRenderer.render` is Obsidian's public API for rendering Markdown into an element ([`obsidian.d.ts`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L6081-L6090), checked 2026-12-15).
  - Given `[name](URL)`, it renders the link as Reading view does: the anchor's text matched Reading view's for a name holding an escape, emphasis, code, HTML, an entity and an image, and it read `a ==b== c` as "a b c" and `x &hellip; y` as "x … y" (calls run on the Mac, Obsidian 1.15.1, 2026-12-15).
  - The link's text is in the element, as it stays, when the call returns, for a name with no math, and for one with math once MathJax has loaded: Obsidian renders math in a post-processor that runs at once where MathJax has loaded and otherwise waits for it to load, so until then the link holds the TeX as written (the calls above, and Obsidian 1.15.1's `MarkdownRenderer.render` and math post-processor, read 2026-12-15).
  - `loadMathJax` is Obsidian's public API for loading MathJax ([`obsidian.d.ts`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L5709-L5714), checked 2026-12-15).
- In Reading view, a post-processor registered at the default order reads that same text in the link Obsidian rendered, a tag and a footnote included, and math once MathJax has loaded, for the same reason (a post-processor registered on the Mac, Obsidian 1.15.1, 2026-12-15).
- The libraries that read Obsidian's syntax are third-party reimplementations of it, such as `@moritzrs/micromark-extension-ofm` and `obsidian-markdown` (npm search, 2026-12-14), and `@mnaoumov/obsidian-markdown-parser`, which says it reproduces Reading view's HTML as measured against Obsidian 1.15.1; its repository was created in October 2026 and is kept by one person ([its README and repository](https://github.com/mnaoumov/obsidian-markdown-parser), checked 2026-12-15).

## Decision

In both views, the card's title is the text of the link as Obsidian's Reading view renders it.
Reading view takes it from the link it rendered; Live Preview renders `[name](URL)` through `MarkdownRenderer.render` and takes it from the link that gives.
In both views, a name holding math is read once MathJax has loaded.
The title is that text as it is, with nothing added for any one piece of syntax: math in the name is the text MathJax renders, and a name whose tag or footnote Obsidian moves out of the link gives the text left inside it, which may be empty.

## Rejected alternatives

- **A reading of the plugin's own, over the parser that decides link-only lines**: it would copy each rule of Obsidian's syntax, as the context shows, and drift from Reading view wherever a rule was missed or Obsidian changed one.
- **The name's plain text as CommonMark alone reads it**: it knows none of Obsidian's syntax, so the title would differ from the link Reading view renders, such as by keeping the `==` of `==b==` where Reading view shows a highlight.
- **A third-party library that copies Obsidian's syntax, such as `@mnaoumov/obsidian-markdown-parser`**: it follows Obsidian only as its maintainer measures each release again, cannot give the text MathJax renders, and adds a dependency, where Obsidian's own renderer is already at hand.
- **Rendering the name alone, without the link around it**: a name such as `1. foo` would render as a list, not as the link's text.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - Live Preview shows some names otherwise than Reading view, such as `[g $h$ i](URL)`, whose math it leaves as written, so a card there can be titled with text the line does not show in Live Preview; noticed by a card's title differing from its line's Markdown.
  - The title is not covered by the unit tests, which run without Obsidian, and is checked on the devices.
  - Another plugin's post-processor runs on the rendered link too, so one that changes a link's text changes the title, and one that acts on links, such as by fetching them, acts on each card's link whenever Live Preview renders its title; noticed by a title differing from Reading view's link, or by requests the plugin makes, with that plugin on.
  - Each name costs a render in Live Preview, 1 to 12 ms per call on the Mac, and 113 ms, awaited, for the one name holding math among them (the calls above); noticed by typing lagging, or a note opening slowly, on the iPad in a note with many cards.
