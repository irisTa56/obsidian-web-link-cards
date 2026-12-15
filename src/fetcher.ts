/** The part of Obsidian's `requestUrl` the fetcher uses. */
export type Request = (params: {
  url: string;
  method: "HEAD" | "GET";
  throw: false;
}) => Promise<Response>;

export interface Response {
  status: number;
  headers: Record<string, string>;
  arrayBuffer: ArrayBuffer;
}

export interface FetchDeps {
  request: Request;
  parseHtml: (html: string) => Document;
}

/** What a fetch gives a card. */
export type Fetched =
  | Page
  | {
      kind: "file";
      contentType: string;
      /** The decoded last segment of the URL's path, where it is not empty. */
      fileName?: string;
    }
  | { kind: "failed"; reason: string };

export interface Page {
  kind: "page";
  /** The first of `og:title` and `<title>` that is not empty. */
  title?: string;
  description?: string;
  /** URLs to try for the image, in order. */
  images: string[];
  /** URLs to try for the icon, in order. */
  icons: string[];
}

const HTML_TYPES = new Set(["text/html", "application/xhtml+xml"]);

export async function fetchCard(url: string, deps: FetchDeps): Promise<Fetched> {
  const href = new URL(url).href;
  const head = await send(deps.request, href, "HEAD");
  const headType = typeof head === "string" ? undefined : contentType(head);
  if (typeof head !== "string" && isOk(head) && headType && !HTML_TYPES.has(headType)) {
    return file(headType, href);
  }
  const get = await send(deps.request, href, "GET");
  if (typeof get === "string") return { kind: "failed", reason: get };
  if (!isOk(get)) return { kind: "failed", reason: `HTTP ${get.status}` };
  const getType = contentType(get);
  if (getType && !HTML_TYPES.has(getType)) {
    return file(getType, href);
  }
  const html = decode(get.arrayBuffer, header(get, "content-type"));
  return readPage(deps.parseHtml(html), href);
}

/** A request takes at most this long, counted from when it is sent. */
export const TIMEOUT_MS = 10_000;

