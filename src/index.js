#!/usr/bin/env node
const { Command } = require('commander');
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');
const crawler = require('./crawler');
const report = require('./reportGenerator');
const auth = require('./auth');

const program = new Command();

program
  .requiredOption('--site <url>', 'SharePoint site URL to crawl')
  .option('--out <file>', 'Output JSON file', 'reports/report.json')
  .option('--concurrency <n>', 'Parallel audits', v => parseInt(v, 10), 3)
  .option('--max-pages <n>', 'Maximum pages to crawl', v => parseInt(v, 10), 200)
  .option('--headless', 'Run browser in headless mode')
  // Authentication options
  .option('--username <email>', 'Microsoft 365 username/email')
  .option('--password <password>', 'Microsoft 365 password')
  .option('--totp-secret <secret>', 'Secret for generating TOTP codes for MFA')
  .option('--cookies-path <path>', 'Path to save/load cookies', 'auth/cookies.json')
  .option('--interactive', 'Enable interactive login if needed')
  .option('--no-auth', 'Skip authentication (assume public site)')
  .option('--force-login', 'Force login even if cookies exist')
  .parse(process.argv);

(async () => {
  const opts = program.opts();
  // coerce numeric options and validate
  const concurrency = Number(opts.concurrency ?? 3);
  const maxPages = Number(opts.maxPages ?? opts.maxPages ?? 200);
  const headless = (typeof opts.headless === 'boolean') ? opts.headless : false;

  if (!Number.isFinite(concurrency) || concurrency < 1) {
    console.error(`Invalid --concurrency value: ${opts.concurrency}`);
    process.exit(2);
  }
  if (!Number.isFinite(maxPages) || maxPages < 1) {
    console.error(`Invalid --max-pages value: ${opts.maxPages}`);
    process.exit(2);
  }

  const outPath = path.resolve(opts.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  console.log(`Starting accessibility audit of ${opts.site}`);
  
  // Launch browser
  const browser = await puppeteer.launch({ 
    headless: false, 
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1280, height: 800 }
  });
  /*
  const browser = await puppeteer.launch(
          { 
              headless: false,            // ensure headful
              defaultViewport: null,      // don’t force a small viewport
              args: ['--start-maximized'],
              devtools: true,             // open DevTools so you can see it
          }
      );
  */
  try {
    // Authenticate if not disabled
    let authenticated = true;
    if (opts.auth !== false) {
      authenticated = await auth.authenticate({
        browser,
        username: opts.username,
        password: opts.password,
        totpSecret: opts.totpSecret,
        cookiesPath: opts.cookiesPath ? path.resolve(opts.cookiesPath) : null,
        siteUrl: opts.site,
        interactive: opts.interactive || false,
        forceLogin: opts.forceLogin || false,
      });
      
      if (!authenticated) {
        console.error('Authentication failed. Try using --interactive mode or provide valid credentials.');
        await browser.close();
        process.exit(1);
      }
    }
    
    // Start crawling
    console.log(`Starting crawl of ${opts.site}`);
    const results = await crawler.crawl({
      site: opts.site,
      concurrency,
      maxPages,
      browser, // Pass the authenticated browser
      headless, // Still pass headless in case internal pages need to be created
    });

    fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
    console.log(`Results written to ${outPath}`);

    const htmlPath = outPath.replace(/\.json$/i, '.html');
    report.generateHtmlReport(results, htmlPath);
    console.log(`HTML summary written to ${htmlPath}`);
    
    await browser.close();
  } catch (error) {
    console.error('Error during audit:', error.message);
    await browser.close();
    process.exit(1);
  }
})();
