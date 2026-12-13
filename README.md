# Web Link Cards

An Obsidian plugin that shows chosen web links as preview cards, with the page's title, description, image and icon, and opens them in the browser when tapped.

The plugin is under development and has no release yet.

What it is for, what it covers and the decisions behind it: [`dev/ROADMAP.md`](dev/ROADMAP.md).

## Development

- `mise install` installs the tools and the git hooks, and `mise run pre-commit` runs every check.
- `mise run vault:install` builds the plugin and copies it into the vault named by `WEB_LINK_CARDS_VAULT`, set in an untracked `mise.local.toml`.
