import type { Metre } from '@integrated-psalter/data/metre';
import {
  getPsalmInfo,
  isPsalmName,
  psalmNeedsVersion,
  psalmVersionFromMetre,
  psalmVersionMetres,
} from '@integrated-psalter/data/psalm';
import {
  getTuneInfo,
  getTuneSlug,
  isTuneAliasSlug,
  slugifyTuneName,
} from '@integrated-psalter/data/tune';
import {
  cloneCstNode,
  createBoundNode,
  createBoundToken,
  createBoundVersion,
  createPartRangeNode,
  createPsalmRangeNode,
  createSpan,
  cstPortions,
  cstRanges,
  cstTunes,
  isAllName,
  isBeginningName,
  isEndName,
  parseCst,
  type CstNode,
  type SelectionMetre,
} from '../cst/index.js';

function isBeginning(s: string): boolean {
  return isBeginningName(s.replace(/˙+$/, ''));
}

function isEnd(s: string): boolean {
  return isEndName(s.replace(/˙+$/, ''));
}

function isAll(s: string): boolean {
  return isAllName(s.replace(/˙+$/, ''));
}

/** Resolves a {@link SelectionMetre} choice for a versioned psalm to version number `1` (`a`) or `2` (`b`). */
export function resolveMetreToVersionNum(psalm: string, metre: SelectionMetre): number | null {
  const metres = psalmVersionMetres(psalm);
  if (!metres) {
    return null;
  }
  const [m1, m2] = metres;
  switch (metre) {
    case 'CM':
      if (m1 === 'CM') return 1;
      if (m2 === 'CM') return 2;
      return null;
    case 'PM':
      if (m1 !== 'CM') return 1;
      if (m2 !== 'CM') return 2;
      return null;
    case 'LM':
      if (m1 === 'LM') return 1;
      if (m2 === 'LM') return 2;
      return null;
    case 'SM':
      if (m1 === 'SM') return 1;
      if (m2 === 'SM') return 2;
      return null;
  }
}

