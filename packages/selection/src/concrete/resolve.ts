import type { Metre } from '@integrated-psalter/data/metre';
import {
  createConcretePortion,
  fullPsalmConcretePortion,
  type ConcretePortion,
} from '@integrated-psalter/data/portion';
import {
  getPsalmInfo,
  isPsalmName,
  PSALM_119_PARTS,
  psalmNeedsVersion,
  psalmVersionFromMetre,
  psalmVersionSuffix,
  type PsalmName,
  type PsalmVersion,
} from '@integrated-psalter/data/psalm';
import {
  getTuneInfo,
  getTuneSlug,
  isTuneAliasSlug,
  slugifyTuneName,
  type TuneSlug,
} from '@integrated-psalter/data/tune';
import {
  cloneCstNode,
  cstPortions,
  cstRanges,
  cstTunes,
  isAllName,
  parseCst,
  versionSpecEquals,
  type CstNode,
  type VersionSpec,
} from '../cst/index.js';
import { normalizeSelection, resolveMetreToVersionNum } from '../normalize/index.js';
import { ConcreteSelectionError } from './error.js';
import { calculatePsalmTitle, type PsalmTitle } from './psalm-title.js';

/** Strongly-typed selection validated against embedded psalm and tune metadata. */
export interface ConcreteSelection {
  readonly portions: readonly ConcretePortion[];
  readonly tune: TuneSlug | null;
  readonly psalmTitle: PsalmTitle | null;
}

/** Formats a {@link ConcreteSelection} as a display string. */
export function formatConcreteSelection(selection: ConcreteSelection): string {
  let out = selection.psalmTitle ? selection.psalmTitle.psalmTitle : '';
  if (selection.tune !== null) {
    if (out.length > 0) {
      out += '; ';
    }
    out += getTuneInfo(selection.tune).name;
  }
  return out;
}

function findVersionInNode(node: CstNode): VersionSpec | null {
  for (const child of node.children) {
    if (child.kind === 'node' && child.node.kind.kind === 'version') {
      return child.node.kind.spec;
    }
  }
  return null;
}

function resolvePsalmVersionSpec(
  psalm: string,
  spec: VersionSpec,
  portionIndex: number,
): PsalmVersion {
  if (spec.kind === 'number') {
    if (spec.value === 1) return 'First';
    if (spec.value === 2) return 'Second';
    throw new ConcreteSelectionError('INVALID_PSALM', {
      psalm: `${psalm}${spec.value}`,
      portionIndex,
    });
  }
  const n = resolveMetreToVersionNum(psalm, spec.value);
  if (n === 1) return 'First';
  if (n === 2) return 'Second';
  throw new ConcreteSelectionError('INVALID_METRE', {
    psalm,
    metre: spec.value,
    portionIndex,
  });
}

function requirePsalmName(candidate: string, portionIndex: number): PsalmName {
  if (!isPsalmName(candidate)) {
    throw new ConcreteSelectionError('INVALID_PSALM', { psalm: candidate, portionIndex });
  }
  return candidate;
}

function isCmVersion(spec: VersionSpec | null): boolean {
  return spec !== null && versionSpecEquals(spec, { kind: 'metre', value: 'CM' });
}

/**
 * Resolves a selection CST into a validated {@link ConcreteSelection}.
 * Clones the input CST before normalizing so callers are never mutated.
 */
