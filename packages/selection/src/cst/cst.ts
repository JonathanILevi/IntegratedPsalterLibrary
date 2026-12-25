import type { Span, Token, VersionSpec } from './token.js';

/** Reference to a child token/element along with its extracted semantic value. */
export interface BoundToken {
  value: string;
  childIdx: number;
}

/** Creates a new {@link BoundToken}. */
export function createBoundToken(value: string, childIdx = 0): BoundToken {
  return { value, childIdx };
}

/** Reference to a child {@link CstNode} along with its extracted semantic value. */
export interface BoundNode {
  value: string;
  nodeIdx: number;
}

/** Creates a new {@link BoundNode}. */
export function createBoundNode(value: string, nodeIdx = 0): BoundNode {
  return { value, nodeIdx };
}

/** Syntactic form of a version specifier in the CST. */
export type BoundVersionKind =
  | { readonly kind: 'suffix' }
  | { readonly kind: 'separate'; readonly childIdx: number };

/** Version specifier bound to its syntactic representation. */
export interface BoundVersion {
  spec: VersionSpec;
  kind: BoundVersionKind;
}

/** Creates a new {@link BoundVersion}. */
export function createBoundVersion(spec: VersionSpec, kind: BoundVersionKind): BoundVersion {
  return { spec, kind };
}

/** Discriminant describing the syntactic role of a {@link CstNode}. */
export type CstNodeKind =
  | { readonly kind: 'selection' }
  | {
      readonly kind: 'psalm';
      psalm: BoundToken;
      version: BoundVersion | null;
    }
  | {
      readonly kind: 'psalmRange';
      fromPsalm: BoundToken;
      toPsalm: BoundToken;
      fromVerse: BoundNode | null;
      toVerse: BoundNode | null;
    }
  | {
      readonly kind: 'verse';
      value: BoundToken;
    }
  | {
      readonly kind: 'partRange';
      partFrom: BoundToken | null;
      partTo: BoundToken | null;
    }
  | {
      readonly kind: 'verseRange';
      from: BoundToken | null;
      to: BoundToken | null;
    }
  | {
      readonly kind: 'version';
      spec: VersionSpec;
    }
  | {
      readonly kind: 'tune';
      value: BoundToken;
      tuneNumber: BoundToken | null;
    };

/** A single child element inside a {@link CstNode}. */
export type CstElement =
  | { readonly kind: 'node'; node: CstNode }
  | { readonly kind: 'token'; token: Token };

/** A lossless Concrete Syntax Tree branch node. */
export interface CstNode {
  span: Span;
  children: CstElement[];
  kind: CstNodeKind;
}

/** Creates a root `selection` CST node. */
export function createSelectionNode(span: Span): CstNode {
  return { span: { ...span }, children: [], kind: { kind: 'selection' } };
}

/** Creates a `psalm` CST node. */
export function createPsalmNode(psalm: string, span: Span): CstNode {
  return {
    span: { ...span },
    children: [],
    kind: { kind: 'psalm', psalm: createBoundToken(psalm, 0), version: null },
  };
}

/** Creates a `psalmRange` CST node. */
export function createPsalmRangeNode(
  fromPsalm: string,
  toPsalm: string,
  span: Span,
): CstNode {
  return {
    span: { ...span },
    children: [],
    kind: {
      kind: 'psalmRange',
      fromPsalm: createBoundToken(fromPsalm, 0),
      toPsalm: createBoundToken(toPsalm, 0),
      fromVerse: null,
      toVerse: null,
    },
  };
}

/** Creates a `verse` CST node for a lone verse inside a `psalmRange`. */
export function createVerseNode(value: string, span: Span): CstNode {
  return {
    span: { ...span },
    children: [],
    kind: { kind: 'verse', value: createBoundToken(value, 0) },
  };
}

/** Creates a `partRange` CST node. */
export function createPartRangeNode(
  partFrom: string | null,
  partTo: string | null,
  span: Span,
): CstNode {
  return {
    span: { ...span },
    children: [],
    kind: {
      kind: 'partRange',
      partFrom: partFrom === null ? null : createBoundToken(partFrom, 0),
      partTo: partTo === null ? null : createBoundToken(partTo, 0),
    },
  };
}

/** Creates a `verseRange` CST node. */
export function createVerseRangeNode(
  from: string | null,
  to: string | null,
  span: Span,
): CstNode {
  return {
    span: { ...span },
    children: [],
    kind: {
      kind: 'verseRange',
      from: from === null ? null : createBoundToken(from, 0),
      to: to === null ? null : createBoundToken(to, 0),
    },
  };
}

/** Creates a `version` CST node. */
export function createVersionNode(spec: VersionSpec, span: Span): CstNode {
  return {
    span: { ...span },
    children: [],
    kind: { kind: 'version', spec },
  };
}

/** Creates a `tune` CST node. */
export function createTuneNode(value: string, span: Span): CstNode {
  return {
    span: { ...span },
    children: [],
    kind: {
      kind: 'tune',
      value: createBoundToken(value, 0),
      tuneNumber: null,
    },
  };
}

