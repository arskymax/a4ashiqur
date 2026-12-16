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
console.log("[route] ALL CHECKS PASSED");
