import { getTuneInfo, TUNE_SLUGS } from '@integrated-psalter/data/tune';
import {
  formatVersionSpec,
  parseCst,
  type CstNode,
  type CstNodeKind,
  type Token,
  type TokenKind,
} from '@integrated-psalter/selection/cst';

/** Token paired with its immediate enclosing CST node kind. */
export interface TokenWithParent {
  readonly token: Token;
  readonly parentKind: CstNodeKind | null;
}

/** Collects all leaf tokens in document order along with their enclosing CST node kind. */
export function collectTokensWithParent(
  node: CstNode,
  parent: CstNodeKind | null = null,
  acc: TokenWithParent[] = [],
): TokenWithParent[] {
  for (const child of node.children) {
    if (child.kind === 'token') {
      acc.push({ token: child.token, parentKind: parent });
    } else {
      collectTokensWithParent(child.node, child.node.kind, acc);
    }
  }
  return acc;
}

/** Maps a token and its enclosing CST node kind to a syntax-highlighting CSS class. */
export function tokenRoleClass(tok: Token, parentKind: CstNodeKind | null): string {
  switch (tok.kind.kind) {
    case 'whitespace':
      return 'token-whitespace';
    case 'punctuation':
      return 'token-punctuation';
    case 'keyword':
      switch (tok.kind.keyword) {
        case 'Psalm':
          return 'token-psalm';
        case 'Verse':
          return 'token-verse';
        case 'Part':
          return 'token-part';
        case 'Tune':
          return 'token-tune';
        case 'Version':
          return 'token-version';
      }
      break;
    case 'part':
      return 'token-part';
    case 'namedVerse':
      return 'token-verse';
    case 'version':
      return 'token-version';
    case 'word':
      return 'token-tune';
    case 'error':
      return 'token-error';
    case 'number':
      if (parentKind?.kind === 'psalm' || parentKind?.kind === 'psalmRange') {
        return 'token-psalm';
      }
      if (parentKind?.kind === 'tune') {
        return 'token-tune';
      }
      if (parentKind?.kind === 'partRange') {
        return 'token-part';
      }
      return 'token-verse';
  }
}

/** Parses leading ASCII digits and an optional single-character suffix (e.g. `"100a"`). */
export function parseNumberAndSuffix(s: string): { num: number; suffix: string | null } | null {
  if (s.length === 0) {
    return null;
  }
  let digitsEnd = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x30 && code <= 0x39) {
      digitsEnd = i + 1;
    } else {
      break;
    }
  }
  if (digitsEnd === 0) {
    return null;
  }
  const num = Number.parseInt(s.slice(0, digitsEnd), 10);
  if (!Number.isFinite(num)) {
    return null;
  }
  const remainder = s.slice(digitsEnd);
  const suffix = remainder.length === 1 ? remainder : null;
  return { num, suffix };
}

/** Mutates the `targetIdx`-th leaf token text inside a CST in place. */
export function mutateTokenInCst(node: CstNode, targetIdx: number, newText: string): boolean {
  const state = { counter: 0 };
  return mutateTokenRecursive(node, targetIdx, state, newText);
}

function mutateTokenRecursive(
  node: CstNode,
  targetIdx: number,
  state: { counter: number },
  newText: string,
): boolean {
  for (const child of node.children) {
    if (child.kind === 'token') {
      if (state.counter === targetIdx) {
        child.token.text = newText;
        if (child.token.kind.kind === 'number') {
          const parsed = parseNumberAndSuffix(newText.trim());
          if (parsed) {
            child.token.kind = { kind: 'number', num: parsed.num, suffix: parsed.suffix };
          }
        }
        return true;
      }
      state.counter += 1;
    } else if (mutateTokenRecursive(child.node, targetIdx, state, newText)) {
      return true;
    }
  }
  return false;
}

