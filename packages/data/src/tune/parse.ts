import {
  parseTuneMetre,
  TuneMetreParseError,
  type TuneMetre,
} from '../metre/index.js';

export type TuneDataErrorCode =
  | 'MISSING_SEPARATOR'
  | 'MISSING_FIELD'
  | 'INVALID_METRE'
  | 'INVALID_WORDS_FORMAT'
  | 'INVALID_SYSTEM_LINE_COUNT'
  | 'FETCH_ERROR'
  | 'IO_ERROR';

/** Error thrown when parsing or loading `.tune` data fails. */
export class TuneDataError extends Error {
  readonly code: TuneDataErrorCode;
  readonly detail?: string;
  readonly found?: number;

  constructor(code: TuneDataErrorCode, detail?: string, found?: number) {
    let message: string;
    switch (code) {
      case 'MISSING_SEPARATOR':
        message = "missing '---' separators between metadata, ABC header, and systems";
        break;
      case 'MISSING_FIELD':
        message = `missing required header field: ${detail ?? ''}`;
        break;
      case 'INVALID_METRE':
        message = `invalid metre: "${detail ?? ''}"`;
        break;
      case 'INVALID_WORDS_FORMAT':
        message = `invalid words format: ${detail ?? ''}`;
        break;
      case 'INVALID_SYSTEM_LINE_COUNT':
        message = `invalid system line count: expected words line + 4 voice lines, found ${found ?? 0}`;
        break;
      case 'FETCH_ERROR':
        message = `fetch error: ${detail ?? ''}`;
        break;
      case 'IO_ERROR':
        message = `IO error: ${detail ?? ''}`;
        break;
    }
    super(message);
    this.name = 'TuneDataError';
    this.code = code;
    this.detail = detail;
    this.found = found;
  }
}

/** Words mapping for a tune system, shared across all voices or specified per SATB voice. */
export type TuneWords =
  | { readonly kind: 'all'; readonly words: string }
  | {
      readonly kind: 'voices';
      readonly s: string;
      readonly a: string;
      readonly t: string;
      readonly b: string;
    };

/** Returns the words string for a voice part (`"s"`, `"a"`, `"t"`, `"b"`). */
export function getWordsForVoice(words: TuneWords, voice: string): string {
  if (words.kind === 'all') return words.words;
  switch (voice.toLowerCase()) {
    case 's':
      return words.s;
    case 'a':
      return words.a;
    case 't':
      return words.t;
    case 'b':
      return words.b;
    default:
      return words.s;
  }
}

/** A musical system in a tune, containing SATB ABC lines and word mappings. */
export interface TuneSystemData {
  readonly words: TuneWords;
  readonly s: string;
  readonly a: string;
  readonly t: string;
  readonly b: string;
}

/** Parsed content of a `.tune` file (or output of `compileTune`). */
export interface TuneData {
  readonly title: string;
  readonly composer: string;
  readonly origin: string;
  readonly metre: TuneMetre;
  readonly abcHeader: string;
  readonly systems: readonly TuneSystemData[];
}

function findSeparator(s: string): [number, number] | null {
  const lfIdx = s.indexOf('\n---\n');
  if (lfIdx !== -1) return [lfIdx, lfIdx + 5];
  const crlfIdx = s.indexOf('\r\n---\r\n');
  if (crlfIdx !== -1) return [crlfIdx, crlfIdx + 7];
  return null;
}

function splitThreeSections(input: string): [string, string, string] {
  const first = findSeparator(input);
  if (!first) throw new TuneDataError('MISSING_SEPARATOR');
  const sec1 = input.slice(0, first[0]);
  const remainder = input.slice(first[1]);
  const second = findSeparator(remainder);
  if (!second) throw new TuneDataError('MISSING_SEPARATOR');
  return [sec1, remainder.slice(0, second[0]), remainder.slice(second[1])];
}

function parseWords(content: string): TuneWords {
  if (!content.includes('=')) {
    return { kind: 'all', words: content };
  }
  let s = '';
  let a = '';
  let t = '';
  let b = '';
  for (const rawPart of content.split(',')) {
    const part = rawPart.trim();
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const voice = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    switch (voice) {
      case 's':
        s = val;
        break;
      case 'a':
        a = val;
        break;
      case 't':
        t = val;
        break;
      case 'b':
        b = val;
        break;
      default:
        throw new TuneDataError('INVALID_WORDS_FORMAT', content);
    }
  }
  return { kind: 'voices', s, a, t, b };
}

function parseSystems(body: string): TuneSystemData[] {
  const normalized = body.replaceAll('\r\n', '\n');
  const systems: TuneSystemData[] = [];
  for (const block of normalized.split('\n\n')) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    if (lines.length !== 5) {
      throw new TuneDataError('INVALID_SYSTEM_LINE_COUNT', undefined, lines.length);
    }
    const wordsLine = lines[0]!;
    const colonIdx = wordsLine.indexOf(':');
    if (colonIdx === -1 || wordsLine.slice(0, colonIdx).trim() !== 'words') {
      throw new TuneDataError('INVALID_WORDS_FORMAT', wordsLine);
    }
    systems.push({
      words: parseWords(wordsLine.slice(colonIdx + 1).trim()),
      s: lines[1]!,
      a: lines[2]!,
      t: lines[3]!,
      b: lines[4]!,
    });
  }
  return systems;
}

/** Parses raw `.tune` file text into a {@link TuneData} object. */
export function parseTuneData(input: string): TuneData {
  const [metaPart, abcPart, systemsPart] = splitThreeSections(input);

  let title: string | null = null;
  let composer = '';
  let origin = '';
  let metre: TuneMetre | null = null;

  for (const rawLine of metaPart.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();

    switch (key) {
      case 'title':
        title = value;
        break;
      case 'composer':
        composer = value;
        break;
      case 'origin':
        origin = value;
        break;
      case 'metre':
        try {
          metre = parseTuneMetre(value);
        } catch (err) {
          if (err instanceof TuneMetreParseError) {
            throw new TuneDataError('INVALID_METRE', value);
          }
          throw err;
        }
        break;
    }
  }

  if (title === null) throw new TuneDataError('MISSING_FIELD', 'title');
  if (metre === null) throw new TuneDataError('MISSING_FIELD', 'metre');

  return {
    title,
    composer,
    origin,
    metre,
    abcHeader: abcPart.trim(),
    systems: parseSystems(systemsPart),
  };
}

/** Alias for {@link parseTuneData}. */
export const parseTune = parseTuneData;
