import { describe, expect, it } from 'vitest';
import {
  createConcretePortion,
  type ConcretePortion,
} from '@integrated-psalter/data/portion';
import { parsePsalmName } from '@integrated-psalter/data/psalm';
import {
  ConcreteSelectionError,
  parseConcreteSelection,
  psalmTitleHeader,
  resolveSelection,
} from '../src/concrete/index.js';
import { parseCst } from '../src/cst/index.js';

function cp(psalm: string, start: number, end: number): ConcretePortion {
  return createConcretePortion(parsePsalmName(psalm), start, end);
}

function checkResolve(
  input: string,
  expectedPortions: ConcretePortion[],
  expectedTune: string | null,
  expectedTitle: string,
): void {
  const sel = parseConcreteSelection(input);
  expect(sel.portions, `portions for "${input}"`).toEqual(expectedPortions);
  expect(sel.tune, `tune for "${input}"`).toBe(expectedTune);
  expect(
    sel.psalmTitle?.psalmTitle ?? null,
    `title for "${input}"`,
  ).toBe(expectedTitle.length === 0 ? null : expectedTitle);
}

function checkError(
  input: string,
  expectedCode: ConcreteSelectionError['code'],
  expectedFields: Partial<ConcreteSelectionError> = {},
): void {
  try {
    parseConcreteSelection(input);
    expect.unreachable(`Expected error ${expectedCode} for "${input}"`);
  } catch (err) {
    expect(err).toBeInstanceOf(ConcreteSelectionError);
    const e = err as ConcreteSelectionError;
    expect(e.code, `error code for "${input}"`).toBe(expectedCode);
    for (const [k, v] of Object.entries(expectedFields)) {
      expect((e as unknown as Record<string, unknown>)[k], `field ${k} for "${input}"`).toEqual(v);
    }
  }
}

