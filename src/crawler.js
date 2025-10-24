const puppeteer = require('puppeteer');
const fs = require('fs');
let pLimit = require('p-limit');
// p-limit v4 is ESM; when required from CommonJS it may be available as { default: [Function] }
if (pLimit && typeof pLimit !== 'function' && pLimit.default && typeof pLimit.default === 'function') {
  pLimit = pLimit.default;
}
const url = require('url');
const path = require('path');
const sanitize = require('sanitize-filename');

const AXE_SOURCE = require('axe-core').source;

/**
 * Crawl a SharePoint site and audit pages for accessibility issues
 * @param {object} options - Crawler options
 * @param {string} options.site - SharePoint site URL to crawl
 * @param {number} options.concurrency - How many pages to audit in parallel
 * @param {number} options.maxPages - Maximum pages to crawl
 * @param {boolean|string} options.headless - Run browser in headless mode or 'new'
 * @param {object} options.browser - Optional existing Puppeteer browser instance
 * @returns {Promise<object>} Crawl results
 */
async function crawl({ site, concurrency = 3, maxPages = 200, headless = true, browser = null }) {
  const startUrl = normalizeUrl(site);
  const origin = new URL(startUrl).origin;
  const visited = new Set();
  const toVisit = [startUrl];
  const results = [];

  // Use provided browser or launch a new one
  const manageBrowser = !browser;
  if (!browser) {
    // browser = await puppeteer.launch({ headless });
    browser = await puppeteer.launch(
        { 
            headless: false,            // ensure headful
            defaultViewport: null,      // don’t force a small viewport
            args: ['--start-maximized'],
            devtools: true,             // open DevTools so you can see it
        }
    );
  }

  const limit = pLimit(concurrency);

  while (toVisit.length && visited.size < maxPages) {
    const batch = [];
    while (toVisit.length && batch.length < concurrency && visited.size + batch.length < maxPages) {
      const next = toVisit.shift();
      if (visited.has(next)) continue;
      visited.add(next);
      batch.push(next);
    }

    const jobs = batch.map((pageUrl) =>
      limit(() => auditPage(browser, pageUrl, origin))
    );

    const batchResults = await Promise.all(jobs);
    for (const r of batchResults) {
      if (!r) continue;
      results.push(r);
      // extract links
      for (const link of r.links || []) {
        const n = normalizeUrl(link, origin);
        if (n && n.startsWith(origin) && !visited.has(n) && !toVisit.includes(n) && visited.size + toVisit.length < maxPages) {
          toVisit.push(n);
        }
      }
    }
  }

  // Only close the browser if we created it
  if (manageBrowser) {
    await browser.close();
  }
  
  return { site: startUrl, crawled: results.length, results };
}

function normalizeUrl(u, base) {
  try {
    if (!u) return null;
    // remove anchors and query params that are SharePoint specific? keep query for now
    const parsed = base ? new URL(u, base) : new URL(u);
    parsed.hash = '';
    // remove ?s= stuff often used for sessions
    return parsed.toString();
  } catch (e) {
    return null;
  }
}

async function auditPage(browser, pageUrl, origin) {
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(pageUrl, { waitUntil: 'networkidle2', timeout: 60000 });

    // inject axe
    await page.evaluate(AXE_SOURCE);
    const axeResults = await page.evaluate(async () => {
      return await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
    });

    // collect links on the page
    const links = await page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map(a => a.href));

    const out = {
      url: pageUrl,
      timestamp: new Date().toISOString(),
      violations: axeResults.violations || [],
      passes: axeResults.passes || [],
      inapplicable: axeResults.inapplicable || [],
      incomplete: axeResults.incomplete || [],
      links: links.filter(Boolean),
    };

    // save snapshot of the page HTML for reference
    try {
      const safeName = sanitize(pageUrl.replace(/https?:\/\//, '').replace(/[:/?#]/g, '_')) || 'page';
      const dir = path.resolve('reports', 'pages');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${safeName}.html`), await page.content(), 'utf8');
    } catch (e) {
      // non-fatal
    }

    await page.close();
    console.log(`Audited: ${pageUrl} — ${out.violations.length} violations`);
    return out;
  } catch (err) {
    try { await page.close(); } catch (e) {}
    console.error(`Failed to audit ${pageUrl}: ${err.message}`);
    return null;
  }
}

module.exports = { crawl };
