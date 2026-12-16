// Smoke test for the a4ashiqur build (dist/).
// Loads the built page in jsdom (scripts evaluated manually so no network
// is needed), checks the blog renders, the 5-click trigger opens the key
// panel, a wrong key is rejected, and the correct key opens the vault.
// No key is baked into the build: unlock is validated by decryption.
// Uses a throwaway test key — the real key is never written here.
//
// Cloud honesty: when the build has no Supabase config (the usual local
// run), the test must report "cloud not configured" and check the vault
// says "Local-only mode" — it never fakes a cloud test. The encryption
// helpers are round-trip tested separately in Node (below).
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { JSDOM, VirtualConsole } from "jsdom";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const testKey = process.env.SMOKE_KEY || "smoke-test-key";

function fail(msg) { console.error(`[smoke] FAIL: ${msg}`); process.exit(1); }
function ok(msg) { console.log(`[smoke] ok: ${msg}`); }

for (const f of ["index.html", "app.js", "articles.js", "styles.css", "crypto.js", "cloud.js"]) {
  if (!existsSync(join(dist, f))) fail(`dist/${f} missing — did you run the build?`);
}

// Cloud configuration state of THIS build (from the injected placeholders).
const cloudConfigured = !readFileSync(join(dist, "app.js"), "utf8").includes('const SUPABASE_URL = "";');
if (cloudConfigured) {
  console.log("[smoke] note: build has Supabase config — cloud paths are live, not tested here");
} else {
  console.log("[smoke] cloud not configured — running local-only checks (no cloud test faked)");
}
const html = readFileSync(join(dist, "index.html"), "utf8");
const appJs = readFileSync(join(dist, "app.js"), "utf8");
if (/DIVINE|__[A-Z_]+__/.test(appJs)) fail("key placeholder/name leaked into dist/app.js");
if (appJs.includes(testKey)) fail("test key is baked into dist/app.js — unlock key must never ship");
ok("no unlock key baked into dist/app.js (validated by decryption only)");

// Capture any page/script error — the final build must run with zero console errors.
const pageErrors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => pageErrors.push(String((e && e.message) || e)));
vc.on("error", (...a) => pageErrors.push(a.map(String).join(" ")));
const dom = new JSDOM(html, { url: "https://a4ashiqur.vercel.app/", runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc });
const { window } = dom;
const doc = window.document;
window.scrollTo = () => {}; // jsdom does not implement scrolling
// jsdom has no WebCrypto subtle; real browsers do. Test-env only.
Object.defineProperty(window, "crypto", { value: webcrypto, configurable: true, writable: true });
// Mock the live-news API: two items, one with markup that must be escaped.
window.fetch = async (url) => {
  if (String(url).includes("/api/news")) {
    return { ok: true, json: async () => ({ ok: true, items: [
      { title: "Gold <b>jumps</b> on dollar dip", summary: "XAUUSD climbed & held gains.", link: "https://example.com/gold", source: "FXStreet", category: "Forex", image: "", publishedAt: new Date().toISOString() },
      { title: "Bitcoin steadies", summary: "Crypto majors flat.", link: "https://example.com/btc", source: "CoinDesk", category: "Crypto", image: "https://example.com/btc.jpg", publishedAt: new Date().toISOString() },
    ] }) };
  }
  throw new Error("unexpected fetch " + url);
};
for (const src of [readFileSync(join(dist, "articles.js"), "utf8"), readFileSync(join(dist, "crypto.js"), "utf8"), readFileSync(join(dist, "cloud.js"), "utf8"), appJs]) {
  const s = doc.createElement("script");
  s.textContent = src;
  doc.body.appendChild(s);
}
doc.dispatchEvent(new window.Event("DOMContentLoaded", { bubbles: true }));
await new Promise((r) => setTimeout(r, 100));
const q = (s) => doc.querySelector(s);

