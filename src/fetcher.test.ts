import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { fetchCard, type Request, type Response } from "./fetcher.ts";

// The plugin calls window's timers, as Obsidian's popout windows need; Node has
// no window, so the tests give it one whose timers are the mocked globals.
Object.assign(globalThis, { window: globalThis });

const { DOMParser } = new JSDOM("").window;
const parseHtml = (html: string) => new DOMParser().parseFromString(html, "text/html");

type Route = Response | "timeout" | Error;

/** A fake `requestUrl` answering from routes keyed by method and URL, logging each call. */
function fakeRequest(routes: Record<string, Route>) {
  const calls: string[] = [];
  const request: Request = async ({ url, method }) => {
    const key = `${method} ${url}`;
    calls.push(key);
    const route = routes[key];
    if (route === undefined) return response(404, "text/html", "");
    if (route === "timeout") return new Promise<Response>(() => {});
    if (route instanceof Error) throw route;
    return route;
  };
  return { request, calls };
}

function response(
  status: number,
  contentType: string | undefined,
  body: string | Uint8Array,
): Response {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  const headers: Record<string, string> = {};
  if (contentType !== undefined) headers["content-type"] = contentType;
  return { status, headers, arrayBuffer: bytes.slice().buffer };
}

/** Fetches a page served as HTML at https://a.com/ with the given markup. */
async function fetchPage(html: string, contentType = "text/html") {
  const { request } = fakeRequest({
    "HEAD https://a.com/": response(200, contentType, ""),
    "GET https://a.com/": response(200, contentType, html),
  });
  return fetchCard("https://a.com/", { request, parseHtml });
}

