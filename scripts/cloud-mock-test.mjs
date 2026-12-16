// Verification tool: proves the a4ashiqur cloud layer works end-to-end
// against a mock Supabase (REST + Storage) server.
// Run: node scripts/cloud-mock-test.mjs (throwaway key inside)
// (builds the project with VITE_SUPABASE_URL=http://127.0.0.1:<port>)
// This is NOT run by `npm test` — it is a manual verification aid.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const testKey = "mock-cloud-test-key";
let failCount = 0;
function fail(m) { console.error("[mock] FAIL: " + m); failCount++; }
function ok(m) { console.log("[mock] ok: " + m); }

// ---- Mock Supabase (in-memory) ----
const store = { row: null, files: new Map() };
const server = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  if (u.pathname === "/rest/v1/oxomic_vault") {
    if (req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(store.row ? [store.row] : []));
      return;
    }
    if (req.method === "POST") {
      const row = JSON.parse(body.toString());
      store.row = { id: row.id, salt: row.salt, ciphertext: row.ciphertext };
      res.statusCode = 201;
      res.end(JSON.stringify(store.row));
      return;
    }
  }
  if (u.pathname.startsWith("/storage/v1/object/vault-files/")) {
    const path = decodeURIComponent(u.pathname.slice("/storage/v1/object/vault-files/".length));
    if (req.method === "POST") { store.files.set(path, body); res.statusCode = 200; res.end(JSON.stringify({ Key: path })); return; }
    if (req.method === "GET") {
      if (!store.files.has(path)) { res.statusCode = 404; res.end("not found"); return; }
      res.statusCode = 200; res.end(store.files.get(path)); return;
    }
    if (req.method === "DELETE") { store.files.delete(path); res.statusCode = 200; res.end("{}"); return; }
  }
  res.statusCode = 404; res.end("no route");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
console.log(`[mock] mock Supabase listening on ${base}`);

// ---- Build the site pointed at the mock ----
execSync(`VITE_SUPABASE_URL=${base} VITE_SUPABASE_ANON_KEY=test-anon-key npm run build`, { cwd: root, stdio: "pipe" });
ok("build with mock Supabase config succeeded");
const appJs = readFileSync(join(dist, "app.js"), "utf8");
if (appJs.includes("__SUPABASE_URL__") || appJs.includes("__SUPABASE_ANON_KEY__")) fail("supabase placeholders leaked into dist/app.js");
if (!appJs.includes(base)) fail("built app.js does not contain the mock Supabase URL");
if (appJs.includes(testKey) || /DIVINE/.test(appJs)) fail("unlock key baked into built app.js");

// ---- Unit: cloud.js + crypto.js round-trip over real fetch ----
const sandbox = {
  window: {}, crypto: webcrypto, fetch: globalThis.fetch,
  btoa: (s) => Buffer.from(s, "latin1").toString("base64"),
  atob: (s) => Buffer.from(s, "base64").toString("latin1"),
  TextEncoder, TextDecoder,
};
vm.createContext(sandbox);
for (const f of ["crypto.js", "cloud.js"]) vm.runInContext(readFileSync(join(dist, f), "utf8"), sandbox);
const C = sandbox.window.A4Crypto, Cloud = sandbox.window.A4Cloud;

const salt = C.b64encode(C.randomBytes(16));
const key = await C.deriveKey(testKey, C.b64decode(salt));
const vaultData = { folders: [{ id: "f1", name: "Notes" }], items: [{ id: "i1", type: "note", title: "secret note", body: "my private words" }] };
const envelope = await C.encryptJson(testKey, salt, vaultData);
await Cloud.saveVaultRow(base, "test-anon-key", salt, envelope);
const row = await Cloud.fetchVaultRow(base, "test-anon-key");
if (!row || row.ciphertext !== envelope) fail("vault row round-trip mismatch");
if (row.ciphertext.includes("secret note") || row.ciphertext.includes("my private words")) fail("PLAINTEXT LEAKED in vault row");
ok("vault row round-trip via mock REST (ciphertext only, no plaintext)");
const back = await C.decryptJson(testKey, row.ciphertext);
if (JSON.stringify(back.value) !== JSON.stringify(vaultData)) fail("vault decrypt mismatch");
ok("vault row decrypts back exactly");

