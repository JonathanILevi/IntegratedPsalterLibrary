import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC_DIR =
  process.env.PSALTER_PUBLIC_DIR ?? '/home/jonathan/IntegratedPsalterData/public';

const urlIdx = process.argv.indexOf('--url');
const remoteUrl = urlIdx !== -1 ? process.argv[urlIdx + 1] : undefined;
let online = true;

if (!remoteUrl && !existsSync(join(PUBLIC_DIR, 'manifest.json'))) {
  console.error(`manifest.json not found in ${PUBLIC_DIR}. Build IntegratedPsalterData first or pass --url <baseUrl>.`);
  process.exit(1);
}

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (!online) throw new TypeError('NetworkError: simulated offline state');
  if (remoteUrl) {
    const target = new URL(String(input));
    const base = new URL(remoteUrl);
    target.protocol = base.protocol;
    target.host = base.host;
    return originalFetch(target, init);
  }
  const relPath = new URL(String(input)).pathname.replace(/^\/+/, '');
  const fullPath = join(PUBLIC_DIR, relPath);
  if (!existsSync(fullPath)) return new Response(`Not found: ${relPath}`, { status: 404 });
  return new Response(readFileSync(fullPath, 'utf8'), { status: 200 });
};

  const {
  PSALM_NAMES,
  TUNE_SLUGS,
  cacheAll,
  checkForUpdates,
  clearOfflineCache,
  getOfflineStatus,
  getPsalmInfo,
  getTuneInfo,
  loadPsalm,
  loadTune,
  prefetch,
  resolveTuneSlug,
  syncIfNeeded,
} = await import('../dist/index.js');
const { getPsalmRecommendations } = await import('../dist/recommendations/index.js');

console.log('=== 1. Synchronous catalogs loaded via Top-Level await ===');
console.log({ psalms: PSALM_NAMES.length, tunes: TUNE_SLUGS.length });
console.log('Psalm 23 info:', getPsalmInfo('23'));
const abbeySlug = resolveTuneSlug('Abbey <FCC>')!;
console.log('Abbey info:', getTuneInfo(abbeySlug));
console.log('Abbey recs (first 5):', getPsalmRecommendations(abbeySlug).slice(0, 5));

console.log('\n=== 2. Lazy fetch & offline read ===');
const psalm23 = await loadPsalm('23');
const abbey = await loadTune(abbeySlug);
console.log(`Loaded Psalm 23 (${psalm23.stanzas.length} stanzas) & ${abbey.title} (${abbey.systems.length} systems)`);
online = false;
console.log(`Re-read Psalm 23 offline: ${(await loadPsalm('23')).stanzas.length === psalm23.stanzas.length ? 'OK' : 'MISMATCH'}`);
online = true;

console.log('\n=== 3. prefetch() & offlineAll() ===');
await prefetch({ psalms: ['1', '100a'], tunes: ['crimondfcc'] });
await cacheAll({ onProgress: (p) => console.log(`  ${p.phase} (${p.completedSteps}/${p.totalSteps})`) });
console.log(await getOfflineStatus());

console.log('\n=== 4. checkForUpdates() & syncIfNeeded() ===');
console.log(await checkForUpdates());
console.log(await syncIfNeeded());

console.log('\n=== 5. clearOfflineCache() ===');
await clearOfflineCache();
console.log(await getOfflineStatus());
