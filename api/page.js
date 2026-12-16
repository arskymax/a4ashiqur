// a4ashiqur — server-side meta route for share previews + SEO.
//
// Social apps and search crawlers do not always run JavaScript, so a
// plain SPA would show the generic site card/title for every route.
// This function serves the same index.html with route-specific title,
// description, canonical, Open Graph / Twitter tags and (for lessons
// and courses) structured data injected. The SPA then boots normally
// and opens the route from the URL. Unknown routes get a real 404
// status with the app shell (which renders the not-found view).
//
// It only ever fetches this site's own /index.html and /api/news
// (fixed paths on the request host) — no user-supplied URLs.

const SITE_URL = "https://a4ashiqur.vercel.app";
const DEFAULT_DESC = "Daily forex, gold (XAUUSD), crypto, stock market and finance news, plus free plain-language trading lessons and hand-picked free courses on a4ashiqur by Ashiqur.";

// Static route metadata. Lesson/course titles mirror src/app.js.
export const PAGE_META = {
  "/news": ["Latest Forex, Gold, Crypto & Finance News — a4ashiqur", "All the latest forex, gold, crypto, stock market, finance, world and business headlines, updated through the day with sources credited."],
  "/forex": ["Forex News Today — Currency Market Headlines | a4ashiqur", "Latest forex news: major currency pairs, central banks, dollar moves and market-moving data, updated through the day."],
  "/gold": ["Gold News Today — XAUUSD Headlines | a4ashiqur", "Latest gold (XAUUSD) news: dollar, interest rates, safe-haven demand and price-moving headlines, updated through the day."],
  "/crypto": ["Crypto News Today — Bitcoin & Market Headlines | a4ashiqur", "Latest cryptocurrency news: Bitcoin, Ethereum, regulation, exchanges and market moves, updated through the day."],
  "/stock-market": ["Stock Market News Today | a4ashiqur", "Latest stock market headlines: indices, earnings, global cues and investor sentiment, updated through the day."],
  "/finance": ["Finance News — Rates, Central Banks & Markets | a4ashiqur", "Finance headlines on interest rates, central banks, inflation and global markets, updated through the day."],
  "/world": ["World News Today | a4ashiqur", "Major world headlines affecting markets, trade and currencies, updated through the day."],
  "/business": ["Business News Today | a4ashiqur", "Business headlines: companies, startups, trade and the economy, updated through the day."],
  "/learn": ["Learn Trading Free — Tips, Tricks & Basics | a4ashiqur", "Free plain-language trading lessons: forex basics, the 1% risk rule, chart reading, gold, crypto safety, psychology and the economic calendar. Education only."],
  "/courses": ["Free Trading Courses with Honest Reviews | a4ashiqur", "Hand-picked genuinely free forex, crypto and stock trading courses (BabyPips, Binance Academy, Zerodha Varsity and more) with honest reviews and links to the original providers."],
  "/about": ["About a4ashiqur — Independent Trading News & Education", "a4ashiqur is an independent forex, gold, crypto and finance news and education site by Ashiqur."],
  "/privacy": ["Privacy Policy — a4ashiqur", "How a4ashiqur handles privacy, cookies, analytics and advertising."],
  "/terms": ["Terms of Use — a4ashiqur", "Terms for using a4ashiqur news summaries, lessons and free-course links."],
  "/contact": ["Contact — a4ashiqur", "Contact a4ashiqur for corrections, rights-holder requests and feedback."],
  "/disclaimer": ["Risk & Education Disclaimer — a4ashiqur", "Trading forex, gold, crypto and stocks is risky. a4ashiqur content is education only, not financial advice."],
  "/social": ["Share a4ashiqur", "Share a4ashiqur daily forex, gold, crypto news and free trading lessons with your friends."],
};

