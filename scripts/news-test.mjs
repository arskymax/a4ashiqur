// Tests for api/news.js — recorded feed samples (no network), plus an
// optional live check: node scripts/news-test.mjs --live
import { parseFeed, mergeItems, stripToText, getNews, FEEDS } from "../api/news.js";

function fail(m) { console.error(`[news-test] FAIL: ${m}`); process.exit(1); }
function ok(m) { console.log(`[news-test] ok: ${m}`); }

const sample = `<?xml version="1.0"?><rss version="2.0"><channel>
<item><title><![CDATA[Gold &amp; dollar steady &lt;script&gt;alert(1)&lt;/script&gt;]]></title>
<link>https://example.com/gold-steady</link>
<pubDate>Wed, 16 Dec 2026 14:03:34 GMT</pubDate>
<description><![CDATA[<p>Gold held <b>firm</b> as traders waited &amp; watched.</p>]]></description>
<enclosure url="https://example.com/gold.png" type="image/png"/></item>
<item><title>Euro slips</title><link>http://insecure.example.com/euro</link>
<pubDate>Wed, 16 Dec 2026 13:00:00 GMT</pubDate><description>EUR/USD lower.</description></item>
<item><title>No link item</title><description>skip me</description></item>
</channel></rss>`;

const items = parseFeed(sample, { source: "FXStreet", category: "Forex" });
if (items.length !== 1) fail(`expected 1 usable item (https-only, link required), got ${items.length}`);
const it = items[0];
if (it.title.includes("<script>")) fail("script tag survived title parsing");
if (!it.title.includes("Gold & dollar")) fail(`entities not decoded: ${it.title}`);
if (it.summary.includes("<")) fail(`HTML survived summary: ${it.summary}`);
if (it.image !== "https://example.com/gold.png") fail("enclosure image not parsed");
if (it.publishedAt !== "2026-12-16T14:03:34.000Z") fail(`bad date ${it.publishedAt}`);
if (it.source !== "FXStreet" || it.category !== "Forex") fail("source/category not attached");
ok("recorded feed parsed: entities decoded, HTML stripped, https-only links, image + date + attribution");

if (stripToText("<p>a &amp; b</p><script>x()</script>") !== "a & b") fail("stripToText wrong");
ok("stripToText removes markup/scripts and decodes entities");

const merged = mergeItems([items, items, [{ ...it, id: "x", link: "https://example.com/other", title: "Other story", _ts: it._ts + 1000 }]]);
if (merged.length !== 2) fail(`dedupe failed, got ${merged.length}`);
if (merged[0].title !== "Other story") fail("newest-first sort failed");
if ("_ts" in merged[0]) fail("internal _ts leaked into output");
ok("merge dedupes by link/title, sorts newest first, strips internals");

// One dead source must not break the rest (mock fetchers).
const payload = await getNews(async (feed) => {
  if (feed.source === "CNBC") throw new Error("dead");
  return parseFeed(sample.replaceAll("example.com", feed.source.toLowerCase().replace(/[^a-z]/g, "") + ".example.com"), feed);
});
if (!payload.ok || !payload.items.length) fail("getNews failed with some dead sources");
if (payload.sources.some((s) => s.source === "CNBC")) fail("dead source reported as ok");
ok(`getNews survives dead sources (${payload.count} items from ${payload.sources.length} feeds)`);

const cats = new Set(FEEDS.map((f) => f.category));
for (const c of ["Forex", "Stock Market", "World", "Finance", "Crypto", "Business"]) {
  if (!cats.has(c)) fail(`no feed mapped to category ${c}`);
}
ok("every category chip has at least one fixed source feed");

if (process.argv.includes("--live")) {
  const live = await getNews();
  console.log(`[news-test] live: ${live.count} items, sources=${JSON.stringify(live.sources)}`);
  console.log(`[news-test] live newest: ${live.items[0]?.publishedAt} — ${live.items[0]?.title} (${live.items[0]?.source})`);
  const byCat = {};
  for (const i of live.items) byCat[i.category] = (byCat[i.category] || 0) + 1;
  console.log(`[news-test] live by category: ${JSON.stringify(byCat)}`);
  if (!live.ok) fail("live getNews returned no items");
}
console.log("[news-test] ALL NEWS CHECKS PASSED");