function normalizePsalmNode(node: CstNode): void {
  if (node.kind.kind !== 'psalm') {
    return;
  }
  if (node.kind.psalm.value.includes('˙')) {
    node.kind.psalm.value = node.kind.psalm.value.replaceAll('˙', '');
  }
  if (node.kind.version && node.kind.version.spec.kind === 'metre') {
    const m = node.kind.version.spec.value;
    const n = resolveMetreToVersionNum(node.kind.psalm.value, m);
    if (n !== null) {
      node.kind.version = createBoundVersion(
        { kind: 'number', value: n },
        node.kind.version.kind,
      );
    } else if (!psalmNeedsVersion(node.kind.psalm.value) && m === 'CM') {
      node.kind.version = null;
    }
  }

  let psalmStr = node.kind.psalm.value;
  if (
    psalmStr.length > 0 &&
    !isPsalmName(psalmStr) &&
    node.kind.version &&
    node.kind.version.spec.kind === 'number'
  ) {
    const candidate = `${psalmStr}${node.kind.version.spec.value === 1 ? 'a' : 'b'}`;
    if (isPsalmName(candidate)) {
      psalmStr = candidate;
    }
  }
  if (psalmStr.length === 0 || !isPsalmName(psalmStr)) {
    if (cstRanges(node).length === 1) {
      node.children = node.children.filter((child) => {
        if (child.kind === 'node' && child.node.kind.kind === 'verseRange') {
          const vr = child.node.kind;
          if (vr.to === null && vr.from && isAll(vr.from.value)) {
            return false;
          }
        }
        return true;
      });
    }
    return;
  }
  const pData = getPsalmInfo(psalmStr);

  // 1. Normalize parts
  const hasParts = node.children.some(
    (c) => c.kind === 'node' && c.node.kind.kind === 'partRange',
  );
  if (hasParts) {
    const otherRanges = node.children.filter(
      (c) => c.kind === 'node' && c.node.kind.kind === 'verseRange',
    );
    const partNums = new Set<number>();
    for (const c of node.children) {
      if (c.kind === 'node' && c.node.kind.kind === 'partRange') {
        const pf = c.node.kind.partFrom?.value.replace(/˙+$/, '');
        if (pf && /^\d+$/.test(pf)) {
          const start = Number.parseInt(pf, 10);
          const pt = c.node.kind.partTo?.value.replace(/˙+$/, '');
          const end = pt && /^\d+$/.test(pt) ? Number.parseInt(pt, 10) : start;
          for (let p = start; p <= end; p++) {
            partNums.add(p);
          }
        }
      }
    }

    const parts = Array.from(partNums).sort((a, b) => a - b);
    const mergedParts: CstNode[] = [];
    if (parts.length > 0) {
      let start = parts[0]!;
      let last = parts[0]!;
      for (let i = 1; i < parts.length; i++) {
        const p = parts[i]!;
        if (p === last + 1) {
          last = p;
        } else {
          mergedParts.push(
            createPartRangeNode(
              String(start),
              last === start ? null : String(last),
              createSpan(0, 0),
            ),
          );
          start = p;
          last = p;
        }
      }
      mergedParts.push(
        createPartRangeNode(
          String(start),
          last === start ? null : String(last),
          createSpan(0, 0),
        ),
      );
    }

    node.children = node.children.filter(
      (c) =>
        c.kind !== 'node' ||
        (c.node.kind.kind !== 'verseRange' && c.node.kind.kind !== 'partRange'),
    );
    for (const p of mergedParts) {
      node.children.push({ kind: 'node', node: p });
    }
    for (const r of otherRanges) {
      node.children.push(r);
    }
  }

  // 2. Normalize verses
  const initialRangesCount = cstRanges(node).length;
  const firstFrom = pData.fromVerses[0] ?? '1';
  const lastTo = pData.toVerses[pData.toVerses.length - 1] ?? '';
  const lastFrom = pData.fromVerses[pData.fromVerses.length - 1] ?? '';

  node.children = node.children.filter((child) => {
    if (child.kind === 'node' && child.node.kind.kind === 'verseRange') {
      const vr = child.node.kind;
      if (vr.from && vr.from.value.includes('˙')) {
        vr.from.value = vr.from.value.replaceAll('˙', '');
      }
      if (vr.to && vr.to.value.includes('˙')) {
        vr.to.value = vr.to.value.replaceAll('˙', '');
      }

      if (vr.from && isBeginning(vr.from.value)) {
        vr.from.value = firstFrom;
      }

      if (vr.to === null && vr.from && isAll(vr.from.value)) {
        vr.from.value = firstFrom;
        vr.to = createBoundToken(`${lastTo}˙`, vr.from.childIdx);
      }

      if (vr.to && (isEnd(vr.to.value) || vr.to.value === lastTo)) {
        vr.to.value = `${lastTo}˙`;
      }

      if (vr.to === null && vr.from && vr.from.value === lastFrom) {
        vr.from.value = `${lastFrom}˙`;
      }

      const isFullPsalm =
        vr.from?.value === firstFrom &&
        vr.to !== null &&
        (vr.to.value === lastTo ||
          (vr.to.value.endsWith('˙') && vr.to.value.slice(0, -1) === lastTo));

      if (isFullPsalm && initialRangesCount === 1) {
        return false;
      }
    }
    return true;
  });
}

