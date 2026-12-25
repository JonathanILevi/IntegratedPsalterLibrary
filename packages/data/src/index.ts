export * from './metre/index.js';
export * from './psalm/index.js';
export * from './tune/index.js';
export * from './tune-compiler/index.js';
export * from './portion/index.js';
export * from './markup/index.js';

export type {
  BucketOfflineStatus,
  DataManifest,
  OfflineProgress,
  OfflineStatus,
  OfflineSyncOptions,
  OfflineSyncResult,
  PsalmCatalog,
  PsalmCatalogInfo,
  RawRecommendationEntry,
  RecommendationEntry,
  TuneCatalog,
  TuneIndexEntry,
  UpdateCheckResult,
} from './internal/types.js';

export {
  BASE_URL,
  MANIFEST_TIMEOUT_MS,
  checkForUpdates,
  clearOfflineCache,
  fetchManifest,
  getOfflineStatus,
  isValidManifest,
  syncIfNeeded,
} from './internal/remote.js';

import { syncBuckets } from './internal/remote.js';
import type { OfflineSyncOptions, OfflineSyncResult } from './internal/types.js';
import { prefetchPsalms } from './psalm/index.js';
import { prefetchTunes } from './tune/index.js';

/** Downloads and caches both psalm and tune bundles (skips unchanged bundles unless `force: true`). */
export function offlineAll(options?: OfflineSyncOptions): Promise<OfflineSyncResult> {
  return syncBuckets(true, true, options);
}

/** Alias for {@link offlineAll}. */
export const cacheAll = offlineAll;

/** Fetches and caches only the requested psalms and tunes that are not yet cached. */
export async function prefetch(
  items: { readonly psalms?: readonly string[]; readonly tunes?: readonly string[] },
  signal?: AbortSignal,
): Promise<void> {
  await Promise.all([
    items.psalms ? prefetchPsalms(items.psalms, signal) : Promise.resolve(),
    items.tunes ? prefetchTunes(items.tunes, signal) : Promise.resolve(),
  ]);
}

// Note: recommendations are intentionally omitted from the root entry point
// to avoid loading recommendation helpers unless imported from '@integrated-psalter/data/recommendations'.
