const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = process.env.PORT || 3002;
const BASE_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

const LOCATIONS = [
  'nainital', 'bhimtal', 'almora', 'ramnagar', 'haldwani',
  'kaladhungi', 'rudrapur', 'kathgodam', 'kashipur', 'bajpur',
  'khatima', 'sitarganj', 'kichha', 'jim-corbett', 'bhowali'
];

// Explicit static file manifest so serverless bundler (@vercel/nft) traces every page, CSS, JS, and sitemap/robots file
const STATIC_FILES = {
  'index.html': path.join(BASE_DIR, 'index.html'),
  '404.html': path.join(BASE_DIR, '404.html'),
  'admin!.html': path.join(BASE_DIR, 'admin!.html'),
  'about-us.html': path.join(BASE_DIR, 'about-us.html'),
  'contact-us.html': path.join(BASE_DIR, 'contact-us.html'),
  'privacy.html': path.join(BASE_DIR, 'privacy.html'),
  'report-abuse.html': path.join(BASE_DIR, 'report-abuse.html'),
  'safety-guide.html': path.join(BASE_DIR, 'safety-guide.html'),
  'terms.html': path.join(BASE_DIR, 'terms.html'),
  'post-ad.html': path.join(BASE_DIR, 'post-ad.html'),
  'robots.txt': path.join(BASE_DIR, 'robots.txt'),
  'sitemap.xml': path.join(BASE_DIR, 'sitemap.xml'),
  'llms.txt': path.join(BASE_DIR, 'llms.txt'),
  'llms-full.txt': path.join(BASE_DIR, 'llms-full.txt'),
  'css/style.css': path.join(BASE_DIR, 'css', 'style.css'),
  'js/age-gate.js': path.join(BASE_DIR, 'js', 'age-gate.js'),
  'js/contact-manager.js': path.join(BASE_DIR, 'js', 'contact-manager.js'),
  'js/contacts-config.js': path.join(BASE_DIR, 'js', 'contacts-config.js'),
  'js/security-shield.js': path.join(BASE_DIR, 'js', 'security-shield.js'),
  'locations/nainital.html': path.join(BASE_DIR, 'locations', 'nainital.html'),
  'locations/bhimtal.html': path.join(BASE_DIR, 'locations', 'bhimtal.html'),
  'locations/almora.html': path.join(BASE_DIR, 'locations', 'almora.html'),
  'locations/ramnagar.html': path.join(BASE_DIR, 'locations', 'ramnagar.html'),
  'locations/haldwani.html': path.join(BASE_DIR, 'locations', 'haldwani.html'),
  'locations/kaladhungi.html': path.join(BASE_DIR, 'locations', 'kaladhungi.html'),
  'locations/rudrapur.html': path.join(BASE_DIR, 'locations', 'rudrapur.html'),
  'locations/kathgodam.html': path.join(BASE_DIR, 'locations', 'kathgodam.html'),
  'locations/kashipur.html': path.join(BASE_DIR, 'locations', 'kashipur.html'),
  'locations/bajpur.html': path.join(BASE_DIR, 'locations', 'bajpur.html'),
  'locations/khatima.html': path.join(BASE_DIR, 'locations', 'khatima.html'),
  'locations/sitarganj.html': path.join(BASE_DIR, 'locations', 'sitarganj.html'),
  'locations/kichha.html': path.join(BASE_DIR, 'locations', 'kichha.html'),
  'locations/jim-corbett.html': path.join(BASE_DIR, 'locations', 'jim-corbett.html'),
  'locations/bhowali.html': path.join(BASE_DIR, 'locations', 'bhowali.html')
};

function sendFile(res, targetPath, statusCode = 200) {
  const ext = path.extname(targetPath).toLowerCase();
  const data = fs.readFileSync(targetPath);
  res.writeHead(statusCode, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': data.length
  });
  return res.end(data);
}

function send404(res) {
  const p404 = STATIC_FILES['404.html'];
  if (fs.existsSync(p404)) {
    return sendFile(res, p404, 404);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('404 Not Found');
}

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  let pathname = decodeURIComponent(parsedUrl.pathname);

  // Security: Block direct /admin and /admin/
  if (pathname === '/admin' || pathname === '/admin/' || pathname.startsWith('/admin/')) {
    return send404(res);
  }

  // Rewrite /admin! and /admin!/
  if (pathname === '/admin!' || pathname === '/admin!/') {
    if (fs.existsSync(STATIC_FILES['admin!.html'])) {
      return sendFile(res, STATIC_FILES['admin!.html']);
    }
  }

  // API handlers
  if (pathname.startsWith('/api/')) {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      req.body = body;
      try { req.body = JSON.parse(body); } catch (e) {}

      res.status = function(code) {
        this.statusCode = code;
        return this;
      };
      res.json = function(data) {
        this.setHeader('Content-Type', 'application/json; charset=utf-8');
        this.end(JSON.stringify(data));
      };

      if (pathname === '/api/config') {
        return require('./api/config.js')(req, res);
      }
      if (pathname === '/api/track') {
        return require('./api/track.js')(req, res);
      }
      if (pathname === '/api/clicks') {
        return require('./api/clicks.js')(req, res);
      }

      return send404(res);
    });
    return;
  }

  let safePath = pathname.replace(/^(\.\.[\/\\])+/, '').replace(/^[\/\\]+/, '');
  if (!safePath) safePath = 'index.html';

  // Explicit manifest check (guaranteed present on Vercel)
  if (STATIC_FILES[safePath] && fs.existsSync(STATIC_FILES[safePath])) {
    return sendFile(res, STATIC_FILES[safePath]);
  }
  if (STATIC_FILES[safePath + '.html'] && fs.existsSync(STATIC_FILES[safePath + '.html'])) {
    return sendFile(res, STATIC_FILES[safePath + '.html']);
  }

  // Fallback for local disk paths & public/ assets
  let filePath = path.join(BASE_DIR, safePath);
  let publicPath = path.join(BASE_DIR, 'public', safePath);

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    return sendFile(res, filePath);
  }
  if (fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
    return sendFile(res, publicPath);
  }
  if (fs.existsSync(filePath + '.html') && fs.statSync(filePath + '.html').isFile()) {
    return sendFile(res, filePath + '.html');
  }

  // Check location aliases (e.g. /nainital -> /locations/nainital.html)
  const cleanName = pathname.replace(/^\/+/, '').replace(/\.html$/, '');
  if (LOCATIONS.includes(cleanName) && fs.existsSync(STATIC_FILES[`locations/${cleanName}.html`])) {
    return sendFile(res, STATIC_FILES[`locations/${cleanName}.html`]);
  }

  return send404(res);
});

server.listen(PORT, () => {
  console.log(`CityHaldwani.com server running at http://localhost:${PORT}`);
});
