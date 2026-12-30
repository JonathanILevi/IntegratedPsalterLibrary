import {
  ALL_NAMES,
  BEGINNING_NAMES,
  createSpan,
  createToken,
  END_NAMES,
  type NamedVerseKind,
  type SelectionMetre,
  type Token,
  type VersionSpec,
} from './token.js';

const WS_RE = /^\s+/;
const PUNCT_SET = new Set(['(', ')', '#', ',', ':', ';', '.', '-', '&', '˙']);
const ALNUM_RE = /^[\p{L}\p{N}_]/u;
const WORD_STOP_SET = new Set([',', ':', ';', '(', ')', '˙']);

function startsWithAsciiCi(input: string, offset: number, prefix: string): boolean {
  if (offset + prefix.length > input.length) {
    return false;
  }
  return input.slice(offset, offset + prefix.length).toLowerCase() === prefix;
}

function isWordBoundaryAfter(input: string, pos: number): boolean {
  if (pos >= input.length) {
    return true;
  }
  return !ALNUM_RE.test(input.slice(pos));
}

function matchKeyword(input: string, offset: number, keyword: string): number | null {
  if (startsWithAsciiCi(input, offset, keyword) && isWordBoundaryAfter(input, offset + keyword.length)) {
    return keyword.length;
  }
  return null;
}

function matchKeywordWithPlural(input: string, offset: number, singular: string): number | null {
  if (!startsWithAsciiCi(input, offset, singular)) {
    return null;
  }
  const after = offset + singular.length;
  const nextCh = input[after];
  if (nextCh === 's' || nextCh === 'S') {
    if (isWordBoundaryAfter(input, after + 1)) {
      return singular.length + 1;
    }
  } else if (isWordBoundaryAfter(input, after)) {
    return singular.length;
  }
  return null;
}

const VERSION_PHRASE_PREFIXES: readonly (readonly [string, VersionSpec])[] = [
  ['first', { kind: 'number', value: 1 }],
  ['1st', { kind: 'number', value: 1 }],
  ['second', { kind: 'number', value: 2 }],
  ['2nd', { kind: 'number', value: 2 }],
  ['cm', { kind: 'metre', value: 'CM' }],
  ['lm', { kind: 'metre', value: 'LM' }],
  ['sm', { kind: 'metre', value: 'SM' }],
  ['pm', { kind: 'metre', value: 'PM' }],
];

function matchVersionPhrase(input: string, offset: number): readonly [number, VersionSpec] | null {
  for (const [pref, spec] of VERSION_PHRASE_PREFIXES) {
    if (startsWithAsciiCi(input, offset, pref)) {
      const wsMatch = WS_RE.exec(input.slice(offset + pref.length));
      if (wsMatch) {
        const wsLen = wsMatch[0].length;
        const verOffset = offset + pref.length + wsLen;
        if (startsWithAsciiCi(input, verOffset, 'version') && isWordBoundaryAfter(input, verOffset + 7)) {
          return [pref.length + wsLen + 7, spec];
        }
      }
    }
  }
  return null;
}

const VERSION_TARGETS: readonly (readonly [string, VersionSpec])[] = [
  ['1st', { kind: 'number', value: 1 }],
  ['1', { kind: 'number', value: 1 }],
  ['first', { kind: 'number', value: 1 }],
  ['2nd', { kind: 'number', value: 2 }],
  ['2', { kind: 'number', value: 2 }],
  ['second', { kind: 'number', value: 2 }],
  ['cm', { kind: 'metre', value: 'CM' }],
  ['lm', { kind: 'metre', value: 'LM' }],
  ['sm', { kind: 'metre', value: 'SM' }],
  ['pm', { kind: 'metre', value: 'PM' }],
];

function matchVersionPrefix(input: string, offset: number): readonly [number, VersionSpec] | null {
  if (!startsWithAsciiCi(input, offset, 'version')) {
    return null;
  }
  const wsMatch = WS_RE.exec(input.slice(offset + 7));
  if (!wsMatch) {
    return null;
  }
  const wsLen = wsMatch[0].length;
  const targetOffset = offset + 7 + wsLen;
  for (const [target, spec] of VERSION_TARGETS) {
    if (startsWithAsciiCi(input, targetOffset, target) && isWordBoundaryAfter(input, targetOffset + target.length)) {
      return [7 + wsLen + target.length, spec];
    }
  }
  return null;
}