function normalizePsalmRangeNode(node: CstNode): void {
  if (node.kind.kind !== 'psalmRange') {
    return;
  }
  const kind = node.kind;
  if (kind.fromPsalm.value.includes('˙')) {
    kind.fromPsalm.value = kind.fromPsalm.value.replaceAll('˙', '');
  }
  if (kind.toPsalm.value.includes('˙')) {
    kind.toPsalm.value = kind.toPsalm.value.replaceAll('˙', '');
  }
  if (kind.fromVerse && kind.fromVerse.value.includes('˙')) {
    kind.fromVerse.value = kind.fromVerse.value.replaceAll('˙', '');
  }
  if (kind.toVerse && kind.toVerse.value.includes('˙')) {
    kind.toVerse.value = kind.toVerse.value.replaceAll('˙', '');
  }

  const fromData = isPsalmName(kind.fromPsalm.value)
    ? getPsalmInfo(kind.fromPsalm.value)
    : null;
  const toData = isPsalmName(kind.toPsalm.value)
    ? getPsalmInfo(kind.toPsalm.value)
    : null;

  if (fromData && kind.fromVerse) {
    if (
      isBeginning(kind.fromVerse.value) ||
      isAll(kind.fromVerse.value) ||
      kind.fromVerse.value === fromData.fromVerses[0]
    ) {
      kind.fromVerse = null;
    }
  }
  if (toData && kind.toVerse) {
    const lastTo = toData.toVerses[toData.toVerses.length - 1] ?? '';
    if (
      isEnd(kind.toVerse.value) ||
      isAll(kind.toVerse.value) ||
      kind.toVerse.value === lastTo ||
      kind.toVerse.value === `${lastTo}˙`
    ) {
      kind.toVerse = null;
    }
  }
}

function tryMerge(node1: CstNode, node2: CstNode): CstNode | null {
  // Psalm + Psalm
  if (node1.kind.kind === 'psalm' && node2.kind.kind === 'psalm') {
    const p1 = node1.kind.psalm.value;
    const p2 = node2.kind.psalm.value;
    if (!/^\d+$/.test(p1) || !/^\d+$/.test(p2)) {
      return null;
    }
    const n1 = Number.parseInt(p1, 10);
    const n2 = Number.parseInt(p2, 10);
    if (n2 === n1 + 1 && isPsalmName(p1) && isPsalmName(p2)) {
      const p2Info = getPsalmInfo(p2);
      const p1Ranges = cstRanges(node1);
      let p1Ends = p1Ranges.length === 0;
      if (!p1Ends) {
        const lastR = p1Ranges[p1Ranges.length - 1]!;
        if (lastR.kind.kind === 'verseRange') {
          if (lastR.kind.to) {
            p1Ends = lastR.kind.to.value.endsWith('˙');
          } else if (lastR.kind.from) {
            p1Ends = lastR.kind.from.value.endsWith('˙');
          }
        }
      }

      const p2Ranges = cstRanges(node2);
      let p2Starts = p2Ranges.length === 0;
      if (!p2Starts) {
        const firstR = p2Ranges[0]!;
        if (firstR.kind.kind === 'verseRange' && firstR.kind.from) {
          const fromVal = firstR.kind.from.value;
          p2Starts = fromVal === p2Info.fromVerses[0] || isBeginning(fromVal);
        }
      }

      if (p1Ends && p2Starts) {
        const firstP1Range = p1Ranges[0]?.kind;
        const fromVerse =
          firstP1Range?.kind === 'verseRange' && firstP1Range.from
            ? createBoundNode(firstP1Range.from.value, 0)
            : null;
        const lastP2Range = p2Ranges[p2Ranges.length - 1]?.kind;
        const toVerse =
          lastP2Range?.kind === 'verseRange' && lastP2Range.to
            ? createBoundNode(lastP2Range.to.value, 0)
            : null;

        const rangeNode = createPsalmRangeNode(p1, p2, createSpan(node1.span.start, node2.span.end));
        if (rangeNode.kind.kind === 'psalmRange') {
          rangeNode.kind.fromVerse = fromVerse;
          rangeNode.kind.toVerse = toVerse;
        }
        normalizePsalmRangeNode(rangeNode);
        return rangeNode;
      }
    }
  }

  // PsalmRange + Psalm
  if (node1.kind.kind === 'psalmRange' && node2.kind.kind === 'psalm') {
    const toPsalm = node1.kind.toPsalm.value;
    const p2 = node2.kind.psalm.value;
    if (!/^\d+$/.test(toPsalm) || !/^\d+$/.test(p2)) {
      return null;
    }
    const n1 = Number.parseInt(toPsalm, 10);
    const n2 = Number.parseInt(p2, 10);
    if (n2 === n1 + 1 && isPsalmName(p2)) {
      const p2Info = getPsalmInfo(p2);
      const p1Ends = node1.kind.toVerse === null;

      const p2Ranges = cstRanges(node2);
      let p2Starts = p2Ranges.length === 0;
      if (!p2Starts) {
        const firstR = p2Ranges[0]!;
        if (firstR.kind.kind === 'verseRange' && firstR.kind.from) {
          const fromVal = firstR.kind.from.value;
          p2Starts = fromVal === p2Info.fromVerses[0] || isBeginning(fromVal);
        }
      }

      if (p1Ends && p2Starts) {
        const lastP2Range = p2Ranges[p2Ranges.length - 1]?.kind;
        const newToVerse =
          lastP2Range?.kind === 'verseRange' && lastP2Range.to
            ? createBoundNode(lastP2Range.to.value, 0)
            : null;
        const rangeNode = cloneCstNode(node1);
        rangeNode.span = createSpan(rangeNode.span.start, node2.span.end);
        if (rangeNode.kind.kind === 'psalmRange') {
          rangeNode.kind.toPsalm = { ...node2.kind.psalm };
          rangeNode.kind.toVerse = newToVerse;
        }
        normalizePsalmRangeNode(rangeNode);
        return rangeNode;
      }
    }
  }

  return null;
}

