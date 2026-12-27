import {
  parseLineStructured,
  type ParserSettings,
  type PsalmNode,
  type TagType,
} from '@integrated-psalter/data/markup';
import { psalmTitleHeader } from '@integrated-psalter/selection/concrete';
import type { PsalmSelectionData } from '@integrated-psalter/selection/data';

/** Stanza indentation strategy for `66 66 88` metre stanzas. */
export type Indent666688 = 'secondHalf' | 'offLines' | 'both';

/** Mode for grouping 4-line stanzas into 8-line paragraph blocks. */
export type StanzaGrouping = 'selection' | 'psalm' | 'none';

/** Configuration options for rendering psalm text views. */
export interface TextRenderOptions {
  readonly dynamics: boolean;
  readonly pronoMarks: boolean;
  readonly selahs: boolean;
  readonly offLineIndent: number;
  readonly lmLineIndent: number;
  readonly indent666688: Indent666688;
  readonly groupStanzas: StanzaGrouping;
}

/** Default text rendering options matching Scottish Metrical Psalter styling. */
export const DEFAULT_TEXT_RENDER_OPTIONS: TextRenderOptions = {
  dynamics: true,
  pronoMarks: false,
  selahs: false,
  offLineIndent: 8,
  lmLineIndent: 0,
  indent666688: 'secondHalf',
  groupStanzas: 'selection',
};

/** Merges partial options with {@link DEFAULT_TEXT_RENDER_OPTIONS}. */
export function resolveTextRenderOptions(
  partial?: Partial<TextRenderOptions>,
): TextRenderOptions {
  if (!partial) {
    return DEFAULT_TEXT_RENDER_OPTIONS;
  }
  return {
    dynamics: partial.dynamics ?? DEFAULT_TEXT_RENDER_OPTIONS.dynamics,
    pronoMarks: partial.pronoMarks ?? DEFAULT_TEXT_RENDER_OPTIONS.pronoMarks,
    selahs: partial.selahs ?? DEFAULT_TEXT_RENDER_OPTIONS.selahs,
    offLineIndent: partial.offLineIndent ?? DEFAULT_TEXT_RENDER_OPTIONS.offLineIndent,
    lmLineIndent: partial.lmLineIndent ?? DEFAULT_TEXT_RENDER_OPTIONS.lmLineIndent,
    indent666688: partial.indent666688 ?? DEFAULT_TEXT_RENDER_OPTIONS.indent666688,
    groupStanzas: partial.groupStanzas ?? DEFAULT_TEXT_RENDER_OPTIONS.groupStanzas,
  };
}

/** Calculates leading indentation (in spaces) for a line according to metre and line index. */
export function calcIndent(
  metre: string,
  lineIdx: number,
  options?: Partial<TextRenderOptions>,
): number {
  const opts = resolveTextRenderOptions(options);

  if (metre === '66 66 88') {
    const mainIndent = opts.offLineIndent;
    const smallIndent = opts.lmLineIndent > 0 ? opts.lmLineIndent : opts.offLineIndent;

    switch (opts.indent666688) {
      case 'secondHalf':
        return lineIdx > 3 ? mainIndent : 0;
      case 'offLines':
        return lineIdx % 2 !== 0 ? smallIndent : 0;
      case 'both': {
        let indent = 0;
        if (lineIdx % 2 !== 0) {
          indent += smallIndent;
        }
        if (lineIdx > 3) {
          indent += mainIndent;
        }
        return indent;
      }
    }
  }

  if (lineIdx % 2 !== 0) {
    return metre === 'LM' || metre === '66 66' ? opts.lmLineIndent : opts.offLineIndent;
  }

  return 0;
}

function getDocument(docObj?: Document): Document {
  const target =
    docObj ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : undefined);
  if (!target) {
    throw new Error(
      'No Document available. Pass a Document instance when rendering outside a browser.',
    );
  }
  return target;
}

function appendNodes(
  parent: HTMLElement,
  nodes: readonly PsalmNode[],
  options: TextRenderOptions,
  docObj: Document,
): void {
  let textBuf = '';

  const flushText = (): void => {
    if (textBuf.length > 0) {
      parent.appendChild(docObj.createTextNode(textBuf));
      textBuf = '';
    }
  };

  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        textBuf += node.value;
        break;
      case 'mark':
        if (node.markType.kind === 'hyphen') {
          // Omitted in text view; keep coalescing adjacent text
        } else if (node.markType.kind === 'space') {
          textBuf += ' ';
        } else if (node.markType.kind === 'emDash') {
          if (options.pronoMarks) {
            flushText();
            const span = docObj.createElement('span');
            span.className = 'textView-mark';
            span.appendChild(docObj.createTextNode('—'));
            parent.appendChild(span);
          }
        } else if (options.pronoMarks) {
          flushText();
          const span = docObj.createElement('span');
          span.className = 'textView-mark';
          span.appendChild(docObj.createTextNode(node.markType.char));
          parent.appendChild(span);
        }
        break;
      case 'tag':
        flushText();
        appendTag(parent, node.tagType, node.children, options, docObj);
        break;
    }
  }

  flushText();
}