/** Returns the source span covering a {@link CstElement}. */
export function cstElementSpan(el: CstElement): Span {
  return el.kind === 'node' ? el.node.span : el.token.span;
}

/** Returns all direct child nodes representing psalm portions (`psalm` or `psalmRange`). */
export function cstPortions(node: CstNode): CstNode[] {
  const out: CstNode[] = [];
  for (const child of node.children) {
    if (
      child.kind === 'node' &&
      (child.node.kind.kind === 'psalm' || child.node.kind.kind === 'psalmRange')
    ) {
      out.push(child.node);
    }
  }
  return out;
}

/** Returns all direct child nodes representing verse or part ranges. */
export function cstRanges(node: CstNode): CstNode[] {
  const out: CstNode[] = [];
  for (const child of node.children) {
    if (
      child.kind === 'node' &&
      (child.node.kind.kind === 'verseRange' || child.node.kind.kind === 'partRange')
    ) {
      out.push(child.node);
    }
  }
  return out;
}

/** Returns all direct child nodes representing tune directives. */
export function cstTunes(node: CstNode): CstNode[] {
  const out: CstNode[] = [];
  for (const child of node.children) {
    if (child.kind === 'node' && child.node.kind.kind === 'tune') {
      out.push(child.node);
    }
  }
  return out;
}

/** Recursively collects all descendant leaf {@link Token}s in document order. */
export function cstTokens(node: CstNode): Token[] {
  const acc: Token[] = [];
  collectTokens(node, acc);
  return acc;
}

function collectTokens(node: CstNode, acc: Token[]): void {
  for (const child of node.children) {
    if (child.kind === 'token') {
      acc.push(child.token);
    } else {
      collectTokens(child.node, acc);
    }
  }
}

/** Reconstructs the exact raw source string from a {@link CstNode}. */
export function cstToString(node: CstNode): string {
  let out = '';
  for (const child of node.children) {
    out += child.kind === 'token' ? child.token.text : cstToString(child.node);
  }
  return out;
}

/** Deep-clones a {@link BoundToken}. */
export function cloneBoundToken(bt: BoundToken): BoundToken {
  return { value: bt.value, childIdx: bt.childIdx };
}

/** Deep-clones a {@link BoundNode}. */
export function cloneBoundNode(bn: BoundNode): BoundNode {
  return { value: bn.value, nodeIdx: bn.nodeIdx };
}

/** Deep-clones a {@link BoundVersion}. */
export function cloneBoundVersion(bv: BoundVersion): BoundVersion {
  return {
    spec: { ...bv.spec },
    kind: bv.kind.kind === 'suffix' ? { kind: 'suffix' } : { kind: 'separate', childIdx: bv.kind.childIdx },
  };
}

/** Deep-clones a {@link CstNodeKind}. */
export function cloneCstNodeKind(kind: CstNodeKind): CstNodeKind {
  switch (kind.kind) {
    case 'selection':
      return { kind: 'selection' };
    case 'psalm':
      return {
        kind: 'psalm',
        psalm: cloneBoundToken(kind.psalm),
        version: kind.version ? cloneBoundVersion(kind.version) : null,
      };
    case 'psalmRange':
      return {
        kind: 'psalmRange',
        fromPsalm: cloneBoundToken(kind.fromPsalm),
        toPsalm: cloneBoundToken(kind.toPsalm),
        fromVerse: kind.fromVerse ? cloneBoundNode(kind.fromVerse) : null,
        toVerse: kind.toVerse ? cloneBoundNode(kind.toVerse) : null,
      };
    case 'verse':
      return {
        kind: 'verse',
        value: cloneBoundToken(kind.value),
      };
    case 'partRange':
      return {
        kind: 'partRange',
        partFrom: kind.partFrom ? cloneBoundToken(kind.partFrom) : null,
        partTo: kind.partTo ? cloneBoundToken(kind.partTo) : null,
      };
    case 'verseRange':
      return {
        kind: 'verseRange',
        from: kind.from ? cloneBoundToken(kind.from) : null,
        to: kind.to ? cloneBoundToken(kind.to) : null,
      };
    case 'version':
      return { kind: 'version', spec: { ...kind.spec } };
    case 'tune':
      return {
        kind: 'tune',
        value: cloneBoundToken(kind.value),
        tuneNumber: kind.tuneNumber ? cloneBoundToken(kind.tuneNumber) : null,
      };
  }
}

/** Deep-clones a {@link CstNode}. */
export function cloneCstNode(node: CstNode): CstNode {
  return {
    span: { ...node.span },
    kind: cloneCstNodeKind(node.kind),
    children: node.children.map((child): CstElement =>
      child.kind === 'token'
        ? { kind: 'token', token: { span: { ...child.token.span }, text: child.token.text, kind: child.token.kind } }
        : { kind: 'node', node: cloneCstNode(child.node) },
    ),
  };
}
