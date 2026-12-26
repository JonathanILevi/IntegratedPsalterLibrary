# `@integrated-psalter/render-staff`

ABC notation builder, ABCJS SVG staff renderer/scaler/animator/seeker, and Web Audio synthesizer for the Integrated Psalter library (Scottish Metrical Psalter).

## Install

```bash
npm install @integrated-psalter/render-staff
# Optional, for ABCJS rendering and Web Audio playback:
npm install abcjs
```

## Subpaths

| Subpath | Description |
| --- | --- |
| `@integrated-psalter/render-staff` | Re-exports `abc`, `abcjs`, `synth`, and `styles` |
| `@integrated-psalter/render-staff/abc` | Pure `buildAbc`, `calcStaffFormat`, `parseStaffPsalmStanzas`, `toSmallCaps` (zero DOM/`abcjs` deps) |
| `@integrated-psalter/render-staff/abcjs` | `renderAbc`, `renderAbcSync`, `scaleAbcjs`, `createAnimator`, `createSeeker` |
| `@integrated-psalter/render-staff/synth` | `createSynth`, `createSelectionSynth`, `SynthAnimator`, `PlaybackState`, `renderAnimatedStaff` |
| `@integrated-psalter/render-staff/styles` | `STAFF_VIEW_CSS` string and idempotent `injectStaffViewStyles` helper |
| `@integrated-psalter/render-staff/styles.css` | Standalone CSS stylesheet for `.abcjsStaffView` and playback note highlighting |

## Documentation & Source

- Docs & interactive examples: https://library.psalterapp.com/
- Repository: https://github.com/JonathanILevi/IntegratedPsalterLibrary/tree/main/packages/render-staff

## License

See [LICENSE.md](./LICENSE.md).