if (!q("#siteTitle") || q("#siteTitle").textContent.trim() !== "A4ASHIQUR") fail("site title is not A4ASHIQUR");
if (!q("#siteTitle .brand-mark")) fail("logo mark missing from header");
if (doc.querySelector('[data-add="link"]')) fail("Link add option still present");
if (doc.querySelector('[data-filter="link"]')) fail("Links filter still present");
const keyField = q("#keyInput");
if (!keyField || keyField.type === "password") fail("key field is a password field (save-password popup risk)");
if (keyField.getAttribute("autocomplete") !== "off") fail("key field autocomplete not off");
if (keyField.closest("form")) fail("key field inside a form");
if (/password|key/i.test(keyField.getAttribute("name") || "")) fail("key field name hints password");
ok("key entry is comment-style text field, no form, autocomplete off");
if (q("#keyModalTitle").textContent.trim() !== "Enter Divine Key") fail("key panel heading is not 'Enter Divine Key'");
if (!q(".key-panel .key-sub") || q(".key-panel .key-sub").textContent.trim() !== "Access the vault") fail("key panel subline is not 'Access the vault'");
if (keyField.getAttribute("placeholder")) fail("key field still has a placeholder");
if (q("#keySubmit").textContent.trim() !== "Access" || q("#keyCancel").textContent.trim() !== "Cancel") fail("key panel buttons are not Access/Cancel");
if (q(".key-panel .key-card-brand") || q("#keyModal .key-panel img")) fail("brand name/logo still on the key card");
if (q("#keyModal .key-panel").textContent.includes("A4ASHIQUR")) fail("brand name text still on the key card");
ok("key panel card wording: one-line heading, 'Access the vault', empty input, Access/Cancel, no brand mark");
if (!doc.querySelectorAll("#categoryChips .chip").length) fail("category chips did not render");
if (!doc.querySelectorAll("#view .card").length) fail("no article cards rendered");
ok(`blog renders (${doc.querySelectorAll("#view .card").length} article cards, ${doc.querySelectorAll("#categoryChips .chip").length} category chips)`);

