import { type CardCache, cacheKey, type Entry, type Success, shouldFetch } from "./cache.ts";
import type { Fetched } from "./fetcher.ts";

/** What a card draws for its link. */
export type CardState =
  | { status: "loading" }
  | { status: "ready"; fetched: Success }
  | { status: "failed"; reason: string };

export interface ServiceDeps {
  /** The device's cache, or none where IndexedDB could not be opened. */
  cache: CardCache | undefined;
  fetch: (url: string) => Promise<Fetched>;
  now: () => number;
  /** Whether the device has a network connection. */
  online: () => boolean;
  /** The most fetches run at once; the rest wait to be sent. */
  concurrency: number;
}

/** Keeps each link's card state, fetching and caching as the rules say. */
export class CardService {
  private readonly deps: ServiceDeps;
  private readonly states = new Map<string, CardState>();
  /**
   * When each known link was last fetched, and its failure since, as the cache
   * keeps them; a failure met offline is kept here alone.
   */
  private readonly times = new Map<
    string,
    Pick<Entry, "fetchedAt" | "failure"> & { offline?: boolean }
  >();
  /** The links being loaded or fetched now. */
  private readonly busy = new Set<string>();
  /** The fetch running for each link, which a second request for it joins. */
  private readonly inFlight = new Map<string, Promise<Fetched>>();
  private readonly listeners = new Set<(key: string | undefined) => void>();
  private readonly waiting: (() => void)[] = [];
  private running = 0;

  constructor(deps: ServiceDeps) {
    this.deps = deps;
  }

  /**
   * The link's state as far as it is known, starting nothing: loading, too,
   * where nothing has started to load it.
   */
  peek(url: string): CardState {
    return this.states.get(cacheKey(url)) ?? { status: "loading" };
  }

  /** The link's state, starting to load it where nothing has yet. */
  state(url: string): CardState {
    const key = cacheKey(url);
    const known = this.states.get(key);
    if (known) {
      // A card drawn again in the same session follows the cache's rules too.
      if (!this.busy.has(key) && this.due(key)) {
        void this.guard(key, () => this.fetchNow(url, { recordFailure: true }));
      }
      return known;
    }
    const loading: CardState = { status: "loading" };
    this.states.set(key, loading);
    void this.guard(key, () => this.load(url, key));
    return loading;
  }

  /**
   * Calls the listener with a link's cache key whenever its state changes, and
   * with none where every state did.
   */
  subscribe(listener: (key: string | undefined) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Fetches the link now, whatever failure is remembered, and gives what the
   * fetch returned; a failure is recorded, and never replaces a success.
   */
  refetch(url: string): Promise<Fetched> {
    return this.guard(cacheKey(url), () => this.fetchNow(url, { recordFailure: true }));
  }

  /**
   * Fetches the link now for the page's title, whatever failure is remembered;
   * a success replaces what the cache holds, and a failure is not recorded.
   */
  fetchForTitle(url: string): Promise<Fetched> {
    return this.guard(cacheKey(url), () => this.fetchNow(url, { recordFailure: false }));
  }

  /**
   * Asks every listener to redraw all its cards, so the cards on screen fetch
   * what has come due, such as a link that failed while the device was offline.
   */
  redrawAll(): void {
    for (const listener of this.listeners) listener(undefined);
  }

  /** Clears the device's cache, so every card fetches its link again. */
  async clear(): Promise<void> {
    await this.deps.cache?.clear();
    this.states.clear();
    this.redrawAll();
  }

  /**
   * Whether a known link is to be fetched again: as the cache's rules say, or,
   * where it last failed while the device was offline, once it is online.
   */
  private due(key: string): boolean {
    const times = this.times.get(key);
    if (times?.offline) return this.deps.online();
    return shouldFetch(times, this.deps.now());
  }

  /** Runs the link's load or fetch, marking it busy meanwhile. */
  private async guard<T>(key: string, task: () => Promise<T>): Promise<T> {
    this.busy.add(key);
    try {
      return await task();
    } finally {
      this.busy.delete(key);
    }
  }

  private async load(url: string, key: string): Promise<void> {
    const entry = await this.cached(() => this.deps.cache?.get(url));
    this.times.set(key, { fetchedAt: entry?.fetchedAt, failure: entry?.failure });
    if (entry?.fetched) this.set(key, { status: "ready", fetched: entry.fetched });
    else if (entry?.failure) this.set(key, { status: "failed", reason: entry.failure.reason });
    if (shouldFetch(entry, this.deps.now())) await this.fetchNow(url, { recordFailure: true });
  }

  private async fetchNow(url: string, options: { recordFailure: boolean }): Promise<Fetched> {
    const key = cacheKey(url);
    let running = this.inFlight.get(key);
    if (!running) {
      running = this.queued(() => this.deps.fetch(url)).finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, running);
    }
    const fetched = await running;
    if (fetched.kind !== "failed") {
      this.times.set(key, { fetchedAt: this.deps.now() });
      this.set(key, { status: "ready", fetched });
      await this.cached(() => this.deps.cache?.putSuccess(url, fetched));
    } else if (options.recordFailure) {
      const failure = { reason: fetched.reason, at: this.deps.now() };
      // A failure met offline says nothing of the site, so it is not remembered
      // past this session, and the link is fetched again once the device is online.
      const offline = !this.deps.online();
      this.times.set(key, { ...this.times.get(key), failure, offline });
      if (!offline) await this.cached(() => this.deps.cache?.putFailure(url, fetched.reason));
      // A link no card has drawn yet is left to `load`, which finds any earlier
      // success in the cache.
      const shown = this.states.get(key);
      if (shown && shown.status !== "ready") {
        this.set(key, { status: "failed", reason: fetched.reason });
      }
    }
    return fetched;
  }

  /**
   * Runs a cache operation, giving nothing where it fails, so a card still
   * shows what its fetch gave when the device's cache cannot be read or written.
   */
  private async cached<T>(operation: () => Promise<T> | undefined): Promise<T | undefined> {
    try {
      return await operation();
    } catch (error) {
      console.error("Web Link Cards: the card cache failed", error);
      return undefined;
    }
  }

  private set(key: string, state: CardState): void {
    this.states.set(key, state);
    for (const listener of this.listeners) listener(key);
  }

  /** Runs the task once fewer than `concurrency` others run. */
  private async queued<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.deps.concurrency) {
      // A finishing task hands its slot over, so no request can take it first.
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running++;
    }
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }
}