describe("fetchCard", () => {
  it("ends with the HEAD where it succeeds with a type that is not HTML", async () => {
    const { request, calls } = fakeRequest({
      "HEAD https://a.com/docs/My%20Report.pdf": response(200, "application/pdf", ""),
    });
    const card = await fetchCard("https://a.com/docs/My%20Report.pdf", { request, parseHtml });
    assert.deepEqual(card, {
      kind: "file",
      contentType: "application/pdf",
      fileName: "My Report.pdf",
    });
    assert.deepEqual(calls, ["HEAD https://a.com/docs/My%20Report.pdf"]);
  });

  it("reads a page's Open Graph tags after a HEAD that gives HTML", async () => {
    const page = `<!doctype html><html><head>
      <title>Page title</title>
      <meta property="og:title" content="OG title">
      <meta property="og:description" content="OG description">
      <meta property="og:image" content="https://cdn.a.com/og.png">
    </head><body></body></html>`;
    const { request, calls } = fakeRequest({
      "HEAD https://a.com/": response(200, "text/html; charset=utf-8", ""),
      "GET https://a.com/": response(200, "text/html; charset=utf-8", page),
    });
    const card = await fetchCard("https://a.com", { request, parseHtml });
    assert.deepEqual(card, {
      kind: "page",
      title: "OG title",
      description: "OG description",
      images: ["https://cdn.a.com/og.png"],
      icons: ["https://a.com/favicon.ico"],
    });
    assert.deepEqual(calls, ["HEAD https://a.com/", "GET https://a.com/"]);
  });

  it("takes the meta description where og:description is absent or empty", async () => {
    for (const og of ["", '<meta property="og:description" content=" ">']) {
      const card = await fetchPage(
        `<head>${og}<meta name="description" content="Meta description"></head>`,
      );
      assert.equal(card.kind === "page" && card.description, "Meta description", og);
    }
  });

  it("skips an empty meta for a later one of the same key", async () => {
    const card = await fetchPage(`<head><meta property="og:image" content="">
      <meta property="og:image" content="/og.png"></head>`);
    assert.deepEqual(card.kind === "page" && card.images, ["https://a.com/og.png"]);
  });

  it("takes og:description over the meta description where both are given", async () => {
    const card = await fetchPage(`<head><meta name="description" content="Meta">
      <meta property="og:description" content="Open Graph"></head>`);
    assert.equal(card.kind === "page" && card.description, "Open Graph");
  });

  it("trims the title, and gives none where the title is blank", async () => {
    const trimmed = await fetchPage("<head><title>\n  Foo\n</title></head>");
    assert.equal(trimmed.kind === "page" && trimmed.title, "Foo");
    const blank = await fetchPage("<head><title> </title></head>");
    assert.ok(blank.kind === "page" && !("title" in blank));
  });

  it("takes the first page title that is not blank, whether the head's is empty or only whitespace", async () => {
    for (const blank of ["<title></title>", "<title> </title>"]) {
      const card = await fetchPage(`<head>${blank}</head><body><title>Body</title></body>`);
      assert.equal(card.kind === "page" ? card.title : "not a page", "Body", blank);
    }
  });

  it("reads Open Graph tags from the body of a page that closes its head early", async () => {
    const card = await fetchPage(`<html><head><title>YouTube</title></head>
      <body><title>Video - YouTube</title>
      <meta property="og:title" content="Video">
      <meta property="og:description" content="About the video">
      <meta property="og:image" content="https://i.ytimg.com/v.jpg"></body></html>`);
    assert.deepEqual(card.kind === "page" && [card.title, card.description, card.images], [
      "Video",
      "About the video",
      ["https://i.ytimg.com/v.jpg"],
    ]);
  });

  it("takes the title from the head, else the body, never from inside an svg", async () => {
    const titles = {
      "<head><title>Head</title></head><body><title>Body</title></body>": "Head",
      "<head></head><body><svg><title>Close</title></svg><title>Body</title></body>": "Body",
      "<head></head><body><svg><title>Close</title></svg></body>": undefined,
    };
    for (const [html, title] of Object.entries(titles)) {
      const card = await fetchPage(html);
      assert.equal(card.kind === "page" ? card.title : "not a page", title, html);
    }
  });

  it("fails with the HTTP status where the GET is not answered with success", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/": response(403, "text/html", ""),
      "GET https://a.com/": response(403, "text/html", "<title>Forbidden</title>"),
    });
    assert.deepEqual(await fetchCard("https://a.com/", { request, parseHtml }), {
      kind: "failed",
      reason: "HTTP 403",
    });
  });

  it("reads only a 2xx answer as success, for the HEAD and the GET", async () => {
    const { request, calls } = fakeRequest({
      "HEAD https://a.com/": response(304, "text/plain", ""),
      "GET https://a.com/": response(304, "text/html", "<title>301 Moved</title>"),
    });
    assert.deepEqual(await fetchCard("https://a.com/", { request, parseHtml }), {
      kind: "failed",
      reason: "HTTP 304",
    });
    assert.deepEqual(calls, ["HEAD https://a.com/", "GET https://a.com/"]);
    const early = fakeRequest({
      "HEAD https://a.com/": response(199, "text/plain", ""),
      "GET https://a.com/": response(199, "text/html", "<title>Early</title>"),
    });
    assert.deepEqual(await fetchCard("https://a.com/", { request: early.request, parseHtml }), {
      kind: "failed",
      reason: "HTTP 199",
    });
  });

  it("draws from the GET where the HEAD answers an HTTP error, whatever its type", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/": response(405, "application/json", ""),
      "GET https://a.com/": response(200, "text/html", "<title>From GET</title>"),
    });
    const card = await fetchCard("https://a.com/", { request, parseHtml });
    assert.equal(card.kind === "page" ? card.title : card.kind, "From GET");
  });

  it("draws from the GET where the HEAD succeeds with no Content-Type", async () => {
    const { request, calls } = fakeRequest({
      "HEAD https://a.com/": response(200, undefined, ""),
      "GET https://a.com/": response(200, "text/html", "<title>From GET</title>"),
    });
    const card = await fetchCard("https://a.com/", { request, parseHtml });
    assert.equal(card.kind === "page" && card.title, "From GET");
    assert.deepEqual(calls, ["HEAD https://a.com/", "GET https://a.com/"]);
  });

  it("fails with the time limit as its reason where the GET times out", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { request } = fakeRequest({
      "HEAD https://a.com/": response(405, "text/html", ""),
      "GET https://a.com/": "timeout",
    });
    // The GET's timer is set before the GET is sent, so tick once it is.
    let sent: () => void = () => {};
    const getSent = new Promise<void>((resolve) => {
      sent = resolve;
    });
    const fetching = fetchCard("https://a.com/", {
      request: (params) => {
        if (params.method === "GET") sent();
        return request(params);
      },
      parseHtml,
    });
    await getSent;
    t.mock.timers.tick(10_000);
    assert.deepEqual(await fetching, { kind: "failed", reason: "Timed out after 10 seconds" });
  });

  it("fails with the error's message as its reason where the GET throws", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/": response(405, "text/html", ""),
      "GET https://a.com/": new Error("net::ERR_NAME_NOT_RESOLVED"),
    });
    assert.deepEqual(await fetchCard("https://a.com/", { request, parseHtml }), {
      kind: "failed",
      reason: "net::ERR_NAME_NOT_RESOLVED",
    });
  });

  it("fails with a reason that is not empty where the GET throws an error with no message", async () => {
    for (const head of [new Error("net::ERR_CONNECTION_RESET"), response(405, "text/html", "")]) {
      const { request } = fakeRequest({
        "HEAD https://a.com/": head,
        "GET https://a.com/": new Error(""),
      });
      const card = await fetchCard("https://a.com/", { request, parseHtml });
      assert.equal(card.kind, "failed");
      assert.ok(card.kind === "failed" && card.reason !== "", JSON.stringify(card));
    }
  });

  it("draws from the GET where the HEAD fails to connect or times out", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    for (const head of [new Error("net::ERR_CONNECTION_RESET"), "timeout" as const]) {
      const { request, calls } = fakeRequest({
        "HEAD https://a.com/": head,
        "GET https://a.com/": response(200, "text/html", "<title>From GET</title>"),
      });
      const fetching = fetchCard("https://a.com/", { request, parseHtml });
      t.mock.timers.tick(10_000);
      const card = await fetching;
      assert.equal(card.kind === "page" && card.title, "From GET", String(head));
      assert.deepEqual(calls, ["HEAD https://a.com/", "GET https://a.com/"]);
    }
  });

  it("decodes the page by the charset its Content-Type names, else its meta, else as UTF-8", async () => {
    const sjis = Uint8Array.from([0x93, 0xfa, 0x96, 0x7b]); // 日本 in Shift_JIS
    const utf8 = new TextEncoder().encode("日本");
    const page = (head: string, title: Uint8Array) =>
      Uint8Array.from([
        ...new TextEncoder().encode(`<head>${head}<title>`),
        ...title,
        ...new TextEncoder().encode("</title></head>"),
      ]);
    const cases: [string, Uint8Array][] = [
      ["text/html; charset=Shift_JIS", page("", sjis)],
      ["text/html; charset=Shift_JIS", page('<meta charset="utf-8">', sjis)],
      ["text/html", page('<meta charset="shift_jis">', sjis)],
      [
        "text/html",
        page('<meta http-equiv="Content-Type" content="text/html; charset=Shift_JIS">', sjis),
      ],
      ["text/html", page("", utf8)],
      ["text/html; charset=no-such-charset", page("", utf8)],
    ];
    for (const [type, body] of cases) {
      const { request } = fakeRequest({
        "HEAD https://a.com/": response(200, type, ""),
        "GET https://a.com/": response(200, type, body),
      });
      const card = await fetchCard("https://a.com/", { request, parseHtml });
      assert.equal(card.kind === "page" && card.title, "日本", type);
    }
  });

  it("tries the icons the page declares, largest first, and /favicon.ico only where it declares none", async () => {
    const declared = await fetchPage(`<head>
      <link rel="icon" href="/16.png" sizes="16x16">
      <link rel="shortcut icon" href="/unsized.ico">
      <link rel="apple-touch-icon" href="/180.png" sizes="180x180">
      <link rel="icon" href="/32.png" sizes="16x16 32x32">
      <link rel="stylesheet" href="/style.css">
    </head>`);
    assert.deepEqual(declared.kind === "page" && declared.icons, [
      "https://a.com/180.png",
      "https://a.com/32.png",
      "https://a.com/16.png",
      "https://a.com/unsized.ico",
    ]);
    const none = await fetchPage("<head></head>");
    assert.deepEqual(none.kind === "page" && none.icons, ["https://a.com/favicon.ico"]);
  });

  it("ranks an icon declared with sizes=any, a vector, before a 32x32 one", async () => {
    const card = await fetchPage(`<head>
      <link rel="icon" href="/32.png" sizes="32x32">
      <link rel="icon" href="/vector.svg" sizes="any">
    </head>`);
    assert.deepEqual(card.kind === "page" && card.icons, [
      "https://a.com/vector.svg",
      "https://a.com/32.png",
    ]);
  });

  it("resolves relative image and icon URLs against the base href where the page gives one", async () => {
    const card = await fetchPage(`<head><base href="https://static.a.com/x/">
      <link rel="canonical" href="https://www.b.com/page">
      <link rel="icon" href="i.png"><meta property="og:image" content="og.png"></head>`);
    assert.deepEqual(card.kind === "page" && [card.icons, card.images], [
      ["https://static.a.com/x/i.png"],
      ["https://static.a.com/x/og.png"],
    ]);
  });

  it("resolves a relative base href against the page's URL", async () => {
    const rooted = await fetchPage(
      `<head><base href="/static/"><link rel="icon" href="i.png"></head>`,
    );
    assert.deepEqual(rooted.kind === "page" && rooted.icons, ["https://a.com/static/i.png"]);
    const { request } = fakeRequest({
      "HEAD https://a.com/p/q": response(200, "text/html", ""),
      "GET https://a.com/p/q": response(
        200,
        "text/html",
        `<head><base href="s/"><link rel="icon" href="i.png"></head>`,
      ),
    });
    const nested = await fetchCard("https://a.com/p/q", { request, parseHtml });
    assert.deepEqual(nested.kind === "page" && nested.icons, ["https://a.com/p/s/i.png"]);
  });

  it("tries a relative URL against an absolute canonical address on another host after the URL as written", async () => {
    const cases = {
      '<link rel="canonical" href="https://www.b.com/page">': [
        "https://a.com/i.png",
        "https://www.b.com/i.png",
      ],
      '<meta property="og:url" content="https://www.b.com/page">': [
        "https://a.com/i.png",
        "https://www.b.com/i.png",
      ],
      '<link rel="canonical" href="https://a.com/other">': ["https://a.com/i.png"],
      '<link rel="canonical" href="/other">': ["https://a.com/i.png"],
    };
    for (const [canonical, icons] of Object.entries(cases)) {
      const card = await fetchPage(`<head>${canonical}<link rel="icon" href="/i.png"></head>`);
      assert.deepEqual(card.kind === "page" && card.icons, icons, canonical);
    }
    const absolute = await fetchPage(`<head><link rel="canonical" href="https://www.b.com/">
      <link rel="icon" href="https://cdn.c.com/i.png"></head>`);
    assert.deepEqual(absolute.kind === "page" && absolute.icons, ["https://cdn.c.com/i.png"]);
    const fallback = await fetchPage(
      '<head><link rel="canonical" href="https://www.b.com/"></head>',
    );
    assert.deepEqual(fallback.kind === "page" && fallback.icons, [
      "https://a.com/favicon.ico",
      "https://www.b.com/favicon.ico",
    ]);
  });

  it("tries /favicon.ico against the page's own URL and the canonical address, never against the base href", async () => {
    const base = '<base href="https://cdn.x.com/s/">';
    const only = await fetchPage(`<head>${base}</head>`);
    assert.deepEqual(only.kind === "page" && only.icons, ["https://a.com/favicon.ico"]);
    const withCanonical = await fetchPage(
      `<head>${base}<link rel="canonical" href="https://www.b.com/page"></head>`,
    );
    assert.deepEqual(withCanonical.kind === "page" && withCanonical.icons, [
      "https://a.com/favicon.ico",
      "https://www.b.com/favicon.ico",
    ]);
  });

  it("keeps a URL resolved against a base href of another scheme from the image and the icons", async () => {
    const card = await fetchPage(`<head><base href="file:///etc/">
      <link rel="icon" href="i.png"><meta property="og:image" content="passwd"></head>`);
    assert.ok(card.kind === "page");
    assert.deepEqual(card.images, []);
    assert.deepEqual(
      card.icons.filter((url) => !/^https?:/.test(url)),
      [],
    );
  });

  it("tries no canonical address on the page's own host", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/blog/post": response(200, "text/html", ""),
      "GET https://a.com/blog/post": response(
        200,
        "text/html",
        `<head><link rel="canonical" href="https://a.com/">
        <meta property="og:image" content="img.png"></head>`,
      ),
    });
    const card = await fetchCard("https://a.com/blog/post", { request, parseHtml });
    assert.deepEqual(card.kind === "page" && card.images, ["https://a.com/blog/img.png"]);
  });

  it("takes apple-touch-icon-precomposed as an apple-touch-icon", async () => {
    const card = await fetchPage(
      `<head><link rel="apple-touch-icon-precomposed" href="/t.png"></head>`,
    );
    assert.deepEqual(card.kind === "page" && card.icons, ["https://a.com/t.png"]);
  });

  it("keeps only http, https and data: image URLs for the image and the icon", async () => {
    const card = await fetchPage(`<head>
      <meta property="og:image" content="file:///etc/passwd">
      <link rel="icon" href="javascript:alert(1)" sizes="64x64">
      <link rel="icon" href="data:image/png;base64,iVBORw0KGgo=" sizes="32x32">
      <link rel="icon" href="data:text/html,hi" sizes="24x24">
      <link rel="icon" href="http://a.com/16.png" sizes="16x16"></head>`);
    assert.deepEqual(card.kind === "page" && [card.images, card.icons], [
      [],
      ["data:image/png;base64,iVBORw0KGgo=", "http://a.com/16.png"],
    ]);
  });

  it("makes a file card where the HEAD fails and the GET gives a type that is not HTML", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/v.mp4": response(405, undefined, ""),
      "GET https://a.com/v.mp4": response(200, "video/mp4", "bytes"),
    });
    assert.deepEqual(await fetchCard("https://a.com/v.mp4", { request, parseHtml }), {
      kind: "file",
      contentType: "video/mp4",
      fileName: "v.mp4",
    });
  });

  it("tries /favicon.ico where none of the declared icons resolves to a URL a card may load", async () => {
    const card = await fetchPage('<head><link rel="icon" href="javascript:void(0)"></head>');
    assert.deepEqual(card.kind === "page" && card.icons, ["https://a.com/favicon.ico"]);
  });
});