// Live news: mocked /api/news items replace static articles, escaped,
// with source attribution and a read-full-story link.
await new Promise((r) => setTimeout(r, 150));
const chipNames = [...doc.querySelectorAll("#categoryChips .chip")].map((c) => c.textContent.trim());
if (!chipNames.includes("Forex")) fail(`Forex chip missing: ${chipNames.join(",")}`);
const liveCards = [...doc.querySelectorAll("#view .card")];
if (liveCards.length < 2) fail(`expected live news cards, got ${liveCards.length}`);
const sectionTitles = [...doc.querySelectorAll("#view .section-title")].map((t) => t.textContent.trim());
for (const s of ["Latest news", "Forex", "Gold", "Crypto"]) {
  if (!sectionTitles.includes(s)) fail(`home section "${s}" missing: ${sectionTitles.join(",")}`);
}
if (!doc.querySelector("#view .hero .card")) fail("top-story hero missing");
if (!doc.querySelector("#view .stream-row")) fail("latest-news stream missing");
ok(`professional home: top story + latest stream + sections (${sectionTitles.join(", ")})`);
if (!doc.querySelector("#view").textContent.includes("via FXStreet")) fail("live card source attribution missing");
if (doc.querySelector("#view .card-title b")) fail("live headline markup was not escaped");
if (!doc.querySelector("#view .live-badge")) fail("live badge missing on home");
liveCards[0].click();
await new Promise((r) => setTimeout(r, 50));
const readFull = doc.querySelector("#view .read-full");
if (!readFull) fail("read-full-story link missing on live article");
if (readFull.getAttribute("href") !== "https://example.com/gold") fail("read-full link does not point to source");
if (!readFull.textContent.includes("FXStreet")) fail("read-full link does not name the source");
if (readFull.getAttribute("rel") !== "noopener noreferrer") fail("read-full link rel not safe");
ok("live news renders escaped with attribution; article links out to the source");
// Addressable URLs + share buttons
if (!/^\/news\/forex\/gold-jumps-on-dollar-dip-[a-z0-9]{6}$/.test(window.location.pathname)) fail(`article URL not addressable: ${window.location.pathname}`);
if (!doc.querySelector("#view .byline") || !doc.querySelector("#view .byline").textContent.includes("FXStreet")) fail("article byline does not name the source");
if (!doc.querySelector("#view .breadcrumb") || !doc.querySelector("#view .breadcrumb").textContent.includes("News")) fail("article breadcrumb missing");
const shareBtn = doc.querySelector("#view .article-full .share-btn");
if (!shareBtn) fail("share button missing on article page");
if (!shareBtn.dataset.shareUrl.startsWith("https://a4ashiqur.vercel.app/news/forex/")) fail(`share URL is not the site article URL: ${shareBtn.dataset.shareUrl}`);
if (shareBtn.dataset.shareUrl.includes("example.com")) fail("share URL points at the source, not the site");
shareBtn.click();
await new Promise((r) => setTimeout(r, 50));
const shareMenu = doc.querySelector("#view .article-full .share-menu:not(.hidden)");
if (!shareMenu) fail("share fallback menu did not open (no Web Share API in jsdom)");
for (const label of ["WhatsApp", "Telegram", "X", "Facebook", "Copy link"]) {
  if (!shareMenu.textContent.includes(label)) fail(`share menu missing ${label}`);
}
if (![...shareMenu.querySelectorAll("a")].every((a) => decodeURIComponent(a.getAttribute("href")).includes("a4ashiqur.vercel.app/news/"))) fail("share menu links do not carry the article URL");
ok(`addressable article URL + byline/breadcrumb + share menu (${window.location.pathname})`);
// back -> home, forward -> article again
window.history.back();
await new Promise((r) => setTimeout(r, 150));
if (window.location.pathname !== "/") fail(`back from article did not return to / (at ${window.location.pathname})`);
window.history.forward();
await new Promise((r) => setTimeout(r, 150));
if (!window.location.pathname.startsWith("/news/forex/")) fail(`forward did not return to article (at ${window.location.pathname})`);
if (!doc.querySelector("#view .article-title")) fail("forward did not re-open the article");
ok("back/forward work with article URLs");
// route parsing
const R = window.__a4Route;
if (R("/forex").view !== "section" || R("/forex").category !== "Forex") fail("route /forex wrong");
if (R("/news/crypto/bitcoin-steadies-abc123").view !== "article") fail("route /news/crypto/<slug> wrong");
if (R("/learn/the-1-rule").view !== "learn-article") fail("route /learn/<slug> wrong");
if (R("/courses/school-of-pipsology-babypips").view !== "course-article") fail("route /courses/<slug> wrong");
if (R("/privacy").view !== "privacy") fail("route /privacy wrong");
if (R("/today").view !== "today") fail("route /today wrong");
if (R("/calendar").view !== "calendar") fail("route /calendar wrong");
if (R("/videos").view !== "videos") fail("route /videos wrong");
if (R("/tools").view !== "tools") fail("route /tools wrong");
if (R("/saved").view !== "saved") fail("route /saved wrong");
if (R("/credits").view !== "credits") fail("route /credits wrong");
if (R("/nope").view !== "notfound") fail("unknown route not handled");
ok("routes parse: sections, news, learn, courses, policy, unknown");
doc.querySelector('[data-nav="home"]').click();
await new Promise((r) => setTimeout(r, 50));
if (doc.querySelectorAll("#view .ad-slot").length < 2) fail("reserved ad slots missing on home");
if ([...doc.querySelectorAll("#view .ad-slot")].some((s) => s.textContent.trim())) fail("ad slot contains fake ad content");
doc.querySelector('[data-nav="learn"]').click();
await new Promise((r) => setTimeout(r, 50));
if (doc.querySelectorAll("#view .learn-card").length < 6) fail("learn topics did not render");
if (!doc.querySelector("#view").textContent.includes("not financial advice")) fail("risk disclaimer missing on Learn");
if (!doc.querySelector("#view .learn-card .share-btn")) fail("share button missing on learn cards");
doc.querySelector("#view .learn-card").click();
await new Promise((r) => setTimeout(r, 50));
if (!doc.querySelector("#view .article-title")) fail("learn article did not open");
if (!window.location.pathname.startsWith("/learn/")) fail(`learn URL not addressable: ${window.location.pathname}`);
if (!doc.querySelector("#view .article-full .share-btn")) fail("share button missing on learn article");
doc.querySelector('[data-nav="courses"]').click();
await new Promise((r) => setTimeout(r, 50));
const courseLinks = [...doc.querySelectorAll("#view .course-card .read-full")];
if (courseLinks.length < 6) fail(`free courses did not render (${courseLinks.length})`);
if (!courseLinks.every((a) => a.getAttribute("href").startsWith("https://"))) fail("course link not https");
if (!doc.querySelector("#view").textContent.includes("BabyPips")) fail("BabyPips course missing");
if (!doc.querySelector("#view .course-card .share-btn")) fail("share button missing on course cards");
doc.querySelector("#view .course-card").click();
await new Promise((r) => setTimeout(r, 50));
if (!window.location.pathname.startsWith("/courses/")) fail(`course URL not addressable: ${window.location.pathname}`);
if (!doc.querySelector("#view .article-full .share-btn")) fail("share button missing on course page");
doc.querySelector('[data-nav="courses"]').click();
await new Promise((r) => setTimeout(r, 50));
for (const page of ["privacy", "terms", "disclaimer", "contact"]) {
  doc.querySelector(`.footer-links [data-page="${page}"]`).click();
  await new Promise((r) => setTimeout(r, 30));
  if (!doc.querySelector("#view .section-title")) fail(`policy page ${page} did not render`);
  if (window.location.pathname !== "/" + page) fail(`policy URL wrong: ${window.location.pathname}`);
}
// Keyword SEO: section FAQ/intro, daily brief, install hint, manifest/feed
doc.querySelector('[data-nav="home"]').click();
await new Promise((r) => setTimeout(r, 50));
[...doc.querySelectorAll("#categoryChips .chip")].find((c) => c.textContent.trim() === "Forex").click();
await new Promise((r) => setTimeout(r, 50));
if (!doc.querySelector("#view").textContent.includes("Forex News Today")) fail("forex section H1/intro missing");
if (!doc.querySelector("#view .faq-item")) fail("section FAQ missing");
if (window.location.pathname !== "/forex") fail(`section URL wrong: ${window.location.pathname}`);
doc.querySelector('[data-nav="today"]').click();
await new Promise((r) => setTimeout(r, 80));
if (!doc.querySelector("#view").textContent.includes("Today's Market Brief")) fail("daily brief did not render");
if (!doc.querySelector("#view .brief-list a")) fail("daily brief headlines missing");
if (window.location.pathname !== "/today") fail(`brief URL wrong: ${window.location.pathname}`);
if (!doc.querySelector("#view .share-btn")) fail("brief share button missing");
doc.querySelector('[data-nav="learn"]').click();
await new Promise((r) => setTimeout(r, 50));
if (doc.querySelectorAll("#view .learn-card").length < 18) fail(`expected 18+ lessons, got ${doc.querySelectorAll("#view .learn-card").length}`);
if (!doc.querySelector("#view .faq-item")) fail("learn FAQ missing");
for (const f of ["manifest.webmanifest", "feed.xml"]) {
  if (!existsSync(join(dist, f))) fail(`dist/${f} missing`);
}
if (!html.includes('rel="manifest"')) fail("manifest link missing from shell");
if (!html.includes('application/rss+xml')) fail("RSS alternate link missing from shell");
doc.querySelector('[data-nav="calendar"]').click();
await new Promise((r) => setTimeout(r, 50));
if (!doc.querySelector("#view").textContent.includes("Economic Calendar")) fail("calendar did not render");
if (!doc.querySelector("#view .cal-item")) fail("calendar events missing");
if (!doc.querySelector("#view").textContent.includes("IST")) fail("calendar IST times missing");
if (window.location.pathname !== "/calendar") fail(`calendar URL wrong: ${window.location.pathname}`);
doc.querySelector('[data-nav="home"]').click();
await new Promise((r) => setTimeout(r, 50));
if (!doc.querySelector("#view .trending")) fail("trending block missing on home");
ok("keyword SEO: section FAQ, daily brief, 18+ lessons, manifest + RSS feed, calendar + trending");
// Photos + videos + daily features
doc.querySelector('[data-nav="home"]').click();
await new Promise((r) => setTimeout(r, 50));
if (doc.querySelector("#view").innerHTML.includes("picsum")) fail("random picsum image still present");
if (!doc.querySelector("#view .countdown")) fail("next-event countdown missing on home");
if (!doc.querySelector("#view .session-strip")) fail("session clock missing on home");
if (!doc.querySelector("#view .daily-card")) fail("daily word/quiz missing on home");
if (!doc.querySelector("#view .video-facade")) fail("video strip missing on home");
const quizOpt = doc.querySelector("#view .quiz-opt");
quizOpt.click();
await new Promise((r) => setTimeout(r, 30));
if (!doc.querySelector("#view .quiz-opt.correct")) fail("quiz answer feedback missing");
doc.querySelector('[data-nav="videos"]').click();
await new Promise((r) => setTimeout(r, 50));
if (window.location.pathname !== "/videos") fail(`videos URL wrong: ${window.location.pathname}`);
if (doc.querySelectorAll("#view .video-card").length < 10) fail(`expected 10+ video lessons, got ${doc.querySelectorAll("#view .video-card").length}`);
if (!doc.querySelector("#view").textContent.includes("Rayner Teo")) fail("video channel credit missing");
doc.querySelector("#view .video-facade").click();
await new Promise((r) => setTimeout(r, 30));
const frame = doc.querySelector("#view .video-embed iframe");
if (!frame || !frame.getAttribute("src").includes("youtube-nocookie.com/embed/")) fail("privacy-enhanced embed did not load on click");
doc.querySelector('[data-nav="tools"]').click();
await new Promise((r) => setTimeout(r, 50));
if (window.location.pathname !== "/tools") fail(`tools URL wrong: ${window.location.pathname}`);
if (!doc.querySelector("#riskOut").textContent.includes("lots")) fail("position size calculator did not compute");
if (!doc.querySelector("#pipOut").textContent.includes("per pip")) fail("pip value calculator did not compute");
doc.querySelector('[data-nav="learn"]').click();
await new Promise((r) => setTimeout(r, 50));
if (!doc.querySelector("#view .learn-card img.card-img")) fail("learn card cover photo missing");
const bm = doc.querySelector("#view .learn-card .bookmark-btn");
bm.click();
await new Promise((r) => setTimeout(r, 30));
if (window.location.pathname !== "/learn") fail("bookmark click navigated away from learn");
doc.querySelector('.footer-links [data-page="saved"]').click();
await new Promise((r) => setTimeout(r, 50));
if (window.location.pathname !== "/saved") fail(`saved URL wrong: ${window.location.pathname}`);
if (!doc.querySelector("#view .saved-list li")) fail("saved lesson not listed");
doc.querySelector('.footer-links [data-page="credits"]').click();
await new Promise((r) => setTimeout(r, 50));
if (!doc.querySelector("#view").textContent.includes("Unsplash License")) fail("credits page missing licence note");
ok("photos (no random images), video embeds on click, countdown, sessions, daily quiz, calculators, saved bookmarks, credits");
ok("learn topics, free courses, policy pages and collapsed ad slots render");
doc.querySelector('[data-nav="home"]').click();
await new Promise((r) => setTimeout(r, 50));

