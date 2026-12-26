# `@integrated-psalter/selection`

Lossless CST selection parser, cursor context/editing engine, canonical normalizer, validator, and selection data builder for the Integrated Psalter library (Scottish Metrical Psalter).

## Install

```bash
npm install @integrated-psalter/selection
```

## Subpaths

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/selection` | Re-exports all selection subpaths |
| `@integrated-psalter/selection/cst` | Lossless lexer, CST parser, spans, and tokens (zero dep on `@integrated-psalter/data`) |
| `@integrated-psalter/selection/context` | Cursor-offset `getContext`, `modifyFocus`, `clearTarget` (zero dep on `@integrated-psalter/data`) |
| `@integrated-psalter/selection/normalize` | Canonical CST normalization, version inference, merging, and formatting |
| `@integrated-psalter/selection/concrete` | `ConcreteSelection`, `PsalmTitle`, and typed validation errors |
| `@integrated-psalter/selection/data` | `PsalmSelectionData` and `SelectionData` builders |

## Documentation & Source

- Docs & interactive examples: https://library.psalterapp.com/
- Repository: https://github.com/JonathanILevi/IntegratedPsalterLibrary/tree/main/packages/selection

## License

See [LICENSE.md](./LICENSE.md).
