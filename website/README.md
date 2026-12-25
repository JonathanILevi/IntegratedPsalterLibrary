# Integrated Psalter Library Website (`library.psalterapp.com`)

Static documentation, examples, and interactive testers site for the Integrated Psalter Library.

## Build & Preview

From the repository root:

```bash
npm run build:site    # Builds TypeScript packages + outputs static site to ./site/
npm run preview:site  # Serves ./site/ at http://127.0.0.1:4174/
```

## Routes

- `/` — Library overview, architecture pipeline, package cards, and quick start
- `/docs/` — API reference & usage guide for all four `@integrated-psalter/*` packages
- `/examples/` — Copy-ready code examples plus downloadable files from `packages/data/examples/`
- `/testers/` — Interactive browser testers hub (`selection-cst/`, `selection-context/`, `render-text/`, `render-staff/`), built directly from [`../testers`](../testers) and configured to load corpus data from `https://v1.data.psalterapp.com`

## Deploying to `library.psalterapp.com`

Deploy the generated `site/` directory to any static host (GitHub Pages, Cloudflare Pages, Netlify, Firebase Hosting, S3, or Nginx). A `CNAME` file containing `library.psalterapp.com` is generated automatically inside `site/`.

> **Note:** Ensure `node_modules/abcjs/dist/abcjs-basic-min.js` exists before running `npm run build:site` so the Staff Render Tester's `/vendor/abcjs-basic-min.js` bundle is included in `site/vendor/`.