const fileBytes = new TextEncoder().encode("TOP SECRET file contents");
const encFile = await C.encryptFileBytes(key, fileBytes);
await Cloud.uploadFile(base, "test-anon-key", "files/abc123", C.b64decode(encFile.ct), "application/octet-stream");
const stored = store.files.get("files/abc123");
if (!stored || stored.toString("latin1").includes("TOP SECRET")) fail("PLAINTEXT LEAKED in stored file blob");
const dl = await Cloud.downloadFile(base, "test-anon-key", "files/abc123");
const decFile = await C.decryptFileBytes(key, encFile.iv, C.b64encode(new Uint8Array(dl)));
if (Buffer.compare(Buffer.from(decFile), Buffer.from(fileBytes)) !== 0) fail("file round-trip mismatch");
ok("file blob round-trip via mock Storage (ciphertext only, no plaintext)");

// ---- UI: full flow in jsdom against the mock ----
async function bootDom() {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const dom = new JSDOM(html, { url: "https://a4ashiqur.vercel.app/", runScripts: "dangerously", pretendToBeVisual: true });
  const { window } = dom;
  window.scrollTo = () => {};
  window.fetch = globalThis.fetch;
  window.confirm = () => true; // jsdom has no fetch; give it Node's
  // jsdom has no WebCrypto subtle (its window.crypto is a getter-only
  // property), so define Node's webcrypto on the window. Real browsers
  // have window.crypto.subtle natively — this is test-env only.
  Object.defineProperty(window, "crypto", { value: webcrypto, configurable: true, writable: true });
  for (const src of ["articles.js", "crypto.js", "cloud.js", "app.js"].map((f) => readFileSync(join(dist, f), "utf8"))) {
    const s = window.document.createElement("script");
    s.textContent = src;
    window.document.body.appendChild(s);
  }
  window.document.dispatchEvent(new window.Event("DOMContentLoaded", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 100));
  return { window, doc: window.document };
}
async function unlock(doc, keyVal) {
  const q = (s) => doc.querySelector(s);
  for (let i = 0; i < 5; i++) q("#siteTitle").click();
  q("#keyInput").value = keyVal;
  q("#keySubmit").click();
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 50));
    if (doc.querySelectorAll("#folderGrid .folder-card").length === 6) return true;
    if (!q("#vaultApp").classList.contains("hidden") && q("#keyError") && !q("#keyError").classList.contains("hidden") && q("#keyModal").classList.contains("hidden") === false) return false;
  }
  return doc.querySelectorAll("#folderGrid .folder-card").length === 6;
}

