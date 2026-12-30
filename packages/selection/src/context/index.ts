import {
  cloneBoundToken,
  cloneBoundVersion,
  cloneCstNodeKind,
  createBoundToken,
  createPsalmNode,
  createSpan,
  createToken,
  createTuneNode,
  cstElementSpan,
  cstToString,
  parseCst,
  type BoundNode,
  type BoundToken,
  type BoundVersion,
  type CstElement,
  type CstNode,
  type CstNodeKind,
  type Token,
} from '../cst/index.js';

/** The syntactic element focused at the cursor position. */
export const FocusType = {
  Psalm: 'Psalm',
  FromVerse: 'FromVerse',
  ToVerse: 'ToVerse',
  Part: 'Part',
  Version: 'Version',
  Tune: 'Tune',
} as const;
export type FocusType = (typeof FocusType)[keyof typeof FocusType];

/** Target category to clear from a selection. */
export const ClearTarget = {
  /** All psalm portions in the selection. */
  Psalm: 'Psalm',
  /** All verse/part ranges of the active psalm only. */
  Verses: 'Verses',
  /** The tune (and its `;` separator). */
  Tune: 'Tune',
} as const;
export type ClearTarget = (typeof ClearTarget)[keyof typeof ClearTarget];

/** Active target to remove from a selection at the cursor position. */
export const RemoveTarget = {
  /** Active psalm portion at cursor (removes whole PsalmRange if inside one). */
  Psalm: 'Psalm',
  /** Active verse/part range (or both lone verses of an active PsalmRange). */
  Verses: 'Verses',
  /** Active single verse or part endpoint (+ its `-` or `:` separator). */
  Verse: 'Verse',
  /** The tune (and its `;` separator). */
  Tune: 'Tune',
} as const;
export type RemoveTarget = (typeof RemoveTarget)[keyof typeof RemoveTarget];

/** Optional settings for {@link modifyFocus}. */
export interface ModifyFocusOptions {
  /**
   * When `true`, clears sub-items owned by the modified element rather than
   * removing or collapsing the element itself (e.g. changing a psalm clears its
   * verses/parts and any separate version, and changing `FromVerse` clears `-to`).
   */
  readonly replace?: boolean;
}

/** Active verse or part portion in a {@link SelectionContext}. */
export type ContextPortion =
  | { readonly kind: 'verses'; readonly from: string; readonly to: string | null }
  | { readonly kind: 'part'; readonly part: string };

/** High-level selection context at a specific cursor offset. */
export interface SelectionContext {
  readonly psalm: string | null;
  readonly tune: string | null;
  readonly portion: ContextPortion | null;
  readonly focus: FocusType | null;
}

/** Result of an in-place selection edit. */
export interface EditResult {
  readonly text: string;
  readonly cursor: number;
}

/** Raw verse portion bound to CST tokens and node position. */
export interface RawVersePortion {
  from: BoundToken | null;
  to: BoundToken | null;
  rangeIdx: number | null;
}

/** Raw part portion bound to CST tokens and node position. */
export interface RawPartPortion {
  partFrom: BoundToken | null;
  partTo: BoundToken | null;
  activePart: BoundToken | null;
  rangeIdx: number | null;
}

/** Raw portion type bound to CST tokens. */
export type RawPortion =
  | { readonly kind: 'verses'; readonly value: RawVersePortion }
  | { readonly kind: 'part'; readonly value: RawPartPortion };

/** Raw context preserving CST tokens, bindings, and child indices. */
export interface RawSelectionContext {
  psalm: BoundToken | null;
  psalmDisplay: string | null;
  version: BoundVersion | null;
  tune: BoundToken | null;
  tuneDisplay: string | null;
  portion: RawPortion | null;
  focus: FocusType | null;
  portionIdx: number | null;
}

function emptyRawContext(): RawSelectionContext {
  return {
    psalm: null,
    psalmDisplay: null,
    version: null,
    tune: null,
    tuneDisplay: null,
    portion: null,
    focus: null,
    portionIdx: null,
  };
}

function cloneRawContext(raw: RawSelectionContext): RawSelectionContext {
  let portion: RawPortion | null = null;
  if (raw.portion?.kind === 'verses') {
    const v = raw.portion.value;
    portion = {
      kind: 'verses',
      value: {
        from: v.from ? cloneBoundToken(v.from) : null,
        to: v.to ? cloneBoundToken(v.to) : null,
        rangeIdx: v.rangeIdx,
      },
    };
  } else if (raw.portion?.kind === 'part') {
    const p = raw.portion.value;
    portion = {
      kind: 'part',
      value: {
        partFrom: p.partFrom ? cloneBoundToken(p.partFrom) : null,
        partTo: p.partTo ? cloneBoundToken(p.partTo) : null,
        activePart: p.activePart ? cloneBoundToken(p.activePart) : null,
        rangeIdx: p.rangeIdx,
      },
    };
  }
  return {
    psalm: raw.psalm ? cloneBoundToken(raw.psalm) : null,
    psalmDisplay: raw.psalmDisplay,
    version: raw.version ? cloneBoundVersion(raw.version) : null,
    tune: raw.tune ? cloneBoundToken(raw.tune) : null,
    tuneDisplay: raw.tuneDisplay,
    portion,
    focus: raw.focus,
    portionIdx: raw.portionIdx,
  };
}

function intoSelectionContext(raw: RawSelectionContext): SelectionContext {
  let portion: ContextPortion | null = null;
  if (raw.portion?.kind === 'verses') {
    const fromStr = raw.portion.value.from?.value ?? '';
    const toStr = raw.portion.value.to ? raw.portion.value.to.value : null;
    if (fromStr.length > 0 || toStr !== null) {
      portion = { kind: 'verses', from: fromStr, to: toStr };
    }
  } else if (raw.portion?.kind === 'part') {
    const pf = raw.portion.value.activePart ?? raw.portion.value.partFrom;
    if (pf && pf.value.length > 0) {
      portion = { kind: 'part', part: pf.value };
    }
  }

  const psalmRaw = raw.psalmDisplay ?? raw.psalm?.value ?? null;
  const tuneRaw = raw.tuneDisplay ?? raw.tune?.value ?? null;

  return {
    psalm: psalmRaw !== null && psalmRaw.length > 0 ? psalmRaw : null,
    tune: tuneRaw !== null && tuneRaw.length > 0 ? tuneRaw : null,
    portion,
    focus: raw.focus,
  };
}

interface TokenWithAncestors {
  readonly token: Token;
  readonly ancestors: readonly CstNodeKind[];
  readonly rawCtx: RawSelectionContext;
  readonly isToVerse: boolean;
}

