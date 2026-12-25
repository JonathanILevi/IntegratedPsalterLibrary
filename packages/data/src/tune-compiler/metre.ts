import {
  parseTuneMetre,
  type Metre,
} from '../metre/index.js';

/** Canonical metre family names recognized by the ABC compiler. */
export type MetreFamily = Metre | '87 87';

/** Syllable counts per line for each supported metre family. */
export const METRE_BEATS: Readonly<Record<MetreFamily, readonly number[]>> = {
  CM: [8, 6, 8, 6],
  LM: [8, 8, 8, 8],
  SM: [6, 6, 8, 6],
  '66 66': [6, 6, 6, 6],
  '66 66 88': [6, 6, 6, 6, 4, 4, 4, 4],
  '10 10 10 10 10': [4, 6, 4, 6, 4, 6, 4, 6, 4, 6],
  '87 87': [8, 7, 8, 7],
};

const DEFAULT_LINE_CHARS = '123456789abcdefg';

/** Converts a single alphanumeric line/syllable character (`0-9`, `a-z`, `A-Z`) to its numeric value. */
export function singleCharToNum(ch: string): number {
  if (ch.length === 0) return -1;
  const code = ch.charCodeAt(0);
  if (code >= 0x30 && code <= 0x39) return code - 0x30;
  if (code >= 0x61 && code <= 0x7a) return code - 0x61 + 10;
  if (code >= 0x41 && code <= 0x5a) return code - 0x41 + 10;
  return -1;
}

/** Converts a numeric value (`0-35`) to its single-character representation (`0-9`, `a-z`). */
export function numToSingleChar(n: number): string {
  if (n >= 0 && n < 10) return String.fromCharCode(0x30 + n);
  if (n >= 10 && n <= 35) return String.fromCharCode(0x61 + n - 10);
  throw new Error(`cannot encode ${n} as a single alphanumeric character`);
}

/** Returns the metre family base string (`"CM"`, `"87 87"`, `"66 66 88"`, etc.). */
export function getMetreBase(metreStr: string): MetreFamily {
  const parsed = parseTuneMetre(metreStr);
  return parsed.metre === 'CM' && parsed.feminineEndings ? '87 87' : parsed.metre;
}

/** Returns `true` for Double (`D`) or OffsetDouble (`O`) tune metres. */
export function isDoubleMetre(metreStr: string): boolean {
  return parseTuneMetre(metreStr).doubleType !== 'Single';
}

/** Returns the syllable count for a given 1-based line character in the specified metre. */
export function lineBeats(metreStr: string, lineChar: string): number {
  const beats = METRE_BEATS[getMetreBase(metreStr)];
  const lineNum = singleCharToNum(lineChar);
  if (lineNum < 1) throw new Error(`invalid word line character: "${lineChar}"`);
  return beats[(lineNum - 1) % beats.length]!;
}

/** Builds the default `%%words` sequence when an ABC tune omits `%%words`. */
export function defaultWordsSpec(metreStr: string): string {
  const count = METRE_BEATS[getMetreBase(metreStr)].length * (isDoubleMetre(metreStr) ? 2 : 1);
  return DEFAULT_LINE_CHARS.slice(0, count);
}
