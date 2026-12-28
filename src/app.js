// a4ashiqur — public news site + private area (CLOUD edition).
//
// SECURITY: no unlock key is shipped in this code or the built site.
// The entered key is validated only by successfully decrypting the
// existing encrypted data (AES-256-GCM, PBKDF2-SHA256 — see crypto.js).
// A wrong key fails decryption; there is no shipped value to compare
// against or recover from the built site.
//
// CLOUD: when VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY are configured
// at build time, private data lives in Supabase as ciphertext only
// (one encrypted blob + encrypted file blobs). When cloud is NOT
// configured, it falls back to encrypted browser localStorage on that
// device only, and the UI says so.
const SUPABASE_URL = "__SUPABASE_URL__";
const SUPABASE_ANON_KEY = "__SUPABASE_ANON_KEY__";
const SITE_URL = "https://a4ashiqur.vercel.app";
const SITE_NAME = "a4ashiqur";

// Cloud is configured only when BOTH values were injected at build time
// (build.mjs replaces the placeholders with "" when the env vars are
// unset, so a non-empty value means configured — do NOT compare against
// the "__SUPABASE_URL__" placeholder here: build.mjs replaces every
// occurrence of it, which would break the comparison).
const CLOUD_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add("hidden"), 2600);
}


/* ================= Back-button navigation (History API) =================
   One back press = one level back, like an app:
   viewer -> folder -> vault home -> public blog (vault locks),
   edit panel -> viewer/folder, article -> list/home.
   At the public home top level nothing is pushed, so back behaves
   normally and leaves the site. */
let histStack = [{ level: "home", url: "/" }];
let histIndex = 0;
let suppressPop = false;
let currentView = "home";
function pushHist(state, url) {
  const entry = { ...state, url: url || state.url || location.pathname };
  histStack = histStack.slice(0, histIndex + 1);
  histStack.push(entry);
  histIndex = histStack.length - 1;
  try { history.pushState({ a4: entry, idx: histIndex }, "", entry.url); } catch { /* file:// etc. */ }
}
function replaceHistTop(state, url) {
  const entry = { ...state, url: url || state.url || (histStack[histIndex] && histStack[histIndex].url) || location.pathname };
  histStack[histIndex] = entry;
  try { history.replaceState({ a4: entry, idx: histIndex }, "", entry.url); } catch { /* ignore */ }
}
function goBack() {
  if (histIndex > 0) { history.back(); return true; }
  return false;
}
function unwindToHome() {
  if (histIndex > 0) {
    const n = histIndex;
    suppressPop = true;
    setTimeout(() => { suppressPop = false; }, 300);
    histIndex = 0;
    history.go(-n);
  }
}
function applyHist(state) {
  const modalOpen = !$("#itemModal").classList.contains("hidden");
  if (modalOpen) $("#itemModal").classList.add("hidden");
  if (!$("#viewer").classList.contains("hidden")) closeViewer();
  if (!$("#keyModal").classList.contains("hidden")) closeKeyModal();
  const vaultOpen = vault && !$("#vaultApp").classList.contains("hidden");
  if (state.level === "home") {
    if (vaultOpen) closeVault(); else showView("home");
  } else if (state.level === "view") {
    if (vaultOpen) closeVault();
    if (state.name === "section") { activeCategory = state.id; renderChips(); showView("home"); }
    else showView(state.name, state.id);
  } else if (state.level === "article") {
    if (vaultOpen) closeVault();
    showView("article", state.id);
  } else if (state.level === "learn") {
    if (vaultOpen) closeVault();
    showView("learn-article", state.id);
  } else if (state.level === "course") {
    if (vaultOpen) closeVault();
    showView("course-article", state.id);
  } else if (state.level === "vault") {
    if (!vaultOpen) { showView("home"); return; }
    currentFolderId = null;
    renderVault();
  } else if (state.level === "folder") {
    if (!vaultOpen) { showView("home"); return; }
    currentFolderId = state.id;
    renderVault();
  } else if (state.level === "viewer") {
    if (!vaultOpen) { showView("home"); return; }
    openViewer(state.id);
  }
  // "key" / "modal" tops need no applying (back leaves them, above).
}
window.__a4HistStack = () => histStack.map((s) => s.level);
function initHistory() {
  try { history.replaceState({ a4: { level: "home", url: "/" }, idx: 0 }, "", location.pathname + location.search); } catch { /* ignore */ }
  window.addEventListener("popstate", (e) => {
    if (suppressPop) { suppressPop = false; return; }
    const st = e.state && e.state.a4;
    if (st) {
      histIndex = typeof e.state.idx === "number" ? e.state.idx : histIndex;
      histStack[histIndex] = st;
      applyHist(st);
    } else {
      // No state (e.g. first entry): derive the view from the URL.
      histIndex = 0;
      const route = routeFromPath(location.pathname);
      histStack[0] = route.state;
      applyRoute(route);
    }
  });
}


/* ================= Addressable URLs + sharing =================
   Every story/lesson/course has its own clean URL like a real news
   site: /news/forex/<slug>, /learn/<slug>, /courses/<slug>, sections
   /forex /gold /crypto ... and /privacy /terms /about etc.
   News slugs end with a short stable hash of the source link, so a
   shared link keeps finding the same story as the feed rolls.
   The private area deliberately has NO URL. */
function slugify(text, max = 64) {
  const s = String(text || "").replace(/<[^>]*>/g, " ").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/g, "");
  return s || "story";
}
function stableHash(str) {
  let h = 5381;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).padStart(6, "0").slice(-6);
}
const CATEGORY_SLUGS = { "Forex": "forex", "Gold": "gold", "Stock Market": "stock-market", "Finance": "finance", "Crypto": "crypto", "World": "world", "Business": "business" };
const SLUG_CATEGORIES = Object.fromEntries(Object.entries(CATEGORY_SLUGS).map(([k, v]) => [v, k]));
function articleSlug(a) {
  return a.slug || `${slugify(a.title)}-${a.live ? stableHash(a.link || a.title) : a.id}`;
}
function articlePath(a) {
  return `/news/${CATEGORY_SLUGS[a.category] || "finance"}/${articleSlug(a)}`;
}
function learnSlug(t) { return slugify(t.title); }
function learnPath(t) { return `/learn/${learnSlug(t)}`; }
function courseSlug(c) { return slugify(`${c.name} ${c.provider}`); }
function coursePath(c) { return `/courses/${courseSlug(c)}`; }
function findArticle(slugOrId) {
  const all = [...(liveNews || []), ...window.ARTICLES];
  return all.find((a) => a.id === slugOrId || articleSlug(a) === slugOrId) || null;
}
function setMeta(title, description, path, image, type = "website") {
  document.title = title;
  const desc = String(description || "").slice(0, 300);
  const set = (sel, attr, val) => { const el = document.querySelector(sel); if (el && val) el.setAttribute(attr, val); };
  set('meta[name="description"]', "content", desc);
  set('link[rel="canonical"]', "href", SITE_URL + path);
  set('meta[property="og:type"]', "content", type);
  set('meta[property="og:title"]', "content", title);
  set('meta[property="og:description"]', "content", desc);
  set('meta[property="og:url"]', "content", SITE_URL + path);
  set('meta[property="og:image"]', "content", image || `${SITE_URL}/og-image.png`);
  set('meta[name="twitter:image"]', "content", image || `${SITE_URL}/og-image.png`);
  set('meta[name="twitter:title"]', "content", title);
  set('meta[name="twitter:description"]', "content", desc);
}
function setStructuredData(data) {
  let el = document.querySelector("#routeLd");
  if (!el) {
    el = document.createElement("script");
    el.id = "routeLd";
    el.type = "application/ld+json";
    document.head.appendChild(el);
  }
  el.textContent = data ? JSON.stringify(data) : "";
}
const breadcrumbLd = (items) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE_URL + path })),
});
const HOME_META = ["a4ashiqur — Forex News Today, Gold & Crypto News, Free Trading Lessons", "Forex news today, gold (XAUUSD), crypto, stock market, business and finance headlines updated through the day, plus free trading lessons and free courses for beginners on a4ashiqur by Ashiqur."];

function shareBar(title, path) {
  const url = SITE_URL + path;
  const text = `${title} — via ${SITE_NAME}`;
  const enc = encodeURIComponent;
  return `<div class="share-wrap">
    <button type="button" class="share-btn" data-share-title="${esc(title)}" data-share-url="${esc(url)}" aria-label="Share: ${esc(title)}">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>
      <span>Share</span>
    </button>
    <div class="share-menu hidden" role="menu">
      <a href="https://wa.me/?text=${enc(text + " " + url)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <a href="https://t.me/share/url?url=${enc(url)}&text=${enc(text)}" target="_blank" rel="noopener noreferrer">Telegram</a>
      <a href="https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}" target="_blank" rel="noopener noreferrer">X</a>
      <a href="https://www.facebook.com/sharer/sharer.php?u=${enc(url)}" target="_blank" rel="noopener noreferrer">Facebook</a>
      <button type="button" class="share-copy" data-copy-url="${esc(url)}">Copy link</button>
    </div>
  </div>`;
}
function bindShare(root) {
  $$(".share-btn", root).forEach((b) => {
    if (b.dataset.shareBound) return;
    b.dataset.shareBound = "1";
    b.addEventListener("click", async (e) => {
    e.stopPropagation();
    const title = b.dataset.shareTitle;
    const url = b.dataset.shareUrl;
    if (navigator.share) {
      try { await navigator.share({ title, text: `${title} — via ${SITE_NAME}`, url }); return; }
      catch (err) { if (err && err.name === "AbortError") return; /* fall through to menu */ }
    }
    const menu = b.parentElement.querySelector(".share-menu");
    const wasHidden = menu.classList.contains("hidden");
    $$(".share-menu", document).forEach((m) => m.classList.add("hidden"));
    if (wasHidden) menu.classList.remove("hidden");
    });
  });
  $$(".share-copy", root).forEach((b) => { if (b.dataset.shareBound) return; b.dataset.shareBound = "1"; b.addEventListener("click", async (e) => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(b.dataset.copyUrl); toast("Link copied"); }
    catch { toast(b.dataset.copyUrl); }
    b.closest(".share-menu").classList.add("hidden");
  }); });
  $$(".share-menu a", root).forEach((a) => { if (a.dataset.shareBound) return; a.dataset.shareBound = "1"; a.addEventListener("click", (e) => {
    e.stopPropagation();
    a.closest(".share-menu").classList.add("hidden");
  }); });
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".share-wrap")) $$(".share-menu").forEach((m) => m.classList.add("hidden"));
});

function routeFromPath(pathname) {
  const seg = String(pathname || "/").split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (!seg.length) return { state: { level: "home", url: "/" }, view: "home" };
  const [a, b, c] = seg;
  if (a === "today" && !b) return { state: { level: "view", name: "today", url: "/today" }, view: "today" };
  if (a === "videos" && !b) return { state: { level: "view", name: "videos", url: "/videos" }, view: "videos" };
  if (a === "tools" && !b) return { state: { level: "view", name: "tools", url: "/tools" }, view: "tools" };
  if (a === "saved" && !b) return { state: { level: "view", name: "saved", url: "/saved" }, view: "saved" };
  if (a === "calendar" && !b) return { state: { level: "view", name: "calendar", url: "/calendar" }, view: "calendar" };
  if (a === "news" && !b) return { state: { level: "view", name: "articles", url: "/news" }, view: "articles" };
  if (a === "news" && b && c) return { state: { level: "article", id: c, url: pathname }, view: "article", id: c };
  if (a === "news" && b && SLUG_CATEGORIES[b]) return { state: { level: "view", name: "section", id: SLUG_CATEGORIES[b], url: "/" + b }, view: "section", category: SLUG_CATEGORIES[b] };
  if (SLUG_CATEGORIES[a] && !b) return { state: { level: "view", name: "section", id: SLUG_CATEGORIES[a], url: "/" + a }, view: "section", category: SLUG_CATEGORIES[a] };
  if (a === "learn" && !b) return { state: { level: "view", name: "learn", url: "/learn" }, view: "learn" };
  if (a === "learn" && b) return { state: { level: "learn", id: b, url: pathname }, view: "learn-article", id: b };
  if (a === "courses" && !b) return { state: { level: "view", name: "courses", url: "/courses" }, view: "courses" };
  if (a === "courses" && b) return { state: { level: "course", id: b, url: pathname }, view: "course-article", id: b };
  if (["about", "privacy", "terms", "contact", "disclaimer", "social", "credits"].includes(a) && !b) {
    return { state: { level: "view", name: a, url: "/" + a }, view: a };
  }
  return { state: { level: "view", name: "notfound", url: pathname }, view: "notfound" };
}
function applyRoute(route) {
  if (route.view === "section") { activeCategory = route.category; renderChips(); showView("home"); }
  else if (route.view === "home") { activeCategory = "All"; renderChips(); showView("home"); }
  else showView(route.view, route.id);
}
function navigate(state, url) {
  pushHist(state, url);
  applyHist(histStack[histIndex]);
}
window.__a4Route = routeFromPath;
window.__a4ArticlePath = articlePath;

/* ================= Blog ================= */
const CATEGORIES = ["All", "Forex", "Gold", "Stock Market", "Finance", "Crypto", "World", "Business"];
const HOME_SECTIONS = ["Forex", "Gold", "Stock Market", "Finance", "Crypto", "World", "Business"];
const GOLD_RE = /\b(gold|xauusd|xau\/usd|bullion)\b/i;
const isGold = (a) => GOLD_RE.test(`${a.title} ${a.excerpt}`);
let activeCategory = "All";
let searchQuery = "";
let currentArticleSlug = null;

// Live news from /api/news (public RSS aggregation, headline + short
// summary + source link). Until it loads — or if it ever fails — the
// built-in articles below are shown, so the site never looks broken.
let liveNews = null;      // normalised items once loaded
let newsState = "loading"; // loading | live | fallback
// Real photos only — never AI-generated, never random. News photos come
// from the publisher's own RSS feed (credited on the story page). When a
// feed provides no image, an illustrative licensed stock photo from
// Unsplash (Unsplash License: free to use, attribution appreciated) is
// matched to the story topic. See /credits for the full policy.
const stockImg = (id, w = 900) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;
const IMAGE_POOLS = {
  Forex: ["1580519542036-c47de6196ba5", "1526304640581-d334cdbbf45e", "1590283603385-17ffb3a7f29f", "1611974789855-9c2a0a7236a3"],
  Gold: ["1610375461246-83df859d849d", "1590283603385-17ffb3a7f29f", "1526304640581-d334cdbbf45e"],
  "Stock Market": ["1611974789855-9c2a0a7236a3", "1642790106117-e829e14a795f", "1590283603385-17ffb3a7f29f", "1579532537598-459ecdaf39cc"],
  Finance: ["1554224155-6726b3ff858f", "1460925895917-afdab827c52f", "1551288049-bebda4e38f71", "1526304640581-d334cdbbf45e"],
  Crypto: ["1518546305927-5a555bb7020d", "1621761191319-c6fb62004040", "1551288049-bebda4e38f71"],
  World: ["1451187580459-43490279c0fa", "1521295121783-8a321d551ad2"],
  Business: ["1486406146926-c627a92ad1ab", "1454165804606-c3d57bc86b40", "1507679799987-c73779587ccf", "1559526324-4b87b5e36e44"],
};
function fallbackImageFor(title, category) {
  const t = String(title || "").toLowerCase();
  let pool = IMAGE_POOLS[category] || IMAGE_POOLS.Finance;
  if (/\b(gold|xauusd|bullion)\b/.test(t)) pool = IMAGE_POOLS.Gold;
  else if (/\b(bitcoin|btc|ethereum|crypto|ether)\b/.test(t)) pool = IMAGE_POOLS.Crypto;
  else if (/\b(dollar|fed|federal reserve|inflation|cpi|interest rate|rate cut|rate hike)\b/.test(t)) pool = IMAGE_POOLS.Finance;
  else if (/\b(nifty|sensex|india|indian|rbi)\b/.test(t)) pool = IMAGE_POOLS["Stock Market"];
  return stockImg(pool[parseInt(stableHash(title || category), 36) % pool.length]);
}
const CATEGORY_IMAGES = Object.fromEntries(Object.entries(IMAGE_POOLS).map(([k, v]) => [k, stockImg(v[0])]));
function newsImg(a, cls, w, h, eager) {
  const fb = a.imageFallback || fallbackImageFor(a.title, a.category);
  return `<img class="${cls}" src="${esc(a.image || fb)}" data-fallback="${esc(fb)}" alt="${esc(a.title)}" width="${w}" height="${h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;if(this.src!==this.dataset.fallback)this.src=this.dataset.fallback">`;
}
function heroImg(id, alt) {
  return `<figure class="page-hero"><img src="${stockImg(id, 1200)}" alt="${esc(alt)}" width="1200" height="500" loading="lazy" decoding="async" referrerpolicy="no-referrer"><figcaption>Photo: Unsplash (illustrative) · <a href="/credits" data-route="/credits">Photo credits</a></figcaption></figure>`;
}