describe('selection concrete resolution', () => {
  it('resolves valid full psalms, verse ranges, parts, and psalm ranges', () => {
    checkResolve('Psalm 1', [cp('1', 0, 6)], null, 'Psalm 1');
    checkResolve('Psalm 23', [cp('23', 0, 5)], null, 'Psalm 23');

    checkResolve('Psalm 23 1-3', [cp('23', 0, 2)], null, 'Psalm 23:1-3');
    checkResolve('Psalm 23:1', [cp('23', 0, 1)], null, 'Psalm 23:1');
    checkResolve('Psalm 16:6-11; Isaac', [cp('16', 4, 10)], 'isaac', 'Psalm 16:6-11˙');
    checkResolve('Psalm 16:6-end', [cp('16', 4, 10)], null, 'Psalm 16:6-11˙');
    checkResolve('Psalm 119:169-end', [cp('119', 126, 132)], null, 'Psalm 119:169-176˙');
    checkResolve('Psalm 23: 1-3, 5-end', [cp('23', 0, 2), cp('23', 3, 5)], null, 'Psalm 23:1-3,5-6˙');
    checkResolve(
      'Psalm 62:1-7,12; Argyle',
      [cp('62', 0, 7), cp('62', 11, 12)],
      'argyle',
      'Psalm 62:1-7,12˙',
    );
    checkResolve('Psalm 62:12', [cp('62', 11, 12)], null, 'Psalm 62:12˙');
    checkResolve(
      'Psalm 62:1-7,12˙; Argyle',
      [cp('62', 0, 7), cp('62', 11, 12)],
      'argyle',
      'Psalm 62:1-7,12˙',
    );
    checkResolve(
      'Psalm 5: 1-3,7,12; Abbey Irish',
      [cp('5', 0, 2), cp('5', 4, 5), cp('5', 9, 10)],
      'abbeyirish',
      'Psalm 5:1-3,7,12˙',
    );

    checkResolve('Psalm 119 Part 1', [cp('119', 0, 6)], null, 'Psalm 119: Part 1');
    checkResolve('Psalm 119 (Part 4)', [cp('119', 18, 24)], null, 'Psalm 119: Part 4');
    checkResolve(
      'Psalm 119 p1-3',
      [cp('119', 0, 6), cp('119', 6, 12), cp('119', 12, 18)],
      null,
      'Psalm 119: Parts 1-3',
    );

    checkResolve('Psalm 7-8:2', [cp('7', 0, 16), cp('8', 0, 2)], null, 'Psalm 7 - 8:2');
    checkResolve('Psalm 3:7-5:6', [cp('3', 3, 5), cp('4', 0, 7), cp('5', 0, 4)], null, 'Psalm 3:7 - 5:6');
    checkResolve('psalms 2, 7-8:2', [cp('2', 0, 9), cp('7', 0, 16), cp('8', 0, 2)], null, 'Psalm 2, Psalm 7 - 8:2');
    checkResolve(
      'Psalm 3: 7-end; Psalm 4: 1-end; Psalm 5: 1-6',
      [cp('3', 3, 5), cp('4', 0, 7), cp('5', 0, 4)],
      null,
      'Psalm 3:7 - 5:6',
    );

    checkResolve('Psalm 1:all', [cp('1', 0, 6)], null, 'Psalm 1');
    checkResolve('Psalm 23 all', [cp('23', 0, 5)], null, 'Psalm 23');
    checkResolve('Psalm 23: all; Isaac', [cp('23', 0, 5)], 'isaac', 'Psalm 23');
    checkResolve(
      'Psalm 23: 1-3, all',
      [cp('23', 0, 2), cp('23', 0, 5)],
      null,
      'Psalm 23:1-3,1-6˙',
    );
    checkResolve(
      'Psalm 3: 7-end; Psalm 4: all; Psalm 5: 1-6',
      [cp('3', 3, 5), cp('4', 0, 7), cp('5', 0, 4)],
      null,
      'Psalm 3:7 - 5:6',
    );
    checkResolve('Psalm 100 (LM): all', [cp('100a', 0, 4)], null, 'Psalm 100a');
    checkResolve('Psalm 100: all; Ernan', [cp('100a', 0, 4)], 'ernan', 'Psalm 100a');
    checkResolve('version 1 Psalm 100: all', [cp('100a', 0, 4)], null, 'Psalm 100');
    checkResolve(
      'version 1 Psalm 100: 1-2, all',
      [cp('100a', 0, 1), cp('100a', 0, 4)],
      null,
      'Psalm 100:1-2,all',
    );
    checkResolve('Psalm 23; All Saints New', [cp('23', 0, 5)], 'allsaintsnew', 'Psalm 23');
  });

  it('resolves tunes and versioned psalms', () => {
    checkResolve('Tune Belmont FCC', [], 'belmontfcc', '');
    checkResolve('Psalm 23; Belmont <Irish> #2', [cp('23', 0, 5)], 'belmontirish', 'Psalm 23');
    checkResolve('Psalm 100:1; Old 100th (Irish) #123', [cp('100a', 0, 1)], 'old100thirish', 'Psalm 100a:1');
    checkResolve('Psalm 23:1; Old 100th (Irish) #123', [cp('23', 0, 1)], 'old100thirish', 'Psalm 23:1');

    checkResolve('Psalm 100a', [cp('100a', 0, 4)], null, 'Psalm 100a');
    checkResolve('Psalm 100 (1st version)', [cp('100a', 0, 4)], null, 'Psalm 100a');
    checkResolve('Psalm 100 (2nd version)', [cp('100b', 0, 4)], null, 'Psalm 100b');
    checkResolve('Psalm 100; Old 100th Irish', [cp('100a', 0, 4)], 'old100thirish', 'Psalm 100a');

    checkResolve('Psalm 100 (LM)', [cp('100a', 0, 4)], null, 'Psalm 100a');
    checkResolve('Psalm 100 (CM)', [cp('100b', 0, 4)], null, 'Psalm 100b');
    checkResolve('Psalm 100 (PM)', [cp('100a', 0, 4)], null, 'Psalm 100a');
    checkResolve('Psalm 102 (CM)', [cp('102a', 0, 26)], null, 'Psalm 102a');
    checkResolve('Psalm 102 (LM)', [cp('102b', 0, 20)], null, 'Psalm 102b');
    checkResolve('Psalm 102 (PM)', [cp('102b', 0, 20)], null, 'Psalm 102b');
    checkResolve('Psalm 25 (SM)', [cp('25a', 0, 18)], null, 'Psalm 25a');
    checkResolve('Psalm 25 (CM)', [cp('25b', 0, 17)], null, 'Psalm 25b');
    checkResolve('Psalm 25 (PM)', [cp('25a', 0, 18)], null, 'Psalm 25a');
    checkResolve('Psalm 45 (CM)', [cp('45a', 0, 17)], null, 'Psalm 45a');
    checkResolve('Psalm 45 (SM)', [cp('45b', 0, 18)], null, 'Psalm 45b');
    checkResolve('Psalm 45 (PM)', [cp('45b', 0, 18)], null, 'Psalm 45b');
    checkResolve('Psalm 124 (CM)', [cp('124a', 0, 5)], null, 'Psalm 124a');
    checkResolve('Psalm 124 (PM)', [cp('124b', 0, 4)], null, 'Psalm 124b');
    checkResolve('Psalm 6 (LM)', [cp('6a', 0, 6)], null, 'Psalm 6a');
    checkResolve('Psalm 6 (CM)', [cp('6b', 0, 9)], null, 'Psalm 6b');
    checkResolve('Psalm 6 (PM)', [cp('6a', 0, 6)], null, 'Psalm 6a');

    checkResolve('Psalm 23 (CM)', [cp('23', 0, 5)], null, 'Psalm 23');
    checkResolve('Psalm 23; St Gregory (LM)', [cp('23', 0, 5)], 'stgregorylm', 'Psalm 23');
    checkResolve('Psalm 23; St Gregory CM', [cp('23', 0, 5)], 'stgregorycm', 'Psalm 23');
    checkResolve('Psalm 100; St Gregory (LM)', [cp('100a', 0, 4)], 'stgregorylm', 'Psalm 100a');
    checkResolve('Psalm 100 (LM); St Gregory (LM)', [cp('100a', 0, 4)], 'stgregorylm', 'Psalm 100a');
    checkResolve('Psalm 100 (CM); St Gregory (LM)', [cp('100b', 0, 4)], 'stgregorylm', 'Psalm 100b');

    checkResolve('Psalm 5-7', [cp('5', 0, 10), cp('6b', 0, 9), cp('7', 0, 16)], null, 'Psalms 5 - 7');
    checkResolve('Psalm 5-7 (2nd version)', [cp('5', 0, 10), cp('6b', 0, 9), cp('7', 0, 16)], null, 'Psalms 5 - 7');
    checkResolve('Psalm 5-7 (CM)', [cp('5', 0, 10), cp('6b', 0, 9), cp('7', 0, 16)], null, 'Psalms 5 - 7');
  });

  it('reports typed ConcreteSelectionError values', () => {
    checkError('Psalm 5-7 (1st version)', 'INCOMPATIBLE_METRE', {
      expected: 'CM',
      found: 'LM',
      portionIndex: 1,
    });
    checkError('Psalm 5-7 (LM)', 'INCOMPATIBLE_METRE', {
      expected: 'CM',
      found: 'LM',
      portionIndex: 1,
    });
    checkError('Psalm 5-7 (PM)', 'INCOMPATIBLE_METRE', {
      expected: 'CM',
      found: 'LM',
      portionIndex: 1,
    });
    checkError('Psalm 1, 100a', 'INCOMPATIBLE_METRE', {
      expected: 'CM',
      found: 'LM',
      portionIndex: 1,
    });
    checkError('Psalm 6', 'VERSION_REQUIRED', { psalm: '6', portionIndex: 0 });
    checkError('Psalm 100', 'VERSION_REQUIRED', { psalm: '100', portionIndex: 0 });
    checkError('Psalm 100 (SM)', 'INVALID_METRE', { psalm: '100', metre: 'SM', portionIndex: 0 });
    checkError('Psalm 124 (LM)', 'INVALID_METRE', { psalm: '124', metre: 'LM', portionIndex: 0 });
    checkError('Psalm 5-7 (SM)', 'INVALID_METRE', { psalm: '6', metre: 'SM', portionIndex: 0 });
    checkError('Psalm 23 (1st version)', 'VERSION_NOT_APPLICABLE', { psalm: '23', portionIndex: 0 });
    checkError('Psalm 23 (LM)', 'VERSION_NOT_APPLICABLE', { psalm: '23', portionIndex: 0 });
    checkError('Psalm 23 (SM)', 'VERSION_NOT_APPLICABLE', { psalm: '23', portionIndex: 0 });
    checkError('Psalm 23 (PM)', 'VERSION_NOT_APPLICABLE', { psalm: '23', portionIndex: 0 });
    checkError('Psalm 1-3 (1st version)', 'VERSION_NOT_APPLICABLE', { psalm: '1-3', portionIndex: 0 });
    checkError('Psalm 1-3 (LM)', 'VERSION_NOT_APPLICABLE', { psalm: '1-3', portionIndex: 0 });
    checkError('Psalm 151', 'INVALID_PSALM', { psalm: '151', portionIndex: 0 });
    checkError('Psalm 1 Part 2', 'INVALID_PART', { psalm: '1', part: 2, portionIndex: 0 });
    checkError('Psalm 119 Part 25', 'INVALID_PART', { psalm: '119', part: 25, portionIndex: 0 });
    checkError('Psalm 23:99', 'INVALID_VERSE', {
      psalm: '23',
      fromInvalid: true,
      toInvalid: false,
      portionIndex: 0,
    });
    checkError('Psalm 23: 1-all', 'INVALID_VERSE', {
      psalm: '23',
      fromInvalid: false,
      toInvalid: true,
      portionIndex: 0,
    });
    checkError('Psalm 23; NotARealTune123', 'INVALID_TUNE', { tune: 'NotARealTune123' });
  });

  it('computes PsalmTitle and does not mutate caller CST', () => {
    const cst = parseCst('Psalm 100a:1-4');
    const before = JSON.stringify(cst);
    const sel = resolveSelection(cst);
    expect(JSON.stringify(cst)).toBe(before);

    expect(sel.psalmTitle?.psalmTitle).toBe('Psalm 100a:1-4');
    expect(psalmTitleHeader(sel.psalmTitle!)).toBe('Psalm 100:1-4');
    expect(sel.psalmTitle?.longPsalmTitle).toEqual({
      psalmTitle: 'Psalm 100:1-4',
      version: 'First',
    });

    const sel23 = parseConcreteSelection('Psalm 23');
    expect(sel23.psalmTitle?.psalmTitle).toBe('Psalm 23');
    expect(psalmTitleHeader(sel23.psalmTitle!)).toBe('Psalm 23');
    expect(sel23.psalmTitle?.longPsalmTitle).toBeNull();

    const selTune = parseConcreteSelection('; Isaac');
    expect(selTune.psalmTitle).toBeNull();
    expect(selTune.tune).toBe('isaac');
  });
});
