// a4ashiqur — share/meta route for /news/<category>/<slug>.
//
// Social apps (WhatsApp, Telegram, X, Facebook) do not run JavaScript,
// so a plain SPA can only show the generic site preview card. This
// lightweight function serves the same index.html with the story's
// headline, summary and image injected into the Open Graph / Twitter
// tags, so shared news links preview properly. The SPA then boots
// normally and opens the story from the URL.
//
// It only ever fetches this site's own /index.html and /api/news
// (fixed paths on the request host) — no user-supplied URLs.

const SITE_URL = "https://a4ashiqur.vercel.app";

function slugify(text, max = 64) {
  const s = String(text || "").replace(/<[^>]*>/g, " ").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/g, "");
  return s || "story";
}
function stableHash(str) {
  let h = 5381;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).padStart(6, "0").slice(-6);
}
const escAttr = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "text/html,application/json" } });
    if (!res.ok) throw new Error("fetch " + res.status);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

function setTag(html, regex, value) {
  return regex.test(html) ? html.replace(regex, (m, pre, post) => pre + escAttr(value) + post) : html;
}

export function injectMeta(html, { title, description, url, image }) {
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${escAttr(title)}</title>`);
  out = setTag(out, /(<meta name="description" content=")[^"]*(")/, description);
  out = setTag(out, /(<link rel="canonical" href=")[^"]*(")/, url);
  out = setTag(out, /(<meta property="og:title" content=")[^"]*(")/, title);
  out = setTag(out, /(<meta property="og:description" content=")[^"]*(")/, description);
  out = setTag(out, /(<meta property="og:url" content=")[^"]*(")/, url);
  out = setTag(out, /(<meta property="og:type" content=")[^"]*(")/, "article");
  if (image) {
    out = setTag(out, /(<meta property="og:image" content=")[^"]*(")/, image);
    out = setTag(out, /(<meta name="twitter:image" content=")[^"]*(")/, image);
  }
  out = setTag(out, /(<meta name="twitter:title" content=")[^"]*(")/, title);
  out = setTag(out, /(<meta name="twitter:description" content=")[^"]*(")/, description);
  return out;
}

export default async function handler(req, res) {
  const host = String(req.headers.host || "a4ashiqur.vercel.app").replace(/[^a-zA-Z0-9.:-]/g, "");
  const proto = host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https";
  const category = String((req.query && req.query.category) || "finance").replace(/[^a-z-]/g, "");
  const slug = String((req.query && req.query.slug) || "").replace(/[^a-z0-9-]/gi, "");
  const pageUrl = `${SITE_URL}/news/${category}/${slug}`;

  let html;
  try {
    html = await (await fetchWithTimeout(`${proto}://${host}/index.html`, 6000)).text();
  } catch {
    res.writeHead(302, { Location: "/" });
    res.end();
    return;
  }

  // Find the story in the live feed to build its preview card. If it
  // has rolled off, serve the shell as-is — the SPA shows the graceful
  // "this story has moved" state with the latest news.
  try {
    const data = await (await fetchWithTimeout(`${proto}://${host}/api/news`, 6000)).json();
    const item = (data.items || []).find((n) => `${slugify(n.title)}-${stableHash(n.link || n.title)}` === slug);
    if (item) {
      html = injectMeta(html, {
        title: `${item.title} — a4ashiqur`,
        description: String(item.summary || item.title).slice(0, 300),
        url: pageUrl,
        image: /^https:\/\//.test(item.image || "") ? item.image : "",
      });
    }
  } catch { /* preview card stays generic; page still works */ }

  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, s-maxage=300, stale-while-revalidate=1800",
  });
  res.end(html);
}
