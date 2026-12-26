/** Standalone stylesheet for staff notation rendered by `@integrated-psalter/render-staff`. */
export const STAFF_VIEW_CSS = `svg.abcjsStaffView,
.abcjsStaffView > svg {
  display: block;
  margin-inline: auto;
  fill: inherit;
}

.abcjsStaffView path,
.abcjsStaffView text {
  fill: inherit;
}

.abcjs-rhythm {
  font-style: normal;
}

.abcjsStaffView .abcjs-lyric-prefix-1 {
  transform: translateY(-3px);
  fill: #666;
}

/* Size the inner tspan only, so the outer tspan's dy (1.2em) keeps the lyric font's em and rows stay aligned. */
.abcjsStaffView .abcjs-lyric-prefix-1 tspan tspan {
  font-size: 15px;
}

@media not print {
  .abcjsStaffView .-highlight > :not(text) {
    fill: #00b;
  }
}

.abcjsStaffView-attribution {
  margin-block-start: 1em;
  font-size: 0.75em;
  text-align: center;
  color: inherit;
  opacity: 0.75;
}

.abcjsStaffView-attribution a {
  color: inherit;
  text-decoration: underline;
}
`;

const STYLE_ELEMENT_ID = 'integrated-psalter-staff-view-styles';

/** Idempotently injects {@link STAFF_VIEW_CSS} into `document.head`. */
export function injectStaffViewStyles(doc?: Document): HTMLStyleElement | null {
  const target = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : undefined);
  if (!target?.head) {
    return null;
  }
  const existing = target.getElementById(STYLE_ELEMENT_ID);
  if (existing && existing.tagName.toLowerCase() === 'style') {
    return existing as HTMLStyleElement;
  }
  const style = target.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = STAFF_VIEW_CSS;
  target.head.appendChild(style);
  return style;
}