// Existing-format cloud vault (as created by the old build): 10 folders
// incl. Links, with an old-format link item inside the Links folder.
{
  const names = ["Personal Information","Photos","Documents","Notes","Links","Bookmarks","Contacts","Files","Finance","Ideas"];
  const folders = names.map((name,i)=>({id:"f"+i,name}));
  const existing = { folders, items: [
    { id:"old1", folderId:"f4", type:"link", title:"Example site", url:"https://example.com/page", pinned:false, createdAt:1 },
    { id:"old2", folderId:"f3", type:"note", title:"keep me", body:"still here https://example.org/x", pinned:false, createdAt:2 },
    { id:"exp31", folderId:"f3", originalFolderId:"f3", type:"note", title:"expired trash", body:"gone", pinned:false, createdAt:3, deletedAt: Date.now()-31*86400000 },
    { id:"keep29", folderId:"f3", originalFolderId:"f3", type:"note", title:"recent trash", body:"restore me", pinned:false, createdAt:4, deletedAt: Date.now()-29*86400000 },
    { id:"bm1", folderId:"f5", type:"link", title:"Bookmark site", url:"https://bookmark.example.com", pinned:false, createdAt:7 },
    { id:"ct1", folderId:"f6", type:"contact", title:"Rahim", name:"Rahim", phone:"9876543210", email:"rahim@example.com", pinned:false, createdAt:8 },
    { id:"id1", folderId:"f9", type:"note", title:"Big idea", body:"idea body www.example.org/plan", pinned:false, createdAt:9 },
    { id:"fl1", folderId:"f7", type:"file", title:"old file", fileName:"old.pdf", mime:"application/pdf", dataUrl:"data:application/pdf;base64,AA==", pinned:false, createdAt:10 },
    { id:"pi1", folderId:"f0", type:"note", title:"person data", body:"in working file", pinned:false, createdAt:6 },
    { id:"trashfile", folderId:"f3", originalFolderId:"f3", type:"file", title:"trashed file", fileName:"x.bin", mime:"application/octet-stream", storagePath:"files/trashfile", iv:"AAAA", pinned:false, createdAt:5, deletedAt: Date.now()-1000 },
  ]};
  store.files.set("files/trashfile", Buffer.from("ciphertext-blob"));
  const salt2 = C.b64encode(C.randomBytes(16));
  const env2 = await C.encryptJson(testKey, salt2, existing);
  store.row = { id:"vault", salt:salt2, ciphertext:env2 };
}
{
  const { doc } = await bootDom();
  const q = (s) => doc.querySelector(s);
  if (await unlock(doc, "totally-wrong-key")) fail("wrong key opened existing cloud vault");
  ok("wrong key rejected against existing encrypted cloud vault");
  if (!await unlock(doc, testKey)) fail("cloud-mode unlock did not open the vault in jsdom");
  const folderNames = [...doc.querySelectorAll("#folderGrid .folder-card-name")].map(e=>e.textContent);
  if (folderNames.includes("Links")) fail("Links folder still present after migration");
  if (folderNames.length !== 6 || !folderNames.includes("Trash")) fail("expected 5 work folders + Trash (6 total) after migration, got "+folderNames.join(","));
  for (const gone of ["Links","Bookmarks","Contacts","Ideas","Files"]) if (folderNames.includes(gone)) fail(gone+" folder still present");
  ok("Links/Bookmarks/Contacts/Ideas removed, 5 work folders + Trash (6 total) remain");
  {
    const mig = await C.decryptJson(testKey, store.row.ciphertext);
    const notesId = mig.value.folders.find(f=>f.name==="Notes").id;
    for (const id of ["old1","bm1","ct1","id1"]) {
      const it = mig.value.items.find(i=>i.id===id);
      if (!it || it.type!=="note" || it.folderId!==notesId) fail("migration item "+id+" not a note in Notes: "+JSON.stringify(it));
    }
    const ct = mig.value.items.find(i=>i.id==="ct1");
    if (!ct.body.includes("9876543210") || !ct.body.includes("rahim@example.com")) fail("contact details lost in migration");
    const bm = mig.value.items.find(i=>i.id==="bm1");
    if (!bm.body.includes("https://bookmark.example.com")) fail("bookmark URL lost in migration");
    ok("removed-folder items migrated to Notes preserving content");
    const wf = mig.value.folders.find(f=>f.name==="Working File");
    const fl = mig.value.items.find(i=>i.id==="fl1");
    if (!wf || !fl || fl.folderId!==wf.id || fl.type!=="file") fail("Files item not migrated to Working File: "+JSON.stringify(fl));
    if (mig.value.folders.some(f=>f.name==="Files")) fail("Files folder still present");
    ok("Files items migrated to Working File, Files folder removed");
  }
  // migrated link item is now a note in Notes, URL in body, clickable
  const notesCard = [...doc.querySelectorAll("#folderGrid .folder-card")].find(c=>c.querySelector(".folder-card-name").textContent==="Notes");
  notesCard.click();
  await new Promise((r) => setTimeout(r, 50));
  const rows = [...doc.querySelectorAll("#folderItems .item-row")];
  const migrated = rows.find(r=>r.textContent.includes("Example site"));
  if (!migrated) fail("migrated link item not found as note in Notes folder");
  migrated.click();
  await new Promise((r) => setTimeout(r, 50));
  const link = doc.querySelector('#viewerBody a[href="https://example.com/page"]');
  if (!link) fail("migrated note URL is not a clickable link in viewer");
  ok("old link item survives as readable note with clickable URL");
  doc.querySelector("#viewerClose").click();
  doc.querySelector("#folderBack").click();
  await new Promise((r) => setTimeout(r, 50));
  // persisted migration: cloud row now has no link items / Links folder
  const persisted = await C.decryptJson(testKey, store.row.ciphertext);
  if (persisted.value.items.some(i=>i.type==="link")) fail("link items still in persisted vault");
  if (persisted.value.folders.some(f=>f.name==="Links")) fail("Links folder still in persisted vault");
  const mig = persisted.value.items.find(i=>i.id==="old1");
  if (!mig || mig.type!=="note" || !mig.body.includes("https://example.com/page")) fail("persisted migrated note wrong");
  ok("migration persisted to cloud row (note with URL, no Links folder)");
  const mode = (q("#vaultMode") && q("#vaultMode").textContent) || "";
  if (!mode.includes("Cloud sync")) fail(`vault mode badge does not say Cloud sync: "${mode}"`);
  ok(`cloud-mode unlock works, badge: "${mode}"`);
  // Add a note through the UI: open first folder, add note, save.
  doc.querySelector("#folderGrid .folder-card").click();
  await new Promise((r) => setTimeout(r, 50));
  [...doc.querySelectorAll("#folderView [data-add]")].find((b) => b.dataset.add === "note").click();
  doc.querySelector("#fTitle").value = "cloud note title";
  doc.querySelector("#fBody").value = "written on device one";
  doc.querySelector("#itemSave").click();
  // Wait until the mock server has the new row containing the note (encrypted).
  let synced = false;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 50));
    if (store.row) {
      const d = await C.decryptJson(testKey, store.row.ciphertext);
      if (d.value.items.some((it) => it.title === "cloud note title")) { synced = true; break; }
    }
  }
  if (!synced) fail("note added in UI did not reach the cloud row");
  ok("note added in the UI synced to the cloud row (encrypted)");
  if (store.row.ciphertext.includes("cloud note title")) fail("PLAINTEXT LEAKED: note title in cloud row");
  ok("cloud row contains no plaintext of the note");
}
// Fresh page load = "another device": the note must be there after unlock.
{
  const { doc } = await bootDom();
  if (!await unlock(doc, testKey)) fail("second-device unlock did not open the vault");
  const titles = [...doc.querySelectorAll("#folderGrid .folder-card")].map((f) => f.textContent);
  // Open the folder and look for the note row.
  doc.querySelector("#folderGrid .folder-card").click();
  await new Promise((r) => setTimeout(r, 100));
  const rows = [...doc.querySelectorAll("#folderItems .item-row")].map((el) => el.textContent);
  if (!rows.some((t) => t.includes("cloud note title"))) fail("note from device one NOT visible on device two: " + JSON.stringify(rows));
  ok("second-device unlock shows the note added on device one — cross-device sync works");
}

