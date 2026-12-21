// Reads one web page into plain text and a list of its links. Two readers:
// a plain HTTP request, and a headless browser for sites that build the page
// with JavaScript (most chapter sites on Wix or Squarespace, and newer
// athletics sites).

import { robotsAllows, robotsCrawlDelay } from "./robots";

export const DEFAULT_USER_AGENT = "BarbarillionRosterBot/0.1";

export interface Page {
  url: string; // after redirects
  text: string;
  links: { text: string; href: string }[];
}

export type PageFetcher = (url: string) => Promise<Page>;

/** The page could not be read, or reading it is not allowed. */
export class FetchError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ndash: "–", mdash: "—", eacute: "é", ntilde: "ñ" };

function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
}

/**
 * Visible text of an HTML document. Image alt text is kept, because member
 * pages are often a grid of photos whose only text is the name in the alt.
 */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<img\b[^>]*?\balt=(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (_, a?: string, b?: string) => `\n${a ?? b ?? ""}\n`)
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/td|\/th|\/section|\/article)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decode(text)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export function htmlLinks(html: string, baseUrl: string): Page["links"] {
  const links: Page["links"] = [];
  const pattern = /<a\b[^>]*?\bhref=(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(pattern)) {
    const href = decode(match[1] ?? match[2] ?? "");
    try {
      const url = new URL(href, baseUrl);
      if (!/^https?:$/.test(url.protocol)) continue;
      url.hash = "";
      links.push({ text: htmlToText(match[3] ?? "").replace(/\n/g, " ").slice(0, 80), href: url.toString() });
    } catch {
      // not a usable link
    }
  }
  return links;
}

/** A plain HTTP request. Fast, but sees only what the server sends. */
export function httpFetcher(userAgent = DEFAULT_USER_AGENT): PageFetcher {
  return async (url) => {
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { "user-agent": userAgent, accept: "text/html,application/xhtml+xml" },
        redirect: "follow",
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      throw new FetchError(`could not reach ${url}: ${(err as Error).message}`);
    }
    if (!res.ok) throw new FetchError(`${url} answered ${res.status}`);
    const html = await res.text();
    return { url: res.url || url, text: htmlToText(html), links: htmlLinks(html, res.url || url) };
  };
}

/**
 * A headless Chromium, through Playwright, for pages that need JavaScript.
 * Playwright is an optional install:
 *   pnpm --filter @barbarillion/tools add -D playwright && pnpm --filter @barbarillion/tools exec playwright install chromium
 */
export async function browserFetcher(userAgent = DEFAULT_USER_AGENT): Promise<{ fetch: PageFetcher; close: () => Promise<void> }> {
  let playwright: any;
  try {
    const name = "playwright";
    playwright = await import(name);
  } catch {
    throw new FetchError(
      "The browser reader needs Playwright. Install it with:\n" +
        "  pnpm --filter @barbarillion/tools add -D playwright\n" +
        "  pnpm --filter @barbarillion/tools exec playwright install chromium",
    );
  }
  const browser = await playwright.chromium.launch();
  const context = await browser.newContext({ userAgent });
  return {
    close: () => browser.close(),
    fetch: async (url) => {
      const page = await context.newPage();
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
        // Scroll once so lazily loaded member grids appear.
        await page.evaluate("window.scrollTo(0, document.body.scrollHeight)");
        await page.waitForTimeout(1_000);
        const read = await page.evaluate(`(() => {
          const alts = [...document.images].map((i) => i.alt).filter(Boolean);
          const links = [...document.querySelectorAll("a[href]")].map((a) => ({
            text: (a.innerText || a.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim().slice(0, 80),
            href: a.href,
          }));
          return { text: document.body.innerText + "\\n" + alts.join("\\n"), links };
        })()`);
        return {
          url: page.url(),
          text: String(read.text).split("\n").map((l: string) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"),
          links: (read.links as Page["links"]).filter((l) => /^https?:/.test(l.href)).map((l) => ({ ...l, href: l.href.split("#")[0]! })),
        };
      } catch (err) {
        throw new FetchError(`could not load ${url} in the browser: ${(err as Error).message}`);
      } finally {
        await page.close();
      }
    },
  };
}

/**
 * Wraps a reader so that it asks each site's robots.txt first and waits
 * between requests to the same site, for as long as the site asks.
 */
export function politeFetcher(
  inner: PageFetcher,
  options: { userAgent?: string; delayMs?: number; readRobots?: (origin: string) => Promise<string> } = {},
): PageFetcher {
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const delayMs = options.delayMs ?? 1500;
  const readRobots =
    options.readRobots ??
    (async (origin: string) => {
      try {
        const res = await fetch(`${origin}/robots.txt`, { headers: { "user-agent": userAgent }, signal: AbortSignal.timeout(10_000) });
        return res.ok ? await res.text() : "";
      } catch {
        return "";
      }
    });
  const robots = new Map<string, Promise<string>>();
  const lastRequest = new Map<string, number>();
  return async (url) => {
    const { origin, pathname, search } = new URL(url);
    if (!robots.has(origin)) robots.set(origin, readRobots(origin));
    const robotsTxt = await robots.get(origin)!;
    if (!robotsAllows(robotsTxt, userAgent, pathname + search)) {
      throw new FetchError(`blocked by robots.txt: ${url}`);
    }
    // A site's own Crawl-delay overrides the default wait when it is longer.
    const gap = Math.max(delayMs, robotsCrawlDelay(robotsTxt, userAgent) * 1000);
    const wait = (lastRequest.get(origin) ?? 0) + gap - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequest.set(origin, Date.now());
    return inner(url);
  };
}
