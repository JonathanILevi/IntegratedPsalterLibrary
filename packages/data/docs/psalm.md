# `Psalm` API Reference

Import path: `@integrated-psalter/data/psalm` (or `src/psalm/index.ts`, or root barrel).

On module evaluation, `Psalm` loads the active `PsalmCatalog` via Top-Level `await` using an online-first `/manifest.json` check (1.5 s timeout with IndexedDB fallback). All catalog exports below are synchronous once the module is imported.

## Synchronous Catalog

| Export | Type | Description |
| --- | --- | --- |
| `PSALM_NAMES` | `readonly string[]` | Ordered list of all psalm names (163 entries). |
| `PSALM_INFOS` | `Readonly<Record<string, PsalmInfo>>` | Metadata (`subtitle`, `metre`, `fromVerses`, `toVerses`, `parts`) keyed by psalm name. |
| `isPsalmName(name)` | `(name: string) => boolean` | Returns `true` if `name` exists in the active catalog. |
| `getPsalmInfo(name)` | `(name: string) => PsalmInfo \| undefined` | Returns metadata for `name`, or `undefined`. |

## Loading & Parsing

| Export | Signature | Description |
| --- | --- | --- |
| `loadPsalmRaw(name, signal?)` | `Promise<string>` | Cache-first fetch of `/psalms/<name>.psalm` (IndexedDB/memory → network + cache). Deduplicates concurrent calls. |
| `loadPsalm(name, signal?)` | `Promise<PsalmData>` | Calls `loadPsalmRaw(name, signal)` and parses via `parsePsalm`. |
| `parsePsalm(raw)` | `PsalmData` | Pure parser (also importable from `src/psalm/parse.ts` without Top-Level `await`). |

## Offlining

| Export | Signature | Description |
| --- | --- | --- |
| `prefetchPsalms(names, signal?)` | `Promise<void>` | Fetches and caches only requested psalms not already cached. |
| `offlinePsalms(options?)` | `Promise<OfflineSyncResult>` | Downloads the hashed psalms bundle (~120 KB gz) into IndexedDB; skips if hash matches. |
| `cacheAllPsalms` | alias of `offlinePsalms` | Alias for `offlinePsalms`. |
| `getPsalmOfflineStatus()` | `Promise<BucketOfflineStatus>` | Reports completeness, cached count, total, hash, and `syncedAt`. |
| `clearPsalmCache()` | `Promise<void>` | Removes cached psalms and psalm sync metadata. |

## Example

```ts
import {
  getPsalmInfo,
  loadPsalm,
  offlinePsalms,
} from '@integrated-psalter/data/psalm';

const info = getPsalmInfo('23');        // synchronous
const data = await loadPsalm('23');     // cache-first fetch + parse
await offlinePsalms();                  // cache all 163 psalms (~120 KB gz)
```
