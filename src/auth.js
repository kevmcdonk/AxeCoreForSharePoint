/**
 * Microsoft 365 authentication helper for Puppeteer
 * Inspired by Elio Struyf's approach: https://www.eliostruyf.com/automating-microsoft-365-login-mfa-playwright-tests/
 */
const fs = require('fs');
const path = require('path');
const TOTP = require('otpauth').TOTP;

/**
 * Authenticate with Microsoft 365 using Puppeteer
 * @param {object} options
 * @param {object} options.browser - Puppeteer browser instance
 * @param {string} options.username - Microsoft 365 username
 * @param {string} options.password - Microsoft 365 password
 * @param {string} options.totpSecret - Secret for generating TOTP codes (optional)
 * @param {string} options.cookiesPath - Path to save/load cookies (optional)
 * @param {string} options.siteUrl - SharePoint site URL to authenticate against
 * @param {boolean} options.interactive - Whether to wait for manual authentication if needed
 * @param {boolean} options.forceLogin - Force login even if cookies exist
 * @returns {Promise<boolean>} Authentication success
 */
async function authenticate({
  browser,
  username,
  password,
  totpSecret,
  cookiesPath,
  siteUrl,
  interactive = false,
  forceLogin = false,
}) {
  // Normalize site URL
  if (!siteUrl.endsWith('/')) {
    siteUrl += '/';
  }

  // Try to load cookies if available
  if (cookiesPath && fs.existsSync(cookiesPath) && !forceLogin) {
    console.log(`Loading cookies from ${cookiesPath}...`);
    try {
      const cookies = JSON.parse(fs.readFileSync(cookiesPath, 'utf8'));
      if (cookies && Array.isArray(cookies) && cookies.length > 0) {
        const page = await browser.newPage();
        await page.setCookie(...cookies);
        
        // Verify if cookies work
        console.log('Verifying cookies...');
        await page.goto(siteUrl, { waitUntil: 'networkidle2', timeout: 60000 });
        
        // Check if we're logged in by looking for login form
        const isLoginPage = await page.evaluate(() => {
          return !!document.querySelector('input[type="email"], input[name="loginfmt"]');
        });

        if (!isLoginPage) {
          console.log('Login successful using saved cookies');
          await page.close();
          return true;
        }
        console.log('Cookies expired or invalid, proceeding with login...');
        await page.close();
      }
    } catch (error) {
      console.error('Error loading cookies:', error.message);
    }
  }

  // If no username/password and not interactive, can't proceed
  if (!username && !password && !interactive) {
    console.log('No credentials provided and interactive mode disabled');
    return false;
  }

  // Create a new page for login
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  try {
    // Go to site URL which should redirect to login
    await page.goto(siteUrl, { waitUntil: 'networkidle2', timeout: 60000 });

    // Check if already logged in
    const isLoginPage = await page.evaluate(() => {
      return !!document.querySelector('input[type="email"], input[name="loginfmt"]');
    });

    if (!isLoginPage) {
      console.log('Already logged in');
      await page.close();
      
      // Save cookies if path provided
      if (cookiesPath) {
        await saveCookies(browser, cookiesPath);
      }
      return true;
    }

    // If interactive mode and no credentials, wait for manual login
    if (interactive && (!username || !password)) {
      console.log('Interactive mode: Please login manually in the browser window...');
      // Wait for navigation to the site URL, which indicates successful login
      await page.waitForNavigation({ timeout: 300000 }); // 5-minute timeout
      
      // Save cookies if path provided
      if (cookiesPath) {
        await saveCookies(browser, cookiesPath);
      }
      
      await page.close();
      return true;
    }

    // Enter email
    console.log(`Logging in as ${username}...`);
    const emailInput = await page.waitForSelector('input[type="email"], input[name="loginfmt"]');
    await emailInput.click();
    await emailInput.type(username);
    
    // Click Next
    const nextButton = await page.waitForSelector('input[type="submit"], button[type="submit"]');
    await nextButton.click();
    await page.waitForNavigation({ waitUntil: 'networkidle2' });

    // Enter password
    const passwordInput = await page.waitForSelector('input[type="password"]');
    await passwordInput.click();
    await passwordInput.type(password);
    
    // Click Sign in
    const signInButton = await page.waitForSelector('input[type="submit"], button[type="submit"]');
    await signInButton.click();
    await page.waitForNavigation({ waitUntil: 'networkidle2' });

    // Check for "Stay signed in?" dialog and click No/Yes
    try {
      const staySignedInButton = await page.waitForSelector('input[type="button"][value="Yes"], input[type="button"][value="No"], input[type="submit"][value="Yes"], input[type="submit"][value="No"]', { timeout: 10000 });
      await staySignedInButton.click();
      await page.waitForNavigation({ waitUntil: 'networkidle2' });
    } catch (error) {
      // This dialog may not appear, which is fine
    }

    // Handle MFA if needed
    try {
      // Check if we need another authentication method (Microsoft Authenticator prompt)
      const anotherMethodLink = await page.waitForSelector('#signInAnotherWay', { timeout: 5000 });
      if (anotherMethodLink) {
        console.log('MFA detected, clicking on "Use another method"');
        await anotherMethodLink.click();
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
        
        // Select TOTP option
        const totpOption = await page.waitForSelector('div[data-value="PhoneAppOTP"]', { timeout: 5000 });
        if (totpOption) {
          await totpOption.click();
          await page.waitForNavigation({ waitUntil: 'networkidle2' });
        }
      }
    } catch (error) {
      // No MFA or different flow, continue
    }

    // Check if we're at TOTP input
    try {
      const otpInput = await page.waitForSelector('#idTxtBx_SAOTCC_OTC, input[name="otc"]', { timeout: 5000 });
      
      if (otpInput) {
        if (totpSecret) {
          // Generate TOTP code
          console.log('Generating TOTP code...');
          const totp = new TOTP({
            issuer: 'Microsoft',
            label: username,
            algorithm: 'SHA1',
            digits: 6,
            period: 30,
            secret: totpSecret,
          });
          
          const code = totp.generate();
          console.log('Entering TOTP code...');
          await otpInput.type(code);
          
          // Click Verify/Next button
          const verifyButton = await page.waitForSelector('input[type="submit"], button[type="submit"]');
          await verifyButton.click();
          await page.waitForNavigation({ waitUntil: 'networkidle2' });
        } else if (interactive) {
          // Ask user to enter TOTP
          console.log('Please enter the TOTP code in the browser window...');
          await page.waitForNavigation({ timeout: 300000 }); // 5-minute timeout
        } else {
          throw new Error('TOTP code required but no secret provided and not in interactive mode');
        }
      }
    } catch (error) {
      if (error.message.includes('TOTP code required')) {
        throw error;
      }
      // No TOTP input found, continue
    }

    // Verify we're logged in by checking if we're at the site URL
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 });
    const currentUrl = page.url();
    const isLoggedIn = currentUrl.includes(new URL(siteUrl).hostname);
    
    if (isLoggedIn) {
      console.log('Login successful');
      
      // Save cookies if path provided
      if (cookiesPath) {
        await saveCookies(browser, cookiesPath);
      }
      
      await page.close();
      return true;
    } else {
      console.error('Login failed, current URL:', currentUrl);
      await page.close();
      return false;
    }
  } catch (error) {
    console.error('Authentication error:', error.message);
    // Don't close the page in interactive mode to allow manual completion
    if (!interactive) {
      await page.close();
    } else {
      console.log('Please complete the login process manually...');
      // Wait for navigation to the site URL, which indicates successful login
      try {
        await page.waitForNavigation({ timeout: 300000 }); // 5-minute timeout
        
        // Save cookies if path provided
        if (cookiesPath) {
          await saveCookies(browser, cookiesPath);
        }
        
        await page.close();
        return true;
      } catch (e) {
        console.error('Timeout waiting for manual login');
        await page.close();
        return false;
      }
    }
    return false;
  }
}

/**
 * Save browser cookies to file
 * @param {object} browser - Puppeteer browser instance
 * @param {string} cookiesPath - Path to save cookies
 * @returns {Promise<void>}
 */
async function saveCookies(browser, cookiesPath) {
  try {
    const page = await browser.newPage();
    const cookies = await page.cookies();
    await page.close();
    
    fs.mkdirSync(path.dirname(cookiesPath), { recursive: true });
    fs.writeFileSync(cookiesPath, JSON.stringify(cookies, null, 2));
    console.log(`Cookies saved to ${cookiesPath}`);
  } catch (error) {
    console.error('Error saving cookies:', error.message);
  }
}

module.exports = { authenticate, saveCookies };