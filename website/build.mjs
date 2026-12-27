import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const WEBSITE_DIR = __dirname;
const TESTERS_DIR = path.join(ROOT_DIR, 'testers');
const PACKAGES_DIR = path.join(ROOT_DIR, 'packages');
const OUT_DIR = path.join(ROOT_DIR, 'site');

const HOSTED_DATA_BASE = 'https://v1.data.psalterapp.com';
const DOMAIN = 'library.psalterapp.com';

const TESTER_SUBDIRS = [
  'selection-cst',
  'selection-context',
  'render-text',
  'render-staff',
];

const PACKAGE_NAMES = ['data', 'selection', 'render-text', 'render-staff'];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(src, dest) {
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    return;
  }
  ensureDir(dest);
  fs.cpSync(src, dest, { recursive: true });
}

function rewriteTesterHtml(html, isHub) {
  let out = html
    .replaceAll('href="/shared.css"', 'href="/testers/shared.css"')
    .replaceAll('src="/dist/', 'src="/testers/dist/')
    .replaceAll('href="/selection-cst/"', 'href="/testers/selection-cst/"')
    .replaceAll('href="/selection-context/"', 'href="/testers/selection-context/"')
    .replaceAll('href="/render-text/"', 'href="/testers/render-text/"')
    .replaceAll('href="/render-staff/"', 'href="/testers/render-staff/"');

  if (isHub) {
    out = out
      .replace(
        '<span class="badge-pill badge-info">TypeScript ESM · Import Maps</span>',
        '<div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;"><a class="nav-back" href="/">← Docs &amp; Overview</a><span class="badge-pill badge-info">TypeScript ESM · Import Maps</span></div>',
      )
      .replace(
        'Checking /api/status…',
        'Connecting to corpus…',
      )
      .replace(
        'Set <code>PSALTER_DATA_DIR</code> to point the dev server at a different psalm/tune corpus directory.',
        'Static build powered by <code>https://v1.data.psalterapp.com</code> · <a href="/" style="color:var(--accent-hover);">Overview</a> · <a href="/docs/" style="color:var(--accent-hover);">Docs</a> · <a href="/examples/" style="color:var(--accent-hover);">Examples</a>',
      );
  } else {
    out = out.replace(
      '<a class="nav-back" href="/">← All Testers</a>',
      '<a class="nav-back" href="/testers/">← All Testers</a>',
    );
  }

  return out;
}

function rewriteDataUrlsInJs(js) {
  return js
    .replaceAll("psalmBaseUrl: '/psalms'", `psalmBaseUrl: '${HOSTED_DATA_BASE}/psalms'`)
    .replaceAll("tuneBaseUrl: '/tunes'", `tuneBaseUrl: '${HOSTED_DATA_BASE}/tunes'`)
    .replaceAll('psalmBaseUrl: "/psalms"', `psalmBaseUrl: "${HOSTED_DATA_BASE}/psalms"`)
    .replaceAll('tuneBaseUrl: "/tunes"', `tuneBaseUrl: "${HOSTED_DATA_BASE}/tunes"`);
}

function writeStaticHubJs(destPath) {
  const code = `async function loadStatus() {
  const summaryEl = document.getElementById('status-summary');
  const pathEl = document.getElementById('status-path');
  if (!summaryEl || !pathEl) return;

  try {
    const resp = await fetch('/api/status');
    if (!resp.ok) throw new Error('static');
    const status = await resp.json();
    const badge = document.createElement('span');
    if (status.dataAvailable) {
      badge.className = 'badge-pill badge-verified';
      badge.textContent = \`\${status.psalmCount} psalms · \${status.tuneCount} tunes\`;
    } else {
      badge.className = 'badge-pill badge-warning';
      badge.textContent = \`Unavailable (\${status.psalmCount} psalms, \${status.tuneCount} tunes)\`;
    }
    summaryEl.textContent = ' ';
    summaryEl.appendChild(badge);
    pathEl.textContent = status.dataDir;
  } catch {
    const badge = document.createElement('span');
    badge.className = 'badge-pill badge-verified';
    badge.textContent = 'Hosted · v1.data.psalterapp.com';
    summaryEl.textContent = ' ';
    summaryEl.appendChild(badge);
    pathEl.textContent = '${HOSTED_DATA_BASE}';
  }
}

void loadStatus();
`;
  fs.writeFileSync(destPath, code, 'utf8');
}

