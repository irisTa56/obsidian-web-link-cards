import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import { JSDOM } from "jsdom";
import { CardCache } from "./cache.ts";
import { type Fetched, fetchCard, type Page, type Request } from "./fetcher.ts";
import { CardService } from "./service.ts";

const page = (title: string): Page => ({ kind: "page", title, images: [], icons: [] });

/** A fetch the test answers by hand, logging each URL it was asked for. */
function manualFetch() {
  const asked: string[] = [];
  const pending = new Map<string, (fetched: Fetched) => void>();
  const fetch = (url: string) =>
    new Promise<Fetched>((resolve) => {
      asked.push(url);
      pending.set(url, resolve);
    });
  const answer = async (url: string, fetched: Fetched) => {
    pending.get(url)?.(fetched);
    pending.delete(url);
    await settle();
  };
  return { fetch, asked, answer };
}

/** Lets the service's IndexedDB work and promise chains run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function setup(time = { now: 1_000_000 }, network = { online: true }) {
  const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: () => time.now });
  const remote = manualFetch();
  const service = new CardService({
    cache,
    fetch: remote.fetch,
    now: () => time.now,
    online: () => network.online,
    concurrency: 4,
  });
  return { cache, remote, service, time, network };
}

describe("CardService", () => {
  it("shows a link as loading while its first fetch runs, then as what it fetched", async () => {
    const { remote, service } = await setup();
    const changed: string[] = [];
    service.subscribe((key) => changed.push(key ?? "all"));
    assert.deepEqual(service.state("https://a.com/"), { status: "loading" });
    await settle();
    assert.deepEqual(remote.asked, ["https://a.com/"]);
    await remote.answer("https://a.com/", page("A"));
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    assert.ok(changed.includes("https://a.com/"));
  });

  it("peeks at a link's state as far as it is known, starting nothing", async () => {
    const { remote, service } = await setup();
    assert.deepEqual(service.peek("https://a.com/"), { status: "loading" });
    await settle();
    assert.deepEqual(remote.asked, []);
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", page("A"));
    assert.deepEqual(service.peek("https://a.com/"), { status: "ready", fetched: page("A") });
    assert.deepEqual(service.peek("https://b.com/"), { status: "loading" });
    await settle();
    assert.deepEqual(remote.asked, ["https://a.com/"]);
  });

  it("shows a file link as ready, caching it as a success", async () => {
    const { cache, remote, service, time } = await setup();
    const file: Fetched = { kind: "file", contentType: "application/pdf", fileName: "a.pdf" };
    service.state("https://a.com/a.pdf");
    await settle();
    await remote.answer("https://a.com/a.pdf", file);
    assert.deepEqual(service.state("https://a.com/a.pdf"), { status: "ready", fetched: file });
    assert.deepEqual((await cache.get("https://a.com/a.pdf"))?.fetched, file);
    time.now += 24 * 60 * 60 * 1000;
    service.state("https://a.com/a.pdf");
    await settle();
    assert.equal(remote.asked.length, 1);
  });

  it("shows a failure and holds off fetching it again for 15 minutes, across restarts", async () => {
    const { cache, remote, service, time } = await setup();
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "HTTP 503" });
    assert.deepEqual(service.state("https://a.com/"), { status: "failed", reason: "HTTP 503" });
    const restarted = manualFetch();
    const again = new CardService({
      cache,
      fetch: restarted.fetch,
      now: () => time.now,
      online: () => true,
      concurrency: 4,
    });
    again.state("https://a.com/");
    await settle();
    assert.deepEqual(again.state("https://a.com/"), { status: "failed", reason: "HTTP 503" });
    assert.deepEqual(restarted.asked, []);
  });

  it("shows a stale success while it fetches the link again, keeping it where that fails", async () => {
    const { cache, remote, service, time } = await setup();
    await cache.putSuccess("https://a.com/", page("Old"));
    time.now += 8 * 24 * 60 * 60 * 1000;
    service.state("https://a.com/");
    await settle();
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("Old") });
    assert.deepEqual(remote.asked, ["https://a.com/"]);
    await remote.answer("https://a.com/", { kind: "failed", reason: "Timed out after 10 seconds" });
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("Old") });
  });

  it("fetches a failed link again when its card is drawn 15 minutes after the failure", async () => {
    const { remote, service, time } = await setup();
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "HTTP 503" });
    time.now += 14 * 60 * 1000;
    service.state("https://a.com/");
    await settle();
    assert.equal(remote.asked.length, 1);
    time.now += 60 * 1000;
    service.state("https://a.com/");
    await settle();
    assert.equal(remote.asked.length, 2);
    await remote.answer("https://a.com/", page("A"));
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
  });

  it("keeps a failure met while the device is offline out of the cache, fetching again once online", async () => {
    const { cache, remote, service, network } = await setup();
    network.online = false;
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", {
      kind: "failed",
      reason: "net::ERR_INTERNET_DISCONNECTED",
    });
    assert.deepEqual(service.state("https://a.com/"), {
      status: "failed",
      reason: "net::ERR_INTERNET_DISCONNECTED",
    });
    await settle();
    assert.equal(remote.asked.length, 1);
    assert.equal(await cache.get("https://a.com/"), undefined);
    network.online = true;
    service.state("https://a.com/");
    await settle();
    assert.equal(remote.asked.length, 2);
    await remote.answer("https://a.com/", page("A"));
    service.state("https://a.com/");
    await settle();
    assert.equal(remote.asked.length, 2, "fetched once online, so fresh for seven days");
  });

  it("holds off fetching for 15 minutes once a link that failed offline fails again online", async () => {
    const { cache, remote, service, time, network } = await setup();
    network.online = false;
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "offline" });
    network.online = true;
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "HTTP 503" });
    assert.equal((await cache.get("https://a.com/"))?.failure?.reason, "HTTP 503");
    service.state("https://a.com/");
    await settle();
    assert.equal(remote.asked.length, 2);
    time.now += 15 * 60 * 1000 + 1;
    service.state("https://a.com/");
    await settle();
    assert.equal(remote.asked.length, 3);
  });

  it("keeps one state and one fetch per cache key, whatever fragment or tracking parameter the URL holds", async () => {
    const { remote, service } = await setup();
    const changed: (string | undefined)[] = [];
    service.subscribe((key) => changed.push(key));
    service.state("https://a.com/p?utm_source=x#top");
    await settle();
    service.state("https://a.com/p#other");
    assert.deepEqual(remote.asked, ["https://a.com/p?utm_source=x#top"]);
    await remote.answer("https://a.com/p?utm_source=x#top", page("P"));
    assert.deepEqual(service.state("https://a.com/p?utm_source=x#top"), {
      status: "ready",
      fetched: page("P"),
    });
    assert.deepEqual(service.state("https://a.com/p#other"), {
      status: "ready",
      fetched: page("P"),
    });
    await settle();
    assert.equal(remote.asked.length, 1);
    assert.deepEqual(changed, ["https://a.com/p"]);
  });

  it("asks listeners to redraw every card, fetching only what a redrawn card finds due", async () => {
    const { remote, service, network } = await setup();
    network.online = false;
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "offline" });
    network.online = true;
    const changed: (string | undefined)[] = [];
    service.subscribe((key) => {
      changed.push(key);
      if (key === undefined) service.state("https://a.com/");
    });
    service.redrawAll();
    await settle();
    assert.deepEqual(changed, [undefined]);
    assert.equal(remote.asked.length, 2);
  });

  it("stops calling a listener once it unsubscribes", async () => {
    const { remote, service } = await setup();
    const changed: (string | undefined)[] = [];
    const unsubscribe = service.subscribe((key) => changed.push(key));
    unsubscribe();
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", page("A"));
    service.redrawAll();
    assert.deepEqual(changed, []);
  });

  it("sends at most the set number of fetches at once", async () => {
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: () => 0 });
    const remote = manualFetch();
    const service = new CardService({
      cache,
      fetch: remote.fetch,
      now: () => 0,
      online: () => true,
      concurrency: 1,
    });
    service.state("https://a.com/");
    service.state("https://b.com/");
    await settle();
    assert.equal(remote.asked.length, 1);
    await remote.answer(remote.asked[0]!, page("first"));
    assert.equal(remote.asked.length, 2);
  });

  it("frees a finished fetch's slot when no fetch waits for it", async () => {
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: () => 0 });
    const remote = manualFetch();
    const service = new CardService({
      cache,
      fetch: remote.fetch,
      now: () => 0,
      online: () => true,
      concurrency: 1,
    });
    const fetching = service.refetch("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", page("A"));
    await fetching;
    void service.refetch("https://b.com/");
    await settle();
    assert.deepEqual(remote.asked, ["https://a.com/", "https://b.com/"]);
  });

  it("never runs more fetches than the set number, whenever a request comes as a fetch finishes", async () => {
    for (let ticks = 0; ticks <= 10; ticks++) {
      const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: () => 0 });
      const resolvers = new Map<string, () => void>();
      let running = 0;
      let most = 0;
      const service = new CardService({
        cache,
        fetch: (url) =>
          new Promise<Fetched>((resolve) => {
            running++;
            most = Math.max(most, running);
            resolvers.set(url, () => {
              running--;
              resolve(page(url));
            });
          }),
        now: () => 0,
        online: () => true,
        concurrency: 1,
      });
      const a = service.refetch("https://a.com/");
      const b = service.refetch("https://b.com/");
      resolvers.get("https://a.com/")?.();
      resolvers.delete("https://a.com/");
      for (let tick = 0; tick < ticks; tick++) await Promise.resolve();
      const c = service.refetch("https://c.com/");
      await settle();
      while (resolvers.size > 0) {
        for (const [url, resolve] of [...resolvers]) {
          resolvers.delete(url);
          resolve();
        }
        await settle();
      }
      await Promise.all([a, b, c]);
      assert.equal(
        most,
        1,
        `${most} fetches ran at once, with a request ${ticks} ticks after one finished`,
      );
    }
  });

  it("fetches again on request despite a remembered failure, recording a new failure", async () => {
    const { cache, remote, service, time } = await setup();
    await cache.putFailure("https://a.com/", "HTTP 503");
    service.state("https://a.com/");
    await settle();
    assert.deepEqual(remote.asked, []);
    const refetching = service.refetch("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", page("A"));
    assert.deepEqual(await refetching, page("A"));
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    const failing = service.refetch("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "offline" });
    assert.deepEqual(await failing, { kind: "failed", reason: "offline" });
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    assert.equal((await cache.get("https://a.com/"))?.failure?.reason, "offline");
    time.now += 16 * 60 * 1000;
    service.state("https://a.com/");
    await settle();
    assert.equal(
      remote.asked.length,
      2,
      "the success is fresh, so the failure's hold ending fetches nothing",
    );
    const restarted = manualFetch();
    const again = new CardService({
      cache,
      fetch: restarted.fetch,
      now: () => time.now,
      online: () => true,
      concurrency: 4,
    });
    again.state("https://a.com/");
    await settle();
    assert.deepEqual(again.state("https://a.com/"), { status: "ready", fetched: page("A") });
    assert.deepEqual(restarted.asked, []);
  });

  it("keeps a cached success on show where a refetch made before the card is drawn fails", async () => {
    const { cache, remote, time } = await setup();
    await cache.putSuccess("https://a.com/", page("A"));
    const restarted = new CardService({
      cache,
      fetch: remote.fetch,
      now: () => time.now,
      online: () => true,
      concurrency: 4,
    });
    const refetching = restarted.refetch("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "HTTP 503" });
    assert.deepEqual(await refetching, { kind: "failed", reason: "HTTP 503" });
    restarted.state("https://a.com/");
    await settle();
    assert.deepEqual(restarted.state("https://a.com/"), { status: "ready", fetched: page("A") });
    assert.deepEqual((await cache.get("https://a.com/"))?.fetched, page("A"));
  });

  it("fetches for a title without waiting out or recording a failure, caching a success", async () => {
    const { cache, remote, service } = await setup();
    await cache.putFailure("https://a.com/", "HTTP 503");
    const failing = service.fetchForTitle("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", { kind: "failed", reason: "offline" });
    assert.deepEqual(await failing, { kind: "failed", reason: "offline" });
    assert.equal((await cache.get("https://a.com/"))?.failure?.reason, "HTTP 503");
    const titling = service.fetchForTitle("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", page("A"));
    assert.deepEqual(await titling, page("A"));
    assert.deepEqual((await cache.get("https://a.com/"))?.fetched, page("A"));
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
  });

  it("fetches a link once where a second request comes while its fetch runs, giving each caller the result", async () => {
    const { remote, service } = await setup();
    service.state("https://a.com/");
    const titling = service.fetchForTitle("https://a.com/");
    const refetching = service.refetch("https://a.com/");
    await settle();
    assert.deepEqual(remote.asked, ["https://a.com/"]);
    await remote.answer("https://a.com/", page("A"));
    assert.deepEqual(await titling, page("A"));
    assert.deepEqual(await refetching, page("A"));
    assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    assert.deepEqual(remote.asked, ["https://a.com/"]);
  });

  it("fetches a link once where it is fetched again while a refetch runs", async () => {
    const { remote, service } = await setup();
    const first = service.refetch("https://a.com/");
    await settle();
    const second = service.refetch("https://a.com/");
    const third = service.fetchForTitle("https://a.com/");
    await settle();
    assert.deepEqual(remote.asked, ["https://a.com/"]);
    await remote.answer("https://a.com/", page("A"));
    assert.deepEqual(await first, page("A"));
    assert.deepEqual(await second, page("A"));
    assert.deepEqual(await third, page("A"));
  });

  it("clears the cache and every state, telling listeners to redraw all", async () => {
    const { cache, remote, service } = await setup();
    service.state("https://a.com/");
    await settle();
    await remote.answer("https://a.com/", page("A"));
    const changed: (string | undefined)[] = [];
    service.subscribe((key) => changed.push(key));
    await service.clear();
    assert.equal(await cache.get("https://a.com/"), undefined);
    assert.deepEqual(changed, [undefined]);
    assert.deepEqual(service.state("https://a.com/"), { status: "loading" });
  });

  describe("when the cache fails", () => {
    /** A cache whose named methods reject, over a working one. */
    async function brokenSetup(broken: ("get" | "putSuccess" | "putFailure")[]) {
      const { cache, remote, time } = await setup();
      const cacheThatFails = Object.create(cache) as Record<string, unknown>;
      for (const method of broken)
        cacheThatFails[method] = () => Promise.reject(new Error("IDB broke"));
      const failing = new CardService({
        cache: cacheThatFails as unknown as typeof cache,
        fetch: remote.fetch,
        now: () => time.now,
        online: () => true,
        concurrency: 4,
      });
      return { remote, service: failing };
    }

    it("shows a successful fetch as ready although the cache cannot read", async () => {
      const { remote, service } = await brokenSetup(["get"]);
      service.state("https://a.com/");
      await settle();
      await remote.answer("https://a.com/", page("A"));
      assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    });

    it("shows a successful fetch as ready although the cache cannot write it", async () => {
      const { remote, service } = await brokenSetup(["putSuccess"]);
      service.state("https://a.com/");
      await settle();
      await remote.answer("https://a.com/", page("A"));
      assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    });

    it("shows a failed fetch as failed although the cache cannot write it", async () => {
      const { remote, service } = await brokenSetup(["putFailure"]);
      service.state("https://a.com/");
      await settle();
      await remote.answer("https://a.com/", { kind: "failed", reason: "HTTP 503" });
      assert.deepEqual(service.state("https://a.com/"), { status: "failed", reason: "HTTP 503" });
    });

    it("does not fetch the link again on each later state() call", async () => {
      const { remote, service } = await brokenSetup(["get", "putSuccess"]);
      service.state("https://a.com/");
      await settle();
      await remote.answer("https://a.com/", page("A"));
      for (let i = 0; i < 3; i++) {
        service.state("https://a.com/");
        await settle();
        await remote.answer("https://a.com/", page("A"));
      }
      assert.deepEqual(remote.asked, ["https://a.com/"]);
    });

    it("makes no fetch for two state() calls in one tick on a link whose cache entry is fresh", async () => {
      const { cache, remote, service, time } = await setup();
      await cache.putSuccess("https://a.com/", page("A"));
      time.now += 1000;
      service.state("https://a.com/");
      service.state("https://a.com/");
      await settle();
      assert.deepEqual(remote.asked, []);
      assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    });

    it("rejects clear() with the cache's error, resetting nothing", async () => {
      const { cache, remote, time } = await setup();
      const cacheThatFails = Object.create(cache) as Record<string, unknown>;
      cacheThatFails.clear = () => Promise.reject(new Error("IDB broke"));
      const service = new CardService({
        cache: cacheThatFails as unknown as typeof cache,
        fetch: remote.fetch,
        now: () => time.now,
        online: () => true,
        concurrency: 4,
      });
      service.state("https://a.com/");
      await settle();
      await remote.answer("https://a.com/", page("A"));
      const told: (string | undefined)[] = [];
      service.subscribe((key) => told.push(key));
      await assert.rejects(service.clear(), /IDB broke/);
      assert.deepEqual(told, []);
      assert.deepEqual(service.state("https://a.com/"), { status: "ready", fetched: page("A") });
    });
  });
});

