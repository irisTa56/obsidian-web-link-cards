import type { Fetched, Page } from "./fetcher.ts";

/** Query parameters that track a visit and pick no content. */
const TRACKING = /^(?:utm_.*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|yclid|_hsenc|_hsmi)$/i;

/** The key a URL's entry is cached under: no fragment, no tracking parameters. */
export function cacheKey(url: string): string {
  const parsed = new URL(url);
  parsed.hash = "";
  // The kept parameters stay as written, as `searchParams` would encode them anew.
  const kept = parsed.search
    .slice(1)
    .split("&")
    .filter((pair) => pair !== "" && !TRACKING.test(pair.split("=")[0] ?? ""));
  parsed.search = kept.join("&");
  return parsed.href;
}

/** A fetch that gave a card its content. */
export type Success = Page | Extract<Fetched, { kind: "file" }>;

export interface Entry {
  key: string;
  fetched?: Success;
  /** When `fetched` was fetched. */
  fetchedAt?: number;
  /** The last failed fetch, kept beside an earlier success rather than over it. */
  failure?: { reason: string; at: number };
  /** When the entry was last read or written, for dropping the least recently used. */
  usedAt: number;
}

export interface CacheDeps {
  indexedDB: IDBFactory;
  now: () => number;
}

const STORE = "entries";

/** The most entries kept on a device. */
export const MAX_ENTRIES = 2000;

/** How long a success is drawn before it is fetched again. */
export const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
/** How long a failure holds off the next fetch. */
export const FAILURE_MS = 15 * 60 * 1000;

/**
 * Whether the link should be fetched now: it has no entry, or its last success
 * is older than seven days, unless a failure in the last 15 minutes holds it off.
 */
export function shouldFetch(
  entry: Pick<Entry, "fetchedAt" | "failure"> | undefined,
  now: number,
): boolean {
  if (!entry) return true;
  if (entry.failure && now - entry.failure.at < FAILURE_MS) return false;
  return entry.fetchedAt === undefined || now - entry.fetchedAt > FRESH_MS;
}

/** What is fetched, cached per device in IndexedDB. */
export class CardCache {
  private readonly db: IDBDatabase;
  private readonly now: () => number;

  private constructor(db: IDBDatabase, now: () => number) {
    this.db = db;
    this.now = now;
  }

  static open(name: string, deps: CacheDeps): Promise<CardCache> {
    return new Promise((resolve, reject) => {
      const request = deps.indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("usedAt", "usedAt");
      };
      request.onsuccess = () => resolve(new CardCache(request.result, deps.now));
      request.onerror = () => reject(request.error ?? new Error("IndexedDB failed to open"));
    });
  }

  close(): void {
    this.db.close();
  }

  /** The URL's entry, marked as used now. */
  async get(url: string): Promise<Entry | undefined> {
    const entry = await this.peek(url);
    if (!entry) return undefined;
    entry.usedAt = this.now();
    await this.run("readwrite", (store) => store.put(entry));
    return entry;
  }

  async clear(): Promise<void> {
    await this.run("readwrite", (store) => store.clear());
  }

  private peek(url: string): Promise<Entry | undefined> {
    return this.run<Entry | undefined>("readonly", (store) => store.get(cacheKey(url)));
  }

  /**
   * Writes the entry and drops the least recently used past the cap, in one
   * transaction, so writes that run together each count what the last left.
   */
  private write(entry: Entry): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const transaction = this.db.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      store.put(entry);
      const count = store.count();
      count.onsuccess = () => {
        let excess = count.result - MAX_ENTRIES;
        if (excess <= 0) return;
        const cursor = store.index("usedAt").openCursor();
        cursor.onsuccess = () => {
          const at = cursor.result;
          if (!at || excess <= 0) return;
          at.delete();
          excess--;
          at.continue();
        };
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB failed"));
      transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB aborted"));
    });
  }

  async putSuccess(url: string, fetched: Success): Promise<void> {
    const now = this.now();
    await this.write({ key: cacheKey(url), fetched, fetchedAt: now, usedAt: now });
  }

  /** Records a failed fetch beside, never over, an earlier success. */
  async putFailure(url: string, reason: string): Promise<void> {
    const key = cacheKey(url);
    const now = this.now();
    const earlier = await this.peek(url);
    await this.write({ ...earlier, key, failure: { reason, at: now }, usedAt: now });
  }

  private run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(STORE, mode);
      const request = act(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result as T);
      transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB failed"));
      transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB aborted"));
    });
  }
}
