import {
  clearBucketCache,
  getBucketOfflineStatus,
  loadIndexOfflineFirst,
  loadTextCached,
  syncBuckets,
} from '../internal/remote.js';
import type {
  BucketOfflineStatus,
  OfflineSyncOptions,
  OfflineSyncResult,
  TuneCatalog,
} from '../internal/types.js';
import { parseTuneMetre, type TuneMetre } from '../metre/index.js';
import { parseTune, type TuneData } from './parse.js';
import { slugifyTuneName, type TuneSlugString } from './slug.js';

export { slugifyTuneName, type TuneSlugString } from './slug.js';
export {
  getWordsForVoice,
  parseTune,
  parseTuneData,
  TuneDataError,
  type TuneData,
  type TuneDataErrorCode,
  type TuneSystemData,
  type TuneWords,
} from './parse.js';

declare const tuneAliasSlugBrand: unique symbol;
/** Verified tune alias slug guaranteed to exist in {@link TUNE_LIST}. */
export type TuneAliasSlug = string & { readonly [tuneAliasSlugBrand]: true };

declare const tuneSlugBrand: unique symbol;
/** Verified canonical tune slug guaranteed to exist in {@link TUNE_SLUGS}. */
export type TuneSlug = string & { readonly [tuneSlugBrand]: true };

/** Static metadata for a canonical tune (loaded from remote catalog via Top-Level `await`). */
export interface TuneInfo {
  readonly slug: TuneSlug;
  readonly name: string;
  readonly aliases: readonly TuneAliasSlug[];
  readonly keywords: readonly string[];
  readonly composer: string;
  readonly origin: string;
  readonly metre: TuneMetre;
}

// Loaded offline-first (0 ms from cache); background manifest check refreshes if outdated.
const catalog = await loadIndexOfflineFirst<TuneCatalog>('tunes');

const tuneInfoMap: Record<string, TuneInfo> = {};
for (const [slug, entry] of Object.entries(catalog.infos)) {
  tuneInfoMap[slug] = {
    slug: slug as TuneSlug,
    name: entry.name,
    aliases: entry.aliases as readonly TuneAliasSlug[],
    keywords: entry.keywords,
    composer: entry.composer,
    origin: entry.origin,
    metre: parseTuneMetre(entry.metre),
  };
}

/** Metadata map for every canonical tune in the active catalog. */
export const TUNE_INFOS: Readonly<Record<string, TuneInfo>> = tuneInfoMap;

/** Alias slug -> canonical tune slug map in the active catalog. */
export const TUNE_ALIASES: Readonly<Record<string, string>> = catalog.aliases;

const sortedAliases = Object.keys(catalog.aliases).sort();

/** Sorted list of all verified tune alias slugs (including canonical slugs). */
export const TUNE_LIST: readonly TuneAliasSlug[] = sortedAliases as unknown as readonly TuneAliasSlug[];

/** All verified canonical tune slugs (456 entries). */
export const TUNE_SLUGS: readonly TuneSlug[] = catalog.slugs as readonly TuneSlug[];

const TUNE_ALIAS_SET: ReadonlySet<string> = new Set(sortedAliases);
const TUNE_SLUG_SET: ReadonlySet<string> = new Set(catalog.slugs);

/** Error thrown when validating an unknown tune alias slug. */
export class TuneAliasSlugError extends Error {
  readonly alias: string;

  constructor(alias: string) {
    super(`unknown tune alias: "${alias}"`);
    this.name = 'TuneAliasSlugError';
    this.alias = alias;
  }
}

/** Type guard checking whether a string is a valid {@link TuneAliasSlug}. */
export function isTuneAliasSlug(value: string): value is TuneAliasSlug {
  return TUNE_ALIAS_SET.has(value);
}

/** Validates and returns a {@link TuneAliasSlug}, throwing {@link TuneAliasSlugError} if unknown. */
export function parseTuneAliasSlug(value: string): TuneAliasSlug {
  if (isTuneAliasSlug(value)) return value;
  throw new TuneAliasSlugError(value);
}

/** Type guard checking whether a string is a valid canonical {@link TuneSlug}. */
export function isTuneSlug(value: string): value is TuneSlug {
  return TUNE_SLUG_SET.has(value);
}

/** Maps a verified {@link TuneAliasSlug} to its canonical {@link TuneSlug}. */
export function getTuneSlug(alias: TuneAliasSlug): TuneSlug {
  const slug = catalog.aliases[alias];
  if (!slug) throw new TuneAliasSlugError(alias);
  return slug as TuneSlug;
}

/** Retrieves {@link TuneInfo} metadata for a canonical {@link TuneSlug}. */
export function getTuneInfo(slug: TuneSlug): TuneInfo {
  const info = TUNE_INFOS[slug];
  if (!info) throw new TuneAliasSlugError(slug);
  return info;
}

/** Retrieves the {@link TuneMetre} for a canonical {@link TuneSlug}. */
export function getTuneMetre(slug: TuneSlug): TuneMetre {
  return getTuneInfo(slug).metre;
}

/**
 * Convenience helper: slugifies a raw tune name, validates it as an alias,
 * and resolves it to its canonical {@link TuneSlug}.
 */
export function resolveTuneName(name: string): TuneSlug {
  const slugStr: TuneSlugString = slugifyTuneName(name);
  const alias = parseTuneAliasSlug(slugStr);
  return getTuneSlug(alias);
}

/** Non-throwing helper resolving a tune name or alias slug to its canonical slug, or `undefined`. */
export function resolveTuneSlug(nameOrAlias: string): TuneSlug | undefined {
  if (Object.hasOwn(TUNE_ALIASES, nameOrAlias)) {
    return TUNE_ALIASES[nameOrAlias] as TuneSlug;
  }
  const slugified = slugifyTuneName(nameOrAlias);
  return Object.hasOwn(TUNE_ALIASES, slugified) ? (TUNE_ALIASES[slugified] as TuneSlug) : undefined;
}

/** Loads raw `.tune` text (IndexedDB/memory cache first, network fallback + cache). */
export function loadTuneRaw(slug: string, signal?: AbortSignal): Promise<string> {
  return loadTextCached('tunes', slug, `/tunes/${slug}.tune`, signal);
}

/** Loads and parses a tune into {@link TuneData}. */
export async function loadTune(slug: string, signal?: AbortSignal): Promise<TuneData> {
  return parseTune(await loadTuneRaw(slug, signal));
}

/** Fetches and caches only the requested tunes that are not yet cached. */
export async function prefetchTunes(
  slugs: readonly string[],
  signal?: AbortSignal,
): Promise<void> {
  await Promise.all(slugs.map((slug) => loadTuneRaw(slug, signal)));
}

/** Downloads and caches the full tunes bundle (skips when hash already matches). */
export function offlineTunes(options?: OfflineSyncOptions): Promise<OfflineSyncResult> {
  return syncBuckets(false, true, options);
}

/** Alias for {@link offlineTunes}. */
export const cacheAllTunes = offlineTunes;

/** Returns offline cache status for the tunes bucket. */
export function getTuneOfflineStatus(): Promise<BucketOfflineStatus> {
  return getBucketOfflineStatus('tunes');
}

/** Clears cached tune files and tune sync metadata. */
export function clearTuneCache(): Promise<void> {
  return clearBucketCache('tunes');
}