const LEARN_META = {
  "forex-in-plain-words-pairs-pips-and-lots": ["Forex in plain words: pairs, pips and lots", "What EUR/USD actually means, what a pip is, and why lot size decides how fast money moves."],
  "the-1-rule-how-traders-survive-losing-streaks": ["The 1% rule: how traders survive losing streaks", "Risk a tiny, fixed slice of your account per trade so no single loss — or bad week — can finish you."],
  "support-resistance-and-trend-read-a-chart-in-60-seconds": ["Support, resistance and trend: read a chart in 60 seconds", "Three questions to ask any chart before anything else: which way is it trending, and where did price turn before?"],
  "candlesticks-without-the-magic-what-one-candle-really-says": ["Candlesticks without the magic: what one candle really says", "Open, high, low, close — a candle is a story of a fight between buyers and sellers, not a prediction machine."],
  "revenge-trading-fomo-and-overtrading-the-three-account-killers": ["Revenge trading, FOMO and overtrading: the three account killers", "Most blown accounts are not bad analysis — they are emotional decisions made in the five minutes after a loss."],
  "trading-gold-xau-usd-why-it-moves-and-why-it-bites": ["Trading gold (XAU/USD): why it moves and why it bites", "Gold reacts to the dollar, interest rates and fear — and it moves fast enough to punish oversized positions."],
  "crypto-trading-basics-volatility-custody-and-scams": ["Crypto trading basics: volatility, custody and scams", "24/7 markets, huge swings, and more scams than any other market — the safety rules come before the strategy."],
  "10-beginner-mistakes-that-cost-real-money": ["10 beginner mistakes that cost real money", "No stop-loss, huge leverage, trading news spikes blind, copying signals — the classics, and how to avoid each."],
  "glossary-spread-leverage-margin-swap-and-slippage": ["Glossary: spread, leverage, margin, swap and slippage", "The five cost words every trader must understand before opening a live account."],
  "how-to-read-forex-news-without-getting-trapped": ["How to read forex news without getting trapped", "Headlines move markets for minutes; context decides the day. A beginner routine for using news safely."],
  "economic-calendar-for-beginners-cpi-nfp-and-rate-decisions": ["Economic calendar for beginners: CPI, NFP and rate decisions", "The three release types that move forex and gold most, and how to plan around them instead of being surprised."],
  "from-demo-to-live-a-safer-first-90-days": ["From demo to live: a safer first 90 days", "A simple progression — one market, one plan, a journal, tiny size — for moving from practice to real money."],
};

const COURSE_META = {
  "school-of-pipsology-babypips": ["School of Pipsology", "BabyPips", "The classic structured free forex curriculum: pairs, pips, leverage, chart reading, support/resistance, risk and psychology."],
  "ig-academy-ig": ["IG Academy", "IG", "Free step-by-step trading courses: how trading works, orders and leverage, planning, risk management and technical analysis."],
  "binance-academy-binance": ["Binance Academy", "Binance", "Free crypto and blockchain education: fundamentals, wallets, security, trading basics, DeFi and Web3."],
  "zerodha-varsity-zerodha": ["Zerodha Varsity", "Zerodha", "Free textbook-style modules on Indian stock markets, technical analysis, futures, options and personal finance."],
  "investopedia-dictionary-tutorials-investopedia": ["Investopedia — Dictionary & Tutorials", "Investopedia", "The reference dictionary of finance plus tutorials on trading, forex, crypto, options and economics."],
  "tradingview-education-ideas-tradingview": ["TradingView Education & Ideas", "TradingView", "Free charts and paper trading for forex, gold, crypto and stocks, plus community chart ideas and education."],
  "chartschool-stockcharts": ["ChartSchool", "StockCharts", "A deep free encyclopedia of technical analysis: chart patterns, indicators, overlays and market breadth."],
  "khan-academy-economics-finance-khan-academy": ["Khan Academy — Economics & Finance", "Khan Academy", "Free video lessons on money, banking, interest, inflation and how markets work."],
};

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