function timeAgo(iso) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const mins = Math.max(1, Math.round((Date.now() - t) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function currentArticles() {
  if (liveNews && liveNews.length) return liveNews;
  return window.ARTICLES;
}

async function loadLiveNews() {
  try {
    const res = await fetch("/api/news", { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error("news " + res.status);
    const data = await res.json();
    if (!data || !Array.isArray(data.items) || !data.items.length) throw new Error("no items");
    liveNews = data.items.map((n, i) => ({
      id: "live-" + i,
      slug: `${slugify(n.title)}-${stableHash(n.link || n.title)}`,
      publishedAt: n.publishedAt || "",
      live: true,
      category: n.category || "Finance",
      title: String(n.title || ""),
      excerpt: String(n.summary || ""),
      image: /^https:\/\//.test(n.image || "") ? n.image : fallbackImageFor(n.title, n.category),
      imageFallback: fallbackImageFor(n.title, n.category),
      imageCredit: /^https:\/\//.test(n.image || "") ? `Photo: ${n.source || "publisher"} (via its news feed)` : "Photo: Unsplash (illustrative)",
      source: String(n.source || ""),
      link: /^https:\/\//.test(n.link || "") ? n.link : "",
      date: timeAgo(n.publishedAt),
      read: n.source ? `via ${n.source}` : "",
      body: [String(n.summary || "")].filter(Boolean),
    })).filter((n) => n.title && n.link);
    if (!liveNews.length) throw new Error("no usable items");
    newsState = "live";
  } catch {
    liveNews = null;
    newsState = "fallback";
  }
  if (["home", "articles", "today"].includes(currentView)) showView(currentView);
  else if (currentView === "article" && currentArticleSlug) showView("article", currentArticleSlug);
}

function renderChips() {
  $("#categoryChips").innerHTML = CATEGORIES.map((c) =>
    `<button type="button" role="tab" data-cat="${esc(c)}" class="chip${c === activeCategory ? " active" : ""}">${esc(c)}</button>`
  ).join("");
  $$("#categoryChips .chip").forEach((b) => b.addEventListener("click", () => {
    activeCategory = b.dataset.cat;
    renderChips();
    if (activeCategory === "All") navigate({ level: "home" }, "/");
    else navigate({ level: "view", name: "section", id: activeCategory }, "/" + CATEGORY_SLUGS[activeCategory]);
  }));
}

function articleCard(a) {
  return `<article class="card" data-id="${esc(a.id)}">
    ${newsImg(a, "card-img", 900, 500)}
    <div class="card-body">
      <span class="cat-tag">${esc(a.category)}</span>
      <h3 class="card-title">${esc(a.title)}</h3>
      <p class="card-excerpt">${esc(a.excerpt)}</p>
      <div class="card-foot"><p class="card-meta">${esc(a.date)}${a.read ? " · " + esc(a.read) : ""}</p>${shareBar(a.title, articlePath(a))}</div>
    </div>
  </article>`;
}

// Reserved ad positions for a future ad network. Empty and fully
// collapsed until ads are connected — no fake ads, no layout shift.
const adSlot = (id) => `<div class="ad-slot" data-ad-slot="${id}" aria-hidden="true"></div>`;

function streamRow(a) {
  return `<article class="stream-row card" data-id="${esc(a.id)}">
    ${newsImg(a, "stream-img", 300, 200)}
    <div class="stream-body">
      <span class="cat-tag">${esc(a.category)}</span>
      <h3 class="stream-title">${esc(a.title)}</h3>
      <div class="card-foot"><p class="card-meta">${esc(a.date)}${a.read ? " · " + esc(a.read) : ""}</p>${shareBar(a.title, articlePath(a))}</div>
    </div>
  </article>`;
}

function sectionBlock(cat, items) {
  const list = items.filter((a) => cat === "Gold" ? isGold(a) : a.category === cat).slice(0, 4);
  if (!list.length) return "";
  return `<section class="section news-section">
    <div class="section-head"><h2 class="section-title">${esc(cat)}</h2>
    <button type="button" class="section-more" data-section="${esc(cat)}">View all &rarr;</button></div>
    <div class="grid">${list.map(articleCard).join("")}</div>
  </section>`;
}

function filteredArticles() {
  return currentArticles().filter((a) => {
    const okCat = activeCategory === "All" || a.category === activeCategory || (activeCategory === "Gold" && isGold(a));
    const q = searchQuery.trim().toLowerCase();
    const okQ = !q || (a.title + " " + a.excerpt + " " + a.category + " " + a.body.join(" ")).toLowerCase().includes(q);
    return okCat && okQ;
  });
}

/* ================= Learn: tips, tricks & basics (original, education only) ================= */
const RISK_DISCLAIMER = "Education only — not financial advice. Trading forex, gold, crypto and stocks is risky and most retail traders lose money. Nothing here is a buy/sell signal or a promise of profit. Practise on a demo account first and never trade money you cannot afford to lose.";
const LEARN_TOPICS = [
  { id: "l1", tag: "Basics", title: "Forex in plain words: pairs, pips and lots",
    excerpt: "What EUR/USD actually means, what a pip is, and why lot size decides how fast money moves.",
    body: [
      "Forex is simply exchanging one currency for another. A pair like EUR/USD tells you how many US dollars one euro buys. If the number rises, the euro is getting stronger against the dollar; if it falls, the dollar is winning.",
      "A pip is the standard small unit of price movement — for most pairs it is the fourth decimal place (0.0001). A lot is the size of your trade. A standard lot is 100,000 units, a mini lot 10,000 and a micro lot 1,000. The same 20-pip move means very different money on each size, which is why position size matters more than prediction.",
      "Beginner rule: learn on the smallest size your demo allows, and always know, before you click, how much money one pip is worth on your trade."
    ] },
  { id: "l2", tag: "Risk management", title: "The 1% rule: how traders survive losing streaks",
    excerpt: "Risk a tiny, fixed slice of your account per trade so no single loss — or bad week — can finish you.",
    body: [
      "Every trader loses trades, including professionals. The difference between surviving and blowing an account is usually position size, not accuracy. The classic guideline is to risk no more than about 1% of your account on any single trade.",
      "Work backwards: decide where your stop-loss goes first (the price that proves your idea wrong), measure that distance in pips, then choose a lot size so that distance equals roughly 1% of your balance. If the stop is far away, the lot size must be smaller.",
      "With 1% risk, even ten losses in a row cost about 10% of the account — painful, but recoverable. With 10% risk per trade, the same streak nearly wipes you out. Survival first, growth second."
    ] },
  { id: "l3", tag: "Chart reading", title: "Support, resistance and trend: read a chart in 60 seconds",
    excerpt: "Three questions to ask any chart before anything else: which way is it trending, and where did price turn before?",
    body: [
      "Start with the trend. Higher highs and higher lows means buyers are in control; lower highs and lower lows means sellers are. Sideways means neither — and sideways markets punish trend-following ideas.",
      "Support is a price area where falls have stopped before; resistance is where rises have stopped. Treat them as zones, not exact lines, and expect price to react near them rather than bounce perfectly.",
      "A simple routine: look at the daily chart for direction, then a lower timeframe for timing. Trading with the bigger trend, near a clear level, beats guessing in the middle of nowhere."
    ] },
  { id: "l4", tag: "Chart reading", title: "Candlesticks without the magic: what one candle really says",
    excerpt: "Open, high, low, close — a candle is a story of a fight between buyers and sellers, not a prediction machine.",
    body: [
      "Each candle shows four prices for its period: where price opened, the highest and lowest it reached, and where it closed. A long body means one side dominated; long wicks mean price went somewhere and got rejected.",
      "Single candle names matter less than location. A strong rejection wick at a known support zone says more than the same candle in the middle of a range. Context first, pattern second.",
      "Wait for the candle to close before judging it. A candle that looks perfect halfway through its period can finish as the opposite signal."
    ] },
  { id: "l5", tag: "Psychology", title: "Revenge trading, FOMO and overtrading: the three account killers",
    excerpt: "Most blown accounts are not bad analysis — they are emotional decisions made in the five minutes after a loss.",
    body: [
      "Revenge trading is jumping straight back in, bigger, to win back a loss. FOMO is entering late because price is running without you. Overtrading is taking mediocre setups out of boredom. All three feel urgent and all three are expensive.",
      "Practical defences: a daily loss limit after which you stop, a fixed number of trades per day, and a written plan you check before entering. If a trade is not in the plan, it does not happen.",
      "Keep a simple journal: why you entered, where the stop was, how you felt. After a month, your own patterns will be obvious — and fixable."
    ] },
  { id: "l6", tag: "Gold", title: "Trading gold (XAU/USD): why it moves and why it bites",
    excerpt: "Gold reacts to the dollar, interest rates and fear — and it moves fast enough to punish oversized positions.",
    body: [
      "Gold is priced in US dollars, so a stronger dollar usually pressures gold and a weaker dollar supports it. Real interest rates matter too: when holding cash pays well, gold (which pays nothing) looks less attractive, and the reverse also holds.",
      "In panics, money often runs to gold as a safe haven — but not always, and not instantly. News spikes around US data releases can move gold many dollars in minutes.",
      "Because gold's daily range is large, position size must be smaller than beginners expect. Check what one point of movement is worth on your lot size before trading it live; demo first."
    ] },
  { id: "l7", tag: "Crypto", title: "Crypto trading basics: volatility, custody and scams",
    excerpt: "24/7 markets, huge swings, and more scams than any other market — the safety rules come before the strategy.",
    body: [
      "Crypto trades around the clock and routinely moves several percent in a day. That volatility cuts both ways: use smaller position sizes than you would in forex, and expect weekend gaps in liquidity.",
      "Custody is part of trading. Use strong unique passwords, two-factor authentication, and be careful with links and 'support' messages — exchanges never ask for your password or seed phrase. Anyone promising guaranteed returns is running a scam.",
      "Learn order types on small amounts first: market orders execute immediately at the available price, limit orders wait for your price. In fast markets the difference matters."
    ] },
  { id: "l8", tag: "Beginner mistakes", title: "10 beginner mistakes that cost real money",
    excerpt: "No stop-loss, huge leverage, trading news spikes blind, copying signals — the classics, and how to avoid each.",
    body: [
      "The list is familiar because almost everyone makes them: trading without a stop-loss, using maximum leverage, risking rent money, copying strangers' signals, trading every pair at once, and quitting the demo after three lucky days.",
      "Also common: moving the stop-loss further away when losing, adding to losing trades, ignoring the economic calendar before big releases, and judging a strategy by one week of results.",
      "The fix is boring and works: one market, one simple plan, small fixed risk, a journal, and months of demo practice before real money. Boring is what survival looks like."
    ] },
  { id: "l9", tag: "Glossary", title: "Glossary: spread, leverage, margin, swap and slippage",
    excerpt: "The five cost words every trader must understand before opening a live account.",
    body: [
      "Spread is the gap between buy and sell price — your first cost on every trade. Leverage lets you control a position larger than your deposit; it multiplies both gains and losses, which is why small accounts with big leverage die fast.",
      "Margin is the deposit locked to keep a leveraged trade open; if losses eat too much of it, the broker closes your trades (a margin call / stop-out). Swap is the overnight financing charge or credit for holding a position past the daily rollover.",
      "Slippage is getting a worse price than requested, common in fast news moves. None of these are hidden traps — they are the normal costs of trading, and your plan must survive them."
    ] },
  { id: "l10", tag: "Forex news", title: "How to read forex news without getting trapped",
    excerpt: "Headlines move markets for minutes; context decides the day. A beginner routine for using news safely.",
    body: [
      "Forex news is useful for knowing what might move price, not for chasing every headline. Before a major release, note the event, the expected number, the previous number, and which currency it affects. The surprise — actual versus expected — usually matters more than whether the number sounds good or bad.",
      "Wait for the first spike to settle. Spreads often widen around releases, stops can slip, and price may reverse once traders read the details. Many beginners do better observing the reaction on demo than trying to be first.",
      "After the event, write down what happened: the forecast, the result, the first move and where price was an hour later. Over time you will learn which releases truly matter for the pair or gold market you follow."
    ] },
  { id: "l11", tag: "Economic calendar", title: "Economic calendar for beginners: CPI, NFP and rate decisions",
    excerpt: "The three release types that move forex and gold most, and how to plan around them instead of being surprised.",
    body: [
      "An economic calendar lists scheduled data releases by time and expected impact. For forex and gold, the big ones are usually inflation data such as CPI, jobs data such as US non-farm payrolls (NFP), and central-bank interest-rate decisions with their press conferences.",
      "Inflation and jobs numbers change expectations about future interest rates. Higher-than-expected inflation can push rate expectations up, often supporting the currency and pressuring gold, but positioning and revisions can produce the opposite first move.",
      "Beginner routine: check the calendar before your session, mark high-impact events in your time zone, reduce size or stay out around them, and never hold an oversized leveraged position through a release just to see what happens."
    ] },
  { id: "l12", tag: "Practice", title: "From demo to live: a safer first 90 days",
    excerpt: "A simple progression — one market, one plan, a journal, tiny size — for moving from practice to real money.",
    body: [
      "Days 1–30: pick one market, such as EUR/USD or gold, and one simple setup. Trade it only on demo, risk the same small percentage each time, and journal every trade with a screenshot and one sentence on why you entered.",
      "Days 31–60: review the journal weekly. Remove the setup variations that lose, keep the rules you actually followed, and measure results over at least a few dozen trades — not over one exciting day. If you cannot follow the plan on demo, real money will not fix it.",
      "Days 61–90: if the demo record is consistent and you understand your costs, consider the smallest live size your broker allows, with money you can afford to lose. Expect emotions to change; your job is to keep size, stops and journal exactly the same."
    ] },
  { id: "l13", tag: "Forex for beginners", title: "Forex trading for beginners: how to start learning step by step",
    excerpt: "A calm beginner path: learn pairs and pips, practise on demo, master risk first, and only then think about real money.",
    body: [
      "Start with vocabulary, not trades. Understand currency pairs, pips, lots, spread and leverage until you can explain each one out loud without looking it up. Then learn how orders work — market, limit and stop orders — on a demo account where mistakes are free.",
      "Next, pick one major pair such as EUR/USD and study how it behaves around the economic calendar: inflation, jobs data and central-bank decisions. Read the daily forex news to know what might move price, but do not chase every headline; beginners usually lose by reacting fastest, not by knowing least.",
      "Only after weeks of demo practice with a written plan, fixed small risk per trade and a journal should real money even enter the conversation — and then only the smallest size, with money you can afford to lose. Education first, demo second, live last: that order is the whole secret."
    ] },
  { id: "l14", tag: "Forex basics", title: "What is a pip in forex? Pip, lot and spread explained simply",
    excerpt: "A pip is the small unit price moves in; lot size decides what each pip is worth; spread is your first cost on every trade.",
    body: [
      "For most currency pairs, a pip is a move of 0.0001 — the fourth decimal place. If EUR/USD moves from 1.0850 to 1.0860, that is 10 pips. Yen pairs are the exception: there a pip is the second decimal place, so USD/JPY moving from 155.20 to 155.30 is also 10 pips.",
      "What a pip is worth in money depends on your lot size. On a standard lot (100,000 units) one pip on EUR/USD is roughly 10 US dollars; on a micro lot (1,000 units) it is roughly 10 cents. Same market, same pips — completely different risk. Always check the pip value on your platform before entering.",
      "Spread is the gap between the buy and sell price, so every trade starts slightly negative. If the spread is 1 pip and price moves 10 pips your way, you keep about 9. Wide spreads around news releases are why beginners should avoid trading the exact moment of big data."
    ] },
  { id: "l15", tag: "India basics", title: "How to start forex trading in India: legal basics beginners must know",
    excerpt: "Indian residents face specific rules: currency derivatives on Indian exchanges are the regulated route, while overseas margin forex platforms are a legal risk.",
    body: [
      "This is general education, not legal advice, and rules can change — always check the latest RBI and SEBI guidance. In India, residents can trade currency derivatives (such as USD/INR, EUR/INR, GBP/INR and JPY/INR) on recognised Indian exchanges through a SEBI-registered broker, using a demat/trading account and Indian bank funding.",
      "The RBI has repeatedly warned that forex trading on unauthorised electronic platforms — typically overseas websites or apps offering margin trading in foreign currency pairs — is not permitted for Indian residents under FEMA, and it publishes an Alert List of unauthorised platforms. Depositing through cards, UPI or crypto to such platforms can create legal and money-recovery problems even if the app looks professional.",
      "Safe beginner path in India: learn free first, practise on demo, and if you trade currencies at all, use only the regulated exchange route with a registered broker. Never trust anyone selling signals, guaranteed returns, or a 'VIP' group that asks for a deposit to unlock tips."
    ] },
  { id: "l16", tag: "Gold", title: "Gold trading for beginners: XAUUSD basics, timing and risk",
    excerpt: "What XAUUSD means, what moves gold prices, when it is most active, and why beginners must use smaller size than they expect.",
    body: [
      "XAUUSD is simply the price of one troy ounce of gold in US dollars. When you read gold news, three drivers explain most moves: the US dollar (a stronger dollar usually pressures gold), interest-rate expectations (higher real rates make non-yielding gold less attractive), and safe-haven demand during fear or crisis.",
      "Gold is usually most active during London and New York hours, especially around US inflation, jobs and Federal Reserve news. Those releases can move gold many dollars in minutes, with spreads widening at the same time — exciting to watch, dangerous to chase with leverage.",
      "Beginner rules for gold: demo first, check what a one-dollar move is worth on your lot size, keep risk near 1% of your account per trade, and set your stop-loss before entering. Gold rewards patience and punishes oversized positions faster than almost any other market."
    ] },
  { id: "l17", tag: "Chart reading", title: "How to read candlestick charts: a beginner guide with examples",
    excerpt: "Green and red candles, bodies and wicks, timeframes and trend — how to read a candlestick chart without memorising fifty pattern names.",
    body: [
      "Each candlestick summarises one period: the open, high, low and close. A green (or white) candle closed higher than it opened; a red (or black) candle closed lower. The thick part is the body; the thin lines are wicks showing how far price travelled before being rejected.",
      "Read three things in order. First the timeframe: a daily candle matters more than a one-minute candle. Second the trend: are highs and lows rising, falling, or going sideways? Third the location: a strong rejection wick at a known support or resistance zone means more than the same candle in the middle of nowhere.",
      "Skip memorising dozens of pattern names. Practise on free charts: mark the trend, mark two or three levels where price turned before, and write what the last few candles say about buyers versus sellers. That simple routine is how chart reading actually starts."
    ] },
  { id: "l18", tag: "Stock market India", title: "Stock market basics for beginners in India: shares, demat, Nifty and Sensex",
    excerpt: "What a share is, why you need a demat account, what Nifty and Sensex measure, and a safe order to learn investing and trading.",
    body: [
      "A share is a small ownership piece of a company. In India you hold shares electronically in a demat account, linked to a trading account with a SEBI-registered broker and your bank account. Orders go to exchanges such as NSE and BSE during market hours.",
      "Sensex tracks 30 large BSE companies and Nifty 50 tracks 50 large NSE companies; when people say 'the market is up', they usually mean these indices. Daily stock market news — earnings, RBI decisions, global cues, crude oil and the rupee — moves these indices and individual stocks with them.",
      "Beginner order of learning: first understand investing basics and index funds, then how orders, charges and taxes work, and only later short-term trading, which is far riskier than it looks on social media. Free structured material such as Zerodha Varsity (linked in our free courses) covers this path well."
    ] },
  { id: "l19", tag: "Crypto basics", title: "Cryptocurrency for beginners: Bitcoin basics and safety rules",
    excerpt: "What Bitcoin and crypto actually are, why prices swing so hard, and the wallet, exchange and scam-safety rules to learn before buying anything.",
    body: [
      "A cryptocurrency is a digital asset recorded on a blockchain — a shared ledger no single company controls. Bitcoin, the first and largest, has a fixed maximum supply, which is why supporters call it digital gold; most other coins (altcoins) are far smaller, newer and riskier.",
      "Crypto trades 24 hours a day, seven days a week, and double-digit daily swings are normal. Crypto news — regulation, exchange problems, ETF flows, hacks — can move prices violently, and leverage products multiply both gains and liquidations.",
      "Safety before strategy: use only well-known regulated platforms available in your country, turn on two-factor authentication, never share your seed phrase, and treat every 'guaranteed return' or doubling scheme as a scam. Learn custody and order types with tiny amounts before considering anything larger."
    ] },  { id: "l20", tag: "Risk management", title: "Stop-loss and take-profit explained: set both before you trade",
    excerpt: "A stop-loss caps your loss, a take-profit locks your target — how to place both using levels and risk-reward, not hope.",
    body: [
      "A stop-loss is an order that closes your trade automatically if price moves against you to a level you chose in advance. A take-profit does the opposite: it closes the trade when price reaches your target. Together they turn a vague idea — 'I think EUR/USD will rise' — into a complete plan with a defined worst case and a defined goal, decided while you are calm instead of mid-trade while you are emotional.",
      "Place the stop where your idea is actually wrong, not where the loss feels comfortable. If you buy near a support zone, the stop usually belongs a little beyond that zone, with room for normal wicks and spread. Then size the position backwards from the stop distance: if the stop is 40 pips away and you risk about 1% of your account, your lot size must make 40 pips equal that 1% — our free risk calculator on the tools page does this arithmetic. A tight stop with a huge lot and a wide stop with a tiny lot can risk the same money; what matters is the total.",
      "Set the take-profit at a realistic level too — for example before the next strong resistance zone — and compare the two distances. Risking 40 pips to make 20 pips means you must win more than two trades out of three just to break even after spread; risking 40 to make 80 gives your plan room to be wrong often and still survive. Neither ratio guarantees anything, but checking it before entering stops you taking trades where the maths was against you from the start.",
      "Two beginner traps to avoid: moving the stop further away when losing (that silently increases your risk beyond the plan), and removing the take-profit out of greed after price reaches it. Also remember stops are not magic shields — in fast news moves, price can gap or slip past your stop, so the actual loss can be larger, especially with leverage. Practise setting both orders on every demo trade until it is automatic; a trade without a stop is not a plan, it is a hope."
    ] },
  { id: "l21", tag: "Market hours", title: "Forex market hours in IST: when markets are open in India",
    excerpt: "Forex runs 24 hours, five days a week — but activity is not equal all day. The Tokyo, London and New York sessions in IST, and when beginners should simply watch.",
    body: [
      "Forex has no single opening bell. It trades around the clock from Monday to Friday as activity passes from one financial centre to the next, then closes for the weekend. For a learner in India the useful question is not 'is the market open?' but 'who is awake and trading right now?' — because that decides how much price moves and how wide the spread is.",
      "In rough IST terms (exact times shift by about an hour when the US and Europe change their clocks): the Tokyo session runs through the Indian morning, roughly 5:30 a.m. to 2:30 p.m. IST, and is usually the quietest for pairs like EUR/USD, though yen pairs can be livelier. London takes over in the Indian afternoon, roughly 1:30 p.m. to 10:30 p.m. IST in winter and about an hour earlier in summer, and activity normally picks up. New York joins in the Indian evening, roughly 6:30 p.m. to 3:30 a.m. IST in winter. The London–New York overlap in the Indian evening is typically the busiest window of the day, and big US releases such as CPI and non-farm payrolls land then too — 7:00 p.m. IST in US winter, 6:00 p.m. IST in US summer. Our economic calendar page shows those events in IST so you never have to convert time zones in your head.",
      "Busiest does not mean best for a beginner. The evening overlap is when gold and major pairs can jump many pips in seconds around news, spreads widen, and a stop-loss can slip to a worse price than planned. A calmer learning routine from India is to study charts and read the day's forex news in the morning or early afternoon, watch how price behaves when London opens, and treat the US data releases as observation practice on demo rather than a race to click first.",
      "Two more timing traps: late at night in India, after New York winds down, liquidity thins and spreads often widen, so the same trade costs more; and holding leveraged positions over the weekend means price can gap when markets reopen on Monday, jumping past your stop. Pick one session that fits your routine, learn its character on demo for a few weeks, and write down what you see — knowing when your market is awake, sleepy or dangerous is a risk skill, not a signal."
    ] },
  { id: "l22", tag: "Forex basics", title: "What is leverage in forex? Margin and margin call explained",
    excerpt: "Leverage lets a small deposit control a bigger position — and lose faster. Margin, free margin, margin call and stop-out, with a worked example.",
    body: [
      "Leverage is borrowed buying power. At 1:100 leverage, every 1 dollar of margin deposit can control about 100 dollars of position value; at 1:10, it controls about 10 dollars. The deposit locked to open and hold that position is called margin. Margin is not a fee and not your maximum loss — it is collateral your broker holds while the trade is open, and your profit or loss is worked out on the full position size, not on the margin.",
      "A worked example makes the danger concrete. Suppose EUR/USD is at 1.0850 and you open 0.1 lot, which is 10,000 units, so the position is worth roughly 10,850 dollars. At 1:100 leverage the required margin is about 108.50 dollars; at 1:10 it is about 1,085 dollars. Either way, one pip on 0.1 lot is worth about 1 dollar, so a 50-pip move against you loses about 50 dollars. Notice what changed and what did not: leverage changed how much deposit was locked, but the lot size decided how fast money moved. High leverage does not make a given trade riskier by itself — it tempts you to open a lot size your account cannot survive.",
      "Two numbers on your platform watch this for you. Equity is your balance plus floating profit or loss on open trades. Margin level is equity divided by used margin, shown as a percentage, and free margin is what is left to open new trades or absorb losses. If losses drag margin level down to your broker's margin-call level, you may be warned and blocked from opening new trades; if it falls further to the stop-out level, the broker starts closing your positions automatically, usually the losing ones first, to protect itself. Exact percentages vary by broker, so read them in the account terms before depositing anywhere — never discover them during a crash.",
      "Beginner rules that keep leverage boring: choose lot size from your stop-loss distance and a fixed small risk, such as the 1% rule in our earlier lesson, and let the required margin be whatever it is; keep total open positions small enough that one bad news spike cannot trigger a stop-out; and treat advertising that leads with huge leverage — 1:500, 1:1000 — as a warning sign, not a feature, especially from unauthorised platforms targeting Indian residents. Practise on demo, watch the margin level column while trades move, and use the free calculators on our tools page until the arithmetic is automatic. Leverage is a tool for capital efficiency; for a beginner its main job is to be kept low and respected."
    ] },
  { id: "l23", tag: "Risk management", title: "How to calculate position size in forex: a beginner example",
    excerpt: "Position size is not a guess: account risk divided by stop-loss distance gives your lot size. A worked EUR/USD and gold example, step by step.",
    body: [
      "Most beginners choose lot size by feeling — 0.01 feels safe, 0.1 feels exciting — and only afterwards discover what a loss would cost. Position sizing flips that order. You decide the money you are willing to lose first, measure your stop-loss distance second, and let those two numbers tell you the lot size. The formula is simple: lot size = risk amount divided by (stop-loss distance in pips x pip value of one standard lot). On USD-quoted major pairs like EUR/USD, one standard lot is worth about 10 dollars per pip, so the arithmetic stays friendly.",
      "Worked example. Suppose your account is 1,000 dollars and you risk 1 percent per trade, so your risk amount is 10 dollars. Your chart idea needs a stop-loss 25 pips away. Lot size = 10 divided by (25 x 10) = 10 divided by 250 = 0.04 lot. Check it backwards: 0.04 lot is worth about 0.40 dollars per pip, and 25 pips x 0.40 = 10 dollars — exactly your planned risk, before spread and any slippage. Notice the stop distance did the deciding: a wider 50-pip stop on the same account would halve the size to 0.02 lot, while a tighter 10-pip stop would allow 0.1 lot for the same 10 dollars at risk. Same risk, different size — that is the whole point.",
      "Gold (XAUUSD) works the same way, only the pip value changes: one standard lot of gold is 100 ounces, so a 1-dollar price move is about 100 dollars per lot. If you risk 10 dollars with a stop 5 dollars away from entry, lot size = 10 divided by (5 x 100) = 0.02 lot, which loses about 2 dollars for every 1-dollar move against you, reaching roughly 10 dollars at the stop. This is why gold punishes beginners who copy a forex lot size across: the same 0.1 lot that risks 25 dollars on a 25-pip EUR/USD stop risks about 50 dollars on a 5-dollar gold stop. Always ask what one pip, or one dollar of movement, is worth on your size before entering — our free position-size calculator on the tools page does this division for you.",
      "Three practical rules finish the lesson. First, always round the lot size down, never up, so rounding cannot push you past your risk limit. Second, if the calculated size is below your broker's minimum (often 0.01 lot), the honest answer is to skip the trade or practise it on demo — forcing the minimum lot means risking more than your plan allows. Third, count all open trades together: three positions each risking 1 percent on correlated pairs like EUR/USD and GBP/USD can lose close to 3 percent in one dollar move, so total open risk matters, not just per-trade risk. Practise the calculation on every demo trade until it takes ten seconds; position size is the one part of trading that is fully in your control, and it decides whether a normal losing streak is a lesson or the end of the account."
    ] },
];

/* ================= Free courses (verified links, plain, no affiliate) ================= */
const COURSES = [
  { name: "School of Pipsology", provider: "BabyPips", level: "Beginner → Intermediate", topic: "Forex",
    covers: "The classic structured forex curriculum: pairs, pips, leverage, chart reading, support/resistance, risk and psychology, in short written lessons with quizzes.",
    review: "Strength: the most complete free forex foundation, in plain language. Limit: text-only, some examples feel dated, and some advanced material sits behind their premium tier — the core school path is free.",
    url: "https://www.babypips.com/learn/forex" },
  { name: "IG Academy", provider: "IG", level: "Beginner → Advanced", topic: "Forex & Trading",
    covers: "Step-by-step interactive courses: how trading works, orders and leverage, planning and risk management, technical analysis and trading psychology, with quizzes.",
    review: "Strength: polished, structured and genuinely free. Limit: it is a broker's academy, so examples lean toward their products (CFDs) — learn the concepts, ignore the sales path.",
    url: "https://www.ig.com/en/learn-to-trade/ig-academy" },
  { name: "Binance Academy", provider: "Binance", level: "Beginner → Intermediate", topic: "Crypto",
    covers: "Crypto and blockchain fundamentals, wallets and security, trading basics, DeFi and Web3, in articles, videos and structured tracks with quizzes.",
    review: "Strength: huge free library, good on security and custody. Limit: exchange-run, so product content mixes with education; a few university-style courses are paid — the main tracks are free.",
    url: "https://www.binance.com/en/academy" },
  { name: "Zerodha Varsity", provider: "Zerodha", level: "Beginner → Intermediate", topic: "Stocks (India)",
    covers: "Free textbook-style modules on Indian stock markets, technical analysis, futures, options and personal finance, written for Indian learners.",
    review: "Strength: clear, honest, India-specific and completely free. Limit: focused on Indian equities/derivatives, not forex pairs.",
    url: "https://zerodha.com/varsity/" },
  { name: "Investopedia — Dictionary & Tutorials", provider: "Investopedia", level: "Beginner", topic: "All markets",
    covers: "The reference dictionary of finance plus tutorials on trading, forex, crypto, options and economics. Best used as a lookup companion while learning elsewhere.",
    review: "Strength: any term you meet, explained reliably. Limit: it is a reference, not a step-by-step course, and some Academy courses are paid.",
    url: "https://www.investopedia.com/" },
  { name: "TradingView Education & Ideas", provider: "TradingView", level: "Beginner → Intermediate", topic: "Charting",
    covers: "Free charts for forex, gold, crypto and stocks, paper trading to practise, and a large library of community chart ideas and education posts.",
    review: "Strength: the best free place to practise reading real charts. Limit: community ideas vary wildly in quality — treat them as opinions, never as signals.",
    url: "https://www.tradingview.com/education/" },
  { name: "ChartSchool", provider: "StockCharts", level: "Intermediate", topic: "Technical analysis",
    covers: "A deep free encyclopedia of technical analysis: chart patterns, indicators, overlays and market breadth, with example charts.",
    review: "Strength: serious depth on indicators and patterns. Limit: stock-market flavoured and denser reading than BabyPips — better as a second step.",
    url: "https://chartschool.stockcharts.com/" },
  { name: "Khan Academy — Economics & Finance", provider: "Khan Academy", level: "Beginner", topic: "Money basics",
    covers: "Free video lessons on money, banking, interest, inflation and how markets work — the background knowledge that makes trading news make sense.",
    review: "Strength: world-class teaching, fully free, no sales angle. Limit: general finance, not trading technique.",
    url: "https://www.khanacademy.org/economics-finance-domain" },
];



/* Keyword-intent section copy + FAQ (natural language, no stuffing).
   Targets: forex news today, gold news today, crypto news today,
   stock market news today, business news today, finance news. */

/* ================= Free video lessons (YouTube embeds) =================
   Hand-picked free lessons from established educators' official
   channels, verified 2026-12-16 (title + channel checked). Videos
   stay on YouTube and are embedded with the privacy-enhanced
   youtube-nocookie player only after a click — nothing is downloaded
   or rehosted. Education only; several creators also sell premium
   training, noted honestly where relevant. */
const VIDEOS = [
  { yt: "_KRelepN4Ek", cat: "Forex", level: "Beginner", lang: "English", channel: "Rayner Teo", channelUrl: "https://www.youtube.com/@tradingwithrayner",
    title: "Forex Trading for Beginners #1: What is Forex Trading and How Does it Work",
    desc: "Part 1 of a free step-by-step beginner series: what the forex market is, who trades it, and how currency pairs move.",
    note: "Free series on YouTube; the creator also sells premium training — you do not need it to learn the basics." },
  { yt: "FYt_wb_kOtQ", cat: "Forex", level: "Beginner", lang: "English", channel: "Rayner Teo", channelUrl: "https://www.youtube.com/@tradingwithrayner",
    title: "Forex Trading for Beginners #2: What are the Major Currency Pairs",
    desc: "Part 2 of the same free series: EUR/USD, GBP/USD, USD/JPY and the other major pairs beginners actually watch.",
    note: "" },
  { yt: "z7538iNe2Pw", cat: "Forex", level: "Beginner", lang: "English", channel: "Trading 212", channelUrl: "https://www.youtube.com/@Trading212",
    title: "Forex Trading for Beginners",
    desc: "A broker academy's plain-English introduction to forex: pairs, pips, leverage and how a trade is placed.",
    note: "Older video — the fundamentals still hold, but app screens and examples are dated. It is a broker's channel, so ignore any product push." },
  { yt: "GprwlQ-5OC4", cat: "Forex", level: "Beginner", lang: "English", channel: "Adam Khoo", channelUrl: "https://www.youtube.com/@AdamKhoo",
    title: "Professional Forex Trading Course Lesson 1",
    desc: "Lesson 1 of Adam Khoo's forex course: what forex is, the 24-hour market, currency symbols, reading quotes and lot sizes.",
    note: "Lesson 1 is free on YouTube; the full course is paid. The free lesson alone covers the core vocabulary well." },
  { yt: "RB0wCB3Q9MQ", cat: "Gold", level: "Beginner", lang: "Hindi / Urdu", channel: "Qazi Forex Tips", channelUrl: "https://www.youtube.com/@QaziForexTips",
    title: "XAUUSD Explained: Gold Trading, Buy & Sell, Forex Market Hours (Urdu/Hindi)",
    desc: "Gold (XAUUSD) explained in Hindi/Urdu: troy ounce vs tola, why the chart price differs from the jeweller's rate, buy/sell meaning and market hours in India/Pakistan time.",
    note: "Free structured course in Hindi/Urdu; the channel states it does not sell signals or promise profit. Still verify everything yourself and practise on demo." },
  { yt: "C3KRwfj9F8Q", cat: "Charts & Risk", level: "Beginner", lang: "English", channel: "Rayner Teo", channelUrl: "https://www.youtube.com/@tradingwithrayner",
    title: "The Ultimate Candlestick Patterns Trading Course (For Beginners)",
    desc: "A full free candlestick course: engulfing patterns, hammer, shooting star, doji, morning/evening star — and how NOT to trade patterns blindly.",
    note: "Free course; premium training is promoted in the description. Patterns are probabilities, never guarantees." },
  { yt: "y7iVTTH5tOA", cat: "Stock Market", level: "Beginner", lang: "English", channel: "Rayner Teo", channelUrl: "https://www.youtube.com/@tradingwithrayner",
    title: "The Ultimate Stock Trading Course (for Beginners)",
    desc: "A 97-minute free stock trading course: what a stock is, fundamental vs technical analysis, position sizing and a full risk-management chapter.",
    note: "Long but structured, with chapter timestamps. Free; premium training is promoted in the description." },
  { yt: "Wnf2vKG90w8", cat: "Crypto", level: "Beginner", lang: "English", channel: "Binance Academy", channelUrl: "https://www.youtube.com/@BinanceAcademy",
    title: "What is Bitcoin — Explained for Beginners",
    desc: "Binance Academy's official explainer: what Bitcoin is, how the blockchain works, and the 21 million supply cap.",
    note: "Exchange-run academy — good on concepts and security; remember the exchange earns when you trade." },
  { yt: "a5XfQWUUZM8", cat: "Crypto", level: "Beginner", lang: "English", channel: "Binance Academy", channelUrl: "https://www.youtube.com/@BinanceAcademy",
    title: "What is Cryptocurrency — Explained for Beginners",
    desc: "Cryptocurrency basics from Binance Academy: coins vs tokens, wallets, and why prices swing so hard.",
    note: "Exchange-run academy — learn the concepts and custody safety first, strategy later." },
  { yt: "yahEP620480", cat: "Finance & Macro", level: "Beginner", lang: "English", channel: "Khan Academy", channelUrl: "https://www.youtube.com/@khanacademy",
    title: "What is Inflation? — Khan Academy",
    desc: "Inflation explained clearly: why CPI releases move the dollar, gold and stocks within minutes.",
    note: "Fully free nonprofit education, no sales angle." },
  { yt: "C8Eb4-Wz27A", cat: "Finance & Macro", level: "Beginner", lang: "English", channel: "Khan Academy", channelUrl: "https://www.youtube.com/@khanacademy",
    title: "Monetary Policy Tools — Khan Academy",
    desc: "How central banks use interest rates and other tools — the background behind every Fed, ECB and RBI decision headline.",
    note: "Fully free nonprofit education, no sales angle." },
  { yt: "uBlmA-ZXXZw", cat: "Finance & Macro", level: "Beginner", lang: "English", channel: "Zerodha Varsity", channelUrl: "https://www.youtube.com/@varsitybyzerodha",
    title: "What is GDP? Explained — Zerodha Varsity",
    desc: "GDP explained for Indian learners by Zerodha's free education arm — why growth data moves markets.",
    note: "Free and India-focused. Varsity also runs Hindi material on its website and Hindi channel." },
  { yt: "tHxwyWnNu0c", cat: "Stock Market", level: "Beginner", lang: "Hindi / Hinglish", channel: "CA Rachana Ranade", channelUrl: "https://www.youtube.com/@CARachanaRanade",
    title: "How to Start Investing in Your 20s — CA Rachana Ranade",
    desc: "A popular Hindi/Hinglish starting point for Indian beginners: why to start early, and the basic order of investing steps.",
    note: "Free video; the creator also sells paid courses — the free basics here are enough to begin learning." },
];
const VIDEO_CATS = ["Forex", "Gold", "Charts & Risk", "Crypto", "Stock Market", "Finance & Macro"];
const LESSON_VIDEO = { l1: "_KRelepN4Ek", l13: "_KRelepN4Ek", l14: "FYt_wb_kOtQ", l17: "C3KRwfj9F8Q", l4: "C3KRwfj9F8Q", l3: "y7iVTTH5tOA", l2: "y7iVTTH5tOA", l6: "RB0wCB3Q9MQ", l16: "RB0wCB3Q9MQ", l19: "Wnf2vKG90w8", l7: "a5XfQWUUZM8", l11: "yahEP620480", l10: "C8Eb4-Wz27A", l18: "tHxwyWnNu0c" };
const COURSE_VIDEOS = {
  "BabyPips": ["_KRelepN4Ek", "FYt_wb_kOtQ", "z7538iNe2Pw"],
  "IG": ["GprwlQ-5OC4", "z7538iNe2Pw"],
  "Binance": ["Wnf2vKG90w8", "a5XfQWUUZM8"],
  "Zerodha": ["uBlmA-ZXXZw", "tHxwyWnNu0c"],
  "Investopedia": ["yahEP620480", "C8Eb4-Wz27A"],
  "TradingView": ["C3KRwfj9F8Q", "y7iVTTH5tOA"],
  "StockCharts": ["C3KRwfj9F8Q", "y7iVTTH5tOA"],
  "Khan Academy": ["yahEP620480", "C8Eb4-Wz27A", "uBlmA-ZXXZw"],
};
const videoById = (yt) => VIDEOS.find((v) => v.yt === yt);
function videoCard(v) {
  return `<article class="card video-card">
    <button type="button" class="video-facade" data-yt="${esc(v.yt)}" aria-label="Play video: ${esc(v.title)} by ${esc(v.channel)}">
      <img src="https://i.ytimg.com/vi/${esc(v.yt)}/hqdefault.jpg" alt="${esc(v.title)} — video thumbnail" width="480" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer">
      <span class="video-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
    </button>
    <div class="card-body">
      <span class="cat-tag">${esc(v.cat)}</span> <span class="cat-tag level-tag">${esc(v.level)}</span> <span class="cat-tag level-tag">${esc(v.lang)}</span>
      <h3 class="card-title">${esc(v.title)}</h3>
      <p class="card-meta">by <a href="${esc(v.channelUrl)}" target="_blank" rel="noopener noreferrer">${esc(v.channel)}</a> · Free on YouTube</p>
      <p class="card-excerpt">${esc(v.desc)}</p>
      ${v.note ? `<p class="course-review">${esc(v.note)}</p>` : ""}
      <div class="card-foot">${bookmarkBtn("video", v.yt, v.title, "/videos")}${shareBar(v.title + " — free video lesson", "/videos")}</div>
    </div></article>`;
}
function bindVideos(root) {
  $$(".video-facade", root).forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = "1";
    b.addEventListener("click", () => {
      const wrap = document.createElement("div");
      wrap.className = "video-embed";
      wrap.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&rel=0" title="YouTube video player" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
      b.replaceWith(wrap);
    });
  });
}

/* Saved bookmarks — browser localStorage only, no account, nothing
   leaves the device. */
const SAVED_KEY = "a4_saved_v1";
function loadSaved() { try { const v = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
function storeSaved(list) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch { /* private mode */ } }
const isSaved = (type, id) => loadSaved().some((s) => s.type === type && s.id === id);
function bookmarkBtn(type, id, title, path) {
  const on = isSaved(type, id);
  return `<button type="button" class="bookmark-btn${on ? " saved" : ""}" data-bm-type="${esc(type)}" data-bm-id="${esc(id)}" data-bm-title="${esc(title)}" data-bm-path="${esc(path)}" aria-pressed="${on}">${on ? "Saved" : "Save"}</button>`;
}
function bindBookmarks(root) {
  $$(".bookmark-btn", root).forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = "1";
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const { bmType, bmId, bmTitle, bmPath } = b.dataset;
      let list = loadSaved();
      if (list.some((s) => s.type === bmType && s.id === bmId)) {
        list = list.filter((s) => !(s.type === bmType && s.id === bmId));
        toast("Removed from saved");
      } else {
        list.unshift({ type: bmType, id: bmId, title: bmTitle, path: bmPath, at: Date.now() });
        toast("Saved on this device");
      }
      storeSaved(list);
      $$(`.bookmark-btn[data-bm-type="${bmType}"][data-bm-id="${bmId}"]`).forEach((x) => {
        const on = isSaved(bmType, bmId);
        x.classList.toggle("saved", on);
        x.setAttribute("aria-pressed", String(on));
        x.textContent = on ? "Saved" : "Save";
      });
      if (currentView === "saved") showView("saved");
    });
  });
}