describe("a page's title fetched and then drawn as a card", () => {
  // The fetcher calls window's timers, which Node gives on globalThis.
  Object.assign(globalThis, { window: globalThis });
  const { DOMParser } = new JSDOM("").window;
  const parseHtml = (html: string) => new DOMParser().parseFromString(html, "text/html");
  const html = "<!doctype html><html><head><title>A</title></head><body></body></html>";

  /** A fake `requestUrl` serving one HTML page at https://a.com/, logging each call. */
  function serve() {
    const calls: string[] = [];
    const request: Request = async ({ url, method }) => {
      calls.push(`${method} ${url}`);
      const ok = url === "https://a.com/";
      const body = new TextEncoder().encode(ok && method === "GET" ? html : "");
      return {
        status: ok ? 200 : 404,
        headers: { "content-type": "text/html" },
        arrayBuffer: body.buffer,
      };
    };
    return { request, calls };
  }

  it("sends the requests of one fetch, on this device and after a restart", async () => {
    const alone = serve();
    await fetchCard("https://a.com/", { request: alone.request, parseHtml });

    const remote = serve();
    const cache = await CardCache.open("cards", { indexedDB: new IDBFactory(), now: () => 0 });
    const deps = {
      cache,
      fetch: (url: string) => fetchCard(url, { request: remote.request, parseHtml }),
      now: () => 0,
      online: () => true,
      concurrency: 4,
    };
    const service = new CardService(deps);
    const fetched = await service.fetchForTitle("https://a.com/");
    assert.equal(fetched.kind === "page" && fetched.title, "A");
    service.state("https://a.com/");
    await settle();
    assert.equal(service.state("https://a.com/").status, "ready");
    const restarted = new CardService(deps);
    restarted.state("https://a.com/");
    await settle();
    assert.equal(restarted.state("https://a.com/").status, "ready");
    assert.deepEqual(remote.calls, alone.calls);
  });
});