/** Formats a {@link TokenKind} for concise display in inspector tables and trees. */
export function formatTokenKind(kind: TokenKind): string {
  switch (kind.kind) {
    case 'whitespace':
      return 'Whitespace';
    case 'punctuation':
      return 'Punctuation';
    case 'keyword':
      return `Keyword(${kind.keyword})`;
    case 'version':
      return `Version(${formatVersionSpec(kind.spec)})`;
    case 'namedVerse':
      return `NamedVerse(${kind.named})`;
    case 'part':
      return `Part(${kind.part})`;
    case 'number':
      return kind.suffix !== null
        ? `Number(${kind.num}, '${kind.suffix}')`
        : `Number(${kind.num})`;
    case 'word':
      return 'Word';
    case 'error':
      return 'Error';
  }
}

/** Formats optional parsed fields of a {@link TokenKind} for the Token Detail card. */
export function formatTokenParsedExtra(kind: TokenKind): string | null {
  switch (kind.kind) {
    case 'number': {
      const s = kind.suffix !== null ? `'${kind.suffix}'` : 'null';
      return `num: ${kind.num}, suffix: ${s}`;
    }
    case 'keyword':
      return `keyword: ${kind.keyword}`;
    case 'part':
      return `part: ${kind.part}`;
    case 'namedVerse':
      return `namedVerse: ${kind.named}`;
    case 'version':
      return `version: ${formatVersionSpec(kind.spec)}`;
    default:
      return null;
  }
}

/** Returns display metadata for a {@link CstNodeKind} in the CST Hierarchy Tree. */
export function formatCstNodeMeta(kind: CstNodeKind): {
  tagName: string;
  tagClass: string;
  detail: string;
} {
  switch (kind.kind) {
    case 'selection':
      return { tagName: 'Selection', tagClass: 'node-tag-selection', detail: '' };
    case 'psalm':
      return {
        tagName: 'Psalm',
        tagClass: 'node-tag-psalm',
        detail: `psalm="${kind.psalm.value}", version=${kind.version ? formatVersionSpec(kind.version.spec) : 'null'}`,
      };
    case 'psalmRange':
      return {
        tagName: 'PsalmRange',
        tagClass: 'node-tag-psalm-range',
        detail: `from="${kind.fromPsalm.value}", to="${kind.toPsalm.value}", v_from=${kind.fromVerse ? `"${kind.fromVerse.value}"` : 'null'}, v_to=${kind.toVerse ? `"${kind.toVerse.value}"` : 'null'}`,
      };
    case 'verse':
      return {
        tagName: 'Verse',
        tagClass: 'node-tag-verse-range',
        detail: `value="${kind.value.value}"`,
      };
    case 'partRange':
      return {
        tagName: 'PartRange',
        tagClass: 'node-tag-part-range',
        detail: `from=${kind.partFrom ? `"${kind.partFrom.value}"` : 'null'}, to=${kind.partTo ? `"${kind.partTo.value}"` : 'null'}`,
      };
    case 'verseRange':
      return {
        tagName: 'VerseRange',
        tagClass: 'node-tag-verse-range',
        detail: `from=${kind.from ? `"${kind.from.value}"` : 'null'}, to=${kind.to ? `"${kind.to.value}"` : 'null'}`,
      };
    case 'version':
      return {
        tagName: 'Version',
        tagClass: 'node-tag-version',
        detail: `version=${formatVersionSpec(kind.spec)}`,
      };
    case 'tune':
      return {
        tagName: 'Tune',
        tagClass: 'node-tag-tune',
        detail: `value="${kind.value.value}", num=${kind.tuneNumber ? `"${kind.tuneNumber.value}"` : 'null'}`,
      };
  }
}