function collectTokenHierarchy(
  node: CstNode,
  ancestors: CstNodeKind[],
  currentRaw: RawSelectionContext,
  isRoot: boolean,
  acc: TokenWithAncestors[],
  inheritedToHalf = false,
): void {
  const oldRaw = cloneRawContext(currentRaw);

  if (node.kind.kind === 'psalm') {
    const psalm = node.kind.psalm;
    const version = node.kind.version;
    currentRaw.psalm = psalm.value.length > 0 ? cloneBoundToken(psalm) : null;
    currentRaw.version = version ? cloneBoundVersion(version) : null;

    let pStr = psalm.value;
    if (version) {
      if (version.spec.kind === 'number') {
        if (version.spec.value === 1) {
          if (!pStr.endsWith('a') && !pStr.endsWith('b')) {
            pStr += 'a';
          }
        } else if (version.spec.value === 2) {
          if (!pStr.endsWith('a') && !pStr.endsWith('b')) {
            pStr += 'b';
          }
        } else {
          pStr += String(version.spec.value);
        }
      } else {
        pStr += version.spec.value;
      }
    }
    currentRaw.psalmDisplay = pStr.length > 0 ? pStr : null;

    for (let j = 0; j < node.children.length; j++) {
      const child = node.children[j]!;
      if (child.kind === 'node') {
        if (child.node.kind.kind === 'verseRange') {
          const { from, to } = child.node.kind;
          const hasContent = (from !== null && from.value.length > 0) || to !== null;
          if (hasContent) {
            currentRaw.portion = {
              kind: 'verses',
              value: {
                from: from ? cloneBoundToken(from) : null,
                to: to ? cloneBoundToken(to) : null,
                rangeIdx: j,
              },
            };
          }
          break;
        }
        if (child.node.kind.kind === 'partRange') {
          const { partFrom, partTo } = child.node.kind;
          if (partFrom !== null) {
            currentRaw.portion = {
              kind: 'part',
              value: {
                partFrom: cloneBoundToken(partFrom),
                partTo: partTo ? cloneBoundToken(partTo) : null,
                activePart: cloneBoundToken(partFrom),
                rangeIdx: j,
              },
            };
          }
          break;
        }
      }
    }
  } else if (node.kind.kind === 'psalmRange') {
    const { fromPsalm, fromVerse } = node.kind;
    if (fromPsalm.value.length > 0) {
      currentRaw.psalm = cloneBoundToken(fromPsalm);
      currentRaw.psalmDisplay = fromPsalm.value;
    } else {
      currentRaw.psalm = null;
      currentRaw.psalmDisplay = null;
    }
    currentRaw.version = null;
    const hasContent = fromVerse !== null && fromVerse.value.length > 0;
    currentRaw.portion = hasContent
      ? {
          kind: 'verses',
          value: {
            from: fromVerse ? createBoundToken(fromVerse.value, fromVerse.nodeIdx) : null,
            to: null,
            rangeIdx: null,
          },
        }
      : null;
  } else if (node.kind.kind === 'verseRange') {
    const { from, to } = node.kind;
    const hasContent = (from !== null && from.value.length > 0) || to !== null;
    if (hasContent) {
      const rangeIdx =
        currentRaw.portion?.kind === 'verses' ? currentRaw.portion.value.rangeIdx : null;
      currentRaw.portion = {
        kind: 'verses',
        value: {
          from: from ? cloneBoundToken(from) : null,
          to: to ? cloneBoundToken(to) : null,
          rangeIdx,
        },
      };
    } else {
      currentRaw.portion = null;
    }
  } else if (node.kind.kind === 'partRange') {
    const { partFrom, partTo } = node.kind;
    const hasContent =
      (partFrom !== null && partFrom.value.length > 0) ||
      (partTo !== null && partTo.value.length > 0);
    if (hasContent) {
      const rangeIdx =
        currentRaw.portion?.kind === 'part' ? currentRaw.portion.value.rangeIdx : null;
      currentRaw.portion = {
        kind: 'part',
        value: {
          partFrom: partFrom ? cloneBoundToken(partFrom) : null,
          partTo: partTo ? cloneBoundToken(partTo) : null,
          activePart: partFrom ? cloneBoundToken(partFrom) : null,
          rangeIdx,
        },
      };
    } else {
      currentRaw.portion = null;
    }
  }

  ancestors.push(cloneCstNodeKind(node.kind));
  let seenDashInRange = false;

  for (let idx = 0; idx < node.children.length; idx++) {
    const child = node.children[idx]!;

    if (isRoot) {
      currentRaw.portionIdx = idx;
      currentRaw.psalm = null;
      currentRaw.psalmDisplay = null;
      currentRaw.portion = null;
      currentRaw.version = null;
    } else if (node.kind.kind === 'psalm' && child.kind === 'node') {
      if (child.node.kind.kind === 'verseRange') {
        const { from, to } = child.node.kind;
        const hasContent = (from !== null && from.value.length > 0) || to !== null;
        currentRaw.portion = hasContent
          ? {
              kind: 'verses',
              value: {
                from: from ? cloneBoundToken(from) : null,
                to: to ? cloneBoundToken(to) : null,
                rangeIdx: idx,
              },
            }
          : null;
      } else if (child.node.kind.kind === 'partRange') {
        const { partFrom, partTo } = child.node.kind;
        const hasContent =
          (partFrom !== null && partFrom.value.length > 0) ||
          (partTo !== null && partTo.value.length > 0);
        currentRaw.portion = hasContent
          ? {
              kind: 'part',
              value: {
                partFrom: partFrom ? cloneBoundToken(partFrom) : null,
                partTo: partTo ? cloneBoundToken(partTo) : null,
                activePart: partFrom ? cloneBoundToken(partFrom) : null,
                rangeIdx: idx,
              },
            }
          : null;
      }
    }

    if (child.kind === 'token') {
      const tok = child.token;
      const isDash = tok.text === '-' || tok.text.toLowerCase() === 'to';
      const isTo =
        node.kind.kind === 'verse'
          ? inheritedToHalf
          : (node.kind.kind === 'verseRange' ||
              node.kind.kind === 'partRange' ||
              node.kind.kind === 'psalmRange') &&
            seenDashInRange;

      acc.push({
        token: tok,
        ancestors: ancestors.slice(),
        rawCtx: cloneRawContext(currentRaw),
        isToVerse: isTo,
      });

      if (isDash) {
        seenDashInRange = true;
        if (node.kind.kind === 'psalmRange') {
          const { toPsalm, toVerse } = node.kind;
          if (toPsalm.value.length > 0) {
            currentRaw.psalm = cloneBoundToken(toPsalm);
            currentRaw.psalmDisplay = toPsalm.value;
          } else {
            currentRaw.psalm = null;
            currentRaw.psalmDisplay = null;
          }
          const hasContent = toVerse !== null && toVerse.value.length > 0;
          currentRaw.portion = hasContent
            ? {
                kind: 'verses',
                value: {
                  from: null,
                  to: toVerse ? createBoundToken(toVerse.value, toVerse.nodeIdx) : null,
                  rangeIdx: null,
                },
              }
            : null;
        }
        if (node.kind.kind === 'partRange' && node.kind.partTo !== null) {
          if (currentRaw.portion?.kind === 'part') {
            currentRaw.portion.value.activePart = cloneBoundToken(node.kind.partTo);
          }
        }
      }
    } else {
      const nextToHalf = node.kind.kind === 'psalmRange' ? seenDashInRange : inheritedToHalf;
      collectTokenHierarchy(child.node, ancestors, currentRaw, false, acc, nextToHalf);
    }
  }

  ancestors.pop();
  Object.assign(currentRaw, oldRaw);
}

function extractTuneToken(cst: CstNode): BoundToken | null {
  for (const child of cst.children) {
    if (child.kind === 'node') {
      if (child.node.kind.kind === 'tune') {
        return cloneBoundToken(child.node.kind.value);
      }
      const nested = extractTuneToken(child.node);
      if (nested !== null) {
        return nested;
      }
    }
  }
  return null;
}

function extractTuneFromCst(cst: CstNode): string | null {
  for (const child of cst.children) {
    if (child.kind === 'node') {
      if (child.node.kind.kind === 'tune') {
        let s = child.node.kind.value.value;
        if (child.node.kind.tuneNumber !== null) {
          s += s.length > 0 ? ` #${child.node.kind.tuneNumber.value}` : `#${child.node.kind.tuneNumber.value}`;
        }
        if (s.length > 0) {
          return s;
        }
      }
      const nested = extractTuneFromCst(child.node);
      if (nested !== null) {
        return nested;
      }
    }
  }
  return null;
}

function findFocusedToken(
  tokens: readonly TokenWithAncestors[],
  cursorOffset: number,
): readonly [number, TokenWithAncestors] | null {
  if (tokens.length === 0) {
    return null;
  }
  for (let i = 0; i < tokens.length; i++) {
    const item = tokens[i]!;
    if (cursorOffset >= item.token.span.start && cursorOffset < item.token.span.end) {
      return [i, item];
    }
  }
  const lastIdx = tokens.length - 1;
  return [lastIdx, tokens[lastIdx]!];
}

function hasAncestor(item: TokenWithAncestors, kind: CstNodeKind['kind']): boolean {
  return item.ancestors.some((a) => a.kind === kind);
}

function isEmptyUnanchoredVerseRange(ctx: RawSelectionContext): boolean {
  return (
    ctx.psalm === null &&
    ctx.portion?.kind === 'verses' &&
    (ctx.portion.value.from?.value ?? '').length === 0 &&
    (ctx.portion.value.to?.value ?? '').length === 0
  );
}

function focusAfterComma(
  allTokens: readonly TokenWithAncestors[],
  commaIdx: number,
): FocusType {
  for (let i = commaIdx - 1; i >= 0; i--) {
    const p = allTokens[i]!;
    if (p.token.kind.kind === 'whitespace') continue;
    if (hasAncestor(p, 'psalmRange')) return 'Psalm';
    if (hasAncestor(p, 'verseRange')) {
      return isEmptyUnanchoredVerseRange(p.rawCtx) ? 'Psalm' : 'FromVerse';
    }
    if (hasAncestor(p, 'partRange')) return 'Part';
    return 'Psalm';
  }
  return 'Psalm';
}

