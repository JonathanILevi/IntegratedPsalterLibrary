import { isMetre, type Metre } from '../metre/index.js';

export type PsalmDataErrorCode =
  | 'MISSING_SEPARATOR'
  | 'MISSING_FIELD'
  | 'INVALID_METRE'
  | 'INVALID_PART_INDEX'
  | 'INVALID_PART_FORMAT'
  | 'FETCH_ERROR'
  | 'IO_ERROR';

/** Error thrown when parsing or loading `.psalm` data fails. */
export class PsalmDataError extends Error {
  readonly code: PsalmDataErrorCode;
  readonly detail?: string;

  constructor(code: PsalmDataErrorCode, detail?: string) {
    let message: string;
    switch (code) {
      case 'MISSING_SEPARATOR':
        message = "missing '---' separator between header and stanzas";
        break;
      case 'MISSING_FIELD':
        message = `missing required header field: ${detail ?? ''}`;
        break;
      case 'INVALID_METRE':
        message = `invalid metre: "${detail ?? ''}"`;
        break;
      case 'INVALID_PART_INDEX':
        message = `invalid part stanza index: ${detail ?? ''}`;
        break;
      case 'INVALID_PART_FORMAT':
        message = `invalid part format (expected 'part: <stanza> = <name>'): ${detail ?? ''}`;
        break;
      case 'FETCH_ERROR':
        message = `fetch error: ${detail ?? ''}`;
        break;
      case 'IO_ERROR':
        message = `IO error: ${detail ?? ''}`;
        break;
    }
    super(message);
    this.name = 'PsalmDataError';
    this.code = code;
    this.detail = detail;
  }
}

/** Metadata for a Psalm 119 part or division inside a `.psalm` file. */
export interface PsalmPartData {
  readonly stanza: number;
  readonly name: string;
}

/** Parsed content of a `.psalm` file. */
export interface PsalmData {
  readonly subtitle: string;
  readonly endtitle: string;
  readonly metre: Metre;
  readonly fromVerses: readonly string[];
  readonly toVerses: readonly string[];
  readonly parts: readonly PsalmPartData[];
  readonly stanzas: readonly (readonly string[])[];
}

function splitHeaderAndBody(input: string): [string, string] {
  const lfIdx = input.indexOf('\n---\n');
  if (lfIdx !== -1) return [input.slice(0, lfIdx), input.slice(lfIdx + 5)];
  const crlfIdx = input.indexOf('\r\n---\r\n');
  if (crlfIdx !== -1) return [input.slice(0, crlfIdx), input.slice(crlfIdx + 7)];
  if (input.startsWith('---\n')) return ['', input.slice(4)];
  if (input.startsWith('---\r\n')) return ['', input.slice(5)];
  throw new PsalmDataError('MISSING_SEPARATOR');
}

function parseCommaSeparated(val: string): string[] {
  if (val.length === 0) return [];
  return val
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parseStanzas(body: string): string[][] {
  const normalized = body.replaceAll('\r\n', '\n');
  const stanzas: string[][] = [];
  for (const block of normalized.split('\n\n')) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length > 0) stanzas.push(lines);
  }
  return stanzas;
}

/** Parses raw `.psalm` file text into a {@link PsalmData} object. */
export function parsePsalmData(input: string): PsalmData {
  const [headerPart, bodyPart] = splitHeaderAndBody(input);

  let subtitle = '';
  let endtitle = '';
  let metre: Metre | null = null;
  let fromVerses: string[] | null = null;
  let toVerses: string[] | null = null;
  const parts: PsalmPartData[] = [];

  for (const rawLine of headerPart.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();

    switch (key) {
      case 'subtitle':
        subtitle = value;
        break;
      case 'endtitle':
        endtitle = value;
        break;
      case 'metre':
        if (!isMetre(value)) throw new PsalmDataError('INVALID_METRE', value);
        metre = value;
        break;
      case 'from_verses':
        fromVerses = parseCommaSeparated(value);
        break;
      case 'to_verses':
        toVerses = parseCommaSeparated(value);
        break;
      case 'part': {
        const eqIdx = value.indexOf('=');
        if (eqIdx === -1) throw new PsalmDataError('INVALID_PART_FORMAT', value);
        const stanzaStr = value.slice(0, eqIdx).trim();
        if (!/^\d+$/.test(stanzaStr)) throw new PsalmDataError('INVALID_PART_INDEX', stanzaStr);
        parts.push({ stanza: Number.parseInt(stanzaStr, 10), name: value.slice(eqIdx + 1).trim() });
        break;
      }
    }
  }

  if (metre === null) throw new PsalmDataError('MISSING_FIELD', 'metre');
  if (fromVerses === null) throw new PsalmDataError('MISSING_FIELD', 'from_verses');
  if (toVerses === null) throw new PsalmDataError('MISSING_FIELD', 'to_verses');

  return {
    subtitle,
    endtitle,
    metre,
    fromVerses,
    toVerses,
    parts,
    stanzas: parseStanzas(bodyPart),
  };
}

/** Alias for {@link parsePsalmData}. */
export const parsePsalm = parsePsalmData;

/**
 * Searches backwards through preceding stanzas for the most recent dynamic mark
 * (`{d|...}`, `{d:...}`, `{D|...}`, `{D:...}`).
 */
export function calcLastDynamicMark(
  stanzasBefore: readonly (readonly string[])[],
): string | null {
  for (let s = stanzasBefore.length - 1; s >= 0; s--) {
    const stanza = stanzasBefore[s];
    if (!stanza) continue;
    for (let l = stanza.length - 1; l >= 0; l--) {
      const line = stanza[l];
      if (!line) continue;
      let lastDynamic: string | null = null;
      let i = 0;
      while (i + 3 < line.length) {
        const c0 = line[i];
        const c1 = line[i + 1];
        const c2 = line[i + 2];
        if (c0 === '{' && (c1 === 'd' || c1 === 'D') && (c2 === '|' || c2 === ':')) {
          const markStart = i + 3;
          const endIdx = line.indexOf('}', markStart);
          if (endIdx !== -1) {
            const markText = line.slice(markStart, endIdx).trim();
            if (markText.length > 0) lastDynamic = markText;
            i = endIdx + 1;
            continue;
          }
        }
        i += 1;
      }
      if (lastDynamic !== null) return lastDynamic;
    }
  }
  return null;
}

/** Returns the most recent dynamic mark preceding stanza `index` in `data`. */
export function getLastDynamicMark(data: PsalmData, index: number): string | null {
  const end = Math.min(Math.max(0, index), data.stanzas.length);
  return calcLastDynamicMark(data.stanzas.slice(0, end));
}
