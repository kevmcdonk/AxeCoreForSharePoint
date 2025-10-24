const fs = require('fs');
const path = require('path');

function generateHtmlReport(resultsObj, outPath) {
  const results = resultsObj.results || [];
  const totalPages = results.length;
  let totalViolations = 0;
  for (const r of results) totalViolations += (r.violations || []).length;

  const rows = results.map(r => {
    return `<tr><td><a href="pages/${encodeURIComponent(r.url)}.html">${r.url}</a></td><td>${(r.violations||[]).length}</td><td>${r.timestamp}</td></tr>`;
  }).join('\n');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Accessibility Report</title>
  <style>body{font-family:Arial,Helvetica,sans-serif}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ddd;padding:8px}th{background:#f4f4f4}</style>
</head>
<body>
  <h1>Accessibility Report for ${resultsObj.site}</h1>
  <p>Total pages audited: ${totalPages}</p>
  <p>Total violations found: ${totalViolations}</p>
  <table>
    <thead><tr><th>Page</th><th>Violations</th><th>Timestamp</th></tr></thead>
    <tbody>
    ${rows}
    </tbody>
  </table>
</body>
</html>`;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
}

module.exports = { generateHtmlReport };