/**
 * Normalizes a selection CST in place, returning the same {@link CstNode}.
 * Canonicalizes tune names, infers missing versions from metre/tune, merges
 * contiguous parts/verses/psalms, resolves named verses and end dots (`˙`).
 */
export function normalizeSelection(cst: CstNode): CstNode {
  // 1. Normalize tune & capture tune metre
  let tuneMetre: Metre | null = null;
  for (const child of cst.children) {
    if (child.kind === 'node' && child.node.kind.kind === 'tune') {
      const slugStr = slugifyTuneName(child.node.kind.value.value);
      if (isTuneAliasSlug(slugStr)) {
        const canonical = getTuneSlug(slugStr);
        const info = getTuneInfo(canonical);
        child.node.kind.value.value = info.name;
        tuneMetre = info.metre.metre;
      }
    }
  }

  // 2. Normalize individual nodes
  for (const child of cst.children) {
    if (child.kind === 'node') {
      if (child.node.kind.kind === 'psalm') {
        normalizePsalmNode(child.node);
      } else if (child.node.kind.kind === 'psalmRange') {
        normalizePsalmRangeNode(child.node);
      }
    }
  }

  // 3. Infer metre from portions
  let portionsMetre: Metre | null = null;
  let portionMetresDiffer = false;

  for (const child of cst.children) {
    if (child.kind !== 'node') continue;
    if (child.node.kind.kind === 'psalm') {
      const pClean = child.node.kind.psalm.value.replace(/˙+$/, '');
      const version = child.node.kind.version;
      let m: Metre | null = null;

      if (pClean.endsWith('a') || pClean.endsWith('b')) {
        if (isPsalmName(pClean)) {
          m = getPsalmInfo(pClean).metre;
        }
      } else if (version) {
        const num =
          version.spec.kind === 'number'
            ? version.spec.value
            : resolveMetreToVersionNum(pClean, version.spec.value);
        if (num !== null) {
          const candidate = `${pClean}${num === 1 ? 'a' : 'b'}`;
          if (isPsalmName(candidate)) {
            m = getPsalmInfo(candidate).metre;
          }
        }
      } else if (!psalmNeedsVersion(pClean) && isPsalmName(pClean)) {
        m = getPsalmInfo(pClean).metre;
      }

      if (m !== null) {
        if (portionsMetre !== null) {
          if (portionsMetre !== m) {
            portionMetresDiffer = true;
          }
        } else {
          portionsMetre = m;
        }
      }
    } else if (child.node.kind.kind === 'psalmRange') {
      const fromClean = child.node.kind.fromPsalm.value.replace(/˙+$/, '');
      const toClean = child.node.kind.toPsalm.value.replace(/˙+$/, '');
      if (/^\d+$/.test(fromClean) && /^\d+$/.test(toClean)) {
        const s = Number.parseInt(fromClean, 10);
        const e = Number.parseInt(toClean, 10);
        for (let pNum = s; pNum <= e; pNum++) {
          const pStr = String(pNum);
          if (!psalmNeedsVersion(pStr) && isPsalmName(pStr)) {
            const m = getPsalmInfo(pStr).metre;
            if (portionsMetre !== null) {
              if (portionsMetre !== m) {
                portionMetresDiffer = true;
              }
            } else {
              portionsMetre = m;
            }
          }
        }
      }
    }
  }

  const inferredMetre = !portionMetresDiffer && portionsMetre !== null ? portionsMetre : tuneMetre;

  // 4. Infer version for versioned psalms lacking a version specifier
  if (inferredMetre !== null) {
    for (const child of cst.children) {
      if (child.kind === 'node' && child.node.kind.kind === 'psalm') {
        const pClean = child.node.kind.psalm.value.replace(/˙+$/, '');
        if (
          psalmNeedsVersion(pClean) &&
          child.node.kind.version === null &&
          !pClean.endsWith('a') &&
          !pClean.endsWith('b')
        ) {
          const pv = psalmVersionFromMetre(pClean, inferredMetre);
          if (pv !== null) {
            child.node.kind.version = createBoundVersion(
              { kind: 'number', value: pv === 'First' ? 1 : 2 },
              { kind: 'suffix' },
            );
            normalizePsalmNode(child.node);
          }
        }
      }
    }
  }

  // 5. Merge contiguous portions separated by `;` or `Psalm` keyword
  const structuralIndices: number[] = [];
  for (let i = 0; i < cst.children.length; i++) {
    if (cst.children[i]!.kind === 'node') {
      structuralIndices.push(i);
    }
  }

  const toRemove = new Set<number>();

  for (let i = 1; i < structuralIndices.length; i++) {
    const prevIdx = structuralIndices[i - 1]!;
    const currIdx = structuralIndices[i]!;

    let hasHardSep = false;
    for (let j = prevIdx + 1; j < currIdx; j++) {
      const el = cst.children[j]!;
      if (el.kind === 'token') {
        if (el.token.kind.kind === 'punctuation' && el.token.text === ';') {
          hasHardSep = true;
        }
        if (el.token.kind.kind === 'keyword' && el.token.kind.keyword === 'Psalm') {
          hasHardSep = true;
        }
      }
    }

    if (hasHardSep) {
      const prevEl = cst.children[prevIdx]!;
      const currEl = cst.children[currIdx]!;
      if (prevEl.kind === 'node' && currEl.kind === 'node') {
        const merged = tryMerge(prevEl.node, currEl.node);
        if (merged !== null) {
          cst.children[prevIdx] = { kind: 'node', node: merged };
          toRemove.add(currIdx);
          for (let j = prevIdx + 1; j < currIdx; j++) {
            toRemove.add(j);
          }
          structuralIndices[i] = prevIdx;
        }
      }
    }
  }

  if (toRemove.size > 0) {
    cst.children = cst.children.filter((_, idx) => !toRemove.has(idx));
  }

  return cst;
}

