# `Tune` API Reference

Import path: `@integrated-psalter/data/tune` (or `src/tune/index.ts`, or root barrel).

On module evaluation, `Tune` loads the active `TuneCatalog` via Top-Level `await` using an online-first `/manifest.json` check (1.5 s timeout with IndexedDB fallback). All catalog and recommendation lookups below are synchronous once imported.

## Synchronous Catalog & Recommendations

| Export | Type | Description |
| --- | --- | --- |
| `TUNE_SLUGS` | `readonly string[]` | Sorted list of canonical tune slugs (456 entries). |
| `TUNE_INFOS` | `Readonly<Record<string, TuneIndexEntry>>` | Metadata (`slug`, `name`, `title`, `aliases`, `keywords`, `composer`, `origin`, `metre`) keyed by canonical slug. |
| `TUNE_ALIASES` | `Readonly<Record<string, string>>` | Alias slug → canonical tune slug map (479 entries). |
| `TUNE_RECOMMENDATIONS` | `Readonly<Record<string, readonly string[]>>` | Recommended psalm selections keyed by canonical tune slug. |
| `PSALM_RECOMMENDATIONS` | `Readonly<Record<string, readonly string[]>>` | Recommended tune selections keyed by psalm name. |
| `isTuneSlug(slug)` | `(slug: string) => boolean` | Returns `true` if `slug` is a canonical tune slug. |
| `isTuneAlias(alias)` | `(alias: string) => boolean` | Returns `true` if `alias` is a known alias slug. |
| `resolveTuneSlug(nameOrAlias)` | `(nameOrAlias: string) => string \| undefined` | Resolves a raw name or alias slug to its canonical slug. |
| `getTuneInfo(slug)` | `(slug: string) => TuneIndexEntry \| undefined` | Returns metadata for `slug`, or `undefined`. |
| `getTuneRecommendations(slug)` | `(slug: string) => readonly string[]` | Returns recommended psalm selections for `slug`. |
| `getPsalmRecommendations(psalm)` | `(psalm: string) => readonly string[]` | Returns recommended tune selections for `psalm`. |

## Loading & Parsing

| Export | Signature | Description |
| --- | --- | --- |
| `loadTuneRaw(slug, signal?)` | `Promise<string>` | Cache-first fetch of `/tunes/<slug>.tune` (IndexedDB/memory → network + cache). Deduplicates concurrent calls. |
| `loadTune(slug, signal?)` | `Promise<TuneData>` | Calls `loadTuneRaw(slug, signal)` and parses via `parseTune`. |
| `parseTune(raw)` | `TuneData` | Pure parser (also importable from `src/tune/parse.ts` without Top-Level `await`). |

## Offlining

| Export | Signature | Description |
| --- | --- | --- |
| `prefetchTunes(slugs, signal?)` | `Promise<void>` | Fetches and caches only requested tunes not already cached. |
| `offlineTunes(options?)` | `Promise<OfflineSyncResult>` | Downloads the hashed tunes bundle (~85 KB gz) into IndexedDB; skips if hash matches. |
| `cacheAllTunes` | alias of `offlineTunes` | Alias for `offlineTunes`. |
| `getTuneOfflineStatus()` | `Promise<BucketOfflineStatus>` | Reports completeness, cached count, total, hash, and `syncedAt`. |
| `clearTuneCache()` | `Promise<void>` | Removes cached tunes and tune sync metadata. |

## Example

```ts
import {
  getTuneInfo,
  getTuneRecommendations,
  loadTune,
  offlineTunes,
  resolveTuneSlug,
} from '@integrated-psalter/data/tune';

const slug = resolveTuneSlug('Abbey <FCC>');  // 'abbeyfcc' (synchronous)
const info = getTuneInfo(slug!);              // TuneIndexEntry (synchronous)
const recs = getTuneRecommendations(slug!);   // string[] (synchronous)
const data = await loadTune(slug!);           // TuneData (cache-first fetch + parse)
await offlineTunes();                         // cache all 456 tunes (~85 KB gz)
```