export function buildSite() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  ensureDir(OUT_DIR);

  // 1. Copy marketing / docs / examples pages & shared assets
  copyFile(path.join(WEBSITE_DIR, 'index.html'), path.join(OUT_DIR, 'index.html'));
  copyFile(path.join(WEBSITE_DIR, 'site.css'), path.join(OUT_DIR, 'site.css'));
  copyFile(path.join(WEBSITE_DIR, 'site.js'), path.join(OUT_DIR, 'site.js'));
  copyDir(path.join(WEBSITE_DIR, 'assets'), path.join(OUT_DIR, 'assets'));
  copyFile(
    path.join(WEBSITE_DIR, 'docs', 'index.html'),
    path.join(OUT_DIR, 'docs', 'index.html'),
  );
  copyFile(
    path.join(WEBSITE_DIR, 'examples', 'index.html'),
    path.join(OUT_DIR, 'examples', 'index.html'),
  );
  copyDir(
    path.join(WEBSITE_DIR, 'playground'),
    path.join(OUT_DIR, 'playground'),
  );
  copyFile(
    path.join(WEBSITE_DIR, 'license', 'index.html'),
    path.join(OUT_DIR, 'license', 'index.html'),
  );

  // 2. Copy raw runnable example files from packages/data/examples
  copyDir(
    path.join(PACKAGES_DIR, 'data', 'examples'),
    path.join(OUT_DIR, 'examples', 'files'),
  );
  const offlineDemoPath = path.join(OUT_DIR, 'examples', 'files', 'browser-offline-demo.html');
  if (fs.existsSync(offlineDemoPath)) {
    const offlineHtml = fs
      .readFileSync(offlineDemoPath, 'utf8')
      .replaceAll("'../dist/index.js'", "'/packages/data/dist/index.js'");
    fs.writeFileSync(offlineDemoPath, offlineHtml, 'utf8');
  }

  // 3. Copy built packages (dist + styles) so importmaps work at /packages/*
  for (const pkg of PACKAGE_NAMES) {
    const pkgSrc = path.join(PACKAGES_DIR, pkg);
    const pkgDest = path.join(OUT_DIR, 'packages', pkg);
    const distSrc = path.join(pkgSrc, 'dist');
    if (!fs.existsSync(distSrc)) {
      throw new Error(
        `Missing build output at ${distSrc}. Run "npm run build" before building the site.`,
      );
    }
    copyDir(distSrc, path.join(pkgDest, 'dist'));
    const stylesSrc = path.join(pkgSrc, 'styles');
    if (fs.existsSync(stylesSrc)) {
      copyDir(stylesSrc, path.join(pkgDest, 'styles'));
    }
  }

  // 4. Wrap @integrated-psalter/abcjs browser bundle as an ES module under /packages/abcjs/dist/index.js
  const abcjsBundle = path.join(
    ROOT_DIR,
    'node_modules',
    '@integrated-psalter',
    'abcjs',
    'dist',
    'abcjs-basic-min.js',
  );
  if (!fs.existsSync(abcjsBundle)) {
    throw new Error(
      `Missing @integrated-psalter/abcjs browser bundle at ${abcjsBundle}. Run "npm install" first.`,
    );
  }
  const abcjsUmd = fs.readFileSync(abcjsBundle, 'utf8');
  const abcjsEsm = `const module = { exports: {} };\nconst exports = module.exports;\n${abcjsUmd}\nconst abcjs = module.exports;\nexport default abcjs;\n`;
  const abcjsOutPath = path.join(OUT_DIR, 'packages', 'abcjs', 'dist', 'index.js');
  ensureDir(path.dirname(abcjsOutPath));
  fs.writeFileSync(abcjsOutPath, abcjsEsm, 'utf8');

  // 5. Copy and rewrite testers/ into /testers/
  const testersOut = path.join(OUT_DIR, 'testers');
  ensureDir(testersOut);
  copyFile(path.join(TESTERS_DIR, 'shared.css'), path.join(testersOut, 'shared.css'));

  const hubHtml = fs.readFileSync(path.join(TESTERS_DIR, 'index.html'), 'utf8');
  fs.writeFileSync(path.join(testersOut, 'index.html'), rewriteTesterHtml(hubHtml, true), 'utf8');

  for (const sub of TESTER_SUBDIRS) {
    const html = fs.readFileSync(path.join(TESTERS_DIR, sub, 'index.html'), 'utf8');
    const outPath = path.join(testersOut, sub, 'index.html');
    ensureDir(path.dirname(outPath));
    fs.writeFileSync(outPath, rewriteTesterHtml(html, false), 'utf8');
  }

  copyDir(path.join(TESTERS_DIR, 'dist'), path.join(testersOut, 'dist'));
  for (const jsFile of ['render-text.js', 'render-staff.js']) {
    const target = path.join(testersOut, 'dist', jsFile);
    if (fs.existsSync(target)) {
      const rewritten = rewriteDataUrlsInJs(fs.readFileSync(target, 'utf8'));
      fs.writeFileSync(target, rewritten, 'utf8');
    }
  }
  writeStaticHubJs(path.join(testersOut, 'dist', 'hub.js'));

  // 6. Custom domain file for static hosts (e.g. GitHub Pages)
  fs.writeFileSync(path.join(OUT_DIR, 'CNAME'), `${DOMAIN}\n`, 'utf8');

  return { outDir: OUT_DIR, abcjsPath: '/packages/abcjs/dist/index.js' };
}

const isMain =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === __filename;

if (isMain) {
  const result = buildSite();
  console.log(`Built ${DOMAIN} static site at ${result.outDir}`);
  console.log('  - /');
  console.log('  - /docs/');
  console.log('  - /examples/');
  console.log('  - /playground/');
  console.log('  - /license/');
  console.log('  - /testers/');
  for (const sub of TESTER_SUBDIRS) {
    console.log(`  - /testers/${sub}/`);
  }
  console.log(`  - ${result.abcjsPath}: generated`);
}
