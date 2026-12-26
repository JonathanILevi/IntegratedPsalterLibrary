# `@integrated-psalter/render-text`

Framework-agnostic psalm text renderer with CSS Grid/Subgrid column alignment for the Integrated Psalter library (Scottish Metrical Psalter).

## Install

```bash
npm install @integrated-psalter/render-text
```

## Subpaths

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/render-text` | Re-exports `dom` and `styles` |
| `@integrated-psalter/render-text/dom` | Safe vanilla DOM renderer (`renderText`, `calcIndent`, `TextRenderOptions`, no `innerHTML`) |
| `@integrated-psalter/render-text/styles` | `TEXT_VIEW_CSS` string and idempotent `injectTextViewStyles` helper |
| `@integrated-psalter/render-text/styles.css` | Standalone CSS stylesheet using CSS Grid + Subgrid |

## Documentation & Source

- Docs & interactive examples: https://library.psalterapp.com/
- Repository: https://github.com/JonathanILevi/IntegratedPsalterLibrary/tree/main/packages/render-text

## License

See [LICENSE.md](./LICENSE.md).
