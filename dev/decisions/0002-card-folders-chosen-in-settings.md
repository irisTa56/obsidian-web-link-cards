# 0002. Folders whose links are all cards are chosen in the plugin's settings

- Status: Accepted
- Date: 2026-12-12

## Context

The person's bookmarks will live in a few notes, each holding many link-only lines, and every one of them should show as a card.
Marking each with `<!-- card -->` ([0001](0001-mark-cards-with-a-trailing-comment.md)) would add the marker to every line the person adds.

- The person keeps properties (frontmatter) out of their everyday notes (a preference).
- The bookmark folders are few, so choosing them once is little work.

## Decision

The plugin's settings hold a list of folders.
In a note under one of them, every link-only line is a card, marked or not.
No marker leaves one line in such a folder out.

## Rejected alternatives

- **A property in each note, such as `cards: all`**: the person keeps properties out of their notes.
- **A tag in each note, such as `#bookmarks`**: every note added to the folder would need it too, and one added without it would show its links as plain links.
- **Writing `<!-- card -->` into every line of those notes**: every bookmark added later would need it too, and a line pasted without it would show as a plain link.

## Consequences

- **Dependencies added**: none.
- **Risks**: the list holds folder paths, so a folder renamed or moved leaves the list pointing at the old path until the person picks the folder again; this shows as the folder's links drawn as plain links.
