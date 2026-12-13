# 0004. What is fetched is cached per device in IndexedDB, not in `data.json`

- Status: Accepted
- Date: 2026-12-12

## Context

A card is drawn again every time its note is opened, so what was fetched for it is kept to draw it without fetching.
The vault, its `.obsidian/` folder included, syncs to every device it is opened on, such as a Mac, an iPad and an iPhone, and every device writes to it.

- A plugin's `data.json`, written by `saveData`, sits in `.obsidian/plugins/<id>/` and syncs with the vault.
  - A cache there would be rewritten each time a card is fetched, on each device, and each rewrite would travel through the sync to the other devices.
- Link Card Preview kept its cache, images included, in `data.json`, which grew to about 27 MB and was rewritten whole on every save, so an iCloud vault synced all of it each time a new link was viewed; it then moved the images to files of their own (a comment in its [`main.js`](https://github.com/groundfic/link-card-preview/blob/7175f4c/main.js#L120-L123), checked 2026-12-11).
- IndexedDB is a database on the device, outside the vault, and Obsidian keeps its own metadata cache there, which survives the app being closed ([How Obsidian stores data, "IndexedDB"](https://obsidian.md/help/Files+and+folders/How+Obsidian+stores+data), checked 2026-12-12).
- Omnisearch, a community plugin, keeps its search cache in an IndexedDB database of its own ([`src/database.ts`](https://github.com/scambier/obsidian-omnisearch/blob/e4a51ab/src/database.ts), checked 2026-12-12).
- That a plugin's database persists across restarts on iOS is not yet checked.

## Decision

The cache lives in an IndexedDB database on each device, and `data.json` holds only the settings.

- An image is kept as its URL and loaded by the card, not stored, so offline a card shows its image only where the system still holds it from an earlier load.

## Rejected alternatives

- **The cache in `data.json`**: it would sync to every device and be rewritten by each, as above, and it grows with every link.
- **The cache in memory only**: every card would be fetched again after each restart, on mobile each time the app is relaunched.
- **A file of its own in the vault**: it would sync as `data.json` does.
- **Obsidian's `saveLocalStorage`**: it writes to `localStorage` ([`App.saveLocalStorage`](https://github.com/obsidianmd/obsidian-api/blob/3dd534d/obsidian.d.ts#L1383), checked 2026-12-11), which is per device too, but it is one store shared with Obsidian and every other plugin, so the cache would take from the quota they all share, about 5 MiB per origin ([MDN, storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria#web_storage), checked 2026-12-11).

## Consequences

- **Dependencies added**: none; IndexedDB is the web view's.
- **Risks**:
  - Each device fetches every card once for itself, so a new device starts with no cache; this shows only as a wait on first open.
  - The web view may evict IndexedDB data under storage pressure ([MDN, storage pressure eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria#storage_pressure_eviction), checked 2026-12-12), which costs a refetch and nothing else.
  - An image whose address stops answering, or whose host refuses it, shows as missing on a card whose text comes from the cache, until the card is fetched again.
  - If iOS does not keep the database across restarts, the cache gains nothing there over one kept in memory; this shows as cards fetched again each time Obsidian reopens on the iPad or iPhone.
