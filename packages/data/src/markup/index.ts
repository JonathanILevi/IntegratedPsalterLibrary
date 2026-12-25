/** Distinct tag types represented in psalm line markup. */
export type TagType =
  | { readonly kind: 'verse' }
  | { readonly kind: 'dynamic' }
  | { readonly kind: 'addedDynamic' }
  | { readonly kind: 'pronoMark' }
  | { readonly kind: 'selah' }
  | { readonly kind: 'feminineEnding' }
  | { readonly kind: 'singleCount' }
  | { readonly kind: 'lordsName' }
  | { readonly kind: 'smallCaps' }
  | { readonly kind: 'staffOnly' }
  | { readonly kind: 'textOnly' }
  | { readonly kind: 'other'; readonly char: string };

/** Parses a single tag identifier character into a {@link TagType}. */
export function tagTypeFromChar(char: string): TagType {
  switch (char) {
    case 'v':
      return { kind: 'verse' };
    case 'd':
      return { kind: 'dynamic' };
    case 'D':
      return { kind: 'addedDynamic' };
    case 'm':
      return { kind: 'pronoMark' };
    case 's':
      return { kind: 'selah' };
    case 'f':
      return { kind: 'feminineEnding' };
    case 'c':
      return { kind: 'singleCount' };
    case 'L':
      return { kind: 'lordsName' };
    case 'S':
      return { kind: 'smallCaps' };
    case 'i':
      return { kind: 'staffOnly' };
    case 'n':
      return { kind: 'textOnly' };
    default:
      return { kind: 'other', char };
  }
}

/** Converts a {@link TagType} back into its single-character identifier. */
export function tagTypeToChar(tagType: TagType): string {
  switch (tagType.kind) {
    case 'verse':
      return 'v';
    case 'dynamic':
      return 'd';
    case 'addedDynamic':
      return 'D';
    case 'pronoMark':
      return 'm';
    case 'selah':
      return 's';
    case 'feminineEnding':
      return 'f';
    case 'singleCount':
      return 'c';
    case 'lordsName':
      return 'L';
    case 'smallCaps':
      return 'S';
    case 'staffOnly':
      return 'i';
    case 'textOnly':
      return 'n';
    case 'other':
      return tagType.char;
  }
}

/** Mark types enclosed in `<...>` delimiters. */
export type MarkType =
  | { readonly kind: 'hyphen' }
  | { readonly kind: 'space' }
  | { readonly kind: 'emDash' }
  | { readonly kind: 'other'; readonly char: string };

/** Parses the inner string of a `<...>` mark into a {@link MarkType}. */
export function markTypeFromStr(s: string): MarkType {
  if (s === '-') {
    return { kind: 'hyphen' };
  }
  if (s === '~') {
    return { kind: 'space' };
  }
  if (s === '--') {
    return { kind: 'emDash' };
  }
  const codePoints = Array.from(s);
  if (codePoints.length === 1 && codePoints[0] !== undefined) {
    return { kind: 'other', char: codePoints[0] };
  }
  return { kind: 'other', char: '?' };
}

/** Parses a single character into a {@link MarkType}. */
export function markTypeFromChar(char: string): MarkType {
  if (char === '-') {
    return { kind: 'hyphen' };
  }
  if (char === '~') {
    return { kind: 'space' };
  }
  return { kind: 'other', char };
}

/** Returns the markup string representation of a {@link MarkType}. */
export function markTypeAsStr(markType: MarkType): string {
  switch (markType.kind) {
    case 'hyphen':
      return '-';
    case 'space':
      return '~';
    case 'emDash':
      return '--';
    case 'other':
      return '?';
  }
}

/** Converts a {@link MarkType} into its display character. */
export function markTypeToChar(markType: MarkType): string {
  switch (markType.kind) {
    case 'hyphen':
      return '-';
    case 'space':
      return '~';
    case 'emDash':
      return '—';
    case 'other':
      return markType.char;
  }
}

/** Syntactic token emitted by {@link tokenizePsalmLine}. */
export type MarkupToken =
  | { readonly kind: 'openTag'; readonly tagType: TagType }
  | { readonly kind: 'closeTag' }
  | { readonly kind: 'mark'; readonly markType: MarkType }
  | { readonly kind: 'text'; readonly value: string };

function findNextSpecial(s: string, start: number): number {
  for (let i = start; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (ch === 0x7b /* { */ || ch === 0x7d /* } */ || ch === 0x3c /* < */) {
      return i;
    }
  }
  return s.length;
}

function isAllAsciiDigits(s: string, start: number, end: number): boolean {
  if (start >= end) {
    return false;
  }
  for (let i = start; i < end; i++) {
    const ch = s.charCodeAt(i);
    if (ch < 0x30 || ch > 0x39) {
      return false;
    }
  }
  return true;
}

