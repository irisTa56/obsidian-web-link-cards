# Threat model: Web Link Cards (Obsidian plugin)

<!-- threat-model-format: 1 -->

## System

An Obsidian community plugin (desktop and mobile) that draws a line holding only a titled web link as a preview card.
It fetches the linked page from the device with Obsidian's `requestUrl`, parses it with the platform `DOMParser`,
caches what it reads in a per-device IndexedDB store, and lets the user rewrite a bare URL as a titled link through
the editor menu or a menu shown on paste. It runs inside the user's own Obsidian, single-user, with no server of its own.
Not shipped: `*.test.ts`, `dev/`, `.github/`, `mise.toml` tasks, `esbuild.config.mjs` and the other tooling; esbuild
bundles `src/` into `main.js`.

## Principals

- P1 Remote web site: the site a card links to, every site its redirects reach, and the hosts its page names for the
  image, icons and canonical address. Controls: HTTP status, headers (Content-Type, charset), the response body (HTML),
  redirect targets, and the URLs of images and icons. Trusted for: nothing.
- P2 An agent that writes notes: an AI agent that writes Markdown into the vault for the user, and can be steered by
  content it read elsewhere (a web page, a document). No other person writes to the vault. Controls: the link URLs,
  their names, the card marker, and the line layout. Trusted for: nothing beyond what Obsidian itself renders from the
  note.
- P3 Source of the clipboard: whatever put the text the user pastes. Controls: the pasted text. Trusted for: nothing.
- P4 The user: picks the folders and forms in the settings, picks menu items, clears the cache. Trusted for: everything
  in their own vault.
- P5 Maintainers and the CI of this repository: GitHub Actions workflows and Dependabot. Trusted.

## Assets

- A1 Secrets on the device: the notes of the vault, other files the device holds, and services that only the device or
  its local network can reach. The owners lose when any of it reaches a party outside the device.
- A2 The machine: the Obsidian renderer (Electron on desktop, a WebView on mobile), where script that runs reaches the
  vault and, on desktop, the Node APIs that Obsidian gives plugins, and through them the file system and processes.
  The owners lose when code runs there that the plugin did not ship, or when files, notes, or local services are
  changed or destroyed without the user asking.

## Wanted

Stated by the owners: find what leaks a secret off the device or damages the machine. In that order:

- W1 A secret leaves the device: note text, a local file, or a response from a host on the device or its local network
  reaches a remote party through anything the plugin sends or loads (a request, a redirect, an image load, a URL
  opened in the browser). Where: S1, S2, S3. Why: A1.
- W2 Code runs or the machine is changed: a remote page, or a note line that a steered agent wrote, makes script run in
  the renderer (for example fetched text reaching the DOM as HTML), makes the plugin write or delete files or note text
  beyond what the user asked a menu to do, or makes a request change state on a host on the device or its local
  network. Where: S1, S2, S3. Why: A2.

## Not wanted

- N1 The hosts that the README's network section lists (the linked site, its redirects, the image and icon hosts, and
  the canonical host) learn the device's IP address and that the user keeps the link.
  Reason: by design. Source: `README.md` "Network use", `dev/decisions/0007-draw-a-card-whatever-the-fetch-returns.md`.