const STANDALONE_METRES: readonly (readonly [string, SelectionMetre])[] = [
  ['cm', 'CM'],
  ['lm', 'LM'],
  ['sm', 'SM'],
  ['pm', 'PM'],
];

function matchStandaloneMetre(input: string, offset: number): readonly [number, SelectionMetre] | null {
  for (const [mStr, mVal] of STANDALONE_METRES) {
    if (startsWithAsciiCi(input, offset, mStr) && isWordBoundaryAfter(input, offset + mStr.length)) {
      return [mStr.length, mVal];
    }
  }
  return null;
}

function matchNamedVerse(input: string, offset: number): readonly [number, NamedVerseKind] | null {
  for (const name of BEGINNING_NAMES) {
    if (startsWithAsciiCi(input, offset, name) && isWordBoundaryAfter(input, offset + name.length)) {
      return [name.length, 'Beginning'];
    }
  }
  for (const name of END_NAMES) {
    if (startsWithAsciiCi(input, offset, name) && isWordBoundaryAfter(input, offset + name.length)) {
      return [name.length, 'End'];
    }
  }
  for (const name of ALL_NAMES) {
    if (startsWithAsciiCi(input, offset, name) && isWordBoundaryAfter(input, offset + name.length)) {
      return [name.length, 'All'];
    }
  }
  return null;
}

function countAsciiDigits(input: string, offset: number): number {
  let i = offset;
  while (i < input.length) {
    const code = input.charCodeAt(i);
    if (code < 0x30 || code > 0x39) {
      break;
    }
    i += 1;
  }
  return i - offset;
}

function matchPartLiteral(input: string, offset: number): readonly [number, number] | null {
  const ch = input[offset];
  if (ch !== 'p' && ch !== 'P') {
    return null;
  }
  const digitLen = countAsciiDigits(input, offset + 1);
  if (digitLen === 0) {
    return null;
  }
  const num = Number.parseInt(input.slice(offset + 1, offset + 1 + digitLen), 10);
  return [1 + digitLen, num];
}

function matchNumber(input: string, offset: number): readonly [number, number, string | null] | null {
  const digitLen = countAsciiDigits(input, offset);
  if (digitLen === 0) {
    return null;
  }
  const num = Number.parseInt(input.slice(offset, offset + digitLen), 10);
  let totalLen = digitLen;
  let suffix: string | null = null;

  const nextCh = input[offset + digitLen];
  if (
    nextCh === 'a' ||
    nextCh === 'A' ||
    nextCh === 'b' ||
    nextCh === 'B' ||
    nextCh === '˙'
  ) {
    const afterSuffix = offset + digitLen + 1;
    const attached = afterSuffix < input.length && ALNUM_RE.test(input.slice(afterSuffix));
    if (!attached) {
      suffix = nextCh.toLowerCase();
      totalLen += 1;
    }
  }
  return [totalLen, num, suffix];
}

/** Streaming lexer scanning a selection string into lossless {@link Token}s. */
export class Lexer {
  private readonly input: string;
  private pos = 0;

  constructor(input: string) {
    this.input = input;
  }

  /** Current UTF-16 offset in the input string. */
  cursor(): number {
    return this.pos;
  }

  /** Remaining unconsumed substring. */
  remainder(): string {
    return this.input.slice(this.pos);
  }

  /** Whether all input has been consumed. */
  isEof(): boolean {
    return this.pos >= this.input.length;
  }

