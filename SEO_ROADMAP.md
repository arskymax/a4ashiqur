# a4ashiqur — SEO Roadmap

Goal: when someone searches **"a4ashiqur"**, the site
(https://a4ashiqur.vercel.app) and the GitHub repo
(https://github.com/arskymax/a4ashiqur) come up first. The name was
chosen on 2026-12-16 because it is unique (exact search had no
competing brand) and builds Ashiqur's own name as the site grows.
Competitive terms ("forex news", "gold news today") are a longer game
of content, freshness and backlinks.

## Current state (checked 2026-12-16)

- Web search for `a4ashiqur`: the site and repo do **not** appear yet;
  the only exact-name result is an old Instagram-related Socialveins
  page. `site:a4ashiqur.vercel.app` returns no results — Google has
  not indexed the site yet. This is normal for a brand-new site;
  indexing typically takes days to weeks after Search Console setup.
- GitHub repo is **public**, renamed to `arskymax/a4ashiqur`, with a
  description and topics already set. Homepage URL still needs adding
  in the repo About settings (see below).

## Done

- **Brand everywhere**: header/footer logo and wordmark, titles, meta,
  canonical, Open Graph + Twitter cards (branded `og-image.png`),
  favicon, README, package metadata.
- **Live daily news** from public RSS (ForexLive, FXStreet, CNBC,
  MarketWatch, BBC, CoinDesk, Cointelegraph) with source attribution
  and links to original stories; sections for Forex, Gold, Crypto,
  Stock Market, Finance, World, Business.
- **Addressable URLs** like a real news site: `/news/<category>/<slug>`,
  `/learn/<slug>`, `/courses/<slug>`, section and policy routes, with
  share buttons and social preview cards.
- **Server-injected meta per route** (`api/page.js`): title,
  description, canonical, OG/Twitter and structured data for sections,
  lessons (`Article`), courses (`Course`) and news breadcrumbs.
  Aggregated headlines are deliberately **not** marked up as our own
  `NewsArticle` authorship. Unknown routes return a real 404.
- **Structured data**: `WebSite` (+ `SearchAction` for `/?q=`),
  `Person` (Ashiqur), `Organization`, `Article`, `Course`,
  `BreadcrumbList`, `FAQPage` (sections/learn/courses),
  `CollectionPage` (daily brief).
- **Keyword intent pages**: section H1/intro/FAQ target "forex news
  today", "gold news today", "crypto news today", "stock market news
  today", "business news today"; lessons target long-tail beginner
  queries (what is a pip, forex for beginners, gold trading for
  beginners, candlestick charts, India stock basics). Head terms are
  highly competitive — realistic early wins are the exact brand name
  plus these long-tail queries and freshness.
- **Daily-return hooks**: `/calendar` economic calendar in IST from
  official schedules (Fed/BLS/ECB/BoE/RBI; no copied commercial
  calendar, no invented forecast/actual), trending-now block,
  `/today` Today's Market Brief (shareable,
  date-stamped headline summary with sources), PWA manifest +
  dismissible bookmark/install hint, RSS feed of lessons.
- **Sitemap** with 46 URLs (daily brief, sections, 19 original lessons, 8 course
  pages, policy pages). Ephemeral news URLs are discovered via
  internal links; a Google News sitemap only makes sense with a
  Google News publication, so none is faked.
- **Original content**: 19 plain-language trading lessons and 8
  honest free-course reviews — the part Google and AdSense value most.
- **Technical basics**: `robots.txt`, semantic headings, image alt
  text + dimensions + lazy loading, internal linking between
  sections/lessons/courses, cache + security headers, mobile-first
  layout, noscript fallback with section links.
- **Policy pages**: Privacy, Terms, Disclaimer, Contact, About;
  collapsed ad-ready slots (no ads until traffic + approval).

## Pending — needs the site owner

1. **GitHub repo About settings** (the connector has no
   update-repository tool): on https://github.com/arskymax/a4ashiqur
   click the gear next to "About" and set:
   - Description: `a4ashiqur — daily forex, gold, crypto and finance news, free trading lessons and hand-picked free courses`
   - Website: `https://a4ashiqur.vercel.app`
   - Topics: `a4ashiqur`, `forex`, `forex-news`, `gold`, `xauusd`,
     `crypto`, `trading`, `finance`, `stock-market`, `news`,
     `trading-education`, `free-courses`
2. **Google Search Console** (needs Ashiqur's Google sign-in):
   add URL-prefix property `https://a4ashiqur.vercel.app`, verify by
   HTML tag (the tag goes in `src/index.html`, redeploy, then
   "Verify"), submit `https://a4ashiqur.vercel.app/sitemap.xml`, and
   request indexing for the homepage and key sections
   (`/forex`, `/gold`, `/crypto`, `/learn`, `/courses`).
3. **Bing Webmaster Tools**: import the site from Search Console once
   verified (one-click import), submit the same sitemap.
4. **Old Vercel domain**: remove `oxomic.vercel.app` in Vercel →
   project a4ashiqur → Settings → Domains, so only the new brand URL
   serves the site (avoids duplicate-content confusion).

## Realistic ranking plan (no guarantees)

- **Exact name first**: "a4ashiqur" has no competing brand, so once
  indexed, ranking #1 for the exact name is the realistic first win.
  Search Console + sitemap + a few shares/backlinks speed this up.
- **Content cadence**: keep adding original Learn lessons (beginner
  searches: "what is a pip", "gold trading for beginners", "economic
  calendar explained") — original pages rank and earn AdSense
  approval; aggregated headlines alone do neither reliably.
- **Shares and backlinks**: share every lesson/course/story link on
  WhatsApp/Telegram/X; link the site from social profiles; the GitHub
  repo README already links every section.
- **Custom domain later**: a short `.com`/`.in` domain improves trust,
  memorability and AdSense approval odds versus a `vercel.app`
  subdomain. Buy only when traffic justifies it; redirect the old URL.
- **Monetization**: grow traffic + original content first, then apply
  for AdSense (account, identity and payment setup must be Ashiqur's),
  activate the reserved ad slots and add `ads.txt`.

## Honest limits

- Nobody can guarantee a #1 Google ranking. Indexing and ranking take
  days to weeks and depend on Google's crawl, content quality,
  freshness and backlinks.
- The site is a JavaScript app with server-injected meta; full
  server-side rendering of article bodies would help crawlers further
  and is the next technical step if traffic grows.