// 2 clicks must NOT open the panel
q("#siteTitle").click(); q("#siteTitle").click();
if (!q("#keyModal").classList.contains("hidden")) fail("key panel opened after only 2 clicks");
ok("2 clicks do not open the key panel");

// 5 quick clicks open the panel
for (let i = 0; i < 5; i++) q("#siteTitle").click();
if (q("#keyModal").classList.contains("hidden")) fail("key panel did not open after 5 quick clicks");
ok("5 quick clicks open the vault key panel");

// First unlock on a fresh device sets up the encrypted vault with the
// entered key; after that, only that key decrypts it.
async function tryUnlock(keyVal) {
  for (let i = 0; i < 5; i++) q("#siteTitle").click();
  q("#keyInput").value = keyVal;
  q("#keySubmit").click();
  for (let i = 0; i < 80; i++) {
    await new Promise((r) => setTimeout(r, 50));
    if (doc.querySelectorAll("#folderGrid .folder-card").length) return true;
    if (!q("#keyModal").classList.contains("hidden") && !q("#keyError").classList.contains("hidden")) return false;
  }
  return false;
}
if (!await tryUnlock(testKey)) fail("first setup unlock did not open the vault");
ok("first setup unlock opens the vault (encrypted envelope created)");
q("#vaultLogout").click();
if (!q("#vaultApp").classList.contains("hidden")) fail("vault still visible after logout");

