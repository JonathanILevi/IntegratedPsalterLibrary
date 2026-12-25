import { describe, expect, it, vi } from 'vitest';
import { waitForBackgroundCheck } from '../src/internal/remote.js';
import { storeClear } from '../src/internal/storage.js';
import type { DataManifest, PsalmCatalog, TuneCatalog } from '../src/internal/types.js';

const SAMPLE_PSALM = `subtitle: A Psalm of David.
metre: CM
from_verses: 1
to_verses: 1

---

{1}The Lord's my shepherd, I'll not want.
He makes me down to lie.
In pastures green: he leadeth me
the quiet waters by.
`;

const SAMPLE_TUNE = `title: Crimond <FCC>
composer: Jessie Seymour Irvine
origin: 1872
metre: CM

---

M:3/4
L:1/4
K:Fmaj

---

words: 12
F | A2G | F2E | D2D | C2 || F | G2A | B2A | G2 ||
C | C2C | D2C | B,2B, | A,2 || C | E2F | F2F | E2 ||
A, | F,2G, | A,2A, | F,2F, | F,2 || A, | C2C | D2C | C2 ||
F, | F,2E, | D,2A,, | B,,2B,, | F,2 || F, | C,2F, | B,,2F, | C,2 ||
`;

function makeCatalogs(extraTuneSlug?: string): { psalms: PsalmCatalog; tunes: TuneCatalog } {
  const infos: Record<string, TuneCatalog['infos'][string]> = {
    crimondfcc: {
      slug: 'crimondfcc',
      name: 'Crimond <FCC>',
      title: 'Crimond <FCC>',
      aliases: ['crimondfcc'],
      keywords: [],
      composer: 'Jessie Seymour Irvine',
      origin: '1872',
      metre: 'CM',
    },
  };
  const aliases: Record<string, string> = { crimondfcc: 'crimondfcc' };
  if (extraTuneSlug) {
    infos[extraTuneSlug] = {
      slug: extraTuneSlug,
      name: 'New Tune',
      title: 'New Tune',
      aliases: [extraTuneSlug],
      keywords: [],
      composer: '',
      origin: '',
      metre: 'CM',
    };
    aliases[extraTuneSlug] = extraTuneSlug;
  }
  return {
    psalms: {
      names: ['23'],
      infos: {
        '23': {
          subtitle: 'A Psalm of David.',
          metre: 'CM',
          fromVerses: ['1'],
          toVerses: ['1'],
          parts: [],
        },
      },
    },
    tunes: {
      slugs: Object.keys(infos).sort(),
      infos,
      aliases,
      recommendations: {
        byPsalm: { '23': [['crimondfcc']] },
        byTune: { crimondfcc: [['23']] },
      },
    },
  };
}

function makeManifest(overrides: Partial<DataManifest> = {}): DataManifest {
  const psalmsHash = overrides.psalmsHash ?? 'p1';
  const tunesHash = overrides.tunesHash ?? 't1';
  const psalmsIndexHash = overrides.psalmsIndexHash ?? 'pi1';
  const tunesIndexHash = overrides.tunesIndexHash ?? 'ti1';
  return {
    schemaVersion: 1,
    version: '1.0.0',
    build: 1,
    generatedAt: '2026-12-25T00:00:00.000Z',
    psalmsCount: 1,
    tunesCount: 1,
    psalmsHash,
    tunesHash,
    psalmsIndexHash,
    tunesIndexHash,
    bundles: {
      psalms: `/bundles/psalms.${psalmsHash}.json`,
      tunes: `/bundles/tunes.${tunesHash}.json`,
    },
    index: {
      psalms: `/index/psalms.${psalmsIndexHash}.json`,
      tunes: `/index/tunes.${tunesIndexHash}.json`,
    },
    ...overrides,
  };
}

