import { describe, expect, it } from 'vitest';
import {
  cstPortions,
  cstRanges,
  cstToString,
  cstTunes,
  parseCst,
} from '../src/cst/index.js';

type ExpectedRange =
  | { kind: 'verse'; from: string; to: string | null }
  | { kind: 'part'; from: string; to: string | null };

type ExpectedPortion =
  | { kind: 'psalm'; psalm: string; ranges: ExpectedRange[] }
  | {
      kind: 'psalmRange';
      fromPsalm: string;
      toPsalm: string;
      fromVerse: string | null;
      toVerse: string | null;
    };

interface ExpectedTune {
  value: string;
  tuneNumber: string | null;
}

function sp(psalm: number | string, ranges: string[]): ExpectedPortion {
  return {
    kind: 'psalm',
    psalm: String(psalm),
    ranges: ranges.map((vp) => {
      const parts = vp.split('-');
      const first = parts[0]!;
      const second = parts.length > 1 ? parts[1]! : null;
      if (first.startsWith('p')) {
        return { kind: 'part', from: first.slice(1), to: second };
      }
      return { kind: 'verse', from: first, to: second };
    }),
  };
}

function spr(
  fromPsalm: number | string,
  toPsalm: number | string,
  fromVerse: string | null,
  toVerse: string | null,
): ExpectedPortion {
  return {
    kind: 'psalmRange',
    fromPsalm: String(fromPsalm),
    toPsalm: String(toPsalm),
    fromVerse,
    toVerse,
  };
}

function st(value: string, tuneNumber: string | null = null): ExpectedTune {
  return { value, tuneNumber };
}

function checkCase(
  input: string,
  expectedPortions: ExpectedPortion[],
  expectedTune: ExpectedTune | null = null,
): void {
  const cst = parseCst(input);
  expect(cstToString(cst), `raw roundtrip for "${input}"`).toBe(input);

  const tunes = cstTunes(cst);
  const lastTune = tunes[tunes.length - 1];
  const actualTune: ExpectedTune | null =
    lastTune && lastTune.kind.kind === 'tune'
      ? {
          value: lastTune.kind.value.value,
          tuneNumber: lastTune.kind.tuneNumber ? lastTune.kind.tuneNumber.value : null,
        }
      : null;
  expect(actualTune, `tune mismatch for "${input}"`).toEqual(expectedTune);

  const actualPortions = cstPortions(cst);
  expect(actualPortions.length, `portions length for "${input}"`).toBe(expectedPortions.length);

  for (let i = 0; i < actualPortions.length; i++) {
    const actual = actualPortions[i]!;
    const expected = expectedPortions[i]!;
    if (expected.kind === 'psalm') {
      expect(actual.kind.kind, `portion ${i} kind for "${input}"`).toBe('psalm');
      if (actual.kind.kind === 'psalm') {
        expect(actual.kind.psalm.value, `psalm at ${i} for "${input}"`).toBe(expected.psalm);
        const actualRanges = cstRanges(actual);
        expect(actualRanges.length, `ranges len at ${i} for "${input}"`).toBe(expected.ranges.length);
        for (let j = 0; j < actualRanges.length; j++) {
          const ar = actualRanges[j]!;
          const er = expected.ranges[j]!;
          if (er.kind === 'verse') {
            expect(ar.kind.kind).toBe('verseRange');
            if (ar.kind.kind === 'verseRange') {
              expect(ar.kind.from?.value ?? '').toBe(er.from);
              expect(ar.kind.to ? ar.kind.to.value : null).toBe(er.to);
            }
          } else {
            expect(ar.kind.kind).toBe('partRange');
            if (ar.kind.kind === 'partRange') {
              expect(ar.kind.partFrom?.value ?? '').toBe(er.from);
              expect(ar.kind.partTo ? ar.kind.partTo.value : null).toBe(er.to);
            }
          }
        }
      }
    } else {
      expect(actual.kind.kind, `portion ${i} kind for "${input}"`).toBe('psalmRange');
      if (actual.kind.kind === 'psalmRange') {
        expect(actual.kind.fromPsalm.value).toBe(expected.fromPsalm);
        expect(actual.kind.toPsalm.value).toBe(expected.toPsalm);
        expect(actual.kind.fromVerse ? actual.kind.fromVerse.value : null).toBe(expected.fromVerse);
        expect(actual.kind.toVerse ? actual.kind.toVerse.value : null).toBe(expected.toVerse);
      }
    }
  }
}

