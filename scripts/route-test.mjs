// Route/meta test for api/page.js (share preview injection).
// Mocks fetch: /index.html returns the built shell, /api/news returns
// one item. Verifies OG/Twitter/canonical injection and graceful
// behaviour when the story has rolled off the feed.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import handler, { injectMeta } from "../api/page.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const shell = readFileSync(join(root, "dist", "index.html"), "utf8");
function fail(m) { console.error(`[route] FAIL: ${m}`); process.exit(1); }
function ok(m) { console.log(`[route] ok: ${m}`); }

function stableHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36).padStart(6, "0").slice(-6);
}
const slug = `gold-on-dollar-dip-${stableHash("https://example.com/gold")}`;

globalThis.fetch = async (url) => {
  if (String(url).endsWith("/index.html")) return { ok: true, text: async () => shell };
  if (String(url).endsWith("/api/news")) {
    return { ok: true, json: async () => ({ items: [
      { title: "Gold <jumps> on dollar dip", summary: "XAUUSD climbed & held gains.", link: "https://example.com/gold", source: "FXStreet", category: "Forex", image: "https://example.com/gold.jpg" },
    ] }) };
  }
  throw new Error("unexpected fetch " + url);
};

function mockRes() {
  return {
    status: 0, headers: {}, body: "",
    writeHead(status, headers) { this.status = status; this.headers = headers || {}; },
    end(body) { this.body = body || ""; },
  };
}