describe('offline-first catalog loading & background update check', () => {
  it('loads cold cache, serves warm cache instantly offline-first, updates in background with reload event, and syncs bundles', async () => {
    await storeClear();

    const state = {
      online: true,
      manifestMissing: false,
      hangFetch: false,
      manifest: makeManifest(),
      catalogs: makeCatalogs(),
      psalmsBundle: { '23': SAMPLE_PSALM } as Record<string, string>,
      tunesBundle: { crimondfcc: SAMPLE_TUNE } as Record<string, string>,
      requests: [] as string[],
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const url = String(input);
      state.requests.push(url);
      if (state.hangFetch) {
        await new Promise<void>((_, reject) => {
          const timer = setTimeout(() => reject(new Error('hung')), 5000);
          init?.signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(new DOMException('Aborted', 'AbortError'));
            },
            { once: true },
          );
        });
      }
      if (!state.online) throw new TypeError('NetworkError: offline');
      if (url.endsWith('/manifest.json')) {
        if (state.manifestMissing) return new Response('not found', { status: 404 });
        return new Response(JSON.stringify(state.manifest), { status: 200 });
      }
      if (url.endsWith('/index/psalms.json')) return new Response(JSON.stringify(state.catalogs.psalms), { status: 200 });
      if (url.endsWith('/index/tunes.json')) return new Response(JSON.stringify(state.catalogs.tunes), { status: 200 });
      if (url.endsWith(state.manifest.index.psalms)) return new Response(JSON.stringify(state.catalogs.psalms), { status: 200 });
      if (url.endsWith(state.manifest.index.tunes)) return new Response(JSON.stringify(state.catalogs.tunes), { status: 200 });
      if (url.endsWith(state.manifest.bundles.psalms)) return new Response(JSON.stringify(state.psalmsBundle), { status: 200 });
      if (url.endsWith(state.manifest.bundles.tunes)) return new Response(JSON.stringify(state.tunesBundle), { status: 200 });
      if (url.endsWith('/psalms/23.psalm')) return new Response(SAMPLE_PSALM, { status: 200 });
      if (url.endsWith('/tunes/crimondfcc.tune')) return new Response(SAMPLE_TUNE, { status: 200 });
      return new Response('not found', { status: 404 });
    };

    let updatedEvents = 0;
    let reloads = 0;
    const target = new EventTarget();
    const origAdd = globalThis.addEventListener;
    const origRemove = globalThis.removeEventListener;
    const origDispatch = globalThis.dispatchEvent;
    const origLocation = (globalThis as { location?: unknown }).location;
    globalThis.addEventListener = target.addEventListener.bind(target) as typeof globalThis.addEventListener;
    globalThis.removeEventListener = target.removeEventListener.bind(target) as typeof globalThis.removeEventListener;
    globalThis.dispatchEvent = target.dispatchEvent.bind(target) as typeof globalThis.dispatchEvent;
    (globalThis as { location?: { reload: () => void } }).location = {
      reload: () => {
        reloads += 1;
      },
    };
    const onUpdated = (e: Event) => {
      e.preventDefault();
      updatedEvents += 1;
    };
    globalThis.addEventListener('psalter:data-updated', onUpdated);

    try {
      // 1. Cold boot: manifest fetched once (deduplicated across psalm & tune TLA) + both catalogs
      vi.resetModules();
      const mod1 = await import('../src/index.js');
      expect(mod1.PSALM_NAMES).toEqual(['23']);
      expect(mod1.TUNE_SLUGS).toEqual(['crimondfcc']);
      expect(mod1.getPsalmInfo('23')?.metre).toBe('CM');
      expect(mod1.resolveTuneSlug('Crimond <FCC>')).toBe('crimondfcc');
      expect(state.requests.filter((u) => u.endsWith('/manifest.json'))).toHaveLength(1);

      // 2. Warm reload while network HANGS: must resolve IMMEDIATELY from cache (offline-first)!
      state.requests = [];
      state.hangFetch = true;
      vi.resetModules();
      const start = Date.now();
      const modPsalmWarm = await import('../src/psalm/index.js');
      const elapsed = Date.now() - start;
      expect(modPsalmWarm.PSALM_NAMES).toEqual(['23']);
      expect(elapsed).toBeLessThan(200);
      state.hangFetch = false;

      // 3. Reload with changed tunesIndexHash: returns cached instantly, background check updates cache & emits reload event
      state.manifest = makeManifest({ build: 2, tunesIndexHash: 'ti2' });
      state.catalogs = makeCatalogs('newtune');
      state.requests = [];
      vi.resetModules();
      const remoteModBg = await import('../src/internal/remote.js');
      const modTuneStale = await import('../src/tune/index.js');
      expect(modTuneStale.TUNE_SLUGS).toEqual(['crimondfcc']);
      await remoteModBg.waitForBackgroundCheck();
      expect(updatedEvents).toBe(1);
      expect(reloads).toBe(0); // prevented by e.preventDefault()
      expect(state.requests.some((u) => u.endsWith(state.manifest.index.tunes))).toBe(true);

      // 4. Next load after background refresh immediately gets updated catalog from cache (even offline!)
      state.online = false;
      vi.resetModules();
      const modTuneFresh = await import('../src/tune/index.js');
      expect(modTuneFresh.TUNE_SLUGS).toEqual(['crimondfcc', 'newtune']);
      expect(modTuneFresh.resolveTuneSlug('New Tune')).toBe('newtune');

      // 5. Cold boot fallback when /manifest.json returns 404 -> uses unhashed /index/*.json
      await storeClear();
      state.online = true;
      state.manifestMissing = true;
      state.requests = [];
      vi.resetModules();
      const modFallback = await import('../src/tune/index.js');
      expect(modFallback.TUNE_SLUGS).toEqual(['crimondfcc', 'newtune']);
      expect(state.requests.some((u) => u.endsWith('/index/tunes.json'))).toBe(true);
      state.manifestMissing = false;

      // 6. Lazy load + offline read via Psalm & Tune
      const p23 = await mod1.loadPsalm('23');
      const tune = await mod1.loadTune('crimondfcc');
      expect(p23.metre).toBe('CM');
      expect(tune.title).toBe('Crimond <FCC>');
      state.online = false;
      expect((await mod1.loadPsalmRaw('23')).length).toBe(SAMPLE_PSALM.length);
      expect((await mod1.loadTuneRaw('crimondfcc')).length).toBe(SAMPLE_TUNE.length);

      // 7. offlineAll / cacheAll, update check, syncIfNeeded, per-bucket status & clear
      state.online = true;
      expect(mod1.cacheAll).toBe(mod1.offlineAll);
      await mod1.offlineAll();
      expect((await mod1.getOfflineStatus()).isComplete).toBe(true);
      expect((await mod1.getPsalmOfflineStatus()).isComplete).toBe(true);
      expect((await mod1.getTuneOfflineStatus()).isComplete).toBe(true);

      state.manifest = makeManifest({ build: 3, tunesIndexHash: 'ti2', tunesHash: 't2' });
      state.tunesBundle = { crimondfcc: SAMPLE_TUNE.replace('1872', '1873') };
      const check = await mod1.checkForUpdates();
      expect(check.hasUpdate).toBe(true);
      expect(check.psalmsChanged).toBe(false);
      expect(check.tunesChanged).toBe(true);

      state.requests = [];
      const sync = await mod1.syncIfNeeded();
      expect(sync.psalmsDownloaded).toBe(false);
      expect(sync.tunesDownloaded).toBe(true);
      expect(state.requests).toHaveLength(2);
      expect((await mod1.loadTune('crimondfcc')).origin).toBe('1873');

      await mod1.clearPsalmCache();
      expect((await mod1.getPsalmOfflineStatus()).isComplete).toBe(false);
      expect((await mod1.getTuneOfflineStatus()).isComplete).toBe(true);

      const ac = new AbortController();
      ac.abort();
      await expect(mod1.offlineAll({ force: true, signal: ac.signal })).rejects.toThrow();

      await mod1.clearOfflineCache();
      expect((await mod1.getOfflineStatus()).isComplete).toBe(false);
    } finally {
      await waitForBackgroundCheck();
      globalThis.removeEventListener('psalter:data-updated', onUpdated);
      globalThis.addEventListener = origAdd;
      globalThis.removeEventListener = origRemove;
      globalThis.dispatchEvent = origDispatch;
      (globalThis as { location?: unknown }).location = origLocation;
      globalThis.fetch = originalFetch;
    }
  });
});
