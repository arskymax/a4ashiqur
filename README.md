# a4ashiqur

**a4ashiqur** is an independent news and research site by Ashiqur —
daily news, forex, finance, markets, crypto, business and world stories
in one place.

Read it live: **https://a4ashiqur.vercel.app**

![a4ashiqur logo](brand/a4ashiqur-logo-wide.svg)

## What it is

A fast, mobile-first news site with:

- Live headlines refreshed through the day from public RSS feeds (ForexLive, FXStreet, CNBC, MarketWatch, BBC News, CoinDesk, Cointelegraph) — headline, short summary, source and a link to the full report at the publisher
- Professional news front: top story, latest-news stream, and Forex / Gold / Stock Market / Finance / Crypto / World / Business sections
- Search across live stories, plus category filters (All, Forex, Gold, Stock Market, Finance, Crypto, World, Business)
- Built-in stories as an automatic fallback if the news feeds are unreachable
- Clean article pages that always open from the top, with smooth scrolling
- Learn section: original tips & tricks lessons (basics, risk management, psychology, chart reading, gold, crypto, glossary) with a clear risk disclaimer — education only, no signals
- Free Courses section: curated genuinely-free courses (BabyPips, IG Academy, Binance Academy, Zerodha Varsity and more) linking to the original providers, no affiliate links
- Privacy Policy, Terms, Contact and Disclaimer pages, and reserved ad slots (collapsed until an ad network is connected)
- Addressable URLs like a real news site: stories at `/news/<category>/<slug>`,
  lessons at `/learn/<slug>`, courses at `/courses/<slug>`, sections at
  `/forex`, `/gold`, `/crypto` etc. — shared links open the exact story,
  with a proper social preview card (headline, summary, image)
- Share buttons on every story, lesson and course (native share sheet on
  mobile; WhatsApp / Telegram / X / Facebook / copy-link fallback)
- A dark, app-like layout on mobile and a clean layout on desktop
- Brand assets in [`brand/`](brand/) — logo (SVG + PNG), wide logo and social image

Stories are general news summaries for reading, not financial advice.

## Run locally

```bash
npm install
cp .env.example .env   # fill in the values for your environment
npm run build
npx serve dist   # or any static file server pointed at dist/
```

## Deploy on Vercel

1. Import this repository into Vercel (Framework Preset: **Other**).
2. Build Command: `npm run build` — Output Directory: `dist`
   (already set in `vercel.json`).
3. Add the environment variables from `.env.example`, then deploy.
4. The project name on Vercel is `a4ashiqur`, giving the live URL
   `https://a4ashiqur.vercel.app` — the URL the Social share buttons link to.

## Notes

- Never commit `.env` files or the `dist/` folder (both are gitignored).
- The built site is static: `build.mjs` copies `src/` to `dist/` and injects
  the environment values at build time, so changing any of them needs a
  redeploy.

## Tests

```bash
npm test
```

Tests: `npm test` (smoke — live-news rendering with a mocked API, vault
flow, back-button stack), `node scripts/news-test.mjs` (feed parsing,
dedupe, dead-source handling; add `--live` to check the real feeds) and
`node scripts/cloud-mock-test.mjs` (cloud sync against a mock backend).
