# Examples

Runnable examples for `@integrated-psalter/data` (`Psalm`, `Tune`, `TuneCompiler`). Run `npm run build` in the repo root first so `dist/` exists.

| Example | Description | Run command |
| --- | --- | --- |
| [live-abc-compile.ts](./live-abc-compile.ts) | Pure synchronous `TuneCompiler`: `compileTune`, `compileTuneRaw`, `compileTuneInfo`, `compileTuneRecommendations`, `compileTuneAll` | `node --experimental-strip-types packages/data/examples/live-abc-compile.ts` |
| [offline-sync.ts](./offline-sync.ts) | Top-Level `await` catalog load, synchronous lookups, `loadPsalm`/`loadTune`, `prefetch`, `offlineAll`/`cacheAll`, `checkForUpdates`, `syncIfNeeded`, `clearOfflineCache` | `node --experimental-strip-types packages/data/examples/offline-sync.ts` (or `--url https://v1.data.psalterapp.com`) |
| [with-psalter-library.ts](./with-psalter-library.ts) | 1:1 interchangeability between `Tune` and `TuneCompiler` alongside `loadPsalmRaw` / `loadTuneRaw` | `node --experimental-strip-types packages/data/examples/with-psalter-library.ts` |
| [browser-offline-demo.html](./browser-offline-demo.html) | Browser demo using real IndexedDB + TLA catalog loading + live `TuneCompiler` | Serve `packages/data-access/` over HTTP and open `/examples/browser-offline-demo.html` |