function appendTag(
  parent: HTMLElement,
  tagType: TagType,
  children: readonly PsalmNode[],
  options: TextRenderOptions,
  docObj: Document,
): void {
  switch (tagType.kind) {
    case 'verse': {
      const el = docObj.createElement('span');
      el.className = 'textView-verse textView-inlineVerse';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      break;
    }
    case 'dynamic': {
      if (!options.dynamics) return;
      const el = docObj.createElement('i');
      el.className = 'textView-dynamic textView-inlineDynamic';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      parent.appendChild(docObj.createTextNode(' '));
      break;
    }
    case 'addedDynamic': {
      if (!options.dynamics) return;
      const el = docObj.createElement('i');
      el.className = 'textView-dynamic textView-inlineDynamic textView-addedDynamic';
      el.appendChild(docObj.createTextNode('('));
      appendNodes(el, children, options, docObj);
      el.appendChild(docObj.createTextNode(')'));
      parent.appendChild(el);
      parent.appendChild(docObj.createTextNode(' '));
      break;
    }
    case 'pronoMark': {
      if (!options.pronoMarks) return;
      const el = docObj.createElement('span');
      el.className = 'textView-mark';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      break;
    }
    case 'selah': {
      if (!options.selahs) return;
      const el = docObj.createElement('span');
      el.className = 'textView-selah';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      break;
    }
    case 'feminineEnding': {
      const el = docObj.createElement('span');
      el.className = 'textView-feminineEnding';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      break;
    }
    case 'singleCount': {
      const el = docObj.createElement('span');
      el.className = 'textView-singleCount';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      break;
    }
    case 'lordsName': {
      const el = docObj.createElement('span');
      el.className = 'textView-lordsName';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      break;
    }
    case 'smallCaps': {
      const el = docObj.createElement('span');
      el.className = 'textView-smallCaps';
      appendNodes(el, children, options, docObj);
      parent.appendChild(el);
      break;
    }
    case 'staffOnly':
      break;
    case 'textOnly':
    case 'other':
      appendNodes(parent, children, options, docObj);
      break;
  }
}

function buildLineElement(
  line: string,
  indent: number,
  options: TextRenderOptions,
  parserSettings: ParserSettings,
  docObj: Document,
): HTMLElement {
  const parsed = parseLineStructured(line, parserSettings);

  const lineEl = docObj.createElement('span');
  lineEl.className = 'textView-line';

  const verseCol = docObj.createElement('span');
  verseCol.className = 'textView-verseColumn';
  if (parsed.headVerse !== null) {
    const verseEl = docObj.createElement('span');
    verseEl.className = 'textView-verse textView-headVerse';
    const verseNodes =
      parsed.headVerse.kind === 'tag' ? parsed.headVerse.children : [parsed.headVerse];
    appendNodes(verseEl, verseNodes, options, docObj);
    verseCol.appendChild(verseEl);
  }
  lineEl.appendChild(verseCol);

  if (options.dynamics) {
    const dynamicCol = docObj.createElement('span');
    dynamicCol.className = 'textView-dynamicColumn';
    if (parsed.headDynamic !== null) {
      const dynamicEl = docObj.createElement('i');
      if (parsed.headDynamic.kind === 'tag') {
        if (parsed.headDynamic.tagType.kind === 'addedDynamic') {
          dynamicEl.className = 'textView-dynamic textView-headDynamic textView-addedDynamic';
          dynamicEl.appendChild(docObj.createTextNode('('));
          appendNodes(dynamicEl, parsed.headDynamic.children, options, docObj);
          dynamicEl.appendChild(docObj.createTextNode(')'));
        } else {
          dynamicEl.className = 'textView-dynamic textView-headDynamic';
          appendNodes(dynamicEl, parsed.headDynamic.children, options, docObj);
        }
      } else {
        dynamicEl.className = 'textView-dynamic textView-headDynamic';
        appendNodes(dynamicEl, [parsed.headDynamic], options, docObj);
      }
      dynamicCol.appendChild(dynamicEl);
    }
    lineEl.appendChild(dynamicCol);
  }

  const bodyEl = docObj.createElement('span');
  bodyEl.className = 'textView-lineBody';
  if (indent > 0) {
    bodyEl.appendChild(docObj.createTextNode(' '.repeat(indent)));
  }
  appendNodes(bodyEl, parsed.body, options, docObj);
  lineEl.appendChild(bodyEl);

  return lineEl;
}

function appendSubtitleText(parent: HTMLElement, text: string, docObj: Document): void {
  const pattern = /\bLord\b/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(docObj.createTextNode(text.slice(lastIndex, match.index)));
    }
    const span = docObj.createElement('span');
    span.className = 'textView-lordsName';
    span.appendChild(docObj.createTextNode(match[0]));
    parent.appendChild(span);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    parent.appendChild(docObj.createTextNode(text.slice(lastIndex)));
  }
}