/* Lesson/course cover photos (Unsplash, illustrative). */
const LESSON_IMAGES = {
  l1: "1580519542036-c47de6196ba5", l2: "1484480974693-6ca0a78fb36b", l3: "1590283603385-17ffb3a7f29f",
  l4: "1642790106117-e829e14a795f", l5: "1434030216411-0b793f4b4173", l6: "1610375461246-83df859d849d",
  l7: "1621761191319-c6fb62004040", l8: "1456513080510-7bf3a84b82f8", l9: "1456513080510-7bf3a84b82f8",
  l10: "1579532537598-459ecdaf39cc", l11: "1506784983877-45594efa4cbe", l12: "1559526324-4b87b5e36e44",
  l13: "1518186285589-2f7649de83e0", l14: "1526304640581-d334cdbbf45e", l15: "1460925895917-afdab827c52f",
  l16: "1610375461246-83df859d849d", l17: "1590283603385-17ffb3a7f29f", l18: "1611974789855-9c2a0a7236a3",
  l19: "1518546305927-5a555bb7020d", l20: "1484480974693-6ca0a78fb36b", l21: "1506784983877-45594efa4cbe",
  l22: "1526304640581-d334cdbbf45e", l23: "1484480974693-6ca0a78fb36b",
};
const COURSE_IMAGES = {
  "BabyPips": "1580519542036-c47de6196ba5", "IG": "1518186285589-2f7649de83e0",
  "Binance": "1621761191319-c6fb62004040", "Zerodha": "1611974789855-9c2a0a7236a3",
  "Investopedia": "1456513080510-7bf3a84b82f8", "TradingView": "1642790106117-e829e14a795f",
  "StockCharts": "1590283603385-17ffb3a7f29f", "Khan Academy": "1434030216411-0b793f4b4173",
};
const coverImg = (id, alt) => `<img class="card-img" src="${stockImg(id)}" alt="${esc(alt)}" width="900" height="500" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;

const SECTION_INFO = {
  "Forex": { h1: "Forex News Today", intro: "Today's forex news in one place: major currency pairs, the US dollar, central-bank decisions and the data releases moving exchange rates — headlines updated through the day, each credited to its publisher with a link to the full story.",
    lessons: ["l13", "l14", "l10", "l11"],
    faq: [["What forex news matters most today?", "Start with central-bank decisions, inflation (CPI), jobs data such as US non-farm payrolls, and anything moving the US dollar. Those releases change interest-rate expectations, which is what currency prices mostly react to."],
          ["When is forex news most active?", "During London and New York trading hours, and in the minutes around scheduled data releases. Spreads often widen then, so beginners usually do better observing the reaction than trading the spike."],
          ["Is this forex news free to read?", "Yes. Every headline here is free, shows its source, and links to the original publisher for the full story. Our beginner lessons and free-course list are free too."]] },
  "Gold": { h1: "Gold News Today (XAUUSD)", intro: "Today's gold news: XAUUSD headlines on the US dollar, interest rates, inflation and safe-haven demand — the forces that move the gold price — updated through the day with sources credited.",
    lessons: ["l16", "l6", "l11", "l2"],
    faq: [["What moves the gold price today?", "Mainly the US dollar, real interest-rate expectations, inflation data and safe-haven demand during market stress. A stronger dollar and higher rates usually pressure gold; fear and rate-cut expectations usually support it."],
          ["What does XAUUSD mean?", "XAU is the code for gold and USD is the US dollar, so XAUUSD is the price of one troy ounce of gold in dollars — the quote most gold traders watch."],
          ["Is gold good for beginners to trade?", "Gold is liquid and heavily covered, but it moves fast and leverage makes losses quick. Learn the basics free, practise on demo, and use small position sizes with a stop-loss."]] },
  "Crypto": { h1: "Crypto News Today", intro: "Today's cryptocurrency news: Bitcoin, Ethereum, regulation, exchanges and market moves, updated through the day with every headline credited to its publisher.",
    lessons: ["l19", "l7", "l2", "l5"],
    faq: [["What crypto news should beginners follow?", "Regulation in your country, major exchange or security incidents, Bitcoin ETF and institutional flows, and anything affecting whether your platform is safe. Ignore price predictions and guaranteed-return claims."],
          ["Why does crypto move so much in a day?", "It trades 24/7 with thinner liquidity than forex or stocks, and leverage liquidations can cascade. Double-digit daily swings happen — position size must respect that."],
          ["How can I learn crypto free?", "Start with our beginner lesson on Bitcoin basics and safety, then the free Binance Academy track in our free-courses list. Learn custody and scams before strategy."]] },
  "Stock Market": { h1: "Stock Market News Today", intro: "Today's stock market news: indices, earnings, global cues and investor sentiment, with Indian market context for beginners — headlines updated through the day, sources credited.",
    lessons: ["l18", "l17", "l3", "l2"],
    faq: [["What stock market news matters today?", "Index moves (Nifty, Sensex and global markets), big company earnings, RBI and Federal Reserve decisions, crude oil and currency moves. Together they set the day's sentiment."],
          ["How do beginners start learning the stock market in India?", "Understand shares, demat accounts and indices first, then orders, charges and taxes. Free structured material such as Zerodha Varsity is linked in our free courses."],
          ["Is trading stocks riskier than investing?", "Short-term trading is generally much riskier than long-term diversified investing, especially with leverage or derivatives. Education and demo practice come first."]] },
  "Finance": { h1: "Finance News Today", intro: "Today's finance news: interest rates, central banks, inflation, banking and global markets — the background that explains why forex, gold, crypto and stocks move.",
    lessons: ["l11", "l10", "l9", "l2"],
    faq: [["Why does finance news move forex and gold?", "Because interest rates and inflation decide what holding a currency pays. When rate expectations change, the dollar, gold and stocks usually reprice within minutes."],
          ["Which finance releases should I watch?", "Inflation (CPI), central-bank rate decisions and press conferences, jobs data and GDP. Our economic-calendar lesson explains each in plain words."],
          ["Where can I learn finance basics free?", "Khan Academy's economics and finance lessons are free and linked in our free-courses list, alongside our own plain-language lessons."]] },
  "Business": { h1: "Business News Today", intro: "Today's business news: companies, startups, trade, energy and the economy — headlines updated through the day, each credited to its publisher with a link to the full story.",
    lessons: ["l18", "l11", "l10", "l8"],
    faq: [["What business news affects markets most?", "Big-company earnings, mergers, energy prices, trade policy and anything changing growth or inflation expectations. Those stories spill into stocks, currencies and gold."],
          ["How often is this business news updated?", "Headlines refresh through the day from public news feeds. Each story shows its source and time so you can judge how fresh it is."],
          ["Can I read the full business stories free?", "Yes — click any headline for a short summary here, then follow the source link to read the publisher's full report."]] },
  "World": { h1: "World News Today", intro: "Today's major world news affecting markets, trade and currencies — headlines updated through the day with sources credited.",
    lessons: ["l10", "l11", "l6", "l2"],
    faq: [["Why does world news move markets?", "Wars, elections, sanctions and trade disputes change expectations for growth, energy and safe-haven assets such as gold and the dollar."],
          ["How should beginners use world news?", "Use it for context and risk awareness — for example, avoiding oversized trades during major events — not for chasing every headline."],
          ["Are these world headlines free?", "Yes, free to read here with the publisher credited and linked for the full story."]] },
};
const LEARN_FAQ = [
  ["How can I learn forex trading free as a beginner?", "Follow a structured free path: pairs, pips and lots first, then chart reading, risk management and the economic calendar, practising everything on a demo account. Our lessons and the BabyPips School of Pipsology in the free-courses list cover that path at no cost."],
  ["How long does it take to learn trading?", "Basics take weeks; consistency takes months of demo practice and journaling. Anyone promising mastery or profits in days is selling something. Treat the first 90 days as education, not income."],
  ["Do these lessons give trading signals?", "No. Everything here is education only — no buy/sell signals, no profit promises. Trading is risky and most retail traders lose money."],
];
const COURSES_FAQ = [
  ["Are these trading courses really free?", "Yes — the core tracks listed are genuinely free on the providers' own websites, with honest notes where a provider also sells premium extras. Links go straight to the original provider; there are no affiliate links."],
  ["Which free course is best for forex beginners?", "BabyPips School of Pipsology is the classic structured starting point. Pair it with free chart practice on TradingView and our plain-language lessons."],
  ["Which free course suits Indian stock market beginners?", "Zerodha Varsity covers Indian markets, demat basics, technical analysis and derivatives in textbook-style free modules."],
];
const faqHtml = (faq) => `<section class="faq" aria-label="Frequently asked questions"><h2 class="section-title">Frequently asked questions</h2>${faq.map(([q, a]) => `<details class="faq-item"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</section>`;
const faqLd = (faq) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
const SECTION_META = {
  "Forex": ["Forex News Today — Currency Market Headlines | a4ashiqur", "Forex news today: major currency pairs, central banks, dollar moves and market-moving data, updated through the day with sources credited."],
  "Gold": ["Gold News Today — XAUUSD Headlines | a4ashiqur", "Gold news today (XAUUSD): dollar, interest rates, safe-haven demand and price-moving headlines, updated through the day."],
  "Crypto": ["Crypto News Today — Bitcoin & Market Headlines | a4ashiqur", "Crypto news today: Bitcoin, Ethereum, regulation, exchanges and market moves, updated through the day."],
  "Stock Market": ["Stock Market News Today — Indices & Earnings | a4ashiqur", "Stock market news today: indices, earnings, global cues and investor sentiment, updated through the day."],
  "Finance": ["Finance News Today — Rates, Central Banks & Markets | a4ashiqur", "Finance news today: interest rates, central banks, inflation and global markets, updated through the day."],
  "World": ["World News Today | a4ashiqur", "World news today: major headlines affecting markets, trade and currencies, updated through the day."],
  "Business": ["Business News Today — Companies & Economy | a4ashiqur", "Business news today: companies, startups, trade and the economy, updated through the day."],
};


/* ================= Economic calendar (official schedules) =================
   Curated from official publisher schedules (Federal Reserve, BLS,
   ECB, Bank of England, Bank of Japan, RBI) checked 2026-12-16.
   Dates/times are facts from those schedules; wording is our own and
   each event credits its source. Official schedules do not publish
   consensus forecast/previous/actual, so none are shown or invented.
   Forex Factory's calendar was NOT copied: its notices prohibit
   republication/redistribution of calendar schedules without consent. */
const CAL_SOURCES = {
  fed: ["Federal Reserve", "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm"],
  bls: ["U.S. Bureau of Labor Statistics", "https://www.bls.gov/schedule/2027/home.htm"],
  boe: ["Bank of England", "https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates"],
  ecb: ["European Central Bank", ""],
  boj: ["Bank of Japan", ""],
  rbi: ["Reserve Bank of India", ""],
};
const CALENDAR_EVENTS = [
  // Remainder of December 2026
  { title: "Bank of England rate decision (MPC)", currency: "GBP", impact: "High", at: "2026-12-17T12:00:00+00:00", source: "boe" },
  { title: "ECB monetary policy decision", currency: "EUR", impact: "High", at: "2026-12-17T14:15:00+01:00", source: "ecb" },
  { title: "Bank of Japan monetary policy decision", currency: "JPY", impact: "High", at: "2026-12-18T12:00:00+09:00", source: "boj", note: "No fixed announcement time" },
  // US CPI + jobs (BLS 2027 schedule, 08:30 ET)
  ...[["2027-01-13","-05:00"],["2027-02-11","-05:00"],["2027-03-10","-05:00"],["2027-04-13","-04:00"],["2027-05-12","-04:00"],["2027-06-10","-04:00"],["2027-07-14","-04:00"],["2027-08-11","-04:00"],["2027-09-14","-04:00"],["2027-10-14","-04:00"],["2027-11-10","-05:00"],["2027-12-10","-05:00"]]
    .map(([d, o]) => ({ title: "US Consumer Price Index (CPI) inflation", currency: "USD", impact: "High", at: `${d}T08:30:00${o}`, source: "bls" })),
  ...[["2027-01-08","-05:00"],["2027-02-05","-05:00"],["2027-03-05","-05:00"],["2027-04-02","-04:00"],["2027-05-07","-04:00"],["2027-06-04","-04:00"],["2027-07-02","-04:00"],["2027-08-06","-04:00"],["2027-09-03","-04:00"],["2027-10-08","-04:00"],["2027-11-05","-04:00"],["2027-12-03","-05:00"]]
    .map(([d, o]) => ({ title: "US Employment Situation — non-farm payrolls (NFP) & unemployment", currency: "USD", impact: "High", at: `${d}T08:30:00${o}`, source: "bls" })),
  // FOMC decisions 2027 (14:00 ET; Oct 26-27 is strategy-only, no decision)
  ...[["2027-01-27","-05:00"],["2027-03-17","-04:00"],["2027-04-28","-04:00"],["2027-06-09","-04:00"],["2027-07-28","-04:00"],["2027-09-15","-04:00"],["2027-11-17","-05:00"]]
    .map(([d, o]) => ({ title: "Federal Reserve FOMC rate decision", currency: "USD", impact: "High", at: `${d}T14:00:00${o}`, source: "fed" })),
  // ECB decisions 2027 (14:15 Frankfurt)
  ...[["2027-02-04","+01:00"],["2027-03-18","+01:00"],["2027-04-29","+02:00"],["2027-06-10","+02:00"],["2027-07-22","+02:00"],["2027-09-09","+02:00"],["2027-10-28","+02:00"],["2027-12-16","+01:00"]]
    .map(([d, o]) => ({ title: "ECB monetary policy decision", currency: "EUR", impact: "High", at: `${d}T14:15:00${o}`, source: "ecb" })),
  // Bank of England MPC 2027 (12:00 London)
  ...[["2027-02-04","+00:00"],["2027-03-18","+00:00"],["2027-04-29","+01:00"],["2027-06-17","+01:00"],["2027-07-29","+01:00"],["2027-09-16","+01:00"],["2027-11-04","+00:00"],["2027-12-16","+00:00"]]
    .map(([d, o]) => ({ title: "Bank of England rate decision (MPC)", currency: "GBP", impact: "High", at: `${d}T12:00:00${o}`, source: "boe" })),
  { title: "Bank of Japan monetary policy decision", currency: "JPY", impact: "High", at: "2027-01-22T12:00:00+09:00", source: "boj", note: "No fixed announcement time" },
  { title: "RBI Monetary Policy Committee decision (India)", currency: "INR", impact: "High", at: "2027-02-05T10:00:00+05:30", source: "rbi" },
].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
const CALENDAR_FAQ = [
  ["What economic events move forex and gold most?", "Central-bank rate decisions (Fed, ECB, Bank of England, RBI), US inflation (CPI) and US jobs data (non-farm payrolls). They change interest-rate expectations, which currencies and gold react to within minutes."],
  ["What time are CPI and NFP released in India?", "Both are released at 8:30 a.m. US Eastern Time — that is 7:00 p.m. IST in US winter and 6:00 p.m. IST in US summer. This calendar always shows IST so you do not have to convert."],
  ["Why are forecast and previous values not shown?", "Official schedules publish dates and times, not analyst consensus. Rather than copy a commercial calendar or invent numbers, we show the verified schedule and credit the source; check the publisher for the actual release."],
  ["Should beginners trade during high-impact news?", "Usually no. Spreads widen and price can spike both ways in seconds. Many beginners do better watching the reaction on demo and trading later with a plan."],
];
function istDayKey(ms) {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
function calendarHtml(limitDays, fromDays = 0) {
  const now = Date.now();
  const horizon = now + limitDays * 86400000;
  const upcoming = CALENDAR_EVENTS.filter((e) => Date.parse(e.at) >= now + fromDays * 86400000 - 6 * 3600000 && Date.parse(e.at) <= horizon);
  if (!upcoming.length) return `<p class="empty">No high-impact events in this window. See the full calendar for what is coming next.</p>`;
  const todayKey = istDayKey(now);
  return `<ul class="cal-list">${upcoming.map((e) => {
    const t = Date.parse(e.at);
    const when = new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    const isToday = istDayKey(t) === todayKey;
    const [srcName, srcUrl] = CAL_SOURCES[e.source] || [e.source, ""];
    return `<li class="cal-item">
      <span class="impact impact-high">${esc(e.impact)}</span>
      <span class="cal-currency">${esc(e.currency)}</span>
      <div class="cal-body"><strong>${esc(e.title)}</strong>${isToday ? ` <span class="live-badge">TODAY</span>` : ""}
      <p>${esc(when)} IST${e.note ? " · " + esc(e.note) : ""} · Source: ${srcUrl ? `<a href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">${esc(srcName)}</a>` : esc(srcName)}</p></div>
    </li>`;
  }).join("")}</ul>`;
}

/* Trending / most-important detection from our own live feed:
   stories repeated across different publishers, plus market-moving
   keywords, rank first. No external trending data is copied. */
const TREND_STOP = new Set("the a an and or of to in on for as at by with from after before over under amid says say said will would could may new latest today market markets".split(" "));
const TREND_KEYS = /\b(fed|federal reserve|fomc|cpi|inflation|nfp|payrolls|rate decision|interest rate|gold|xauusd|bitcoin|crash|surge|plunge|record|ecb|bank of england|rbi)\b/i;
function trendingArticles(items, count = 5) {
  const toks = items.map((a) => new Set((a.title.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !TREND_STOP.has(w))));
  const scored = items.map((a, i) => {
    let cluster = 0;
    items.forEach((b, j) => {
      if (i === j || (a.source && a.source === b.source)) return;
      let shared = 0;
      toks[i].forEach((w) => { if (toks[j].has(w)) shared++; });
      if (shared >= 2) cluster += shared;
    });
    const ageHrs = a.publishedAt ? Math.max(0, (Date.now() - Date.parse(a.publishedAt)) / 3600000) : 12;
    const score = cluster * 3 + (TREND_KEYS.test(a.title) ? 4 : 0) + Math.max(0, 6 - ageHrs / 2);
    return { a, score, cluster };
  }).sort((x, y) => y.score - x.score);
  const seen = new Set();
  const out = [];
  for (const { a, cluster } of scored) {
    const key = [...toks[items.indexOf(a)]].slice(0, 3).join("-");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...a, trendingCluster: cluster });
    if (out.length >= count) break;
  }
  return out;
}


/* ================= Daily-return helpers =================
   Next-event countdown (from the official-schedule calendar above),
   market session clock in IST, trading word + quiz of the day
   (original, rotates daily), all computed locally — no fake prices. */
function fmtDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (d ? `${d}d ` : "") + `${h}h ${m}m ${sec}s`;
}
function countdownHtml() {
  const now = Date.now();
  const e = CALENDAR_EVENTS.find((x) => Date.parse(x.at) > now);
  if (!e) return "";
  const when = new Date(e.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return `<div class="countdown" data-countdown="${esc(e.at)}">
    <span class="live-badge">NEXT BIG EVENT</span>
    <strong>${esc(e.title)}</strong>
    <span class="countdown-time" data-countdown-time>${esc(fmtDuration(Date.parse(e.at) - now))}</span>
    <p>${esc(when)} IST · ${esc(e.currency)} · high impact · ${routeLink("/calendar", "Full economic calendar")}</p>
  </div>`;
}
let tickTimer = null;
function startTicker() {
  if (tickTimer) return;
  const tick = () => {
    $$("[data-countdown]").forEach((el) => {
      const t = el.querySelector("[data-countdown-time]");
      if (t) t.textContent = fmtDuration(Date.parse(el.dataset.countdown) - Date.now());
    });
  };
  tick();
  if (/jsdom/i.test(navigator.userAgent || "")) { tickTimer = -1; return; }
  tickTimer = setInterval(tick, 1000);
}
/* Approximate standard session hours in UTC. They shift by an hour
   with daylight saving in London/New York — labelled as approximate,
   never presented as live market data. */
const SESSIONS = [["Sydney", 21, 6], ["Tokyo", 0, 9], ["London", 8, 17], ["New York", 13, 22]];
function istClock(utcHour) {
  const mins = Math.round(((utcHour + 5.5) % 24) * 60);
  const h24 = Math.floor(mins / 60), m = mins % 60;
  const ap = h24 >= 12 ? "PM" : "AM";
  const h = h24 % 12 || 12;
  return `${h}:${String(m).padStart(2, "0")} ${ap}`;
}
function sessionStrip() {
  const now = new Date();
  const utcH = now.getUTCHours() + now.getUTCMinutes() / 60;
  const chips = SESSIONS.map(([name, open, close]) => {
    const isOpen = open < close ? (utcH >= open && utcH < close) : (utcH >= open || utcH < close);
    return `<span class="session-chip${isOpen ? " open" : ""}"><span class="session-dot" aria-hidden="true"></span>${esc(name)} <strong>${isOpen ? "Open" : "Closed"}</strong><small>${istClock(open)}–${istClock(close)} IST</small></span>`;
  }).join("");
  const istNow = now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  return `<section class="section session-strip" aria-label="Market sessions">
    <div class="section-head"><h2 class="section-title">Market sessions now</h2><span class="card-meta">${esc(istNow)} IST</span></div>
    <div class="session-row">${chips}</div>
    <p class="learn-intro">London + New York overlap (evening IST) is usually the most active time for forex and gold. Hours are approximate and shift with daylight saving.</p>
  </section>`;
}
const DAILY_WORDS = [
  ["Pip", "The small unit a currency pair moves in — for EUR/USD, 1.0850 to 1.0851 is one pip."],
  ["Lot", "Trade size. A standard lot is 100,000 units; a micro lot is 1,000 units (0.01)."],
  ["Spread", "The gap between buy and sell price — your first cost on every trade."],
  ["Leverage", "Borrowed buying power. It magnifies gains and losses equally; it never improves your odds."],
  ["Margin", "The deposit locked while a leveraged trade is open. It is not a fee, but losses come out of it."],
  ["Stop-loss", "A pre-set exit that caps your loss if price goes against you. Decide it before entering."],
  ["Take-profit", "A pre-set exit that banks profit at your target price."],
  ["Support", "A price area where buyers stepped in before. A zone, not an exact line."],
  ["Resistance", "A price area where sellers stepped in before and price turned down."],
  ["Trend", "The overall direction: higher highs and higher lows is an uptrend; the reverse is a downtrend."],
  ["Candlestick", "One candle shows open, high, low and close for a period — a story of buyers vs sellers."],
  ["Volatility", "How fast and far price moves. Gold and crypto are high-volatility; size positions accordingly."],
  ["Liquidity", "How easily you can buy/sell without moving the price. Major pairs are the most liquid."],
  ["Slippage", "Getting filled at a worse price than clicked, common in fast news moves."],
  ["Swap", "The overnight interest charge or credit for holding a leveraged position past the daily cut-off."],
  ["Drawdown", "The fall from your account's peak to its lowest point. Surviving drawdown is the real skill."],
  ["Risk-reward ratio", "Potential profit divided by potential loss. 1:2 means risking 1 to make 2."],
  ["Position size", "How much you buy/sell, calculated from your risk amount and stop distance — never a guess."],
  ["Demo account", "Practice trading with virtual money on live prices. The only safe place to make beginner mistakes."],
  ["Economic calendar", "The schedule of data releases and rate decisions that move markets. Check it before trading."],
  ["CPI", "Consumer Price Index — the main inflation report. Hot CPI usually pushes rate expectations up."],
  ["NFP", "US non-farm payrolls — the monthly jobs report, famous for violent first-minute spikes."],
  ["Central bank", "The institution setting interest rates: Federal Reserve, ECB, RBI and others."],
  ["Safe haven", "An asset investors rush to in fear — gold and the US dollar are classic examples."],
  ["Bull market", "A sustained rising market. Bulls push prices up with their horns."],
  ["Bear market", "A sustained falling market, often defined as 20% down from the peak."],
  ["Diversification", "Spreading risk so one bad position cannot finish the account."],
  ["Trading journal", "A written record of every trade and why you took it. The cheapest mentor you will ever have."],
];
const DAILY_QUIZ = [
  ["Your account is 10,000 and you risk 1% per trade. How much is at risk on one trade?", ["100", "1,000", "10"], 0, "1% of 10,000 is 100. Small, fixed risk is how traders survive losing streaks."],
  ["What does XAUUSD quote?", ["Silver in dollars", "One troy ounce of gold in US dollars", "Gold in rupees"], 1, "XAU is gold's code; XAUUSD is one troy ounce of gold priced in dollars."],
  ["Leverage mainly does what?", ["Improves your win rate", "Magnifies both gains and losses", "Removes the spread"], 1, "Leverage only scales size. It never makes a bad trade good."],
  ["A wider stop-loss with the same risk amount means your position size should be…", ["Bigger", "Smaller", "Unchanged"], 1, "Risk amount divided by stop distance gives size — wider stop, smaller size."],
  ["Which release is famous for violent first-minute spikes?", ["US non-farm payrolls (NFP)", "Weekly weather report", "Company logo launch"], 0, "NFP and CPI are classic spike events. Beginners watch, not chase."],
  ["Support is best described as…", ["A guaranteed floor price", "An area where buyers stepped in before", "A broker setting"], 1, "Support is a zone from history, never a guarantee."],
  ["The spread is…", ["A profit bonus", "The buy-sell price gap you pay to enter", "A type of chart"], 1, "You start every trade slightly negative because of the spread."],
  ["Hotter-than-expected US inflation (CPI) usually pushes expectations toward…", ["Rate cuts", "Higher-for-longer rates", "No change ever"], 1, "Hot CPI makes central banks less likely to cut — dollar and gold react fast."],
  ["A micro lot (0.01) in forex is how many units?", ["100", "1,000", "100,000"], 1, "Standard lot 100,000; mini 10,000; micro 1,000 units."],
  ["Revenge trading means…", ["A planned strategy", "Trading emotionally to win back a loss quickly", "Trading only on Fridays"], 1, "It is one of the three classic account killers, with FOMO and overtrading."],
  ["Gold often rises when…", ["The dollar strengthens sharply", "Fear rises and rate-cut hopes grow", "Spreads widen"], 1, "Safe-haven demand plus lower rate expectations usually support gold."],
  ["Before trading real money, the safest first step is…", ["Maximum leverage", "Demo practice with a journal", "Copying signals"], 1, "Demo first, journal everything, then tiny live size."],
  ["A green candle closing near its high suggests…", ["Buyers controlled that period", "Sellers controlled that period", "Nothing at all"], 0, "Close near the high means buyers won that candle's fight."],
  ["Drawdown is…", ["A deposit method", "The fall from account peak to trough", "A chart pattern"], 1, "Managing drawdown is what keeps you in the game."],
  ["Which session overlap is usually most active for forex?", ["Sydney + Tokyo", "London + New York", "None, all equal"], 1, "London-New York overlap (evening IST) has the deepest liquidity."],
  ["A 1:2 risk-reward trade risks 50 to potentially make…", ["25", "50", "100"], 2, "Risk 1 part to make 2 parts: 50 risk, 100 target."],
  ["Slippage happens most when…", ["Markets are calm", "News makes price jump fast", "You use a demo account"], 1, "Fast markets fill orders at worse prices — another reason to avoid news spikes."],
  ["The RBI is…", ["A crypto exchange", "India's central bank", "A charting tool"], 1, "Reserve Bank of India sets India's policy rate."],
  ["Diversification mainly protects you from…", ["All losses", "One position ruining the account", "Paying spreads"], 1, "It cannot remove risk, but it stops a single mistake being fatal."],
  ["Your stop-loss should be decided…", ["After entering, if losing", "Before entering the trade", "By the broker"], 1, "Plan the exit before the entry — every time."],
];
function dayNumberIST() {
  return Math.floor(Date.parse(istDayKey(Date.now()) + "T00:00:00Z") / 86400000);
}
function dailyCard() {
  const n = dayNumberIST();
  const [word, meaning] = DAILY_WORDS[n % DAILY_WORDS.length];
  const [q, opts, answer, explain] = DAILY_QUIZ[n % DAILY_QUIZ.length];
  let done = null, streak = 0;
  try {
    done = JSON.parse(localStorage.getItem("a4_quiz_done") || "null");
    streak = (JSON.parse(localStorage.getItem("a4_quiz_streak") || "{}").count) || 0;
  } catch { /* private mode */ }
  const answeredToday = done && done.day === n;
  return `<section class="section daily-card" aria-label="Trading word and quiz of the day">
    <div class="daily-grid">
      <div class="daily-word">
        <p class="hero-kicker">Trading word of the day</p>
        <h2 class="section-title">${esc(word)}</h2>
        <p class="learn-intro">${esc(meaning)}</p>
        <p class="card-meta">New word + quiz every day · ${routeLink("/learn", "Free lessons")}</p>
      </div>
      <div class="daily-quiz" data-quiz-answer="${answer}">
        <p class="hero-kicker">Quiz of the day${streak ? ` · ${streak}-day streak` : ""}</p>
        <h3 class="daily-q">${esc(q)}</h3>
        <div class="quiz-opts">${opts.map((o, i) => `<button type="button" class="quiz-opt${answeredToday ? (i === answer ? " correct" : (i === done.picked ? " wrong" : "")) : ""}" data-quiz-opt="${i}" ${answeredToday ? "disabled" : ""}>${esc(o)}</button>`).join("")}</div>
        <p class="quiz-explain${answeredToday ? "" : " hidden"}">${answeredToday ? (done.picked === answer ? "Correct. " : "Not quite. ") : ""}${esc(explain)}</p>
      </div>
    </div>
  </section>`;
}
function bindDaily(root) {
  $$(".daily-quiz", root).forEach((box) => {
    if (box.dataset.bound) return;
    box.dataset.bound = "1";
    const answer = Number(box.dataset.quizAnswer);
    $$(".quiz-opt", box).forEach((b) => b.addEventListener("click", () => {
      const picked = Number(b.dataset.quizOpt);
      const n = dayNumberIST();
      $$(".quiz-opt", box).forEach((x) => {
        x.disabled = true;
        const i = Number(x.dataset.quizOpt);
        if (i === answer) x.classList.add("correct");
        else if (i === picked) x.classList.add("wrong");
      });
      const ex = box.querySelector(".quiz-explain");
      if (ex) { ex.classList.remove("hidden"); ex.textContent = (picked === answer ? "Correct. " : "Not quite. ") + ex.textContent; }
      try {
        const prev = JSON.parse(localStorage.getItem("a4_quiz_streak") || "{}");
        const count = prev.last === n - 1 ? (prev.count || 0) + 1 : (prev.last === n ? (prev.count || 1) : 1);
        localStorage.setItem("a4_quiz_done", JSON.stringify({ day: n, picked }));
        localStorage.setItem("a4_quiz_streak", JSON.stringify({ last: n, count }));
      } catch { /* private mode */ }
    }));
  });
}

/* Free education calculators (no advice, formulas shown). */
function bindTools(root) {
  const num = (id) => { const el = root.querySelector("#" + id); return el ? parseFloat(el.value) : NaN; };
  const fmt = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: 0 }) : "—";
  const calcRisk = () => {
    const out = root.querySelector("#riskOut");
    if (!out) return;
    const acc = num("riskAccount"), pct = num("riskPct"), entry = num("riskEntry"), stop = num("riskStop");
    const inst = root.querySelector("#riskInst");
    const contract = inst && inst.value === "gold" ? 100 : 100000;
    const unitName = inst && inst.value === "gold" ? "ounces" : "units";
    const riskAmt = acc * pct / 100;
    const dist = Math.abs(entry - stop);
    if (!(acc > 0 && pct > 0 && dist > 0)) { out.textContent = "Enter account size, risk %, entry and stop-loss to see the position size."; return; }
    const units = riskAmt / dist;
    out.innerHTML = `Risk amount: <strong>${fmt(riskAmt)}</strong> (${fmt(pct, 1)}% of account)<br>Stop distance: <strong>${fmt(dist, 4)}</strong><br>Position size: <strong>${fmt(units, 2)} ${unitName}</strong> ≈ <strong>${fmt(units / contract, 3)} lots</strong><br><small>Formula: risk amount ÷ stop distance. Contract size assumed ${contract.toLocaleString("en-IN")} ${unitName} per standard lot — check your broker's contract spec, and keep account/entry/stop in the same currency for a clean estimate.</small>`;
  };
  const calcPip = () => {
    const out = root.querySelector("#pipOut");
    if (!out) return;
    const lot = num("pipLot");
    if (!(lot > 0)) { out.textContent = "Choose a lot size."; return; }
    out.innerHTML = `Forex major pair (USD-quoted, e.g. EUR/USD): ≈ <strong>$${fmt(lot * 10)}</strong> per pip<br>Gold XAUUSD: a $1 price move ≈ <strong>$${fmt(lot * 100)}</strong> profit/loss<br><small>Approximations for education: 1 standard lot ≈ $10/pip on USD-quoted majors; gold 1 lot = 100 ounces. Exact values vary by pair, price and broker.</small>`;
  };
  ["riskAccount", "riskPct", "riskEntry", "riskStop", "riskInst"].forEach((id) => {
    const el = root.querySelector("#" + id);
    if (el) el.addEventListener("input", calcRisk);
  });
  const pipLot = root.querySelector("#pipLot");
  if (pipLot) pipLot.addEventListener("input", calcPip);
  calcRisk();
  calcPip();
}

