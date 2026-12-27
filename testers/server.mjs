import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_DATA_DIR =
  process.env.PSALTER_DATA_DIR || '/home/jonathan/corework/rust/crates/core/data';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const PSALM_FILE_RE = /^[a-z0-9]+\.psalm$/i;
const TUNE_FILE_RE = /^[a-z0-9]+\.tune$/i;

function sendText(res, status, contentType, body) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

function countFiles(dir, ext) {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith(ext)).length;
  } catch {
    return 0;
  }
}

function safeResolve(baseDir, relPath) {
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, relPath);
  if (resolved === normalizedBase || resolved.startsWith(normalizedBase + path.sep)) {
    return resolved;
  }
  return null;
}

function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT' || err.code === 'EISDIR') {
        sendText(res, 404, 'text/plain; charset=utf-8', 'Not Found');
      } else {
        sendText(res, 500, 'text/plain; charset=utf-8', 'Internal Server Error');
      }
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

/**
 * Creates a lightweight HTTP dev server for the interactive tester pages.
 * Serves:
 * - `/api/status`: corpus availability and counts
 * - `/psalms/:file`: raw `.psalm` files from `dataDir/psalms`
 * - `/tunes/:file`: raw `.tune` files from `dataDir/tunes`
 * - `/packages/*`: built ESM packages and CSS stylesheets
 * - `/*`: static files from `testers/`
 */
export function createTestersServer(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? DEFAULT_ROOT_DIR);
  const dataDir = path.resolve(options.dataDir ?? DEFAULT_DATA_DIR);
  const testersDir = path.join(rootDir, 'testers');
  const packagesDir = path.join(rootDir, 'packages');
  const psalmsDir = path.join(dataDir, 'psalms');
  const tunesDir = path.join(dataDir, 'tunes');
  const abcjsBundlePath = path.join(
    rootDir,
    'node_modules',
    '@integrated-psalter',
    'abcjs',
    'dist',
    'abcjs-basic-min.js',
  );

  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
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

    if (pathname === '/api/status') {
      const psalmCount = countFiles(psalmsDir, '.psalm');
      const tuneCount = countFiles(tunesDir, '.tune');
      const dataAvailable = psalmCount > 0 && tuneCount > 0;
      sendText(
        res,
        200,
        'application/json; charset=utf-8',
        JSON.stringify({ dataDir, dataAvailable, psalmCount, tuneCount }),
      );
      return;
    }

    if (pathname.startsWith('/psalms/')) {
      const file = pathname.slice('/psalms/'.length);
      if (!PSALM_FILE_RE.test(file)) {
        sendText(res, 400, 'text/plain; charset=utf-8', 'Invalid psalm filename');
        return;
      }
      const filePath = safeResolve(psalmsDir, file);
      if (!filePath) {
        sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden');
        return;
      }
      fs.readFile(filePath, 'utf8', (err, data) => {
        if (err) {
          sendText(res, 404, 'text/plain; charset=utf-8', 'Psalm not found');
          return;
        }
        sendText(res, 200, 'text/plain; charset=utf-8', data);
      });
      return;
    }

    if (pathname.startsWith('/tunes/')) {
      const file = pathname.slice('/tunes/'.length);
      if (!TUNE_FILE_RE.test(file)) {
        sendText(res, 400, 'text/plain; charset=utf-8', 'Invalid tune filename');
        return;
      }
      const filePath = safeResolve(tunesDir, file);
      if (!filePath) {
        sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden');
        return;
      }
      fs.readFile(filePath, 'utf8', (err, data) => {
        if (err) {
          sendText(res, 404, 'text/plain; charset=utf-8', 'Tune not found');
          return;
        }
        sendText(res, 200, 'text/plain; charset=utf-8', data);
      });
      return;
    }

    if (pathname === '/packages/abcjs/dist/index.js') {
      fs.readFile(abcjsBundlePath, 'utf8', (err, umd) => {
        if (err) {
          sendText(res, 404, 'text/plain; charset=utf-8', 'Not Found');
          return;
        }
        const esm = `const module = { exports: {} };\nconst exports = module.exports;\n${umd}\nconst abcjs = module.exports;\nexport default abcjs;\n`;
        sendText(res, 200, 'text/javascript; charset=utf-8', esm);
      });
      return;
    }

    if (pathname.startsWith('/packages/')) {
      const rel = pathname.slice('/packages/'.length);
      const resolved = safeResolve(packagesDir, rel);
      if (!resolved) {
        sendText(res, 403, 'text/plain; charset=utf-8', 'Forbidden');
        return;
      }
      serveStaticFile(res, resolved);
      return;
    }

    const rel = pathname.replace(/^\/+/, '');
    const resolved = safeResolve(testersDir, rel);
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
      serveStaticFile(res, path.join(resolved, 'index.html'));
      return;
    }

    serveStaticFile(res, resolved);
  });
}

const isMain =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === __filename;

if (isMain) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 4173);
  const dataDir = path.resolve(DEFAULT_DATA_DIR);
  const server = createTestersServer({ rootDir: DEFAULT_ROOT_DIR, dataDir });

  server.listen(port, host, () => {
    const base = `http://${host}:${port}`;
    const psalmCount = countFiles(path.join(dataDir, 'psalms'), '.psalm');
    const tuneCount = countFiles(path.join(dataDir, 'tunes'), '.tune');
    console.log(`Integrated Psalter Library Testers running at ${base}/`);
    console.log(`  - Hub:               ${base}/`);
    console.log(`  - Selection CST:     ${base}/selection-cst/`);
    console.log(`  - Selection Context: ${base}/selection-context/`);
    console.log(`  - Render Text:       ${base}/render-text/`);
    console.log(`  - Render Staff:      ${base}/render-staff/`);
    console.log(
      `Data dir: ${dataDir} (${psalmCount} psalms, ${tuneCount} tunes)`,
    );
  });
}
