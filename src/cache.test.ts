import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { CardCache, cacheKey, shouldFetch } from "./cache.ts";
import type { Page } from "./fetcher.ts";

const page: Page = { kind: "page", title: "A", images: [], icons: [] };

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** A clock the test moves by hand. */
function clock(start = 1_000_000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe("cacheKey", () => {
  it("drops the fragment and tracking parameters, keeping the parameters that pick the content", () => {
    assert.equal(
      cacheKey("https://a.com/watch?v=abc&utm_source=x&utm_medium=y&fbclid=z&gclid=w#t=10"),
      "https://a.com/watch?v=abc",
    );
    assert.equal(cacheKey("https://A.com"), "https://a.com/");
  });
});

describe("cacheKey keeps what it does not drop as written", () => {
  it("gives one key whether or not a tracking parameter was dropped", () => {
    assert.equal(
      cacheKey("https://x.com/?a=b%20c&utm_source=z"),
      cacheKey("https://x.com/?a=b%20c"),
    );
  });

  it("keeps a parameter's value as written", () => {
    assert.equal(cacheKey("https://x.com/?UTM_x=1&a=~"), "https://x.com/?a=~");
  });

  it("drops the fragment and the tracking parameters", () => {
    assert.equal(cacheKey("https://x.com/?utm_source=z&a=1#top"), "https://x.com/?a=1");
  });
});

describe("CardCache", () => {
  it("keeps what was fetched across reopening, under the URL's cache key", async () => {
    const factory = new IDBFactory();
    const time = clock();
    const first = await CardCache.open("cards", { indexedDB: factory, now: time.now });
    await first.putSuccess("https://a.com/?utm_source=x#top", page);
    first.close();
    const second = await CardCache.open("cards", { indexedDB: factory, now: time.now });
    const entry = await second.get("https://a.com/");
    assert.deepEqual(entry?.fetched, page);
    assert.equal(entry?.fetchedAt, time.now());
  });

  it("remembers a failure for 15 minutes without replacing an earlier success", async () => {
    const time = clock();
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: time.now });
    await cache.putSuccess("https://a.com/", page);
    time.advance(8 * DAY);
    assert.equal(shouldFetch(await cache.get("https://a.com/"), time.now()), true);
    await cache.putFailure("https://a.com/", "HTTP 503");
    const entry = await cache.get("https://a.com/");
    assert.deepEqual([entry?.fetched, entry?.failure?.reason], [page, "HTTP 503"]);
    time.advance(15 * MINUTE - 1);
    assert.equal(shouldFetch(await cache.get("https://a.com/"), time.now()), false);
    time.advance(1);
    assert.equal(shouldFetch(await cache.get("https://a.com/"), time.now()), true);
  });

  it("refetches a success once it is older than seven days", async () => {
    const time = clock();
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: time.now });
    assert.equal(shouldFetch(await cache.get("https://a.com/"), time.now()), true);
    await cache.putSuccess("https://a.com/", page);
    time.advance(7 * DAY);
    assert.equal(shouldFetch(await cache.get("https://a.com/"), time.now()), false);
    time.advance(1);
    assert.equal(shouldFetch(await cache.get("https://a.com/"), time.now()), true);
  });

  it("keeps at most 2,000 entries, dropping the least recently used", async () => {
    const time = clock();
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: time.now });
    for (let i = 0; i < 2000; i++) {
      await cache.putSuccess(`https://a.com/${i}`, page);
      time.advance(1);
    }
    await cache.get("https://a.com/0");
    time.advance(1);
    await cache.putSuccess("https://a.com/new", page);
    assert.ok(await cache.get("https://a.com/0"), "read lately, so kept");
    assert.equal(await cache.get("https://a.com/1"), undefined, "least recently used, so dropped");
    assert.ok(await cache.get("https://a.com/new"));
  });

  it("keeps exactly 2,000 entries, and every one just written, when writes run together on a full cache", async () => {
    const time = clock();
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: time.now });
    const old = Array.from({ length: 2000 }, (_, i) => `https://a.com/${i}`);
    for (const url of old) {
      await cache.putSuccess(url, page);
      time.advance(1);
    }
    const added = Array.from({ length: 5 }, (_, i) => `https://b.com/${i}`);
    await Promise.all(added.map((url) => cache.putSuccess(url, page)));
    for (const url of added) {
      assert.ok(await cache.get(url), `${url} was just written, so kept`);
    }
    let present = 0;
    for (const url of [...old, ...added]) {
      if (await cache.get(url)) present++;
    }
    assert.equal(present, 2000);
  });

  it("clears every entry", async () => {
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: clock().now });
    await cache.putSuccess("https://a.com/", page);
    await cache.clear();
    assert.equal(await cache.get("https://a.com/"), undefined);
  });

  it("settles a read whose transaction aborts after its request succeeded", async () => {
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: clock().now });
    const db = (cache as unknown as { db: IDBDatabase }).db;
    const open = db.transaction.bind(db);
    // Aborting once a request has succeeded fires `abort` on the transaction,
    // with no `error` event, and neither `complete` nor `error` follows.
    db.transaction = ((...args: Parameters<IDBDatabase["transaction"]>) => {
      const transaction = open(...args);
      const objectStore = transaction.objectStore.bind(transaction);
      transaction.objectStore = (name: string) => {
        const store = objectStore(name);
        const get = store.get.bind(store);
        store.get = (query) => {
          const request = get(query);
          request.addEventListener("success", () => transaction.abort());
          return request;
        };
        return store;
      };
      return transaction;
    }) as IDBDatabase["transaction"];
    const outcome = await Promise.race([
      cache.get("https://a.com/").then(
        () => "settled",
        () => "settled",
      ),
      new Promise((resolve) => setTimeout(() => resolve("still pending"), 200)),
    ]);
    assert.equal(outcome, "settled");
  });
});
