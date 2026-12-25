# `TuneCompiler` API Reference

Import path: `@integrated-psalter/data/tune-compiler` (or `src/tune-compiler/index.ts`, or root barrel).

`TuneCompiler` is **100% pure and synchronous** — zero network requests, zero IndexedDB access, and zero Top-Level `await`. It mirrors `Tune`'s return types directly, accepting a raw ABC string instead of fetching a tune by slug.

## 1:1 Parity With `Tune`

| Capability | `Tune` (async, fetches by slug) | `TuneCompiler` (sync, takes `abc: string`) | Return Type |
| --- | --- | --- | --- |
| Parsed tune data | `loadTune(slug)` | `compileTune(abc, index?, options?)` | `TuneData` |
| Serialized `.tune` text | `loadTuneRaw(slug)` | `compileTuneRaw(abc, index?, options?)` | `string` |
| Metadata entry | `getTuneInfo(slug)` | `compileTuneInfo(abc, index?, options?)` | `TuneIndexEntry` |
| Recommendations | `getTuneRecommendations(slug)` | `compileTuneRecommendations(abc, index?, options?)` | `string[]` |
| All `T:` instances | — | `compileTuneAll(abc, options?)` | `readonly CompiledTuneInstance[]` |

## Additional Exports

- `compileAbc(abc, options?)` — Full compilation result (`composer`, `origin`, `metreString`, `abcHeader`, `instances`, `recommendations`).
- `compileAbcTune` — Alias of `compileTune`.
- `compileStaffLine(rawBody)` — Compiles a single ABC voice line (inserts `\` skip markers, counts syllables, detects extended feminine endings).
- `compileWords(wordsSrc, metre, systemLengths)` — Compiles a `%%words` specification into `TuneWords[]`.
- `formatTuneFile(params)` — Serializes tune sections into canonical `.tune` text.
- `parseTuneMetre(input)` / `formatTuneMetre(tm)` / `getMetreBase(str)` / `lineBeats(str, char)` / `defaultWordsSpec(str)`.
- `slugifyTuneName(name)` — NFKD-normalized lowercase ASCII alphanumeric slugifier.
- Recommendation helpers: `parseRecommendationFile`, `parseTuneRecDirective`, `formatPsalmRecommendation`, `formatTuneRecommendation`, `deduplicateRecommendations`.
- `AbcCompileError` — Error thrown on invalid ABC input or syllable count mismatch.

## `CompileAbcOptions`

| Option | Default | Description |
| --- | --- | --- |
| `strictBarlines` | `false` | Require every `[V:*]` line to end with `\|\|` or `\|]`. |
| `preserveExtendedFeTab` | `false` | Preserve legacy trailing `\t` on lines with extended feminine endings. |

## Example

```ts
import {
  compileTune,
  compileTuneInfo,
  compileTuneRaw,
  compileTuneRecommendations,
} from '@integrated-psalter/data/tune-compiler';

const info = compileTuneInfo(rawAbc);              // TuneIndexEntry
const recs = compileTuneRecommendations(rawAbc);   // string[]
const raw = compileTuneRaw(rawAbc);                // .tune file text
const tune = compileTune(rawAbc);                  // TuneData
```