function computeTokenFocus(
  item: TokenWithAncestors,
  allTokens: readonly TokenWithAncestors[],
  idx: number,
  cursorOffset: number,
): FocusType | null {
  const inTune = hasAncestor(item, 'tune');
  const inVerse = hasAncestor(item, 'verseRange') || hasAncestor(item, 'verse');
  const inPart = hasAncestor(item, 'partRange');
  const inVersion = hasAncestor(item, 'version');
  const inPsalmRange = hasAncestor(item, 'psalmRange');
  const inPsalm = hasAncestor(item, 'psalm');

  switch (item.token.kind.kind) {
    case 'keyword':
      switch (item.token.kind.keyword) {
        case 'Psalm':
          return 'Psalm';
        case 'Part':
          return 'Part';
        case 'Tune':
          return 'Tune';
        case 'Verse':
          return 'FromVerse';
        case 'Version':
          return 'Version';
      }
      break;
    case 'version':
      return 'Version';
    case 'part':
      return 'Part';
    case 'namedVerse':
      if (inTune) return 'Tune';
      if (inPart) return 'Part';
      return item.isToVerse ? 'ToVerse' : 'FromVerse';
    case 'number': {
      const suffix = item.token.kind.suffix;
      if (inTune) {
        return 'Tune';
      }
      if (inPart) {
        return 'Part';
      }
      if (inVerse) {
        return item.isToVerse ? 'ToVerse' : 'FromVerse';
      }
      if (inPsalm && (suffix === 'a' || suffix === 'b') && cursorOffset === item.token.span.end) {
        return 'Version';
      }
      return 'Psalm';
    }
    case 'word':
      if (inTune) return 'Tune';
      if (inPart) return 'Part';
      if (inVersion) return 'Version';
      if (inVerse) {
        if (isEmptyUnanchoredVerseRange(item.rawCtx)) return 'Psalm';
        return item.isToVerse ? 'ToVerse' : 'FromVerse';
      }
      return 'Tune';
    case 'punctuation': {
      const text = item.token.text;
      const afterToken = cursorOffset >= item.token.span.end;
      if (text === ':') {
        for (let i = idx - 1; i >= 0; i--) {
          const t = allTokens[i]!;
          if (t.token.kind.kind === 'keyword') {
            if (t.token.kind.keyword === 'Part') {
              return 'Part';
            }
            break;
          }
        }
        if (inPart) return 'Part';
        if (afterToken) {
          return item.isToVerse ? 'ToVerse' : 'FromVerse';
        }
        if (inVerse) return 'FromVerse';
        return 'Psalm';
      }
      if (text === ';' || text === ',') {
        if (afterToken) {
          if (text === ';') {
            return 'Tune';
          }
          return focusAfterComma(allTokens, idx);
        }
        for (let i = idx - 1; i >= 0; i--) {
          const p = allTokens[i]!;
          if (p.token.kind.kind !== 'whitespace') {
            if (p.token.text === ':') {
              if (hasAncestor(p, 'partRange')) return 'Part';
              return 'FromVerse';
            }
            if (hasAncestor(p, 'verseRange')) {
              if (isEmptyUnanchoredVerseRange(p.rawCtx)) {
                return 'Psalm';
              }
              return p.isToVerse ||
                p.token.text === '-' ||
                p.token.text.toLowerCase() === 'to'
                ? 'ToVerse'
                : 'FromVerse';
            }
            if (hasAncestor(p, 'verse')) {
              return p.isToVerse ? 'ToVerse' : 'FromVerse';
            }
            if (hasAncestor(p, 'partRange')) {
              return 'Part';
            }
            return 'Psalm';
          }
        }
        return 'Psalm';
      }
      if (text === '-' || text.toLowerCase() === 'to') {
        if (afterToken) {
          if (inVerse) {
            return isEmptyUnanchoredVerseRange(item.rawCtx) ? 'Psalm' : 'ToVerse';
          }
          if (inPart) return 'Part';
          return 'Psalm';
        }
        if (inVerse) {
          return isEmptyUnanchoredVerseRange(item.rawCtx) ? 'Psalm' : 'FromVerse';
        }
        if (inPart) return 'Part';
        if (inPsalmRange) {
          const hasFromVerse = item.ancestors.some(
            (a) => a.kind === 'psalmRange' && a.fromVerse !== null,
          );
          return hasFromVerse ? 'FromVerse' : 'Psalm';
        }
        return 'Psalm';
      }
      if (text === '#') {
        return 'Tune';
      }
      if (inTune) return 'Tune';
      if (inPart) return 'Part';
      if (inVerse) {
        if (isEmptyUnanchoredVerseRange(item.rawCtx)) return 'Psalm';
        return item.isToVerse ? 'ToVerse' : 'FromVerse';
      }
      return 'Psalm';
    }
    case 'whitespace': {
      let prevNonWs: TokenWithAncestors | undefined;
      let prevNonWsIdx = -1;
      for (let i = idx - 1; i >= 0; i--) {
        if (allTokens[i]!.token.kind.kind !== 'whitespace') {
          prevNonWs = allTokens[i]!;
          prevNonWsIdx = i;
          break;
        }
      }
      let nextNonWs: TokenWithAncestors | undefined;
      for (let i = idx + 1; i < allTokens.length; i++) {
        if (allTokens[i]!.token.kind.kind !== 'whitespace') {
          nextNonWs = allTokens[i]!;
          break;
        }
      }

      if (prevNonWs && prevNonWs.token.kind.kind === 'punctuation' && prevNonWs.token.text === ',') {
        return focusAfterComma(allTokens, prevNonWsIdx);
      }
      if (inTune) return 'Tune';
      if (inPart) return 'Part';
      if (inVerse) {
        if (isEmptyUnanchoredVerseRange(item.rawCtx)) return 'Psalm';
        return item.isToVerse ? 'ToVerse' : 'FromVerse';
      }
      if (prevNonWs) {
        if (prevNonWs.token.kind.kind === 'keyword') {
          switch (prevNonWs.token.kind.keyword) {
            case 'Part':
              return 'Part';
            case 'Verse':
              return 'FromVerse';
            case 'Psalm':
              return 'Psalm';
            case 'Tune':
              return 'Tune';
            case 'Version':
              return 'Version';
          }
        } else if (prevNonWs.token.kind.kind === 'punctuation' && prevNonWs.token.text === ':') {
          const isAfterPart = allTokens
            .slice(0, idx)
            .some((t) => t.token.kind.kind === 'keyword' && t.token.kind.keyword === 'Part');
          if (isAfterPart) return 'Part';
          return item.isToVerse ? 'ToVerse' : 'FromVerse';
        } else if (prevNonWs.token.kind.kind === 'punctuation' && prevNonWs.token.text === ';') {
          if (
            nextNonWs &&
            nextNonWs.token.kind.kind === 'keyword' &&
            nextNonWs.token.kind.keyword === 'Psalm'
          ) {
            return 'Psalm';
          }
          return 'Tune';
        } else if (
          prevNonWs.token.kind.kind === 'punctuation' &&
          (prevNonWs.token.text === '-' || prevNonWs.token.text.toLowerCase() === 'to')
        ) {
          if (hasAncestor(prevNonWs, 'verseRange')) {
            return isEmptyUnanchoredVerseRange(prevNonWs.rawCtx) ? 'Psalm' : 'ToVerse';
          }
          if (hasAncestor(prevNonWs, 'partRange')) return 'Part';
          return 'Psalm';
        } else if (hasAncestor(prevNonWs, 'verseRange') && prevNonWs.isToVerse) {
          return 'ToVerse';
        } else if (hasAncestor(prevNonWs, 'verse')) {
          return prevNonWs.isToVerse ? 'ToVerse' : 'FromVerse';
        } else if (hasAncestor(prevNonWs, 'partRange')) {
          return 'Part';
        } else if (hasAncestor(prevNonWs, 'tune')) {
          return 'Tune';
        } else {
          return 'Psalm';
        }
      }
      return 'Psalm';
    }
    case 'error':
      if (inTune) return 'Tune';
      if (inVerse) {
        if (isEmptyUnanchoredVerseRange(item.rawCtx)) return 'Psalm';
        return item.isToVerse ? 'ToVerse' : 'FromVerse';
      }
      return 'Psalm';
  }
}

/** Computes the {@link RawSelectionContext} at `cursorOffset`. */
export function getContextRaw(cst: CstNode, cursorOffset: number): RawSelectionContext {
  const tune = extractTuneToken(cst);
  const tuneDisplay = extractTuneFromCst(cst);

  const ancestors: CstNodeKind[] = [];
  const currentRaw = emptyRawContext();
  const tokensWithHierarchy: TokenWithAncestors[] = [];

  collectTokenHierarchy(cst, ancestors, currentRaw, true, tokensWithHierarchy);

  if (tokensWithHierarchy.length === 0) {
    return { ...emptyRawContext(), tune, tuneDisplay };
  }

  const focusedInfo = findFocusedToken(tokensWithHierarchy, cursorOffset);
  if (!focusedInfo) {
    return { ...emptyRawContext(), tune, tuneDisplay };
  }

  let [focusedIdx, focusedItem] = focusedInfo;

  if (focusedItem.token.kind.kind === 'whitespace') {
    let prevNonWs: TokenWithAncestors | undefined;
    for (let i = focusedIdx - 1; i >= 0; i--) {
      if (tokensWithHierarchy[i]!.token.kind.kind !== 'whitespace') {
        prevNonWs = tokensWithHierarchy[i]!;
        break;
      }
    }
    if (prevNonWs && prevNonWs.token.text === ',') {
      for (let i = focusedIdx + 1; i < tokensWithHierarchy.length; i++) {
        if (tokensWithHierarchy[i]!.token.kind.kind !== 'whitespace') {
          focusedIdx = i;
          focusedItem = tokensWithHierarchy[i]!;
          break;
        }
      }
    }
  }

  const focus = computeTokenFocus(focusedItem, tokensWithHierarchy, focusedIdx, cursorOffset);
  const result = cloneRawContext(focusedItem.rawCtx);
  result.focus = focus;

  if (result.psalm === null) {
    let lastBefore: TokenWithAncestors | null = null;
    let firstAfter: TokenWithAncestors | null = null;
    for (const item of tokensWithHierarchy) {
      if (item.rawCtx.psalm !== null) {
        if (item.token.span.start <= cursorOffset) {
          lastBefore = item;
        } else if (firstAfter === null) {
          firstAfter = item;
        }
      }
    }

    let hasSeparatorAfterLast = false;
    if (lastBefore !== null) {
      for (const item of tokensWithHierarchy) {
        if (
          item.token.span.start >= lastBefore.token.span.end &&
          item.token.span.end <= cursorOffset &&
          (item.token.text === ';' || item.token.text === ',')
        ) {
          hasSeparatorAfterLast = true;
          break;
        }
      }
    }

    const chosen = hasSeparatorAfterLast
      ? (firstAfter ?? lastBefore)
      : (lastBefore ?? firstAfter);

    if (chosen !== null) {
      const cloned = cloneRawContext(chosen.rawCtx);
      result.psalm = cloned.psalm;
      result.psalmDisplay = cloned.psalmDisplay;
      result.version = cloned.version;
      result.portion = cloned.portion;
      result.portionIdx = cloned.portionIdx;
    }
  }

  result.tune = tune;
  result.tuneDisplay = tuneDisplay;
  return result;
}

/** Computes the {@link SelectionContext} at the given UTF-16 `cursorOffset`. */
export function getContext(cst: CstNode, cursorOffset: number): SelectionContext {
  return intoSelectionContext(getContextRaw(cst, cursorOffset));
}

/** Parses `input` and computes the {@link SelectionContext} at `cursorOffset`. */
export function getContextFromStr(input: string, cursorOffset: number): SelectionContext {
  return getContext(parseCst(input), cursorOffset);
}

function insertStr(s: string, index: number, insertion: string): string {
  return s.slice(0, index) + insertion + s.slice(index);
}

