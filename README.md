# a4ashiqur — Forex News Today, Gold & Crypto News, Free Trading Lessons

**a4ashiqur** is an independent trading news and education website by
Ashiqur: daily **forex news, gold (XAUUSD) news, crypto news, stock
market and finance headlines**, plus **free plain-language trading
lessons** and **hand-picked free trading courses** with honest reviews.

🌐 **Live site: https://a4ashiqur.vercel.app**

![a4ashiqur logo](brand/a4ashiqur-logo-wide.svg)

## Read the news

- [Today's Market Brief](https://a4ashiqur.vercel.app/today) — the day's top
  forex, gold, crypto, stock and business headlines on one shareable page
- [Economic calendar](https://a4ashiqur.vercel.app/calendar) — high-impact
  CPI, NFP and central-bank rate decisions in IST, from official schedules
- [Latest news today](https://a4ashiqur.vercel.app/news) — everything, newest first
- Trending now — most-important headlines repeated across publishers, surfaced first
- [Forex news](https://a4ashiqur.vercel.app/forex) — currency pairs, central banks, dollar moves
- [Gold news](https://a4ashiqur.vercel.app/gold) — XAUUSD, rates and safe-haven demand
- [Crypto news](https://a4ashiqur.vercel.app/crypto) — Bitcoin, Ethereum, regulation
- [Stock market](https://a4ashiqur.vercel.app/stock-market) ·
  [Finance](https://a4ashiqur.vercel.app/finance) ·
  [World](https://a4ashiqur.vercel.app/world) ·
  [Business](https://a4ashiqur.vercel.app/business)

Headlines refresh through the day from public RSS feeds (ForexLive,
FXStreet, CNBC, MarketWatch, BBC News, CoinDesk, Cointelegraph). Every
story shows a headline, a short summary, its **source credited by
name**, and a link to the full report on the publisher's website —
no copied full articles. Every story has its own clean URL
(`/news/<category>/<slug>`) and a share button with a proper social
preview card, so shared links open the exact story.

## Learn trading — free

- [Learn: tips, tricks & basics](https://a4ashiqur.vercel.app/learn) —
  19 original beginner lessons: forex trading step by step, what a pip
  is, starting forex in India (legal basics), gold (XAUUSD) for
  beginners, candlestick charts, Indian stock market basics, crypto
  safety, the 1% risk rule, reading forex news, the economic calendar
  (CPI, NFP, rate decisions) and more. Lesson updates are also
  available as an [RSS feed](https://a4ashiqur.vercel.app/feed.xml).
- [Free courses](https://a4ashiqur.vercel.app/courses) — genuinely free
  courses with honest strengths/limits reviews and plain (non-affiliate)
  links to the original providers: BabyPips School of Pipsology,
  IG Academy, Binance Academy, Zerodha Varsity, Investopedia,
  TradingView Education, StockCharts ChartSchool and Khan Academy.
- [Video lessons](https://a4ashiqur.vercel.app/videos) — 13 hand-picked
  free YouTube lessons from established educators (Rayner Teo, Binance
  Academy, Khan Academy, Zerodha Varsity, gold in Hindi and more),
  playable on the site via YouTube's privacy-enhanced embed.
- [Trading calculators](https://a4ashiqur.vercel.app/tools) — free
  position-size and pip-value calculators with formulas shown, plus a
  market-session clock (IST), next-big-event countdown, and a trading
  word + quiz of the day. Save lessons/videos on your device and find
  them under Saved — no account needed.

Photos: publisher photos come from their own RSS feeds and are
credited per story; illustrative photos are real Unsplash stock under
the Unsplash License. See
[Photo & Video Credits](https://a4ashiqur.vercel.app/credits).

**Education only — not financial advice.** Trading forex, gold, crypto
and stocks is risky and most retail traders lose money. Nothing here is
a buy/sell signal or a promise of profit. Practise on a demo account
first and never trade money you cannot afford to lose. See the
[Risk & Education Disclaimer](https://a4ashiqur.vercel.app/disclaimer).

## Features

- Live news aggregation via a Vercel serverless function (`api/news.js`):
  fixed source list, per-feed timeouts, dedupe, newest-first, CDN
  caching, graceful fallback to built-in stories if feeds are down
- Server-injected SEO/social meta per route (`api/page.js`): title,
  description, canonical, Open Graph/Twitter cards and structured data
  for sections, lessons and courses; real 404s for unknown routes
- `sitemap.xml` (46 URLs: daily brief, sections, lessons, courses,
  policy pages), keyword-intent section intros + FAQ blocks with
  `FAQPage` structured data, PWA manifest + bookmark/install hint,
  `robots.txt`, JSON-LD `WebSite`/`Person`/`Organization`/`Article`/
  `Course`/`BreadcrumbList`/`FAQPage`/`CollectionPage`, semantic headings, image alt text,
  internal linking, mobile-first liquid-glass dark design
- Privacy Policy, Terms, Contact and Disclaimer pages; reserved,
  collapsed ad slots ready for a future ad network (no ads yet)
- Brand assets in [`brand/`](brand/) — logo (SVG + PNG), wide logo and
  the 1200×630 social image

## Tech

Vanilla HTML/CSS/JavaScript (no framework), Node build script
(`build.mjs` copies `src/` to `dist/`), Vercel hosting with serverless
functions in `api/`, public RSS feeds for news. Fast, static-first,
and readable without an account, sign-up or paywall.

## Run locally

```bash
npm install
npm run build
npx serve dist   # or any static file server pointed at dist/
```

## Deploy on Vercel

1. Import this repository into Vercel (Framework Preset: **Other**).
2. Build Command: `npm run build` — Output Directory: `dist`
   (already set in `vercel.json`, together with route rewrites and
   cache/security headers).
3. Add any environment variables from `.env.example`, then deploy.
4. The live URL is **https://a4ashiqur.vercel.app**.

## Tests

```bash
npm test                          # smoke: rendering, routing, sharing, app flow
node scripts/news-test.mjs        # feed parsing, dedupe, dead-source handling (--live for real feeds)
node scripts/route-test.mjs       # server meta injection, OG cards, 404 handling
node scripts/cloud-mock-test.mjs  # cloud sync against a mock backend
```

## SEO

See [`SEO_ROADMAP.md`](SEO_ROADMAP.md) for what is done, what still
needs the site owner (Search Console, repo About settings), and the
honest ranking plan. No one can guarantee a #1 Google ranking; the
strategy is a unique brand name, fresh daily news, original lessons,
clean technical SEO and shares/backlinks over time.

## Notes

- Never commit `.env` files or the `dist/` folder (both are gitignored).
- News headlines, summaries and images belong to their publishers and
  link back to the original stories.
