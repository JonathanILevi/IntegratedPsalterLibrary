/** Stylesheet text matching `@integrated-psalter/render-text/styles.css`. */
export const TEXT_VIEW_CSS = `.textView {
  margin: 0;
  text-align: center;
  font-size: 16pt;
}

.textView-psalmBody {
  display: grid;
  grid-template-columns: auto auto 1fr;
  inline-size: fit-content;
  margin-inline: auto;
  padding: 0;
  text-align: start;
  white-space: pre;
}

.textView-psalmBody[data-dynamics="false"] {
  grid-template-columns: auto 1fr;
}

.textView-titleArea {
  margin: 0;
  padding: 0;
}

.textView-title,
.textView-versionTitle,
.textView-subtitle,
.textView-partTitle {
  text-align: center;
}

.textView-titleArea,
.textView-partTitleArea {
  break-inside: avoid;
}

.textView-partTitleArea {
  grid-column: 1 / -1;
}

.textView-titleArea::after,
.textView-partTitleArea::after {
  content: "";
  display: block;
  block-size: 3em;
  margin-block-end: -3em;
}

.textView-title {
  margin-block-end: 0.1em;
  font-size: 2em;
}

.textView-versionTitle {
  margin-block-start: 0.1em;
  margin-block-end: 0.6em;
  font-size: 1.3em;
}

.textView-subtitle {
  margin-block-start: 0.6em;
  font-size: 0.5em;
}

.textView-stanza {
  grid-column: 1 / -1;
  display: grid;
  /* Same-cascade fallback: ignored when subgrid is supported. */
  grid-template-columns: auto auto 1fr;
  grid-template-columns: subgrid;
  padding: 0;
  margin: 0;
  margin-block-end: 1em;
  break-inside: avoid;
}

.textView-psalmBody[data-dynamics="false"] .textView-stanza {
  grid-template-columns: auto 1fr;
  grid-template-columns: subgrid;
}

.textView-line {
  grid-column: 1 / -1;
  display: grid;
  /* Same-cascade fallback: ignored when subgrid is supported. */
  grid-template-columns: auto auto 1fr;
  grid-template-columns: subgrid;
}

.textView-psalmBody[data-dynamics="false"] .textView-line {
  grid-template-columns: auto 1fr;
  grid-template-columns: subgrid;
}

.textView-verseColumn,
.textView-dynamicColumn {
  padding-inline-end: 0.5em;
}

.textView-dynamicColumn {
  text-align: center;
}

.textView-dynamic {
  vertical-align: text-top;
  position: relative;
  inset-block-start: -0.2em;
  font-size: 0.7em;
}

.textView-smallCaps {
  font-variant: small-caps;
}

/* Extension hooks intended to be overridden by consumers. */
.textView-mark {
}

.textView-selah {
}

.textView-feminineEnding {
}

.textView-singleCount {
}

.textView-lordsName {
}

.textView-endtitle {
}

.textView-attribution {
  margin-block-start: 1.5em;
  font-size: 0.5em;
  text-align: center;
  color: inherit;
  opacity: 0.75;
}

.textView-attribution a {
  color: inherit;
  text-decoration: underline;
}
`;

const STYLE_ATTR = 'data-integrated-psalter-styles';
const STYLE_VALUE = 'text-view';

/** Idempotently injects {@link TEXT_VIEW_CSS} into `docObj.head`. */
export function injectTextViewStyles(docObj?: Document): HTMLStyleElement {
  const target = docObj ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : undefined);
  if (!target) {
    throw new Error(
      'No Document available. Pass a Document instance when injecting styles outside a browser.',
    );
  }
  const existing = target.head.querySelector(`style[${STYLE_ATTR}="${STYLE_VALUE}"]`);
  if (existing) {
    return existing as HTMLStyleElement;
  }
  const style = target.createElement('style');
  style.setAttribute(STYLE_ATTR, STYLE_VALUE);
  style.appendChild(target.createTextNode(TEXT_VIEW_CSS));
  target.head.appendChild(style);
  return style;
}