function replaceBoundVerseNode(
  parent: CstNode,
  bound: BoundNode | null,
  value: string,
): number | null {
  if (!bound || bound.nodeIdx >= parent.children.length) {
    return null;
  }
  const el = parent.children[bound.nodeIdx]!;
  if (el.kind === 'node' && el.node.kind.kind === 'verse') {
    const idx = el.node.kind.value.childIdx;
    const inner = el.node.children[idx];
    if (inner && inner.kind === 'token') {
      const start = inner.token.span.start;
      el.node.children[idx] = {
        kind: 'token',
        token: createToken(createSpan(start, start + value.length), value, inner.token.kind),
      };
      el.node.kind.value.value = value;
      bound.value = value;
      return start + value.length;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// CST Delimited-List Primitives
// ---------------------------------------------------------------------------

function isWhitespaceEl(el: CstElement): boolean {
  return el.kind === 'token' && el.token.kind.kind === 'whitespace';
}

function isPsalmPortionEl(el: CstElement): boolean {
  return (
    el.kind === 'node' &&
    (el.node.kind.kind === 'psalm' || el.node.kind.kind === 'psalmRange')
  );
}

function isTuneEl(el: CstElement): boolean {
  return el.kind === 'node' && el.node.kind.kind === 'tune' && el.node.children.length > 0;
}

function isSelectionItem(el: CstElement): boolean {
  return isPsalmPortionEl(el) || isTuneEl(el);
}

function isSelectionSep(el: CstElement): boolean {
  return (
    el.kind === 'token' &&
    el.token.kind.kind === 'punctuation' &&
    (el.token.text === ';' || el.token.text === ',')
  );
}

function isRangeEl(el: CstElement): boolean {
  return (
    el.kind === 'node' &&
    (el.node.kind.kind === 'verseRange' || el.node.kind.kind === 'partRange')
  );
}

function isCommaSep(el: CstElement): boolean {
  return el.kind === 'token' && el.token.kind.kind === 'punctuation' && el.token.text === ',';
}

function isDashSep(el: CstElement): boolean {
  return (
    el.kind === 'token' &&
    el.token.kind.kind === 'punctuation' &&
    (el.token.text === '-' || el.token.text.toLowerCase() === 'to')
  );
}

function isColonToken(el: CstElement): boolean {
  return el.kind === 'token' && el.token.kind.kind === 'punctuation' && el.token.text === ':';
}

function isPsalmKeywordEl(el: CstElement): boolean {
  return (
    el.kind === 'token' &&
    el.token.kind.kind === 'keyword' &&
    el.token.kind.keyword === 'Psalm'
  );
}

function elementTextLen(el: CstElement): number {
  return el.kind === 'token' ? el.token.text.length : cstToString(el.node).length;
}

function offsetBeforeIndex(parent: CstNode, idx: number): number {
  let offset = 0;
  for (let i = 0; i < idx && i < parent.children.length; i++) {
    offset += elementTextLen(parent.children[i]!);
  }
  return offset;
}

/**
 * Removes matching structural items from a delimited CST list along with
 * whichever adjacent separator + trivia existed solely to attach them.
 */
function removeListItems(
  parent: CstNode,
  isItem: (el: CstElement) => boolean,
  isSep: (el: CstElement) => boolean,
  shouldRemove: (el: CstElement, idx: number) => boolean,
  startIdx = 0,
): boolean {
  const itemIndices: number[] = [];
  const kept: number[] = [];
  const dropped: number[] = [];

  for (let i = startIdx; i < parent.children.length; i++) {
    const el = parent.children[i]!;
    if (!isItem(el)) continue;
    itemIndices.push(i);
    if (shouldRemove(el, i)) {
      dropped.push(i);
    } else {
      kept.push(i);
    }
  }

  if (dropped.length === 0) {
    return false;
  }

  if (kept.length === 0) {
    parent.children = parent.children.filter((el, i) => {
      if (i < startIdx) return true;
      return !isItem(el) && !isSep(el) && !isWhitespaceEl(el);
    });
    return true;
  }

  const firstOriginalItem = itemIndices[0]!;
  const firstKept = kept[0]!;
  const lastKept = kept[kept.length - 1]!;
  const droppedSet = new Set(dropped);
  const keptSet = new Set(kept);
  const out: CstElement[] = [];

  // Keep everything before the list starts (prefix / introducer)
  for (let i = 0; i < firstOriginalItem; i++) {
    out.push(parent.children[i]!);
  }

  let keptPos = 0;
  let prevKept = -1;
  let lastDroppedInGap = -1;

  for (let i = firstKept; i <= lastKept; i++) {
    const el = parent.children[i]!;
    if (keptSet.has(i)) {
      out.push(el);
      prevKept = i;
      keptPos += 1;
      lastDroppedInGap = -1;
      continue;
    }

    // Inside a gap (prevKept, nextKept)
    const nextKept = kept[keptPos]!;
    if (lastDroppedInGap === -1) {
      // Find whether any dropped item sits in this gap
      let lastD = -1;
      for (let j = prevKept + 1; j < nextKept; j++) {
        if (droppedSet.has(j)) {
          lastD = j;
        }
      }
      lastDroppedInGap = lastD === -1 ? -2 : lastD;
    }

    if (lastDroppedInGap === -2 || i > lastDroppedInGap) {
      if (!droppedSet.has(i)) {
        out.push(el);
      }
    }
  }

  // Keep any trailing non-list elements after lastKept (e.g. a trailing version node)
  for (let i = lastKept + 1; i < parent.children.length; i++) {
    const el = parent.children[i]!;
    if (!droppedSet.has(i) && !isSep(el) && !isWhitespaceEl(el)) {
      out.push(el);
    }
  }

  parent.children = out;
  return true;
}

/**
 * Inserts a new structural item at the start of a delimited CST list,
 * reusing an existing leading separator if one is already present.
 * Returns the UTF-16 cursor offset immediately after the inserted item.
 */
function prependListItem(
  parent: CstNode,
  itemNode: CstNode,
  sepText: string,
  isItem: (el: CstElement) => boolean,
  isSep: (el: CstElement) => boolean,
): number {
  const itemLen = cstToString(itemNode).length;
  const firstNonWs = parent.children.findIndex((el) => !isWhitespaceEl(el));

  if (firstNonWs === -1) {
    parent.children = [{ kind: 'node', node: itemNode }];
    return itemLen;
  }

  const firstEl = parent.children[firstNonWs]!;
  if (isSep(firstEl)) {
    parent.children.splice(0, firstNonWs, { kind: 'node', node: itemNode });
    return itemLen;
  }

  if (isItem(firstEl)) {
    const sepTok = createToken(createSpan(0, sepText.length), sepText, { kind: 'punctuation' });
    const wsTok = createToken(createSpan(0, 1), ' ', { kind: 'whitespace' });
    parent.children.splice(
      0,
      firstNonWs,
      { kind: 'node', node: itemNode },
      { kind: 'token', token: sepTok },
      { kind: 'token', token: wsTok },
    );
    return itemLen;
  }

  parent.children.unshift({ kind: 'node', node: itemNode });
  return itemLen;
}

/**
 * Appends a new structural item at the end of a delimited CST list,
 * reusing an existing trailing separator if one is already present.
 * Returns the UTF-16 cursor offset immediately after the appended item.
 */
function appendListItem(
  parent: CstNode,
  itemNode: CstNode,
  sepText: string,
  isItem: (el: CstElement) => boolean,
  isSep: (el: CstElement) => boolean,
): number {
  // Drop trailing empty placeholder Tune("") nodes
  while (parent.children.length > 0) {
    const tail = parent.children[parent.children.length - 1]!;
    if (tail.kind === 'node' && tail.node.kind.kind === 'tune' && tail.node.children.length === 0) {
      parent.children.pop();
    } else {
      break;
    }
  }

  let lastNonWs = -1;
  for (let i = parent.children.length - 1; i >= 0; i--) {
    if (!isWhitespaceEl(parent.children[i]!)) {
      lastNonWs = i;
      break;
    }
  }

  const itemLen = cstToString(itemNode).length;
  if (lastNonWs === -1) {
    parent.children = [{ kind: 'node', node: itemNode }];
    return itemLen;
  }

  const lastEl = parent.children[lastNonWs]!;
  if (isSep(lastEl)) {
    const hasWsAfter = lastNonWs < parent.children.length - 1;
    if (!hasWsAfter) {
      parent.children.push({
        kind: 'token',
        token: createToken(createSpan(0, 1), ' ', { kind: 'whitespace' }),
      });
    }
    const offset = cstToString(parent).length;
    parent.children.push({ kind: 'node', node: itemNode });
    return offset + itemLen;
  }

  if (isItem(lastEl)) {
    // Trim trailing whitespace before inserting separator
    parent.children.length = lastNonWs + 1;
    parent.children.push(
      {
        kind: 'token',
        token: createToken(createSpan(0, sepText.length), sepText, { kind: 'punctuation' }),
      },
      {
        kind: 'token',
        token: createToken(createSpan(0, 1), ' ', { kind: 'whitespace' }),
      },
    );
    const offset = cstToString(parent).length;
    parent.children.push({ kind: 'node', node: itemNode });
    return offset + itemLen;
  }

  const offset = cstToString(parent).length;
  parent.children.push({ kind: 'node', node: itemNode });
  return offset + itemLen;
}

function shiftNodeIndices(node: CstNode, delta: number): void {
  if (node.kind.kind === 'psalm') {
    node.kind.psalm.childIdx += delta;
    if (node.kind.version && node.kind.version.kind.kind === 'separate') {
      node.kind.version.kind = {
        kind: 'separate',
        childIdx: node.kind.version.kind.childIdx + delta,
      };
    }
  } else if (node.kind.kind === 'psalmRange') {
    node.kind.fromPsalm.childIdx += delta;
    node.kind.toPsalm.childIdx += delta;
    if (node.kind.fromVerse) node.kind.fromVerse.nodeIdx += delta;
    if (node.kind.toVerse) node.kind.toVerse.nodeIdx += delta;
  }
}

/**
 * If `droppedIdx` is a psalm portion with a leading `Psalm`/`Psalms` keyword and
 * the next surviving psalm portion lacks one, transfers that keyword + whitespace
 * to the front of the next surviving psalm portion.
 */
function transferPsalmKeywordIfNeeded(cst: CstNode, droppedIdx: number): void {
  const droppedEl = cst.children[droppedIdx];
  if (!droppedEl || !isPsalmPortionEl(droppedEl) || droppedEl.kind !== 'node') {
    return;
  }

  const firstNonWs = droppedEl.node.children.findIndex((c) => !isWhitespaceEl(c));
  if (firstNonWs === -1 || !isPsalmKeywordEl(droppedEl.node.children[firstNonWs]!)) {
    return;
  }

  const kwEl = droppedEl.node.children[firstNonWs]!;
  if (kwEl.kind !== 'token') return;
  const nextAfterKw = droppedEl.node.children[firstNonWs + 1];
  const prefix: CstElement[] = [
    {
      kind: 'token',
      token: createToken(kwEl.token.span, kwEl.token.text, kwEl.token.kind),
    },
    nextAfterKw && isWhitespaceEl(nextAfterKw) && nextAfterKw.kind === 'token'
      ? {
          kind: 'token',
          token: createToken(nextAfterKw.token.span, nextAfterKw.token.text, nextAfterKw.token.kind),
        }
      : {
          kind: 'token',
          token: createToken(createSpan(0, 1), ' ', { kind: 'whitespace' }),
        },
  ];

  // Find the next surviving psalm portion after droppedIdx
  for (let i = droppedIdx + 1; i < cst.children.length; i++) {
    const candidate = cst.children[i]!;
    if (isPsalmPortionEl(candidate) && candidate.kind === 'node') {
      const candFirstNonWs = candidate.node.children.findIndex((c) => !isWhitespaceEl(c));
      const hasOwnKw =
        candFirstNonWs !== -1 && isPsalmKeywordEl(candidate.node.children[candFirstNonWs]!);
      if (!hasOwnKw) {
        candidate.node.children.unshift(...prefix);
        shiftNodeIndices(candidate.node, prefix.length);
      }
      return;
    }
  }
}

/** Singularizes `"Psalms"` -> `"Psalm"` (preserving case) when only one `psalm` node survives. */
function fixPsalmPlurality(cst: CstNode): void {
  const psalmEls = cst.children.filter(isPsalmPortionEl);
  if (psalmEls.length !== 1) return;
  const only = psalmEls[0]!;
  if (only.kind !== 'node' || only.node.kind.kind !== 'psalm') return;

  const firstNonWs = only.node.children.findIndex((c) => !isWhitespaceEl(c));
  if (firstNonWs === -1) return;
  const kwEl = only.node.children[firstNonWs]!;
  if (kwEl.kind === 'token' && isPsalmKeywordEl(kwEl) && /^psalms$/i.test(kwEl.token.text)) {
    const singular = kwEl.token.text.slice(0, -1);
    kwEl.token = createToken(
      createSpan(kwEl.token.span.start, kwEl.token.span.start + singular.length),
      singular,
      kwEl.token.kind,
    );
  }
}

function findActivePsalmPortionIdx(cst: CstNode, rawCtx: RawSelectionContext): number | null {
  if (rawCtx.portionIdx !== null) {
    const el = cst.children[rawCtx.portionIdx];
    if (el && isPsalmPortionEl(el)) {
      return rawCtx.portionIdx;
    }
  }
  const firstIdx = cst.children.findIndex(isPsalmPortionEl);
  return firstIdx === -1 ? null : firstIdx;
}

function isPartOrVerseKeyword(el: CstElement): boolean {
  if (el.kind !== 'token') return false;
  if (el.token.kind.kind === 'keyword') {
    return el.token.kind.keyword === 'Part' || el.token.kind.keyword === 'Verse';
  }
  if (el.token.kind.kind === 'word') {
    return /^(?:p|pt|part|parts)$/i.test(el.token.text);
  }
  return false;
}

function removePsalmRangeVerseHalf(portion: CstNode, half: 'from' | 'to'): boolean {
  if (portion.kind.kind !== 'psalmRange') return false;
  const bound = half === 'from' ? portion.kind.fromVerse : portion.kind.toVerse;
  if (!bound) return false;

  const vIdx = bound.nodeIdx;
  if (vIdx < 0 || vIdx >= portion.children.length) return false;

  let start = vIdx;
  let j = vIdx - 1;
  while (j >= 0 && isWhitespaceEl(portion.children[j]!)) {
    j -= 1;
  }
  if (j >= 0 && isColonToken(portion.children[j]!)) {
    start = j;
  }

  const removeCount = vIdx - start + 1;
  portion.children.splice(start, removeCount);

  if (half === 'from') {
    portion.kind.fromVerse = null;
  } else {
    portion.kind.toVerse = null;
  }

  if (portion.kind.toPsalm.childIdx > vIdx) {
    portion.kind.toPsalm.childIdx -= removeCount;
  }
  if (portion.kind.fromVerse && portion.kind.fromVerse.nodeIdx > vIdx) {
    portion.kind.fromVerse.nodeIdx -= removeCount;
  }
  if (portion.kind.toVerse && portion.kind.toVerse.nodeIdx > vIdx) {
    portion.kind.toVerse.nodeIdx -= removeCount;
  }
  return true;
}

function clearPsalmVersesInNode(portion: CstNode): boolean {
  if (portion.kind.kind === 'psalmRange') {
    const removedTo = removePsalmRangeVerseHalf(portion, 'to');
    const removedFrom = removePsalmRangeVerseHalf(portion, 'from');
    return removedFrom || removedTo;
  }
  if (portion.kind.kind !== 'psalm') return false;

  const startIdx = portion.kind.psalm.childIdx + 1;
  if (startIdx >= portion.children.length) return false;

  const versionNodeIdx =
    portion.kind.version?.kind.kind === 'separate' ? portion.kind.version.kind.childIdx : -1;

  // Identify parentheses wrapping a version node so they survive verse clearing
  const keepIndices = new Set<number>();
  for (let i = 0; i < startIdx; i++) {
    keepIndices.add(i);
  }
  if (versionNodeIdx >= startIdx && versionNodeIdx < portion.children.length) {
    keepIndices.add(versionNodeIdx);
    let prev = versionNodeIdx - 1;
    while (prev >= startIdx && isWhitespaceEl(portion.children[prev]!)) {
      prev -= 1;
    }
    let next = versionNodeIdx + 1;
    while (next < portion.children.length && isWhitespaceEl(portion.children[next]!)) {
      next += 1;
    }
    const prevEl = prev >= startIdx ? portion.children[prev] : undefined;
    const nextEl = next < portion.children.length ? portion.children[next] : undefined;
    if (
      prevEl?.kind === 'token' &&
      prevEl.token.text === '(' &&
      nextEl?.kind === 'token' &&
      nextEl.token.text === ')'
    ) {
      for (let k = prev; k <= next; k++) {
        keepIndices.add(k);
      }
    }
    // Keep a single leading space before the version node or opening paren
    const versionAnchor = prev >= startIdx && keepIndices.has(prev) ? prev : versionNodeIdx;
    if (versionAnchor > startIdx && isWhitespaceEl(portion.children[versionAnchor - 1]!)) {
      keepIndices.add(versionAnchor - 1);
    }
  }

  let changed = false;
  const newChildren: CstElement[] = [];
  let newVersionIdx = -1;

  for (let i = 0; i < portion.children.length; i++) {
    const el = portion.children[i]!;
    if (keepIndices.has(i)) {
      if (i === versionNodeIdx) {
        newVersionIdx = newChildren.length;
      }
      newChildren.push(el);
      continue;
    }
    if (
      isRangeEl(el) ||
      isColonToken(el) ||
      isCommaSep(el) ||
      isPartOrVerseKeyword(el) ||
      isWhitespaceEl(el) ||
      (el.kind === 'token' && (el.token.text === '(' || el.token.text === ')'))
    ) {
      changed = true;
      continue;
    }
    newChildren.push(el);
  }

  if (changed) {
    portion.children = newChildren;
    if (newVersionIdx !== -1 && portion.kind.version?.kind.kind === 'separate') {
      portion.kind.version.kind = { kind: 'separate', childIdx: newVersionIdx };
    }
  }
  return changed;
}

function removeVerseRangeAt(portion: CstNode, rangeIdx: number): boolean {
  if (portion.kind.kind !== 'psalm') return false;
  const removed = removeListItems(
    portion,
    isRangeEl,
    isCommaSep,
    (_, idx) => idx === rangeIdx,
    portion.kind.psalm.childIdx + 1,
  );
  if (!removed) return false;

  const hasRemainingRanges = portion.children.some(isRangeEl);
  if (!hasRemainingRanges) {
    clearPsalmVersesInNode(portion);
  }
  return true;
}

function removeRangeEndpointAt(
  portion: CstNode,
  rangeIdx: number,
  side: 'from' | 'to',
): boolean {
  const rEl = portion.children[rangeIdx];
  if (!rEl || rEl.kind !== 'node') return false;
  const rangeNode = rEl.node;

  if (rangeNode.kind.kind === 'verseRange') {
    const bound = side === 'from' ? rangeNode.kind.from : rangeNode.kind.to;
    if (!bound || bound.value.length === 0) return false;
    const targetIdx = bound.childIdx;
    const removed = removeListItems(
      rangeNode,
      (el) => !isDashSep(el) && !isWhitespaceEl(el),
      isDashSep,
      (_, idx) => idx === targetIdx,
    );
    if (!removed) return false;
    const hasRemaining = rangeNode.children.some((el) => !isDashSep(el) && !isWhitespaceEl(el));
    if (!hasRemaining) {
      return removeVerseRangeAt(portion, rangeIdx);
    }
    return true;
  }

  if (rangeNode.kind.kind === 'partRange') {
    const bound = side === 'from' ? rangeNode.kind.partFrom : rangeNode.kind.partTo;
    if (!bound || bound.value.length === 0) return false;
    const targetIdx = bound.childIdx;
    const removed = removeListItems(
      rangeNode,
      (el) => !isDashSep(el) && !isWhitespaceEl(el),
      isDashSep,
      (_, idx) => idx === targetIdx,
    );
    if (!removed) return false;
    const hasRemaining = rangeNode.children.some((el) => !isDashSep(el) && !isWhitespaceEl(el));
    if (!hasRemaining) {
      return removeVerseRangeAt(portion, rangeIdx);
    }
    return true;
  }

  return false;
}

function clearPsalmSeparateVersion(portion: CstNode): void {
  if (portion.kind.kind !== 'psalm') return;
  if (portion.kind.version?.kind.kind === 'separate') {
    const vIdx = portion.kind.version.kind.childIdx;
    if (vIdx >= 0 && vIdx < portion.children.length) {
      let start = vIdx;
      let end = vIdx;
      let prev = vIdx - 1;
      while (prev >= 0 && isWhitespaceEl(portion.children[prev]!)) {
        prev -= 1;
      }
      let next = vIdx + 1;
      while (next < portion.children.length && isWhitespaceEl(portion.children[next]!)) {
        next += 1;
      }
      const prevEl = prev >= 0 ? portion.children[prev] : undefined;
      const nextEl = next < portion.children.length ? portion.children[next] : undefined;
      if (
        prevEl?.kind === 'token' &&
        prevEl.token.text === '(' &&
        nextEl?.kind === 'token' &&
        nextEl.token.text === ')'
      ) {
        start = prev;
        end = next;
      }
      if (start > portion.kind.psalm.childIdx + 1 && isWhitespaceEl(portion.children[start - 1]!)) {
        start -= 1;
      } else if (start === portion.kind.psalm.childIdx + 2 && isWhitespaceEl(portion.children[start - 1]!)) {
        start -= 1;
      }
      const removeCount = end - start + 1;
      portion.children.splice(start, removeCount);
      if (portion.kind.psalm.childIdx > end) {
        portion.kind.psalm.childIdx -= removeCount;
      }
    }
  }
  portion.kind.version = null;
}

/** Modifies or adds an element of `focus` type in the CST given `cursorOffset`. */
export function modifyFocus(
  cst: CstNode,
  focus: FocusType,
  value: string,
  cursorOffset: number,
  options?: ModifyFocusOptions,
): EditResult {
  const replace = options?.replace ?? false;
  const raw = cstToString(cst);
  const rawCtx = getContextRaw(cst, cursorOffset);

  switch (focus) {
    case FocusType.Psalm: {
      if (raw.trim().length === 0 && value.length === 0) {
        return { text: '', cursor: 0 };
      }

      let psalmTargetIdx: number | null = rawCtx.portionIdx;
      const candidateEl = psalmTargetIdx !== null ? cst.children[psalmTargetIdx] : undefined;
      if (!candidateEl || !isPsalmPortionEl(candidateEl)) {
        const emptyIdx = cst.children.findIndex(
          (c) =>
            c.kind === 'node' &&
            c.node.kind.kind === 'psalm' &&
            c.node.kind.psalm.value.length === 0,
        );
        if (emptyIdx !== -1) {
          psalmTargetIdx = emptyIdx;
        }
      }

      if (psalmTargetIdx !== null) {
        const el = cst.children[psalmTargetIdx];
        if (el && el.kind === 'node') {
          const portion = el.node;
          if (portion.kind.kind === 'psalm') {
            if (replace) {
              clearPsalmVersesInNode(portion);
              clearPsalmSeparateVersion(portion);
            }
            const psalm = portion.kind.psalm;
            if (psalm.value.length > 0 && psalm.childIdx < portion.children.length) {
              const target = portion.children[psalm.childIdx]!;
              if (target.kind === 'token') {
                const oldStart = target.token.span.start;
                portion.children[psalm.childIdx] = {
                  kind: 'token',
                  token: createToken(
                    createSpan(oldStart, oldStart + value.length),
                    value,
                    target.token.kind,
                  ),
                };
                portion.kind.psalm.value = value;
                const cursor =
                  offsetBeforeIndex(cst, psalmTargetIdx) +
                  offsetBeforeIndex(portion, psalm.childIdx) +
                  value.length;
                return { text: cstToString(cst), cursor };
              }
            } else if (psalm.value.length === 0) {
              const kwPos = portion.children.findIndex(isPsalmKeywordEl);
              if (kwPos !== -1) {
                const afterKw = portion.children[kwPos + 1];
                if (afterKw && afterKw.kind === 'token' && isWhitespaceEl(afterKw)) {
                  const insertIdx = kwPos + 2;
                  const start = afterKw.token.span.end;
                  const nextEl = portion.children[insertIdx];
                  const nextIsDash =
                    (nextEl?.kind === 'token' && nextEl.token.text === '-') ||
                    (nextEl?.kind === 'node' &&
                      nextEl.node.kind.kind === 'verseRange' &&
                      nextEl.node.children[0]?.kind === 'token' &&
                      nextEl.node.children[0].token.text === '-');
                  const tok = createToken(createSpan(start, start + value.length), value, { kind: 'word' });
                  if (nextIsDash) {
                    const spaceTok = createToken(
                      createSpan(start + value.length, start + value.length + 1),
                      ' ',
                      { kind: 'whitespace' },
                    );
                    portion.children.splice(
                      insertIdx,
                      0,
                      { kind: 'token', token: tok },
                      { kind: 'token', token: spaceTok },
                    );
                  } else {
                    portion.children.splice(insertIdx, 0, { kind: 'token', token: tok });
                  }
                  portion.kind.psalm = createBoundToken(value, insertIdx);
                  return { text: cstToString(cst), cursor: start + value.length };
                }
                const kwEl = portion.children[kwPos]!;
                const start = kwEl.kind === 'token' ? kwEl.token.span.end : kwEl.node.span.end;
                const spaceTok = createToken(createSpan(start, start + 1), ' ', { kind: 'whitespace' });
                const numTok = createToken(
                  createSpan(start + 1, start + 1 + value.length),
                  value,
                  { kind: 'word' },
                );
                portion.children.splice(
                  kwPos + 1,
                  0,
                  { kind: 'token', token: spaceTok },
                  { kind: 'token', token: numTok },
                );
                portion.kind.psalm = createBoundToken(value, kwPos + 2);
                return { text: cstToString(cst), cursor: start + 1 + value.length };
              }
              const tok = createToken(createSpan(0, value.length), value, { kind: 'word' });
              portion.children.splice(0, 0, { kind: 'token', token: tok });
              portion.kind.psalm = createBoundToken(value, 0);
              return { text: cstToString(cst), cursor: value.length };
            }
          } else if (portion.kind.kind === 'psalmRange') {
            const toEl = portion.children[portion.kind.toPsalm.childIdx];
            const isTo =
              (rawCtx.psalm !== null && rawCtx.psalm.childIdx === portion.kind.toPsalm.childIdx) ||
              (toEl !== undefined && cursorOffset >= cstElementSpan(toEl).start);
            if (replace) {
              clearPsalmVersesInNode(portion);
            }
            const targetIdx = isTo ? portion.kind.toPsalm.childIdx : portion.kind.fromPsalm.childIdx;
            const target = portion.children[targetIdx];
            if (target && target.kind === 'token') {
              const oldStart = target.token.span.start;
              portion.children[targetIdx] = {
                kind: 'token',
                token: createToken(
                  createSpan(oldStart, oldStart + value.length),
                  value,
                  target.token.kind,
                ),
              };
              const cursor =
                offsetBeforeIndex(cst, psalmTargetIdx) +
                offsetBeforeIndex(portion, targetIdx) +
                value.length;
              return { text: cstToString(cst), cursor };
            }
          }
        }
      }

      for (const child of cst.children) {
        if (isPsalmKeywordEl(child) && child.kind === 'token') {
          const insertPos = child.token.span.end;
          return {
            text: insertStr(raw, insertPos, ` ${value}`),
            cursor: insertPos + 1 + value.length,
          };
        }
      }

      // No psalm node exists yet (e.g. "", "; Belmont", "Belmont", "Tune Belmont"):
      // build a Psalm node and prepend via the list primitive so any existing `;` is reused.
      const pNode = createPsalmNode(value, createSpan(0, 0));
      pNode.children = [
        {
          kind: 'token',
          token: createToken(createSpan(0, 5), 'Psalm', { kind: 'keyword', keyword: 'Psalm' }),
        },
        {
          kind: 'token',
          token: createToken(createSpan(5, 6), ' ', { kind: 'whitespace' }),
        },
        {
          kind: 'token',
          token: createToken(createSpan(6, 6 + value.length), value, { kind: 'word' }),
        },
      ];
      if (pNode.kind.kind === 'psalm') {
        pNode.kind.psalm = createBoundToken(value, 2);
      }
      const cursor = prependListItem(cst, pNode, ';', isSelectionItem, isSelectionSep);
      return { text: cstToString(cst), cursor };
    }

    case FocusType.FromVerse: {
      if (replace && value.length === 0) {
        const idx = findActivePsalmPortionIdx(cst, rawCtx);
        if (idx !== null) {
          const el = cst.children[idx]!;
          if (el.kind === 'node') {
            if (el.node.kind.kind === 'psalmRange') {
              removePsalmRangeVerseHalf(el.node, 'from');
              const text = cstToString(cst);
              return { text, cursor: Math.min(cursorOffset, text.length) };
            }
            if (
              el.node.kind.kind === 'psalm' &&
              rawCtx.portion?.kind === 'verses' &&
              rawCtx.portion.value.rangeIdx !== null
            ) {
              removeRangeEndpointAt(el.node, rawCtx.portion.value.rangeIdx, 'from');
              const text = cstToString(cst);
              return { text, cursor: Math.min(cursorOffset, text.length) };
            }
          }
        }
      }

      if (rawCtx.portionIdx !== null) {
        const el = cst.children[rawCtx.portionIdx];
        if (el && el.kind === 'node') {
          const portion = el.node;
          if (portion.kind.kind === 'psalmRange') {
            const { fromVerse, fromPsalm } = portion.kind;
            const cursor = replaceBoundVerseNode(portion, fromVerse, value);
            if (cursor !== null) {
              return { text: cstToString(cst), cursor };
            }
            const pEnd = cstElementSpan(portion.children[fromPsalm.childIdx]!).end;
            if (raw.slice(pEnd).startsWith(':')) {
              return { text: insertStr(raw, pEnd + 1, value), cursor: pEnd + 1 + value.length };
            }
            return { text: insertStr(raw, pEnd, `:${value}`), cursor: pEnd + value.length + 1 };
          } else if (portion.kind.kind === 'psalm') {
            if (rawCtx.portion?.kind === 'verses' && rawCtx.portion.value.rangeIdx !== null) {
              const v = rawCtx.portion.value;
              const rangeIdx = v.rangeIdx!;
              if (replace && v.to && v.to.value.length > 0) {
                removeRangeEndpointAt(portion, rangeIdx, 'to');
              }
              const vrEl = portion.children[rangeIdx];
              if (vrEl && vrEl.kind === 'node') {
                const vr = vrEl.node;
                if (v.from && v.from.value.length > 0 && v.from.childIdx < vr.children.length) {
                  const tokEl = vr.children[v.from.childIdx]!;
                  if (tokEl.kind === 'token') {
                    const oldStart = tokEl.token.span.start;
                    vr.children[v.from.childIdx] = {
                      kind: 'token',
                      token: createToken(
                        createSpan(oldStart, oldStart + value.length),
                        value,
                        tokEl.token.kind,
                      ),
                    };
                    return { text: cstToString(cst), cursor: oldStart + value.length };
                  }
                } else {
                  const dashEl = vr.children.find(isDashSep);
                  if (dashEl) {
                    const dStart = cstElementSpan(dashEl).start;
                    return { text: insertStr(raw, dStart, value), cursor: dStart + value.length };
                  }
                }
              }
            }
            if (portion.kind.psalm.value.length === 0) {
              const colonEl = portion.children.find(isColonToken);
              if (colonEl) {
                const cEnd = cstElementSpan(colonEl).end;
                return { text: insertStr(raw, cEnd, value), cursor: cEnd + value.length };
              }
            }
            const pEnd = cstElementSpan(portion.children[portion.kind.psalm.childIdx]!).end;
            if (raw.slice(pEnd).startsWith(':')) {
              return { text: insertStr(raw, pEnd + 1, value), cursor: pEnd + 1 + value.length };
            }
            return { text: insertStr(raw, pEnd, `:${value}`), cursor: pEnd + value.length + 1 };
          }
        }
      }
      const text = `${raw}:${value}`;
      return { text, cursor: text.length };
    }

    case FocusType.ToVerse: {
      if (replace && value.length === 0) {
        return removeTarget(cst, RemoveTarget.Verse, cursorOffset);
      }

      if (rawCtx.portionIdx !== null) {
        const el = cst.children[rawCtx.portionIdx];
        if (el && el.kind === 'node') {
          const portion = el.node;
          if (portion.kind.kind === 'psalmRange') {
            const { toVerse, toPsalm } = portion.kind;
            const cursor = replaceBoundVerseNode(portion, toVerse, value);
            if (cursor !== null) {
              return { text: cstToString(cst), cursor };
            }
            const pEnd = cstElementSpan(portion.children[toPsalm.childIdx]!).end;
            if (raw.slice(pEnd).startsWith(':')) {
              return { text: insertStr(raw, pEnd + 1, value), cursor: pEnd + 1 + value.length };
            }
            return { text: insertStr(raw, pEnd, `:${value}`), cursor: pEnd + value.length + 1 };
          } else if (portion.kind.kind === 'psalm') {
            if (rawCtx.portion?.kind === 'verses' && rawCtx.portion.value.rangeIdx !== null) {
              const v = rawCtx.portion.value;
              const vrEl = portion.children[v.rangeIdx!];
              if (vrEl && vrEl.kind === 'node') {
                const vr = vrEl.node;
                if (v.to && v.to.value.length > 0 && v.to.childIdx < vr.children.length) {
                  const tokEl = vr.children[v.to.childIdx]!;
                  if (tokEl.kind === 'token') {
                    const oldStart = tokEl.token.span.start;
                    vr.children[v.to.childIdx] = {
                      kind: 'token',
                      token: createToken(
                        createSpan(oldStart, oldStart + value.length),
                        value,
                        tokEl.token.kind,
                      ),
                    };
                    return { text: cstToString(cst), cursor: oldStart + value.length };
                  }
                }
                const dashEl = vr.children.find(isDashSep);
                if (dashEl) {
                  const dEnd = cstElementSpan(dashEl).end;
                  return { text: insertStr(raw, dEnd, value), cursor: dEnd + value.length };
                }
                if (v.from && v.from.childIdx < vr.children.length) {
                  const fEnd = cstElementSpan(vr.children[v.from.childIdx]!).end;
                  return {
                    text: insertStr(raw, fEnd, `-${value}`),
                    cursor: fEnd + 1 + value.length,
                  };
                }
              }
            }
            const colonStart =
              portion.kind.psalm.value.length === 0 ? 0 : portion.kind.psalm.childIdx + 1;
            const colonEl = portion.children.slice(colonStart).find(isColonToken);
            if (colonEl) {
              const cEnd = cstElementSpan(colonEl).end;
              return { text: insertStr(raw, cEnd, `-${value}`), cursor: cEnd + 1 + value.length };
            }
            const psalmEl = portion.children[portion.kind.psalm.childIdx];
            if (psalmEl) {
              const pEnd = cstElementSpan(psalmEl).end;
              return { text: insertStr(raw, pEnd, `:-${value}`), cursor: pEnd + 2 + value.length };
            }
          }
        }
      }
      const text = `${raw}:-${value}`;
      return { text, cursor: text.length };
    }

    case FocusType.Part: {
      if (replace && value.length === 0) {
        return removeTarget(cst, RemoveTarget.Verses, cursorOffset);
      }

      if (rawCtx.portionIdx !== null) {
        const el = cst.children[rawCtx.portionIdx];
        if (el && el.kind === 'node' && el.node.kind.kind === 'psalm') {
          if (rawCtx.portion?.kind === 'part' && rawCtx.portion.value.rangeIdx !== null) {
            const p = rawCtx.portion.value;
            const rangeIdx = p.rangeIdx!;
            if (replace && p.partTo && p.partTo.value.length > 0) {
              removeRangeEndpointAt(el.node, rangeIdx, 'to');
            }
            const prEl = el.node.children[rangeIdx];
            if (prEl && prEl.kind === 'node') {
              const pr = prEl.node;
              if (p.partFrom && p.partFrom.childIdx < pr.children.length) {
                const tokEl = pr.children[p.partFrom.childIdx]!;
                if (tokEl.kind === 'token') {
                  const isP =
                    tokEl.token.text.startsWith('p') ||
                    tokEl.token.text.startsWith('P') ||
                    tokEl.token.kind.kind === 'part';
                  const repl =
                    isP && !value.toLowerCase().startsWith('p') ? `p${value}` : value;
                  const oldStart = tokEl.token.span.start;
                  pr.children[p.partFrom.childIdx] = {
                    kind: 'token',
                    token: createToken(
                      createSpan(oldStart, oldStart + repl.length),
                      repl,
                      tokEl.token.kind,
                    ),
                  };
                  return { text: cstToString(cst), cursor: oldStart + repl.length };
                }
              }
            }
          }
        }
      }
      const partVal = value.toLowerCase().startsWith('p') ? value : `p${value}`;
      if (rawCtx.portionIdx !== null) {
        const el = cst.children[rawCtx.portionIdx];
        if (el && el.kind === 'node' && el.node.kind.kind === 'psalm') {
          const pTokEl = el.node.children[el.node.kind.psalm.childIdx];
          if (pTokEl) {
            const pEnd = cstElementSpan(pTokEl).end;
            return { text: insertStr(raw, pEnd, ` ${partVal}`), cursor: pEnd + 1 + partVal.length };
          }
        }
      }
      const text = `${raw} ${partVal}`;
      return { text, cursor: text.length };
    }

    case FocusType.Version: {
      const letter = value === 'a' || value === '1' || value === 'Version 1' ? 'a' : 'b';
      if (rawCtx.portionIdx !== null) {
        const el = cst.children[rawCtx.portionIdx];
        if (el && el.kind === 'node') {
          const portion = el.node;
          if (portion.kind.kind === 'psalm') {
            const { psalm, version } = portion.kind;
            if (version) {
              if (version.kind.kind === 'suffix') {
                if (psalm.childIdx < portion.children.length) {
                  const tokEl = portion.children[psalm.childIdx]!;
                  if (tokEl.kind === 'token') {
                    const clean = tokEl.token.text.replace(/[ab]+$/, '');
                    const newText = `${clean}${letter}`;
                    const newEnd = tokEl.token.span.start + newText.length;
                    portion.children[psalm.childIdx] = {
                      kind: 'token',
                      token: createToken(
                        createSpan(tokEl.token.span.start, newEnd),
                        newText,
                        tokEl.token.kind,
                      ),
                    };
                    return { text: cstToString(cst), cursor: newEnd };
                  }
                }
              } else {
                const sIdx = version.kind.childIdx;
                if (sIdx < portion.children.length) {
                  const oldSpan = cstElementSpan(portion.children[sIdx]!);
                  const num = letter === 'a' ? 1 : 2;
                  portion.children[sIdx] = {
                    kind: 'token',
                    token: createToken(createSpan(oldSpan.start, oldSpan.start + 1), String(num), {
                      kind: 'version',
                      spec: { kind: 'number', value: num },
                    }),
                  };
                  return { text: cstToString(cst), cursor: oldSpan.start + 1 };
                }
              }
            } else if (psalm.childIdx < portion.children.length) {
              const tokEl = portion.children[psalm.childIdx]!;
              if (tokEl.kind === 'token') {
                const newText = `${tokEl.token.text}${letter}`;
                const newEnd = tokEl.token.span.start + newText.length;
                portion.children[psalm.childIdx] = {
                  kind: 'token',
                  token: createToken(
                    createSpan(tokEl.token.span.start, newEnd),
                    newText,
                    tokEl.token.kind,
                  ),
                };
                return { text: cstToString(cst), cursor: newEnd };
              }
            }
          }
        }
      }
      return { text: raw, cursor: cursorOffset };
    }

    case FocusType.Tune: {
      if (replace && value.length === 0) {
        return removeTarget(cst, RemoveTarget.Tune, cursorOffset);
      }

      let tuneIdx: number | null = null;
      if (rawCtx.portionIdx !== null) {
        const el = cst.children[rawCtx.portionIdx];
        if (el && el.kind === 'node' && el.node.kind.kind === 'tune') {
          tuneIdx = rawCtx.portionIdx;
        }
      }
      if (tuneIdx === null) {
        const found = cst.children.findIndex(
          (c) => c.kind === 'node' && c.node.kind.kind === 'tune',
        );
        if (found !== -1) {
          tuneIdx = found;
        }
      }

      if (tuneIdx !== null) {
        const el = cst.children[tuneIdx]!;
        if (el.kind === 'node' && el.node.kind.kind === 'tune') {
          const tune = el.node;
          const tuneVal = el.node.kind.value;
          if (tuneVal.childIdx < tune.children.length) {
            const oldSpan = cstElementSpan(tune.children[tuneVal.childIdx]!);
            tune.children[tuneVal.childIdx] = {
              kind: 'token',
              token: createToken(createSpan(oldSpan.start, oldSpan.start + value.length), value, {
                kind: 'word',
              }),
            };
            tune.children.length = tuneVal.childIdx + 1;
            return { text: cstToString(cst), cursor: oldSpan.start + value.length };
          }
        }
      }

      const tuneNode = createTuneNode(value, createSpan(0, value.length));
      tuneNode.children = [
        {
          kind: 'token',
          token: createToken(createSpan(0, value.length), value, { kind: 'word' }),
        },
      ];
      if (tuneNode.kind.kind === 'tune') {
        tuneNode.kind.value = createBoundToken(value, 0);
      }
      const cursor = appendListItem(cst, tuneNode, ';', isSelectionItem, isSelectionSep);
      return { text: cstToString(cst), cursor };
    }
  }
}

/** Clears the requested category ({@link ClearTarget}) from the CST. */
export function clearTarget(
  cst: CstNode,
  target: ClearTarget,
  cursorOffset: number,
): EditResult {
  switch (target) {
    case ClearTarget.Psalm: {
      removeListItems(cst, isSelectionItem, isSelectionSep, isPsalmPortionEl);
      return { text: cstToString(cst), cursor: 0 };
    }
    case ClearTarget.Verses: {
      const rawCtx = getContextRaw(cst, cursorOffset);
      const idx = findActivePsalmPortionIdx(cst, rawCtx);
      if (idx !== null) {
        const el = cst.children[idx]!;
        if (el.kind === 'node') {
          clearPsalmVersesInNode(el.node);
        }
      }
      const text = cstToString(cst);
      return { text, cursor: Math.min(cursorOffset, text.length) };
    }
    case ClearTarget.Tune: {
      removeListItems(cst, isSelectionItem, isSelectionSep, isTuneEl);
      const text = cstToString(cst);
      return { text, cursor: Math.min(cursorOffset, text.length) };
    }
  }
}

/** Removes the active element ({@link RemoveTarget}) at `cursorOffset` from the CST. */
export function removeTarget(
  cst: CstNode,
  target: RemoveTarget,
  cursorOffset: number,
): EditResult {
  const rawCtx = getContextRaw(cst, cursorOffset);

  switch (target) {
    case RemoveTarget.Psalm: {
      const idx = findActivePsalmPortionIdx(cst, rawCtx);
      if (idx !== null) {
        transferPsalmKeywordIfNeeded(cst, idx);
        removeListItems(cst, isSelectionItem, isSelectionSep, (_, i) => i === idx);
        fixPsalmPlurality(cst);
      }
      const text = cstToString(cst);
      return { text, cursor: Math.min(cursorOffset, text.length) };
    }
    case RemoveTarget.Verses: {
      const idx = findActivePsalmPortionIdx(cst, rawCtx);
      if (idx !== null) {
        const el = cst.children[idx]!;
        if (el.kind === 'node') {
          if (el.node.kind.kind === 'psalmRange') {
            clearPsalmVersesInNode(el.node);
          } else if (el.node.kind.kind === 'psalm') {
            const rangeIdx =
              rawCtx.portion?.kind === 'verses' || rawCtx.portion?.kind === 'part'
                ? rawCtx.portion.value.rangeIdx
                : null;
            if (rangeIdx !== null) {
              removeVerseRangeAt(el.node, rangeIdx);
            } else {
              clearPsalmVersesInNode(el.node);
            }
          }
        }
      }
      const text = cstToString(cst);
      return { text, cursor: Math.min(cursorOffset, text.length) };
    }
    case RemoveTarget.Verse: {
      const idx = findActivePsalmPortionIdx(cst, rawCtx);
      if (idx !== null) {
        const el = cst.children[idx]!;
        if (el.kind === 'node') {
          if (el.node.kind.kind === 'psalmRange') {
            const toEl = el.node.children[el.node.kind.toPsalm.childIdx];
            const isToHalf =
              rawCtx.focus === FocusType.ToVerse ||
              (toEl !== undefined && cursorOffset >= cstElementSpan(toEl).start);
            const preferred: 'from' | 'to' = isToHalf ? 'to' : 'from';
            if (!removePsalmRangeVerseHalf(el.node, preferred)) {
              removePsalmRangeVerseHalf(el.node, preferred === 'to' ? 'from' : 'to');
            }
          } else if (el.node.kind.kind === 'psalm') {
            if (rawCtx.portion?.kind === 'verses' && rawCtx.portion.value.rangeIdx !== null) {
              const v = rawCtx.portion.value;
              const vRangeIdx = v.rangeIdx!;
              const preferred: 'from' | 'to' =
                rawCtx.focus === FocusType.ToVerse ? 'to' : 'from';
              if (!removeRangeEndpointAt(el.node, vRangeIdx, preferred)) {
                removeRangeEndpointAt(el.node, vRangeIdx, preferred === 'to' ? 'from' : 'to');
              }
            } else if (rawCtx.portion?.kind === 'part' && rawCtx.portion.value.rangeIdx !== null) {
              const p = rawCtx.portion.value;
              const pRangeIdx = p.rangeIdx!;
              const preferred: 'from' | 'to' =
                p.activePart && p.partTo && p.activePart.childIdx === p.partTo.childIdx
                  ? 'to'
                  : 'from';
              if (!removeRangeEndpointAt(el.node, pRangeIdx, preferred)) {
                removeRangeEndpointAt(el.node, pRangeIdx, preferred === 'to' ? 'from' : 'to');
              }
            }
          }
        }
      }
      const text = cstToString(cst);
      return { text, cursor: Math.min(cursorOffset, text.length) };
    }
    case RemoveTarget.Tune: {
      removeListItems(cst, isSelectionItem, isSelectionSep, isTuneEl);
      const text = cstToString(cst);
      return { text, cursor: Math.min(cursorOffset, text.length) };
    }
  }
}

/** Alias for {@link modifyFocus}. */
export function modifyOrAddFocus(
  cst: CstNode,
  focus: FocusType,
  value: string,
  cursorOffset: number,
  options?: ModifyFocusOptions,
): EditResult {
  return modifyFocus(cst, focus, value, cursorOffset, options);
}

/** Alias for {@link clearTarget}. */
export function clearFocus(
  cst: CstNode,
  target: ClearTarget,
  cursorOffset: number,
): EditResult {
  return clearTarget(cst, target, cursorOffset);
}
