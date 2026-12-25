import type {
  BucketOfflineStatus,
  DataManifest,
  OfflineStatus,
  OfflineSyncOptions,
  OfflineSyncResult,
  UpdateCheckResult,
} from './types.js';
import {
  storeClear,
  storeDelete,
  storeGet,
  storeKeys,
  storeSet,
  storeSetMany,
} from './storage.js';

/** Canonical hosted data endpoint. Port/swap this module to target a different host. */
export const BASE_URL = 'https://v1.data.psalterapp.com';

/** Fast timeout (ms) for background manifest update checks. */
export const MANIFEST_TIMEOUT_MS = 400;

/** Timeout (ms) for cold-cache manifest fetch before giving up / falling back. */
export const COLD_MANIFEST_TIMEOUT_MS = 800;

/** Timeout (ms) for catalog index JSON downloads. */
export const INDEX_FETCH_TIMEOUT_MS = 2500;

const BOOT_MANIFEST_TTL_MS = 5000;
const RELOAD_GUARD_KEY = 'psalter:reloadedIndexHash';

const inFlightText: Record<'psalms' | 'tunes', Map<string, Promise<string>>> = {
  psalms: new Map(),
  tunes: new Map(),
};
let manifestInFlight: Promise<DataManifest> | null = null;
let lastManifest: { value: DataManifest; at: number } | null = null;
const indexInFlight: Record<'psalms' | 'tunes', Promise<unknown> | null> = {
  psalms: null,
  tunes: null,
};
const loadedKinds = new Set<'psalms' | 'tunes'>();
let backgroundCheckScheduled = false;
let lastBackgroundCheck: Promise<void> | null = null;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Validates that a parsed JSON value conforms to {@link DataManifest} schema version 1. */
export function isValidManifest(value: unknown): value is DataManifest {
  return (
    isRecord(value) &&
    value.schemaVersion === 1 &&
    typeof value.version === 'string' &&
    (value.build === undefined || typeof value.build === 'number') &&
    typeof value.generatedAt === 'string' &&
    typeof value.psalmsCount === 'number' &&
    typeof value.tunesCount === 'number' &&
    typeof value.psalmsHash === 'string' &&
    typeof value.tunesHash === 'string' &&
    typeof value.psalmsIndexHash === 'string' &&
    typeof value.tunesIndexHash === 'string' &&
    isRecord(value.bundles) &&
    typeof value.bundles.psalms === 'string' &&
    typeof value.bundles.tunes === 'string' &&
    isRecord(value.index) &&
    typeof value.index.psalms === 'string' &&
    typeof value.index.tunes === 'string'
  );
}

function resolveUrl(path: string): string {
  return /^https?:\/\//i.test(path)
    ? path
    : `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function fetchOk(
  path: string,
  signal?: AbortSignal,
  init?: RequestInit,
): Promise<Response> {
  const url = resolveUrl(path);
  const mergedInit: RequestInit | undefined =
    init || signal ? { ...init, ...(signal ? { signal } : {}) } : undefined;
  const resp = await globalThis.fetch(url, mergedInit);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} when fetching ${url}`);
  }
  return resp;
}

/**
 * Fetches and validates `/manifest.json` with `cache: 'no-cache'`.
 * Concurrent callers share a single in-flight request (unless a custom `signal` is supplied).
 */
export function fetchManifest(signal?: AbortSignal): Promise<DataManifest> {
  if (!signal && manifestInFlight) {
    return manifestInFlight;
  }
  const promise = (async () => {
    const raw = await (await fetchOk('/manifest.json', signal, { cache: 'no-cache' })).json();
    if (!isValidManifest(raw)) {
      throw new Error(`Invalid manifest received from ${BASE_URL}/manifest.json`);
    }
    lastManifest = { value: raw, at: Date.now() };
    return raw;
  })().finally(() => {
    if (!signal) manifestInFlight = null;
  });
  if (!signal) manifestInFlight = promise;
  return promise;
}

function isBrowserOffline(): boolean {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav?.onLine === false;
}

function createTimeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}

function getSessionStorage(): Storage | undefined {
  try {
    return (globalThis as { sessionStorage?: Storage }).sessionStorage;
  } catch {
    return undefined;
  }
}