// Wrong key rejected (decryption failure, counted)
if (await tryUnlock("wrong-key")) fail("wrong key opened the vault");
if (!q("#keyError").textContent.includes("Wrong key")) fail("wrong key did not show Wrong key message");
if (!q("#keyAttempts").textContent.includes("1 / 5")) fail("wrong attempt not counted");
ok("wrong key rejected with attempt count");

// Correct key opens the vault again.
if (!await tryUnlock(testKey)) fail("correct key did not reopen the vault");
if (!q("#blogApp").classList.contains("hidden")) fail("blog still visible after vault opened");
const folders = doc.querySelectorAll("#folderGrid .folder-card");
if (folders.length !== 6) fail(`expected 5 work folders + Trash (6 total), found ${folders.length} cards`);
if (![...folders].some((f) => f.querySelector(".folder-card-name").textContent === "Trash")) fail("Trash folder card missing");
if ([...folders].some((f) => f.querySelector(".folder-card-name").textContent === "Links")) fail("Links folder still present");
ok(`vault opens with 5 work folders + Trash (6 total), no Links folder (${[...folders].map((f) => f.querySelector(".folder-card-name").textContent).join(", ")})`);
if (q("#randomTicker")) fail("random ticker still present (must be removed)");
if (![...folders].every((f) => f.querySelector(".album-icon .folder-svg"))) fail("album folder card missing its folder icon");
if ([...folders].some((f) => f.querySelector(".album-preview img, .album-note-preview, [data-thumb]"))) fail("album folder card still shows a content preview");
if (![...folders].every((f) => /^\d+$/.test(f.querySelector(".folder-count").textContent.trim()))) fail("album folder count is not a plain number under the name");
ok("ticker removed; 6 album cards render folder icon (no content preview) + centred name + grey count");
const css = readFileSync(join(dist, "styles.css"), "utf8");
if (!css.includes("backdrop-filter")) fail("liquid-glass backdrop blur missing from styles");
if (/random-ticker|tick-up|tick-down/.test(css)) fail("ticker styles still present");
if (!/#keyModal \.key-panel h2 \{[^}]*text-align: center/.test(css)) fail("key card heading is not centred");
ok("liquid-glass styles present, ticker styles gone, key card heading centred");

// The vault must report its storage mode honestly.
const modeText = (q("#vaultMode") && q("#vaultMode").textContent) || "";
if (cloudConfigured) {
  if (!modeText.includes("Cloud sync")) fail(`cloud build but vault mode badge does not say cloud sync: "${modeText}"`);
  ok(`vault mode badge (cloud build): "${modeText}"`);
} else {
  if (!modeText.includes("Local-only")) fail(`local build but vault mode badge does not say Local-only: "${modeText}"`);
  ok(`vault mode badge (local build): "${modeText}" — cloud correctly reported as not configured`);
}

// ---- End-to-end vault flow (mobile layout behaviour, no glitches) ----
// Folder opens
doc.querySelector("#folderGrid .folder-card").click();
if (q("#folderView").classList.contains("hidden")) fail("folder did not open");
if (!q("#folderName").textContent.trim()) fail("folder view has no name");
ok(`folder opens ("${q("#folderName").textContent.trim()}")`);

// Add a note inside the folder
doc.querySelector('#folderView [data-add="note"]').click();
if (q("#itemModal").classList.contains("hidden")) fail("add-note panel did not open");
q("#fTitle").value = "Test note";
q("#fBody").value = "hello world";
q("#itemSave").click();
if (!q("#itemModal").classList.contains("hidden")) fail("add-note panel did not close after save");
if (!doc.querySelector("#folderItems .item-row")) fail("saved note did not appear in the folder");
ok("note added and listed in the folder");

// Open the note in the full-screen viewer
doc.querySelector("#folderItems .item-row").click();
if (q("#viewer").classList.contains("hidden")) fail("file viewer did not open");
if (!q("#viewerBody").textContent.includes("hello world")) fail("viewer did not show the note text");
ok("full-screen viewer opens the note");

// Edit from the viewer: viewer must close and the edit panel must open
// directly in front (no Back press needed).
q("#viewerEdit").click();
if (!q("#viewer").classList.contains("hidden")) fail("viewer did not close when Edit was clicked");
if (q("#itemModal").classList.contains("hidden")) fail("edit panel did not open from the viewer");
if (q("#itemModalTitle").textContent !== "Edit note") fail(`edit panel title wrong: "${q("#itemModalTitle").textContent}"`);
if (q("#fTitle").value !== "Test note") fail("edit panel did not load the note title");
q("#fTitle").value = "Test note edited";
q("#itemSave").click();
if (!q("#itemModal").classList.contains("hidden")) fail("edit panel did not close after save");
if (!doc.querySelector("#folderItems .item-row").textContent.includes("Test note edited")) fail("edited note title did not appear");
ok("Edit from the viewer switches straight to the edit panel and saves");

// Logout returns to the blog
q("#vaultLogout").click();
if (q("#vaultApp").classList.contains("hidden") === false) fail("vault still visible after logout");
if (q("#blogApp").classList.contains("hidden")) fail("blog did not return after logout");
if (!doc.querySelectorAll("#view .card").length) fail("blog did not render after logout");
ok("logout returns to the blog");


// ---- Back-button stack (History API, one level per press) ----
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(500); // let logout history unwind settle
if (q("#vaultFilters")) fail("vault filter row still present");
// article -> back -> home
doc.querySelector("#view .card").click();
await wait(50);
if (!q(".article-full")) fail("article did not open for back test");
window.history.back();
await wait(150);
if (q(".article-full")) fail("back from article did not return home");
if (!doc.querySelectorAll("#view .card").length) fail("home did not render after article back");
ok("back: article -> home");
// vault: folder -> viewer -> edit, then back step by step
if (!await tryUnlock(testKey)) fail("re-unlock for back test failed");
const folderWithNote = [...doc.querySelectorAll("#folderGrid .folder-card")]
  .find((c) => c.querySelector(".folder-card-name").textContent === "Working File");
folderWithNote.click();
await wait(50);
if (q("#folderView").classList.contains("hidden")) fail("folder did not open for back test");
doc.querySelector("#folderItems .item-row").click();
await wait(100);
if (q("#viewer").classList.contains("hidden")) fail("viewer did not open for back test");
q("#viewerEdit").click();
await wait(50);
if (q("#itemModal").classList.contains("hidden")) fail("edit panel did not open for back test");
window.history.back(); // edit -> viewer
await wait(200);
if (!q("#itemModal").classList.contains("hidden")) fail("back from edit did not close edit panel");
if (q("#viewer").classList.contains("hidden")) fail("back from edit did not return to viewer");
ok("back: edit panel -> viewer");
window.history.back(); // viewer -> folder
await wait(200);
if (!q("#viewer").classList.contains("hidden")) fail("back from viewer did not close viewer");
if (q("#folderView").classList.contains("hidden")) fail("back from viewer did not return to folder");
ok("back: viewer -> folder");
window.history.back(); // folder -> vault home
await wait(200);
if (!q("#folderView").classList.contains("hidden")) fail("back from folder did not return to vault home");
if (q("#vaultApp").classList.contains("hidden")) fail("vault closed too early on folder back");
if (doc.querySelectorAll("#folderGrid .folder-card").length !== 6) fail("vault home folders missing after folder back");
ok("back: folder -> vault home");
window.history.back(); // vault home -> blog, vault locks
await wait(200);
if (!q("#vaultApp").classList.contains("hidden")) fail("back from vault home did not lock/close vault; stack=" + JSON.stringify(window.__a4HistStack()));
if (q("#blogApp").classList.contains("hidden")) fail("blog did not return after vault back");
ok("back: vault home -> public blog (vault locked)");

// Social share links point at the live URL

const socialBtn = [...doc.querySelectorAll(".nav-btn")].find((b) => b.dataset.nav === "social");
socialBtn.click();
const hrefs = [...doc.querySelectorAll(".social-logo")].map((a) => a.getAttribute("href") || "copy-link-button");
if (!hrefs.some((h) => h.includes("a4ashiqur.vercel.app"))) fail("no social share link points at a4ashiqur.vercel.app");
ok(`social share links use a4ashiqur.vercel.app (${hrefs.join(" | ")})`);

// ---- Deep link: fresh load straight onto a shared article URL ----
{
  const slug = "gold-jumps-on-dollar-dip-" + (() => { let h = 5381; const str = "https://example.com/gold"; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0; return h.toString(36).padStart(6, "0").slice(-6); })();
  const dom2 = new JSDOM(html, { url: `https://a4ashiqur.vercel.app/news/forex/${slug}`, runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc });
  const w2 = dom2.window;
  w2.scrollTo = () => {};
  Object.defineProperty(w2, "crypto", { value: webcrypto, configurable: true, writable: true });
  w2.fetch = window.fetch;
  for (const src of [readFileSync(join(dist, "articles.js"), "utf8"), readFileSync(join(dist, "crypto.js"), "utf8"), readFileSync(join(dist, "cloud.js"), "utf8"), appJs]) {
    const el = w2.document.createElement("script"); el.textContent = src; w2.document.body.appendChild(el);
  }
  w2.document.dispatchEvent(new w2.Event("DOMContentLoaded", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 400));
  if (!w2.document.querySelector("#view .article-title")) fail("deep link did not open the story");
  if (!w2.document.querySelector("#view .byline").textContent.includes("FXStreet")) fail("deep-linked story byline missing source");
  if (!w2.document.title.includes("Gold")) fail(`deep-linked document title not updated: ${w2.document.title}`);
  ok("deep link opens the shared story with source byline and updated title");
  // Rolled-off story: graceful moved state, never broken
  const dom3 = new JSDOM(html, { url: "https://a4ashiqur.vercel.app/news/forex/old-story-zzzzzz", runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc });
  const w3 = dom3.window;
  w3.scrollTo = () => {};
  Object.defineProperty(w3, "crypto", { value: webcrypto, configurable: true, writable: true });
  w3.fetch = window.fetch;
  for (const src of [readFileSync(join(dist, "articles.js"), "utf8"), readFileSync(join(dist, "crypto.js"), "utf8"), readFileSync(join(dist, "cloud.js"), "utf8"), appJs]) {
    const el = w3.document.createElement("script"); el.textContent = src; w3.document.body.appendChild(el);
  }
  w3.document.dispatchEvent(new w3.Event("DOMContentLoaded", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 400));
  if (!w3.document.querySelector("#view").textContent.includes("This story has moved")) fail("rolled-off story did not show moved state");
  if (!w3.document.querySelectorAll("#view .stream-row").length) fail("moved state shows no latest news");
  ok("rolled-off story shows graceful moved state with latest news");
}

// ---- Encryption round-trip (Node webcrypto, throwaway password) ----
// The same src/crypto.js that ships in dist/ is evaluated in a sandbox
// with Node's WebCrypto, so the real encrypt/decrypt code is exercised.
const sandbox = {
  window: {},
  crypto: webcrypto,
  btoa: (s) => Buffer.from(s, "latin1").toString("base64"),
  atob: (s) => Buffer.from(s, "base64").toString("latin1"),
  TextEncoder, TextDecoder,
};
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(dist, "crypto.js"), "utf8"), sandbox);
const C = sandbox.window.A4Crypto;
if (!C) fail("crypto helpers did not load");