/** Sends a request, giving its response, or the reason it failed. */
async function send(
  request: Request,
  url: string,
  method: "HEAD" | "GET",
): Promise<Response | string> {
  let timer: number | undefined;
  const timeout = new Promise<string>((resolve) => {
    timer = window.setTimeout(
      () => resolve(`Timed out after ${TIMEOUT_MS / 1000} seconds`),
      TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([request({ url, method, throw: false }), timeout]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return reason || "The request failed";
  } finally {
    window.clearTimeout(timer);
  }
}

function isOk(response: Response): boolean {
  return response.status >= 200 && response.status < 300;
}

function readPage(doc: Document, href: string): Page {
  const page: Page = { kind: "page", images: [], icons: [] };
  const title = meta(doc, "og:title") ?? htmlTitle(doc);
  if (title !== undefined) page.title = title;
  const description = meta(doc, "og:description") ?? meta(doc, "description");
  if (description !== undefined) page.description = description;
  const { named, ownUrl } = resolvers(doc, href);
  const image = meta(doc, "og:image");
  if (image !== undefined) page.images = unique(named(image));
  page.icons = unique(declaredIcons(doc).flatMap(named));
  if (page.icons.length === 0) page.icons = unique(ownUrl("/favicon.ico"));
  return page;
}

/** The URLs once each, in the order they first appear. */
function unique(urls: string[]): string[] {
  return [...new Set(urls)];
}

/**
 * Resolves a URL into the URLs to try. `ownUrl` resolves against the URL as
 * written and then, for a relative one, against the page's canonical address
 * where that is absolute and on another host, since a redirect may have moved
 * the page. `named`, for a URL the page names, resolves against the page's
 * `<base href>` where it gives one, and otherwise as `ownUrl` does; the
 * `/favicon.ico` fallback goes through `ownUrl`, as a browser resolves it
 * against the page's own URL.
 */
function resolvers(
  doc: Document,
  href: string,
): { named: (ref: string) => string[]; ownUrl: (ref: string) => string[] } {
  const canonical = [
    doc.querySelector('link[rel~="canonical"][href]')?.getAttribute("href")?.trim(),
    meta(doc, "og:url"),
  ].find((value) => value && parse(value) !== undefined);
  const other = canonical && new URL(canonical).host !== new URL(href).host ? canonical : undefined;
  const ownUrl = (ref: string) => {
    const urls = [parse(ref, href)];
    if (other && parse(ref) === undefined) urls.push(parse(ref, other));
    return urls.filter(isLoadable);
  };
  const base = doc.querySelector("base[href]")?.getAttribute("href")?.trim();
  const baseUrl = base ? parse(base, href) : undefined;
  const named = baseUrl ? (ref: string) => [parse(ref, baseUrl)].filter(isLoadable) : ownUrl;
  return { named, ownUrl };
}

/** The URL as an absolute href, or undefined where it does not parse. */
function parse(ref: string, base?: string): string | undefined {
  try {
    return new URL(ref, base).href;
  } catch {
    return undefined;
  }
}

/**
 * Whether a card may load the URL as an image: `http`, `https` or a `data:`
 * image, never a scheme such as `file:` that reaches the machine.
 */
function isLoadable(value: string | undefined): value is string {
  return value !== undefined && /^(?:https?:|data:image\/)/i.test(value);
}

/** The hrefs of the page's icon links, the largest declared size first. */
function declaredIcons(doc: Document): string[] {
  const icons: { href: string; size: number }[] = [];
  for (const link of doc.querySelectorAll("link[rel][href]")) {
    const rels = (link.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
    if (!rels.some((rel) => rel === "icon" || rel.startsWith("apple-touch-icon"))) continue;
    const href = link.getAttribute("href")?.trim();
    if (href) icons.push({ href, size: largestSize(link.getAttribute("sizes") ?? "") });
  }
  return icons.sort((a, b) => b.size - a.size).map(({ href }) => href);
}

/** The largest size a `sizes` attribute lists; `any`, a vector, ranks above all. */
function largestSize(sizes: string): number {
  let largest = 0;
  for (const size of sizes.toLowerCase().split(/\s+/)) {
    if (size === "any") return Number.POSITIVE_INFINITY;
    const width = Number.parseInt(size.split("x")[0] ?? "", 10);
    if (width > largest) largest = width;
  }
  return largest;
}

/**
 * The content of the first `<meta>` with the property or name, in any case,
 * where not empty.
 */
function meta(doc: Document, key: string): string | undefined {
  for (const element of doc.querySelectorAll(`meta[property="${key}" i], meta[name="${key}" i]`)) {
    const content = element.getAttribute("content")?.trim();
    if (content) return content;
  }
  return undefined;
}

const XHTML = "http://www.w3.org/1999/xhtml";

/**
 * The page's first `<title>` that is not blank: the head's, else the body's,
 * never an svg's.
 */
function htmlTitle(doc: Document): string | undefined {
  // An SVG's own <title> is in the SVG namespace, and the head comes first.
  for (const element of doc.getElementsByTagName("title")) {
    if (element.namespaceURI !== XHTML) continue;
    const value = element.textContent?.trim();
    if (value) return value;
  }
  return undefined;
}

function header(response: Response, name: string): string | undefined {
  for (const [key, value] of Object.entries(response.headers)) {
    if (key.toLowerCase() === name) return value;
  }
  return undefined;
}

function contentType(response: Response): string | undefined {
  return header(response, "content-type")?.split(";")[0]?.trim().toLowerCase() || undefined;
}

/**
 * Decodes the page by the charset its Content-Type names, else the one a
 * `<meta>` near its start names, else as UTF-8. A `<meta>` naming UTF-16 is
 * read as UTF-8, as HTML's prescan does, since markup it was found in by
 * reading bytes as ASCII is not UTF-16.
 */
function decode(body: ArrayBuffer, type: string | undefined): string {
  const start = new TextDecoder("windows-1252").decode(body.slice(0, 2048));
  const fromMeta = decoder(/<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(start)?.[1]);
  return (
    decoder(charsetIn(type ?? "")) ??
    (fromMeta?.encoding.startsWith("utf-16") ? undefined : fromMeta) ??
    new TextDecoder()
  ).decode(body);
}

/** A decoder for the charset label, or undefined where there is none or it is unknown. */
function decoder(label: string | undefined): TextDecoder | undefined {
  if (!label) return undefined;
  try {
    return new TextDecoder(label);
  } catch {
    return undefined;
  }
}

function charsetIn(type: string): string | undefined {
  return /;\s*charset\s*=\s*["']?([\w.:-]+)/i.exec(type)?.[1];
}

function file(contentType: string, href: string): Fetched {
  const segment = new URL(href).pathname.split("/").pop() ?? "";
  if (!segment) return { kind: "file", contentType };
  let fileName = segment;
  try {
    fileName = decodeURIComponent(segment);
  } catch {
    // A malformed escape: keep the segment as written.
  }
  return { kind: "file", contentType, fileName };
}