function notifyDataUpdated(manifest: DataManifest): void {
  const hashPair = `${manifest.psalmsIndexHash}:${manifest.tunesIndexHash}`;
  const ss = getSessionStorage();
  try {
    if (ss?.getItem(RELOAD_GUARD_KEY) === hashPair) {
      return;
    }
    ss?.setItem(RELOAD_GUARD_KEY, hashPair);
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions).
  }

  let canceled = false;
  if (typeof CustomEvent === 'function' && typeof globalThis.dispatchEvent === 'function') {
    const evt = new CustomEvent('psalter:data-updated', {
      cancelable: true,
      detail: { manifest },
    });
    globalThis.dispatchEvent(evt);
    canceled = evt.defaultPrevented;
  }
  if (!canceled) {
    const loc = (globalThis as { location?: { reload?: () => void } }).location;
    loc?.reload?.();
  }
}

/**
 * Awaits the currently scheduled background update check (if any).
 * Intended for deterministic testing.
 */
export async function waitForBackgroundCheck(): Promise<void> {
  await Promise.resolve();
  if (lastBackgroundCheck) {
    await lastBackgroundCheck;
  }
}

function scheduleBackgroundUpdateCheck(): void {
  if (backgroundCheckScheduled) return;
  backgroundCheckScheduled = true;
  if (isBrowserOffline()) return;

  queueMicrotask(() => {
    lastBackgroundCheck = (async () => {
      try {
        const manifest = await fetchManifest(createTimeoutSignal(MANIFEST_TIMEOUT_MS));
        let needsReload = false;

        for (const kind of ['psalms', 'tunes'] as const) {
          const [cachedRaw, cachedHash] = await Promise.all([
            storeGet('meta', `index:${kind}`),
            storeGet('meta', `indexHash:${kind}`),
          ]);
          const remoteHash = kind === 'psalms' ? manifest.psalmsIndexHash : manifest.tunesIndexHash;
          if ((cachedRaw !== undefined || loadedKinds.has(kind)) && cachedHash !== remoteHash) {
            const freshRaw = await (
              await fetchOk(manifest.index[kind], createTimeoutSignal(INDEX_FETCH_TIMEOUT_MS))
            ).text();
            // Validate JSON before persisting.
            JSON.parse(freshRaw);
            await storeSetMany('meta', {
              [`index:${kind}`]: freshRaw,
              [`indexHash:${kind}`]: remoteHash,
            });
            if (loadedKinds.has(kind)) {
              needsReload = true;
            }
          }
        }

        // Refresh or invalidate cached content buckets if hashes changed.
        for (const bucket of ['psalms', 'tunes'] as const) {
          const [cachedHash, complete] = await Promise.all([
            storeGet('meta', `${bucket}Hash`),
            storeGet('meta', `${bucket}Complete`),
          ]);
          const remoteHash = bucket === 'psalms' ? manifest.psalmsHash : manifest.tunesHash;
          if (cachedHash !== undefined && cachedHash !== remoteHash) {
            if (complete === 'true') {
              const total = bucket === 'psalms' ? manifest.psalmsCount : manifest.tunesCount;
              await downloadBundle(
                bucket,
                manifest.bundles[bucket],
                remoteHash,
                total,
                createTimeoutSignal(INDEX_FETCH_TIMEOUT_MS),
              );
            } else {
              await storeClear(bucket);
              await storeSet('meta', `${bucket}Hash`, remoteHash);
            }
          }
        }

        if (needsReload) {
          notifyDataUpdated(manifest);
        }
      } catch {
        // Offline, timeout, or unreachable host — silently keep cached data.
      }
    })();
  });
}

/**
 * Loads a catalog index (`psalms` or `tunes`) **offline-first** (0 ms from cache),
 * scheduling a single non-blocking background `/manifest.json` check (400 ms timeout)
 * that updates the cache and triggers a reload if a newer catalog is discovered.
 *
 * On a cold cache miss, fetches `/manifest.json` with an 800 ms timeout and falls
 * back to unhashed `/index/${kind}.json` if `/manifest.json` is unavailable.
 */