const sampleVault = { folders: [{ id: "f1", name: "Notes" }], items: [{ id: "i1", type: "note", title: "hello", body: "secret note" }] };
const envelope = await C.encryptJson("throwaway-password", null, sampleVault);
const back = await C.decryptJson("throwaway-password", envelope);
if (JSON.stringify(back.value) !== JSON.stringify(sampleVault)) fail("crypto JSON round-trip mismatch");
ok("encryption round-trip: vault JSON envelope decrypts back exactly");

let wrongFailed = false;
try { await C.decryptJson("wrong-password", envelope); } catch { wrongFailed = true; }
if (!wrongFailed) fail("decryption with the wrong password did not fail");
ok("decryption with the wrong password fails");

const fileKey = await C.deriveKey("throwaway-password", C.b64decode(back.saltB64));
const fileData = new Uint8Array([0, 1, 2, 127, 250, 255]);
const encFile = await C.encryptFileBytes(fileKey, fileData);
const decFile = await C.decryptFileBytes(fileKey, encFile.iv, encFile.ct);
if (Buffer.compare(Buffer.from(decFile), Buffer.from(fileData)) !== 0) fail("file bytes round-trip mismatch");
ok("encryption round-trip: file bytes decrypt back exactly");

if (pageErrors.length) fail(`page/script errors during the run: ${pageErrors.join(" | ")}`);
ok("no page or script errors during the run");

console.log("[smoke] ALL CHECKS PASSED");
