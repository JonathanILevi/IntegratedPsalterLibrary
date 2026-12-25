import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_DIR = path.resolve(__dirname, '..', 'site');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function safeResolve(baseDir, relPath) {
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, relPath);
  if (resolved === normalizedBase || resolved.startsWith(normalizedBase + path.sep)) {
    return resolved;
  }
  return null;
}

function sendText(res, status, contentType, body) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

function serveFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendText(res, err.code === 'ENOENT' ? 404 : 500, 'text/plain; charset=utf-8', 'Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

export function createSiteServer(siteDir = SITE_DIR) {
  return http.createServer((req, res) => {
    if ((req.method || 'GET') !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed');
      return;
    }

    let url;
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      sendText(res, 400, 'text/plain; charset=utf-8', 'Bad Request');
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      sendText(res, 400, 'text/plain; charset=utf-8', 'Bad Request');
      return;
    }

    const rel = pathname.replace(/^\/+/, '');
    const resolved = safeResolve(siteDir, rel);
    if (!resolved) {
      sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden');
      return;
    }

    let stat;
    try {
      stat = fs.statSync(resolved);
    } catch {
      sendText(res, 404, 'text/plain; charset=utf-8', 'Not Found');
      return;
    }

    if (stat.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(302, {
          Location: `${pathname}/${url.search}`,
          'Cache-Control': 'no-cache',
        });
        res.end();
        return;
      }
      serveFile(res, path.join(resolved, 'index.html'));
      return;
    }

    serveFile(res, resolved);
  });
}

const isMain =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === __filename;

if (isMain) {
  if (!fs.existsSync(SITE_DIR)) {
    console.error(`Site output not found at ${SITE_DIR}. Run "npm run build:site" first.`);
    process.exit(1);
  }
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 4174);
  const server = createSiteServer(SITE_DIR);
  server.listen(port, host, () => {
    const base = `http://${host}:${port}`;
    console.log(`Integrated Psalter Library site preview at ${base}/`);
    console.log(`  - Home:     ${base}/`);
    console.log(`  - Docs:     ${base}/docs/`);
    console.log(`  - Examples: ${base}/examples/`);
    console.log(`  - Testers:  ${base}/testers/`);
  });
}
