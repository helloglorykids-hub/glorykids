const http = require('http');
const fs = require('fs');
const path = require('path');
const dir = '/Users/Jandre_1/Desktop/WEBSITE';
const mime = { '.html':'text/html', '.css':'text/css', '.js':'application/javascript', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.json':'application/json', '.woff2':'font/woff2' };
// Local-only stand-ins for the Made to Encounter Netlify functions.
// Dry run: the MailerLite key is removed from this process, so local testing
// can never add a real subscriber; mte-guide logs which fields it WOULD send.
const DEV_FUNCTIONS = { '/api/mte-guide': 'mte-guide', '/api/mte-count': 'mte-count' };
delete process.env.MAILERLITE_API_KEY;
process.env.MTE_DRY_RUN = '1';

function runFunction(name, req, res) {
  let raw = '';
  req.on('data', c => { raw += c; if (raw.length > 1e5) req.destroy(); });
  req.on('end', async () => {
    try {
      const { handler } = require(path.join(dir, 'netlify/functions', name + '.js'));
      const out = await handler({ httpMethod: req.method, headers: req.headers, body: raw, isBase64Encoded: false });
      res.writeHead(out.statusCode, out.headers || {});
      res.end(out.body || '');
    } catch (e) {
      console.error(name, e);
      res.writeHead(500); res.end('{"error":"dev function crashed"}');
    }
  });
}

http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (DEV_FUNCTIONS[urlPath]) return runFunction(DEV_FUNCTIONS[urlPath], req, res);
  let filePath = path.join(dir, urlPath === '/' ? '/index.html' : urlPath);
  // Folder URLs (e.g. /made-to-encounter/quiz/) → that folder's index.html, as Netlify does.
  if (urlPath.endsWith('/')) filePath = path.join(filePath, 'index.html');
  const ext = path.extname(filePath);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[ext] || 'text/plain' });
    res.end(data);
  });
}).listen(process.env.PORT || 3000, () => console.log('Server running on port ' + (process.env.PORT || 3000)));
