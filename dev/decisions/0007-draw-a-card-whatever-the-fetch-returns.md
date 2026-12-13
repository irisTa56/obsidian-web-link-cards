# 0007. A card's content is fetched from the linked page itself, and a card is drawn whatever the fetch returns

- Status: Proposed
- Date: 2026-12-13

## Context

Supersedes [0003](0003-fetch-pages-directly.md).
0003 showed a link whose page cannot be fetched or read as Obsidian shows it without the plugin; a card is now drawn for it from what the line gives, so that every card fills what it lacks the same way, and a folder of bookmarks is drawn alike whatever each fetch returned (a preference).
The rest of 0003 holds and is carried here, with one more host: the site a page names as its canonical address, asked for a relative image or icon that does not load from the linked site.

A card needs the page's description, image and icon, and the editor menu needs its title to write a link's name.
Services such as jsonlink, microlink and iframely return these for any URL, and to do so each is sent the URL, so every link made a card would reach a third party.

- Obsidian's `requestUrl` fetches a URL from the plugin without the browser's cross-origin limits ([API reference](https://docs.obsidian.md/Reference/TypeScript+API/requestUrl), checked 2026-12-11); the reference names no platform.
- Obsidian's [Developer policies](https://docs.obsidian.md/Community+directory/Developer+policies) ask a plugin listed in its community directory that uses the network to say in its README which remote services it uses and why, and call this good practice for any other plugin (checked 2026-12-12).

## Decision

The plugin fetches the linked page with `requestUrl` and reads the card's content and the title from the page's own tags, such as its Open Graph tags and `<title>`.
No metadata service receives the link.

- The requests go to the linked page's site and the sites its redirects lead to, to the image and icon URLs the page names, which a card loads each time it is drawn, and, for a relative one that does not load from the linked site, to the site the page names as its canonical address.
- An external favicon service is not part of this decision; whether to offer one, off by default, is decided by measuring, over a collection of real bookmarks, how many icons the pages themselves do not give.
- A link answered with a type that is not HTML is not a failed fetch: its card is titled with the link's name and has an icon for its kind.
- A link whose page cannot be fetched or read is still drawn as a card, titled with the link's name, showing its URL, with no description or image, and with an icon that tells a failed fetch from one still running.
- The plugin does not present itself as a crawler through its User-Agent.

## Rejected alternatives

- **A metadata API such as microlink, which Link Embed falls back to by default ([`src/settings.ts`](https://github.com/Seraphli/obsidian-link-embed/blob/9912832/src/settings.ts#L44-L45), checked 2026-12-11)**: every carded URL would be sent to it.
- **A crawler's User-Agent, such as a social network's link-preview bot**: it misstates who is fetching.
- **Showing a link whose page cannot be fetched as Obsidian shows it without the plugin**, as 0003 did: a folder of bookmarks would mix cards with plain links, by whatever each fetch happened to return, where cards drawn alike are preferred.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - A site that blocks requests without a browser's signature, such as one behind a bot challenge, shows as a card with only the link's name and URL; this shows in the share of such cards among the links of a bookmark collection.
  - A site may also answer a mobile device with a different page: YouTube's page for an iPad gives a generic `<title>` and description but the video's own Open Graph title, description and image (requests with curl giving an iPad's and the Mac app's user agents, 2026-12-13), in its `<body>`, so the Open Graph tags, read first wherever they sit in the page, answer it there; a site whose page for a mobile device is generic in its Open Graph tags too shows as a card with a generic description and image on the iPad or iPhone, and as a generic title written into the note where the menu writes a link's name there.
