# Web Link Cards

An Obsidian plugin that shows chosen web links as preview cards, with the page's title, description, image and icon, and opens them in the browser when tapped.

What it is for, what it covers and the decisions behind it: [`dev/ROADMAP.md`](dev/ROADMAP.md); how the code is laid out: [`dev/ARCHITECTURE.md`](dev/ARCHITECTURE.md).

## Installation

The plugin needs Obsidian 1.13.0 or later, and runs on desktop and mobile.
It is not in Obsidian's community directory; [BRAT](https://github.com/TfTHacker/obsidian42-brat), a community plugin that installs plugins from their GitHub releases, installs and updates it:

1. Install and turn on BRAT from Obsidian's community plugins.
2. Run the command "BRAT: Plugins: Add a beta plugin for testing (with or without version)", enter `irisTa56/obsidian-web-link-cards`, and pick the latest version.
3. Turn on Web Link Cards in the community plugins' settings, where BRAT has not done so.

To install it by hand, put `main.js`, `manifest.json` and `styles.css` from a [release](https://github.com/irisTa56/obsidian-web-link-cards/releases) in the vault's `.obsidian/plugins/web-link-cards/` folder.

## Usage

A line that holds only a titled link, followed by the marker `<!-- card -->`, shows as a card in Live Preview and Reading view, where it stands in an ordinary paragraph rather than in a list, quote, callout, table or heading:

```markdown
[Obsidian](https://obsidian.md) <!-- card -->
```

A line directly below a list, quote, callout or table belongs to it, as Markdown reads it, so leave a blank line between them for the link to show as a card and for the menus below to offer their items.

In a folder chosen in the plugin's settings, every line that holds only a titled link shows as a card, with or without the marker.
The settings also pick the form of each kind of card, full or list, and clear the cache of what the cards fetched on the device.

A click or a tap on a card opens the link in the browser.
In Live Preview, the arrow keys move the cursor onto a card's line, as onto any other line, and the button in a card's corner puts the cursor on it too; while the cursor is on the line, its Markdown shows with the card below it.
A card opens no menu of its own, so the cursor on its line is how the line reaches the editor menu.

The editor menu on a line that holds only a link offers:

- on a bare URL, "Titled link" and "Titled link with the card marker", in any folder: each writes the URL as a titled link, ending with the marker or without it, and then the page's title as its name; "Titled link" removes a marker typed after the URL;
- on a titled link, to write the page's title as its name, and to add or remove the marker;
- on a card, also to fetch the card again.

On the iPad and the iPhone, the editor menu opens through the command "Show context menu under cursor", which can be added to the mobile toolbar.

Pasting one URL, and nothing else, on an empty line writes the URL as pasted and opens a menu at the cursor with "Titled link" and "Titled link with the card marker", which do as the editor menu's items of the same names do.
The menu opens only where the line would then hold only the URL in an ordinary paragraph, so not in a list, quote or code block, and not over a selection.
Dismissing it leaves the URL as pasted.
On the iPhone, the menu shows as a sheet from the bottom of the screen.

## Network use

To draw a card, or to write a link's title through the editor menu or the menu shown on a paste, the plugin requests the linked page from the device, and caches what it reads on that device.
No other service receives the link.

The plugin contacts:

- the site a card links to, or a link whose title either menu writes, with a `HEAD` request and, unless it shows that the link is not a web page, a `GET` request for the page, to read its title, description, image and icon;
- the sites that site's redirects lead to;
- the hosts of the image and the icons the page names, which the card loads each time it is drawn;
- the site the page names as its canonical address, where an image or icon the page names by a relative URL, or the site's `/favicon.ico` where the page names no icon, does not load from the linked site.

Each request asks for its URL alone, and the card loads images without a referrer.

## Development

- `mise install` installs the tools and the git hooks, and `mise run pre-commit` runs every check.
- `mise run vault:install` builds the plugin and copies it into the vault named by `WEB_LINK_CARDS_VAULT`, set in an untracked `mise.local.toml`.
- To release a version, merge the pull request that [release-please](https://github.com/googleapis/release-please) keeps open once a `feat` or `fix` has merged: it sets the version and the changelog, and a workflow then builds the plugin and publishes the GitHub release.
- A change that raises `minAppVersion` in `manifest.json` also adds the last released version, with the `minAppVersion` it had, to `versions.json`, from which an older Obsidian picks the version to install.
