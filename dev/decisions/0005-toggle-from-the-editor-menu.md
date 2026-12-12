# 0005. Cards are toggled from the editor menu, opened on mobile by a toolbar command

- Status: Accepted
- Date: 2026-12-12

## Context

The person switches a line between a link and a card on a Mac, an iPad and an iPhone.
Obsidian lets a plugin add items to the editor menu through the `editor-menu` event, and the items it shows can depend on the line under the cursor.

- Obsidian's documentation does not say how the editor menu is opened on mobile.
  - On a tablet, a forum thread reports opening it through the command "Show context menu under cursor" placed on the mobile toolbar ([forum thread](https://forum.obsidian.md/t/accessing-the-editor-menu-on-a-tablet/108777), checked 2026-12-11).
- A probe build that adds one item to the editor menu was tried by the person on 2026-12-11:
  - On the Mac, a right-click opened the menu, and the item showed and ran.
  - On the iPad, a long press did not open the menu.
  - On the iPad and the iPhone, the command "Show context menu under cursor" on the mobile toolbar opened the menu, and the item showed and ran.

## Decision

The items that turn a line into a card and back, and that fetch a card again, are added to the editor menu, offered by what the cursor's line holds.
On mobile the person opens the menu with the command "Show context menu under cursor" on the toolbar, and the README says so.
The plugin adds no commands or buttons of its own for these actions.

## Rejected alternatives

- **A command per action on the mobile toolbar**: it would take one toolbar button per action, where one button opens a menu that offers only the actions that fit the line.
- **A button on the card itself**: it would not reach a line that is not yet a card, so turning a link into a card would still need the menu.

## Consequences

- **Dependencies added**: none.
- **Risks**:
  - On mobile the menu opens only where the toolbar holds the command.
  - Whether a toolbar set up on one device reaches the others through the vault's sync is not checked; a device without the command shows as the menu never opening there.
  - The probe offered one item on a plain line; that the cursor can be put on a line drawn as a card, which the line's items need, while a tap on the card opens the browser, is not yet checked, and its failure shows as a card's items missing from the menu.