export function loadIndexOfflineFirst<T>(kind: 'psalms' | 'tunes'): Promise<T> {
  const existing = indexInFlight[kind];
  if (existing) return existing as Promise<T>;

  const promise = (async () => {
    const cacheKey = `index:${kind}`;
    const hashKey = `indexHash:${kind}`;
    const cachedRaw = await storeGet('meta', cacheKey);

    // Cache hit: return immediately (0 ms) and check for updates in the background.
    if (cachedRaw !== undefined) {
      loadedKinds.add(kind);
      scheduleBackgroundUpdateCheck();
      return JSON.parse(cachedRaw) as T;
    }

    // Cold cache miss.
    loadedKinds.add(kind);
    if (isBrowserOffline()) {
      throw new Error(`Offline and no cached ${kind} catalog available`);
    }

    try {
      const manifest =
        lastManifest && Date.now() - lastManifest.at < BOOT_MANIFEST_TTL_MS
          ? lastManifest.value
          : await fetchManifest(createTimeoutSignal(COLD_MANIFEST_TIMEOUT_MS));
      const remoteHash = kind === 'psalms' ? manifest.psalmsIndexHash : manifest.tunesIndexHash;
      const freshRaw = await (
        await fetchOk(manifest.index[kind], createTimeoutSignal(INDEX_FETCH_TIMEOUT_MS))
      ).text();
      const parsed = JSON.parse(freshRaw) as T;
      await storeSetMany('meta', {
        [cacheKey]: freshRaw,
        [hashKey]: remoteHash,
      });
      return parsed;
    } catch (manifestErr) {
      // Fallback: try unhashed catalog directly if manifest.json is missing/unreachable.
      try {
        const fallbackRaw = await (
          await fetchOk(`/index/${kind}.json`, createTimeoutSignal(COLD_MANIFEST_TIMEOUT_MS))
        ).text();
        const parsed = JSON.parse(fallbackRaw) as T;
        await storeSet('meta', cacheKey, fallbackRaw);
        return parsed;
      } catch {
        throw manifestErr;
      }
    }
  })();

  indexInFlight[kind] = promise;
  promise.catch(() => {
    indexInFlight[kind] = null;
  });
  return promise;
}

/** Alias retained for backwards compatibility. */
export const loadIndexOnlineFirst = loadIndexOfflineFirst;

/** Cache-first text fetch with in-flight deduplication for `.psalm` and `.tune` files. */
export async function loadTextCached(
  bucket: 'psalms' | 'tunes',
  key: string,
  path: string,
  signal?: AbortSignal,
): Promise<string> {
  const cached = await storeGet(bucket, key);
  if (cached !== undefined) {
    return cached;
  }
  const map = inFlightText[bucket];
  const pending = map.get(key);
  if (pending) {
    return pending;
  }
  const promise = fetchOk(path, signal)
    .then((resp) => resp.text())
    .then(async (raw) => {
      await storeSet(bucket, key, raw);
      return raw;
    })
    .finally(() => {
      map.delete(key);
    });
  map.set(key, promise);
  return promise;
}

async function downloadBundle(
  bucket: 'psalms' | 'tunes',
  bundlePath: string,
  hash: string,
  total: number,
  signal?: AbortSignal,
): Promise<number> {
  const raw = await (await fetchOk(bundlePath, signal)).json();
  if (!isRecord(raw) || Object.values(raw).some((v) => typeof v !== 'string')) {
    throw new Error(`Invalid ${bucket} bundle format at ${bundlePath}`);
  }
  const entries = raw as Record<string, string>;
  await storeClear(bucket);
  await storeSetMany(bucket, entries);
  await storeSetMany('meta', {
    [`${bucket}Hash`]: hash,
    [`${bucket}Complete`]: 'true',
    [bucket === 'psalms' ? 'totalPsalms' : 'totalTunes']: String(total),
    syncedAt: new Date().toISOString(),
  });
  return Object.keys(entries).length;
}

async function refreshIndex(
  kind: 'psalms' | 'tunes',
  manifest: DataManifest,
  signal?: AbortSignal,
): Promise<void> {
  const remoteHash = kind === 'psalms' ? manifest.psalmsIndexHash : manifest.tunesIndexHash;
  const cachedHash = await storeGet('meta', `indexHash:${kind}`);
  if (cachedHash === remoteHash) return;
  const freshRaw = await (await fetchOk(manifest.index[kind], signal)).text();
  await storeSetMany('meta', {
    [`index:${kind}`]: freshRaw,
    [`indexHash:${kind}`]: remoteHash,
  });
}