/** Tokenizes a single psalm markup line lazily into {@link MarkupToken} items. */
export function* tokenizePsalmLine(line: string): Generator<MarkupToken> {
  let pos = 0;
  const len = line.length;

  while (pos < len) {
    const ch = line.charCodeAt(pos);

    if (ch === 0x7b /* { */) {
      if (pos + 2 < len && line.charCodeAt(pos + 2) === 0x7c /* | */) {
        const tagChar = line[pos + 1] ?? ' ';
        pos += 3;
        yield { kind: 'openTag', tagType: tagTypeFromChar(tagChar) };
        continue;
      }

      const closeIdx = line.indexOf('}', pos + 1);
      const tagType: TagType =
        closeIdx !== -1 && isAllAsciiDigits(line, pos + 1, closeIdx)
          ? { kind: 'verse' }
          : { kind: 'pronoMark' };
      pos += 1;
      yield { kind: 'openTag', tagType };
    } else if (ch === 0x7d /* } */) {
      pos += 1;
      yield { kind: 'closeTag' };
    } else if (ch === 0x3c /* < */) {
      const closeIdx = line.indexOf('>', pos + 1);
      if (closeIdx !== -1) {
        const inner = line.slice(pos + 1, closeIdx);
        let mark: MarkType | null = null;
        if (inner === '-') {
          mark = { kind: 'hyphen' };
        } else if (inner === '~') {
          mark = { kind: 'space' };
        } else if (inner === '--') {
          mark = { kind: 'emDash' };
        } else {
          const codePoints = Array.from(inner);
          if (codePoints.length === 1 && codePoints[0] !== undefined) {
            mark = { kind: 'other', char: codePoints[0] };
          }
        }
        if (mark !== null) {
          pos = closeIdx + 1;
          yield { kind: 'mark', markType: mark };
          continue;
        }
      }
      const end = findNextSpecial(line, pos + 1);
      yield { kind: 'text', value: line.slice(pos, end) };
      pos = end;
    } else {
      const end = findNextSpecial(line, pos);
      yield { kind: 'text', value: line.slice(pos, end) };
      pos = end;
    }
  }
}

/** A node in the parsed syntax tree of a psalm line. */
export type PsalmNode =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'mark'; readonly markType: MarkType }
  | {
      readonly kind: 'tag';
      readonly tagType: TagType;
      readonly children: readonly PsalmNode[];
    };

/** Flattens a single {@link PsalmNode} into plain text. */
export function psalmNodeToPlainText(node: PsalmNode): string {
  switch (node.kind) {
    case 'text':
      return node.value;
    case 'mark':
      if (node.markType.kind === 'space') {
        return ' ';
      }
      if (node.markType.kind === 'emDash') {
        return '—';
      }
      return '';
    case 'tag':
      return psalmNodesToPlainText(node.children);
  }
}

/** Flattens an array of {@link PsalmNode} values into plain text. */
export function psalmNodesToPlainText(nodes: readonly PsalmNode[]): string {
  let out = '';
  for (const node of nodes) {
    out += psalmNodeToPlainText(node);
  }
  return out;
}

/** Checks whether a node is a tag matching the specified {@link TagType} kind (and char for `'other'`). */
export function isPsalmTag(node: PsalmNode, expected: TagType): boolean {
  if (node.kind !== 'tag') {
    return false;
  }
  if (node.tagType.kind !== expected.kind) {
    return false;
  }
  if (node.tagType.kind === 'other' && expected.kind === 'other') {
    return node.tagType.char === expected.char;
  }
  return true;
}

/** Configuration options for the psalm line parser. */
export interface ParserSettings {
  readonly showStaffOnly: boolean;
  readonly showTextOnly: boolean;
  readonly showDynamics: boolean;
  readonly showPronoMarks: boolean;
  readonly showSelahs: boolean;
}

/** Default parser settings matching text-view rendering. */
export const DEFAULT_PARSER_SETTINGS: ParserSettings = {
  showStaffOnly: false,
  showTextOnly: true,
  showDynamics: true,
  showPronoMarks: false,
  showSelahs: false,
};

/** Parsed psalm line with head column elements separated from the main body. */
export interface ParsedLine {
  readonly headVerse: PsalmNode | null;
  readonly headDynamic: PsalmNode | null;
  readonly body: readonly PsalmNode[];
}

interface TokenCursor {
  next(): MarkupToken | undefined;
}

