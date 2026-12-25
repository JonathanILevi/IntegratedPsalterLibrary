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