const routeLink = (path, label) => `<a href="${esc(path)}" data-route="${esc(path)}">${esc(label)}</a>`;
function relatedLearn(currentId, preferredIds) {
  const preferred = (preferredIds || []).map((id) => LEARN_TOPICS.find((t) => t.id === id)).filter((t) => t && t.id !== currentId);
  const rest = LEARN_TOPICS.filter((t) => t.id !== currentId && !preferred.includes(t));
  const items = [...preferred, ...rest].slice(0, 4);
  return `<nav class="related-links" aria-label="More free trading lessons"><h3>Keep learning — free</h3><ul>${items.map((t) => `<li>${routeLink(learnPath(t), t.title)}</li>`).join("")}<li>${routeLink("/courses", "Free trading courses with honest reviews")}</li></ul></nav>`;
}
function relatedSections() {
  return `<nav class="related-links" aria-label="News sections"><h3>Market news sections</h3><ul>${HOME_SECTIONS.map((c) => `<li>${routeLink("/" + CATEGORY_SLUGS[c], c + " news")}</li>`).join("")}</ul></nav>`;
}

function showView(name, articleId) {
  currentView = name;
  if (!["article", "learn-article", "course-article"].includes(name)) setStructuredData(null);
  if (name !== "article") currentArticleSlug = null;
  if (name === "home") {
    if (activeCategory === "All") setMeta(HOME_META[0], HOME_META[1], "/");
    else { const m = SECTION_META[activeCategory]; setMeta(m[0], m[1], "/" + CATEGORY_SLUGS[activeCategory]); setStructuredData(faqLd(SECTION_INFO[activeCategory].faq)); }
  } else if (name === "articles") setMeta(`Latest News Today — Forex, Gold, Crypto & Finance | ${SITE_NAME}`, "Latest news today: forex, gold, crypto, stock market, business, finance and world headlines updated through the day.", "/news");
  else if (name === "calendar") { setMeta(`Economic Calendar — CPI, NFP, Fed & Rate Decisions in IST | ${SITE_NAME}`, "Economic calendar in IST: today's high-impact events — US CPI, non-farm payrolls (NFP), Federal Reserve, ECB, Bank of England and RBI rate decisions from official schedules.", "/calendar"); setStructuredData(faqLd(CALENDAR_FAQ)); }
  else if (name === "today") setMeta(`Today's Market Brief — Forex, Gold, Crypto & Stock Headlines | ${SITE_NAME}`, "Today's market brief: the day's top forex, gold, crypto, stock market and business headlines in one shareable summary, with sources credited.", "/today");
  else if (name === "learn") { setMeta(`Learn Forex & Trading Free — Beginner Lessons | ${SITE_NAME}`, "Learn forex and trading free: beginner lessons on pips, lots, gold (XAUUSD), candlestick charts, risk management and the economic calendar. Education only.", "/learn"); setStructuredData(faqLd(LEARN_FAQ)); }
  else if (name === "courses") { setMeta(`Free Trading Courses — Forex, Crypto & Stocks | ${SITE_NAME}`, "Hand-picked genuinely free trading courses for forex, crypto and Indian stock market beginners, with honest reviews and links to the original providers.", "/courses"); setStructuredData(faqLd(COURSES_FAQ)); }
  else if (name === "videos") setMeta(`Free Trading Video Lessons — Forex, Gold, Crypto | ${SITE_NAME}`, "Watch free trading video lessons from established educators: forex for beginners, gold (XAUUSD) in Hindi, candlestick charts, Bitcoin basics and macro explainers. Education only.", "/videos");
  else if (name === "tools") setMeta(`Free Trading Calculators — Risk, Lot Size & Pip Value | ${SITE_NAME}`, "Free education calculators: position size from account risk and stop-loss, and pip value for forex and gold (XAUUSD). Formulas shown, no advice.", "/tools");
  else if (name === "saved") setMeta(`Your Saved Lessons & Videos | ${SITE_NAME}`, "Lessons, courses and videos you saved on this device.", "/saved");
  else if (["about", "privacy", "terms", "contact", "disclaimer", "social", "credits"].includes(name)) {
    setMeta(`${name[0].toUpperCase() + name.slice(1)} — ${SITE_NAME}`, HOME_META[1], "/" + name);
  }
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.nav === name));
  const view = $("#view");
  if (name === "home") {
    const list = filteredArticles();
    const browsing = activeCategory === "All" && !searchQuery.trim();
    const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (browsing && list.length) {
      const [first, ...rest] = list;
      const stream = rest.slice(0, 6);
      view.innerHTML = `
        <p class="dateline">${esc(today)}${newsState === "live" ? ` · <span class="live-badge">LIVE</span> headlines updated through the day` : ""} · ${routeLink("/today", "Today's Market Brief")} · ${routeLink("/saved", "Saved")}</p>
        ${countdownHtml()}
        ${newsState === "loading" ? `<p class="news-status" role="status">Loading the latest forex &amp; finance news…</p>` : ""}
        <section class="hero"><p class="hero-kicker">Top story</p>${articleCard(first)}</section>
        <section class="section trending"><div class="section-head"><h2 class="section-title">Trending now</h2>
        <button type="button" class="section-more" data-goto="/calendar">Economic calendar &rarr;</button></div>
        <div class="stream">${trendingArticles(list, 5).map(streamRow).join("")}</div>
        <p class="learn-intro">Most important right now, from headlines repeated across publishers. Check ${routeLink("/calendar", "today's high-impact economic events")} before you trade.</p></section>
        <section class="section site-intro"><h2 class="section-title">Forex news today, gold and crypto headlines — plus free trading education</h2>
        <p class="learn-intro">a4ashiqur brings forex news today, gold (XAUUSD), crypto, stock market, business and finance headlines from trusted publishers, with the source credited on every story. Start each day with ${routeLink("/today", "Today's Market Brief")}, bookmark it, and come back for fresh headlines. New to trading? Start with our ${routeLink("/learn", "free beginner lessons")} and ${routeLink("/courses", "hand-picked free courses")} — education only, no signals, no hype.</p></section>
        ${sessionStrip()}
        ${dailyCard()}
        <section class="section"><div class="section-head"><h2 class="section-title">Watch &amp; learn free</h2>
        <button type="button" class="section-more" data-goto="/videos">All video lessons &rarr;</button></div>
        <div class="grid">${["_KRelepN4Ek", "RB0wCB3Q9MQ", "C3KRwfj9F8Q"].map((id) => videoCard(videoById(id))).join("")}</div>
        <p class="learn-intro">Free lessons from established educators, playable right here. More in ${routeLink("/videos", "video lessons")} and ${routeLink("/courses", "free courses")}.</p></section>
        ${adSlot("home-below-hero")}
        <section class="section">
          <div class="section-head"><h2 class="section-title">Latest news</h2></div>
          <div class="stream">${stream.map(streamRow).join("")}</div>
        </section>
        ${HOME_SECTIONS.slice(0, 2).map((cat) => sectionBlock(cat, list)).join("")}
        ${adSlot("home-between-sections")}
        ${HOME_SECTIONS.slice(2).map((cat) => sectionBlock(cat, list)).join("")}
        ${adSlot("home-footer")}`;
    } else if (activeCategory !== "All" && !searchQuery.trim() && SECTION_INFO[activeCategory]) {
      const info = SECTION_INFO[activeCategory];
      view.innerHTML = `
        ${newsState === "loading" ? `<p class="news-status" role="status">Loading the latest ${esc(activeCategory.toLowerCase())} news…</p>` : ""}
        <section class="section">
          <div class="section-head"><h2 class="section-title">${esc(info.h1)}</h2></div>
          <p class="learn-intro">${esc(info.intro)} New here? Read ${routeLink("/today", "Today's Market Brief")} for the whole day in one page.</p>
          ${heroImg(IMAGE_POOLS[activeCategory][0], info.h1 + " — illustrative photo")}
          ${list.length ? `<div class="grid">${list.map(articleCard).join("")}</div>` : `<p class="empty">No stories in this section right now — check the latest news instead.</p>`}
          ${faqHtml(info.faq)}
          ${relatedLearn(null, info.lessons)}
          ${relatedSections()}
        </section>`;
    } else {
      view.innerHTML = `
        ${newsState === "loading" ? `<p class="news-status" role="status">Loading the latest forex &amp; finance news…</p>` : ""}
        <section class="section">
          <div class="section-head"><h2 class="section-title">${esc(activeCategory === "All" ? "Latest stories" : activeCategory)}</h2></div>
          ${list.length ? `<div class="grid">${list.map(articleCard).join("")}</div>` : `<p class="empty">No stories match your search.</p>`}
        </section>`;
    }
    $$("#view .section-more").forEach((b) => b.addEventListener("click", () => {
      activeCategory = b.dataset.section;
      renderChips();
      navigate({ level: "view", name: "section", id: activeCategory }, "/" + CATEGORY_SLUGS[activeCategory]);
    }));
  } else if (name === "articles") {
    const list = filteredArticles();
    view.innerHTML = `<section class="section"><h2 class="section-title">Latest News Today</h2>
      <p class="learn-intro">Forex, gold, crypto, stock market, business, finance and world headlines, updated through the day. Short on time? ${routeLink("/today", "Today's Market Brief")} sums up the day on one page.</p>
      ${heroImg("1579532537598-459ecdaf39cc", "Business newspaper with market charts — illustrative photo")}
      ${list.length ? `<div class="grid">${list.map(articleCard).join("")}</div>` : `<p class="empty">No stories match your search.</p>`}
      </section>`;
  } else if (name === "article") {
    currentArticleSlug = articleId;
    const a = findArticle(articleId);
    if (!a) {
      if (newsState === "loading") {
        view.innerHTML = `<article class="article-full"><p class="news-status" role="status">Loading this story…</p></article>`;
      } else {
        const latest = currentArticles().slice(0, 6);
        view.innerHTML = `<section class="section">
          <h2 class="section-title">This story has moved</h2>
          <p class="learn-intro">News moves fast — this story has rolled off the live feed. Here is the latest instead:</p>
          <div class="stream">${latest.map(streamRow).join("")}</div>
        </section>`;
        bindShare(view);
      }
    } else {
      const path = articlePath(a);
      setMeta(`${a.title} — ${SITE_NAME}`, a.excerpt || a.title, path, a.image, "article");
      setStructuredData(breadcrumbLd([["Home", "/"], ["News", "/news"], [a.category, "/" + (CATEGORY_SLUGS[a.category] || "finance")], [a.title, path]]));
      const published = a.publishedAt ? new Date(a.publishedAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : a.date;
      view.innerHTML = `<article class="article-full">
        <nav class="breadcrumb" aria-label="Breadcrumb">
          <button type="button" data-crumb="/">Home</button> <span aria-hidden="true">/</span>
          <button type="button" data-crumb="/news">News</button> <span aria-hidden="true">/</span>
          <button type="button" data-crumb="/${CATEGORY_SLUGS[a.category] || "finance"}">${esc(a.category)}</button>
          ${a.source ? `<span aria-hidden="true">/</span> <span class="crumb-source">${esc(a.source)}</span>` : ""}
        </nav>
        <button type="button" class="btn-ghost back-btn" id="backHome">&larr; Back</button>
        <span class="cat-tag">${esc(a.category)}</span>
        <h2 class="article-title">${esc(a.title)}</h2>
        <p class="byline">${a.source ? `<strong>${esc(a.source)}</strong> · ` : ""}${esc(published)}${a.read && !a.source ? " · " + esc(a.read) : ""}</p>
        ${shareBar(a.title, path)}
        ${newsImg(a, "article-img", 900, 500, true)}
        <p class="photo-credit">${esc(a.imageCredit || "Photo: Unsplash (illustrative)")} · <a href="/credits" data-route="/credits">Photo credits</a></p>
        ${a.body.map((p) => `<p>${esc(p)}</p>`).join("")}
        ${a.live && a.link ? `<p class="source-line">Source: ${esc(a.source)}</p>
        <a class="read-full" href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">Read full story at ${esc(a.source)} &rarr;</a>` : ""}
        ${shareBar(a.title, path)}
        ${relatedSections()}
        ${relatedLearn(null, (SECTION_INFO[a.category] || {}).lessons)}
      </article>`;
      $("#backHome").addEventListener("click", () => { if (!goBack()) navigate({ level: "home" }, "/"); });
      $$("#view [data-crumb]").forEach((b) => b.addEventListener("click", () => {
        const p = b.dataset.crumb;
        if (p === "/") { activeCategory = "All"; renderChips(); navigate({ level: "home" }, "/"); }
        else if (p === "/news") navigate({ level: "view", name: "articles" }, "/news");
        else { activeCategory = SLUG_CATEGORIES[p.slice(1)]; renderChips(); navigate({ level: "view", name: "section", id: activeCategory }, p); }
      }));
      bindShare(view);
    }
  } else if (name === "today") {
    const briefDate = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
    const all = currentArticles();
    const groups = HOME_SECTIONS.map((cat) => {
      const items = all.filter((a) => cat === "Gold" ? isGold(a) : a.category === cat).slice(0, 3);
      if (!items.length) return "";
      return `<section class="brief-group"><div class="section-head"><h3 class="section-title">${esc(cat)}</h3>
        <button type="button" class="section-more" data-section="${esc(cat)}">View all &rarr;</button></div>
        <ul class="brief-list">${items.map((a) => `<li class="brief-item">${newsImg(a, "brief-thumb", 168, 112)}<div><a href="${esc(articlePath(a))}" data-route="${esc(articlePath(a))}">${esc(a.title)}</a>${a.source ? ` <span class="brief-source">— ${esc(a.source)}</span>` : ""}${a.excerpt ? `<p>${esc(a.excerpt)}</p>` : ""}</div></li>`).join("")}</ul></section>`;
    }).join("");
    setStructuredData({ "@context": "https://schema.org", "@type": "CollectionPage", name: "Today's Market Brief", description: "The day's top forex, gold, crypto, stock market and business headlines with sources credited.", url: SITE_URL + "/today", inLanguage: "en", isPartOf: { "@id": SITE_URL + "/#website" } });
    view.innerHTML = `<article class="article-full brief">
      <p class="hero-kicker">Daily brief · ${esc(briefDate)}</p>
      <h2 class="article-title">Today's Market Brief</h2>
      <p class="learn-intro">The day's top forex, gold (XAUUSD), crypto, stock market, business and finance headlines in one page — a summary of today's headlines from the publishers credited below, refreshed through the day. Bookmark this page and start here every morning.</p>
      ${newsState === "loading" ? `<p class="news-status" role="status">Loading today's headlines…</p>` : ""}
      ${shareBar("Today's Market Brief — forex, gold, crypto & stock headlines", "/today")}
      ${heroImg("1579532537598-459ecdaf39cc", "Today's market brief — business newspaper with charts, illustrative photo")}
      ${countdownHtml()}
      ${sessionStrip()}
      <section class="brief-group"><div class="section-head"><h3 class="section-title">Trending / most important</h3></div>
      <div class="stream">${trendingArticles(all, 5).map(streamRow).join("")}</div></section>
      <section class="brief-group"><div class="section-head"><h3 class="section-title">High-impact events — next 7 days (IST)</h3>
      <button type="button" class="section-more" data-goto="/calendar">Full calendar &rarr;</button></div>
      ${calendarHtml(7)}</section>
      ${groups || `<p class="empty">Headlines are loading — please check back in a moment.</p>`}
      <p class="risk-note">Headlines and summaries belong to their publishers; follow each story for the full report. Education only — not financial advice, and no price predictions are made here.</p>
      ${shareBar("Today's Market Brief — forex, gold, crypto & stock headlines", "/today")}
      ${relatedLearn(null, ["l10", "l11", "l13", "l16"])}
      ${relatedSections()}
    </article>`;
    $$("#view .section-more").forEach((b) => b.addEventListener("click", () => {
      activeCategory = b.dataset.section;
      renderChips();
      navigate({ level: "view", name: "section", id: activeCategory }, "/" + CATEGORY_SLUGS[activeCategory]);
    }));
    bindShare(view);
  } else if (name === "calendar") {
    view.innerHTML = `<section class="section">
      <div class="section-head"><h2 class="section-title">Economic Calendar — High-Impact Events in IST</h2></div>
      <p class="learn-intro">Today's and upcoming high-impact economic events that move forex and gold: US CPI inflation, non-farm payrolls (NFP), Federal Reserve, ECB, Bank of England, Bank of Japan and RBI rate decisions. Times are shown in IST (India), from official publisher schedules checked on 16 December 2026. Dates can change — the credited source is the final word.</p>
      ${shareBar("Economic Calendar — CPI, NFP, Fed & rate decisions in IST", "/calendar")}
      ${heroImg("1506784983877-45594efa4cbe", "Economic calendar planner — illustrative photo")}
      ${countdownHtml()}
      ${sessionStrip()}
      <h3 class="section-title">Next 14 days</h3>
      ${calendarHtml(14)}
      <h3 class="section-title">Coming up after that</h3>
      ${calendarHtml(120, 14)}
      <p class="risk-note">Official schedules do not publish analyst forecast/previous/actual values, so none are shown here rather than copying a commercial calendar. Education only — not financial advice. Beginners should avoid trading the exact moment of high-impact releases.</p>
      ${faqHtml(CALENDAR_FAQ)}
      ${relatedLearn(null, ["l21", "l11", "l10", "l16"])}
      ${relatedSections()}
    </section>`;
    bindShare(view);
  } else if (name === "learn") {
    view.innerHTML = `<section class="section">
      <div class="section-head"><h2 class="section-title">Learn Forex &amp; Trading Free — Beginner Lessons</h2></div>
      <p class="learn-intro">Original, plain-language lessons for beginners: forex trading step by step, what a pip is, gold (XAUUSD) basics, candlestick charts, Indian stock market basics, crypto safety and risk management. No signals, no hype — just the concepts that keep beginners alive long enough to learn.</p>
      <p class="risk-note">${esc(RISK_DISCLAIMER)}</p>
      ${heroImg("1456513080510-7bf3a84b82f8", "Open books in a library — free trading lessons, illustrative photo")}
      ${dailyCard()}
      <div class="grid">${LEARN_TOPICS.map((t) => `<article class="card learn-card" data-learn="${esc(t.id)}">
        ${coverImg(LESSON_IMAGES[t.id] || "1456513080510-7bf3a84b82f8", t.title + " — illustrative photo")}
        <div class="card-body"><span class="cat-tag">${esc(t.tag)}</span>
        <h3 class="card-title">${esc(t.title)}</h3>
        <p class="card-excerpt">${esc(t.excerpt)}</p>
        <div class="card-foot">${bookmarkBtn("lesson", t.id, t.title, learnPath(t))}${shareBar(t.title, learnPath(t))}</div></div></article>`).join("")}</div>
      ${faqHtml(LEARN_FAQ)}
      ${relatedSections()}
    </section>`;
    $$("#view .learn-card").forEach((c) => c.addEventListener("click", (e) => {
      if (e.target.closest(".share-wrap") || e.target.closest(".bookmark-btn")) return;
      const t = LEARN_TOPICS.find((x) => x.id === c.dataset.learn);
      navigate({ level: "learn", id: learnSlug(t) }, learnPath(t));
    }));
    bindShare(view);
  } else if (name === "learn-article") {
    const t = LEARN_TOPICS.find((x) => x.id === articleId || learnSlug(x) === articleId);
    if (!t) return showView("notfound");
    setMeta(`${t.title} — Learn | ${SITE_NAME}`, t.excerpt, learnPath(t), "", "article");
    setStructuredData({ "@context": "https://schema.org", "@type": "Article", headline: t.title, description: t.excerpt, author: { "@type": "Person", name: "Ashiqur" }, publisher: { "@type": "Organization", name: SITE_NAME, logo: { "@type": "ImageObject", url: SITE_URL + "/logo.svg" } }, mainEntityOfPage: SITE_URL + learnPath(t), inLanguage: "en" });
    view.innerHTML = `<article class="article-full">
      <button type="button" class="btn-ghost back-btn" id="backHome">&larr; Back</button>
      <nav class="breadcrumb" aria-label="Breadcrumb"><button type="button" data-crumb-home>Home</button> <span aria-hidden="true">/</span> <span class="crumb-source">Learn</span></nav>
      <span class="cat-tag">${esc(t.tag)}</span>
      <h2 class="article-title">${esc(t.title)}</h2>
      ${shareBar(t.title, learnPath(t))}
      ${heroImg(LESSON_IMAGES[t.id] || "1456513080510-7bf3a84b82f8", t.title + " — illustrative photo")}
      ${t.body.map((p) => `<p>${esc(p)}</p>`).join("")}
      ${LESSON_VIDEO[t.id] && videoById(LESSON_VIDEO[t.id]) ? `<h3 class="section-title">Watch: free video lesson</h3><div class="grid">${videoCard(videoById(LESSON_VIDEO[t.id]))}</div>` : ""}
      <div class="card-foot">${bookmarkBtn("lesson", t.id, t.title, learnPath(t))}<span class="card-meta">Save this lesson on this device</span></div>
      <p class="risk-note">${esc(RISK_DISCLAIMER)}</p>
      ${shareBar(t.title, learnPath(t))}
      ${relatedLearn(t.id, ["l23", "l22", "l20", "l2"])}
    </article>`;
    $("#backHome").addEventListener("click", () => { if (!goBack()) navigate({ level: "view", name: "learn" }, "/learn"); });
    $$("#view [data-crumb-home]").forEach((b) => b.addEventListener("click", () => navigate({ level: "home" }, "/")));
    bindShare(view);
  } else if (name === "courses") {
    view.innerHTML = `<section class="section">
      <div class="section-head"><h2 class="section-title">Free Trading Courses for Beginners</h2></div>
      <p class="learn-intro">Hand-picked, genuinely free trading courses: learn forex free with BabyPips, crypto with Binance Academy, and Indian stock markets with Zerodha Varsity. Each link goes to the original provider's website where you do the course. No affiliate links.</p>
      <p class="risk-note">${esc(RISK_DISCLAIMER)}</p>
      ${heroImg("1454165804606-c3d57bc86b40", "People learning together with laptops — free trading courses, illustrative photo")}
      <div class="grid">${COURSES.map((c) => `<article class="card course-card" data-course="${esc(courseSlug(c))}">
        ${coverImg(COURSE_IMAGES[c.provider] || "1454165804606-c3d57bc86b40", c.name + " free course — illustrative photo")}
        <div class="card-body">
          <span class="cat-tag">${esc(c.topic)}</span> <span class="cat-tag level-tag">${esc(c.level)}</span>
          <h3 class="card-title">${esc(c.name)}</h3>
          <p class="card-meta">by ${esc(c.provider)} · Free</p>
          <p class="card-excerpt">${esc(c.covers)}</p>
          <p class="course-review">${esc(c.review)}</p>
          <a class="read-full" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Start free at ${esc(c.provider)} &rarr;</a>
          <div class="card-foot">${bookmarkBtn("course", courseSlug(c), c.name + " — " + c.provider, coursePath(c))}${shareBar(`${c.name} — free course by ${c.provider}`, coursePath(c))}</div>
        </div></article>`).join("")}</div>
      <section class="section"><div class="section-head"><h2 class="section-title">Free video courses on YouTube — watch here</h2>
      <button type="button" class="section-more" data-goto="/videos">All video lessons &rarr;</button></div>
      <p class="learn-intro">Top free video lessons from established educators — forex, gold in Hindi, candlestick charts, Bitcoin and macro basics. Tap play and watch without leaving ${SITE_NAME}. Videos belong to their channels and play via YouTube's privacy-enhanced player.</p>
      ${VIDEO_CATS.map((cat) => `<h3 class="section-title">${esc(cat)}</h3><div class="grid">${VIDEOS.filter((v) => v.cat === cat).map(videoCard).join("")}</div>`).join("")}
      </section>
      ${faqHtml(COURSES_FAQ)}
      ${relatedLearn(null, ["l13", "l14", "l18", "l19"])}
    </section>`;
    $$("#view .course-card").forEach((card) => card.addEventListener("click", (e) => {
      if (e.target.closest(".share-wrap") || e.target.closest("a") || e.target.closest(".bookmark-btn")) return;
      navigate({ level: "course", id: card.dataset.course }, "/courses/" + card.dataset.course);
    }));
    bindShare(view);
  } else if (name === "course-article") {
    const c = COURSES.find((x) => courseSlug(x) === articleId);
    if (!c) return showView("notfound");
    setMeta(`${c.name} — Free Course by ${c.provider} | ${SITE_NAME}`, c.covers, coursePath(c));
    setStructuredData({ "@context": "https://schema.org", "@type": "Course", name: c.name, description: c.covers, provider: { "@type": "Organization", name: c.provider, sameAs: c.url }, url: SITE_URL + coursePath(c), isAccessibleForFree: true, inLanguage: "en" });
    view.innerHTML = `<article class="article-full">
      <nav class="breadcrumb" aria-label="Breadcrumb"><button type="button" data-crumb-home>Home</button> <span aria-hidden="true">/</span> <button type="button" data-crumb-courses>Free Courses</button> <span aria-hidden="true">/</span> <span class="crumb-source">${esc(c.provider)}</span></nav>
      <button type="button" class="btn-ghost back-btn" id="backHome">&larr; Back</button>
      <span class="cat-tag">${esc(c.topic)}</span> <span class="cat-tag level-tag">${esc(c.level)}</span>
      <h2 class="article-title">${esc(c.name)}</h2>
      <p class="byline">by <strong>${esc(c.provider)}</strong> · Free course</p>
      ${shareBar(`${c.name} — free course by ${c.provider}`, coursePath(c))}
      ${heroImg(COURSE_IMAGES[c.provider] || "1454165804606-c3d57bc86b40", c.name + " free course — illustrative photo")}
      <p>${esc(c.covers)}</p>
      <p class="course-review">${esc(c.review)}</p>
      <a class="read-full" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Start free at ${esc(c.provider)} &rarr;</a>
      ${(COURSE_VIDEOS[c.provider] || []).length ? `<h3 class="section-title">Watch free video lessons first</h3><div class="grid">${COURSE_VIDEOS[c.provider].map((id) => videoCard(videoById(id))).join("")}</div>` : ""}
      <div class="card-foot">${bookmarkBtn("course", courseSlug(c), c.name + " — " + c.provider, coursePath(c))}<span class="card-meta">Save this course on this device</span></div>
      <p class="risk-note">${esc(RISK_DISCLAIMER)}</p>
      ${relatedLearn(null)}
    </article>`;
    $("#backHome").addEventListener("click", () => { if (!goBack()) navigate({ level: "view", name: "courses" }, "/courses"); });
    $$("#view [data-crumb-home]").forEach((b) => b.addEventListener("click", () => navigate({ level: "home" }, "/")));
    $$("#view [data-crumb-courses]").forEach((b) => b.addEventListener("click", () => navigate({ level: "view", name: "courses" }, "/courses")));
    bindShare(view);
  } else if (name === "videos") {
    setStructuredData({ "@context": "https://schema.org", "@type": "ItemList", name: "Free trading video lessons", itemListElement: VIDEOS.map((v, i) => ({ "@type": "ListItem", position: i + 1, item: { "@type": "VideoObject", name: v.title, description: v.desc, thumbnailUrl: `https://i.ytimg.com/vi/${v.yt}/hqdefault.jpg`, embedUrl: `https://www.youtube-nocookie.com/embed/${v.yt}`, publisher: { "@type": "Organization", name: v.channel } } })) });
    view.innerHTML = `<section class="section">
      <div class="section-head"><h2 class="section-title">Free Trading Video Lessons — Watch Here</h2></div>
      <p class="learn-intro">Hand-picked free video lessons from established educators' official YouTube channels: forex for beginners, gold (XAUUSD) in Hindi, candlestick charts, Bitcoin basics, Indian stock market and macro explainers. Tap play and watch right here — videos play via YouTube's privacy-enhanced player and belong to their channels.</p>
      <p class="risk-note">${esc(RISK_DISCLAIMER)}</p>
      ${shareBar("Free trading video lessons — forex, gold, crypto", "/videos")}
      ${VIDEO_CATS.map((cat) => `<h3 class="section-title">${esc(cat)}</h3><div class="grid">${VIDEOS.filter((v) => v.cat === cat).map(videoCard).join("")}</div>`).join("")}
      <p class="learn-intro">Prefer reading? Start with our ${routeLink("/learn", "free beginner lessons")} and ${routeLink("/courses", "hand-picked free courses")}. Save any video with the Save button and find it under ${routeLink("/saved", "Saved")}.</p>
      ${relatedSections()}
    </section>`;
  } else if (name === "tools") {
    view.innerHTML = `<section class="section">
      <div class="section-head"><h2 class="section-title">Free Trading Calculators — Risk, Lot Size &amp; Pip Value</h2></div>
      <p class="learn-intro">Education tools with the formulas shown. They do the arithmetic; they do not tell you what to trade. Practise on demo and check your broker's contract specifications.</p>
      ${countdownHtml()}
      ${sessionStrip()}
      <div class="grid">
        <article class="card tool-card"><div class="card-body">
          <h3 class="card-title">Position size calculator</h3>
          <p class="card-excerpt">How big can the trade be if you risk a fixed % of your account?</p>
          <label class="tool-label">Account size <input id="riskAccount" type="number" inputmode="decimal" min="0" value="10000"></label>
          <label class="tool-label">Risk per trade (%) <input id="riskPct" type="number" inputmode="decimal" min="0" step="0.1" value="1"></label>
          <label class="tool-label">Instrument <select id="riskInst"><option value="forex">Forex pair (100,000 units/lot)</option><option value="gold">Gold XAUUSD (100 oz/lot)</option></select></label>
          <label class="tool-label">Entry price <input id="riskEntry" type="number" inputmode="decimal" step="any" value="1.0850"></label>
          <label class="tool-label">Stop-loss price <input id="riskStop" type="number" inputmode="decimal" step="any" value="1.0800"></label>
          <p class="tool-out" id="riskOut" role="status"></p>
        </div></article>
        <article class="card tool-card"><div class="card-body">
          <h3 class="card-title">Pip value calculator</h3>
          <p class="card-excerpt">What is one pip (or a $1 gold move) worth at your lot size?</p>
          <label class="tool-label">Lot size <select id="pipLot"><option value="0.01">0.01 (micro)</option><option value="0.1">0.1 (mini)</option><option value="0.5">0.5</option><option value="1" selected>1 (standard)</option></select></label>
          <p class="tool-out" id="pipOut" role="status"></p>
          <p class="card-excerpt">Quick memory: 0.01 lot ≈ $0.10/pip, 0.1 ≈ $1/pip, 1 lot ≈ $10/pip on USD-quoted majors. Gold: 0.01 lot moves ≈ $1 per $1 price move.</p>
        </div></article>
      </div>
      ${dailyCard()}
      <p class="risk-note">${esc(RISK_DISCLAIMER)}</p>
      ${relatedLearn(null, ["l23", "l22", "l20", "l2"])}
    </section>`;
    bindTools(view);
  } else if (name === "saved") {
    const list = loadSaved();
    view.innerHTML = `<section class="section">
      <div class="section-head"><h2 class="section-title">Your Saved Lessons, Courses &amp; Videos</h2></div>
      <p class="learn-intro">Saved on this device only — no account, nothing leaves your browser. Tap Save on any lesson, course or video to add it here.</p>
      ${list.length ? `<ul class="saved-list">${list.map((s) => `<li><span class="cat-tag">${esc(s.type)}</span> <a href="${esc(s.path)}" data-route="${esc(s.path)}">${esc(s.title)}</a> ${bookmarkBtn(s.type, s.id, s.title, s.path)}</li>`).join("")}</ul>`
        : `<p class="empty">Nothing saved yet. Start with ${routeLink("/learn", "free lessons")}, ${routeLink("/videos", "video lessons")} or ${routeLink("/courses", "free courses")} and tap Save.</p>`}
      ${dailyCard()}
    </section>`;
  } else if (name === "credits") {
    view.innerHTML = `<section class="section about">
      <h2 class="section-title">Photo &amp; Video Credits</h2>
      <p><strong>News photos.</strong> Where a story shows a publisher's photo, it comes from that publisher's own public RSS feed, is credited on the story page (for example "Photo: CNBC (via its news feed)"), and remains the publisher's property. We do not copy or hotlink publisher photos beyond what their feeds provide.</p>
      <p><strong>Illustrative photos.</strong> Section banners, lesson and course covers, and stories whose feed provides no image use real stock photography from <a href="https://unsplash.com" target="_blank" rel="noopener noreferrer">Unsplash</a> under the <a href="https://unsplash.com/license" target="_blank" rel="noopener noreferrer">Unsplash License</a> (free to use; attribution appreciated, given here and on story pages). These are illustrative images matched to the topic — they are not photos of the specific event in a headline, and no AI-generated imagery is used.</p>
      <p><strong>Videos.</strong> Video lessons belong to their YouTube channels (credited on every card) and play through YouTube's privacy-enhanced embed only after you tap play. Nothing is downloaded or rehosted here.</p>
      <p><strong>Rights holders.</strong> If you own a feed, photo or video shown here and want it removed, please use the ${routeLink("/contact", "Contact")} page.</p>
    </section>`;
  } else if (name === "notfound") {
    setMeta(`Page not found — ${SITE_NAME}`, HOME_META[1], location.pathname);
    const latest = currentArticles().slice(0, 6);
    view.innerHTML = `<section class="section">
      <h2 class="section-title">Page not found</h2>
      <p class="learn-intro">That page does not exist (or the story has moved). Try ${routeLink("/forex", "forex news")}, ${routeLink("/gold", "gold news")}, ${routeLink("/learn", "free lessons")} or ${routeLink("/courses", "free courses")} — or read the latest news:</p>
      <div class="stream">${latest.map(streamRow).join("")}</div>
    </section>`;
    bindShare(view);
  } else if (name === "about") {
    view.innerHTML = `<section class="section about">
      <h2 class="section-title">About ${SITE_NAME}</h2>
      <p><strong>${SITE_NAME}</strong> (A4ASHIQUR) is an independent, free trading news and education website by Ashiqur. If you searched for a4ashiqur, this is the official home of a4ashiqur: <a href="${SITE_URL}">${SITE_URL.replace("https://", "")}</a>.</p>
      <p>Every day ${SITE_NAME} brings forex, gold (XAUUSD), crypto, stock market, finance, business and world headlines, a ${routeLink("/today", "daily market brief")}, and an ${routeLink("/calendar", "economic calendar in IST")} so Indian readers can see CPI, NFP and central-bank events in their own time zone.</p>
      <p>Headlines are refreshed through the day from public news feeds including ForexLive, FXStreet, CNBC, MarketWatch, BBC News, CoinDesk and Cointelegraph. Each story shows its source and links to the full report on the publisher's site.</p>
      <p>Learning is free too: ${routeLink("/learn", "21 original beginner lessons")} on risk management, support and resistance, candlesticks, gold, crypto safety and trading psychology, honest reviews of ${routeLink("/courses", "free trading courses")}, ${routeLink("/videos", "free video lessons")}, and simple ${routeLink("/tools", "trading calculators")}. Education only — no signals, no profit promises.</p>
      <p>Everything here is free to read. No account, no sign-up, no paywall. Start at the ${routeLink("/", "a4ashiqur homepage")} or bookmark ${routeLink("/today", "Today's Market Brief")} for your morning check.</p>
    </section>`;
  } else if (name === "privacy") {
    view.innerHTML = `<section class="section about">
      <h2 class="section-title">Privacy Policy</h2>
      <p><strong>What this site is.</strong> ${SITE_NAME} is an independent news and education website run by Ashiqur. It shows headlines and short summaries from public news feeds (including ForexLive, FXStreet, CNBC, MarketWatch, BBC News, CoinDesk and Cointelegraph), each credited to its publisher and linking to the original story, plus original educational articles and links to free courses on providers' own websites.</p>
      <p><strong>Information we collect.</strong> You can read everything here without an account. We do not ask for your name, email or payment details. Like most websites, our hosting provider may process basic technical logs (such as IP address, browser type and pages visited) for security and reliability.</p>
      <p><strong>Cookies, analytics and ads.</strong> This site may use cookies or similar technologies for basic functionality, anonymous traffic measurement, and — if advertising is enabled in future — to show and measure ads, including personalised ads where permitted. Third-party ad and analytics providers may set their own cookies under their own privacy policies. You can block or delete cookies in your browser settings; the site will still work.</p>
      <p><strong>Videos and saved items.</strong> Video lessons are embedded from YouTube using its privacy-enhanced player and load only when you tap play; YouTube/Google's privacy policy then applies. Your saved lessons, quiz streak and bookmark-prompt choice are stored only in your own browser (local storage) and are never sent to us.</p>
      <p><strong>External links.</strong> News stories and courses live on other websites. Once you follow a link, that site's privacy policy applies, not ours.</p>
      <p><strong>Children.</strong> This site is about financial markets and is not directed at children.</p>
      <p><strong>Changes.</strong> If this policy changes, the updated version will be published on this page.</p>
    </section>`;
  } else if (name === "terms") {
    view.innerHTML = `<section class="section about">
      <h2 class="section-title">Terms of Use</h2>
      <p>By using ${SITE_NAME} you agree to these terms. Content here is provided for general information and education only.</p>
      <p><strong>News content.</strong> Headlines, summaries and images shown in the news sections come from third-party publishers' public feeds, are credited to them, and remain their property. Full stories are read on the publisher's website via the source link. If you are a rights holder and want a feed removed, contact us via the Contact page.</p>
      <p><strong>Education content.</strong> Our Learn articles are original educational material. They are not financial advice, investment recommendations, or buy/sell signals, and they do not promise any profit.</p>
      <p><strong>Free courses and videos.</strong> Course listings link to external providers and video lessons are embedded from their creators' YouTube channels. We do not run those courses or videos, charge for them, or guarantee their content, availability or pricing — always check the provider's own page. See Photo &amp; Video Credits for image sources.</p>
      <p><strong>Fair use of this site.</strong> Do not scrape, overload, or misuse the site or its news API, and do not present our educational content as your own.</p>
      <p><strong>No warranty.</strong> News can be delayed, incomplete or wrong. Verify anything important at the original source before acting on it. We are not liable for losses arising from use of this site.</p>
    </section>`;
  } else if (name === "disclaimer") {
    view.innerHTML = `<section class="section about">
      <h2 class="section-title">Risk &amp; Education Disclaimer</h2>
      <p>${esc(RISK_DISCLAIMER)}</p>
      <p>Forex, gold, crypto, stocks and derivatives are volatile and leveraged products can lose more than you expect, quickly. Past performance never guarantees future results. News summaries on this site may be delayed or incomplete and are not a recommendation to trade any instrument.</p>
      <p>Always do your own research, consider independent professional advice for your situation, practise on a demo account first, and check that any broker or platform you use is authorised in your country.</p>
    </section>`;
  } else if (name === "contact") {
    view.innerHTML = `<section class="section about">
      <h2 class="section-title">Contact</h2>
      <p>${SITE_NAME} is run independently by Ashiqur. For corrections, feed-removal requests from rights holders, or general feedback, reach out through the site's social channels — use the Share page to find us, or message via the social profiles linked there.</p>
      <p>Please note: we cannot give personal financial advice, trading signals, or account help for any broker or exchange.</p>
    </section>`;
  } else if (name === "social") {
    const text = encodeURIComponent(`${SITE_NAME} — daily news, forex, finance and research.`);
    const url = encodeURIComponent(SITE_URL);
    view.innerHTML = `<section class="section social-section">
      <h2 class="section-title">Share ${SITE_NAME}</h2>
      <p>Like what you read? Share ${SITE_NAME} with your friends:</p>
      <div class="social-logos">
        <a class="social-logo" href="https://twitter.com/intent/tweet?text=${text}&url=${url}" target="_blank" rel="noopener" aria-label="Share on X"><span class="logo-x">𝕏</span><span>X</span></a>
        <a class="social-logo" href="https://www.facebook.com/sharer/sharer.php?u=${url}" target="_blank" rel="noopener" aria-label="Share on Facebook"><span class="logo-fb">f</span><span>Facebook</span></a>
        <a class="social-logo" href="https://wa.me/?text=${text}%20${url}" target="_blank" rel="noopener" aria-label="Share on WhatsApp"><span class="logo-wa">✆</span><span>WhatsApp</span></a>
        <a class="social-logo" href="https://t.me/share/url?url=${url}&text=${text}" target="_blank" rel="noopener" aria-label="Share on Telegram"><span class="logo-tg">➤</span><span>Telegram</span></a>
        <button type="button" class="social-logo" id="shareInstagram" aria-label="Copy link for Instagram"><span class="logo-ig">◎</span><span>Instagram</span></button>
      </div>
      <p class="tiny">Instagram has no web share link — tapping it copies the ${SITE_NAME} link so you can paste it in a DM or story.</p>
    </section>`;
    $("#shareInstagram").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(SITE_URL); toast("Link copied — paste it on Instagram"); }
      catch { toast(SITE_URL); }
    });
  }
  bindShare(view);
  bindVideos(view);
  bindBookmarks(view);
  bindDaily(view);
  startTicker();
  $$("#view .card[data-id]").forEach((c) => c.addEventListener("click", (e) => {
    if (e.target.closest(".share-wrap") || e.target.closest(".bookmark-btn")) return;
    const a = findArticle(c.dataset.id);
    if (a) navigate({ level: "article", id: articleSlug(a) }, articlePath(a));
  }));
  $$("#view [data-goto]").forEach((b) => b.addEventListener("click", () => {
    const route = routeFromPath(b.dataset.goto);
    navigate(route.state, b.dataset.goto);
  }));
  $$("#view a[data-route]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    const route = routeFromPath(a.dataset.route);
    navigate(route.state, a.dataset.route);
  }));
  window.scrollTo({ top: 0 });
}