describe('selection parser', () => {
  it('matches all Rust selection_parse_tests cases', () => {
    const tIsaac = st('Isaac');
    const tIsaacLower = st('isaac');
    const tBelmont = st('Belmont');
    const tBelmont2 = st('Belmont', '2');
    const tEmpty5 = st('', '5');
    const tOld100th = st('The Old 100th', '123');
    const tAbbey = st('Abbey Irish');
    const tEmpty = st('');

    checkCase('Psalm 7-8:2', [spr(7, 8, null, '2')]);
    checkCase('Psalm 3:7-5:6', [spr(3, 5, '7', '6')]);
    checkCase('Psalm 16:6-11; Isaac', [sp(16, ['6-11'])], tIsaac);
    checkCase('Psalm 16:6-11˙; Isaac', [sp(16, ['6-11˙'])], tIsaac);
    checkCase('Psalm 16:6-end', [sp(16, ['6-end'])]);
    checkCase('Psalm 119:169-end', [sp(119, ['169-end'])]);
    checkCase('Psalm 1:1-end', [sp(1, ['1-end'])]);
    checkCase('psalm 16-17:2 isaac', [spr(16, 17, null, '2')], tIsaacLower);
    checkCase('psalms 2, 7-8:2', [sp(2, []), spr(7, 8, null, '2')]);
    checkCase('Psalm 3: 7-end; Psalm 4: 1-end; Psalm 5: 1-6', [
      sp(3, ['7-end']),
      sp(4, ['1-end']),
      sp(5, ['1-6']),
    ]);
    checkCase('Psalm 3:7 - 5:6', [spr(3, 5, '7', '6')]);
    checkCase('Psalms 2, 5:1-2', [sp(2, []), sp(5, ['1-2'])]);
    checkCase('Psalm 23 1-3, 5-end', [sp(23, ['1-3', '5-end'])]);
    checkCase('Psalm 5:2', [sp(5, ['2'])]);
    checkCase('Psalm 119 (Part 4)', [sp(119, ['p4'])]);
    checkCase('Psalms 119 p1', [sp(119, ['p1'])]);
    checkCase('Psalm 1; Psalm 2; Psalm 3', [sp(1, []), sp(2, []), sp(3, [])]);
    checkCase('Psalm 1 - 3', [spr(1, 3, null, null)]);
    checkCase('Psalm 119 Parts 1, 2, 3', [sp(119, ['p1', 'p2', 'p3'])]);
    checkCase('Psalm 119 Parts 1-3', [sp(119, ['p1-3'])]);
    checkCase('Psalm 119 p1-3', [sp(119, ['p1-3'])]);
    checkCase('Tune Belmont', [], tBelmont);
    checkCase('Psalm 7:-6', [sp(7, ['-6'])]);
    checkCase('23:1- ; Belmont', [sp(23, ['1-'])], tBelmont);
    checkCase('23:-3 ; Belmont', [sp(23, ['-3'])], tBelmont);
    checkCase('23:- ; Belmont', [sp(23, ['-'])], tBelmont);
    checkCase('Psalm 23:1- Psalm 24; Belmont', [sp(23, ['1-']), sp(24, [])], tBelmont);
    checkCase('Psalm ; Belmont', [sp('', [])], tBelmont);
    checkCase('Psalm - ; ', [sp('', ['-'])], tEmpty);
    checkCase('Psalm ', [sp('', [])]);
    checkCase('Psalm :1-4', [spr(1, 4, null, null)]);
    checkCase('Psalm 23:1-4; Isaac', [sp(23, ['1-4'])], tIsaac);
    checkCase('Psalm 23; Belmont #2', [sp(23, [])], tBelmont2);
    checkCase('Psalm 23:1; The Old 100th #123', [sp(23, ['1'])], tOld100th);
    checkCase('Psalm 23; #5', [sp(23, [])], tEmpty5);
    checkCase('Psalm 23:2-24:7', [spr(23, 24, '2', '7')]);
    checkCase('Psalm 5: 1-3,7,12; Abbey Irish', [sp(5, ['1-3', '7', '12'])], tAbbey);
    checkCase(
      'Psalms 8:3-9:10, Psalm 15:3-4; Belmont',
      [spr(8, 9, '3', '10'), sp(15, ['3-4'])],
      tBelmont,
    );
    checkCase(
      'Psalm 15:3-4, 8:3 - 9:10; Belmont',
      [sp(15, ['3-4']), spr(8, 9, '3', '10')],
      tBelmont,
    );
    checkCase(
      'Psalm 1:2 - 3:5, 8:3 - 9:10; Belmont',
      [spr(1, 3, '2', '5'), spr(8, 9, '3', '10')],
      tBelmont,
    );
    checkCase(
      'Psalms 5,7,8,2-3; Belmont',
      [sp(5, []), sp(7, []), sp(8, []), spr(2, 3, null, null)],
      tBelmont,
    );
    checkCase(
      'Psalms 5,7,8,2-3,7:1-2; Belmont',
      [sp(5, []), sp(7, []), sp(8, []), spr(2, 3, null, null), sp(7, ['1-2'])],
      tBelmont,
    );
    checkCase('Psalm 29:1-8Belmont', [sp(29, ['1-8'])], tBelmont);
    checkCase('Psalm 119 part:1', [sp(119, ['p1'])]);
    checkCase('Psalm: 100a 1-3', [sp('100a', ['1-3'])]);
    checkCase('Psalm: 1-4', [spr(1, 4, null, null)]);
    checkCase('Psalm: 23', [sp(23, [])]);
    checkCase('Psalm 23 verse:1-3', [sp(23, ['1-3'])]);
    checkCase('tune: Belmont', [], tBelmont);
    checkCase('Psalm 23; tune: Belmont', [sp(23, [])], tBelmont);

    checkCase('Psalm 23:all', [sp(23, ['all'])]);
    checkCase('Psalm 23: all', [sp(23, ['all'])]);
    checkCase('Psalm 23 all', [sp(23, ['all'])]);
    checkCase('Psalm 23 all; Belmont', [sp(23, ['all'])], tBelmont);
    checkCase('Psalm 23: 1-3, all', [sp(23, ['1-3', 'all'])]);
    checkCase('Psalm 23 verses all', [sp(23, ['all'])]);
    checkCase('Psalm 3: 7-end; Psalm 4: all; Psalm 5: 1-6', [
      sp(3, ['7-end']),
      sp(4, ['all']),
      sp(5, ['1-6']),
    ]);
    checkCase('Psalm 23; All Saints New', [sp(23, [])], st('All Saints New'));
    checkCase('All Saints New', [], st('All Saints New'));
    checkCase('Tune All Saints New', [], st('All Saints New'));
  });

  it('handles parser unit tests including two tunes and metre in tune name', () => {
    const cases = [
      'Psalm 100',
      '100a',
      'Psalm 23:1-4, 6',
      'Psalm 119 p1-3, 5',
      'Psalm 23:1 - 24:3; St. Anne #12',
      'version 1 Psalm 100',
      'Psalms 1, 2, 3',
      'Psalm 100 (LM)',
      'Psalm 100 LM:1-4',
      'Psalm 100 (CM)',
      'Psalm 102 PM',
      'LM version Psalm 100',
      'version SM Psalm 25',
      'Psalm 100 LM; St Gregory (LM)',
    ];
    for (const input of cases) {
      expect(cstToString(parseCst(input))).toBe(input);
    }

    const twoTunes = parseCst('Psalm 23:1-4e; Belmont');
    expect(cstToString(twoTunes)).toBe('Psalm 23:1-4e; Belmont');
    const tunes = cstTunes(twoTunes);
    expect(tunes).toHaveLength(2);
    expect(tunes[0]!.kind.kind === 'tune' ? tunes[0]!.kind.value.value : '').toBe('e');
    expect(tunes[1]!.kind.kind === 'tune' ? tunes[1]!.kind.value.value : '').toBe('Belmont');

    const metreInTune = parseCst('Psalm 100; St Gregory (LM)');
    const p0 = cstPortions(metreInTune)[0]!;
    expect(p0.kind.kind === 'psalm' ? p0.kind.version : 'wrong').toBeNull();
    const t0 = cstTunes(metreInTune)[0]!;
    expect(t0.kind.kind === 'tune' ? t0.kind.value.value : '').toBe('St Gregory (LM)');

    const standaloneMetreTune = parseCst('Psalm 100; LM');
    const sp0 = cstPortions(standaloneMetreTune)[0]!;
    expect(sp0.kind.kind === 'psalm' ? sp0.kind.version : 'wrong').toBeNull();
    const st0 = cstTunes(standaloneMetreTune)[0]!;
    expect(st0.kind.kind === 'tune' ? st0.kind.value.value : '').toBe('LM');
  });

  it('stores lone verse nodes instead of verseRange inside psalmRange', () => {
    const cases: readonly {
      input: string;
      expectedSpanEnd: number;
      fromPsalm: string;
      toPsalm: string;
      fromVerse: string | null;
      toVerse: string | null;
    }[] = [
      {
        input: 'Psalm 7:1-9:5; Belmont',
        expectedSpanEnd: 13,
        fromPsalm: '7',
        toPsalm: '9',
        fromVerse: '1',
        toVerse: '5',
      },
      {
        input: 'Psalm 7:1 - 9:5',
        expectedSpanEnd: 15,
        fromPsalm: '7',
        toPsalm: '9',
        fromVerse: '1',
        toVerse: '5',
      },
      {
        input: 'Psalm 7-8:2',
        expectedSpanEnd: 11,
        fromPsalm: '7',
        toPsalm: '8',
        fromVerse: null,
        toVerse: '2',
      },
    ];

    for (const tc of cases) {
      const cst = parseCst(tc.input);
      expect(cstToString(cst), `roundtrip for "${tc.input}"`).toBe(tc.input);
      const pr = cstPortions(cst)[0]!;
      expect(pr.kind.kind).toBe('psalmRange');
      expect(pr.span.end, `span.end for "${tc.input}"`).toBe(tc.expectedSpanEnd);
      if (pr.kind.kind !== 'psalmRange') continue;

      // No verseRange nodes may remain inside a psalmRange
      expect(
        pr.children.some((c) => c.kind === 'node' && c.node.kind.kind === 'verseRange'),
        `unexpected verseRange in "${tc.input}"`,
      ).toBe(false);

      // fromPsalm / toPsalm childIdx point to exact psalm tokens
      const fpEl = pr.children[pr.kind.fromPsalm.childIdx];
      expect(fpEl?.kind === 'token' ? fpEl.token.text : null).toBe(tc.fromPsalm);
      const tpEl = pr.children[pr.kind.toPsalm.childIdx];
      expect(tpEl?.kind === 'token' ? tpEl.token.text : null).toBe(tc.toPsalm);

      // fromVerse / toVerse nodeIdx point to exact verse nodes wrapping verse tokens
      if (tc.fromVerse !== null) {
        expect(pr.kind.fromVerse).not.toBeNull();
        const fvEl = pr.children[pr.kind.fromVerse!.nodeIdx];
        expect(fvEl?.kind).toBe('node');
        if (fvEl?.kind === 'node') {
          expect(fvEl.node.kind.kind).toBe('verse');
          if (fvEl.node.kind.kind === 'verse') {
            const inner = fvEl.node.children[fvEl.node.kind.value.childIdx];
            expect(inner?.kind === 'token' ? inner.token.text : null).toBe(tc.fromVerse);
          }
        }
      } else {
        expect(pr.kind.fromVerse).toBeNull();
      }

      if (tc.toVerse !== null) {
        expect(pr.kind.toVerse).not.toBeNull();
        const tvEl = pr.children[pr.kind.toVerse!.nodeIdx];
        expect(tvEl?.kind).toBe('node');
        if (tvEl?.kind === 'node') {
          expect(tvEl.node.kind.kind).toBe('verse');
          if (tvEl.node.kind.kind === 'verse') {
            const inner = tvEl.node.children[tvEl.node.kind.value.childIdx];
            expect(inner?.kind === 'token' ? inner.token.text : null).toBe(tc.toVerse);
          }
        }
      } else {
        expect(pr.kind.toVerse).toBeNull();
      }
    }
  });

  it('places inter-psalm commas directly under Selection while keeping intra-psalm commas inside Psalm', () => {
    const listCst = parseCst('Psalms 1, 2, 3; Belmont');
    const rootCommas = listCst.children.filter(
      (c) => c.kind === 'token' && c.token.text === ',',
    );
    expect(rootCommas).toHaveLength(2);
    for (const p of cstPortions(listCst)) {
      expect(p.children.some((c) => c.kind === 'token' && c.token.text === ',')).toBe(false);
    }

    const mixedCst = parseCst('Psalm 15:3-4, 8:3 - 9:10; Belmont');
    expect(
      mixedCst.children.filter((c) => c.kind === 'token' && c.token.text === ','),
    ).toHaveLength(1);
    expect(
      cstPortions(mixedCst)[0]!.children.some((c) => c.kind === 'token' && c.token.text === ','),
    ).toBe(false);

    const verseListCst = parseCst('Psalm 5: 1-3, 7, 12');
    expect(
      verseListCst.children.filter((c) => c.kind === 'token' && c.token.text === ','),
    ).toHaveLength(0);
    expect(
      cstPortions(verseListCst)[0]!.children.filter(
        (c) => c.kind === 'token' && c.token.text === ',',
      ),
    ).toHaveLength(2);
  });
});