function rangeToString(range: CstNode): string {
  if (range.kind.kind === 'verseRange') {
    const { from, to } = range.kind;
    if (from !== null && to === null) {
      return from.value;
    }
    if (from === null && to === null) {
      return '';
    }
    const fStr = from && from.value.length > 0 ? from.value : ' ';
    const tStr = to && to.value.length > 0 ? to.value : ' ';
    return `${fStr}-${tStr}`;
  }
  if (range.kind.kind === 'partRange') {
    const pf = range.kind.partFrom?.value ?? '';
    if (range.kind.partTo !== null) {
      const pfStr = pf.length === 0 ? ' ' : pf;
      const ptStr = range.kind.partTo.value.length === 0 ? ' ' : range.kind.partTo.value;
      return `Parts ${pfStr}-${ptStr}`;
    }
    return `Part ${pf}`;
  }
  return '';
}

function portionToString(portion: CstNode): string {
  if (portion.kind.kind === 'psalm') {
    let s = portion.kind.psalm.value;
    if (portion.kind.version) {
      const num =
        portion.kind.version.spec.kind === 'number'
          ? portion.kind.version.spec.value
          : resolveMetreToVersionNum(portion.kind.psalm.value, portion.kind.version.spec.value);
      if (num !== null && !s.endsWith('a') && !s.endsWith('b')) {
        s += num === 1 ? 'a' : 'b';
      }
    }
    const ranges = cstRanges(portion);
    if (ranges.length > 0) {
      const firstIsPart = ranges[0]!.kind.kind === 'partRange';
      s += firstIsPart ? ': ' : ':';
      s += ranges.map(rangeToString).join(',');
    }
    return s;
  }
  if (portion.kind.kind === 'psalmRange') {
    const { fromPsalm, toPsalm, fromVerse, toVerse } = portion.kind;
    const fromPart = fromVerse ? `${fromPsalm.value}:${fromVerse.value}` : fromPsalm.value;
    const toPart = toVerse ? `${toPsalm.value}:${toVerse.value}` : toPsalm.value;
    return `${fromPart} - ${toPart}`;
  }
  return '';
}

