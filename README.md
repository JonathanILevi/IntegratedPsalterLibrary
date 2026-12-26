# IntegratedPsalterLibrary

Open-source TypeScript monorepo for the Integrated Psalter library (Scottish Metrical Psalter).

## Packages

### `@integrated-psalter/data`

Zero-dependency TypeScript package providing metre/portion/markup domain logic, pure ABC compilation (`tune-compiler`), offline-first Top-Level `await` catalogs (`https://v1.data.psalterapp.com`, 0 ms from IndexedDB + non-blocking 400 ms background update check with auto-reload), Service-Worker-free offlining, and recommendation queries.

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/data` | Re-exports core modules plus `offlineAll`/`cacheAll`, `prefetch`, `checkForUpdates`, `syncIfNeeded`, `getOfflineStatus`, `clearOfflineCache` (omits recommendations) |
| `@integrated-psalter/data/metre` | `Metre`, `MetreDoubleType`, `TuneMetre` parsing and formatting |
| `@integrated-psalter/data/psalm` | TLA-loaded `PSALM_NAMES`/`PSALM_INFOS`, `getPsalmInfo`, verse validation, `loadPsalm`/`loadPsalmRaw`, `parsePsalm`, `offlinePsalms` |
| `@integrated-psalter/data/psalm/parse` | Pure zero-TLA `.psalm` parser (`parsePsalm`/`parsePsalmData`, `calcLastDynamicMark`) |
| `@integrated-psalter/data/tune` | TLA-loaded `TUNE_SLUGS`/`TUNE_LIST`/`TUNE_INFOS`/`TUNE_ALIASES`, alias resolution, `loadTune`/`loadTuneRaw`, `parseTune`, `offlineTunes` |
| `@integrated-psalter/data/tune/parse` | Pure zero-TLA `.tune` parser (`parseTune`/`parseTuneData`, `getWordsForVoice`) |
| `@integrated-psalter/data/tune/slug` | Pure zero-TLA `slugifyTuneName` |
| `@integrated-psalter/data/tune-compiler` | Pure synchronous ABC → `TuneData` compiler (`compileTune`, `compileTuneRaw`, `compileTuneInfo`, `compileTuneRecommendations`, `compileTuneAll`) |
| `@integrated-psalter/data/portion` | `ConcretePortion` and `PsalmPortion` validation and conversion |
| `@integrated-psalter/data/markup` | Psalm line markup tokenizer (`{...}`, `<...>`) and AST parser |
| `@integrated-psalter/data/recommendations` | TLA-loaded psalm↔tune recommendation tables and portion overlap queries |

### `@integrated-psalter/selection`

Lossless CST selection parser, cursor context/editing engine, canonical normalizer, validator, and selection data builder.

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/selection` | Re-exports all selection subpaths |
| `@integrated-psalter/selection/cst` | Lossless lexer, CST parser, spans, and tokens (zero dep on `@integrated-psalter/data`) |
| `@integrated-psalter/selection/context` | Cursor-offset `getContext`, `modifyFocus`, `clearTarget` (zero dep on `@integrated-psalter/data`) |
| `@integrated-psalter/selection/normalize` | Canonical CST normalization, version inference, merging, and formatting |
| `@integrated-psalter/selection/concrete` | `ConcreteSelection`, `PsalmTitle`, and typed validation errors |
| `@integrated-psalter/selection/data` | `PsalmSelectionData` and `SelectionData` builders (stanza slicing, `{D\|...}` carryover, Psalm 119 part remapping) |

### `@integrated-psalter/render-text`

Framework-agnostic psalm text renderer with CSS Grid/Subgrid column alignment (replacing JS width measurement).

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/render-text` | Re-exports `dom` and `styles` |
| `@integrated-psalter/render-text/dom` | Safe vanilla DOM renderer (`renderText`, `calcIndent`, `TextRenderOptions`, no `innerHTML`) |
| `@integrated-psalter/render-text/styles` | `TEXT_VIEW_CSS` string and idempotent `injectTextViewStyles` helper |
| `@integrated-psalter/render-text/styles.css` | Standalone CSS stylesheet using CSS Grid + Subgrid |

### `@integrated-psalter/render-staff`

ABC notation builder, ABCJS SVG staff renderer/scaler/animator/seeker, and Web Audio synthesizer with zero global leaks or prototype mutation.

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/render-staff` | Re-exports `abc`, `abcjs`, `synth`, and `styles` |
| `@integrated-psalter/render-staff/abc` | Pure `buildAbc`, `calcStaffFormat`, `parseStaffPsalmStanzas`, `toSmallCaps` (zero DOM/`abcjs` deps) |
| `@integrated-psalter/render-staff/abcjs` | `renderAbc`, `renderAbcSync`, `scaleAbcjs`, `createAnimator`, `createSeeker` |
| `@integrated-psalter/render-staff/synth` | `createSynth`, `createSelectionSynth`, `SynthAnimator`, `PlaybackState`, `renderAnimatedStaff` |
| `@integrated-psalter/render-staff/styles` | `STAFF_VIEW_CSS` string and idempotent `injectStaffViewStyles` helper |
| `@integrated-psalter/render-staff/styles.css` | Standalone CSS stylesheet for `.abcjsStaffView` and playback note highlighting |

## Interactive Test Pages

Zero-bundler browser ESM test harnesses live under [`testers/`](./testers) and load `@integrated-psalter/*` packages via `<script type="importmap">`:

```bash
npm run dev:testers   # build TypeScript packages + start local server
# or, if already built:
npm run testers
```

By default the server listens at `http://127.0.0.1:4173/`:

- `/` — Hub page showing corpus status (`PSALTER_DATA_DIR`) and links to each tester
- `/selection-cst/` — Selection CST Tester (syntax-highlighted editor, CST hierarchy tree, 2-way token editor, round-trip check, normalizer)
- `/selection-context/` — Selection Context & Live Title Tester (bidirectional Psalm/Part/Version/Verse/Tune menus, focus highlight, clear actions, event logger)
- `/render-text/` — Text Render Tester (parchment/dark paper preview, options switches, live CSS overrides, HTML/details/JSON tabs)
- `/render-staff/` — Staff Render Tester (SATB ABCJS notation, staff format/scale controls, generated ABC tab, click-to-seek, Web Audio synth playback)

Configure host/port/data directory via `HOST`, `PORT`, and `PSALTER_DATA_DIR`.

## Website (`library.psalterapp.com`)

Static documentation, examples, and interactive testers site lives under [`website/`](./website) and builds to `site/`:

```bash
npm run build:site    # build TypeScript packages + static site in ./site/
npm run preview:site  # preview ./site/ at http://127.0.0.1:4174/
```

Routes: `/` (overview), `/docs/` (API docs), `/examples/` (code examples & raw files), and `/testers/` (interactive browser testers backed by `https://v1.data.psalterapp.com`).

## Development

```bash
npm install
npm run build
npm test
```

Full-corpus tests validate against local `.psalm` and `.tune` files via `PSALTER_DATA_DIR` (defaults to `/home/jonathan/corework/rust/crates/core/data` if present, otherwise skipped).

## License

Library code is licensed under [LICENSE.md](./LICENSE.md). Data accessed by default from `https://v1.data.psalterapp.com` is hosted separately and is subject to a different license.
