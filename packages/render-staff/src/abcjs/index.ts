import { ABC_ATTRIBUTION_LINE, type AbcBuildOptions } from '../abc/index.js';
import {
  resolveAbcjs,
  type AbcjsLike,
  type AbcjsRenderOptions,
  type AbcjsTuneObject,
} from './types.js';

export * from './types.js';
export * from './animator.js';
export * from './seeker.js';

/** Options for rendering ABC notation via `abcjs`. */
export interface StaffRenderOptions extends Partial<AbcBuildOptions> {
  readonly staffWidth?: number;
  readonly oneSvgPerLine?: boolean;
  readonly abcjs?: AbcjsLike;
  readonly document?: Document;
  readonly abcjsOptions?: AbcjsRenderOptions;
}

/** Result of rendering an ABC notation string into a detached staff DOM element. */
export interface StaffRenderResult {
  readonly element: HTMLElement;
  readonly visualObj: AbcjsTuneObject;
  readonly abc: string;
}

function isPsalterAppDomain(doc: Document): boolean {
  const hostname =
    doc.location?.hostname ??
    (typeof globalThis.location !== 'undefined' ? globalThis.location?.hostname : undefined);
  if (!hostname) {
    return false;
  }
  const normalized = hostname.toLowerCase();
  return normalized === 'psalterapp.com' || normalized.endsWith('.psalterapp.com');
}

function createStaffAttributionElement(doc: Document): HTMLElement {
  const attribution = doc.createElement('div');
  attribution.className = 'abcjsStaffView-attribution';
  attribution.appendChild(doc.createTextNode('Rendered using the '));
  const link = doc.createElement('a');
  link.setAttribute('href', 'https://library.psalterapp.com');
  link.appendChild(doc.createTextNode('Integrated Psalter Library'));
  attribution.appendChild(link);
  attribution.appendChild(
    doc.createTextNode(', from psalterapp.com and using tune and text data, by permission.'),
  );
  return attribution;
}

function stripAbcAttributionLine(abc: string): string {
  return abc
    .split(/\r?\n/)
    .filter((line) => line.trim() !== ABC_ATTRIBUTION_LINE)
    .join('\n');
}

/** Converts abcjs's em-based line `dy` on direct-child tspans into absolute user units (iOS Safari resolves SVG em lengths incorrectly under CSS zoom / text autosizing). */
export function absolutizeTextLineSpacing(root: ParentNode): void {
  for (const text of Array.from(root.querySelectorAll('text'))) {
    const size = parseFloat(text.getAttribute('font-size') ?? '');
    if (!Number.isFinite(size) || size <= 0) continue;
    for (const child of Array.from(text.children)) {
      if (child.tagName.toLowerCase() !== 'tspan') continue;
      const dy = child.getAttribute('dy');
      if (!dy || !dy.trim().endsWith('em')) continue;
      const em = parseFloat(dy);
      if (!Number.isFinite(em)) continue;
      child.setAttribute('dy', String(Math.round(em * size * 1000) / 1000));
    }
  }
}

/**
 * Synchronously renders an ABC string using an already-resolved `abcjs` instance.
 */
export function renderAbcSync(
  abc: string,
  abcjs: AbcjsLike,
  options: StaffRenderOptions = {},
): StaffRenderResult {
  const doc =
    options.document ??
    (typeof globalThis.document !== 'undefined' ? globalThis.document : undefined);
  if (!doc) {
    throw new Error(
      'No Document available. Pass `{ document }` when rendering outside a browser.',
    );
  }

  const oneSvgPerLine = options.oneSvgPerLine ?? true;
  const renderParams: AbcjsRenderOptions = {
    staffwidth: options.staffWidth ?? 1000,
    scale: 1,
    oneSvgPerLine,
    expandToWidest: true,
    add_classes: true,
    selectTypes: false,
    ...options.abcjsOptions,
  };

  // Strip the plain-text ABC attribution directive before rendering so we don't
  // duplicate the linked HTML attribution footer appended below the SVG(s).
  const abcForRender = stripAbcAttributionLine(abc);

  const dummyEl = doc.createElement('div');
  doc.body.appendChild(dummyEl);
  let visualObj: AbcjsTuneObject;
  try {
    const rendered = abcjs.renderAbc(dummyEl, abcForRender, renderParams);
    visualObj = rendered[0] ?? {
      noteTimings: [],
      millisecondsPerMeasure: () => 0,
    };
  } finally {
    doc.body.removeChild(dummyEl);
  }

  let el: HTMLElement;
  if (oneSvgPerLine) {
    const wrapper = doc.createElement('div');
    for (const child of Array.from(dummyEl.children)) {
      if (child.firstChild) {
        wrapper.appendChild(child.firstChild);
      }
    }
    el = wrapper;
  } else {
    const wrapper = doc.createElement('div');
    const firstSvg = dummyEl.firstElementChild as HTMLElement | null;
    if (firstSvg) {
      firstSvg.removeAttribute('style');
      wrapper.appendChild(firstSvg);
    }
    el = wrapper;
  }

  absolutizeTextLineSpacing(el);

  el.classList.add('abcjsStaffView');
  el.setAttribute('data-render-mode', 'staff');

  if (!/(^|\.)psalterapp\.com$/.test((doc ?? window).location?.hostname.toLowerCase())) {
    el.appendChild(createStaffAttributionElement(doc));
  }

  return { element: el, visualObj, abc };
}

/** Resolves `abcjs` and renders an ABC notation string into a detached staff element. */
export async function renderAbc(
  abc: string,
  options: StaffRenderOptions = {},
): Promise<StaffRenderResult> {
  const abcjs = await resolveAbcjs(options.abcjs);
  return renderAbcSync(abc, abcjs, options);
}
