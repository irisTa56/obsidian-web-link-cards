# Phase 01: Cards for marked links and bookmark folders

- Status: Closed 2026-12-15
- Roadmap: [Cards for marked links and bookmark folders](../ROADMAP.md#phases)

## Goal

On a Mac and an iPad, a titled link-only line marked with `<!-- card -->`, and every titled link-only line in a folder chosen in the settings, shows as a card in Live Preview and Reading view, and opens the link in the browser when tapped.
The user turns a line into a card and back from the editor, and a measurement over a collection of real bookmarks shows whether an external favicon service is worth offering.

## Requirements & Constraints

- **R001**: A line that holds only a link written as `[name](URL)`, a titled link whose name may be empty, followed by `<!-- card -->`, shows as a card in Live Preview while the cursor is off the line, and in Reading view ([0008](../decisions/0008-card-only-titled-links.md), [0006](../decisions/0006-draw-cards-through-decorations.md)).
  - Obsidian applies the post-processor that draws Reading view to a note embedded in another and to a hover preview as well, so cards show there too, and keeping them out would take code of its own.
  - A bare URL is never drawn as a card; the editor menu turns one into a titled link when it makes a card of it (R007).
  - Only an `http` or `https` URL makes a link; a link to a note in the vault, `obsidian://`, `mailto:` or `file:` shows as Obsidian shows it.
  - A link-only line holds the link and, at most, the marker, with nothing before the link, and stands in a paragraph at the note's top level; the plugin decides this by parsing the note's source, the same way in both views.
    - A line Markdown puts in a block other than a top-level paragraph is not one, such as:
      - a list item, including a line that continues it with no blank line;
      - a quote or callout, including a line that continues it with no blank line;
      - a heading, including a line that a `---` or `===` below it makes one;
      - a table;
      - a code block.
    - Neither is a line in the frontmatter, a comment or a math block.
    - Obsidian draws these as Markdown does: it draws link-only lines that follow one another with no blank line as one paragraph holding their links, a line continuing a list item inside that item, one continuing a quote inside the quote, and one above `---` as a heading, in Reading view, and its editor marks the last two as a quote and a heading too (a probe build run on the Mac, 2026-12-13).
  - Source mode shows every line as written.
  - In Reading view, the post-processor pairs the links of the section Obsidian gives it, in the order the source holds them, with the rendered links in the order they appear, and replaces each rendered link whose source line is one R001 or R002 makes a card.
    - Only `http` and `https` links are paired, on either side, bare URLs and `<URL>` links included, since Reading view renders them as links too.
    - Where the two counts differ, or a pair's URLs differ, no link in that section is replaced.
    - Where Obsidian gives no section, which its API allows ([`getSectionInfo`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L5917-L5923), checked 2026-12-13), no line can be told, so the links show as Obsidian shows them.
  - Among the lines that show as Obsidian shows them without the plugin are:
    - a bare URL;
    - a link inside a sentence;
    - a list item;
    - a quote or callout line;
    - a line inside a code block;
    - a link-only line without the marker outside the chosen folders;
    - an `![](URL)` embed.
- **R002**: In a note under a folder chosen in the settings, every titled link-only line shows as a card, with or without the marker ([0002](../decisions/0002-card-folders-chosen-in-settings.md)).
  - Where a note is embedded in another or shown in a hover preview, the folder of the note the lines belong to decides, not that of the note showing it.
- **R003**: A card takes one of two forms, chosen in the settings separately for marked lines and for the chosen folders' unmarked lines.
  - The list form shows the page's icon on the left, then the title and the URL, with no description and no image.
  - The full form extends the list form: the same icon, title and URL, the description below them, and the page's image on the right of both.
  - Both show the URL as written, not only its host, cut at its end to fit one line.
  - Marked lines default to the full form, and the chosen folders to the list form.
  - A marked line takes the marked lines' form wherever it is, in a chosen folder too.
- **R004**: The card's title is the text of the link as Obsidian's Reading view renders it, the same in both views; where that is empty, the card has no title ([0008](../decisions/0008-card-only-titled-links.md), [0010](../decisions/0010-title-from-obsidian-rendering.md)).
- **R005**: A click or a tap on a card opens the link in the system's default browser, except on two controls: in Live Preview, the card's corner button, a small translucent square holding a code icon, which puts the cursor on the card's line and so shows its Markdown, and, on a card whose fetch failed, its broken-link icon, which shows the reason as R011 says ([0006](../decisions/0006-draw-cards-through-decorations.md)).
  - A click that ends selecting the card's text opens nothing, so the text can be copied.
  - On the Mac, a right-click on any card opens no menu, since the editor menu it opens on a card in Live Preview acts on the cursor's line rather than the card's, and a card is handled alike wherever it is drawn; the card's line is reached through its corner button.
  - On the iPad, a single tap on a card opens the link: a plugin drawing cards the same way needed two or three taps there until it stopped updating the editor between a touch's end and the click iOS sends after it, which the update swallowed ([Link Card Preview, issue #4](https://github.com/groundfic/link-card-preview/issues/4) and [its fix](https://github.com/groundfic/link-card-preview/blob/7175f4c/main.js#L1490-L1501), checked 2026-12-13).
  - The corner button is for cards of the note being edited; a card in Reading view, an embedded note or a hover preview has none, and a tap on it opens the link, except on a failed card's broken-link icon.
- **R006**: The page's icon is the largest the page declares, among `<link rel="icon">` and `apple-touch-icon`, and `/favicon.ico` where it declares none; where none of these yields an image, both forms show a generic link icon in its place.
  - Relative image and icon URLs resolve against the page's `<base href>` where it gives one; otherwise they are tried against the URL as written, and where that does not load, against the page's canonical link or `og:url` where either is absolute and on another host, since `requestUrl` does not say where a redirect landed ([`RequestUrlResponse`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L7944-L7975), checked 2026-12-13).
  - `/favicon.ico` is tried against the URL as written and then against that canonical address, never against `<base href>`, since a browser resolves it against the page's own URL ([HTML, `rel=icon`](https://html.spec.whatwg.org/multipage/links.html#rel-icon), checked 2026-12-15).
- **R007**: The editor menu offers these items on the cursor's line where it holds only a link, bare or titled, as R001 has it otherwise ([0005](../decisions/0005-toggle-from-the-editor-menu.md)):
  - Making a card of a bare URL: on a line that holds only a bare URL, or a URL in angle brackets, the item [0008](../decisions/0008-card-only-titled-links.md) sets out, which rewrites the line as 0008 says and then writes the page's title as the next item does.
  - Writing the page's title: on a line R001 or R002 makes a card, the item 0008 sets out, which writes the page's title as the link's name, escaped, and only where the line to be written still reads as that link; the rule that decides link-only lines is R001's, and the name is read as R004 reads it.
    - Its fetch neither waits out nor records a remembered failure (R009), and where it succeeds, it replaces what the cache holds for the link, as fetching again does.
  - Adding and removing the marker: on a line that holds only a titled link, an item that adds a space and `<!-- card -->` at the line's end where it has no marker, and one that removes the marker and the space before it where it has one.
    - Both leave the rest of the line as it was.
    - Both depend on the marker only, not on the folders, so in a chosen folder they switch the line between the two forms R003 gives.
  - Fetching again: on a line R001 or R002 makes a card, an item that fetches the card again, whether or not its last fetch succeeded, without waiting out a remembered failure; where that fetch fails, a notice gives the reason, whatever the cache holds.
- **R008**: A card's content is fetched as [0007](../decisions/0007-draw-a-card-whatever-the-fetch-returns.md) sets out, from the linked page through `requestUrl`, with no metadata service; the image and icon URLs the page names are loaded by the card as images ([0004](../decisions/0004-cache-in-per-device-indexeddb.md)).
  - A `HEAD` request comes first, and only a successful `HEAD` whose `Content-Type` is not HTML, meaning neither `text/html` nor `application/xhtml+xml`, ends the fetch without a body; whatever else it meets, an HTML type, an HTTP error with any type, no `Content-Type`, a timeout or a failed connection, a `GET` follows.
  - The whole page is read, with no limit on its size, and its Open Graph tags, icon links and `<base href>` are read wherever they sit in it, and its `<title>` from the `<head>`, or from the `<body>` where the `<head>` gives none, never one inside an `<svg>`, since YouTube's page for an iPad closes its `<head>` after a generic `<title>` and gives the video's Open Graph tags in its `<body>` (requests with curl giving an iPad's user agent, 2026-12-13).
  - The card's description is the page's `og:description`, or its `<meta name="description">` where that is absent or empty, as each of the eight card or preview plugins read that takes a description does ([Auto Card Link](https://github.com/nekoshita/obsidian-auto-card-link/blob/b2f2ed6/src/link_metadata_parser.ts#L55-L60), [Link Card Preview](https://github.com/groundfic/link-card-preview/blob/7175f4c/main.js#L640-L642), checked 2026-12-13).
  - The card's image is the page's `og:image` alone, starting from the fewest rules; a fallback to `twitter:image`, which four of the seven plugins read that take an image add, is left to be added once cards show pages that give only that tag.
  - The page is decoded by the character set its `Content-Type` names, and otherwise the one its `<meta>` names, and otherwise as UTF-8, since a Japanese page read as UTF-8 shows its title garbled ([Auto Card Link, issue #23](https://github.com/nekoshita/obsidian-auto-card-link/issues/23), checked 2026-12-13).
  - What a page gives is drawn as text only, never as HTML or Markdown, and an image or icon URL is loaded only where it is `http`, `https` or a `data:` image, since a desktop plugin runs with Node's access to the machine and other schemes such as `file:` reach it.
  - A request that takes longer than 10 seconds counts as failed; the limit applies to the `HEAD` and the `GET` each, and counts from when the request is sent, not while it waits behind other cards' fetches.
- **R009**: What is fetched is cached per device in IndexedDB and drawn from there ([0004](../decisions/0004-cache-in-per-device-indexeddb.md)).
  - An entry is keyed by its URL without the fragment and without tracking parameters such as `utm_*`, keeping the parameters that pick the content.
  - An entry older than seven days is refetched in the background while the card shows the cached one.
  - A failed fetch is remembered for 15 minutes and never replaces an earlier success.
    - A fetch that fails while the device reports no network connection is remembered for the session alone and only until the device reports one, since an offline failure says nothing of the site; from then on, the cards on screen and any card drawn later fetch the link again.
  - These rules apply whenever a card is drawn, a card drawn again in the same session included.
  - At most 2,000 entries are kept, dropping the least recently used.
  - The settings have a button that clears the cache on that device.
- **R010**: A link whose `Content-Type` is not HTML shows as a card with an icon for its kind, such as a document for a PDF, an image, a video, or a file for the rest, taken from Obsidian's built-in icons ([`setIcon`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L8245-L8248)).
  - It shows the URL as written, and no description or image, in either form.
- **R011**: A link the plugin draws is always drawn as a card, and what a card lacks is filled the same way in both forms ([0007](../decisions/0007-draw-a-card-whatever-the-fetch-returns.md)).
  - Where the page cannot be fetched or read, or its first fetch has not finished, the card shows the link's name, if any, and its URL, with no description or image.
  - Its icon is a loading icon while the first fetch runs, and a broken-link icon once it has failed, which shows a notice giving the reason, such as a timeout or the HTTP status, when tapped or clicked on any device (R005).
  - Where it gives no description, the full form shows none below the list part, and where it gives no image, or names one that does not load, none on the right.
  - Where it gives no icon, both forms show the generic link icon, as R006 says.
- **R012**: Whether to offer an external favicon service is decided by measuring for how many hosts of a collection of real bookmarks the plugin fails to get an icon from the page directly, and how many of those Google's s2 service would have answered; none is offered ([0009](../decisions/0009-no-external-favicon-service.md)).
  - The measurement runs from a development build of the plugin on the Mac, fetching each page through `requestUrl` and loading its icons as images, as the cards do, on a list of the collection's URLs put in the vault, since a script outside Obsidian would present a different client to the sites.
  - The measurement's code is left out of the plugin's own build, so the plugin never contacts s2.
  - Each failure is recorded with its reason, such as DNS, a timeout, HTTP 403, 429 or 503, a bot challenge, or an icon that does not load as an image.
  - Only the failed hosts approved after the list of them is read are sent to s2.
  - The decision, with the shares behind it, is recorded in an ADR, which gives shares only, not the hosts or their counts, and says they were measured on the Mac.
- **R013**: The README says which hosts the plugin contacts and why, as Obsidian's developer policies ask of a listed plugin ([0007](../decisions/0007-draw-a-card-whatever-the-fetch-returns.md)), and how to open the editor menu on mobile ([0005](../decisions/0005-toggle-from-the-editor-menu.md)).
- **R014**: The plugin runs on desktop and mobile, so it calls no Node or Electron API.
- **R015**: `mise run pre-commit` and CI type-check, lint, check the formatting of and run the unit tests over the plugin's code, besides the checks they already run; each of these CI jobs is a required check of the main branch's ruleset, and both pass on the phase's last commit.

### Out of scope

- Offering choices when a URL is pasted: the roadmap's Paste suggestions phase.
- A list item holding only a link, such as `- URL`, as a card.
- A marker that carries options, such as one that picks a single card's form.
- Fetching as a crawler, and storing images to show them offline ([0007](../decisions/0007-draw-a-card-whatever-the-fetch-returns.md), [0004](../decisions/0004-cache-in-per-device-indexeddb.md)).
- Checking on the iPhone beyond what the probes covered: the phase is checked on the Mac and the iPad.
- Publishing a release or submitting the plugin to Obsidian's community directory.

## Assumptions & Risks

- **A001**: On the iPad and the iPhone, the editor menu opens through the toolbar command "Show context menu under cursor" and shows an item a plugin adds. Source: a probe build run on 2026-12-11 ([0005](../decisions/0005-toggle-from-the-editor-menu.md)).
  - Risk: a later Obsidian release drops plugin items from the mobile menu, noticed by the items missing there.
- **A002**: A plugin's IndexedDB database survives Obsidian being closed and reopened on the Mac and the iPad. Source: a probe build run on 2026-12-12.
  - Risk: the system evicts it under storage pressure, noticed by cards showing without their page's content for a moment on a note they showed before.
- **A003**: `requestUrl` follows a redirect and hands back the page it lands on, on the Mac and the iPad. Source: a probe build run on a 301 and a 303, 2026-12-12.
  - Risk: a redirect it does not follow shows that link as a card without its page's content.
- **A004**: `requestUrl` takes no timeout, so the 10-second limit is the plugin's own ([`RequestUrlParam`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L7893), checked 2026-12-11).
  - Risk: a request past the limit keeps running in the background until Obsidian ends it, so a `GET` of a large file from a site that refuses or stalls on `HEAD` is repeated whole each time the 15-minute failure memory lapses while the link is on screen; noticed by the iPad slowing or using data on a note with such a link.
- **A005**: A widget that replaces a link-only line shows in Live Preview on the Mac and the iPad. Source: a probe build run on 2026-12-12 on a note holding a marked bare URL and a marked `[name](URL)` ([0006](../decisions/0006-draw-cards-through-decorations.md)).
  - Risk: a later Obsidian release changes how it draws link-only lines, noticed by marked lines showing as plain links or blank in Live Preview; a widget replacing only a `[name](URL)` drew blank until its decorations took the highest precedence (a probe build run on the Mac, 2026-12-13).
- **A006**: The cursor cannot be put on a line drawn as a card by a tap, nor by the keys except on a note's first line, and the card's corner button that moves it there makes the line's editor-menu items reachable on the iPad. Source: a probe build run on 2026-12-12 ([0006](../decisions/0006-draw-cards-through-decorations.md)).
  - Risk: none to the plan while the button works; without it, a card's menu items cannot be reached.
- **A007**: `requestUrl` sends a `HEAD` request and hands back its status and `Content-Type` with no body, on the Mac and the iPad. Source: a probe build run on two PDF links and an HTML page, 2026-12-13.
  - Risk: a later Obsidian release reads a body for `HEAD` or drops the method, noticed by the fetcher's unit tests passing while a link to a large PDF shows slowly on the iPad.
- **A008**: On the Mac, a right-click on a card opens the editor menu for the cursor's line, not the card's, and a handler on the card that stops the event keeps that menu from opening. Source: probe builds run on the Mac, 2026-12-13.
  - Risk: a later Obsidian release opens the menu before the card's handler runs, noticed by a right-click on a card opening a menu.
- **A009**: A post-processor can read a line's `<!-- card -->` from the note's source through the section it is given, though Reading view does not render comments.
  - On the Mac and the iPad, it was given a section in Reading view and in a note embedded in another in either view. Source: probe builds run on 2026-12-12 and 2026-12-13 ([0006](../decisions/0006-draw-cards-through-decorations.md)).
  - On the Mac, it was also given one in a hover preview. Source: a probe build run on 2026-12-13.
  - In an embedded note and a hover preview, the path it is given (`sourcePath`) is that of the embedded or previewed note. Source: a probe build run on the Mac, 2026-12-13.
  - Risk: a context where Obsidian gives no section shows its marked lines as plain links, noticed in that context on either device.
- **A010**: `MarkdownRenderer.render`, given `[name](URL)`, puts in the element a link whose text is that of the link Reading view renders, which a post-processor in Reading view reads as it stays: by the time the call returns for a name with no math, and once MathJax has loaded for one with math. Source: calls and a post-processor run on the Mac, and Obsidian 1.15.1's math post-processor read, 2026-12-15 ([0010](../decisions/0010-title-from-obsidian-rendering.md)).
  - Risk: a card titled otherwise than Reading view's link, such as with the TeX of a math name as written where it was read before MathJax had loaded, noticed on either device.
- **A011**: The `lezer` entry of `@mnaoumov/obsidian-markdown-parser` reads which lines are link-only as Live Preview shows them, outside the constructs where its tree and Obsidian's editor differ, which the library lists. Source: the branch's line tests run with it in a scratch build, 2026-12-15; [the library's comparison with the editor](https://github.com/mnaoumov/obsidian-markdown-parser/blob/6cf0f7a/docs/syntax.md#measured-against-the-live-editor), measured on desktop, checked 2026-12-15.
  - Where they differ, a card can show in Live Preview on a line it shows as code, comment or math, or not show on a line it shows as a link, as with a `%%` or `$$` left open past a blank line and with a line after an HTML tag (the library's tokenizer of the editor's classes, 2026-12-15).
  - Risk: a card where Live Preview shows no link, or none where it shows a marked link, in those constructs or after an Obsidian release changes its syntax; and a section with inline math across lines, which Live Preview leaves as text and Reading view renders as math (both views on the Mac, 2026-12-15), shows its cards in Live Preview and none in Reading view, where the pairing fails; noticed on either device.

## Decisions

- [0008. Only a titled link is drawn as a card, and the editor menu writes the page's title as its name](../decisions/0008-card-only-titled-links.md), which supersedes 0001
- [0002. Folders whose links are all cards are chosen in the plugin's settings](../decisions/0002-card-folders-chosen-in-settings.md)
- [0004. What is fetched is cached per device in IndexedDB, not in `data.json`](../decisions/0004-cache-in-per-device-indexeddb.md)
- [0005. Cards are toggled from the editor menu, opened on mobile by a toolbar command](../decisions/0005-toggle-from-the-editor-menu.md)
- [0006. Live Preview draws the lines of the note being edited as CodeMirror decorations, with a button that returns a card to its Markdown](../decisions/0006-draw-cards-through-decorations.md)
- [0007. A card's content is fetched from the linked page itself, and a card is drawn whatever the fetch returns](../decisions/0007-draw-a-card-whatever-the-fetch-returns.md), which supersedes 0003
- [0009. No external favicon service is offered](../decisions/0009-no-external-favicon-service.md)
- [0010. A card's title is the text Obsidian renders for the link](../decisions/0010-title-from-obsidian-rendering.md), which settles whose reading of the name 0008's title is
- Two card forms, full for marked lines and list for the chosen folders, rather than one, because a marked link is one chosen to come back to, where the description and image help, and a folder of bookmarks is a list where a short card keeps many in view (a preference).
- A marked line takes the marked lines' form in a chosen folder too, rather than the folder's, so the marker means the same wherever it is.
- The whole page is read, rather than capping the size or asking for a byte range:
  - `requestUrl` cannot stop a download partway ([`RequestUrlParam`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L7893));
  - a page whose fetches succeed is read once per device, and again at most weekly, and drawn from the cache in between (a link that keeps failing is read again as A004's risk says);
  - a request for the first 64 KB was answered with the whole page by YouTube and Qiita (requests with curl, run 2026-12-12).
- Which lines are link-only is decided by parsing the note with a bundled `@lezer/markdown` that reads Obsidian's syntax, the same way in both views, rather than from Obsidian's editor syntax tree or its metadata cache:
  - the editor's tree holds per-line token classes with no paragraph or list nodes, and the metadata cache's sections arrive about a second after an edit (probe builds run on the Mac, 2026-12-13);
  - [Links with Icons](https://github.com/radegast546/links-with-icons/blob/2a7af12/main.ts#L346-L347) parses the note itself for the same reason (checked 2026-12-13).
  - Obsidian's syntax, such as the frontmatter, `%%` comments and `$$` math, is read by the `@lezer/markdown` extensions of `@mnaoumov/obsidian-markdown-parser` (A011), rather than by code of the plugin's own, which would copy each of Obsidian's rules.
    - Obsidian offers no public way to read a note as Live Preview does: the metadata cache lags as above, and the editor's syntax tree is internal; so where [0010](../decisions/0010-title-from-obsidian-rendering.md) takes the title from Obsidian's own renderer, the lines are read by a copy of Obsidian's syntax.
- List items stay out of this phase rather than in, because a list item is drawn by Obsidian with its bullet, so a card there has to replace only the link's range, a second way of drawing beside the line-only one.
- TypeScript bundled by esbuild into `main.js`, rather than hand-written JavaScript with no build, because Obsidian loads a single file and the plugin spans several parts (line parsing, fetching, the cache, two renderers) that are tested apart, and because the lint's rules that read types, such as the check against APIs newer than `minAppVersion`, need TypeScript.
- ESLint lints with the `recommended` config of Obsidian's `eslint-plugin-obsidianmd`, as [Obsidian's sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin/blob/9bb372b/eslint.config.mts) does (checked 2026-12-12), and Biome only formats, rather than Biome linting beside ESLint, because one linter running Obsidian's own config needs no list of which of its rules to keep.
- A link that is not HTML is found by a `HEAD` request and drawn as a card with an icon for its kind, rather than read whole or left a plain link:
  - a file such as a PDF or a video can be far larger than a page, and `requestUrl` would read all of it on every device;
  - the `Content-Type` alone gives enough for a card, which keeps a folder of bookmarks drawn alike.
  - A site that refuses or stalls on `HEAD` still gets a `GET`, which reads a file there whole, as the cost of not dropping its pages.
- A link whose page cannot be fetched is drawn as a card from what the line gives, rather than left a plain link, so that cards look alike in both forms whatever each fetch returned, and like the cards of links that are not HTML ([0007](../decisions/0007-draw-a-card-whatever-the-fetch-returns.md)).
- At most 2,000 cache entries, rather than no cap or a smaller one, on the judgment, not checked against any source, that it holds a folder of bookmarks with room to grow while keeping the cache bounded on a device.
- Google's s2 is the service measured for R012, rather than DuckDuckGo or icon.horse, because s2 answers a host it has no icon for with 404 and so tells a miss from a hit, icon.horse answers an unknown host with a stand-in image and 200, and DuckDuckGo serves ICO files, which for `github.com` held only 16 and 32 px images that blur on a high-resolution screen (requests for `github.com` and an unregistered host, run 2026-12-11 and 2026-12-12).
  - s2 is undocumented by Google, so its answers hold for the measurement's day only.

## Dependencies

- **obsidian**: the API's type definitions, from npm; Obsidian supplies the module at run time.
- **@codemirror/view and @codemirror/state**: the editor's modules, installed as the obsidian package's peers at the versions it pins; Obsidian supplies them at run time.
- **@mnaoumov/obsidian-markdown-parser**: its `lezer` entry, Obsidian's syntax as extensions of `@lezer/markdown` (A011); bundled into `main.js`.
- **@lezer/markdown**: parses the note to decide which lines are link-only; bundled into `main.js` with the `@lezer/*` packages it depends on, rather than taking Obsidian's copy, so its version is the one the tests ran against, since the trees it makes are never handed to the editor.
- **esbuild**: bundles `src/` into `main.js`.
- **typescript**: type-checks `src/` with `tsc`, held below 6.1 because typescript-eslint supports no later release (its peer range `>=4.8.4 <6.1.0`, read 2026-12-12).
- **eslint, typescript-eslint and eslint-plugin-obsidianmd**: the lint, as above.
- **Biome**: formats the TypeScript, JSON and CSS.
- **A test runner**: runs the unit tests the Done when items name; chosen while building.
- **An IndexedDB for the unit tests**: a package that provides IndexedDB under Node, so the cache's tests run against the same API the plugin uses; chosen while building.
- **A DOM for the unit tests**: a package that parses HTML under Node, so the tests can read Open Graph tags the way the plugin does inside Obsidian; chosen while building.

## Done when

- **A marked line shows as a card on the iPad and the Mac, and the lines the plugin leaves alone look as they do without it** — verifies R001, R003, R004, R011, R014, A005, A009, A010, A011.
  - In Live Preview and Reading view, the test note's marked `[name](URL)` shows as a full card titled with its name, and so does a marked line directly followed by a line of text, while a marked link whose name is empty or only an image shows as a full card with no title and its URL.
  - A marked link to a page whose description holds HTML shows that description as written, as text, in the full form.
  - Each of these lines of the same note shows as without the plugin:
    - a marked bare URL;
    - an inline link;
    - a list item;
    - a quoted link;
    - a link-only line inside a code block;
    - a link-only line inside a comment spanning lines;
    - a marked line directly under a list item;
    - a marked line directly under a quote line;
    - a marked line directly above `---`;
    - an unmarked link-only line;
    - an `![](URL)` embed.
  - A note that embeds the test note shows its marked lines as cards too, in Live Preview and Reading view, and a tap on an embedded card opens the link, and both notes' text is unchanged after their cards draw.
  - A marked link to a host that does not resolve shows as a full card with its name, its URL, a broken-link icon that shows the reason when tapped, without opening the link, and no description or image.
  - A marked link whose name holds markup, an escape, an entity, Obsidian's highlight or math, a tag or a footnote is titled in both views with the text of the link Reading view renders for it, the one with math also when the note is the first opened after Obsidian starts.
  - Source mode shows the note as written.
  - Check: unit tests over R001's line rules and Reading-view pairing; the test note is opened on each device and compared with the list above.
  - Evidence: `src/lines.test.ts` (`findLinkLines` and `readNote`, the blocks, frontmatter, comments and math R001 leaves out included), `src/pairing.test.ts` (`pairSection`, `renderedLinks`, `replaceLinkLine`), `src/card.test.ts` and `src/live-preview.test.ts` pass in `mise run qa:test` on 2968e7a, and `tsc` checks `src/` without Node's types in `mise run qa:ts` (R014).
  - Evidence: on the Mac and the iPad, 2026-12-15, the test note and the note embedding it showed every line as listed above in both views, both notes' text was unchanged, a tap on an embedded card opened its link, and the titles of the markup, highlight and math lines matched Reading view's link, the math one also after Obsidian restarted.
    - A name holding a tag and a footnote shows, in Reading view, the part Obsidian moves out of the link as text after the card, and Live Preview does not; this was kept, and is in the [architecture overview](../ARCHITECTURE.md#boundaries-and-outside-visible-behavior).
    - A blank line seen under a marked card in Reading view was fixed and checked again on both devices.
    - The iPad's checks ran on a build from before the last commits of [#22](https://github.com/irisTa56/obsidian-web-link-cards/pull/22); of those, Live Preview taking the note's path and mode from `main.ts`, and a Reading-view card following its note's move, were checked on the Mac only.
    - On the Mac only: in Reading view, links to the test note, the folder of bookmarks and an unmarked note showed their cards, or none, in hover previews.
- **Every titled link-only line in a chosen folder shows as a card, in the forms the settings give** — verifies R002, R003, R006, R010, A007, A009.
  - A note outside the chosen folders that embeds a note inside one shows the embedded note's titled link-only lines as cards, and a note inside one that embeds a note outside them does not.
  - With a folder of bookmarks chosen, its unmarked titled link-only lines show as list cards, each with the page's icon or the generic one, and a marked line there as a full card, in Live Preview and Reading view, including where the link-only lines follow one another with no blank line between them, a bare URL line among them, with the strict line breaks setting off and on.
  - Switching either form in the settings redraws those cards in the other form, and a fresh install shows the defaults R003 gives.
  - A long URL is cut at its end on one line.
  - A bare URL there shows as without the plugin.
  - A link to a PDF there shows as a card with a document icon, on the iPad as on the Mac, and so does a link to a file large enough that a `GET` of it could not finish within 10 seconds, which shows that the card came from a `HEAD`.
  - Check: unit tests pick the icon and the form from sample lines and pages; the folder and the test note are looked at on the Mac and the iPad.
  - Evidence: `src/cards.test.ts` (`cardLines`, `readSettings`'s defaults), `src/fetcher.test.ts` (the icons tried, largest first, and a `HEAD` that ends the fetch) and `src/card.test.ts` (the generic icon, the icons for a file's kind, both forms) pass on 2968e7a.
  - Evidence: on the Mac and the iPad, 2026-12-15, the folder of bookmarks and both embedding notes showed as listed above in both views, with strict line breaks off and on, the PDF and the 1 GB file showed their icons, and switching each form redrew its cards; a fresh install, with `data.json` moved aside, showed the defaults on the Mac.
    - A note embedded in Live Preview did not follow a form switch at first, and Reading view kept an open note's cards after it moved into or out of the chosen folder; both were fixed and checked again on the Mac.
    - On the Mac only, after the iPad's checks: the settings applied to the open views before they are saved, an embedded note moved out of and back into the chosen folder lost and regained its cards, and disabling the plugin turned Reading view's cards back into links.
- **A card opens the link in the browser, and its corner button shows the line's Markdown** — verifies R005, A006.
  - Check: each card of the test note is tapped on the Mac and the iPad, opening the link at the first tap, and on a card that is not on the note's first line the button is pressed and the line's Markdown shows with the cursor on it.
  - Check: a card's text, selected by dragging on the Mac in Live Preview and Reading view and by a long press on the iPad, opens nothing and is copied, and a click on the card after that opens the link.
  - Evidence: `src/card.test.ts` (opening on a click, the failed card's icon, the corner button, a click ending a selection, copying the card's own selection) and `src/live-preview.test.ts` (the line's Markdown shows with the cursor at either end of it) pass on 2968e7a.
  - Evidence: on the Mac and the iPad, 2026-12-15, every card of the test note and the folder opened its link at the first tap, and the corner button showed the line's Markdown with the cursor on it.
  - Evidence: on the Mac, 2026-12-15, a card's description selected by dragging, in Live Preview and Reading view, opened nothing and was copied with Command-C, and a click on the card after that opened the link; on the iPad, text selected by a long press opened nothing and was copied, and a tap on the card after that opened the link.
- **The editor menu toggles cards on the Mac and the iPad, changing the line only as R007 says** — verifies R007, A001, A008.
  - Making a card of a bare URL turns the line into a card titled with the page's title with its whitespace collapsed, including a title holding Markdown, HTML or Obsidian syntax or line breaks; while offline, it turns the line into a card titled with its URL and shows a notice.
  - Making a card of a bare URL that links to a PDF titles the card with the file's name.
  - Writing the page's title on that card at once after going back online titles it and draws its description and image, and on a card with a name of the user's own replaces the name with the page's title.
  - Adding and removing the marker change only the marker.
  - Fetching again a link that failed while the device was offline draws its card, and fetching again, while offline, a link that has a cached card shows the failure's notice.
  - On the Mac, a right-click on a card, an embedded one included, while the cursor sits on another link-only line opens no menu, and neither does one on a card in Reading view.
  - Check: unit tests over R007's rewriting of lines and its check that the line to be written is one titled link-only line to the same URL; each item is used once on each device, reaching a card's line through its button, and the line's text is compared before and after.
  - Evidence: `src/rewrite.test.ts` (each rewrite, a written name parsed back as escapes only, a title that collapses to nothing) and `src/menu.test.ts` (the items offered on each kind of line, the notices, and each item reading its line again when clicked) pass on 2968e7a.
  - Evidence: on the Mac and the iPad, 2026-12-15, each item changed its line as listed above, and on the Mac no right-click on a card opened a menu; making a card and adding and removing the marker were used again on the Mac after the items came to read their line when clicked.
    - The iPad's checks ran before the items came to read their line when clicked and to refuse a title that collapses to nothing.
    - Fetching again a link that failed offline was seen on neither device: on the iPad the card drew once the device was back online, before the item was picked, as R009 has the cards on screen fetch again, and on the Mac the link was already cached when the network was cut. The item fetches whatever failure is remembered, offline or not, as `refetch` in `src/service.ts` does; `src/service.test.ts` ("fetches again on request despite a remembered failure") shows the item fetching past a remembered failure, and `src/menu.test.ts` its notice where that fetch fails.
- **Fetching reaches only the hosts [0007](../decisions/0007-draw-a-card-whatever-the-fetch-returns.md) names, fetches no body for a link whose `HEAD` succeeds with a type that is not HTML, and gives up after 10 seconds** — verifies R006, R008, A003, A004.
  - Check: unit tests over the fetcher, given a fake `requestUrl`, for R008's requests, limit, schemes and reading of the page, so that an image or icon URL of another scheme such as `file:` is not loaded, and R006's resolution of relative URLs.
  - Check: on the iPad, a marked link to a site's `http://` address that redirects to `https://` shows the card of the page it lands on.
  - Check: a marked link to a page in Shift_JIS shows its description as the page gives it, not garbled.
  - Evidence: `src/fetcher.test.ts` passes on 2968e7a, with each request made through a fake `requestUrl`, `file:` image and icon URLs left out, the decoding by charset, and the resolution of relative URLs against the base href and the canonical address.
  - Evidence: on the iPad, 2026-12-15, the `http://` link that redirects showed the card of the page it lands on, and on the Mac and the iPad the two Shift_JIS pages showed their descriptions ungarbled.
- **A card shows from the cache after Obsidian restarts, a failure is retried, and the cache can be cleared** — verifies R009, A002.
  - Check: unit tests over R009's rules, with a fake clock.
  - Check: on the iPad, the test note is opened, Obsidian is closed, airplane mode is turned on, and the note is reopened, showing the cards' text, with or without their images; after the cache is cleared with airplane mode still on, the cards of the pages that forbid reuse, such as GitHub's (`Cache-Control: max-age=0, private`), of which the test note holds at least one, show only the link's name and URL, while a card whose page allows reuse may still draw, as the cards of such pages did when this was checked; then airplane mode is turned off with the note on screen, and the cards that failed draw without Obsidian restarting.
  - Evidence: `src/cache.test.ts` (reopening, the 15-minute and seven-day rules, the 2,000-entry cap, clearing) and `src/service.test.ts` (the rules on each draw, offline failures, a fake clock) pass on 2968e7a.
  - Evidence: on the iPad, 2026-12-15, the check ran as written: after the cache was cleared offline, every card but one whose page allows reuse showed the broken-link icon, and they drew once airplane mode was off.
- **The decision on an external favicon service is recorded with the shares behind it, and the README says which hosts the plugin contacts** — verifies R012, R013.
  - Check: an ADR gives, over the hosts of the collection, the share the plugin got no icon for, the failures by reason, and the share of the approved hosts s2 answered with an icon; the plugin's own `main.js` holds no s2 host.
  - Check: the README says how to open the editor menu on mobile, and its network section names each kind of host 0007 names (the linked sites, the sites their redirects lead to, the hosts of the images and icons the pages name, and the site a page names as its canonical address), with what each is sent, and names no favicon service.
  - Evidence: [0009](../decisions/0009-no-external-favicon-service.md) gives the shares, measured on the Mac on 2026-12-14; `main.js` built from 2968e7a holds no `s2/favicons`, `google.com/s2` or `gstatic` (`grep -c` gives 0).
  - Evidence: the README's Usage says how to open the editor menu on the iPad and the iPhone, and its Network use section names the four kinds of host with what each is sent, and no favicon service.
- **The checks pass** — verifies R015.
  - Check: `mise run pre-commit` and a CI job each run the type-check, the lint, the format check and a non-empty unit-test suite, the CI jobs are required checks for the main branch, and both pass on the phase's last commit.
  - Evidence: `mise run pre-commit` runs `qa:ts` (Biome's format check, `tsc`, ESLint) and `qa:test` (209 tests on 2968e7a), and CI runs them as the `ts-qa` and `test` jobs, both required checks of the main branch's ruleset; both passed on 2968e7a, [CI run](https://github.com/irisTa56/obsidian-web-link-cards/actions/runs/49547841702); the commit that closes the phase changes only documents, and merges only once the ruleset's required checks pass on it.

## Open questions

None.