export function injectMeta(html, { title, description, url, image, type = "article", structuredData = null }) {
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${escAttr(title)}</title>`);
  out = setTag(out, /(<meta name="description" content=")[^"]*(")/, description);
  out = setTag(out, /(<link rel="canonical" href=")[^"]*(")/, url);
  out = setTag(out, /(<meta property="og:title" content=")[^"]*(")/, title);
  out = setTag(out, /(<meta property="og:description" content=")[^"]*(")/, description);
  out = setTag(out, /(<meta property="og:url" content=")[^"]*(")/, url);
  out = setTag(out, /(<meta property="og:type" content=")[^"]*(")/, type);
  if (image) {
    out = setTag(out, /(<meta property="og:image" content=")[^"]*(")/, image);
    out = setTag(out, /(<meta name="twitter:image" content=")[^"]*(")/, image);
  }
  out = setTag(out, /(<meta name="twitter:title" content=")[^"]*(")/, title);
  out = setTag(out, /(<meta name="twitter:description" content=")[^"]*(")/, description);
  if (structuredData) {
    const json = JSON.stringify(structuredData).replace(/</g, "\\u003c");
    out = out.replace("</head>", `<script type="application/ld+json">${json}</script>\n</head>`);
  }
  return out;
}

export default async function handler(req, res) {
  const host = String(req.headers.host || "a4ashiqur.vercel.app").replace(/[^a-zA-Z0-9.:-]/g, "");
  const proto = host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https";
  const q = req.query || {};
  const category = String(q.category || "").replace(/[^a-z-]/g, "");
  const slug = String(q.slug || "").replace(/[^a-z0-9-]/gi, "");
  const route = String(q.route || "").replace(/[^a-z0-9/-]/gi, "");
  const path = route ? (route.startsWith("/") ? route : "/" + route) : "";

  let html;
  try {
    html = await (await fetchWithTimeout(`${proto}://${host}/index.html`, 6000)).text();
  } catch {
    res.writeHead(302, { Location: "/" });
    res.end();
    return;
  }

  let status = 200;
  if (category && slug) {
    // Live news story: headline/summary/image from the feed. Aggregated
    // headlines are NOT marked up as our own NewsArticle authorship.
    const pageUrl = `${SITE_URL}/news/${category}/${slug}`;
    try {
      const data = await (await fetchWithTimeout(`${proto}://${host}/api/news`, 6000)).json();
      const item = (data.items || []).find((n) => `${slugify(n.title)}-${stableHash(n.link || n.title)}` === slug);
      if (item) {
        html = injectMeta(html, {
          title: `${item.title} — a4ashiqur`,
          description: String(item.summary || item.title).slice(0, 300),
          url: pageUrl,
          image: /^https:\/\//.test(item.image || "") ? item.image : "",
          type: "article",
          structuredData: {
            "@context": "https://schema.org", "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL + "/" },
              { "@type": "ListItem", position: 2, name: "News", item: SITE_URL + "/news" },
              { "@type": "ListItem", position: 3, name: item.category || category, item: `${SITE_URL}/${category}` },
              { "@type": "ListItem", position: 4, name: item.title, item: pageUrl },
            ],
          },
        });
      }
    } catch { /* preview card stays generic; page still works */ }
  } else if (path.startsWith("/learn/") && LEARN_META[path.slice(7)]) {
    const [title, description] = LEARN_META[path.slice(7)];
    html = injectMeta(html, {
      title: `${title} — Learn | a4ashiqur`, description, url: SITE_URL + path, image: "", type: "article",
      structuredData: {
        "@context": "https://schema.org", "@type": "Article", headline: title, description,
        author: { "@type": "Person", name: "Ashiqur" },
        publisher: { "@type": "Organization", name: "a4ashiqur", logo: { "@type": "ImageObject", url: SITE_URL + "/logo.svg" } },
        mainEntityOfPage: SITE_URL + path, inLanguage: "en",
      },
    });
  } else if (path.startsWith("/courses/") && COURSE_META[path.slice(9)]) {
    const [name, provider, description] = COURSE_META[path.slice(9)];
    html = injectMeta(html, {
      title: `${name} — Free Course by ${provider} | a4ashiqur`, description, url: SITE_URL + path, image: "", type: "website",
      structuredData: {
        "@context": "https://schema.org", "@type": "Course", name, description,
        provider: { "@type": "Organization", name: provider },
        url: SITE_URL + path, isAccessibleForFree: true, inLanguage: "en",
      },
    });
  } else if (PAGE_META[path]) {
    const [title, description] = PAGE_META[path];
    html = injectMeta(html, { title, description, url: SITE_URL + path, image: "", type: "website" });
  } else if (path) {
    status = 404;
    html = injectMeta(html, {
      title: "Page not found — a4ashiqur", description: DEFAULT_DESC,
      url: SITE_URL + path, image: "", type: "website",
    });
  }

  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": status === 200 ? "public, s-maxage=300, stale-while-revalidate=1800" : "public, s-maxage=60",
  });
  res.end(html);
}