/** Formats only the psalm portions of a normalized CST into canonical display text. */
export function psalmPortionsToNormalizedString(cst: CstNode): string {
  const portions = cstPortions(cst);
  if (portions.length === 0) {
    return '';
  }

  type GroupType = 'VerseRange' | 'LonePsalms' | 'PsalmRange' | 'None';
  const groups: string[] = [];
  const isPlural: boolean[] = [];
  let runningGroupType: GroupType | null = null;

  for (const portion of portions) {
    const portionStr = portionToString(portion);
    let portionType: GroupType = 'None';
    if (portion.kind.kind === 'psalm') {
      portionType = cstRanges(portion).length > 0 ? 'VerseRange' : 'LonePsalms';
    } else if (portion.kind.kind === 'psalmRange') {
      portionType =
        portion.kind.fromVerse !== null || portion.kind.toVerse !== null
          ? 'None'
          : 'PsalmRange';
    }

    const canGroup =
      runningGroupType !== null &&
      portionType !== 'None' &&
      (portionType === runningGroupType || runningGroupType === 'LonePsalms');

    if (canGroup) {
      const lastIdx = groups.length - 1;
      groups[lastIdx] = `${groups[lastIdx]}, ${portionStr}`;
      isPlural[lastIdx] = true;
    } else {
      groups.push(portionStr);
      isPlural.push(portionType === 'PsalmRange');
    }
    runningGroupType = portionType;
  }

  return groups
    .map((group, idx) => `${isPlural[idx] ? 'Psalms ' : 'Psalm '}${group}`)
    .join(', ');
}

/** Formats a normalized selection CST into its canonical display string. */
export function toNormalizedString(cst: CstNode): string {
  let out = psalmPortionsToNormalizedString(cst);
  const tunes = cstTunes(cst);
  const lastTune = tunes[tunes.length - 1];
  if (lastTune && lastTune.kind.kind === 'tune') {
    if (out.length > 0) {
      out += '; ';
    }
    out += lastTune.kind.value.value;
    if (lastTune.kind.tuneNumber !== null) {
      if (lastTune.kind.value.value.length > 0) {
        out += ' ';
      }
      out += `#${lastTune.kind.tuneNumber.value}`;
    }
  }
  return out;
}

/** Parses, normalizes, and formats an input selection string. */
export function normalizeString(input: string): string {
  const cst = parseCst(input);
  normalizeSelection(cst);
  return toNormalizedString(cst);
}