// Trash: auto-purge 31d, keep 29d, restore-selected, empty-trash blob
// removal, soft-delete via viewer, restore-all.
{
  const { window, doc } = await bootDom();
  const q = (s) => doc.querySelector(s);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!await unlock(doc, testKey)) fail("trash-test unlock failed");
  const persisted0 = await C.decryptJson(testKey, store.row.ciphertext);
  if (persisted0.value.items.some(i=>i.id==="exp31")) fail("31-day trash item was not auto-purged on open");
  if (!persisted0.value.items.some(i=>i.id==="keep29")) fail("29-day trash item was wrongly purged");
  ok("auto-purge: 31-day trash item gone, 29-day item kept");
  const openTrash = async () => {
    const card = [...doc.querySelectorAll("#folderGrid .folder-card")].find(c=>c.querySelector(".folder-card-name").textContent==="Trash");
    if (!card) fail("Trash folder card missing");
    card.click(); await wait(80);
  };
  await openTrash();
  let rows = [...doc.querySelectorAll("#folderItems .item-row")];
  if (rows.length !== 2) fail("expected 2 trash items, got "+rows.length+": "+rows.map(r=>r.textContent).join("|"));
  if (!rows.some(r=>r.textContent.includes("auto-deletes in"))) fail("trash rows do not show days left");
  ok("Trash shows items with days-left");
  // restore selected (keep29)
  const check = doc.querySelector('[data-select="keep29"]');
  check.checked = true; check.dispatchEvent(new window.Event("change", { bubbles: true }));
  q("#trashRestoreSel").click(); await wait(300);
  rows = [...doc.querySelectorAll("#folderItems .item-row")];
  if (rows.length !== 1 || rows[0].textContent.includes("recent trash")) fail("restore-selected did not remove keep29 from Trash");
  ok("restore selected works");
  // empty trash removes storage blob
  if (!store.files.has("files/trashfile")) fail("trash file blob missing before empty");
  q("#trashEmpty").click(); await wait(400);
  rows = [...doc.querySelectorAll("#folderItems .item-row")];
  if (rows.length !== 0) fail("empty trash left items behind");
  if (store.files.has("files/trashfile")) fail("empty trash did not delete storage blob");
  ok("empty trash permanently deletes items incl. storage blob");
  // soft-delete an active note via viewer, then restore all
  window.history.back(); await wait(250); // trash -> vault home
  const notesCard = [...doc.querySelectorAll("#folderGrid .folder-card")].find(c=>c.querySelector(".folder-card-name").textContent==="Notes");
  notesCard.click(); await wait(80);
  const row = [...doc.querySelectorAll("#folderItems .item-row")].find(r=>r.textContent.includes("recent trash"));
  if (!row) fail("restored note not back in Notes folder");
  row.click(); await wait(120);
  if (q("#viewerDelete").classList.contains("hidden")) fail("Delete button missing in viewer");
  q("#viewerDelete").click(); await wait(400);
  if ([...doc.querySelectorAll("#folderItems .item-row")].some(r=>r.textContent.includes("recent trash"))) fail("soft-deleted note still in folder");
  ok("delete via viewer moves note to Trash, gone from folder");
  window.history.back(); await wait(250); // folder -> vault home
  await openTrash();
  q("#trashRestoreAll").click(); await wait(300);
  if ([...doc.querySelectorAll("#folderItems .item-row")].length !== 0) fail("restore-all left items in Trash");
  window.history.back(); await wait(250);
  [...doc.querySelectorAll("#folderGrid .folder-card")].find(c=>c.querySelector(".folder-card-name").textContent==="Notes").click();
  await wait(80);
  if (![...doc.querySelectorAll("#folderItems .item-row")].some(r=>r.textContent.includes("recent trash"))) fail("restore-all did not return note to Notes");
  ok("restore all returns items to original folder");
}

