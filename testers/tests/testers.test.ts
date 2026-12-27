import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTuneInfo, TUNE_SLUGS } from '@integrated-psalter/data/tune';
import { cstToString, parseCst } from '@integrated-psalter/selection/cst';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestersServer } from '../server.mjs';
import {
  collectTokensWithParent,
  extractTuneBaseName,
  formatCstNodeMeta,
  formatHtmlSnippet,
  getTuneVariations,
  mutateTokenInCst,
  parseNumberAndSuffix,
  tokenRoleClass,
} from '../src/shared.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const DEFAULT_DATA_DIR =
  process.env.PSALTER_DATA_DIR || '/home/jonathan/corework/rust/crates/core/data';
const HAS_CORPUS =
  fs.existsSync(path.join(DEFAULT_DATA_DIR, 'psalms', '23.psalm')) &&
  fs.existsSync(path.join(DEFAULT_DATA_DIR, 'tunes', 'abbeyfcc.tune'));

const TESTER_HTML_PATHS = [
  path.join(ROOT_DIR, 'testers', 'selection-cst', 'index.html'),
  path.join(ROOT_DIR, 'testers', 'selection-context', 'index.html'),
  path.join(ROOT_DIR, 'testers', 'render-text', 'index.html'),
  path.join(ROOT_DIR, 'testers', 'render-staff', 'index.html'),
];

function extractImportMap(htmlPath: string): Record<string, string> {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const match = /<script type="importmap">\s*([\s\S]*?)\s*<\/script>/.exec(html);
  if (!match?.[1]) {
    throw new Error(`No importmap found in ${htmlPath}`);
  }
  const parsed = JSON.parse(match[1]) as { imports: Record<string, string> };
  return parsed.imports;
}

function collectJsFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) {
    return acc;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(full, acc);
    } else if (entry.name.endsWith('.js')) {
      acc.push(full);
    }
  }
  return acc;
}

function collectBareLibraryImports(jsFiles: readonly string[]): Set<string> {
  const specifiers = new Set<string>();
  const importRe = /(?:from|import\s*\(?)\s*['"](@integrated-psalter\/[^'"]+)['"]/g;
  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    let match: RegExpExecArray | null;
    while ((match = importRe.exec(src)) !== null) {
      specifiers.add(match[1]!);
    }
  }
  return specifiers;
}

