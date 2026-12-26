# `@integrated-psalter/data`

Zero-dependency TypeScript package providing metre/portion/markup domain logic, pure ABC compilation (`tune-compiler`), offline-first Top-Level `await` catalogs (`https://v1.data.psalterapp.com`), Service-Worker-free offlining, and recommendation queries for the Integrated Psalter library (Scottish Metrical Psalter).

## Install

```bash
npm install @integrated-psalter/data
```

## Subpaths

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/data` | Re-exports core modules plus offline cache helpers (omits recommendations) |
| `@integrated-psalter/data/metre` | `Metre`, `MetreDoubleType`, `TuneMetre` parsing and formatting |
| `@integrated-psalter/data/psalm` | TLA-loaded psalm catalogs, verse validation, `loadPsalm`/`loadPsalmRaw`, `offlinePsalms` |
| `@integrated-psalter/data/psalm/parse` | Pure zero-TLA `.psalm` parser |
| `@integrated-psalter/data/tune` | TLA-loaded tune catalogs, alias resolution, `loadTune`/`loadTuneRaw`, `offlineTunes` |
| `@integrated-psalter/data/tune/parse` | Pure zero-TLA `.tune` parser |
| `@integrated-psalter/data/tune/slug` | Pure zero-TLA `slugifyTuneName` |
| `@integrated-psalter/data/tune-compiler` | Pure synchronous ABC → `TuneData` compiler |
| `@integrated-psalter/data/portion` | `ConcretePortion` and `PsalmPortion` validation and conversion |
| `@integrated-psalter/data/markup` | Psalm line markup tokenizer (`{...}`, `<...>`) and AST parser |
| `@integrated-psalter/data/recommendations` | TLA-loaded psalm↔tune recommendation tables and portion overlap queries |

## Documentation & Source

- Docs & interactive examples: https://library.psalterapp.com/
- Repository: https://github.com/JonathanILevi/IntegratedPsalterLibrary/tree/main/packages/data

## License

This package's source code and compiled output are licensed under [LICENSE.md](./LICENSE.md).

> **Note:** The psalm, tune, and recommendation data accessed by default from `https://v1.data.psalterapp.com` is **not** covered by `LICENSE.md` and is subject to a separate license.
