import type { TuneWords } from '../tune/parse.js';
import { lineBeats, numToSingleChar, singleCharToNum } from './metre.js';

/** Voices in standard SATB order. */
export type VoicePart = 's' | 'a' | 't' | 'b';

const VOICE_PARTS: readonly VoicePart[] = ['s', 'a', 't', 'b'];

/** Syllable counts for each voice in a single musical system. */
export interface SystemVoiceLengths {
  readonly s: number;
  readonly a: number;
  readonly t: number;
  readonly b: number;
}

class ParsedWordRange {
  from: number;
  to: number;

  constructor(from: number, to: number) {
    this.from = from;
    this.to = to;
  }

  fix(metre: string, line: string): void {
    if (this.to === 0) {
      this.to = lineBeats(metre, line);
    }
  }

  syllableCount(metre: string, line: string): number {
    this.fix(metre, line);
    const maxBeats = lineBeats(metre, line);
    if (this.from < 1 || this.from > this.to || this.to > maxBeats) {
      throw new Error(
        `invalid syllable range ${this.from}-${this.to} for line '${line}' in metre "${metre}" (max ${maxBeats})`,
      );
    }
    return this.to - this.from + 1;
  }

  split(count: number): ParsedWordRange {
    const start = this.from;
    this.from += count;
    return new ParsedWordRange(start, this.from - 1);
  }
}

class ParsedWordHunk {
  readonly line: string;
  ranges: ParsedWordRange[];

  constructor(line: string, ranges: ParsedWordRange[] = []) {
    this.line = line;
    this.ranges = ranges;
  }

  syllableCount(metre: string): number {
    if (this.ranges.length > 0) {
      let total = 0;
      for (const r of this.ranges) {
        total += r.syllableCount(metre, this.line);
      }
      return total;
    }
    return lineBeats(metre, this.line);
  }

  split(count: number, metre: string): ParsedWordHunk {
    if (this.ranges.length > 0) {
      const taken: ParsedWordRange[] = [];
      let rem = count;
      while (rem > 0 && this.ranges.length > 0) {
        const first = this.ranges[0]!;
        const firstCount = first.syllableCount(metre, this.line);
        if (rem >= firstCount) {
          taken.push(first);
          this.ranges.shift();
          rem -= firstCount;
        } else {
          taken.push(first.split(rem));
          rem = 0;
        }
      }
      return new ParsedWordHunk(this.line, taken);
    }
    this.ranges = [new ParsedWordRange(count + 1, 0)];
    return new ParsedWordHunk(this.line, [new ParsedWordRange(1, count)]);
  }

  toFormattedString(metre: string): string {
    for (const r of this.ranges) {
      r.fix(metre, this.line);
    }
    if (this.ranges.length > 0) {
      return this.ranges
        .map((r) => `${this.line}(${numToSingleChar(r.from)}-${numToSingleChar(r.to)})`)
        .join('');
    }
    return this.line;
  }
}

function isAlphaNum(ch: string): boolean {
  if (ch.length === 0) {
    return false;
  }
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x61 && code <= 0x7a) ||
    (code >= 0x41 && code <= 0x5a)
  );
}

interface WordsCursor {
  src: string;
  pos: number;
}

function parseWordHunk(cursor: WordsCursor): ParsedWordHunk {
  const ch = cursor.src[cursor.pos];
  if (!ch || !isAlphaNum(ch)) {
    throw new Error(`expected line identifier in %%words at position ${cursor.pos}`);
  }
  const hunk = new ParsedWordHunk(ch);
  cursor.pos += 1;

  if (cursor.src[cursor.pos] === '(') {
    cursor.pos += 1;
    while (cursor.pos < cursor.src.length && cursor.src[cursor.pos] !== ')') {
      const startCh = cursor.src[cursor.pos]!;
      if (cursor.src[cursor.pos + 1] === '-') {
        const endCh = cursor.src[cursor.pos + 2];
        if (!endCh) {
          throw new Error(`unterminated syllable range in %%words at position ${cursor.pos}`);
        }
        hunk.ranges.push(new ParsedWordRange(singleCharToNum(startCh), singleCharToNum(endCh)));
        cursor.pos += 3;
      } else {
        const n = singleCharToNum(startCh);
        hunk.ranges.push(new ParsedWordRange(n, n));
        cursor.pos += 1;
      }
    }
    if (cursor.src[cursor.pos] !== ')') {
      throw new Error('unclosed "(" in %%words specification');
    }
    cursor.pos += 1;
  }

  return hunk;
}