/** Simple indentation formatter for clean HTML snippet inspection. */
export function formatHtmlSnippet(raw: string): string {
  const lines = raw.replaceAll('><', '>\n<').split('\n');
  let indent = 0;
  let out = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (trimmed.startsWith('</')) {
      indent = Math.max(0, indent - 1);
    }

    out += `${'  '.repeat(indent)}${trimmed}\n`;

    if (
      trimmed.startsWith('<') &&
      !trimmed.startsWith('</') &&
      !trimmed.endsWith('/>') &&
      !trimmed.includes('</') &&
      !trimmed.startsWith('<br') &&
      !trimmed.startsWith('<hr') &&
      !trimmed.startsWith('<!')
    ) {
      indent += 1;
    }
  }

  return out;
}

/** Returns the current UTF-16 caret offset inside a `contenteditable` element. */
export function getCursorOffset(el: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) {
    return 0;
  }
  const range = sel.getRangeAt(0);
  if (!el.contains(range.startContainer)) {
    return 0;
  }
  const preRange = range.cloneRange();
  preRange.selectNodeContents(el);
  preRange.setEnd(range.startContainer, range.startOffset);
  return preRange.toString().length;
}

/** Restores the caret to the given UTF-16 offset inside a `contenteditable` element. */
export function setCursorOffset(el: HTMLElement, offset: number): void {
  const sel = window.getSelection();
  if (!sel) {
    return;
  }
  const clampedOffset = Math.max(0, offset);
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);

  let currentOffset = 0;
  let node: Node | null;
  while ((node = walker.nextNode()) !== null) {
    const len = node.nodeValue?.length ?? 0;
    if (currentOffset + len >= clampedOffset) {
      range.setStart(node, clampedOffset - currentOffset);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    currentOffset += len;
  }

  const lastChild = el.lastChild;
  if (lastChild) {
    range.selectNodeContents(lastChild);
    range.collapse(false);
  } else {
    range.selectNodeContents(el);
    range.collapse(true);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

/** Safely renders syntax-highlighted token spans inside a `contenteditable` container. */
export function renderSyntaxHighlightedEditor(
  el: HTMLElement,
  text: string,
  selectedIdx: number | null,
): void {
  const cst = parseCst(text);
  const tokensWithParent = collectTokensWithParent(cst);
  const frag = document.createDocumentFragment();

  for (let idx = 0; idx < tokensWithParent.length; idx++) {
    const { token, parentKind } = tokensWithParent[idx]!;
    const span = document.createElement('span');
    const role = tokenRoleClass(token, parentKind);
    span.className =
      selectedIdx === idx
        ? `token-node ${role} selected highlight-token-node`
        : `token-node ${role}`;
    span.setAttribute('data-idx', String(idx));
    span.textContent = token.text;
    frag.appendChild(span);
  }

  el.replaceChildren(frag);
}

/** Keeps a `contenteditable` element single-line and forces pasted text to plain text. */
export function attachPlainTextPasteAndSingleLine(
  el: HTMLElement,
  onTextMutated: () => void,
): void {
  el.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
    }
  });

  el.addEventListener('paste', (ev: ClipboardEvent) => {
    ev.preventDefault();
    const raw = ev.clipboardData?.getData('text/plain') ?? '';
    const singleLine = raw.replace(/\r?\n+/g, ' ');
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      return;
    }
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(singleLine);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    onTextMutated();
  });
}

/** Strips any trailing `<variation>` tag from a canonical tune name. */
export function extractTuneBaseName(fullName: string): string {
  const trimmed = fullName.trim();
  if (trimmed.length === 0) {
    return '';
  }
  const match = /^(.*?)(?:\s*<[^>]*>)?$/.exec(trimmed);
  return match?.[1]?.trim() ?? trimmed;
}

/** Returns all canonical tune names sharing the same base name (case-insensitive). */
export function getTuneVariations(baseName: string): string[] {
  const needle = baseName.trim().toLowerCase();
  if (needle.length === 0) {
    return [];
  }
  const matches: string[] = [];
  for (const slug of TUNE_SLUGS) {
    const info = getTuneInfo(slug);
    if (extractTuneBaseName(info.name).toLowerCase() === needle) {
      matches.push(info.name);
    }
  }
  return matches;
}