/* Bookmark / Add-to-Home-Screen hint: tasteful, dismissible, public
   pages only. Uses the browser install prompt when offered; otherwise
   simply suggests bookmarking. Remembered dismissal, no nagging. */
let deferredInstallPrompt = null;
function initInstallHint() {
  const bar = $("#installHint");
  if (!bar) return;
  let dismissed = false;
  try { dismissed = localStorage.getItem("a4_install_hint_dismissed") === "1"; } catch { /* private mode */ }
  const standalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
  if (dismissed || standalone) return;
  const show = () => { if ($("#vaultApp").classList.contains("hidden")) bar.classList.remove("hidden"); };
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstallPrompt = e; show(); });
  setTimeout(show, 20000);
  $("#installHintBtn").addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try { await deferredInstallPrompt.userChoice; } catch { /* dismissed */ }
      deferredInstallPrompt = null;
      bar.classList.add("hidden");
    } else {
      toast("Bookmark this page (Ctrl+D / browser menu) for daily forex & gold news");
    }
  });
  $("#installHintClose").addEventListener("click", () => {
    bar.classList.add("hidden");
    try { localStorage.setItem("a4_install_hint_dismissed", "1"); } catch { /* ignore */ }
  });
}

function initBlog() {
  renderChips();
  const NAV_URLS = { home: "/", today: "/today", calendar: "/calendar", articles: "/news", learn: "/learn", courses: "/courses", videos: "/videos", tools: "/tools", about: "/about", social: "/social" };
  $$(".nav-btn").forEach((b) => b.addEventListener("click", () => {
    const name = b.dataset.nav;
    if (name === "home") { activeCategory = "All"; searchQuery = ""; $("#siteSearch").value = ""; renderChips(); navigate({ level: "home" }, "/"); }
    else navigate({ level: "view", name }, NAV_URLS[name]);
  }));
  const runSearch = () => {
    searchQuery = $("#siteSearch").value;
    if (currentView !== "home") replaceHistTop({ level: "home" }, "/");
    showView("home");
  };
  $("#siteSearchBtn").addEventListener("click", runSearch);
  $("#siteSearch").addEventListener("keydown", (e) => { if (e.key === "Enter") runSearch(); });
  $("#siteSearch").addEventListener("input", runSearch);
  $$(".footer-links [data-page]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); navigate({ level: "view", name: b.dataset.page }, "/" + b.dataset.page); }));
  const q = new URLSearchParams(location.search).get("q");
  if (q) { searchQuery = q; $("#siteSearch").value = q; }
  // Open at the URL the visitor arrived on (shared/deep link support).
  const route = routeFromPath(location.pathname);
  replaceHistTop(route.state, location.pathname);
  applyRoute(route);
  initInstallHint();
  loadLiveNews();
}

/* ================= vault key ================= */
let clickCount = 0;
let clickTimer = null;
let wrongAttempts = 0;
let lockUntil = 0;
let lockTimer = null;

function initTitleTrigger() {
  $("#siteTitle").addEventListener("click", () => {
    if (!$("#keyModal").classList.contains("hidden")) return;
    // Single click resets to the fresh top view; five quick clicks open the key panel.
    clickCount += 1;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => { clickCount = 0; }, 1500);
    if (clickCount >= 5) {
      clickCount = 0;
      openKeyModal();
    } else {
      activeCategory = "All";
      renderChips();
      unwindToHome();
      replaceHistTop({ level: "home" }, "/");
      showView("home");
    }
  });
}

