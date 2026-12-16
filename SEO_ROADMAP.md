# a4ashiqur — SEO Roadmap

Goal: when someone searches "a4ashiqur", the Vercel site
(https://a4ashiqur.vercel.app) and/or the GitHub repo
(https://github.com/arskymax/a4ashiqur) come up first, with a link that
opens the site. The name was chosen on 2026-12-16 because it is unique
(exact search had no competing results) and builds Ashiqur's own name
as the site grows.

## Done

- **Renamed to a4ashiqur everywhere** (2026-12-16): site header/footer
  logo and wordmark, page title, meta description, canonical, Open
  Graph + Twitter cards (with a branded `og-image.png`), JSON-LD
  `WebSite` schema with author, favicon, `robots.txt`, `sitemap.xml`,
  README and this roadmap.
- **Brand assets** in `brand/`: A4 monogram logo (SVG + PNG), wide
  logo, and the 1200×630 social image.

## Pending — needs the user

- **Repo description + topics** (if the GitHub connector cannot set
  them): on https://github.com/arskymax/a4ashiqur click the gear next
  to "About" and set description to "a4ashiqur — daily news, forex,
  finance and research." and add topics: `a4ashiqur`, `news`, `forex`,
  `finance`, `research`, `blog`.
- **Google Search Console**: add the property `a4ashiqur.vercel.app`,
  verify ownership, submit `https://a4ashiqur.vercel.app/sitemap.xml`
  and request indexing of the homepage:
  1. Go to https://search.google.com/search-console and sign in.
  2. "Add property" → URL prefix → `https://a4ashiqur.vercel.app`.
  3. Verify ownership (HTML file in `src/`, redeploy, then "Verify").
  4. "Sitemaps" → submit `https://a4ashiqur.vercel.app/sitemap.xml`.
  5. "URL inspection" on the homepage → "Request indexing".

## Honest limits — no #1 Google guarantee

- A unique name makes exact-search ranking much easier, but Google
  indexing/ranking still take days to weeks and depend on fresh
  content and backlinks. Nothing here can force a #1 ranking.
- Article pages render inside the single-page app and have no separate
  URLs, so the sitemap lists only the homepage. Individual article
  indexing needs real article routes first.
- Daily fresh news (planned API) will help freshness; use headlines,
  short summaries and source links rather than copied full articles.

## Keep in mind

- Any future edit needs a manual redeploy if the Vercel project is not
  git-linked: `npm run build` locally to check, then deploy to
  production.