function makeCursor(tokens: readonly MarkupToken[]): TokenCursor {
  let index = 0;
  return {
    next() {
      if (index >= tokens.length) {
        return undefined;
      }
      const tok = tokens[index];
      index += 1;
      return tok;
    },
  };
}

function removeTag(cursor: TokenCursor): void {
  let localDepth = 0;
  while (true) {
    const tok = cursor.next();
    if (!tok) {
      return;
    }
    if (tok.kind === 'openTag') {
      localDepth += 1;
    } else if (tok.kind === 'closeTag') {
      if (localDepth === 0) {
        return;
      }
      localDepth -= 1;
    }
  }
}

function parseTagContent(
  cursor: TokenCursor,
  settings: ParserSettings,
): PsalmNode[] {
  const children: PsalmNode[] = [];
  while (true) {
    const tok = cursor.next();
    if (!tok || tok.kind === 'closeTag') {
      break;
    }
    parseToken(tok, cursor, settings, children);
  }
  return children;
}

function parseToken(
  tok: MarkupToken,
  cursor: TokenCursor,
  settings: ParserSettings,
  out: PsalmNode[],
): void {
  switch (tok.kind) {
    case 'openTag': {
      switch (tok.tagType.kind) {
        case 'staffOnly':
          if (settings.showStaffOnly) {
            out.push(...parseTagContent(cursor, settings));
          } else {
            removeTag(cursor);
          }
          break;
        case 'textOnly':
          if (settings.showTextOnly) {
            out.push(...parseTagContent(cursor, settings));
          } else {
            removeTag(cursor);
          }
          break;
        case 'dynamic':
        case 'addedDynamic':
          if (settings.showDynamics) {
            out.push({
              kind: 'tag',
              tagType: tok.tagType,
              children: parseTagContent(cursor, settings),
            });
          } else {
            removeTag(cursor);
          }
          break;
        case 'pronoMark':
          if (settings.showPronoMarks) {
            out.push({
              kind: 'tag',
              tagType: { kind: 'pronoMark' },
              children: parseTagContent(cursor, settings),
            });
          } else {
            removeTag(cursor);
          }
          break;
        case 'selah':
          if (settings.showSelahs) {
            out.push({
              kind: 'tag',
              tagType: { kind: 'selah' },
              children: parseTagContent(cursor, settings),
            });
          } else {
            removeTag(cursor);
          }
          break;
        default:
          out.push({
            kind: 'tag',
            tagType: tok.tagType,
            children: parseTagContent(cursor, settings),
          });
          break;
      }
      break;
    }
    case 'closeTag':
      // Stray close tag: ignored
      break;
    case 'mark':
      if (tok.markType.kind === 'emDash') {
        if (settings.showStaffOnly || settings.showPronoMarks) {
          out.push({ kind: 'mark', markType: tok.markType });
        }
      } else {
        out.push({ kind: 'mark', markType: tok.markType });
      }
      break;
    case 'text':
      out.push({ kind: 'text', value: tok.value });
      break;
  }
}

/** Parses a psalm line into an array of {@link PsalmNode} elements. */
export function parseLine(
  line: string,
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): PsalmNode[] {
  const cursor = makeCursor(Array.from(tokenizePsalmLine(line)));
  const nodes: PsalmNode[] = [];
  while (true) {
    const tok = cursor.next();
    if (!tok) {
      break;
    }
    parseToken(tok, cursor, settings, nodes);
  }
  return nodes;
}

/** Parses a psalm line into its head columns (verse, dynamic) and main body elements. */
export function parseLineStructured(
  line: string,
  settings: ParserSettings = DEFAULT_PARSER_SETTINGS,
): ParsedLine {
  const cursor = makeCursor(Array.from(tokenizePsalmLine(line)));
  let headVerse: PsalmNode | null = null;
  let headDynamic: PsalmNode | null = null;
  const body: PsalmNode[] = [];
  let inHead = true;

  while (true) {
    const tok = cursor.next();
    if (!tok) {
      break;
    }

    if (inHead && tok.kind === 'openTag') {
      if (tok.tagType.kind === 'verse' && headVerse === null) {
        headVerse = {
          kind: 'tag',
          tagType: { kind: 'verse' },
          children: parseTagContent(cursor, settings),
        };
        continue;
      }
      if (
        (tok.tagType.kind === 'dynamic' || tok.tagType.kind === 'addedDynamic') &&
        headDynamic === null
      ) {
        if (settings.showDynamics) {
          headDynamic = {
            kind: 'tag',
            tagType: tok.tagType,
            children: parseTagContent(cursor, settings),
          };
        } else {
          removeTag(cursor);
        }
        continue;
      }
    }

    inHead = false;
    parseToken(tok, cursor, settings, body);
  }

  return { headVerse, headDynamic, body };
}