export function resolveSelection(cst: CstNode): ConcreteSelection {
  const normalizedCst = cloneCstNode(cst);
  normalizeSelection(normalizedCst);

  let tune: TuneSlug | null = null;
  const tunes = cstTunes(normalizedCst);
  const lastTune = tunes[tunes.length - 1];
  if (lastTune && lastTune.kind.kind === 'tune' && lastTune.kind.value.value.length > 0) {
    const slugStr = slugifyTuneName(lastTune.kind.value.value);
    if (!isTuneAliasSlug(slugStr)) {
      throw new ConcreteSelectionError('INVALID_TUNE', { tune: lastTune.kind.value.value });
    }
    tune = getTuneSlug(slugStr);
  }

  const tuneMetre: Metre | null = tune !== null ? getTuneInfo(tune).metre.metre : null;

  let portionsMetre: Metre | null = null;
  let portionMetresDiffer = false;

  const portionNodes = cstPortions(normalizedCst);
  for (const portion of portionNodes) {
    if (portion.kind.kind === 'psalm') {
      const pClean = portion.kind.psalm.value.replace(/˙+$/, '');
      const vSpec = portion.kind.version?.spec ?? findVersionInNode(portion);
      let m: Metre | null = null;

      if (pClean.endsWith('a') || pClean.endsWith('b')) {
        if (isPsalmName(pClean)) m = getPsalmInfo(pClean).metre;
      } else if (vSpec !== null) {
        const num =
          vSpec.kind === 'number'
            ? vSpec.value
            : resolveMetreToVersionNum(pClean, vSpec.value);
        if (num !== null) {
          const candidate = `${pClean}${num === 1 ? 'a' : 'b'}`;
          if (isPsalmName(candidate)) m = getPsalmInfo(candidate).metre;
        }
      } else if (!psalmNeedsVersion(pClean) && isPsalmName(pClean)) {
        m = getPsalmInfo(pClean).metre;
      }

      if (m !== null) {
        if (portionsMetre !== null) {
          if (portionsMetre !== m) portionMetresDiffer = true;
        } else {
          portionsMetre = m;
        }
      }
    } else if (portion.kind.kind === 'psalmRange') {
      const fromClean = portion.kind.fromPsalm.value.replace(/˙+$/, '');
      const toClean = portion.kind.toPsalm.value.replace(/˙+$/, '');
      if (/^\d+$/.test(fromClean) && /^\d+$/.test(toClean)) {
        const s = Number.parseInt(fromClean, 10);
        const e = Number.parseInt(toClean, 10);
        for (let pNum = s; pNum <= e; pNum++) {
          const pStr = String(pNum);
          if (!psalmNeedsVersion(pStr) && isPsalmName(pStr)) {
            const m = getPsalmInfo(pStr).metre;
            if (portionsMetre !== null) {
              if (portionsMetre !== m) portionMetresDiffer = true;
            } else {
              portionsMetre = m;
            }
          }
        }
      }
    }
  }

  const inferredMetre = !portionMetresDiffer && portionsMetre !== null ? portionsMetre : tuneMetre;

  const rootVersion = findVersionInNode(normalizedCst);
  let rootVersionUsed = false;
  const portions: ConcretePortion[] = [];

  for (let portionIndex = 0; portionIndex < portionNodes.length; portionIndex++) {
    const portion = portionNodes[portionIndex]!;

    if (portion.kind.kind === 'psalm') {
      const rawPsalm = portion.kind.psalm.value;
      const directVersion = portion.kind.version?.spec ?? findVersionInNode(portion);
      const effectiveVersion = directVersion ?? rootVersion;
      const hasVersionSuffix = rawPsalm.endsWith('a') || rawPsalm.endsWith('b');

      let psalmName: PsalmName;
      if (hasVersionSuffix) {
        const separateVersion =
          portion.kind.version?.kind.kind === 'separate' || findVersionInNode(portion) !== null;
        if (separateVersion) {
          throw new ConcreteSelectionError('VERSION_NOT_APPLICABLE', {
            psalm: rawPsalm,
            portionIndex,
          });
        }
        psalmName = requirePsalmName(rawPsalm, portionIndex);
      } else if (psalmNeedsVersion(rawPsalm)) {
        if (effectiveVersion !== null) {
          if (
            rootVersion !== null &&
            directVersion === null &&
            versionSpecEquals(effectiveVersion, rootVersion)
          ) {
            rootVersionUsed = true;
          }
          const v = resolvePsalmVersionSpec(rawPsalm, effectiveVersion, portionIndex);
          psalmName = requirePsalmName(`${rawPsalm}${psalmVersionSuffix(v)}`, portionIndex);
        } else if (inferredMetre !== null) {
          const pv = psalmVersionFromMetre(rawPsalm, inferredMetre);
          if (pv === null) {
            throw new ConcreteSelectionError('VERSION_REQUIRED', {
              psalm: rawPsalm,
              portionIndex,
            });
          }
          psalmName = requirePsalmName(`${rawPsalm}${psalmVersionSuffix(pv)}`, portionIndex);
        } else {
          throw new ConcreteSelectionError('VERSION_REQUIRED', {
            psalm: rawPsalm,
            portionIndex,
          });
        }
      } else {
        if (directVersion !== null && !isCmVersion(directVersion)) {
          throw new ConcreteSelectionError('VERSION_NOT_APPLICABLE', {
            psalm: rawPsalm,
            portionIndex,
          });
        }
        psalmName = requirePsalmName(rawPsalm, portionIndex);
      }

      const ranges = cstRanges(portion);
      const pInfo = getPsalmInfo(psalmName);

      if (ranges.length === 0) {
        portions.push(fullPsalmConcretePortion(psalmName));
      } else {
        for (const r of ranges) {
          if (r.kind.kind === 'partRange') {
            const pf = r.kind.partFrom?.value;
            const startPart = pf && /^\d+$/.test(pf) ? Number.parseInt(pf, 10) : 1;
            const pt = r.kind.partTo?.value;
            const endPart = pt && /^\d+$/.test(pt) ? Number.parseInt(pt, 10) : startPart;

            if (psalmName !== '119') {
              throw new ConcreteSelectionError('INVALID_PART', {
                psalm: psalmName,
                part: startPart,
                portionIndex,
              });
            }
            if (startPart < 1 || startPart > 22 || endPart < startPart || endPart > 22) {
              throw new ConcreteSelectionError('INVALID_PART', {
                psalm: psalmName,
                part: startPart < 1 || startPart > 22 ? startPart : endPart,
                portionIndex,
              });
            }
            for (let pi = startPart; pi <= endPart; pi++) {
              const partIdx = pi - 1;
              const stanzaFrom = PSALM_119_PARTS[partIdx]!.stanza;
              const stanzaTo =
                partIdx + 1 < PSALM_119_PARTS.length
                  ? PSALM_119_PARTS[partIdx + 1]!.stanza
                  : pInfo.toVerses.length;
              portions.push(createConcretePortion(psalmName, stanzaFrom, stanzaTo));
            }
          } else if (r.kind.kind === 'verseRange') {
            if (
              r.kind.to === null &&
              r.kind.from !== null &&
              isAllName(r.kind.from.value.replace(/˙+$/, ''))
            ) {
              portions.push(createConcretePortion(psalmName, 0, pInfo.toVerses.length));
              continue;
            }
            let stanzaFrom = 0;
            let stanzaTo = pInfo.toVerses.length;
            let fromInvalid = false;
            let toInvalid = false;

            if (r.kind.from !== null) {
              const fVal = r.kind.from.value.replace(/˙+$/, '');
              const idx = pInfo.fromVerses.indexOf(fVal);
              if (idx !== -1) {
                stanzaFrom = idx;
              } else {
                fromInvalid = true;
              }
            }

            if (r.kind.to !== null) {
              if (r.kind.to.value.length > 0) {
                const tVal = r.kind.to.value.replace(/˙+$/, '');
                const idx = pInfo.toVerses.indexOf(tVal);
                if (idx !== -1) {
                  stanzaTo = idx + 1;
                } else {
                  toInvalid = true;
                }
              }
            } else if (r.kind.from !== null) {
              stanzaTo = stanzaFrom + 1;
            }

            if (fromInvalid || toInvalid || stanzaFrom >= stanzaTo) {
              if (!fromInvalid && !toInvalid) {
                fromInvalid = true;
                toInvalid = true;
              }
              throw new ConcreteSelectionError('INVALID_VERSE', {
                psalm: psalmName,
                fromInvalid,
                toInvalid,
                portionIndex,
              });
            }

            portions.push(createConcretePortion(psalmName, stanzaFrom, stanzaTo));
          }
        }
      }
    } else if (portion.kind.kind === 'psalmRange') {
      const { fromPsalm, toPsalm, fromVerse, toVerse } = portion.kind;
      const rangeDirectVersion = findVersionInNode(portion);
      const rangeVersion = rangeDirectVersion ?? rootVersion;
      let rangeVersionUsed = false;

      if (!/^\d+$/.test(fromPsalm.value)) {
        throw new ConcreteSelectionError('INVALID_PSALM', {
          psalm: fromPsalm.value,
          portionIndex,
        });
      }
      if (!/^\d+$/.test(toPsalm.value)) {
        throw new ConcreteSelectionError('INVALID_PSALM', {
          psalm: toPsalm.value,
          portionIndex,
        });
      }
      const startNum = Number.parseInt(fromPsalm.value, 10);
      const endNum = Number.parseInt(toPsalm.value, 10);
      if (startNum > endNum) {
        throw new ConcreteSelectionError('INVALID_PSALM', {
          psalm: `${fromPsalm.value}-${toPsalm.value}`,
          portionIndex,
        });
      }

      const resolveRangePsalm = (pStr: string): PsalmName => {
        if (!psalmNeedsVersion(pStr)) {
          return requirePsalmName(pStr, portionIndex);
        }
        if (rangeVersion !== null) {
          rangeVersionUsed = true;
          if (
            rootVersion !== null &&
            rangeDirectVersion === null &&
            versionSpecEquals(rangeVersion, rootVersion)
          ) {
            rootVersionUsed = true;
          }
          const v = resolvePsalmVersionSpec(pStr, rangeVersion, portionIndex);
          return requirePsalmName(`${pStr}${psalmVersionSuffix(v)}`, portionIndex);
        }
        if (inferredMetre !== null) {
          const pv = psalmVersionFromMetre(pStr, inferredMetre);
          if (pv !== null) {
            return requirePsalmName(`${pStr}${psalmVersionSuffix(pv)}`, portionIndex);
          }
        }
        throw new ConcreteSelectionError('VERSION_REQUIRED', {
          psalm: pStr,
          portionIndex,
        });
      };

      // 1. From Psalm
      const fromPsalmName = resolveRangePsalm(fromPsalm.value);
      const fInfo = getPsalmInfo(fromPsalmName);
      let fStanzaFrom = 0;
      if (fromVerse !== null) {
        const fvVal = fromVerse.value.replace(/˙+$/, '');
        const idx = fInfo.fromVerses.indexOf(fvVal);
        if (idx === -1) {
          throw new ConcreteSelectionError('INVALID_VERSE', {
            psalm: fromPsalmName,
            fromInvalid: true,
            toInvalid: false,
            portionIndex,
          });
        }
        fStanzaFrom = idx;
      }
      const fStanzaTo = fInfo.toVerses.length;
      if (fStanzaFrom >= fStanzaTo) {
        throw new ConcreteSelectionError('INVALID_VERSE', {
          psalm: fromPsalmName,
          fromInvalid: true,
          toInvalid: true,
          portionIndex,
        });
      }
      portions.push(createConcretePortion(fromPsalmName, fStanzaFrom, fStanzaTo));

      // 2. Middle Psalms
      for (let pNum = startNum + 1; pNum < endNum; pNum++) {
        portions.push(fullPsalmConcretePortion(resolveRangePsalm(String(pNum))));
      }

      // 3. To Psalm
      const toPsalmName = resolveRangePsalm(toPsalm.value);
      const tInfo = getPsalmInfo(toPsalmName);
      let tStanzaTo = tInfo.toVerses.length;
      if (toVerse !== null) {
        const tvVal = toVerse.value.replace(/˙+$/, '');
        const idx = tInfo.toVerses.indexOf(tvVal);
        if (idx === -1) {
          throw new ConcreteSelectionError('INVALID_VERSE', {
            psalm: toPsalmName,
            fromInvalid: false,
            toInvalid: true,
            portionIndex,
          });
        }
        tStanzaTo = idx + 1;
      }
      portions.push(createConcretePortion(toPsalmName, 0, tStanzaTo));

      if (rangeDirectVersion !== null && !rangeVersionUsed && !isCmVersion(rangeDirectVersion)) {
        throw new ConcreteSelectionError('VERSION_NOT_APPLICABLE', {
          psalm: `${fromPsalm.value}-${toPsalm.value}`,
          portionIndex,
        });
      }
    }
  }

  if (rootVersion !== null && !rootVersionUsed && !isCmVersion(rootVersion)) {
    const errPsalm = portions[0]?.psalm ?? '';
    throw new ConcreteSelectionError('VERSION_NOT_APPLICABLE', {
      psalm: errPsalm,
      portionIndex: 0,
    });
  }

  if (portions.length > 0) {
    const expected = getPsalmInfo(portions[0]!.psalm).metre;
    for (let i = 0; i < portions.length; i++) {
      const found = getPsalmInfo(portions[i]!.psalm).metre;
      if (found !== expected) {
        throw new ConcreteSelectionError('INCOMPATIBLE_METRE', {
          expected,
          found,
          portionIndex: i,
        });
      }
    }
  }

  const psalmTitle = calculatePsalmTitle(normalizedCst);
  return { portions, tune, psalmTitle };
}

/** Parses, normalizes, and resolves a selection string into a {@link ConcreteSelection}. */
export function parseConcreteSelection(input: string): ConcreteSelection {
  return resolveSelection(parseCst(input));
}

/** Any selection representation accepted by {@link getConcreteSelectionFrom}. */
export type SelectionInput = string | CstNode | ConcreteSelection;

function isCstNode(value: SelectionInput): value is CstNode {
  return typeof value === 'object' && value !== null && 'children' in value && 'kind' in value;
}

/**
 * Converts a selection string, parsed {@link CstNode}, or existing
 * {@link ConcreteSelection} into a {@link ConcreteSelection}.
 */
export function getConcreteSelectionFrom(input: SelectionInput): ConcreteSelection {
  if (typeof input === 'string') {
    return parseConcreteSelection(input);
  }
  if (isCstNode(input)) {
    return resolveSelection(input);
  }
  return input;
}