function openKeyModal(push = true) {
  if (push) pushHist({ level: "key" }, "/");
  $("#keyError").classList.add("hidden");
  $("#keyAttempts").textContent = "";
  $("#keyInput").value = "";
  $("#keyInput").disabled = false;
  $("#keySubmit").disabled = false;
  $("#keyModal").classList.remove("hidden");
  setTimeout(() => $("#keyInput").focus(), 50);
}
function closeKeyModal() { $("#keyInput").value = ""; $("#keyModal").classList.add("hidden"); }

function setLocked(secondsLeft) {
  const input = $("#keyInput");
  const btn = $("#keySubmit");
  input.value = "";
  input.disabled = true; btn.disabled = true;
  $("#keyError").classList.remove("hidden");
  $("#keyError").textContent = `Too many wrong attempts. Try again in ${secondsLeft}s.`;
  clearInterval(lockTimer);
  lockTimer = setInterval(() => {
    const left = Math.ceil((lockUntil - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(lockTimer);
      input.disabled = false; btn.disabled = false;
      $("#keyError").classList.add("hidden");
      $("#keyAttempts").textContent = "";
      wrongAttempts = 0;
    } else {
      $("#keyError").textContent = `Too many wrong attempts. Try again in ${left}s.`;
    }
  }, 500);
}

// The entered key is never compared with any shipped value. It is
// validated by decrypting the existing encrypted data: success opens
// the vault, decryption failure is a wrong key (counted + lockout),
// and a genuine cloud/network failure is reported separately and is
// NOT counted as a wrong attempt.
let unlocking = false;
async function submitKey() {
  if (Date.now() < lockUntil || unlocking) return;
  const val = $("#keyInput").value;
  if (!val) {
    $("#keyError").classList.remove("hidden");
    $("#keyError").textContent = "Enter the key.";
    return;
  }
  unlocking = true;
  $("#keySubmit").disabled = true;
  $("#keyError").classList.add("hidden");
  try {
    await openVault(val);
    wrongAttempts = 0;
    replaceHistTop({ level: "vault" }, "/");
    closeKeyModal();
  } catch (e) {
    closeVault();
    openKeyModal(false);
    const err = $("#keyError");
    err.classList.remove("hidden");
    if (e && e.code === "decrypt-failed") {
      wrongAttempts += 1;
      err.textContent = "Wrong key. Try again.";
      $("#keyAttempts").textContent = `Attempts: ${wrongAttempts} / 5`;
      if (wrongAttempts >= 5) {
        lockUntil = Date.now() + 60000;
        setLocked(60);
      }
    } else {
      err.textContent = (e && e.message) || "Could not open the vault.";
    }
  } finally {
    unlocking = false;
    if (Date.now() >= lockUntil) $("#keySubmit").disabled = false;
    $("#keyInput").value = "";
  }
}

function initKeyModal() {
  $("#keySubmit").addEventListener("click", submitKey);
  $("#keyCancel").addEventListener("click", () => { if (!goBack()) closeKeyModal(); });
  $("#keyInput").addEventListener("keydown", (e) => { if (e.key === "Enter") submitKey(); });
}

/* ================= Vault ================= */
const VAULT_KEY = "oxomic_vault_v1";          // legacy local-only plaintext (migrated on unlock, then removed)
const VAULT_LOCAL_ENC_KEY = "a4ashiqur_vault_local_v2"; // encrypted local-only envelope
const VAULT_CACHE_KEY = "oxomic_vault_cache_v1";   // encrypted cloud envelope cache (offline)
const VAULT_PENDING_KEY = "oxomic_vault_pending_v1"; // "1" when a cloud save is waiting to sync
const WORKING_FOLDER_NAME = "Working File"; // single place to rename this folder
const DEFAULT_FOLDERS = [WORKING_FOLDER_NAME, "Photos", "Documents", "Notes", "Finance"]; // + Trash = 6 folders total
let vault = null;
let currentFolderId = null;
let vaultQuery = "";

// Cloud session state — lives only in memory, cleared on logout.
let encKey = null;        // AES-GCM CryptoKey derived from the entered vault key
let cloudSaltB64 = null;  // salt stored with the cloud vault row
let localSaltB64 = null;  // salt for the encrypted local-only envelope
let cloudOffline = false; // true when showing the last synced copy (no connection)
let cloudPending = false; // true when local changes are waiting to sync
const blobUrlCache = new Map(); // itemId -> object URL of decrypted file bytes

function defaultVault() {
  return { folders: DEFAULT_FOLDERS.map((name) => ({ id: uid(), name })), items: [] };
}

// Links live inside notes now (paste the URL in a note with a small
// description below it). Migrate existing data without losing anything:
// every old link item becomes a note (title kept, URL + any description
// in the body), items in a "Links" folder move to the Notes folder,
// and the Links folder itself is removed. Returns true if changed.
function normalizeVault(v) {
  if (!v || !Array.isArray(v.folders) || !Array.isArray(v.items)) return false;
  let changed = false;
  const piFolder = v.folders.find((f) => f.name === "Personal Information" && !f.parentId);
  if (piFolder && !v.folders.some((f) => f.name === WORKING_FOLDER_NAME)) {
    piFolder.name = WORKING_FOLDER_NAME; // items stay exactly where they are
    changed = true;
  }
  // Removed folders (Links, Bookmarks, Contacts, Ideas): migrate every
  // item in them into Notes as a readable note, preserving all content.
  // Idempotent: folders are gone and items are notes after one run.
  const REMOVED = ["Links", "Bookmarks", "Contacts", "Ideas", "Files"];
  const removedFolders = v.folders.filter((f) => REMOVED.includes(f.name) && !f.parentId);
  const convertToNote = (item) => {
    if (item.type === "note") return;
    const parts = [];
    if (item.type === "contact") {
      if (item.name) parts.push(item.name);
      if (item.phone) parts.push(item.phone);
      if (item.email) parts.push(item.email);
    }
    if (item.url) parts.push(item.url);
    if (item.body) parts.push(item.body);
    if (item.description) parts.push(item.description);
    item.type = "note";
    item.body = parts.join("\n");
    if (!item.title) item.title = item.name || item.url || "Note";
    delete item.url; delete item.phone; delete item.email; delete item.name;
    changed = true;
  };
  // Old link/contact items anywhere become notes (add options removed).
  for (const item of v.items) if (item.type === "link" || item.type === "contact") convertToNote(item);
  if (removedFolders.length) {
    let notesFolder = v.folders.find((f) => f.name === "Notes" && !f.parentId);
    if (!notesFolder) {
      notesFolder = { id: "notes-" + Math.random().toString(36).slice(2, 9), name: "Notes" };
      v.folders.push(notesFolder);
    }
    const removedIds = new Set();
    for (const rf of removedFolders) {
      // include any subfolders under a removed folder
      const queue = [rf.id];
      while (queue.length) {
        const cur = queue.shift();
        if (removedIds.has(cur)) continue;
        removedIds.add(cur);
        for (const f of v.folders) if (f.parentId === cur) queue.push(f.id);
      }
    }
    let workingFolder = v.folders.find((f) => f.name === WORKING_FOLDER_NAME && !f.parentId);
    if (!workingFolder) {
      workingFolder = { id: "working-" + Math.random().toString(36).slice(2, 9), name: WORKING_FOLDER_NAME };
      v.folders.push(workingFolder);
    }
    const filesIds = new Set();
    for (const rf of removedFolders.filter((f) => f.name === "Files")) {
      const queue = [rf.id];
      while (queue.length) { const cur = queue.shift(); if (filesIds.has(cur)) continue; filesIds.add(cur);
        for (const f of v.folders) if (f.parentId === cur) queue.push(f.id); }
    }
    for (const item of v.items) {
      if (filesIds.has(item.folderId)) item.folderId = workingFolder.id; // keep item type/content
      else if (removedIds.has(item.folderId)) { convertToNote(item); item.folderId = notesFolder.id; }
      if (item.originalFolderId && filesIds.has(item.originalFolderId)) item.originalFolderId = workingFolder.id;
      else if (item.originalFolderId && removedIds.has(item.originalFolderId)) item.originalFolderId = notesFolder.id;
    }
    v.folders = v.folders.filter((f) => !removedIds.has(f.id));
    changed = true;
  }
  return changed;
}
// Render note text with pasted URLs as clickable links (escaped first).
function linkify(text) {
  // Escape first (no XSS from note text), then linkify http/https,
  // www. and bare domains. Links open in a new tab with safe rel.
  return esc(text).replace(
    /(https?:\/\/[^\s<]+|www\.[^\s<]+|[a-z0-9][a-z0-9-]*\.(?:com|in|org|net|io|co|app|dev|me|info|xyz)(?:\/[^\s<]*)?)/gi,
    (u) => {
      const clean = u.replace(/[).,;!?]+$/, "");
      const tail = u.slice(clean.length);
      const href = /^https?:\/\//i.test(clean) ? clean : "https://" + clean;
      return `<a href="${href}" target="_blank" rel="noopener noreferrer">${clean}</a>${tail}`;
    }).replace(/\n/g, "<br>");
}
/* ---- Local-only storage (used when cloud is not configured) ----
   Stored ONLY as an encrypted envelope. The envelope itself is the
   verifier: a wrong key fails decryption and never opens the vault.
   First setup on a device with no stored envelope creates one with
   the entered key (there is nothing yet to verify against). */