describe("fetchCard's reading of the response", () => {
  it("matches a header name case-insensitively", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/f.pdf": {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
        arrayBuffer: new ArrayBuffer(0),
      },
    });
    const card = await fetchCard("https://a.com/f.pdf", { request, parseHtml });
    assert.deepEqual(card, { kind: "file", contentType: "application/pdf", fileName: "f.pdf" });
  });

  it("reads a Content-Type value in any case", async () => {
    const card = await fetchPage("<title>Cased</title>", "Text/HTML; charset=UTF-8");
    assert.equal(card.kind === "page" && card.title, "Cased");
  });

  it("matches a meta name or property regardless of the case of its value", async () => {
    const description = await fetchPage('<head><meta name="Description" content="Cased"></head>');
    assert.equal(description.kind === "page" && description.description, "Cased");
    const og = await fetchPage(`<head>
      <meta property="OG:Title" content="Cased title">
      <meta property="OG:Description" content="Cased OG description">
    </head>`);
    assert.deepEqual(og.kind === "page" && [og.title, og.description], [
      "Cased title",
      "Cased OG description",
    ]);
  });

  it("keeps a file name with a malformed escape as written", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/100%.pdf": response(200, "application/pdf", ""),
    });
    assert.deepEqual(await fetchCard("https://a.com/100%.pdf", { request, parseHtml }), {
      kind: "file",
      contentType: "application/pdf",
      fileName: "100%.pdf",
    });
  });

  it("reads an icon link's rel in any case", async () => {
    const card = await fetchPage(`<head><link rel="Shortcut ICON" href="/i.png"></head>`);
    assert.deepEqual(card.kind === "page" && card.icons, ["https://a.com/i.png"]);
  });

  it("gives a file no name where the last segment of its URL path is empty", async () => {
    const { request } = fakeRequest({
      "HEAD https://a.com/files/": response(200, "application/pdf", ""),
    });
    const card = await fetchCard("https://a.com/files/", { request, parseHtml });
    assert.deepEqual(card, { kind: "file", contentType: "application/pdf" });
  });

  it("reads application/xhtml+xml as an HTML page", async () => {
    const card = await fetchPage(
      "<html><head><title>X</title></head></html>",
      "application/xhtml+xml",
    );
    assert.equal(card.kind === "page" && card.title, "X");
  });

  it("lists each icon URL once, in the order of first appearance", async () => {
    const card = await fetchPage(`<head>
      <link rel="icon" href="/f.ico">
      <link rel="shortcut icon" href="/f.ico">
    </head>`);
    assert.deepEqual(card.kind === "page" && card.icons, ["https://a.com/f.ico"]);
  });

  it("lists each image URL once, in the order of first appearance", async () => {
    const card = await fetchPage(`<head>
      <link rel="canonical" href="https://www.b.com/page">
      <meta property="og:image" content="//cdn.x.com/y.png">
    </head>`);
    assert.deepEqual(card.kind === "page" && card.images, ["https://cdn.x.com/y.png"]);
  });

  it("reads a page whose meta names UTF-16 as UTF-8", async () => {
    for (const label of ["utf-16", "utf-16be", "utf-16le"]) {
      const card = await fetchPage(`<head><meta charset="${label}"><title>ok</title></head>`);
      assert.equal(card.kind === "page" && card.title, "ok", label);
    }
  });
});
