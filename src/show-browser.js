// save as show-browser.js
const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: false,            // ensure headful
    defaultViewport: null,      // don’t force a small viewport
    args: ['--start-maximized'],
    devtools: true,             // open DevTools so you can see it
    // dumpio: true,            // uncomment to pipe Chrome logs
  });

  const [page] = await browser.pages();
  await page.goto('https://example.com', { waitUntil: 'networkidle2' });

    // Keep the window open so you can see it
    await new Promise(() => {});
  })();
 