export async function syncBuckets(
  wantPsalms: boolean,
  wantTunes: boolean,
  options: OfflineSyncOptions = {},
): Promise<OfflineSyncResult> {
  const { force = false, signal, onProgress } = options;
  const totalSteps = 1 + (wantPsalms ? 1 : 0) + (wantTunes ? 1 : 0);
  let step = 0;

  onProgress?.({ phase: 'manifest', completedSteps: step, totalSteps });
  const manifest = await fetchManifest(signal);
  step += 1;

  const [pHash, tHash, pDone, tDone] = await Promise.all([
    storeGet('meta', 'psalmsHash'),
    storeGet('meta', 'tunesHash'),
    storeGet('meta', 'psalmsComplete'),
    storeGet('meta', 'tunesComplete'),
  ]);

  let psalmsDownloaded = false;
  let tunesDownloaded = false;
  let psalmsCount = manifest.psalmsCount;
  let tunesCount = manifest.tunesCount;

  if (wantPsalms) {
    if (force || pDone !== 'true' || pHash !== manifest.psalmsHash) {
      onProgress?.({ phase: 'psalms', completedSteps: step, totalSteps });
      psalmsCount = await downloadBundle('psalms', manifest.bundles.psalms, manifest.psalmsHash, manifest.psalmsCount, signal);
      psalmsDownloaded = true;
    }
    await refreshIndex('psalms', manifest, signal);
    step += 1;
  }

  if (wantTunes) {
    if (force || tDone !== 'true' || tHash !== manifest.tunesHash) {
      onProgress?.({ phase: 'tunes', completedSteps: step, totalSteps });
      tunesCount = await downloadBundle('tunes', manifest.bundles.tunes, manifest.tunesHash, manifest.tunesCount, signal);
      tunesDownloaded = true;
    }
    await refreshIndex('tunes', manifest, signal);
    step += 1;
  }

  if (wantPsalms && wantTunes) {
    try {
      await (globalThis as { navigator?: { storage?: { persist?: () => Promise<boolean> } } })
        .navigator?.storage?.persist?.();
    } catch {
      // Ignore unsupported or rejected storage persistence requests.
    }
  }

  onProgress?.({ phase: 'done', completedSteps: step, totalSteps });
  return {
    psalmsDownloaded,
    tunesDownloaded,
    psalmsCount,
    tunesCount,
    psalmsCleared: false,
    tunesCleared: false,
    manifest,
  };
}

export async function getBucketOfflineStatus(
  bucket: 'psalms' | 'tunes',
): Promise<BucketOfflineStatus> {
  const totalKey = bucket === 'psalms' ? 'totalPsalms' : 'totalTunes';
  const [keys, hash, done, total, syncedAt] = await Promise.all([
    storeKeys(bucket),
    storeGet('meta', `${bucket}Hash`),
    storeGet('meta', `${bucket}Complete`),
    storeGet('meta', totalKey),
    storeGet('meta', 'syncedAt'),
  ]);
  return {
    isComplete: done === 'true',
    cached: keys.length,
    total: total !== undefined ? Number.parseInt(total, 10) : null,
    hash: hash ?? null,
    syncedAt: syncedAt ?? null,
  };
}

export async function clearBucketCache(bucket: 'psalms' | 'tunes'): Promise<void> {
  const totalKey = bucket === 'psalms' ? 'totalPsalms' : 'totalTunes';
  await storeClear(bucket);
  await Promise.all([
    storeDelete('meta', `${bucket}Hash`),
    storeDelete('meta', `${bucket}Complete`),
    storeDelete('meta', totalKey),
  ]);
}

