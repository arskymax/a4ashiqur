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
const DEFAULT_DESC = "Forex news today, gold (XAUUSD), crypto, stock market, business and finance headlines updated through the day, plus free trading lessons and free courses for beginners on a4ashiqur by Ashiqur.";

// Static route metadata. Lesson/course titles mirror src/app.js.
export const PAGE_META = {
  "/today": ["Today's Market Brief — Forex, Gold, Crypto & Stock Headlines | a4ashiqur", "Today's market brief: the day's top forex, gold, crypto, stock market and business headlines in one shareable summary, with sources credited."],
  "/calendar": ["Economic Calendar — CPI, NFP, Fed & Rate Decisions in IST | a4ashiqur", "Economic calendar in IST: today's high-impact events — US CPI, non-farm payrolls (NFP), Federal Reserve, ECB, Bank of England and RBI rate decisions from official schedules."],
  "/news": ["Latest News Today — Forex, Gold, Crypto & Finance | a4ashiqur", "Latest news today: forex, gold, crypto, stock market, business, finance and world headlines updated through the day with sources credited."],
  "/forex": ["Forex News Today — Currency Market Headlines | a4ashiqur", "Forex news today: major currency pairs, central banks, dollar moves and market-moving data, updated through the day."],
  "/gold": ["Gold News Today — XAUUSD Headlines | a4ashiqur", "Gold news today (XAUUSD): dollar, interest rates, safe-haven demand and price-moving headlines, updated through the day."],
  "/crypto": ["Crypto News Today — Bitcoin & Market Headlines | a4ashiqur", "Crypto news today: Bitcoin, Ethereum, regulation, exchanges and market moves, updated through the day."],
  "/stock-market": ["Stock Market News Today — Indices & Earnings | a4ashiqur", "Stock market news today: indices, earnings, global cues and investor sentiment, updated through the day."],
  "/finance": ["Finance News Today — Rates, Central Banks & Markets | a4ashiqur", "Finance news today: interest rates, central banks, inflation and global markets, updated through the day."],
  "/world": ["World News Today | a4ashiqur", "World news today: major headlines affecting markets, trade and currencies, updated through the day."],
  "/business": ["Business News Today — Companies & Economy | a4ashiqur", "Business news today: companies, startups, trade and the economy, updated through the day."],
  "/learn": ["Learn Forex & Trading Free — Beginner Lessons | a4ashiqur", "Learn forex and trading free: beginner lessons on pips, lots, gold (XAUUSD), candlestick charts, risk management and the economic calendar. Education only."],
  "/courses": ["Free Trading Courses — Forex, Crypto & Stocks | a4ashiqur", "Hand-picked genuinely free trading courses for forex, crypto and Indian stock market beginners (BabyPips, Binance Academy, Zerodha Varsity and more), with honest reviews and links to the original providers."],
  "/about": ["About a4ashiqur — Independent Trading News & Education", "a4ashiqur is an independent forex, gold, crypto and finance news and education site by Ashiqur."],
  "/privacy": ["Privacy Policy — a4ashiqur", "How a4ashiqur handles privacy, cookies, analytics and advertising."],
  "/terms": ["Terms of Use — a4ashiqur", "Terms for using a4ashiqur news summaries, lessons and free-course links."],
  "/contact": ["Contact — a4ashiqur", "Contact a4ashiqur for corrections, rights-holder requests and feedback."],
  "/disclaimer": ["Risk & Education Disclaimer — a4ashiqur", "Trading forex, gold, crypto and stocks is risky. a4ashiqur content is education only, not financial advice."],
  "/social": ["Share a4ashiqur", "Share a4ashiqur daily forex, gold, crypto news and free trading lessons with your friends."],
  "/videos": ["Free Trading Video Lessons — Forex, Gold, Crypto | a4ashiqur", "Watch free trading video lessons from established educators: forex for beginners, gold (XAUUSD) in Hindi, candlestick charts, Bitcoin basics and macro explainers. Education only."],
  "/tools": ["Free Trading Calculators — Risk, Lot Size & Pip Value | a4ashiqur", "Free education calculators: position size from account risk and stop-loss, and pip value for forex and gold (XAUUSD). Formulas shown, no advice."],
  "/credits": ["Photo & Video Credits — a4ashiqur", "Image and video sources for a4ashiqur: publisher RSS photos credited per story, illustrative Unsplash stock, and YouTube video lessons credited to their channels."],
  "/saved": ["Your Saved Lessons & Videos | a4ashiqur", "Lessons, courses and videos you saved on this device."],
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
  "forex-trading-for-beginners-how-to-start-learning-step-by-step": ["Forex trading for beginners: how to start learning step by step", "A calm beginner path: learn pairs and pips, practise on demo, master risk first, and only then think about real money."],
  "what-is-a-pip-in-forex-pip-lot-and-spread-explained-simply": ["What is a pip in forex? Pip, lot and spread explained simply", "A pip is the small unit price moves in; lot size decides what each pip is worth; spread is your first cost on every trade."],
  "how-to-start-forex-trading-in-india-legal-basics-beginners-must-know": ["How to start forex trading in India: legal basics beginners must know", "Indian residents face specific rules: currency derivatives on Indian exchanges are the regulated route, while overseas margin forex platforms are a legal risk."],
  "gold-trading-for-beginners-xauusd-basics-timing-and-risk": ["Gold trading for beginners: XAUUSD basics, timing and risk", "What XAUUSD means, what moves gold prices, when it is most active, and why beginners must use smaller size than they expect."],
  "how-to-read-candlestick-charts-a-beginner-guide-with-examples": ["How to read candlestick charts: a beginner guide with examples", "Green and red candles, bodies and wicks, timeframes and trend — how to read a candlestick chart without memorising fifty pattern names."],
  "stock-market-basics-for-beginners-in-india-shares-demat-nifty-and-sensex": ["Stock market basics for beginners in India: shares, demat, Nifty and Sensex", "What a share is, why you need a demat account, what Nifty and Sensex measure, and a safe order to learn investing and trading."],
  "cryptocurrency-for-beginners-bitcoin-basics-and-safety-rules": ["Cryptocurrency for beginners: Bitcoin basics and safety rules", "What Bitcoin and crypto actually are, why prices swing so hard, and the wallet, exchange and scam-safety rules to learn first."],
  "stop-loss-and-take-profit-explained-set-both-before-you-trade": ["Stop-loss and take-profit explained: set both before you trade", "A stop-loss caps your loss and a take-profit locks your target — how beginners place both using levels, position size and risk-reward."],
  "forex-market-hours-in-ist-when-markets-are-open-in-india": ["Forex market hours in IST: when markets are open in India", "Forex market hours in IST: Tokyo, London and New York sessions for Indian beginners, the busy evening overlap, and when to watch instead of trade."],
  "what-is-leverage-in-forex-margin-and-margin-call-explained": ["What is leverage in forex? Margin and margin call explained", "What leverage in forex really means: margin, free margin, margin level, margin call and stop-out explained for beginners with a worked 0.1-lot example."],  "how-to-calculate-position-size-in-forex-a-beginner-example": ["How to calculate position size in forex: a beginner example", "How to calculate position size in forex: risk amount divided by stop-loss distance gives lot size, with worked EUR/USD and gold (XAUUSD) examples for beginners."],
};


