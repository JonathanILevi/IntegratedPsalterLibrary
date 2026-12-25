import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC_DIR =
  process.env.PSALTER_PUBLIC_DIR ?? '/home/jonathan/IntegratedPsalterData/public';
const DATA_HOST = 'https://v1.data.psalterapp.com';

const originalFetch = globalThis.fetch;

// Serve https://v1.data.psalterapp.com/* from local IntegratedPsalterData/public/
// during Vitest runs so Top-Level await catalogs load instantaneously offline.
globalThis.fetch = async (input, init) => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (urlStr.startsWith(DATA_HOST) && existsSync(join(PUBLIC_DIR, 'manifest.json'))) {
    if (init?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const relPath = new URL(urlStr).pathname.replace(/^\/+/, '');
    const fullPath = join(PUBLIC_DIR, relPath);
    if (!existsSync(fullPath)) {
      return new Response(`Not found: ${relPath}`, { status: 404 });
    }
    const body = readFileSync(fullPath, 'utf8');
    const contentType = relPath.endsWith('.json')
      ? 'application/json; charset=utf-8'
      : 'text/plain; charset=utf-8';
    return new Response(body, { status: 200, headers: { 'Content-Type': contentType } });
  }
  return originalFetch(input, init);
};