  /** Scans and returns the next {@link Token}, or `null` at end of input. */
  next(): Token | null {
    const input = this.input;
    const start = this.pos;
    if (start >= input.length) {
      return null;
    }

    // 1. Whitespace
    const wsMatch = WS_RE.exec(input.slice(start));
    if (wsMatch) {
      const len = wsMatch[0].length;
      this.pos += len;
      return createToken(createSpan(start, this.pos), wsMatch[0], { kind: 'whitespace' });
    }

    // 2. Punctuation
    const firstChar = input[start]!;
    if (PUNCT_SET.has(firstChar)) {
      this.pos += 1;
      return createToken(createSpan(start, this.pos), firstChar, { kind: 'punctuation' });
    }

    if (startsWithAsciiCi(input, start, 'and') && isWordBoundaryAfter(input, start + 3)) {
      this.pos += 3;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'punctuation',
      });
    }

    // 3. Keywords & Version phrases
    const verPhrase = matchVersionPhrase(input, start);
    if (verPhrase) {
      this.pos += verPhrase[0];
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'version',
        spec: verPhrase[1],
      });
    }

    const verPref = matchVersionPrefix(input, start);
    if (verPref) {
      this.pos += verPref[0];
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'version',
        spec: verPref[1],
      });
    }

    const psalmLen = matchKeywordWithPlural(input, start, 'psalm');
    if (psalmLen !== null) {
      this.pos += psalmLen;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'keyword',
        keyword: 'Psalm',
      });
    }
    if (startsWithAsciiCi(input, start, 'ps') && isWordBoundaryAfter(input, start + 2)) {
      this.pos += 2;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'keyword',
        keyword: 'Psalm',
      });
    }

    const partLen = matchKeywordWithPlural(input, start, 'part');
    if (partLen !== null) {
      this.pos += partLen;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'keyword',
        keyword: 'Part',
      });
    }
    if ((firstChar === 'p' || firstChar === 'P') && isWordBoundaryAfter(input, start + 1)) {
      this.pos += 1;
      return createToken(createSpan(start, this.pos), firstChar, {
        kind: 'keyword',
        keyword: 'Part',
      });
    }

    const verseLen = matchKeywordWithPlural(input, start, 'verse');
    if (verseLen !== null) {
      this.pos += verseLen;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'keyword',
        keyword: 'Verse',
      });
    }

    const tuneLen = matchKeyword(input, start, 'tune');
    if (tuneLen !== null) {
      this.pos += tuneLen;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'keyword',
        keyword: 'Tune',
      });
    }

    const versionLen = matchKeyword(input, start, 'version');
    if (versionLen !== null) {
      this.pos += versionLen;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'keyword',
        keyword: 'Version',
      });
    }

    // 4. Named verses
    const named = matchNamedVerse(input, start);
    if (named) {
      this.pos += named[0];
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'namedVerse',
        named: named[1],
      });
    }

    // 5. Part literal (p1, p2, p12)
    const partLit = matchPartLiteral(input, start);
    if (partLit) {
      this.pos += partLit[0];
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'part',
        part: partLit[1],
      });
    }

    // 5b. Standalone metre (CM, LM, SM, PM)
    const metre = matchStandaloneMetre(input, start);
    if (metre) {
      this.pos += metre[0];
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'version',
        spec: { kind: 'metre', value: metre[1] },
      });
    }

    // 6. Number with optional a/b/˙ suffix
    const num = matchNumber(input, start);
    if (num) {
      this.pos += num[0];
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'number',
        num: num[1],
        suffix: num[2],
      });
    }

    // 7. Word: sequence of non-whitespace, non-stop characters
    let end = start;
    while (end < input.length) {
      const ch = input[end]!;
      if (/\s/.test(ch) || WORD_STOP_SET.has(ch)) {
        break;
      }
      end += 1;
    }
    if (end > start) {
      this.pos = end;
      return createToken(createSpan(start, this.pos), input.slice(start, this.pos), {
        kind: 'word',
      });
    }

    // 8. Fallback error token
    this.pos += 1;
    return createToken(createSpan(start, this.pos), firstChar, { kind: 'error' });
  }
}

/** Tokenizes an entire selection string into an array of {@link Token}s. */
export function tokenize(input: string): Token[] {
  const lexer = new Lexer(input);
  const tokens: Token[] = [];
  while (true) {
    const tok = lexer.next();
    if (tok === null) {
      break;
    }
    tokens.push(tok);
  }
  return tokens;
}
