// a4ashiqur live news — Vercel serverless function.
//
// Aggregates public RSS feeds from famous forex/finance outlets.
// Free, no API key, no account. Only headline + short feed summary +
// source name + link to the original article are returned (never full
// article text), with attribution shown in the UI.
//
// Security: the source list is FIXED below. No user-supplied URL is
// ever fetched (no open proxy / SSRF). Feed content is stripped to
// plain text here and escaped again in the frontend (XSS-safe).
// Each source has its own timeout; one dead feed never breaks the rest.

export const FEEDS = [
  // Forex + gold emphasis (the site's core audience)
  { source: "ForexLive", category: "Forex", url: "https://www.forexlive.com/feed/news" },
  { source: "FXStreet", category: "Forex", url: "https://www.fxstreet.com/rss/news" },
  // Finance: central banks, rates, macro
  { source: "ForexLive", category: "Finance", url: "https://www.forexlive.com/feed/centralbank" },
  { source: "CNBC", category: "Finance", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114" },
  // Stock market
  { source: "CNBC", category: "Stock Market", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839069" },
  { source: "MarketWatch", category: "Stock Market", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
  // World
  { source: "BBC News", category: "World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { source: "CNBC", category: "World", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362" },
  // Crypto
  { source: "CoinDesk", category: "Crypto", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { source: "Cointelegraph", category: "Crypto", url: "https://cointelegraph.com/rss" },
  // Business
  { source: "BBC News", category: "Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { source: "CNBC", category: "Business", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10001147" },
];

const PER_FEED_CAP = 12;
const TOTAL_CAP = 72;
const FETCH_TIMEOUT_MS = 6000;
const CACHE_MS = 10 * 60 * 1000; // in-memory per instance; CDN cache below too

const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  hellip: "…", mdash: "—", ndash: "–", copy: "©", reg: "®", trade: "™",
};

export function decodeEntities(s) {
  return String(s ?? "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name] ?? m);
}
function safeCodePoint(n) {
  try { return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; }
  catch { return ""; }
}

export function stripToText(s) {
  // Strip real markup first, decode entities, then strip again so
  // entity-encoded markup (&lt;script&gt;) cannot survive as a tag.
  const once = String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(once)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, " ")
    .replace(/\s+/g, " ").trim();
}

function tagText(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? stripToText(m[1]) : "";
}

function httpsOnly(url) {
  try {
    const u = new URL(decodeEntities(String(url ?? "").trim()));
    return u.protocol === "https:" ? u.toString() : "";
  } catch { return ""; }
}

function itemImage(block) {
  const patterns = [
    /<media:content[^>]*\burl="([^"]+)"/i,
    /<media:thumbnail[^>]*\burl="([^"]+)"/i,
    /<enclosure[^>]*\burl="([^"]+)"[^>]*type="image/i,
    /<enclosure[^>]*type="image[^"]*"[^>]*\burl="([^"]+)"/i,
  ];
  for (const p of patterns) {
    const m = block.match(p);
    if (m) { const u = httpsOnly(m[1]); if (u) return u; }
  }
  return "";
}

// Parse one RSS 2.0 feed into normalised items. Pure — unit-tested
// with recorded feed data in scripts/news-test.mjs.
export function parseFeed(xml, feed) {
  const blocks = String(xml ?? "").match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const items = [];
  for (const block of blocks.slice(0, PER_FEED_CAP)) {
    const title = tagText(block, "title");
    const link = httpsOnly(tagText(block, "link") || tagText(block, "guid"));
    if (!title || !link) continue;
    const rawDate = tagText(block, "pubDate") || tagText(block, "dc:date");
    const ts = Date.parse(rawDate);
    let summary = tagText(block, "description");
    if (summary.length > 240) summary = summary.slice(0, 237).trimEnd() + "…";
    items.push({
      id: link,
      title,
      summary,
      link,
      source: feed.source,
      category: feed.category,
      image: itemImage(block),
      publishedAt: Number.isFinite(ts) ? new Date(ts).toISOString() : null,
      _ts: Number.isFinite(ts) ? ts : 0,
    });
  }
  return items;
}

export function mergeItems(lists) {
  const seen = new Set();
  const all = [];
  for (const item of lists.flat()) {
    const key = item.link.replace(/[?#].*$/, "").toLowerCase();
    const titleKey = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (seen.has(key) || seen.has("t:" + titleKey)) continue;
    seen.add(key); seen.add("t:" + titleKey);
    all.push(item);
  }
  all.sort((a, b) => b._ts - a._ts);
  return all.slice(0, TOTAL_CAP).map(({ _ts, ...rest }) => rest);
}

async function fetchFeed(feed) {
  const res = await fetch(feed.url, {
    headers: {
      "user-agent": "a4ashiqur-news/1.0 (+https://a4ashiqur.vercel.app)",
      accept: "application/rss+xml, application/xml, text/xml",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`${feed.source} HTTP ${res.status}`);
  const xml = await res.text();
  if (!/<rss|<feed/i.test(xml.slice(0, 2000))) throw new Error(`${feed.source} did not return RSS`);
  return parseFeed(xml, feed);
}

let cache = { at: 0, payload: null };

export async function getNews(fetchImpl) {
  const now = Date.now();
  if (!fetchImpl && cache.payload && now - cache.at < CACHE_MS) return cache.payload;
  const fetchOne = fetchImpl || fetchFeed;
  const results = await Promise.allSettled(FEEDS.map((f) => fetchOne(f)));
  const lists = [];
  const sources = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value.length) {
      lists.push(r.value);
      sources.push({ source: FEEDS[i].source, category: FEEDS[i].category, items: r.value.length });
    }
  });
  const items = mergeItems(lists);
  const payload = {
    ok: items.length > 0,
    generatedAt: new Date(now).toISOString(),
    count: items.length,
    sources,
    items,
  };
  if (!fetchImpl && items.length) cache = { at: now, payload };
  return payload;
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }
  try {
    const payload = await getNews();
    // CDN caches for 10 minutes and serves stale while revalidating,
    // so visitors get fresh news through the day without hammering
    // the source feeds.
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=1800");
    res.status(payload.ok ? 200 : 502).json(payload);
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ ok: false, error: "News temporarily unavailable", items: [] });
  }
}
