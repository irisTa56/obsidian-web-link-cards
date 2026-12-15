# Web Link Cards

An Obsidian plugin that shows chosen web links as preview cards, with the page's title, description, image and icon, and opens them in the browser when tapped.

The plugin is under development and has no release yet.

What it is for, what it covers and the decisions behind it: [`dev/ROADMAP.md`](dev/ROADMAP.md); how the code is laid out: [`dev/ARCHITECTURE.md`](dev/ARCHITECTURE.md).

## Usage

A line that holds only a titled link, followed by the marker `<!-- card -->`, shows as a card in Live Preview and Reading view, where it stands in an ordinary paragraph rather than in a list, quote, callout, table or heading:

```markdown
[Obsidian](https://obsidian.md) <!-- card -->
```

In a folder chosen in the plugin's settings, every line that holds only a titled link shows as a card, with or without the marker.
The settings also pick the form of each kind of card, full or list, and clear the cache of what the cards fetched on the device.

A click or a tap on a card opens the link in the browser.
In Live Preview, the button in a card's corner shows the line's Markdown and puts the cursor on it; a card opens no menu of its own, so this is how its line reaches the editor menu.

The editor menu on a line that holds only a link turns it into a card and back:

- on a bare URL, it makes a card, writing the URL as a titled link and then the page's title as its name;
- on a card, it writes the page's title as the link's name, or fetches the card again;
- on a titled link, it adds or removes the marker.

On the iPad and the iPhone, the editor menu opens through the command "Show context menu under cursor", which can be added to the mobile toolbar.

## Network use

To draw a card, the plugin requests the linked page from the device, and caches what it reads on that device.
No other service receives the link.

The plugin contacts:

- the site a card links to, with a `HEAD` request and, unless it shows that the link is not a web page, a `GET` request for the page, to read its title, description, image and icon;
- the sites that site's redirects lead to;
- the hosts of the image and the icons the page names, which the card loads each time it is drawn;
- the site the page names as its canonical address, where an image or icon the page names by a relative URL, or the site's `/favicon.ico` where the page names no icon, does not load from the linked site.

Each request asks for its URL alone, and the card loads images without a referrer.

## Development

- `mise install` installs the tools and the git hooks, and `mise run pre-commit` runs every check.
- `mise run vault:install` builds the plugin and copies it into the vault named by `WEB_LINK_CARDS_VAULT`, set in an untracked `mise.local.toml`.