// FAQ structured data for section/learn/courses routes (mirrors the
// visible FAQ blocks rendered by the SPA on those pages).
const FAQ_LD = {
  "/forex": [["What forex news matters most today?", "Central-bank decisions, inflation (CPI), jobs data such as US non-farm payrolls, and anything moving the US dollar — those change interest-rate expectations, which currency prices react to."],
             ["When is forex news most active?", "During London and New York hours and around scheduled data releases. Spreads often widen then, so beginners usually do better observing than trading the spike."]],
  "/gold": [["What moves the gold price today?", "Mainly the US dollar, real interest-rate expectations, inflation data and safe-haven demand. A stronger dollar and higher rates usually pressure gold; fear usually supports it."],
            ["What does XAUUSD mean?", "XAU is the code for gold and USD is the US dollar, so XAUUSD is the price of one troy ounce of gold in dollars."]],
  "/crypto": [["What crypto news should beginners follow?", "Regulation in your country, major exchange or security incidents, and Bitcoin ETF flows. Ignore price predictions and guaranteed-return claims."],
              ["Why does crypto move so much in a day?", "It trades 24/7 with thinner liquidity than forex or stocks, and leverage liquidations can cascade."]],
  "/stock-market": [["What stock market news matters today?", "Index moves (Nifty, Sensex and global markets), big earnings, RBI and Federal Reserve decisions, crude oil and currency moves."],
                    ["How do beginners start learning the stock market in India?", "Understand shares, demat accounts and indices first, then orders, charges and taxes. Zerodha Varsity is linked in our free courses."]],
  "/finance": [["Why does finance news move forex and gold?", "Interest rates and inflation decide what holding a currency pays; when rate expectations change, the dollar, gold and stocks reprice quickly."]],
  "/business": [["What business news affects markets most?", "Big-company earnings, mergers, energy prices, trade policy and anything changing growth or inflation expectations."]],
  "/world": [["Why does world news move markets?", "Wars, elections, sanctions and trade disputes change expectations for growth, energy and safe-haven assets such as gold and the dollar."]],
  "/calendar": [["What economic events move forex and gold most?", "Central-bank rate decisions (Fed, ECB, Bank of England, RBI), US inflation (CPI) and US jobs data (non-farm payrolls)."],
                ["What time are CPI and NFP released in India?", "8:30 a.m. US Eastern Time — 7:00 p.m. IST in US winter and 6:00 p.m. IST in US summer. This calendar shows IST."]],
  "/learn": [["How can I learn forex trading free as a beginner?", "Follow a structured free path: pairs, pips and lots, chart reading, risk management and the economic calendar, practising on demo. Our lessons and BabyPips cover that path free."],
             ["Do these lessons give trading signals?", "No. Education only — no buy/sell signals and no profit promises. Trading is risky and most retail traders lose money."]],
  "/courses": [["Are these trading courses really free?", "Yes — the core tracks listed are genuinely free on the providers' own websites, with honest notes where premium extras exist. No affiliate links."],
               ["Which free course is best for forex beginners?", "BabyPips School of Pipsology is the classic structured starting point, paired with free chart practice on TradingView."]],
};
const faqLd = (faq) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });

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
    const structuredData = path === "/today"
      ? { "@context": "https://schema.org", "@type": "CollectionPage", name: "Today's Market Brief", description, url: SITE_URL + path, inLanguage: "en" }
      : (FAQ_LD[path] ? faqLd(FAQ_LD[path]) : null);
    html = injectMeta(html, { title, description, url: SITE_URL + path, image: "", type: "website", structuredData });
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
