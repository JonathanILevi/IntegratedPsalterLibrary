import type { Metre } from '../metre/index.js';
import type { PsalmPartData } from '../psalm/parse.js';

/** Compact recommendation entry: `[target]` for entire psalm, or `[target, startStanza, endStanza]`. */
export type RawRecommendationEntry =
  | readonly [target: string]
  | readonly [target: string, start: number, end: number];

/** Normalized psalm<->tune recommendation source record. */
export interface RecommendationEntry {
  readonly psalm: string;
  readonly verses: string;
  readonly tune: string;
  readonly src: string;
}

/** Hosted catalog metadata entry for a psalm. */
export interface PsalmCatalogInfo {
  readonly subtitle: string;
  readonly endtitle?: string;
  readonly metre: Metre;
  readonly fromVerses: readonly string[];
  readonly toVerses: readonly string[];
  readonly parts: readonly PsalmPartData[];
}

/** Hosted psalm catalog payload (`/index/psalms.<hash>.json`). */
export interface PsalmCatalog {
  readonly names: readonly string[];
  readonly infos: Readonly<Record<string, PsalmCatalogInfo>>;
}

/** Hosted catalog metadata entry for a canonical tune. */
export interface TuneIndexEntry {
  readonly slug: string;
  readonly name: string;
  readonly title: string;
  readonly aliases: readonly string[];
  readonly keywords: readonly string[];
  readonly composer: string;
  readonly origin: string;
  readonly metre: string;
}

/** Hosted tune catalog payload (`/index/tunes.<hash>.json`). */
export interface TuneCatalog {
  readonly slugs: readonly string[];
  readonly infos: Readonly<Record<string, TuneIndexEntry>>;
  readonly aliases: Readonly<Record<string, string>>;
  readonly recommendations: {
    readonly byPsalm: Readonly<Record<string, readonly RawRecommendationEntry[]>>;
    readonly byTune: Readonly<Record<string, readonly RawRecommendationEntry[]>>;
  };
}

/** Static dataset manifest published at `/manifest.json` (schema v1). */
export interface DataManifest {
  readonly schemaVersion: 1;
  readonly version: string;
  readonly build?: number;
  readonly generatedAt: string;
  readonly psalmsCount: number;
  readonly tunesCount: number;
  readonly psalmsHash: string;
  readonly tunesHash: string;
  readonly psalmsIndexHash: string;
  readonly tunesIndexHash: string;
  readonly bundles: {
    readonly psalms: string;
    readonly tunes: string;
  };
  readonly index: {
    readonly psalms: string;
    readonly tunes: string;
  };
}

/** Progress update emitted during offline bundle synchronization. */
export interface OfflineProgress {
  readonly phase: 'manifest' | 'psalms' | 'tunes' | 'done';
  readonly completedSteps: number;
  readonly totalSteps: number;
}

/** Options for offline bundle sync helpers. */
export interface OfflineSyncOptions {
  readonly force?: boolean;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: OfflineProgress) => void;
}

/** Offline cache status for a single bucket (`psalms` or `tunes`). */
export interface BucketOfflineStatus {
  readonly isComplete: boolean;
  readonly cached: number;
  readonly total: number | null;
  readonly hash: string | null;
  readonly syncedAt: string | null;
}

/** Snapshot of local offline cache completeness and sync metadata across both buckets. */
export interface OfflineStatus {
  readonly isComplete: boolean;
  readonly psalmsComplete: boolean;
  readonly tunesComplete: boolean;
  readonly psalmsCached: number;
  readonly tunesCached: number;
  readonly totalPsalms: number | null;
  readonly totalTunes: number | null;
  readonly psalmsHash: string | null;
  readonly tunesHash: string | null;
  readonly syncedAt: string | null;
}

/** Result of an offline sync call. */
export interface OfflineSyncResult {
  readonly psalmsDownloaded: boolean;
  readonly tunesDownloaded: boolean;
  readonly psalmsCount: number;
  readonly tunesCount: number;
  readonly psalmsCleared: boolean;
  readonly tunesCleared: boolean;
  readonly manifest: DataManifest;
}

/** Result of comparing local offline hashes against remote `/manifest.json`. */
export interface UpdateCheckResult {
  readonly hasUpdate: boolean;
  readonly psalmsChanged: boolean;
  readonly tunesChanged: boolean;
  readonly psalmsIndexChanged: boolean;
  readonly tunesIndexChanged: boolean;
  readonly localPsalmsHash: string | null;
  readonly remotePsalmsHash: string;
  readonly localTunesHash: string | null;
  readonly remoteTunesHash: string;
  readonly manifest: DataManifest;
}