function rawGet(
  port: number,
  rawPath: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('testers/src/shared helpers', () => {
  it('parses numbers and optional single-character suffixes', () => {
    expect(parseNumberAndSuffix('23')).toEqual({ num: 23, suffix: null });
    expect(parseNumberAndSuffix('100a')).toEqual({ num: 100, suffix: 'a' });
    expect(parseNumberAndSuffix('119ab')).toEqual({ num: 119, suffix: null });
    expect(parseNumberAndSuffix('')).toBeNull();
    expect(parseNumberAndSuffix('abc')).toBeNull();
  });

  it('mutates a CST token in place and updates number metadata', () => {
    const cst = parseCst('Psalm 23:1-4; Belmont');
    const tokens = collectTokensWithParent(cst);
    const psalmIdx = tokens.findIndex((t) => t.token.text === '23');
    expect(psalmIdx).toBeGreaterThan(-1);

    const ok = mutateTokenInCst(cst, psalmIdx, '100a');
    expect(ok).toBe(true);
    expect(cstToString(cst)).toBe('Psalm 100a:1-4; Belmont');

    const updated = collectTokensWithParent(cst)[psalmIdx]!.token;
    expect(updated.kind).toEqual({ kind: 'number', num: 100, suffix: 'a' });
  });

  it('classifies token roles based on enclosing CST node kind', () => {
    const cst = parseCst('Psalm 23:1-4; Belmont #2');
    const tokens = collectTokensWithParent(cst);
    const findRole = (text: string): string => {
      const entry = tokens.find((t) => t.token.text === text);
      if (!entry) throw new Error(`Token "${text}" not found`);
      return tokenRoleClass(entry.token, entry.parentKind);
    };

    expect(findRole('Psalm')).toBe('token-psalm');
    expect(findRole('23')).toBe('token-psalm');
    expect(findRole('1')).toBe('token-verse');
    expect(findRole('4')).toBe('token-verse');
    expect(findRole('Belmont')).toBe('token-tune');
    expect(findRole('2')).toBe('token-tune');
  });

  it('classifies psalm vs verse tokens correctly inside a psalmRange and formats verse nodes', () => {
    const cst = parseCst('Psalm 7:1-9:5; Belmont');
    const tokens = collectTokensWithParent(cst);
    const findRole = (text: string): string => {
      const entry = tokens.find((t) => t.token.text === text);
      if (!entry) throw new Error(`Token "${text}" not found`);
      return tokenRoleClass(entry.token, entry.parentKind);
    };

    expect(findRole('7')).toBe('token-psalm');
    expect(findRole('1')).toBe('token-verse');
    expect(findRole('9')).toBe('token-psalm');
    expect(findRole('5')).toBe('token-verse');
    expect(findRole('Belmont')).toBe('token-tune');

    const verseEntry = tokens.find((t) => t.token.text === '5')!;
    expect(verseEntry.parentKind).not.toBeNull();
    expect(formatCstNodeMeta(verseEntry.parentKind!)).toEqual({
      tagName: 'Verse',
      tagClass: 'node-tag-verse-range',
      detail: 'value="5"',
    });
  });

  it('formats HTML snippets with indentation', () => {
    const raw = '<div class="a"><span>hi</span><p><b>x</b></p></div>';
    const formatted = formatHtmlSnippet(raw);
    expect(formatted).toContain('<div class="a">\n');
    expect(formatted).toContain('  <span>hi</span>\n');
    expect(formatted).toContain('  <p>\n    <b>x</b>\n  </p>\n');
    expect(formatted.trimEnd().endsWith('</div>')).toBe(true);
  });

  it('extracts tune base names and finds multi-variation tunes', () => {
    expect(extractTuneBaseName('Abbey <FCC>')).toBe('Abbey');
    expect(extractTuneBaseName('Belmont')).toBe('Belmont');
    expect(extractTuneBaseName('')).toBe('');

    const variations = getTuneVariations('Abbey');
    expect(variations.length).toBeGreaterThanOrEqual(1);

    // Find a base name with multiple variations in the real dataset
    const counts = new Map<string, number>();
    for (const slug of TUNE_SLUGS) {
      const base = extractTuneBaseName(getTuneInfo(slug).name).toLowerCase();
      counts.set(base, (counts.get(base) ?? 0) + 1);
    }
    const multiEntry = [...counts.entries()].find(([, count]) => count > 1);
    expect(multiEntry).toBeDefined();
    expect(getTuneVariations(multiEntry![0]).length).toBe(multiEntry![1]);
  });
});

describe('testers/server.mjs HTTP integration', () => {
  let server: http.Server;
  let port = 0;

  beforeAll(async () => {
    server = createTestersServer({ rootDir: ROOT_DIR, dataDir: DEFAULT_DATA_DIR });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves hub and all four tester HTML pages', async () => {
    for (const urlPath of [
      '/',
      '/selection-cst/',
      '/selection-context/',
      '/render-text/',
      '/render-staff/',
    ]) {
      const res = await rawGet(port, urlPath);
      expect(res.status, urlPath).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
    }
  });

  it('redirects directory routes without trailing slash', async () => {
    const res = await rawGet(port, '/selection-cst');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/selection-cst/');
  });

  it('serves compiled tester JS modules, stylesheets, and @integrated-psalter/abcjs ESM bundle', async () => {
    for (const jsPath of [
      '/dist/hub.js',
      '/dist/shared.js',
      '/dist/selection-cst.js',
      '/dist/selection-context.js',
      '/dist/render-text.js',
      '/dist/render-staff.js',
      '/packages/abcjs/dist/index.js',
    ]) {
      const res = await rawGet(port, jsPath);
      expect(res.status, jsPath).toBe(200);
      expect(res.headers['content-type']).toContain('text/javascript');
      if (jsPath === '/packages/abcjs/dist/index.js') {
        expect(res.body).toContain('export default abcjs');
      }
    }

    const legacyVendor = await rawGet(port, '/vendor/abcjs-basic-min.js');
    expect(legacyVendor.status).toBe(404);

    for (const cssPath of [
      '/packages/render-text/styles/text-view.css',
      '/packages/render-staff/styles/staff-view.css',
    ]) {
      const css = await rawGet(port, cssPath);
      expect(css.status, cssPath).toBe(200);
      expect(css.headers['content-type']).toContain('text/css');
    }
  });

  it('covers all bare @integrated-psalter/* imports and serves every importmap target', async () => {
    const jsFiles = [
      ...collectJsFiles(path.join(ROOT_DIR, 'packages', 'data', 'dist')),
      ...collectJsFiles(path.join(ROOT_DIR, 'packages', 'selection', 'dist')),
      ...collectJsFiles(path.join(ROOT_DIR, 'packages', 'render-text', 'dist')),
      ...collectJsFiles(path.join(ROOT_DIR, 'packages', 'render-staff', 'dist')),
      ...collectJsFiles(path.join(ROOT_DIR, 'testers', 'dist')),
    ];
    const bareImports = collectBareLibraryImports(jsFiles);

    for (const htmlPath of TESTER_HTML_PATHS) {
      const importMap = extractImportMap(htmlPath);
      for (const spec of bareImports) {
        expect(importMap[spec], `${path.basename(path.dirname(htmlPath))} missing ${spec}`).toBeTruthy();
      }
      for (const [spec, mappedUrl] of Object.entries(importMap)) {
        const res = await rawGet(port, mappedUrl);
        expect(res.status, `${spec} -> ${mappedUrl}`).toBe(200);
        expect(res.headers['content-type']).toContain('text/javascript');
      }
    }
  });

  it('serves /api/status JSON', async () => {
    const res = await rawGet(port, '/api/status');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    const json = JSON.parse(res.body) as {
      dataDir: string;
      dataAvailable: boolean;
      psalmCount: number;
      tuneCount: number;
    };
    expect(typeof json.dataDir).toBe('string');
    expect(typeof json.dataAvailable).toBe('boolean');
    expect(typeof json.psalmCount).toBe('number');
    expect(typeof json.tuneCount).toBe('number');
  });

  it.skipIf(!HAS_CORPUS)('serves .psalm and .tune files when corpus is available', async () => {
    const psalm = await rawGet(port, '/psalms/23.psalm');
    expect(psalm.status).toBe(200);
    expect(psalm.headers['content-type']).toContain('text/plain');
    expect(psalm.body).toContain('---');

    const tune = await rawGet(port, '/tunes/abbeyfcc.tune');
    expect(tune.status).toBe(200);
    expect(tune.headers['content-type']).toContain('text/plain');
    expect(tune.body).toContain('---');
  });

  it('rejects path traversal attempts', async () => {
    for (const badPath of [
      '/psalms/../package.json',
      '/psalms/%2e%2e/package.json',
      '/tunes/../package.json',
      '/packages/../../etc/passwd',
      '/packages/%2e%2e/%2e%2e/etc/passwd',
    ]) {
      const res = await rawGet(port, badPath);
      expect([400, 403, 404], badPath).toContain(res.status);
    }
  });
});