// Subfolders: Working File rename, nested folders, search, trash restore
{
  const { window, doc } = await bootDom();
  const q = (s) => doc.querySelector(s);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!await unlock(doc, testKey)) fail("subfolder-test unlock failed");
  const cardNames = [...doc.querySelectorAll("#folderGrid .folder-card-name")].map(e=>e.textContent);
  if (!cardNames.includes("Working File") || cardNames.includes("Personal Information")) fail("Personal Information not renamed to Working File: "+cardNames.join(","));
  ok("Personal Information renamed to Working File");
  const openCard = async (name) => {
    const c=[...doc.querySelectorAll("#folderGrid .folder-card")].find(x=>x.querySelector(".folder-card-name").textContent===name);
    c.click(); await wait(80);
  };
  await openCard("Working File");
  if (![...doc.querySelectorAll("#folderItems .item-row")].some(r=>r.textContent.includes("person data"))) fail("existing item lost in Working File rename");
  ok("existing items intact in Working File");
  // create subfolder Person A
  q("#newSubfolder").click(); await wait(50);
  q("#fTitle").value="Person A"; q("#itemSave").click(); await wait(300);
  const sub=[...doc.querySelectorAll(".subfolder-row")].find(r=>r.textContent.includes("Person A"));
  if(!sub) fail("subfolder Person A not created/listed");
  sub.click(); await wait(80);
  if(!q("#folderName").textContent.includes("Working File > Person A")) fail("breadcrumb wrong: "+q("#folderName").textContent);
  ok("subfolder created, breadcrumb Working File > Person A");
  // add note inside subfolder
  [...doc.querySelectorAll("#folderView [data-add]")].find(b=>b.dataset.add==="note").click(); await wait(50);
  q("#fTitle").value="nested note"; q("#fBody").value="deep data"; q("#itemSave").click(); await wait(300);
  if(![...doc.querySelectorAll("#folderItems .item-row")].some(r=>r.textContent.includes("nested note"))) fail("note not added in subfolder");
  // sub-subfolder
  q("#newSubfolder").click(); await wait(50);
  q("#fTitle").value="Docs"; q("#itemSave").click(); await wait(300);
  const sub2=[...doc.querySelectorAll(".subfolder-row")].find(r=>r.textContent.includes("Docs"));
  if(!sub2) fail("sub-subfolder not created");
  sub2.click(); await wait(80);
  if(!q("#folderName").textContent.includes("Person A > Docs")) fail("nested breadcrumb wrong: "+q("#folderName").textContent);
  ok("nested sub-subfolder works");
  window.history.back(); await wait(250); // Docs -> Person A
  if(!q("#folderName").textContent.endsWith("Person A")) fail("back from sub-subfolder wrong: "+q("#folderName").textContent+" stack="+JSON.stringify(window.__a4HistStack()));
  window.history.back(); await wait(250); // Person A -> Working File
  if(q("#folderName").textContent!=="Working File") fail("back from subfolder wrong: "+q("#folderName").textContent);
  ok("back stack steps through subfolder levels");
  window.history.back(); await wait(250); // -> vault home
  // search finds nested item
  q("#vaultSearch").value="nested note";
  q("#vaultSearch").dispatchEvent(new window.Event("input",{bubbles:true}));
  await wait(100);
  if(![...doc.querySelectorAll("#vaultResults .item-row")].some(r=>r.textContent.includes("nested note"))) fail("search did not find nested item");
  ok("search finds item inside subfolder");
  q("#vaultSearch").value=""; q("#vaultSearch").dispatchEvent(new window.Event("input",{bubbles:true}));
  await wait(100);
  // trash + restore returns to subfolder
  await openCard("Working File");
  [...doc.querySelectorAll(".subfolder-row")].find(r=>r.textContent.includes("Person A")).click(); await wait(80);
  [...doc.querySelectorAll("#folderItems .item-row")].find(r=>r.textContent.includes("nested note")).click(); await wait(120);
  q("#viewerDelete").click(); await wait(400);
  window.history.back(); await wait(250);
  const trashCard=[...doc.querySelectorAll("#folderGrid .folder-card")].find(c=>c.querySelector(".folder-card-name").textContent==="Trash");
  trashCard.click(); await wait(80);
  q("#trashRestoreAll").click(); await wait(300);
  window.history.back(); await wait(250);
  await openCard("Working File");
  [...doc.querySelectorAll(".subfolder-row")].find(r=>r.textContent.includes("Person A")).click(); await wait(80);
  if(![...doc.querySelectorAll("#folderItems .item-row")].some(r=>r.textContent.includes("nested note"))) fail("restore did not return item to its subfolder");
  ok("trash restore returns item to same subfolder");
}

server.close();
if (failCount) { console.error(`[mock] ${failCount} FAILURES`); process.exit(1); }
console.log("[mock] ALL MOCK-CLOUD CHECKS PASSED");
