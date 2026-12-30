import { describe, expect, it } from 'vitest';
import {
  clearFocus,
  ClearTarget,
  clearTarget,
  FocusType,
  getContextFromStr,
  modifyFocus,
  modifyOrAddFocus,
  RemoveTarget,
  removeTarget,
} from '../src/context/index.js';
import { parseCst } from '../src/cst/index.js';

describe('selection context baseline', () => {
  it('exposes enum-style const objects at runtime', () => {
    expect(FocusType.Psalm).toBe('Psalm');
    expect(FocusType.FromVerse).toBe('FromVerse');
    expect(FocusType.ToVerse).toBe('ToVerse');
    expect(FocusType.Part).toBe('Part');
    expect(FocusType.Version).toBe('Version');
    expect(FocusType.Tune).toBe('Tune');
    expect(ClearTarget.Psalm).toBe('Psalm');
    expect(ClearTarget.Verses).toBe('Verses');
    expect(ClearTarget.Tune).toBe('Tune');
    expect(RemoveTarget.Psalm).toBe('Psalm');
    expect(RemoveTarget.Verses).toBe('Verses');
    expect(RemoveTarget.Verse).toBe('Verse');
    expect(RemoveTarget.Tune).toBe('Tune');
  });

  it('handles start from scratch, modifications, ranges, parts, and versions', () => {
    // Case A: Start from scratch
    let res = modifyOrAddFocus(parseCst(''), FocusType.Psalm, '23', 0);
    expect(res.text).toBe('Psalm 23');
    expect(res.cursor).toBe('Psalm 23'.length);
    expect(getContextFromStr(res.text, res.cursor).psalm).toBe('23');

    // Case B: Basic sequence
    const s = 'Psalm 23:1; Belmont';
    const ctx = getContextFromStr(s, 9); // on '1'
    expect(ctx.psalm).toBe('23');
    expect(ctx.tune).toBe('Belmont');
    expect(ctx.focus).toBe(FocusType.FromVerse);
    expect(ctx.portion).toEqual({ kind: 'verses', from: '1', to: null });

    res = modifyOrAddFocus(parseCst(s), FocusType.FromVerse, '2', 9);
    expect(res.text).toBe('Psalm 23:2; Belmont');

    res = modifyOrAddFocus(parseCst(res.text), FocusType.Tune, 'Crimond', res.text.length);
    expect(res.text).toBe('Psalm 23:2; Crimond');

    // Case C: Psalm range escalation
    res = modifyOrAddFocus(parseCst('Psalm 23:2-24:7; Belmont'), FocusType.Psalm, '25', 12);
    expect(res.text).toBe('Psalm 23:2-25:7; Belmont');

    // Case D: Multi-portion selection
    res = modifyOrAddFocus(parseCst('Psalms 5, 7, 8; Belmont'), FocusType.Psalm, '9', 10);
    expect(res.text).toBe('Psalms 5, 9, 8; Belmont');

    // Case E: Parts and ranges
    const pCtx = getContextFromStr('Psalm 119 p1; Isaac', 11);
    expect(pCtx.focus).toBe(FocusType.Part);
    expect(pCtx.portion).toEqual({ kind: 'part', part: '1' });
    res = modifyOrAddFocus(parseCst('Psalm 119 p1; Isaac'), FocusType.Part, '2', 11);
    expect(res.text).toBe('Psalm 119 p2; Isaac');

    // ToVerse addition
    res = modifyOrAddFocus(parseCst('Psalm 23:1; Belmont'), FocusType.ToVerse, '4', 9);
    expect(res.text).toBe('Psalm 23:1-4; Belmont');

    // Case F: Version suffixing
    res = modifyOrAddFocus(parseCst('Psalm 100:1; Belmont'), FocusType.Version, 'b', 8);
    expect(res.text).toBe('Psalm 100b:1; Belmont');
    res = modifyOrAddFocus(parseCst(res.text), FocusType.Version, 'a', 8);
    expect(res.text).toBe('Psalm 100a:1; Belmont');

    // Case G: Multi-portion verse updates
    res = modifyOrAddFocus(parseCst('Psalm 1:1, 2:1; Belmont'), FocusType.FromVerse, '5', 12);
    expect(res.text).toBe('Psalm 1:1, 2:5; Belmont');
  });

  it('clears tune, active psalm verses, and all psalms cleanly without dangling separators', () => {
    const s = 'Psalm 23:1-4; Belmont';
    expect(clearFocus(parseCst(s), ClearTarget.Tune, 0).text).toBe('Psalm 23:1-4');
    expect(clearFocus(parseCst(s), ClearTarget.Verses, 0).text).toBe('Psalm 23; Belmont');
    expect(clearFocus(parseCst(s), ClearTarget.Psalm, 0).text).toBe('Belmont');

    // Clear Psalm -> add Psalm does NOT double the semicolon
    const cleared = clearTarget(parseCst(s), ClearTarget.Psalm, 0);
    expect(cleared.text).toBe('Belmont');
    expect(modifyFocus(parseCst(cleared.text), FocusType.Psalm, '3', cleared.cursor).text).toBe(
      'Psalm 3; Belmont',
    );

    // Adding Psalm to "; Belmont" reuses the existing leading semicolon
    expect(modifyFocus(parseCst('; Belmont'), FocusType.Psalm, '3', 0).text).toBe(
      'Psalm 3; Belmont',
    );

    // Clear Tune preserves inter-psalm semicolons
    expect(clearTarget(parseCst('Psalm 1; Psalm 2; Belmont'), ClearTarget.Tune, 0).text).toBe(
      'Psalm 1; Psalm 2',
    );

    // Clear Psalms removes all psalm portions and leaves tune
    expect(clearTarget(parseCst('Psalm 1; Psalm 2; Belmont'), ClearTarget.Psalm, 0).text).toBe(
      'Belmont',
    );

    // Clear Verses only affects the active psalm
    expect(
      clearTarget(parseCst('Psalm 1:1-3; Psalm 2:4-6; Belmont'), ClearTarget.Verses, 7).text,
    ).toBe('Psalm 1; Psalm 2:4-6; Belmont');
    expect(
      clearTarget(parseCst('Psalm 1:1-3; Psalm 2:4-6; Belmont'), ClearTarget.Verses, 20).text,
    ).toBe('Psalm 1:1-3; Psalm 2; Belmont');
    expect(clearTarget(parseCst('Psalm 7:1-9:5; Belmont'), ClearTarget.Verses, 8).text).toBe(
      'Psalm 7-9; Belmont',
    );
  });

  it('removes active psalm with keyword transfer and plurality singularization', () => {
    expect(removeTarget(parseCst('Psalm 1; Psalm 2; Belmont'), RemoveTarget.Psalm, 6).text).toBe(
      'Psalm 2; Belmont',
    );
    expect(removeTarget(parseCst('Psalm 1; Psalm 2; Belmont'), RemoveTarget.Psalm, 15).text).toBe(
      'Psalm 1; Belmont',
    );

    // Comma list of 3 psalms
    expect(removeTarget(parseCst('Psalms 1, 2, 3; Belmont'), RemoveTarget.Psalm, 10).text).toBe(
      'Psalms 1, 3; Belmont',
    );
    expect(removeTarget(parseCst('Psalms 1, 2, 3; Belmont'), RemoveTarget.Psalm, 7).text).toBe(
      'Psalms 2, 3; Belmont',
    );
    expect(removeTarget(parseCst('Psalms 1, 2, 3; Belmont'), RemoveTarget.Psalm, 13).text).toBe(
      'Psalms 1, 2; Belmont',
    );

    // Comma list of 2 psalms singularizes "Psalms" -> "Psalm"
    expect(removeTarget(parseCst('Psalms 1, 2; Belmont'), RemoveTarget.Psalm, 7).text).toBe(
      'Psalm 2; Belmont',
    );
    expect(removeTarget(parseCst('Psalms 1, 2; Belmont'), RemoveTarget.Psalm, 10).text).toBe(
      'Psalm 1; Belmont',
    );

    // PsalmRange removes the whole portion
    expect(removeTarget(parseCst('Psalm 7:1-9:5; Belmont'), RemoveTarget.Psalm, 8).text).toBe(
      'Belmont',
    );
  });

  it('removes active verse range and individual verses with empty-container cascade', () => {
    // RemoveTarget.Verses (active range only)
    expect(
      removeTarget(parseCst('Psalm 5: 1-3, 7, 12; Belmont'), RemoveTarget.Verses, 14).text,
    ).toBe('Psalm 5: 1-3, 12; Belmont');
    expect(
      removeTarget(parseCst('Psalm 5: 1-3, 7, 12; Belmont'), RemoveTarget.Verses, 9).text,
    ).toBe('Psalm 5: 7, 12; Belmont');
    expect(
      removeTarget(parseCst('Psalm 5: 1-3, 7, 12; Belmont'), RemoveTarget.Verses, 18).text,
    ).toBe('Psalm 5: 1-3, 7; Belmont');
    expect(removeTarget(parseCst('Psalm 23:1-4; Belmont'), RemoveTarget.Verses, 9).text).toBe(
      'Psalm 23; Belmont',
    );

    // RemoveTarget.Verse (active endpoint + dash, cascading when empty)
    expect(removeTarget(parseCst('Psalm 23:1-4; Belmont'), RemoveTarget.Verse, 11).text).toBe(
      'Psalm 23:1; Belmont',
    );
    expect(removeTarget(parseCst('Psalm 23:1-4; Belmont'), RemoveTarget.Verse, 9).text).toBe(
      'Psalm 23:4; Belmont',
    );
    expect(removeTarget(parseCst('Psalm 23:1; Belmont'), RemoveTarget.Verse, 9).text).toBe(
      'Psalm 23; Belmont',
    );
    expect(
      removeTarget(parseCst('Psalm 5: 1-3, 7, 12; Belmont'), RemoveTarget.Verse, 14).text,
    ).toBe('Psalm 5: 1-3, 12; Belmont');

    // RemoveTarget.Verse on PsalmRange
    expect(removeTarget(parseCst('Psalm 7:1-9:5; Belmont'), RemoveTarget.Verse, 8).text).toBe(
      'Psalm 7-9:5; Belmont',
    );
    expect(removeTarget(parseCst('Psalm 7:1-9:5; Belmont'), RemoveTarget.Verse, 12).text).toBe(
      'Psalm 7:1-9; Belmont',
    );
  });

  it('supports { replace: true } on modifyFocus to clear verses/sub-items without removing the psalm', () => {
    expect(
      modifyFocus(parseCst('Psalm 23:1-4; Belmont'), FocusType.Psalm, '5', 7, { replace: true })
        .text,
    ).toBe('Psalm 5; Belmont');
    expect(
      modifyFocus(parseCst('Psalm 119 p1-3; Belmont'), FocusType.Psalm, '23', 7, { replace: true })
        .text,
    ).toBe('Psalm 23; Belmont');
    expect(
      modifyFocus(parseCst('Psalm 100 (LM):1-4; Belmont'), FocusType.Psalm, '23', 7, {
        replace: true,
      }).text,
    ).toBe('Psalm 23; Belmont');
    expect(
      modifyFocus(parseCst('Psalm 7:1-9:5; Belmont'), FocusType.Psalm, '5', 7, { replace: true })
        .text,
    ).toBe('Psalm 5-9; Belmont');
    expect(
      modifyFocus(parseCst('Psalm 7:1-9:5; Belmont'), FocusType.Psalm, '5', 10, { replace: true })
        .text,
    ).toBe('Psalm 7-5; Belmont');
    expect(
      modifyFocus(parseCst('Psalm 1:1-3; Psalm 2:4-6; Belmont'), FocusType.Psalm, '5', 7, {
        replace: true,
      }).text,
    ).toBe('Psalm 5; Psalm 2:4-6; Belmont');
    expect(
      modifyFocus(parseCst('Psalm 23:1-4; Belmont'), FocusType.FromVerse, '2', 9, {
        replace: true,
      }).text,
    ).toBe('Psalm 23:2; Belmont');
    expect(
      modifyFocus(parseCst('Psalm 23:1-4; Belmont'), FocusType.Psalm, '', 7, { replace: true })
        .text,
    ).toBe('Psalm ; Belmont');
  });

  it('adds "Psalm " keyword consistently when adding a psalm to empty and tune-only selections', () => {
    const fromEmpty = modifyFocus(parseCst(''), FocusType.Psalm, '23', 0);
    expect(fromEmpty).toEqual({ text: 'Psalm 23', cursor: 8 });
    expect(getContextFromStr(fromEmpty.text, fromEmpty.cursor).psalm).toBe('23');

    const fromWhitespace = modifyFocus(parseCst('   '), FocusType.Psalm, '23', 1);
    expect(fromWhitespace).toEqual({ text: 'Psalm 23', cursor: 8 });

    const emptyValue = modifyFocus(parseCst(''), FocusType.Psalm, '', 0);
    expect(emptyValue).toEqual({ text: '', cursor: 0 });

    const psalmThenTune = modifyFocus(
      parseCst(fromEmpty.text),
      FocusType.Tune,
      'Belmont',
      fromEmpty.cursor,
    );
    const tuneFirst = modifyFocus(parseCst(''), FocusType.Tune, 'Belmont', 0);
    const tuneThenPsalm = modifyFocus(
      parseCst(tuneFirst.text),
      FocusType.Psalm,
      '23',
      tuneFirst.cursor,
    );
    expect(psalmThenTune.text).toBe('Psalm 23; Belmont');
    expect(tuneThenPsalm.text).toBe('Psalm 23; Belmont');
  });

  it('adds an empty-from verse range when setting ToVerse with no verse range', () => {
    const res = modifyFocus(parseCst('Psalm 3'), FocusType.ToVerse, '4', 7);
    expect(res).toEqual({ text: 'Psalm 3:-4', cursor: 10 });
    expect(getContextFromStr('Psalm 3:-4', 10)).toEqual({
      psalm: '3',
      tune: null,
      portion: { kind: 'verses', from: '', to: '4' },
      focus: FocusType.ToVerse,
    });

    // Follow-up FromVerse fills in the empty from
    expect(modifyFocus(parseCst('Psalm 3:-4'), FocusType.FromVerse, '1', 10)).toEqual({
      text: 'Psalm 3:1-4',
      cursor: 9,
    });

    // Preserves tune regardless of cursor position
    expect(modifyFocus(parseCst('Psalm 3; Tiverton'), FocusType.ToVerse, '4', 7)).toEqual({
      text: 'Psalm 3:-4; Tiverton',
      cursor: 10,
    });
    expect(modifyFocus(parseCst('Psalm 3; Tiverton'), FocusType.ToVerse, '4', 17)).toEqual({
      text: 'Psalm 3:-4; Tiverton',
      cursor: 10,
    });

    // Reuses an existing colon without a verse range
    expect(modifyFocus(parseCst('Psalm 3:'), FocusType.ToVerse, '4', 8)).toEqual({
      text: 'Psalm 3:-4',
      cursor: 10,
    });
    expect(modifyFocus(parseCst('Psalm 3:; Tiverton'), FocusType.ToVerse, '4', 8)).toEqual({
      text: 'Psalm 3:-4; Tiverton',
      cursor: 10,
    });
    expect(modifyFocus(parseCst('Psalm 3 :'), FocusType.ToVerse, '4', 9)).toEqual({
      text: 'Psalm 3 :-4',
      cursor: 11,
    });
    expect(modifyFocus(parseCst('Psalm 100 (LM):'), FocusType.ToVerse, '4', 15)).toEqual({
      text: 'Psalm 100 (LM):-4',
      cursor: 17,
    });

    // Versioned suffix psalm
    expect(modifyFocus(parseCst('Psalm 100a'), FocusType.ToVerse, '4', 10)).toEqual({
      text: 'Psalm 100a:-4',
      cursor: 13,
    });

    // Multi-psalm list targets the active psalm
    expect(modifyFocus(parseCst('Psalm 1, 3'), FocusType.ToVerse, '4', 7)).toEqual({
      text: 'Psalm 1:-4, 3',
      cursor: 10,
    });
    expect(modifyFocus(parseCst('Psalm 1, 3'), FocusType.ToVerse, '4', 10)).toEqual({
      text: 'Psalm 1, 3:-4',
      cursor: 13,
    });

    // Empty psalm with colon
    expect(modifyFocus(parseCst('Psalm :'), FocusType.ToVerse, '4', 7)).toEqual({
      text: 'Psalm :-4',
      cursor: 9,
    });
    expect(modifyFocus(parseCst(':'), FocusType.ToVerse, '4', 1)).toEqual({
      text: ':-4',
      cursor: 3,
    });

    // Empty input
    expect(modifyFocus(parseCst(''), FocusType.ToVerse, '4', 0)).toEqual({
      text: ':-4',
      cursor: 3,
    });
    expect(getContextFromStr(':-4', 3)).toEqual({
      psalm: null,
      tune: null,
      portion: { kind: 'verses', from: '', to: '4' },
      focus: FocusType.ToVerse,
    });

    // PsalmRange behavior remains unchanged
    expect(modifyFocus(parseCst('Psalm 7-8'), FocusType.ToVerse, '4', 9)).toEqual({
      text: 'Psalm 7-8:4',
      cursor: 11,
    });
  });

  it('handles "all" as a verse selection and inside tune names', () => {
    const allCtx = getContextFromStr('Psalm 23: all', 10);
    expect(allCtx.focus).toBe(FocusType.FromVerse);
    expect(allCtx.portion).toEqual({ kind: 'verses', from: 'all', to: null });

    const tuneCtx = getContextFromStr('Psalm 23; All Saints New', 10);
    expect(tuneCtx.focus).toBe(FocusType.Tune);
    expect(tuneCtx.tune).toBe('All Saints New');
  });
});