/**
 * Renders {@link PsalmSelectionData} into a detached DOM element using safe
 * `createElement`/`createTextNode` calls (no `innerHTML`).
 */
export function renderText(
  data: PsalmSelectionData,
  options?: Partial<TextRenderOptions>,
  docObj?: Document,
): HTMLElement {
  const target = getDocument(docObj);
  const opts = resolveTextRenderOptions(options);
  const parserSettings: ParserSettings = {
    showStaffOnly: false,
    showTextOnly: true,
    showDynamics: opts.dynamics,
    showPronoMarks: opts.pronoMarks,
    showSelahs: opts.selahs,
  };

  const root = target.createElement('div');
  root.className = 'textView';
  root.setAttribute('data-renderMode', 'text');

  if (data.title.psalmTitle.length === 0 && data.stanzas.length === 0) {
    root.appendChild(target.createElement('div'));
  } else {
    const titleArea = target.createElement('div');
    titleArea.className = 'textView-titleArea';

    const h1 = target.createElement('h1');
    h1.className = 'textView-title';
    h1.appendChild(target.createTextNode(psalmTitleHeader(data.title)));
    titleArea.appendChild(h1);

    const version = data.title.longPsalmTitle?.version ?? null;
    if (version === 'First' || version === 'Second') {
      const prefix = version === 'First' ? 'First Version' : 'Second Version';
      const versionTitle = data.metre.length === 0 ? prefix : `${prefix}, ${data.metre}`;
      const h2 = target.createElement('h2');
      h2.className = 'textView-versionTitle';
      h2.appendChild(target.createTextNode(versionTitle));
      titleArea.appendChild(h2);
    }

    for (const sub of data.subtitles) {
      const h6 = target.createElement('h6');
      h6.className = 'textView-subtitle';
      appendSubtitleText(h6, sub, target);
      titleArea.appendChild(h6);
    }

    root.appendChild(titleArea);
  }

  const body = target.createElement('div');
  body.className = 'textView-psalmBody';
  body.setAttribute('data-dynamics', opts.dynamics ? 'true' : 'false');

  const totalStanzas = data.stanzas.length;
  let i = 0;

  while (i < totalStanzas) {
    for (const part of data.parts) {
      if (part.stanza === i) {
        const partArea = target.createElement('div');
        partArea.className = 'textView-partTitleArea';
        const h3 = target.createElement('h3');
        h3.className = 'textView-partTitle';
        h3.appendChild(target.createTextNode(part.name));
        partArea.appendChild(h3);
        body.appendChild(partArea);
      }
    }

    const canGroup =
      i + 1 < totalStanzas &&
      data.metre !== '66 66 88' &&
      opts.groupStanzas !== 'none' &&
      !data.parts.some((p) => p.stanza === i + 1);

    const stanzaEl = target.createElement('p');
    stanzaEl.className = 'textView-stanza';

    if (canGroup) {
      const s1 = data.stanzas[i]!;
      const s2 = data.stanzas[i + 1]!;
      for (let lineIdx = 0; lineIdx < s1.length; lineIdx++) {
        stanzaEl.appendChild(
          buildLineElement(s1[lineIdx]!, calcIndent(data.metre, lineIdx, opts), opts, parserSettings, target),
        );
      }
      for (let lineIdx = 0; lineIdx < s2.length; lineIdx++) {
        stanzaEl.appendChild(
          buildLineElement(s2[lineIdx]!, calcIndent(data.metre, lineIdx, opts), opts, parserSettings, target),
        );
      }
      i += 2;
    } else {
      const stanza = data.stanzas[i]!;
      for (let lineIdx = 0; lineIdx < stanza.length; lineIdx++) {
        stanzaEl.appendChild(
          buildLineElement(stanza[lineIdx]!, calcIndent(data.metre, lineIdx, opts), opts, parserSettings, target),
        );
      }
      i += 1;
    }

    body.appendChild(stanzaEl);
  }

  root.appendChild(body);

  for (const endSub of data.endtitles ?? []) {
    const h6 = target.createElement('h6');
    h6.className = 'textView-subtitle textView-endtitle';
    appendSubtitleText(h6, endSub, target);
    root.appendChild(h6);
  }

  if (!/(^|\.)psalterapp\.com$/.test((target ?? window).location?.hostname.toLowerCase())) {
    const attribution = target.createElement('div');
    attribution.className = 'textView-attribution';
    attribution.appendChild(target.createTextNode('Rendered using the '));
    const link = target.createElement('a');
    link.setAttribute('href', 'https://library.psalterapp.com');
    link.appendChild(target.createTextNode('Integrated Psalter Library'));
    attribution.appendChild(link);
    attribution.appendChild(
      target.createTextNode(', from psalterapp.com and using tune and text data, by permission.'),
    );
    root.appendChild(attribution);
  }

  return root;
}
