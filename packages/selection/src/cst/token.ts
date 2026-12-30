/** Half-open UTF-16 code-unit range `[start, end)` in the input source string. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** Creates a new {@link Span}. */
export function createSpan(start: number, end: number): Span {
  return { start, end };
}

/** Returns the length of a span (`max(0, end - start)`). */
export function spanLen(span: Span): number {
  return span.end > span.start ? span.end - span.start : 0;
}

/** Returns `true` if a span covers zero characters. */
export function spanIsEmpty(span: Span): boolean {
  return span.start >= span.end;
}

/** Recognized selection keywords. */
export type KeywordKind = 'Psalm' | 'Part' | 'Verse' | 'Tune' | 'Version';

/** Symbolic or named verse boundaries. */
export type NamedVerseKind = 'Beginning' | 'End' | 'All';

/** Aliases recognized as the start of a psalm. */
export const BEGINNING_NAMES: readonly string[] = [
  'beginning',
  'begin',
  'opening',
  'open',
  'start',
];

/** Aliases recognized as the end of a psalm. */
export const END_NAMES: readonly string[] = [
  'ending',
  'end',
  'closing',
  'close',
  'finish',
  'last',
];

/** Aliases recognized as all verses of a psalm (`1-end`). */
export const ALL_NAMES: readonly string[] = ['all'];

/** Returns `true` if `name` case-insensitively matches any beginning alias. */
export function isBeginningName(name: string): boolean {
  const lower = name.toLowerCase();
  return BEGINNING_NAMES.includes(lower);
}

/** Returns `true` if `name` case-insensitively matches any ending alias. */
export function isEndName(name: string): boolean {
  const lower = name.toLowerCase();
  return END_NAMES.includes(lower);
}

/** Returns `true` if `name` case-insensitively matches any all-verses alias. */
export function isAllName(name: string): boolean {
  const lower = name.toLowerCase();
  return ALL_NAMES.includes(lower);
}

/** Canonical metres specifiable in selection strings. */
export type SelectionMetre = 'CM' | 'LM' | 'SM' | 'PM';

/** All selectable metres. */
export const ALL_SELECTION_METRES: readonly SelectionMetre[] = ['CM', 'LM', 'SM', 'PM'];

/** Case-insensitively parses `'CM'`, `'LM'`, `'SM'`, or `'PM'`. */
export function parseSelectionMetreCi(s: string): SelectionMetre | null {
  switch (s.toUpperCase()) {
    case 'CM':
      return 'CM';
    case 'LM':
      return 'LM';
    case 'SM':
      return 'SM';
    case 'PM':
      return 'PM';
    default:
      return null;
  }
}

/** Version specifier: either an explicit version number (1 or 2) or a metre. */
export type VersionSpec =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'metre'; readonly value: SelectionMetre };

/** Formats a {@link VersionSpec} as a string (`"1"`, `"2"`, `"CM"`, etc.). */
export function formatVersionSpec(spec: VersionSpec): string {
  return spec.kind === 'number' ? String(spec.value) : spec.value;
}

/** Checks structural equality of two {@link VersionSpec} values. */
export function versionSpecEquals(a: VersionSpec, b: VersionSpec): boolean {
  return a.kind === b.kind && a.value === b.value;
}

/** Syntactic classification of a lexical {@link Token}. */
export type TokenKind =
  | { readonly kind: 'whitespace' }
  | { readonly kind: 'punctuation' }
  | { readonly kind: 'keyword'; readonly keyword: KeywordKind }
  | { readonly kind: 'version'; readonly spec: VersionSpec }
  | { readonly kind: 'namedVerse'; readonly named: NamedVerseKind }
  | { readonly kind: 'part'; readonly part: number }
  | { readonly kind: 'number'; readonly num: number; readonly suffix: string | null }
  | { readonly kind: 'word' }
  | { readonly kind: 'error' };

/** An individual lexical token with its source span, exact text, and kind. */
export interface Token {
  span: Span;
  text: string;
  kind: TokenKind;
}

/** Creates a new {@link Token}. */
export function createToken(span: Span, text: string, kind: TokenKind): Token {
  return { span, text, kind };
}