async function encryptEnvelopeWithSessionKey(saltB64, value) {
  const { iv, ct } = await window.A4Crypto.encryptBytes(
    encKey, window.A4Crypto.utf8encode(JSON.stringify(value)));
  return JSON.stringify({ v: 1, salt: saltB64, iv, ct });
}
function decryptFailedError() {
  const err = new Error("Wrong key. Try again.");
  err.code = "decrypt-failed";
  return err;
}
async function loadVaultLocal(enteredKey) {
  const enc = localStorage.getItem(VAULT_LOCAL_ENC_KEY);
  if (enc) {
    let decoded;
    try { decoded = await window.A4Crypto.decryptJson(enteredKey, enc); }
    catch { throw decryptFailedError(); }
    localSaltB64 = decoded.saltB64;
    encKey = await window.A4Crypto.deriveKey(enteredKey, window.A4Crypto.b64decode(localSaltB64));
    return decoded.value;
  }
  // Legacy plaintext from the old local-only build: migrate it into an
  // encrypted envelope under the entered key and remove the plaintext.
  let legacy = null;
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (raw) { const v = JSON.parse(raw); if (v && Array.isArray(v.folders) && Array.isArray(v.items)) legacy = v; }
  } catch { /* corrupted storage — start fresh */ }
  const saltBytes = window.A4Crypto.randomBytes(16);
  localSaltB64 = window.A4Crypto.b64encode(saltBytes);
  encKey = await window.A4Crypto.deriveKey(enteredKey, saltBytes);
  const fresh = legacy || defaultVault();
  try {
    localStorage.setItem(VAULT_LOCAL_ENC_KEY, await encryptEnvelopeWithSessionKey(localSaltB64, fresh));
    if (legacy) localStorage.removeItem(VAULT_KEY);
  } catch { /* storage unavailable — vault still opens for this session */ }
  return fresh;
}
async function saveVaultLocal() {
  if (!encKey || !localSaltB64) return;
  try { localStorage.setItem(VAULT_LOCAL_ENC_KEY, await encryptEnvelopeWithSessionKey(localSaltB64, vault)); }
  catch { toast("Storage full — item may not have saved"); }
}

/* ---- Cloud storage (Supabase, ciphertext only) ---- */
function setVaultMode() {
  const badge = $("#vaultMode");
  if (!badge) return;
  if (!CLOUD_CONFIGURED) {
    badge.textContent = "Local-only mode — cloud not configured (see README)";
    badge.classList.add("mode-local");
    badge.classList.remove("mode-cloud", "mode-offline");
  } else if (cloudOffline) {
    badge.textContent = "Offline — showing last synced copy";
    badge.classList.add("mode-offline");
    badge.classList.remove("mode-cloud", "mode-local");
  } else {
    badge.textContent = "☁ Cloud sync on — same vault on every device";
    badge.classList.add("mode-cloud");
    badge.classList.remove("mode-local", "mode-offline");
  }
  const banner = $("#vaultOffline");
  if (banner) banner.classList.toggle("hidden", !(CLOUD_CONFIGURED && cloudOffline));
}

// Load the vault from the cloud. Throws an Error with .code:
//   "decrypt-failed" — the cloud vault was encrypted with a different key
//   "unreachable"    — no connection and no usable offline copy
async function loadVaultCloud(enteredKey) {
  const row = await window.A4Cloud.fetchVaultRow(SUPABASE_URL, SUPABASE_ANON_KEY);
  if (!row) {
    // No cloud row. If this device holds an encrypted offline copy, the
    // entered key must decrypt THAT first — a wrong key must never
    // create/replace the vault. Only a truly fresh setup (no row and
    // no local copy anywhere) creates the row with the entered key.
    const cached = (() => { try { return localStorage.getItem(VAULT_CACHE_KEY); } catch { return null; } })();
    if (cached) {
      let decoded;
      try { decoded = await window.A4Crypto.decryptJson(enteredKey, cached); }
      catch { throw decryptFailedError(); }
      cloudSaltB64 = decoded.saltB64;
      encKey = await window.A4Crypto.deriveKey(enteredKey, window.A4Crypto.b64decode(cloudSaltB64));
      const envelope = await encryptEnvelopeWithSessionKey(cloudSaltB64, decoded.value);
      await window.A4Cloud.saveVaultRow(SUPABASE_URL, SUPABASE_ANON_KEY, cloudSaltB64, envelope);
      cloudOffline = false;
      return decoded.value;
    }
    // First cloud use: create the vault row with a fresh random salt.
    const saltBytes = window.A4Crypto.randomBytes(16);
    cloudSaltB64 = window.A4Crypto.b64encode(saltBytes);
    encKey = await window.A4Crypto.deriveKey(enteredKey, saltBytes);
    const fresh = defaultVault();
    const envelope = await window.A4Crypto.encryptJson(enteredKey, cloudSaltB64, fresh);
    await window.A4Cloud.saveVaultRow(SUPABASE_URL, SUPABASE_ANON_KEY, cloudSaltB64, envelope);
    try { localStorage.setItem(VAULT_CACHE_KEY, envelope); } catch { /* cache is best-effort */ }
    cloudOffline = false;
    return fresh;
  }
  cloudSaltB64 = row.salt;
  encKey = await window.A4Crypto.deriveKey(enteredKey, window.A4Crypto.b64decode(row.salt));
  let decoded;
  try {
    decoded = await window.A4Crypto.decryptJson(enteredKey, row.ciphertext);
  } catch (e) {
    const err = new Error("Wrong key. Try again.");
    err.code = "decrypt-failed";
    throw err;
  }
  try { localStorage.setItem(VAULT_CACHE_KEY, row.ciphertext); } catch { /* cache is best-effort */ }
  cloudOffline = false;
  return decoded.value;
}

// Open the vault, falling back to the encrypted offline cache when the
// cloud cannot be reached. Returns the vault object or throws.
async function loadVaultForSession(enteredKey) {
  if (!CLOUD_CONFIGURED) {
    return loadVaultLocal(enteredKey);
  }
  try {
    return await loadVaultCloud(enteredKey);
  } catch (e) {
    if (e && e.code === "decrypt-failed") throw e;
    // Network / server error — try the offline cache.
    try {
      const cached = localStorage.getItem(VAULT_CACHE_KEY);
      if (cached) {
        const decoded = await window.A4Crypto.decryptJson(enteredKey, cached);
        cloudSaltB64 = decoded.saltB64;
        encKey = await window.A4Crypto.deriveKey(enteredKey, window.A4Crypto.b64decode(decoded.saltB64));
        cloudOffline = true;
        return decoded.value;
      }
    } catch { /* cached copy unusable — fall through */ }
    const err = new Error("Could not reach the cloud vault. Check your connection and try again.");
    err.code = "unreachable";
    throw err;
  }
}

// Persist the current vault state. Fire-and-forget safe: errors are shown
// as toasts and, in cloud mode, the save is queued for the next sync.
async function saveVault() {
  if (!vault) return;
  if (!CLOUD_CONFIGURED) { saveVaultLocal(); return; }
  if (cloudOffline) {
    // No connection: keep an encrypted copy locally and sync it later.
    try {
      const envelope = await encryptEnvelopeWithSessionKey(cloudSaltB64, vault);
      localStorage.setItem(VAULT_CACHE_KEY, envelope);
      localStorage.setItem(VAULT_PENDING_KEY, "1");
      cloudPending = true;
    } catch { toast("Could not save — vault unchanged"); }
    return;
  }
  try {
    const envelope = await encryptEnvelopeWithSessionKey(cloudSaltB64, vault);
    await window.A4Cloud.saveVaultRow(SUPABASE_URL, SUPABASE_ANON_KEY, cloudSaltB64, envelope);
    try {
      localStorage.setItem(VAULT_CACHE_KEY, envelope);
      localStorage.removeItem(VAULT_PENDING_KEY);
    } catch { /* cache is best-effort */ }
    cloudPending = false;
  } catch (e) {
    cloudPending = true;
    try { localStorage.setItem(VAULT_PENDING_KEY, "1"); } catch { /* ignore */ }
    toast("Cloud save failed — will retry when you reopen the vault");
  }
}

// If a previous session left a pending sync, push it now that we are online.
async function flushPendingSync() {
  if (!CLOUD_CONFIGURED || cloudOffline) return;
  try {
    if (localStorage.getItem(VAULT_PENDING_KEY) === "1") await saveVault();
  } catch { /* saveVault already toasts on failure */ }
}

const TRASH_ID = "__trash__";
const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const trashSelected = new Set();
function folderItems(fid) { return vault.items.filter((i) => i.folderId === fid && !i.deletedAt); }
function topFolders() { return vault.folders.filter((f) => !f.parentId && !f.deletedAt); }
function subfolders(fid) { return vault.folders.filter((f) => f.parentId === fid && !f.deletedAt); }
function folderPath(fid) {
  const parts = []; let cur = vault.folders.find((f) => f.id === fid); let guard = 0;
  while (cur && guard++ < 50) { parts.unshift(cur.name); cur = cur.parentId ? vault.folders.find((f) => f.id === cur.parentId) : null; }
  return parts.join(" > ");
}
function descendantFolderIds(fid) {
  const out = [fid]; const queue = [fid];
  while (queue.length) {
    const cur = queue.shift();
    for (const f of vault.folders) if (f.parentId === cur && !out.includes(f.id)) { out.push(f.id); queue.push(f.id); }
  }
  return out;
}
function recursiveItemCount(fid) {
  const ids = descendantFolderIds(fid);
  return vault.items.filter((i) => ids.includes(i.folderId) && !i.deletedAt).length;
}
function trashItems() {
  return vault.items.filter((i) => i.deletedAt)
    .sort((a, b) => b.deletedAt - a.deletedAt);
}
function trashDaysLeft(i) {
  return Math.max(0, Math.ceil((i.deletedAt + TRASH_RETENTION_MS - Date.now()) / 86400000));
}
function softDeleteItem(item) {
  item.originalFolderId = item.folderId;
  item.deletedAt = Date.now();
  item.pinned = false;
}
function restoreItem(item) {
  let target = vault.folders.find((f) => f.id === item.originalFolderId);
  if (target) {
    // Bring back the folder chain if the subfolder was deleted too.
    let cur = target; let guard = 0;
    while (cur && guard++ < 50) { delete cur.deletedAt; cur = cur.parentId ? vault.folders.find((f) => f.id === cur.parentId) : null; }
  } else {
    target = vault.folders.find((f) => f.name === "Notes" && !f.parentId) || topFolders()[0];
  }
  if (target) item.folderId = target.id;
  delete item.deletedAt;
  delete item.originalFolderId;
  trashSelected.delete(item.id);
}
// Permanently remove one item, including its encrypted storage blob.
// Throws (keeping the metadata, so it stays retryable in Trash) if the
// storage delete fails or we are offline.
async function purgeItem(item) {
  if (item.storagePath && CLOUD_CONFIGURED) {
    if (cloudOffline) throw new Error("offline");
    await window.A4Cloud.deleteFile(SUPABASE_URL, SUPABASE_ANON_KEY, item.storagePath);
  }
  vault.items = vault.items.filter((x) => x.id !== item.id);
  trashSelected.delete(item.id);
  if (blobUrlCache.has(item.id)) { try { URL.revokeObjectURL(blobUrlCache.get(item.id)); } catch { /* ignore */ } blobUrlCache.delete(item.id); }
}
// Auto-purge Trash items older than 30 days. Returns true if changed.
async function purgeExpiredTrash() {
  const expired = trashItems().filter((i) => Date.now() - i.deletedAt > TRASH_RETENTION_MS);
  let changed = false;
  for (const item of expired) {
    try { await purgeItem(item); changed = true; }
    catch { /* keep metadata; retry on next open/sync */ }
  }
  return changed;
}
function sortItems(list) {
  // Pinned items first (so they stay easy to reach without a filter
  // row), then newest first.
  return [...list].sort((a, b) =>
    (Number(!!b.pinned) - Number(!!a.pinned)) || (b.createdAt - a.createdAt));
}
function matchesVaultQuery(i) {
  const q = vaultQuery.trim().toLowerCase();
  if (!q) return true;
  return ((i.title || "") + " " + (i.body || "") + " " + (i.name || "") + " " + (i.phone || "") + " " + (i.email || "")).toLowerCase().includes(q);
}

async function openVault(enteredKey) {
  currentFolderId = null;
  vaultQuery = "";
  $("#vaultSearch").value = "";
  $("#blogApp").classList.add("hidden");
  $("#vaultApp").classList.remove("hidden");
  $("#folderGrid").innerHTML = `<p class="empty">${CLOUD_CONFIGURED ? "Syncing your vault…" : "Opening your vault…"}</p>`;
  setVaultMode();
  window.scrollTo({ top: 0 });
  vault = await loadVaultForSession(enteredKey); // throws decrypt-failed / unreachable
  const migrated = normalizeVault(vault);
  const purged = await purgeExpiredTrash();
  cloudPending = false;
  if (migrated || purged) { try { await saveVault(); } catch { /* will retry on next save */ } }
  await flushPendingSync();
  setVaultMode();
  renderVault();
}

function clearBlobUrls() {
  blobUrlCache.forEach((url) => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } });
  blobUrlCache.clear();
}
function closeVault() {
  // Forget everything in memory — the key, the vault, decrypted files.
  vault = null; encKey = null; cloudSaltB64 = null; localSaltB64 = null; cloudOffline = false; cloudPending = false;
  clearBlobUrls();
  $("#vaultApp").classList.add("hidden");
  $("#blogApp").classList.remove("hidden");
  showView("home");
  window.scrollTo({ top: 0 });
}