function isVoiceChar(ch: string): ch is VoicePart {
  return ch === 's' || ch === 'a' || ch === 't' || ch === 'b';
}

function parseWordsRecursive(
  cursor: WordsCursor,
  out: Record<VoicePart, ParsedWordHunk[]>,
  inheritedParts: readonly VoicePart[],
): void {
  let parts = inheritedParts;
  if (parts.length === 0) {
    const colonIdx = cursor.src.indexOf(':', cursor.pos);
    if (colonIdx !== -1) {
      const prefix = cursor.src.slice(cursor.pos, colonIdx);
      if (prefix.length > 0 && [...prefix].every((c) => isVoiceChar(c))) {
        parts = [...prefix] as VoicePart[];
        cursor.pos = colonIdx + 1;
      }
    }
  }

  while (cursor.pos < cursor.src.length) {
    const ch = cursor.src[cursor.pos]!;
    if (isAlphaNum(ch)) {
      const hunk = parseWordHunk(cursor);
      const targets = parts.length > 0 ? parts : VOICE_PARTS;
      for (const p of targets) {
        out[p].push(new ParsedWordHunk(hunk.line, hunk.ranges.map((r) => new ParsedWordRange(r.from, r.to))));
      }
    } else if (ch === '{') {
      cursor.pos += 1;
      parseWordsRecursive(cursor, out, parts);
      if (cursor.src[cursor.pos] !== '}') {
        throw new Error(`expected "}" in %%words specification at position ${cursor.pos}`);
      }
      cursor.pos += 1;
    } else {
      break;
    }
  }
}

/** Parses a `%%words` specification string into per-voice word hunks. */
export function parseWords(wordsSrc: string): Record<VoicePart, ParsedWordHunk[]> {
  const stripped = wordsSrc.replace(/\s+/g, '') + ' ';
  const out: Record<VoicePart, ParsedWordHunk[]> = {
    s: [],
    a: [],
    t: [],
    b: [],
  };
  parseWordsRecursive({ src: stripped, pos: 0 }, out, []);
  return out;
}

function splitParsedWords(
  words: ParsedWordHunk[],
  count: number,
  metre: string,
  voice: VoicePart,
  systemIndex: number,
): ParsedWordHunk[] {
  const taken: ParsedWordHunk[] = [];
  let rem = count;
  while (rem > 0) {
    if (words.length === 0) {
      throw new Error(
        `not enough syllables in %%words for voice '${voice}' in system ${systemIndex + 1} (${rem} more needed)`,
      );
    }
    const first = words[0]!;
    const firstCount = first.syllableCount(metre);
    if (rem >= firstCount) {
      rem -= firstCount;
      taken.push(first);
      words.shift();
    } else {
      taken.push(first.split(rem, metre));
      rem = 0;
    }
  }
  return taken;
}

/**
 * Compiles a `%%words` specification against the syllable counts of each system
 * and returns one {@link TuneWords} entry per system.
 */
export function compileWords(
  wordsSrc: string,
  metre: string,
  systemLengths: readonly SystemVoiceLengths[],
): TuneWords[] {
  const words = parseWords(wordsSrc);
  const result: TuneWords[] = [];

  for (let i = 0; i < systemLengths.length; i++) {
    const sysLen = systemLengths[i]!;
    const data: Record<VoicePart, string> = { s: '', a: '', t: '', b: '' };
    for (const p of VOICE_PARTS) {
      const taken = splitParsedWords(words[p], sysLen[p], metre, p, i);
      data[p] = taken.map((h) => h.toFormattedString(metre)).join('');
    }
    if (data.s === data.a && data.s === data.t && data.s === data.b) {
      result.push({ kind: 'all', words: data.s });
    } else {
      result.push({ kind: 'voices', s: data.s, a: data.a, t: data.t, b: data.b });
    }
  }

  for (const p of VOICE_PARTS) {
    if (words[p].length > 0) {
      let leftover = 0;
      for (const h of words[p]) {
        leftover += h.syllableCount(metre);
      }
      throw new Error(
        `too few notes for %%words in voice '${p}' (${leftover} unused syllable${leftover === 1 ? '' : 's'})`,
      );
    }
  }

  return result;
}
