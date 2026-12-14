# 0009. No external favicon service is offered

- Status: Proposed
- Date: 2026-12-14

## Context

[0007](0007-draw-a-card-whatever-the-fetch-returns.md) left open whether to offer an external favicon service, off by default, for a host whose page gives no icon, to be decided by measuring over a collection of real bookmarks.
Google's s2 is the service measured, for the reasons the [phase plan](../plan/phase-01-cards.md#decisions) gives.

The measurement ran on the Mac on 2026-12-14, from a development plugin built apart from the plugin's `main.js`, fetching one bookmark per host through `requestUrl` and loading the icons each page names as images, as a card does.
Every share below is of hosts.

- Of the hosts whose link is a web page, the plugin got no icon from the page for 21.7%.
- Those failures, by reason:
  - an icon that does not load as an image, such as a declared icon or `/favicon.ico` that answers 404, an HTML page or an empty image: 42.9%;
  - HTTP 404 for the page: 20.2%;
  - DNS: 11.9%;
  - a timeout: 7.1%;
  - HTTP 403: 6.0%;
  - HTTP 401: 4.8%;
  - HTTP 429: 2.4%;
  - other errors (a TLS error, a client certificate asked for, HTTP 402 and HTTP 503): 4.8%.
- s2 was asked only for the failed hosts approved after the list of them was read, 94.0% of them, and answered 50.6% of those with an icon, which is 10.3% of the web-page hosts.
  - s2 answers a host it has no icon for with a stand-in image and HTTP 404, so a hit was told from a miss by the status; an `<img>` element loads the stand-in all the same.
- The collection keeps most of its bookmarks in an archive folder, and a small part of them outside it.
  Among the bookmarks outside the archive folder, the plugin got no icon from the page for 9.3% of the hosts, and s2 answered none of them; every host s2 answered lies among the archived bookmarks.
- s2 is undocumented by Google, so its answers hold for the measurement's day only.

## Decision

The plugin offers no external favicon service.
A host whose page gives no icon shows the generic link icon, as [R006](../plan/phase-01-cards.md#requirements--constraints) says, and the plugin contacts no host beyond those 0007 names.

## Rejected alternatives

- **Offering s2, off by default, for a host the plugin got no icon for**: it would have found an icon for about a tenth of the web-page hosts, none of them among the bookmarks outside the archive folder, while sending each such host's name to Google and adding a second way of loading an icon, through `requestUrl` with the status checked, since an `<img>` element would show s2's stand-in for a miss.

## Consequences

- **Dependencies added**: none.
- **Risks**: the hosts the plugin got no icon for, about a fifth of the web-page hosts measured and about a tenth of those among the bookmarks outside the archive folder, show the generic link icon where the page was read but gives no icon that loads, and the broken-link icon where the page could not be fetched; this shows as cards with those icons.