export async function checkForUpdates(signal?: AbortSignal): Promise<UpdateCheckResult> {
  const manifest = await fetchManifest(signal);
  const [localPsalmsHash, localTunesHash, localPsalmsIndexHash, localTunesIndexHash] =
    await Promise.all([
      storeGet('meta', 'psalmsHash'),
      storeGet('meta', 'tunesHash'),
      storeGet('meta', 'indexHash:psalms'),
      storeGet('meta', 'indexHash:tunes'),
    ]);
  const psalmsChanged = localPsalmsHash !== manifest.psalmsHash;
  const tunesChanged = localTunesHash !== manifest.tunesHash;
  const psalmsIndexChanged = localPsalmsIndexHash !== manifest.psalmsIndexHash;
  const tunesIndexChanged = localTunesIndexHash !== manifest.tunesIndexHash;
  return {
    hasUpdate: psalmsChanged || tunesChanged || psalmsIndexChanged || tunesIndexChanged,
    psalmsChanged,
    tunesChanged,
    psalmsIndexChanged,
    tunesIndexChanged,
    localPsalmsHash: localPsalmsHash ?? null,
    remotePsalmsHash: manifest.psalmsHash,
    localTunesHash: localTunesHash ?? null,
    remoteTunesHash: manifest.tunesHash,
    manifest,
  };
}

export async function syncIfNeeded(options: OfflineSyncOptions = {}): Promise<OfflineSyncResult> {
  const { force = false, signal, onProgress } = options;
  onProgress?.({ phase: 'manifest', completedSteps: 0, totalSteps: 3 });
  const manifest = await fetchManifest(signal);

  const [pHash, tHash, pDone, tDone, pKeys, tKeys] = await Promise.all([
    storeGet('meta', 'psalmsHash'),
    storeGet('meta', 'tunesHash'),
    storeGet('meta', 'psalmsComplete'),
    storeGet('meta', 'tunesComplete'),
    storeKeys('psalms'),
    storeKeys('tunes'),
  ]);

  let psalmsDownloaded = false;
  let tunesDownloaded = false;
  let psalmsCleared = false;
  let tunesCleared = false;
  let psalmsCount = pKeys.length;
  let tunesCount = tKeys.length;

  if (force || pHash !== manifest.psalmsHash) {
    if (pDone === 'true') {
      onProgress?.({ phase: 'psalms', completedSteps: 1, totalSteps: 3 });
      psalmsCount = await downloadBundle('psalms', manifest.bundles.psalms, manifest.psalmsHash, manifest.psalmsCount, signal);
      psalmsDownloaded = true;
    } else {
      if (pKeys.length > 0) {
        await storeClear('psalms');
        psalmsCleared = true;
        psalmsCount = 0;
      }
      await storeSet('meta', 'psalmsHash', manifest.psalmsHash);
    }
  }
  await refreshIndex('psalms', manifest, signal);

  if (force || tHash !== manifest.tunesHash) {
    if (tDone === 'true') {
      onProgress?.({ phase: 'tunes', completedSteps: 2, totalSteps: 3 });
      tunesCount = await downloadBundle('tunes', manifest.bundles.tunes, manifest.tunesHash, manifest.tunesCount, signal);
      tunesDownloaded = true;
    } else {
      if (tKeys.length > 0) {
        await storeClear('tunes');
        tunesCleared = true;
        tunesCount = 0;
      }
      await storeSet('meta', 'tunesHash', manifest.tunesHash);
    }
  }
  await refreshIndex('tunes', manifest, signal);

  onProgress?.({ phase: 'done', completedSteps: 3, totalSteps: 3 });
  return {
    psalmsDownloaded,
    tunesDownloaded,
    psalmsCount,
    tunesCount,
    psalmsCleared,
    tunesCleared,
    manifest,
  };
}

export async function getOfflineStatus(): Promise<OfflineStatus> {
  const [psalms, tunes] = await Promise.all([
    getBucketOfflineStatus('psalms'),
    getBucketOfflineStatus('tunes'),
  ]);
  return {
    isComplete: psalms.isComplete && tunes.isComplete,
    psalmsComplete: psalms.isComplete,
    tunesComplete: tunes.isComplete,
    psalmsCached: psalms.cached,
    tunesCached: tunes.cached,
    totalPsalms: psalms.total,
    totalTunes: tunes.total,
    psalmsHash: psalms.hash,
    tunesHash: tunes.hash,
    syncedAt: psalms.syncedAt ?? tunes.syncedAt,
  };
}

export function clearOfflineCache(): Promise<void> {
  return storeClear();
}
