import type { PsalmVersion } from '@integrated-psalter/data/psalm';
import { cstPortions, type CstNode } from '../cst/index.js';
import {
  psalmPortionsToNormalizedString,
  resolveMetreToVersionNum,
} from '../normalize/index.js';

/** De-versioned title paired with its version specifier for subtitle rendering. */
export interface LongPsalmTitle {
  readonly psalmTitle: string;
  readonly version: PsalmVersion;
}

/** Psalm title information extracted from a selection CST. */
export interface PsalmTitle {
  readonly psalmTitle: string;
  readonly longPsalmTitle: LongPsalmTitle | null;
}

/** Returns the display title for the main header (de-versioned if available). */
export function psalmTitleHeader(title: PsalmTitle): string {
  return title.longPsalmTitle ? title.longPsalmTitle.psalmTitle : title.psalmTitle;
}

/** Calculates a {@link PsalmTitle} from a (typically normalized) selection CST. */
export function calculatePsalmTitle(cst: CstNode): PsalmTitle | null {
  const portions = cstPortions(cst);
  if (portions.length === 0) {
    return null;
  }

  const psalmTitleStr = psalmPortionsToNormalizedString(cst);
  if (psalmTitleStr.length === 0) {
    return null;
  }

  let uniformNum: number | null = null;
  let uniformVersion: PsalmVersion | null = null;
  let isUniform = true;

  for (const portion of portions) {
    if (portion.kind.kind === 'psalm') {
      const clean = portion.kind.psalm.value.replace(/˙+$/, '');
      let numStr: string;
      let v: PsalmVersion | null = null;

      if (clean.endsWith('a')) {
        numStr = clean.slice(0, -1);
        v = 'First';
      } else if (clean.endsWith('b')) {
        numStr = clean.slice(0, -1);
        v = 'Second';
      } else if (portion.kind.version) {
        const spec = portion.kind.version.spec;
        const numOpt =
          spec.kind === 'number' ? spec.value : resolveMetreToVersionNum(clean, spec.value);
        if (numOpt === 1) v = 'First';
        else if (numOpt === 2) v = 'Second';
        numStr = clean;
      } else {
        numStr = clean;
      }

      if (!/^\d+$/.test(numStr)) {
        isUniform = false;
        break;
      }
      const num = Number.parseInt(numStr, 10);

      if (uniformNum === null) {
        uniformNum = num;
        uniformVersion = v;
      } else if (uniformNum !== num || uniformVersion !== v) {
        isUniform = false;
        break;
      }
    } else if (portion.kind.kind === 'psalmRange') {
      isUniform = false;
      break;
    }
  }

  let longPsalmTitle: LongPsalmTitle | null = null;
  if (isUniform && uniformNum !== null && uniformVersion !== null) {
    const letter = uniformVersion === 'First' ? 'a' : 'b';
    const deversioned = psalmTitleStr.replaceAll(`${uniformNum}${letter}`, `${uniformNum}`);
    longPsalmTitle = { psalmTitle: deversioned, version: uniformVersion };
  }

  return { psalmTitle: psalmTitleStr, longPsalmTitle };
}