// Decrypt + return the raw bytes of a file/photo item.
async function getFileBytes(item) {
  if (item.dataUrl) {
    // Local-only mode: the file lives in the vault as a data URL.
    const res = await fetch(item.dataUrl);
    return new Uint8Array(await res.arrayBuffer());
  }
  if (!item.storagePath || !item.iv || !encKey) throw new Error("File is not available");
  const buf = await window.A4Cloud.downloadFile(SUPABASE_URL, SUPABASE_ANON_KEY, item.storagePath);
  return window.A4Crypto.decryptFileBytes(encKey, item.iv, window.A4Crypto.b64encode(new Uint8Array(buf)));
}

// Object URL for a decrypted file/photo, cached per item.
async function blobUrlFor(item) {
  if (item.dataUrl) return item.dataUrl;
  if (blobUrlCache.has(item.id)) return blobUrlCache.get(item.id);
  const bytes = await getFileBytes(item);
  const url = URL.createObjectURL(new Blob([bytes], { type: item.mime || "application/octet-stream" }));
  blobUrlCache.set(item.id, url);
  return url;
}

function itemThumb(i) {
  if (i.type === "photo") {
    if (i.dataUrl) return `<img class="thumb" src="${esc(i.dataUrl)}" alt="">`;
    // Cloud photo: decrypted lazily by hydrateThumbs() after render.
    return `<span class="thumb thumb-icon" data-thumb="${esc(i.id)}">▦</span>`;
  }
  const icon = { note: "✎", file: "▤", photo: "▦" }[i.type] || "▤";
  return `<span class="thumb thumb-icon">${icon}</span>`;
}
// Fill in cloud photo thumbnails (decrypt on demand, then swap the icon).
async function hydrateThumbs(root) {
  const spans = $$("[data-thumb]", root || document);
  for (const span of spans) {
    const item = vault && vault.items.find((x) => x.id === span.dataset.thumb);
    if (!item || item.dataUrl) continue;
    try {
      const url = await blobUrlFor(item);
      const img = document.createElement("img");
      img.className = span.dataset.thumbClass || "thumb"; img.alt = ""; img.src = url;
      span.replaceWith(img);
    } catch { /* leave the icon if a thumbnail cannot be decrypted */ }
  }
}
function itemSubtitle(i) {
  if (i.type === "note") return (i.body || "").slice(0, 60);
  if (i.type === "file" || i.type === "photo") return i.fileName || i.mime || "";
  return "";
}


// Inline SVG folder icons (consistent stroke style, no emoji).
function folderIcon(name) {
  const paths = {
    [WORKING_FOLDER_NAME]: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a3 3 0 0 1 3-3h0a3 3 0 0 1 3 3v2"/><path d="M3 13h18"/>',
    "Photos": '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    "Documents": '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5M10 16h5"/>',
    "Notes": '<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6"/><path d="M15 17l3-3"/>',
    "Files": '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    "Finance": '<path d="M7 5h10M7 9h10M9 5c5 0 7 2 7 4s-2 4-7 4l7 6"/>',
    "Trash": '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    "_sub": '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/>',
    "_folder": '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  };
  const d = paths[name] || paths._folder;
  return `<svg class="folder-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}


// Album-style folder cards (Nothing Gallery inspiration, original code):
// the top area shows only the folder's own large monochrome icon/logo,
// never a preview of what is inside the folder.
function albumIcon(iconName) {
  return `<div class="album-icon-area"><span class="album-icon">${folderIcon(iconName)}</span></div>`;
}

function renderVault() {
  setVaultMode();
  // Filter chips
  const home = $("#vaultHome"), folderView = $("#folderView");
  const searching = vaultQuery.trim() !== "";
  if (currentFolderId && !searching) {
      home.classList.add("hidden"); folderView.classList.remove("hidden");
    renderFolderView();
    return;
  }
  home.classList.remove("hidden"); folderView.classList.add("hidden");
  // Folders grid
  const tops = topFolders();
  $("#folderGrid").innerHTML = tops.map((f, idx) => {
    const n = recursiveItemCount(f.id);
    return `<div class="folder-card" data-id="${f.id}">
      ${albumIcon(f.name)}
      <div class="folder-card-body">
        <span class="folder-card-name">${esc(f.name)}</span>
        <span class="folder-count">${n}</span>
      </div>
      <span class="folder-move">
        <button type="button" data-move="-1" data-id="${f.id}" ${idx === 0 ? "disabled" : ""} title="Move up">↑</button>
        <button type="button" data-move="1" data-id="${f.id}" ${idx === tops.length - 1 ? "disabled" : ""} title="Move down">↓</button>
      </span>
    </div>`;
  }).join("") + `<div class="folder-card trash-card" data-id="${TRASH_ID}">
      ${albumIcon("Trash")}
      <div class="folder-card-body">
        <span class="folder-card-name">Trash</span>
        <span class="folder-count">${trashItems().length}</span>
      </div>
    </div>`;
  $$("#folderGrid .folder-card").forEach((c) => c.addEventListener("click", (e) => {
    if (e.target.closest("[data-move]")) return;
    currentFolderId = c.dataset.id;
    pushHist({ level: "folder", id: currentFolderId }, "/");
    renderVault();
  }));
  $$("#folderGrid [data-move]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const tops2 = topFolders();
    const idx = tops2.findIndex((f) => f.id === b.dataset.id);
    const to = idx + Number(b.dataset.move);
    if (idx < 0 || to < 0 || to >= tops2.length) return;
    const a = vault.folders.indexOf(tops2[idx]), c = vault.folders.indexOf(tops2[to]);
    [vault.folders[a], vault.folders[c]] = [vault.folders[c], vault.folders[a]];
    saveVault(); renderVault();
  }));
  // Search / filter results across folders
  const results = $("#vaultResults");
  if (searching) {
    const list = sortItems(vault.items.filter((i) => !i.deletedAt && matchesVaultQuery(i)));
    results.classList.remove("hidden");
    results.innerHTML = list.length
      ? `<h3 class="section-title">${list.length} result${list.length === 1 ? "" : "s"}</h3><div class="item-list">${list.map(itemRow).join("")}</div>`
      : `<p class="empty">Nothing found in the vault.</p>`;
    bindItemRows(results);
    hydrateThumbs(results);
  } else {
    results.classList.add("hidden");
    results.innerHTML = "";
  }
}

function itemRow(i) {
  const inTrash = !!i.deletedAt;
  const sub = inTrash
    ? `Deleted ${new Date(i.deletedAt).toLocaleDateString()} · auto-deletes in ${trashDaysLeft(i)} day${trashDaysLeft(i) === 1 ? "" : "s"}`
    : itemSubtitle(i);
  return `<div class="item-row" data-id="${i.id}">
    ${inTrash ? `<input type="checkbox" class="trash-check" data-select="${i.id}" ${trashSelected.has(i.id) ? "checked" : ""} aria-label="Select item">` : ""}
    ${itemThumb(i)}
    <div class="item-row-text">
      <span class="item-row-title">${i.pinned ? "★ " : ""}${esc(i.title || i.name || i.fileName || "(untitled)")}</span>
      <span class="item-row-sub">${esc(sub)}</span>
    </div>
    <span class="item-row-type">${esc(i.type)}</span>
  </div>`;
}
function bindItemRows(root) {
  $$(".item-row:not(.subfolder-row)", root).forEach((r) => r.addEventListener("click", (e) => {
    if (e.target.closest(".trash-check")) return;
    pushHist({ level: "viewer", id: r.dataset.id }, "/"); openViewer(r.dataset.id);
  }));
  $$(".trash-check", root).forEach((c) => c.addEventListener("change", () => {
    if (c.checked) trashSelected.add(c.dataset.select); else trashSelected.delete(c.dataset.select);
  }));
}

function renderFolderView() {
  const isTrash = currentFolderId === TRASH_ID;
  const f = isTrash ? { id: TRASH_ID, name: "Trash" } : vault.folders.find((x) => x.id === currentFolderId);
  if (!f) { currentFolderId = null; return renderVault(); }
  $("#folderName").textContent = isTrash ? "Trash" : folderPath(f.id);
  $("#deleteSubfolder").classList.toggle("hidden", isTrash || !f.parentId);
  $("#folderRename").classList.toggle("hidden", isTrash);
  $$("#folderView .folder-actions").forEach((el) => el.classList.toggle("hidden", isTrash));
  $("#trashBulk").classList.toggle("hidden", !isTrash);
  const list = isTrash
    ? trashItems().filter(matchesVaultQuery)
    : sortItems(folderItems(f.id).filter(matchesVaultQuery));
  const box = $("#folderItems");
  const subs = isTrash ? [] : subfolders(f.id);
  const subHtml = subs.length ? `<div class="subfolder-grid">${subs.map((s) => `<div class="folder-card subfolder-row" data-folder="${s.id}">
      ${albumIcon("_sub")}
      <div class="folder-card-body">
        <span class="folder-card-name">${esc(s.name)}</span>
        <span class="folder-count">${recursiveItemCount(s.id)}</span>
      </div>
    </div>`).join("")}</div>` : "";
  box.innerHTML = (subHtml + (list.length ? list.map(itemRow).join("") : ""))
    || `<p class="empty">${isTrash ? "Trash is empty. Deleted items stay here for 30 days." : "This folder is empty. Add a note, file or folder."}</p>`;
  $$(".subfolder-row", box).forEach((r) => r.addEventListener("click", () => {
    currentFolderId = r.dataset.folder;
    pushHist({ level: "folder", id: currentFolderId }, "/");
    renderVault();
  }));
  bindItemRows(box);
  hydrateThumbs(box);
}

/* ---- Add / edit items ---- */
let editingItemId = null;
let pendingAddType = null;

function openItemModal({ title, fieldsHtml, onSave }) {
  pushHist({ level: "modal" }, "/");
  $("#itemModalTitle").textContent = title;
  $("#itemForm").innerHTML = fieldsHtml;
  $("#itemError").classList.add("hidden");
  $("#itemDelete").classList.toggle("hidden", !editingItemId);
  $("#itemModal").classList.remove("hidden");
  const first = $("#itemForm input, #itemForm textarea");
  if (first) setTimeout(() => first.focus(), 50);
  $("#itemSave").onclick = () => {
    const err = onSave();
    if (err) { const e = $("#itemError"); e.textContent = err; e.classList.remove("hidden"); return; }
    $("#itemModal").classList.add("hidden");
    saveVault(); renderVault();
    goBack(); // pop the modal level; applies viewer/folder below
  };
}
function closeItemModal() { $("#itemModal").classList.add("hidden"); }

function field(label, id, value, kind) {
  const v = esc(value || "");
  if (kind === "textarea") return `<label class="field">${label}<textarea id="${id}" rows="5">${v}</textarea></label>`;
  return `<label class="field">${label}<input id="${id}" type="${kind || "text"}" value="${v}"></label>`;
}

function startAdd(type) {
  pendingAddType = type;
  if (type === "file") { $("#folderFileInput").click(); return; }
  editingItemId = null;
  if (type === "note") openItemModal({
    title: "Add note",
    fieldsHtml: field("Title", "fTitle") + field("Note", "fBody", "", "textarea"),
    onSave: () => {
      const title = $("#fTitle").value.trim(), body = $("#fBody").value.trim();
      if (!title && !body) return "Write a title or a note first.";
      vault.items.push({ id: uid(), folderId: currentFolderId, type: "note", title, body, pinned: false, createdAt: Date.now() });
      toast("Note saved");
    },
  });
}

function startEdit(item) {
  editingItemId = item.id;
  if (item.type === "note") openItemModal({
    title: "Edit note",
    fieldsHtml: field("Title", "fTitle", item.title) + field("Note", "fBody", item.body, "textarea"),
    onSave: () => { item.title = $("#fTitle").value.trim(); item.body = $("#fBody").value.trim(); toast("Note updated"); },
  });
  if (item.type === "file" || item.type === "photo") openItemModal({
    title: "Rename file",
    fieldsHtml: field("Name", "fTitle", item.title || item.fileName),
    onSave: () => { item.title = $("#fTitle").value.trim() || item.fileName; toast("Renamed"); },
  });
}

// Upload a file: in cloud mode the bytes are encrypted in the browser and
// the ciphertext is stored in Supabase Storage (never the raw file).
async function handleFileUpload(file) {
  if (!file || !currentFolderId) return;
  const itemId = uid();
  const isPhoto = (file.type || "").startsWith("image/");
  if (CLOUD_CONFIGURED && !cloudOffline && encKey) {
    try {
      toast("Encrypting & uploading…");
      const buf = new Uint8Array(await file.arrayBuffer());
      const enc = await window.A4Crypto.encryptFileBytes(encKey, buf);
      const storagePath = "files/" + itemId;
      await window.A4Cloud.uploadFile(
        SUPABASE_URL, SUPABASE_ANON_KEY, storagePath,
        window.A4Crypto.b64decode(enc.ct), "application/octet-stream"
      );
      vault.items.push({
        id: itemId, folderId: currentFolderId,
        type: isPhoto ? "photo" : "file",
        title: file.name, fileName: file.name, mime: file.type || "",
        size: file.size, storagePath, iv: enc.iv, pinned: false, createdAt: Date.now(),
      });
      await saveVault();
      renderVault();
      toast("File uploaded to the cloud");
    } catch (e) {
      toast("Upload failed — file was not saved");
    }
    return;
  }
  // Local-only mode (or offline): keep the old data-URL storage.
  const reader = new FileReader();
  reader.onload = () => {
    vault.items.push({
      id: itemId, folderId: currentFolderId,
      type: isPhoto ? "photo" : "file",
      title: file.name, fileName: file.name, mime: file.type || "",
      dataUrl: reader.result, pinned: false, createdAt: Date.now(),
    });
    saveVault(); renderVault();
    toast(CLOUD_CONFIGURED ? "Saved locally — will sync when back online" : "File uploaded");
  };
  reader.onerror = () => toast("Could not read that file");
  reader.readAsDataURL(file);
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadItem(item) {
  if ((item.type === "file" || item.type === "photo") && (item.dataUrl || item.storagePath)) {
    try {
      const bytes = await getFileBytes(item);
      downloadBlob(new Blob([bytes], { type: item.mime || "application/octet-stream" }), item.fileName || "file");
    } catch { toast("Could not download that file"); }
    return;
  }
  let blob, name;
  if (item.type === "note") { blob = new Blob([`${item.title || ""}\n\n${item.body || ""}`], { type: "text/plain" }); name = `${(item.title || "note").replace(/[^\w-]+/g, "_")}.txt`; }
  else return;
  downloadBlob(blob, name);
}

/* ---- Full-screen viewer ---- */
let viewingItemId = null;
async function openViewer(id) {
  const item = vault.items.find((i) => i.id === id);
  if (!item) return;
  viewingItemId = id;
  const body = $("#viewerBody");
  body.innerHTML = `<p class="viewer-text">Opening…</p>`;
  $("#viewerPin").textContent = item.pinned ? "Unpin" : "Pin";
  const inTrash = !!item.deletedAt;
  $("#viewerPin").classList.toggle("hidden", inTrash);
  $("#viewerEdit").classList.toggle("hidden", inTrash);
  $("#viewerDelete").classList.toggle("hidden", inTrash);
  $("#viewerRestore").classList.toggle("hidden", !inTrash);
  $("#viewerPurge").classList.toggle("hidden", !inTrash);
  $("#viewer").classList.remove("hidden");
  let inner = "";
  try {
    if (item.type === "photo" || (item.type === "file" && (item.mime || "").startsWith("image/"))) {
      const url = await blobUrlFor(item);
      inner = `<img class="viewer-img" src="${esc(url)}" alt="">`;
    } else if (item.type === "file" && (item.mime || "").includes("pdf") && item.dataUrl) {
      inner = `<embed class="viewer-pdf" src="${esc(item.dataUrl)}" type="application/pdf">`;
    } else if (item.type === "file" && (item.mime || "").includes("pdf")) {
      const url = await blobUrlFor(item);
      inner = `<embed class="viewer-pdf" src="${esc(url)}" type="application/pdf">`;
    } else if (item.type === "note") inner = `<h3>${esc(item.title || "(untitled)")}</h3><p class="viewer-text">${linkify(item.body || "")}</p>`;
    else if (item.type === "file") inner = `<h3>${esc(item.title || item.fileName || "")}</h3><p class="viewer-text">${esc(item.fileName || "")} (${esc(item.mime || "")})</p>`;
  } catch {
    inner = `<p class="viewer-text">Could not open this item (it may not have synced yet).</p>`;
  }
  if (viewingItemId === id) body.innerHTML = inner;
}
function closeViewer() { $("#viewer").classList.add("hidden"); viewingItemId = null; }

function initVault() {
  $("#vaultLogout").addEventListener("click", () => { unwindToHome(); closeVault(); });
  $("#vaultSearch").addEventListener("input", (e) => { vaultQuery = e.target.value; if (!currentFolderId) renderVault(); else renderFolderView(); });
  $("#folderBack").addEventListener("click", () => { if (!goBack()) { currentFolderId = null; renderVault(); } });
  $("#newSubfolder").addEventListener("click", () => {
    if (!currentFolderId || currentFolderId === TRASH_ID) return;
    editingItemId = null;
    openItemModal({
      title: "New folder",
      fieldsHtml: field("Folder name", "fTitle"),
      onSave: () => {
        const name = $("#fTitle").value.trim();
        if (!name) return "Give the folder a name.";
        vault.folders.push({ id: uid(), name, parentId: currentFolderId });
        toast("Folder created");
      },
    });
  });
  $("#deleteSubfolder").addEventListener("click", async () => {
    const f = vault.folders.find((x) => x.id === currentFolderId);
    if (!f || !f.parentId) return;
    let ok = true; try { ok = window.confirm(`Delete folder "${f.name}"? Its contents go to Trash for 30 days and can be restored.`); } catch { /* ignore */ }
    if (!ok) return;
    const ids = descendantFolderIds(f.id);
    for (const item of vault.items) if (ids.includes(item.folderId) && !item.deletedAt) softDeleteItem(item);
    for (const folder of vault.folders) if (ids.includes(folder.id)) folder.deletedAt = Date.now();
    await saveVault();
    toast("Folder moved to Trash");
    if (!goBack()) { currentFolderId = f.parentId; renderVault(); }
  });
  $("#folderRename").addEventListener("click", () => {
    const f = vault.folders.find((x) => x.id === currentFolderId);
    if (!f) return;
    openItemModal({
      title: "Rename folder",
      fieldsHtml: field("Folder name", "fTitle", f.name),
      onSave: () => {
        const name = $("#fTitle").value.trim();
        if (!name) return "Give the folder a name.";
        f.name = name; toast("Folder renamed");
      },
    });
  });
  $$("#folderView [data-add]").forEach((b) => b.addEventListener("click", () => startAdd(b.dataset.add)));
  $("#folderFileInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    handleFileUpload(file);
  });
  $("#itemCancel").addEventListener("click", () => { if (!goBack()) closeItemModal(); });
  $("#viewerClose").addEventListener("click", () => { if (!goBack()) closeViewer(); });
  $("#viewerPin").addEventListener("click", () => {
    const item = vault.items.find((i) => i.id === viewingItemId);
    if (!item) return;
    item.pinned = !item.pinned; saveVault();
    $("#viewerPin").textContent = item.pinned ? "Unpin" : "Pin";
  const inTrash = !!item.deletedAt;
  $("#viewerPin").classList.toggle("hidden", inTrash);
  $("#viewerEdit").classList.toggle("hidden", inTrash);
  $("#viewerDelete").classList.toggle("hidden", inTrash);
  $("#viewerRestore").classList.toggle("hidden", !inTrash);
  $("#viewerPurge").classList.toggle("hidden", !inTrash);
    renderVault(); toast(item.pinned ? "Pinned" : "Unpinned");
  });
  $("#viewerEdit").addEventListener("click", () => {
    const item = vault.items.find((i) => i.id === viewingItemId);
    if (!item) return;
    closeViewer(); startEdit(item);
  });
  const confirmAction = (msg) => { try { return window.confirm(msg); } catch { return true; } };
  $("#viewerDelete").addEventListener("click", async () => {
    const item = vault.items.find((i) => i.id === viewingItemId);
    if (!item || !confirmAction("Move this to Trash? It will auto-delete after 30 days.")) return;
    softDeleteItem(item);
    await saveVault();
    toast("Moved to Trash");
    if (!goBack()) { closeViewer(); renderVault(); }
  });
  $("#viewerRestore").addEventListener("click", async () => {
    const item = vault.items.find((i) => i.id === viewingItemId);
    if (!item) return;
    restoreItem(item);
    await saveVault();
    toast("Restored");
    if (!goBack()) { closeViewer(); renderVault(); }
  });
  $("#viewerPurge").addEventListener("click", async () => {
    const item = vault.items.find((i) => i.id === viewingItemId);
    if (!item || !confirmAction("Delete permanently? This cannot be undone.")) return;
    try { await purgeItem(item); } catch { toast("Could not delete from cloud — item kept in Trash, try again online"); return; }
    await saveVault();
    toast("Deleted permanently");
    if (!goBack()) { closeViewer(); renderVault(); }
  });
  $("#itemDelete").addEventListener("click", async () => {
    const item = vault.items.find((i) => i.id === editingItemId);
    if (!item || !confirmAction("Move this to Trash? It will auto-delete after 30 days.")) return;
    softDeleteItem(item);
    $("#itemModal").classList.add("hidden");
    await saveVault();
    toast("Moved to Trash");
    // Pop modal + viewer levels back to the folder.
    if (histStack.length > 2 && histStack[histStack.length - 2].level === "viewer") {
      suppressPop = true; setTimeout(() => { suppressPop = false; }, 300);
      histStack = histStack.slice(0, -2);
      histIndex = histStack.length - 1;
      history.go(-2);
      renderVault();
    } else if (!goBack()) renderVault();
  });
  const bulkRestore = async (items) => {
    if (!items.length) { toast("Nothing selected"); return; }
    items.forEach(restoreItem);
    await saveVault(); renderVault();
    toast(`Restored ${items.length} item${items.length === 1 ? "" : "s"}`);
  };
  const bulkPurge = async (items, label) => {
    if (!items.length) { toast("Nothing selected"); return; }
    if (!confirmAction(`${label} ${items.length} item${items.length === 1 ? "" : "s"} permanently? This cannot be undone.`)) return;
    let failed = 0;
    for (const item of [...items]) { try { await purgeItem(item); } catch { failed++; } }
    await saveVault(); renderVault();
    toast(failed ? `${failed} item(s) could not be deleted from cloud — kept in Trash` : "Deleted permanently");
  };
  $("#trashRestoreSel").addEventListener("click", () => bulkRestore(trashItems().filter((i) => trashSelected.has(i.id))));
  $("#trashRestoreAll").addEventListener("click", () => bulkRestore(trashItems()));
  $("#trashDeleteSel").addEventListener("click", () => bulkPurge(trashItems().filter((i) => trashSelected.has(i.id)), "Delete"));
  $("#trashEmpty").addEventListener("click", () => bulkPurge(trashItems(), "Empty trash — delete"));
  $("#viewerDownload").addEventListener("click", () => {
    const item = vault.items.find((i) => i.id === viewingItemId);
    if (item) downloadItem(item);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !goBack()) { closeViewer(); closeKeyModal(); } });
}

/* ================= Boot ================= */
document.addEventListener("DOMContentLoaded", () => {
  if (window.__a4Booted) return;
  window.__a4Booted = true;
  initHistory();
  initBlog();
  initTitleTrigger();
  initKeyModal();
  initVault();
});