function focusAt(marked: string): FocusType | null {
  const cursor = marked.indexOf('|');
  expect(cursor, `expected "|" cursor marker in "${marked}"`).toBeGreaterThanOrEqual(0);
  expect(marked.indexOf('|', cursor + 1), `expected single "|" in "${marked}"`).toBe(-1);
  const text = marked.slice(0, cursor) + marked.slice(cursor + 1);
  return getContextFromStr(text, cursor).focus;
}

describe('focus after punctuation', () => {
  it('focuses the next element after colon (:)', () => {
    const cases: readonly (readonly [string, FocusType])[] = [
      ['Psalm 3|:', FocusType.Psalm],
      ['Psalm 3:|', FocusType.FromVerse],
      ['Psalm 3: |', FocusType.FromVerse],
      ['Psalm 100a:|', FocusType.FromVerse],
      ['Psalm 100 (LM):|', FocusType.FromVerse],
      ['Psalm :|', FocusType.FromVerse],
      [':|', FocusType.FromVerse],
      ['Psalm 7-8:|', FocusType.ToVerse],
      ['Psalm 3:7-5:|', FocusType.ToVerse],
      ['Psalm 119 Part:|', FocusType.Part],
      ['Psalm 3:1-4; Psalm 4:|', FocusType.FromVerse],
    ];
    for (const [marked, expected] of cases) {
      expect(focusAt(marked), marked).toBe(expected);
    }
  });

  it('focuses Tune after semicolon (;)', () => {
    const cases: readonly (readonly [string, FocusType])[] = [
      ['Psalm 3|;', FocusType.Psalm],
      ['Psalm 3;|', FocusType.Tune],
      ['Psalm 3; |', FocusType.Tune],
      ['Psalm 3:1|;', FocusType.FromVerse],
      ['Psalm 3:1;|', FocusType.Tune],
      ['Psalm 3:1-4|;', FocusType.ToVerse],
      ['Psalm 3:1-4;|', FocusType.Tune],
      ['Psalm 3:1-4; |', FocusType.Tune],
      ['Psalm 119 p1|;', FocusType.Part],
      ['Psalm 119 p1;|', FocusType.Tune],
      ['Psalm 3:|;', FocusType.FromVerse],
      ['Psalm 3:;|', FocusType.Tune],
      ['Psalm 3:1-|;', FocusType.ToVerse],
      ['Psalm 3:1-;|', FocusType.Tune],
      ['Psalm ;|', FocusType.Tune],
      [';|', FocusType.Tune],
      ['Psalm 1; Psalm 2;|', FocusType.Tune],
    ];
    for (const [marked, expected] of cases) {
      expect(focusAt(marked), marked).toBe(expected);
    }
  });

  it('focuses the range endpoint after dash (-)', () => {
    const cases: readonly (readonly [string, FocusType])[] = [
      ['Psalm 3:1|-', FocusType.FromVerse],
      ['Psalm 3:1-|', FocusType.ToVerse],
      ['Psalm 3:1- |', FocusType.ToVerse],
      ['Psalm 3:|-', FocusType.FromVerse],
      ['Psalm 3:-|', FocusType.ToVerse],
      ['Psalm 3:- |', FocusType.ToVerse],
      ['Psalm 3|-', FocusType.Psalm],
      ['Psalm 3-|', FocusType.Psalm],
      ['Psalm 3- |', FocusType.Psalm],
      ['Psalm 119 p1|-', FocusType.Part],
      ['Psalm 119 p1-|', FocusType.Part],
      ['Psalm 119 p1- |', FocusType.Part],
    ];
    for (const [marked, expected] of cases) {
      expect(focusAt(marked), marked).toBe(expected);
    }
  });

  it('focuses the next list item after comma (,)', () => {
    const cases: readonly (readonly [string, FocusType])[] = [
      ['Psalm 3:1-4|,', FocusType.ToVerse],
      ['Psalm 3:1-4,|', FocusType.FromVerse],
      ['Psalm 3:1-4, |', FocusType.FromVerse],
      ['Psalm 3:1|,', FocusType.FromVerse],
      ['Psalm 3:1,|', FocusType.FromVerse],
      ['Psalm 3:1, |', FocusType.FromVerse],
      ['Psalm 3|,', FocusType.Psalm],
      ['Psalm 3,|', FocusType.Psalm],
      ['Psalm 3, |', FocusType.Psalm],
      ['Psalm 119 Parts 1|,', FocusType.Part],
      ['Psalm 119 Parts 1,|', FocusType.Part],
      ['Psalm 119 Parts 1, |', FocusType.Part],
      ['Psalm 119 p1-2|,', FocusType.Part],
      ['Psalm 119 p1-2,|', FocusType.Part],
      ['Psalm 119 p1-2, |', FocusType.Part],
      ['Psalm 7:1-9:5|,', FocusType.ToVerse],
      ['Psalm 7:1-9:5,|', FocusType.Psalm],
      ['Psalm 7:1-9:5, |', FocusType.Psalm],
    ];
    for (const [marked, expected] of cases) {
      expect(focusAt(marked), marked).toBe(expected);
    }
  });
});