{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { category: "forex", slug } }, res);
  if (res.status !== 200) fail(`expected 200, got ${res.status}`);
  if (!res.body.includes('property="og:title" content="Gold &lt;jumps&gt; on dollar dip — a4ashiqur"')) fail("og:title not injected/escaped");
  if (!res.body.includes(`rel="canonical" href="https://a4ashiqur.vercel.app/news/forex/${slug}"`)) fail("canonical not injected");
  if (!res.body.includes('property="og:image" content="https://example.com/gold.jpg"')) fail("og:image not injected");
  if (!res.body.includes('property="og:type" content="article"')) fail("og:type not article");
  if (!res.body.includes("<title>Gold &lt;jumps&gt; on dollar dip — a4ashiqur</title>")) fail("title not injected");
  ok("share preview meta injected for a live story (escaped, canonical, image)");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { category: "forex", slug: "old-story-zzzzzz" } }, res);
  if (res.status !== 200) fail(`rolled-off story: expected 200 shell, got ${res.status}`);
  if (!res.body.includes("A4ASHIQUR")) fail("rolled-off story did not serve the app shell");
  ok("rolled-off story still serves the shell (SPA shows moved state)");
}
{
  const out = injectMeta(shell, { title: 'A "quoted" <title>', description: "d", url: "https://a4ashiqur.vercel.app/news/forex/x", image: "" });
  if (out.includes('content="A "quoted"')) fail("injectMeta did not escape quotes");
  ok("injectMeta escapes attribute values");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/learn/how-to-read-forex-news-without-getting-trapped" } }, res);
  if (res.status !== 200) fail(`learn route: expected 200, got ${res.status}`);
  if (!res.body.includes("How to read forex news without getting trapped — Learn | a4ashiqur")) fail("learn title/meta not injected");
  if (!res.body.includes('"@type":"Article"')) fail("learn Article structured data missing");
  if (!res.body.includes('rel="canonical" href="https://a4ashiqur.vercel.app/learn/how-to-read-forex-news-without-getting-trapped"')) fail("learn canonical wrong");
  ok("learn route server meta + Article structured data");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/courses/school-of-pipsology-babypips" } }, res);
  if (res.status !== 200) fail(`course route: expected 200, got ${res.status}`);
  if (!res.body.includes("School of Pipsology — Free Course by BabyPips")) fail("course title/meta not injected");
  if (!res.body.includes('"@type":"Course"')) fail("course structured data missing");
  ok("course route server meta + Course structured data");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/forex" } }, res);
  if (res.status !== 200 || !res.body.includes("Forex News Today")) fail("section route meta not injected");
  ok("section route server meta");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/no-such-page-xyz" } }, res);
  if (res.status !== 404) fail(`unknown route: expected 404, got ${res.status}`);
  if (!res.body.includes("Page not found")) fail("404 title missing");
  ok("unknown route returns real 404 with shell");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/today" } }, res);
  if (res.status !== 200 || !res.body.includes("Today's Market Brief")) fail("today route meta not injected");
  if (!res.body.includes('"@type":"CollectionPage"')) fail("today CollectionPage structured data missing");
  ok("today brief route server meta + CollectionPage");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/forex" } }, res);
  if (!res.body.includes('"@type":"FAQPage"')) fail("forex FAQ structured data missing");
  const res2 = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/learn/what-is-a-pip-in-forex-pip-lot-and-spread-explained-simply" } }, res2);
  if (res2.status !== 200 || !res2.body.includes("What is a pip in forex?")) fail("new lesson route meta not injected");
  ok("FAQ structured data + new long-tail lesson route meta");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/calendar" } }, res);
  if (res.status !== 200 || !res.body.includes("Economic Calendar")) fail("calendar route meta not injected");
  if (!res.body.includes('"@type":"FAQPage"')) fail("calendar FAQ structured data missing");
  ok("calendar route server meta + FAQ");
  for (const [route, needle] of [["/videos", "Free Trading Video Lessons"], ["/tools", "Free Trading Calculators"], ["/credits", "Photo &amp; Video Credits"], ["/saved", "Your Saved Lessons"]]) {
    const r2 = mockRes();
    await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route } }, r2);
    if (r2.status !== 200 || !r2.body.includes(needle)) fail(`${route} route meta not injected`);
  }
  ok("videos/tools/credits/saved route server meta");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/learn/stop-loss-and-take-profit-explained-set-both-before-you-trade" } }, res);
  if (res.status !== 200 || !res.body.includes("Stop-loss and take-profit explained")) fail("stop-loss lesson route meta not injected");
  if (!res.body.includes('rel="canonical" href="https://a4ashiqur.vercel.app/learn/stop-loss-and-take-profit-explained-set-both-before-you-trade"')) fail("stop-loss lesson canonical wrong");
  ok("stop-loss/take-profit lesson route meta");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/learn/forex-market-hours-in-ist-when-markets-are-open-in-india" } }, res);
  if (res.status !== 200 || !res.body.includes("Forex market hours in IST")) fail("market-hours lesson route meta not injected");
  if (!res.body.includes('rel="canonical" href="https://a4ashiqur.vercel.app/learn/forex-market-hours-in-ist-when-markets-are-open-in-india"')) fail("market-hours lesson canonical wrong");
  ok("forex market hours IST lesson route meta");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/learn/what-is-leverage-in-forex-margin-and-margin-call-explained" } }, res);
  if (res.status !== 200 || !res.body.includes("What is leverage in forex?")) fail("leverage lesson route meta not injected");
  if (!res.body.includes('rel="canonical" href="https://a4ashiqur.vercel.app/learn/what-is-leverage-in-forex-margin-and-margin-call-explained"')) fail("leverage lesson canonical wrong");
  ok("leverage/margin lesson route meta");
}
{
  const res = mockRes();
  await handler({ headers: { host: "a4ashiqur.vercel.app" }, query: { route: "/learn/how-to-calculate-position-size-in-forex-a-beginner-example" } }, res);
  if (res.status !== 200 || !res.body.includes("How to calculate position size in forex")) fail("position-size lesson route meta not injected");
  if (!res.body.includes('rel="canonical" href="https://a4ashiqur.vercel.app/learn/how-to-calculate-position-size-in-forex-a-beginner-example"')) fail("position-size lesson canonical wrong");
  ok("position size calculation lesson route meta");
}
console.log("[route] ALL CHECKS PASSED");
