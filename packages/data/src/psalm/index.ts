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
  PsalmCatalog,
} from '../internal/types.js';
import type { Metre } from '../metre/index.js';
import { parsePsalm, type PsalmData, type PsalmPartData } from './parse.js';

export {
  calcLastDynamicMark,
  getLastDynamicMark,
  parsePsalm,
  parsePsalmData,
  PsalmDataError,
  type PsalmData,
  type PsalmDataErrorCode,
  type PsalmPartData,
} from './parse.js';

declare const psalmNameBrand: unique symbol;
/** Verified psalm name guaranteed to exist in {@link PSALM_NAMES} (e.g. `"23"`, `"100a"`, `"119"`). */
export type PsalmName = string & { readonly [psalmNameBrand]: true };

declare const psalmPartBrand: unique symbol;
/** Verified Psalm 119 part number guaranteed to be an integer in `1..=22`. */
export type PsalmPart = number & { readonly [psalmPartBrand]: true };

/** Version designation for psalms with two metrical versions. */
export type PsalmVersion = 'First' | 'Second';

/** Returns the filename/identifier suffix (`'a'` or `'b'`) for a {@link PsalmVersion}. */
export function psalmVersionSuffix(version: PsalmVersion): 'a' | 'b' {
  return version === 'First' ? 'a' : 'b';
}

/** Static metadata for a psalm (loaded from remote catalog via Top-Level `await`). */
export interface PsalmInfo {
  readonly metre: Metre;
  readonly fromVerses: readonly string[];
  readonly toVerses: readonly string[];
  readonly subtitle?: string;
  readonly endtitle?: string;
  readonly parts?: readonly PsalmPartData[];
}

/** Metadata for one of the 22 parts of Psalm 119. */
export interface Psalm119Part {
  readonly name: string;
  readonly stanza: number;
}

// Loaded offline-first (0 ms from cache); background manifest check refreshes if outdated.
const catalog = await loadIndexOfflineFirst<PsalmCatalog>('psalms');

/** Metadata map for every psalm in the active catalog. */
export const PSALM_INFOS: Readonly<Record<string, PsalmInfo>> = catalog.infos;

/** All verified psalm names (163 entries covering Psalms 1–150 including dual versions). */
export const PSALM_NAMES: readonly PsalmName[] = catalog.names as readonly PsalmName[];

const PSALM_NAME_SET: ReadonlySet<string> = new Set(catalog.names);

/** Static metadata for all 22 parts of Psalm 119. */
export const PSALM_119_PARTS: readonly Psalm119Part[] =
  catalog.infos['119']?.parts ?? [];

/** Psalms that have two metrical versions (`a` and `b`). */
export const PSALMS_WITH_VERSIONS: readonly string[] = [
  '6', '25', '45', '50', '67', '70', '100', '102', '124', '136', '143', '145', '148',
];

const PSALMS_WITH_VERSIONS_SET: ReadonlySet<string> = new Set(PSALMS_WITH_VERSIONS);

/** Error thrown when validating an unknown psalm name. */
export class PsalmNameError extends Error {
  readonly input: string;

  constructor(input: string) {
    super(`unknown psalm name: "${input}"`);
    this.name = 'PsalmNameError';
    this.input = input;
  }
}

/** Error thrown when validating an out-of-range Psalm 119 part number. */
export class PsalmPartError extends Error {
  readonly part: number;

  constructor(part: number) {
    super(`psalm part ${part} out of range (must be 1..=22)`);
    this.name = 'PsalmPartError';
    this.part = part;
  }
}

/** Type guard checking whether a string is a valid {@link PsalmName}. */
export function isPsalmName(value: string): value is PsalmName {
  return PSALM_NAME_SET.has(value);
}

/** Validates and returns a {@link PsalmName}, throwing {@link PsalmNameError} if unknown. */
export function parsePsalmName(value: string): PsalmName {
  if (isPsalmName(value)) return value;
  throw new PsalmNameError(value);
}

/** Type guard checking whether a number is a valid {@link PsalmPart} (integer `1..=22`). */
export function isPsalmPart(value: number): value is PsalmPart {
  return Number.isInteger(value) && value >= 1 && value <= 22;
}