- N2 A defect in code that does not ship: tests, `dev/`, and development tooling.
  Reason: does not ship. Source: the owners (this file's first review).
- N3 A page or response that only slows, stalls, or crashes the fetch, the parse, or the drawing, or grows the cache,
  with no leak and no damage. Reason: outside what the owners want found; the user can remove the link.
  Source: the owners (this file's first review).

## Validation

- V1 A finding names the principal (P1 to P3) that controls the input, the exact input (an HTML snippet, a header, a
  note line, or the pasted text), and the call path from where it enters to the sink, with file and symbol.
- V2 A finding in `src/` that the module tests can reach is checked with `mise run qa:test` (Node's test runner with
  jsdom and fake-indexeddb); behaviour that rests on Obsidian's runtime is checked on a device after
  `mise run vault:install`.

## Surfaces

### S1 Page fetch and parse

- paths: `src/fetcher.ts`, `src/service.ts`
- reached by: P1, P2
- input: the URL from the note line; the remote response's status, headers, body and the URLs its tags name
- invariants:
  - I1 A fetch of a link sends a `HEAD` and at most one `GET`, both to the link's URL, each limited to 10 seconds. Enforced: `src/fetcher.ts` `fetchCard`, `send`, `TIMEOUT_MS`. Not enforced: any limit on the destination host, loopback and private addresses included; `requestUrl` follows redirects and has no option to stop at one.
  - I2 An image or icon URL is kept only where it is `http`, `https`, or a `data:image/` URL. Enforced: `src/fetcher.ts` `isLoadable`.
  - I3 A non-HTML response is not parsed; only its type and the URL's last path segment are kept. Enforced: `src/fetcher.ts` `fetchCard`, `file`.
  - I4 At most four fetches run at once. Enforced: `src/service.ts` `CardService` (`concurrency`), `src/main.ts` `CONCURRENCY`.
- sinks: `requestUrl`, `DOMParser.parseFromString`, `TextDecoder` with a page-named label

### S2 Card drawing (Live Preview and Reading view)

- paths: `src/card.ts`, `src/live-preview.ts`, `src/reading-view.ts`, `src/pairing.ts`
- reached by: P1, P2
- input: the fetched `Page` or file record, the failure reason, the link URL and the rendered title
- invariants:
  - I5 Every fetched or note value is set as `textContent` or as a non-script attribute; no `innerHTML`. Enforced: `src/card.ts` `element`, `renderCard`.
  - I6 Images load with `referrerpolicy="no-referrer"`. Enforced: `src/card.ts` `loadImage`.
  - I7 A card opens only the link URL of its line, which `isWebUrl` limited to `http` or `https`. Enforced: `src/card.ts` `renderCard` (`ui.open`), `src/lines.ts` `isWebUrl`.
  - I8 The plugin adds no node to the editor's lines; Live Preview draws cards only through decorations. Enforced: `src/live-preview.ts`.
- sinks: `img.src`, `window.open`, DOM insertion in the editor and the rendered view

### S3 Note reading and rewriting (editor menu and paste)

- paths: `src/lines.ts`, `src/cards.ts`, `src/rewrite.ts`, `src/menu.ts`, `src/paste.ts`, `src/views.ts`
- reached by: P1 (the title written), P2, P3, P4
- input: the note's Markdown, the pasted text, and the fetched title
- invariants:
  - I9 A link is a card or a menu target only where its URL is `http` or `https` and parses. Enforced: `src/lines.ts` `isWebUrl`.
  - I10 A written title is collapsed, escaped for Markdown and Obsidian syntax, and the rewritten line must read back as one titled link to the same URL. Enforced: `src/rewrite.ts` `escapeName`, `writeTitle`, `readsAs`.
  - I11 A menu item reads its line again when clicked, and writes nothing where the line changed. Enforced: `src/menu.ts`.
  - I12 A paste is taken only where it holds one web URL and nothing else, with one cursor and no selection. Enforced: `src/paste.ts` `pastedUrl`, `offerTitledLink`.
- sinks: `editor.replaceRange` / `setLine` on the note

### S4 Cache and settings

- paths: `src/cache.ts`, `src/settings.ts`, `src/main.ts`
- reached by: P1 (what is stored), P4
- input: fetched records; `data.json` settings
- invariants:
  - I13 The cache keeps at most 2,000 entries, dropping the least recently used. Enforced: `src/cache.ts` `MAX_ENTRIES`.
  - I14 Settings are read through a parser that falls back to defaults. Enforced: `src/cards.ts` `readSettings`.
- sinks: IndexedDB writes

### S5 CI and release pipeline

- paths: `.github/workflows/*.yml`, `.github/dependabot.yml`, `mise.toml`, `package.json`, `esbuild.config.mjs`
- reached by: P5, and authors of pull requests
- input: pull request code and metadata; dependency updates
- invariants:
  - I15 Workflows default to `contents: read`, and pin actions by commit SHA. Enforced: `.github/workflows/ci.yml` `permissions`.
  - I16 Auto-merge is enabled only for pull requests whose author is `dependabot[bot]`. Enforced: `.github/workflows/dependabot-auto-merge.yml` `if`.
  - I17 A release is made only once a release pull request has been merged into `main`, and holds what a job that can only read the repository built from the tagged commit; the jobs that hold write scopes install no packages and run no code from the repository. Enforced: `.github/workflows/release.yml`: `release-please`, whose action tags a release only for a merged release pull request, `build`, which runs only for that tag, and each job's `permissions`.
- sinks: `GITHUB_TOKEN` with write scopes, the release job's OIDC token, `gh pr merge --auto`, the files of a GitHub release

## Global invariants

- G1 The plugin calls no Node or Electron API, so it runs on mobile. Enforced: `tsconfig.json` (no Node types for `src/`).
- G2 The plugin contacts only the kinds of host the README's network section lists, and no metadata or favicon service. Those kinds include hosts that the linked page chooses: its redirect targets and the hosts of the image and icons it names. Enforced: `src/fetcher.ts`, `src/card.ts`.
