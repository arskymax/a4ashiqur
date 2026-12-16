// Build script for a4ashiqur.
// Copies src/ -> dist/ and injects the public Supabase configuration
// from the environment into the built app.js. No secret unlock key is
// ever injected: the built site contains nothing that can open the
// private area. dist/ is gitignored; on Vercel the values come from
// the project's Environment Variables at build time.
//
//   VITE_SUPABASE_URL=<url> VITE_SUPABASE_ANON_KEY=<publishable key> npm run build
//
// If the Supabase values are not set, private data stays in encrypted
// browser storage on that device only, and the UI says so.
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, "src");
const distDir = join(root, "dist");

const supabaseUrl = process.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || "";
if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("[build] WARNING: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set. Cloud sync will be off (local-only mode).");
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });
cpSync(srcDir, distDir, { recursive: true });

const appPath = join(distDir, "app.js");
let app = readFileSync(appPath, "utf8");
for (const [placeholder, value] of [
  ['"__SUPABASE_URL__"', supabaseUrl],
  ['"__SUPABASE_ANON_KEY__"', supabaseAnonKey],
]) {
  if (!app.includes(placeholder)) throw new Error(`[build] placeholder ${placeholder} not found in src/app.js`);
  app = app.replaceAll(placeholder, JSON.stringify(value));
}
writeFileSync(appPath, app);

const check = readFileSync(appPath, "utf8");
for (const p of ["__SUPABASE_URL__", "__SUPABASE_ANON_KEY__"]) {
  if (check.includes(p)) throw new Error(`[build] forbidden string ${p} present in dist/app.js`);
}

console.log(`[build] OK — dist/ written (${existsSync(join(distDir, "index.html")) ? "index.html present" : "MISSING index.html!"})`);
console.log("[build] no unlock key injected (by design)");
console.log(`[build] Cloud (Supabase) configured: ${supabaseUrl && supabaseAnonKey ? "yes" : "NO (local-only mode)"}`);
