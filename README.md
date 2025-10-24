# AxeCore for SharePoint

Node-based accessibility checker for SharePoint sites. Crawls pages on a SharePoint site, runs axe-core on each page using Puppeteer, and writes a JSON and simple HTML report.

## Features

- Crawls SharePoint sites and audits pages for accessibility issues
- Handles Microsoft 365 authentication including MFA (multi-factor authentication)
- Supports time-based one-time passwords (TOTP) for automated login
- Saves/loads cookies to avoid re-authentication
- Interactive login mode available
- Exports detailed JSON report with all axe-core results
- Generates simple HTML summary report

## Installation

```powershell
npm install
```

## Basic Usage

```powershell
npx sp-axe --site "https://contoso.sharepoint.com/sites/mysite" --out reports/report.json
```

## Authentication Options

For SharePoint sites that require authentication:

### Interactive Login (recommended for first use)

```powershell
npx sp-axe --site "https://contoso.sharepoint.com/sites/mysite" --interactive --cookies-path auth/cookies.json
```

This opens a browser where you can manually log in. After successful login, cookies are saved for future use.

### Automated Login with Credentials

```powershell
npx sp-axe --site "https://contoso.sharepoint.com/sites/mysite" --username "user@contoso.com" --password "yourpassword" --cookies-path auth/cookies.json
```

### Automated Login with MFA (TOTP)

To use automated login with MFA, you need to:

1. Set up TOTP authentication for your Microsoft account
2. Get the TOTP secret key when setting up the authenticator
3. Run the tool with the secret:

```powershell
npx sp-axe --site "https://contoso.sharepoint.com/sites/mysite" --username "user@contoso.com" --password "yourpassword" --totp-secret "YOUR_TOTP_SECRET" --cookies-path auth/cookies.json
```

### Reusing Saved Cookies

After a successful login with `--cookies-path`:

```powershell
npx sp-axe --site "https://contoso.sharepoint.com/sites/mysite" --cookies-path auth/cookies.json
```

## All Options

- `--site`: required. SharePoint site URL to crawl
- `--out`: output JSON file path (default: reports/report.json)
- `--concurrency`: how many pages to audit in parallel (default 3)
- `--max-pages`: max pages to crawl (default 200)
- `--headless`: run browser in headless mode (default true)
- `--username`: Microsoft 365 username/email
- `--password`: Microsoft 365 password
- `--totp-secret`: secret for generating TOTP codes for MFA
- `--cookies-path`: path to save/load cookies (default auth/cookies.json)
- `--interactive`: enable interactive login if needed
- `--no-auth`: skip authentication (for public sites)
- `--force-login`: force login even if cookies exist
