import type { AbcBuildOptions } from '../abc/index.js';
import { scaleAbcjs } from './scale.js';
import {
  resolveAbcjs,
  type AbcjsLike,
  type AbcjsRenderOptions,
  type AbcjsTuneObject,
} from './types.js';

export * from './types.js';
export * from './scale.js';
export * from './animator.js';
export * from './seeker.js';

/** Options for rendering ABC notation via `abcjs`. */
export interface StaffRenderOptions extends Partial<AbcBuildOptions> {
  readonly staffWidth?: number;
  readonly scale?: number;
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
  changeScale(scale: number): void;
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

  const dummyEl = doc.createElement('div');
  doc.body.appendChild(dummyEl);
  let visualObj: AbcjsTuneObject;
  try {
    const rendered = abcjs.renderAbc(dummyEl, abc, renderParams);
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
    const firstSvg = dummyEl.firstElementChild as HTMLElement | null;
    if (firstSvg) {
      firstSvg.removeAttribute('style');
      el = firstSvg;
    } else {
      el = doc.createElement('div');
    }
  }

  el.classList.add('abcjsStaffView');
  el.setAttribute('data-render-mode', 'staff');

  const changeScale = scaleAbcjs(el);
  if (options.scale !== undefined) {
    changeScale(options.scale);
  }

  return { element: el, visualObj, abc, changeScale };
}

/** Resolves `abcjs` and renders an ABC notation string into a detached staff element. */
export async function renderAbc(
  abc: string,
  options: StaffRenderOptions = {},
): Promise<StaffRenderResult> {
  const abcjs = await resolveAbcjs(options.abcjs);
  return renderAbcSync(abc, abcjs, options);
}
