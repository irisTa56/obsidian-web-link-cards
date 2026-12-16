# Roadmap

## Purpose

A person who keeps their notes in Obsidian on a Mac, an iPad and an iPhone wants two things from the links in them.
They want a few chosen links, such as a YouTube video or an article worth coming back to, to show as a card with the page's title, description and image, and to open in the browser when tapped.
They also want to keep their web bookmarks as Obsidian notes, shared across those devices.
Web Link Cards draws a card for each titled link the note marks, and for every line holding only a titled link in folders the user chooses, without writing anything about the page into the note except a titled link the user asks for.

## Scope

- A link is shown as a card only where the user asks for it, and the note stays readable without the plugin [0012].
- Every line holding only a titled link in a folder the user chooses, such as one for bookmarks, is shown as a card without marking each one [0002], [0012].
- The user can turn a link into a card, or back, from the editor on the Mac, the iPad and the iPhone [0005].
- What a card shows comes from the linked page itself, and no link is sent to a metadata service [0007].
- What a card shows is kept on each device, its image as an address loaded when the card is drawn, so a card shows again without fetching the page, and none of it travels through the vault's sync [0004].
- Pasting a URL on an empty line offers to turn it into a titled link, marked as a card or not.

## Non-goals

- **Cards for every link by default**: carding every line that holds only a link, as Glance does, was turned down for a preference for marking the links that become cards rather than the ones that do not [0001], [0012].
- **Card content written into the note, other than a titled link the user asks for**: a value fetched wrong, as a generic title and no image on iOS, would stay in the note, and switching a card on or off would rewrite more than a marker [0001], [0012].
- **An external favicon service**: measured over a collection of real bookmarks, it found an icon for about a tenth of the web-page hosts and for none of the hosts among the bookmarks still in use, while it would receive the name of each host it was asked about [0009].
- **Changing `![](URL)` embeds**: Obsidian's own embed already plays a video or shows a post in place, and is left as it is.
- **Adding links through the share sheet**: Obsidian's [share sheet](https://obsidian.md/help/Obsidian/Obsidian+for+iOS+and+iPadOS) already captures a web page into a note on iOS and iPadOS (checked 2026-12-12), and this plugin has nothing to add there.

## Phases

- **Phase 01: Cards for marked links and bookmark folders**: marked links and the titled link-only lines of chosen folders show as cards, toggled from the editor — [plan](plan/phase-01-cards.md), done
- **Phase 02: Paste suggestions**: pasting a URL on an empty line, or the editor menu on a bare URL, offers the titled link, marked as a card or not — [plan](plan/phase-02-paste-suggestions.md), in progress

Cards for marked links and bookmark folders comes first, and Paste suggestions follows it.

[0012]: decisions/0012-titled-link-items-on-a-bare-url.md
[0001]: decisions/0001-mark-cards-with-a-trailing-comment.md
[0009]: decisions/0009-no-external-favicon-service.md
[0002]: decisions/0002-card-folders-chosen-in-settings.md
[0004]: decisions/0004-cache-in-per-device-indexeddb.md
[0005]: decisions/0005-toggle-from-the-editor-menu.md
[0007]: decisions/0007-draw-a-card-whatever-the-fetch-returns.md