/** Validates and returns a {@link PsalmPart}, throwing {@link PsalmPartError} if out of range. */
export function parsePsalmPart(value: number): PsalmPart {
  if (isPsalmPart(value)) return value;
  throw new PsalmPartError(value);
}

/** Retrieves {@link PsalmInfo} metadata for a verified {@link PsalmName}. */
export function getPsalmInfo(psalm: PsalmName): PsalmInfo {
  const info = PSALM_INFOS[psalm];
  if (!info) throw new PsalmNameError(psalm);
  return info;
}

/** Returns the psalm number in the range `1..=150`. */
export function getPsalmNumber(psalm: PsalmName): number {
  const digits = psalm.replace(/[a-zA-Z]+$/, '');
  const n = Number.parseInt(digits, 10);
  return Number.isNaN(n) ? 0 : n;
}

/** Returns the {@link PsalmVersion} (`'First'` for `'a'`, `'Second'` for `'b'`), or `null` if unversioned. */
export function getPsalmVersion(psalm: PsalmName): PsalmVersion | null {
  if (psalm.endsWith('a')) return 'First';
  if (psalm.endsWith('b')) return 'Second';
  return null;
}

/** Returns `true` if the bare psalm number requires a version specifier (`a`/`b`). */
export function psalmNeedsVersion(psalm: string): boolean {
  return PSALMS_WITH_VERSIONS_SET.has(psalm);
}

/** Returns the `[firstVersionMetre, secondVersionMetre]` tuple for a versioned psalm, or `null`. */
export function psalmVersionMetres(psalm: string): readonly [Metre, Metre] | null {
  if (!psalmNeedsVersion(psalm)) return null;
  const p1 = `${psalm}a`;
  const p2 = `${psalm}b`;
  if (!isPsalmName(p1) || !isPsalmName(p2)) return null;
  return [getPsalmInfo(p1).metre, getPsalmInfo(p2).metre];
}

/** Returns the {@link PsalmVersion} matching `metre` for a versioned psalm, or `null`. */
export function psalmVersionFromMetre(psalm: string, metre: Metre): PsalmVersion | null {
  const metres = psalmVersionMetres(psalm);
  if (!metres) return null;
  const [m1, m2] = metres;
  if (m1 === metre) return 'First';
  if (m2 === metre) return 'Second';
  return null;
}

/** Returns `true` if `from` is a valid starting verse for `psalm`. */
export function verseFromValid(from: string, psalm: PsalmName): boolean {
  return getPsalmInfo(psalm).fromVerses.includes(from);
}

/** Returns `true` if `to` is a valid ending verse for `psalm`. */
export function verseToValid(to: string, psalm: PsalmName): boolean {
  return getPsalmInfo(psalm).toVerses.includes(to);
}

/** Returns `true` if both `from` and `to` are valid verse boundaries for `psalm`. */
export function versesValid(from: string, to: string, psalm: PsalmName): boolean {
  return verseFromValid(from, psalm) && verseToValid(to, psalm);
}

/** Loads raw `.psalm` text (IndexedDB/memory cache first, network fallback + cache). */
export function loadPsalmRaw(name: string, signal?: AbortSignal): Promise<string> {
  return loadTextCached('psalms', name, `/psalms/${name}.psalm`, signal);
}

/** Loads and parses a psalm into {@link PsalmData}. */
export async function loadPsalm(name: string, signal?: AbortSignal): Promise<PsalmData> {
  return parsePsalm(await loadPsalmRaw(name, signal));
}

/** Fetches and caches only the requested psalms that are not yet cached. */
export async function prefetchPsalms(
  names: readonly string[],
  signal?: AbortSignal,
): Promise<void> {
  await Promise.all(names.map((name) => loadPsalmRaw(name, signal)));
}

/** Downloads and caches the full psalms bundle (skips when hash already matches). */
export function offlinePsalms(options?: OfflineSyncOptions): Promise<OfflineSyncResult> {
  return syncBuckets(true, false, options);
}

/** Alias for {@link offlinePsalms}. */
export const cacheAllPsalms = offlinePsalms;

/** Returns offline cache status for the psalms bucket. */
export function getPsalmOfflineStatus(): Promise<BucketOfflineStatus> {
  return getBucketOfflineStatus('psalms');
}

/** Clears cached psalm files and psalm sync metadata. */
export function clearPsalmCache(): Promise<void> {
  return clearBucketCache('psalms');
}
