import { describe, expect, it } from 'vitest';
import {
  getContext,
  modifyFocus,
  type ContextPortion,
  type FocusType,
} from '../src/context/index.js';
import { parseCst } from '../src/cst/index.js';

interface ContextSpec {
  focus: FocusType | null;
  psalm: string | null;
  portion: ContextPortion | null;
  tune: string | null;
}

interface ContextData {
  psalm: string | null;
  portion: ContextPortion | null;
  tune: string | null;
}

function ctxPsalm(psalm: string, tune: string | null = null): ContextData {
  return { psalm, portion: null, tune };
}

function ctxVerses(psalm: string, from: string, to: string, tune: string | null = null): ContextData {
  return { psalm, portion: { kind: 'verses', from, to }, tune };
}

function ctxVerse(psalm: string, from: string, tune: string | null = null): ContextData {
  return { psalm, portion: { kind: 'verses', from, to: null }, tune };
}

function ctxVerseTo(psalm: string, to: string, tune: string | null = null): ContextData {
  return { psalm, portion: { kind: 'verses', from: '', to }, tune };
}

function ctxPart(psalm: string, part: string, tune: string | null = null): ContextData {
  return { psalm, portion: { kind: 'part', part }, tune };
}

function ctxEmpty(tune: string | null = null): ContextData {
  return { psalm: null, portion: null, tune };
}

interface SegDef {
  text: string;
  focus: FocusType | null;
}

const psalm = (text: string): SegDef => ({ text, focus: 'Psalm' });
const from = (text: string): SegDef => ({ text, focus: 'FromVerse' });
const to = (text: string): SegDef => ({ text, focus: 'ToVerse' });
const part = (text: string): SegDef => ({ text, focus: 'Part' });
const tune = (text: string): SegDef => ({ text, focus: 'Tune' });

interface SegmentSpec {
  text: string;
  expected: ContextSpec;
  onPsalm?: string;
  onFromVerse?: string;
  onToVerse?: string;
  onPart?: string;
  onTune?: string;
}

class TestCase {
  readonly input: string;
  readonly segs: SegmentSpec[] = [];
  private defaultPsalm?: string;
  private defaultFromVerse?: string;
  private defaultToVerse?: string;
  private defaultPart?: string;
  private defaultTune?: string;
  private lastStart = 0;

  constructor(input: string) {
    this.input = input;
  }

  segments(ctx: ContextData, defs: SegDef[]): this {
    this.lastStart = this.segs.length;
    for (const def of defs) {
      this.segs.push({
        text: def.text,
        expected: { ...ctx, focus: def.focus },
      });
    }
    return this;
  }

  psalm(tmpl: string): this {
    if (this.segs.length === 0) {
      this.defaultPsalm = tmpl;
    } else {
      for (let i = this.lastStart; i < this.segs.length; i++) {
        this.segs[i]!.onPsalm = tmpl;
      }
    }
    return this;
  }

  fromVerse(tmpl: string): this {
    if (this.segs.length === 0) {
      this.defaultFromVerse = tmpl;
    } else {
      for (let i = this.lastStart; i < this.segs.length; i++) {
        this.segs[i]!.onFromVerse = tmpl;
      }
    }
    return this;
  }

  toVerse(tmpl: string): this {
    if (this.segs.length === 0) {
      this.defaultToVerse = tmpl;
    } else {
      for (let i = this.lastStart; i < this.segs.length; i++) {
        this.segs[i]!.onToVerse = tmpl;
      }
    }
    return this;
  }

  verses(fromTmpl: string, toTmpl: string): this {
    if (this.segs.length === 0) {
      this.defaultFromVerse = fromTmpl;
      this.defaultToVerse = toTmpl;
    } else {
      for (let i = this.lastStart; i < this.segs.length; i++) {
        this.segs[i]!.onFromVerse = fromTmpl;
        this.segs[i]!.onToVerse = toTmpl;
      }
    }
    return this;
  }

  part(tmpl: string): this {
    if (this.segs.length === 0) {
      this.defaultPart = tmpl;
    } else {
      for (let i = this.lastStart; i < this.segs.length; i++) {
        this.segs[i]!.onPart = tmpl;
      }
    }
    return this;
  }

  tune(tmpl: string): this {
    if (this.segs.length === 0) {
      this.defaultTune = tmpl;
    } else {
      for (let i = this.lastStart; i < this.segs.length; i++) {
        this.segs[i]!.onTune = tmpl;
      }
    }
    return this;
  }

  run(): void {
    const concat = this.segs.map((s) => s.text).join('');
    expect(concat, 'segment concatenation mismatch').toBe(this.input);

    const fullCst = parseCst(this.input);
    let curr = 0;

    for (let i = 0; i < this.segs.length; i++) {
      const seg = this.segs[i]!;
      const start = curr;
      const end = curr + seg.text.length;
      curr = end;
      const isLast = i === this.segs.length - 1;
      const endBound = isLast ? end + 1 : end;

      for (let offset = start; offset < endBound; offset++) {
        const ctx = getContext(fullCst, offset);
        expect(
          ctx,
          `context mismatch for "${this.input}" at offset ${offset} ("${this.input.slice(0, offset)}|${this.input.slice(offset)}")`,
        ).toEqual(seg.expected);

        const checkEdit = (
          focus: FocusType,
          value: string,
          tmpl: string | undefined,
        ) => {
          if (!tmpl) return;
          const res = modifyFocus(parseCst(this.input), focus, value, offset);
          const expectedText = tmpl.replace('{}', value);
          const expectedCursor = tmpl.indexOf('{}') + value.length;
          expect(
            res.text,
            `modify ${focus}->"${value}" text for "${this.input}" at offset ${offset}`,
          ).toBe(expectedText);
          expect(
            res.cursor,
            `modify ${focus}->"${value}" cursor for "${this.input}" at offset ${offset}`,
          ).toBe(expectedCursor);
        };

        checkEdit('Psalm', '5', seg.onPsalm ?? this.defaultPsalm);
        checkEdit('FromVerse', '7', seg.onFromVerse ?? this.defaultFromVerse);
        checkEdit('ToVerse', '8', seg.onToVerse ?? this.defaultToVerse);
        checkEdit('Part', '2', seg.onPart ?? this.defaultPart);
        checkEdit('Tune', 'Crimond', seg.onTune ?? this.defaultTune);
      }
    }
  }
}

describe('selection context exhaustive', () => {
  it('test_psalm_colon_range_case', () => {
    new TestCase('Psalm :1-3')
      .tune('Psalm :1-3; {}')
      .segments(ctxPsalm('1'), [psalm('Psalm :'), psalm('1-')])
      .psalm('Psalm :{}-3')
      .segments(ctxPsalm('3'), [psalm('3')])
      .psalm('Psalm :1-{}')
      .run();
  });

  it('test_standard_psalm_verses_tune', () => {
    new TestCase('Psalm 23:1-4; Belmont')
      .tune('Psalm 23:1-4; {}')
      .segments(ctxVerses('23', '1', '4', 'Belmont'), [
        psalm('Psalm 23:'),
        from('1-'),
        to('4;'),
        tune(' Belmont'),
      ])
      .psalm('Psalm {}:1-4; Belmont')
      .verses('Psalm 23:{}-4; Belmont', 'Psalm 23:1-{}; Belmont')
      .run();
  });

  it('test_psalm_parts_case', () => {
    new TestCase('Psalm 119 p1; Isaac')
      .tune('Psalm 119 p1; {}')
      .segments(ctxPart('119', '1', 'Isaac'), [psalm('Psalm 119 '), part('p1;'), tune(' Isaac')])
      .psalm('Psalm {} p1; Isaac')
      .part('Psalm 119 p{}; Isaac')
      .run();
  });

  it('test_psalm_119_alone_case', () => {
    new TestCase('Psalm 119; Isaac')
      .tune('Psalm 119; {}')
      .segments(ctxPsalm('119', 'Isaac'), [psalm('Psalm 119;'), tune(' Isaac')])
      .psalm('Psalm {}; Isaac')
      .part('Psalm 119 p{}; Isaac')
      .fromVerse('Psalm 119:{}; Isaac')
      .run();
  });

  it('test_pattern_01_psalm_7_8_2', () => {
    new TestCase('Psalm 7-8:2')
      .tune('Psalm 7-8:2; {}')
      .segments(ctxPsalm('7'), [psalm('Psalm 7-')])
      .psalm('Psalm {}-8:2')
      .fromVerse('Psalm 7:{}-8:2')
      .segments(ctxVerseTo('8', '2'), [psalm('8:'), to('2')])
      .psalm('Psalm 7-{}:2')
      .toVerse('Psalm 7-8:{}')
      .run();
  });

  it('test_pattern_02_psalm_3_7_5_6', () => {
    new TestCase('Psalm 3:7-5:6')
      .tune('Psalm 3:7-5:6; {}')
      .segments(ctxVerse('3', '7'), [psalm('Psalm 3:'), from('7-')])
      .psalm('Psalm {}:7-5:6')
      .fromVerse('Psalm 3:{}-5:6')
      .segments(ctxVerseTo('5', '6'), [psalm('5:'), to('6')])
      .psalm('Psalm 3:7-{}:6')
      .toVerse('Psalm 3:7-5:{}')
      .run();
  });

  it('test_pattern_03_psalm_16_6_11_isaac', () => {
    new TestCase('Psalm 16:6-11; Isaac')
      .psalm('Psalm {}:6-11; Isaac')
      .verses('Psalm 16:{}-11; Isaac', 'Psalm 16:6-{}; Isaac')
      .tune('Psalm 16:6-11; {}')
      .segments(ctxVerses('16', '6', '11', 'Isaac'), [
        psalm('Psalm 16:'),
        from('6-'),
        to('11;'),
        tune(' Isaac'),
      ])
      .run();
  });

  it('test_pattern_04_psalm_16_6_end', () => {
    new TestCase('Psalm 16:6-end')
      .psalm('Psalm {}:6-end')
      .verses('Psalm 16:{}-end', 'Psalm 16:6-{}')
      .tune('Psalm 16:6-end; {}')
      .segments(ctxVerses('16', '6', 'end'), [psalm('Psalm 16:'), from('6-'), to('end')])
      .run();
  });

  it('test_pattern_05_psalm_119_169_end', () => {
    new TestCase('Psalm 119:169-end')
      .psalm('Psalm {}:169-end')
      .verses('Psalm 119:{}-end', 'Psalm 119:169-{}')
      .tune('Psalm 119:169-end; {}')
      .segments(ctxVerses('119', '169', 'end'), [psalm('Psalm 119:'), from('169-'), to('end')])
      .run();
  });

  it('test_pattern_06_psalm_1_1_end', () => {
    new TestCase('Psalm 1:1-end')
      .psalm('Psalm {}:1-end')
      .verses('Psalm 1:{}-end', 'Psalm 1:1-{}')
      .tune('Psalm 1:1-end; {}')
      .segments(ctxVerses('1', '1', 'end'), [psalm('Psalm 1:'), from('1-'), to('end')])
      .run();
  });

  it('test_pattern_07_psalm_16_17_2_isaac', () => {
    new TestCase('psalm 16-17:2 isaac')
      .tune('psalm 16-17:2 {}')
      .segments(ctxPsalm('16', 'isaac'), [psalm('psalm 16-')])
      .psalm('psalm {}-17:2 isaac')
      .fromVerse('psalm 16:{}-17:2 isaac')
      .segments(ctxVerseTo('17', '2', 'isaac'), [psalm('17:'), to('2 '), tune('isaac')])
      .psalm('psalm 16-{}:2 isaac')
      .toVerse('psalm 16-17:{} isaac')
      .run();
  });

  it('test_pattern_08_psalms_2_7_8_2', () => {
    new TestCase('psalms 2, 7-8:2')
      .tune('psalms 2, 7-8:2; {}')
      .segments(ctxPsalm('2'), [psalm('psalms 2,')])
      .psalm('psalms {}, 7-8:2')
      .fromVerse('psalms 2:{}, 7-8:2')
      .segments(ctxPsalm('7'), [psalm(' 7-')])
      .psalm('psalms 2, {}-8:2')
      .fromVerse('psalms 2, 7:{}-8:2')
      .segments(ctxVerseTo('8', '2'), [psalm('8:'), to('2')])
      .psalm('psalms 2, 7-{}:2')
      .toVerse('psalms 2, 7-8:{}')
      .run();
  });

  it('test_pattern_09_psalm_multi_range', () => {
    new TestCase('Psalm 3: 7-end; Psalm 4: 1-end; Psalm 5: 1-6')
      .tune('Psalm 3: 7-end; Psalm 4: 1-end; Psalm 5: 1-6; {}')
      .segments(ctxVerses('3', '7', 'end'), [psalm('Psalm 3:'), from(' 7-'), to('end;')])
      .psalm('Psalm {}: 7-end; Psalm 4: 1-end; Psalm 5: 1-6')
      .verses(
        'Psalm 3: {}-end; Psalm 4: 1-end; Psalm 5: 1-6',
        'Psalm 3: 7-{}; Psalm 4: 1-end; Psalm 5: 1-6',
      )
      .segments(ctxVerses('4', '1', 'end'), [psalm(' Psalm 4:'), from(' 1-'), to('end;')])
      .psalm('Psalm 3: 7-end; Psalm {}: 1-end; Psalm 5: 1-6')
      .verses(
        'Psalm 3: 7-end; Psalm 4: {}-end; Psalm 5: 1-6',
        'Psalm 3: 7-end; Psalm 4: 1-{}; Psalm 5: 1-6',
      )
      .segments(ctxVerses('5', '1', '6'), [psalm(' Psalm 5:'), from(' 1-'), to('6')])
      .psalm('Psalm 3: 7-end; Psalm 4: 1-end; Psalm {}: 1-6')
      .verses(
        'Psalm 3: 7-end; Psalm 4: 1-end; Psalm 5: {}-6',
        'Psalm 3: 7-end; Psalm 4: 1-end; Psalm 5: 1-{}',
      )
      .run();
  });

  it('test_pattern_10_psalm_3_7_dash_5_6', () => {
    new TestCase('Psalm 3:7 - 5:6')
      .tune('Psalm 3:7 - 5:6; {}')
      .segments(ctxVerse('3', '7'), [psalm('Psalm 3:'), from('7 -')])
      .psalm('Psalm {}:7 - 5:6')
      .fromVerse('Psalm 3:{} - 5:6')
      .segments(ctxVerseTo('5', '6'), [psalm(' 5:'), to('6')])
      .psalm('Psalm 3:7 - {}:6')
      .toVerse('Psalm 3:7 - 5:{}')
      .run();
  });

  it('test_pattern_11_psalms_2_5_1_2', () => {
    new TestCase('Psalms 2, 5:1-2')
      .tune('Psalms 2, 5:1-2; {}')
      .segments(ctxPsalm('2'), [psalm('Psalms 2,')])
      .psalm('Psalms {}, 5:1-2')
      .fromVerse('Psalms 2:{}, 5:1-2')
      .segments(ctxVerses('5', '1', '2'), [psalm(' 5:'), from('1-'), to('2')])
      .psalm('Psalms 2, {}:1-2')
      .verses('Psalms 2, 5:{}-2', 'Psalms 2, 5:1-{}')
      .run();
  });

  it('test_pattern_12_psalm_23_multi_verse_range', () => {
    new TestCase('Psalm 23 1-3, 5-end')
      .psalm('Psalm {} 1-3, 5-end')
      .tune('Psalm 23 1-3, 5-end; {}')
      .segments(ctxVerses('23', '1', '3'), [psalm('Psalm 23 '), from('1-'), to('3,')])
      .verses('Psalm 23 {}-3, 5-end', 'Psalm 23 1-{}, 5-end')
      .segments(ctxVerses('23', '5', 'end'), [from(' 5-'), to('end')])
      .verses('Psalm 23 1-3, {}-end', 'Psalm 23 1-3, 5-{}')
      .run();
  });

  it('test_pattern_13_psalm_5_2', () => {
    new TestCase('Psalm 5:2')
      .psalm('Psalm {}:2')
      .verses('Psalm 5:{}', 'Psalm 5:2-{}')
      .tune('Psalm 5:2; {}')
      .segments(ctxVerse('5', '2'), [psalm('Psalm 5:'), from('2')])
      .run();
  });

  it('test_pattern_14_psalm_119_part_4_paren', () => {
    new TestCase('Psalm 119 (Part 4)')
      .psalm('Psalm {} (Part 4)')
      .part('Psalm 119 (Part {})')
      .tune('Psalm 119 (Part 4); {}')
      .segments(ctxPart('119', '4'), [psalm('Psalm 119 ('), part('Part 4)')])
      .run();
  });

  it('test_pattern_15_psalms_119_p1', () => {
    new TestCase('Psalms 119 p1')
      .psalm('Psalms {} p1')
      .part('Psalms 119 p{}')
      .tune('Psalms 119 p1; {}')
      .segments(ctxPart('119', '1'), [psalm('Psalms 119 '), part('p1')])
      .run();
  });

  it('test_pattern_16_psalm_semicolon_list', () => {
    new TestCase('Psalm 1; Psalm 2; Psalm 3')
      .tune('Psalm 1; Psalm 2; Psalm 3; {}')
      .segments(ctxPsalm('1'), [psalm('Psalm 1;')])
      .psalm('Psalm {}; Psalm 2; Psalm 3')
      .fromVerse('Psalm 1:{}; Psalm 2; Psalm 3')
      .segments(ctxPsalm('2'), [psalm(' Psalm 2;')])
      .psalm('Psalm 1; Psalm {}; Psalm 3')
      .fromVerse('Psalm 1; Psalm 2:{}; Psalm 3')
      .segments(ctxPsalm('3'), [psalm(' Psalm 3')])
      .psalm('Psalm 1; Psalm 2; Psalm {}')
      .fromVerse('Psalm 1; Psalm 2; Psalm 3:{}')
      .run();
  });

  it('test_pattern_17_psalm_1_dash_3', () => {
    new TestCase('Psalm 1 - 3')
      .tune('Psalm 1 - 3; {}')
      .segments(ctxPsalm('1'), [psalm('Psalm 1 -')])
      .psalm('Psalm {} - 3')
      .fromVerse('Psalm 1:{} - 3')
      .segments(ctxPsalm('3'), [psalm(' 3')])
      .psalm('Psalm 1 - {}')
      .toVerse('Psalm 1 - 3:{}')
      .run();
  });

  it('test_pattern_18_psalm_119_parts_comma_list', () => {
    new TestCase('Psalm 119 Parts 1, 2, 3')
      .psalm('Psalm {} Parts 1, 2, 3')
      .tune('Psalm 119 Parts 1, 2, 3; {}')
      .segments(ctxPart('119', '1'), [psalm('Psalm 119 '), part('Parts 1,')])
      .part('Psalm 119 Parts {}, 2, 3')
      .segments(ctxPart('119', '2'), [part(' 2,')])
      .part('Psalm 119 Parts 1, {}, 3')
      .segments(ctxPart('119', '3'), [part(' 3')])
      .part('Psalm 119 Parts 1, 2, {}')
      .run();
  });

  it('test_pattern_19_psalm_119_parts_range', () => {
    new TestCase('Psalm 119 Parts 1-3')
      .psalm('Psalm {} Parts 1-3')
      .part('Psalm 119 Parts {}-3')
      .tune('Psalm 119 Parts 1-3; {}')
      .segments(ctxPart('119', '1'), [psalm('Psalm 119 '), part('Parts 1-')])
      .segments(ctxPart('119', '3'), [part('3')])
      .run();
  });

  it('test_pattern_20_psalm_119_p_range', () => {
    new TestCase('Psalm 119 p1-3')
      .psalm('Psalm {} p1-3')
      .part('Psalm 119 p{}-3')
      .tune('Psalm 119 p1-3; {}')
      .segments(ctxPart('119', '1'), [psalm('Psalm 119 '), part('p1-')])
      .segments(ctxPart('119', '3'), [part('3')])
      .run();
  });

  it('test_pattern_21_tune_belmont', () => {
    new TestCase('Tune Belmont')
      .tune('Tune {}')
      .segments(ctxEmpty('Belmont'), [tune('Tune Belmont')])
      .psalm('Psalm {}; Tune Belmont')
      .run();
  });

  it('test_pattern_22_psalm_7_colon_dash_6', () => {
    new TestCase('Psalm 7:-6')
      .psalm('Psalm {}:-6')
      .tune('Psalm 7:-6; {}')
      .segments(ctxVerses('7', '', '6'), [psalm('Psalm 7:'), from('-'), to('6')])
      .verses('Psalm 7:{}-6', 'Psalm 7:-{}')
      .run();
  });

  it('test_pattern_23_bare_psalm_1_dash_tune', () => {
    new TestCase('23:1- ; Belmont')
      .psalm('{}:1- ; Belmont')
      .tune('23:1- ; {}')
      .segments(ctxVerses('23', '1', '', 'Belmont'), [
        psalm('23:'),
        from('1-'),
        to(' ;'),
        tune(' Belmont'),
      ])
      .verses('23:{}- ; Belmont', '23:1-{} ; Belmont')
      .run();
  });

  it('test_pattern_24_bare_psalm_dash_3_tune', () => {
    new TestCase('23:-3 ; Belmont')
      .psalm('{}:-3 ; Belmont')
      .tune('23:-3 ; {}')
      .segments(ctxVerses('23', '', '3', 'Belmont'), [
        psalm('23:'),
        from('-'),
        to('3 ;'),
        tune(' Belmont'),
      ])
      .verses('23:{}-3 ; Belmont', '23:-{} ; Belmont')
      .run();
  });

  it('test_pattern_25_bare_psalm_dash_tune', () => {
    new TestCase('23:- ; Belmont')
      .psalm('{}:- ; Belmont')
      .tune('23:- ; {}')
      .segments(ctxVerses('23', '', '', 'Belmont'), [
        psalm('23:'),
        from('-'),
        to(' ;'),
        tune(' Belmont'),
      ])
      .verses('23:{}- ; Belmont', '23:-{} ; Belmont')
      .run();
  });

  it('test_pattern_26_psalm_23_1_dash_psalm_24_tune', () => {
    new TestCase('Psalm 23:1- Psalm 24; Belmont')
      .tune('Psalm 23:1- Psalm 24; {}')
      .segments(ctxVerses('23', '1', '', 'Belmont'), [psalm('Psalm 23:'), from('1-'), to(' ')])
      .psalm('Psalm {}:1- Psalm 24; Belmont')
      .verses('Psalm 23:{}- Psalm 24; Belmont', 'Psalm 23:1-{} Psalm 24; Belmont')
      .segments(ctxPsalm('24', 'Belmont'), [psalm('Psalm 24;'), tune(' Belmont')])
      .psalm('Psalm 23:1- Psalm {}; Belmont')
      .fromVerse('Psalm 23:1- Psalm 24:{}; Belmont')
      .run();
  });

  it('test_pattern_27_psalm_semicolon_tune', () => {
    new TestCase('Psalm ; Belmont')
      .tune('Psalm ; {}')
      .segments(ctxEmpty('Belmont'), [psalm('Psalm ;'), tune(' Belmont')])
      .psalm('Psalm {}; Belmont')
      .run();
  });

  it('test_pattern_27_psalm_semicolon', () => {
    new TestCase('Psalm ; ')
      .segments(ctxEmpty(), [psalm('Psalm ;'), tune(' ')])
      .psalm('Psalm {}; ')
      .tune('Psalm ; {}')
      .run();
  });

  it('test_pattern_27_psalm_colon', () => {
    new TestCase('Psalm : ')
      .segments(ctxEmpty(), [psalm('Psalm :'), from(' ')])
      .psalm('Psalm {}: ')
      .fromVerse('Psalm :{} ')
      .run();
  });

  it('test_pattern_27_psalm_colon_from', () => {
    new TestCase('Psalm :1 ')
      .segments({ psalm: null, portion: { kind: 'verses', from: '1', to: null }, tune: null }, [
        psalm('Psalm :'),
        from('1 '),
      ])
      .psalm('Psalm {}:1 ')
      .fromVerse('Psalm :{} ')
      .toVerse('Psalm :1-{} ')
      .run();
  });

  it('test_pattern_28_psalm_dash_semicolon', () => {
    new TestCase('Psalm - ; ')
      .psalm('Psalm {} - ; ')
      .tune('Psalm - ; {}')
      .segments({ psalm: null, portion: { kind: 'verses', from: '', to: '' }, tune: null }, [
        psalm('Psalm - '),
      ])
      .segments(ctxEmpty(), [psalm(';'), tune(' ')])
      .run();
  });

  it('test_pattern_28b_psalm_colon_semicolon', () => {
    new TestCase('Psalm : ; ')
      .segments(ctxEmpty(), [psalm('Psalm :'), from(' ;'), tune(' ')])
      .psalm('Psalm {}: ; ')
      .tune('Psalm : ; {}')
      .run();
  });

  it('test_pattern_28c_psalm_colon_number_semicolon', () => {
    new TestCase('Psalm 23: ; ')
      .segments(ctxPsalm('23'), [psalm('Psalm 23:'), from(' ;'), tune(' ')])
      .psalm('Psalm {}: ; ')
      .fromVerse('Psalm 23:{} ; ')
      .tune('Psalm 23: ; {}')
      .run();
  });

  it('test_pattern_29_psalm_trailing_space', () => {
    new TestCase('Psalm ')
      .segments(ctxEmpty(), [psalm('Psalm ')])
      .psalm('Psalm {}')
      .tune('Psalm ; {}')
      .run();
  });

  it('test_pattern_30_psalm_colon_1_dash_4', () => {
    new TestCase('Psalm :1-4')
      .tune('Psalm :1-4; {}')
      .segments(ctxPsalm('1'), [psalm('Psalm :'), psalm('1-')])
      .psalm('Psalm :{}-4')
      .segments(ctxPsalm('4'), [psalm('4')])
      .psalm('Psalm :1-{}')
      .run();
  });

  it('test_pattern_31_psalm_23_1_4_isaac', () => {
    new TestCase('Psalm 23:1-4; Isaac')
      .psalm('Psalm {}:1-4; Isaac')
      .verses('Psalm 23:{}-4; Isaac', 'Psalm 23:1-{}; Isaac')
      .tune('Psalm 23:1-4; {}')
      .segments(ctxVerses('23', '1', '4', 'Isaac'), [
        psalm('Psalm 23:'),
        from('1-'),
        to('4;'),
        tune(' Isaac'),
      ])
      .run();
  });

  it('test_pattern_32_psalm_23_belmont_number_2', () => {
    new TestCase('Psalm 23; Belmont #2')
      .psalm('Psalm {}; Belmont #2')
      .tune('Psalm 23; {}')
      .segments(ctxPsalm('23', 'Belmont #2'), [psalm('Psalm 23;'), tune(' Belmont #2')])
      .fromVerse('Psalm 23:{}; Belmont #2')
      .run();
  });

  it('test_pattern_33_psalm_23_1_old_100th', () => {
    new TestCase('Psalm 23:1; The Old 100th #123')
      .psalm('Psalm {}:1; The Old 100th #123')
      .verses('Psalm 23:{}; The Old 100th #123', 'Psalm 23:1-{}; The Old 100th #123')
      .tune('Psalm 23:1; {}')
      .segments(ctxVerse('23', '1', 'The Old 100th #123'), [
        psalm('Psalm 23:'),
        from('1;'),
        tune(' The Old 100th #123'),
      ])
      .run();
  });

  it('test_pattern_34_psalm_23_number_5', () => {
    new TestCase('Psalm 23; #5')
      .psalm('Psalm {}; #5')
      .tune('Psalm 23; {}')
      .segments(ctxPsalm('23', '#5'), [psalm('Psalm 23;'), tune(' #5')])
      .fromVerse('Psalm 23:{}; #5')
      .run();
  });

  it('test_pattern_35_psalm_23_2_24_7', () => {
    new TestCase('Psalm 23:2-24:7')
      .tune('Psalm 23:2-24:7; {}')
      .segments(ctxVerse('23', '2'), [psalm('Psalm 23:'), from('2-')])
      .psalm('Psalm {}:2-24:7')
      .fromVerse('Psalm 23:{}-24:7')
      .segments(ctxVerseTo('24', '7'), [psalm('24:'), to('7')])
      .psalm('Psalm 23:2-{}:7')
      .toVerse('Psalm 23:2-24:{}')
      .run();
  });

  it('test_pattern_36_psalm_5_verse_list_tune', () => {
    new TestCase('Psalm 5: 1-3,7,12; Abbey Irish')
      .tune('Psalm 5: 1-3,7,12; {}')
      .segments(ctxVerses('5', '1', '3', 'Abbey Irish'), [psalm('Psalm 5:'), from(' 1-'), to('3,')])
      .psalm('Psalm {}: 1-3,7,12; Abbey Irish')
      .verses('Psalm 5: {}-3,7,12; Abbey Irish', 'Psalm 5: 1-{},7,12; Abbey Irish')
      .segments(ctxVerse('5', '7', 'Abbey Irish'), [from('7,')])
      .verses('Psalm 5: 1-3,{},12; Abbey Irish', 'Psalm 5: 1-3,7-{},12; Abbey Irish')
      .segments(ctxVerse('5', '12', 'Abbey Irish'), [from('12;'), tune(' Abbey Irish')])
      .verses('Psalm 5: 1-3,7,{}; Abbey Irish', 'Psalm 5: 1-3,7,12-{}; Abbey Irish')
      .run();
  });

  it('test_pattern_37_psalms_8_3_9_10_psalm_15', () => {
    new TestCase('Psalms 8:3-9:10, Psalm 15:3-4; Belmont')
      .tune('Psalms 8:3-9:10, Psalm 15:3-4; {}')
      .segments(ctxVerse('8', '3', 'Belmont'), [psalm('Psalms 8:'), from('3-')])
      .psalm('Psalms {}:3-9:10, Psalm 15:3-4; Belmont')
      .fromVerse('Psalms 8:{}-9:10, Psalm 15:3-4; Belmont')
      .segments(ctxVerseTo('9', '10', 'Belmont'), [psalm('9:'), to('10,')])
      .psalm('Psalms 8:3-{}:10, Psalm 15:3-4; Belmont')
      .toVerse('Psalms 8:3-9:{}, Psalm 15:3-4; Belmont')
      .segments(ctxVerses('15', '3', '4', 'Belmont'), [
        psalm(' Psalm 15:'),
        from('3-'),
        to('4;'),
        tune(' Belmont'),
      ])
      .psalm('Psalms 8:3-9:10, Psalm {}:3-4; Belmont')
      .verses(
        'Psalms 8:3-9:10, Psalm 15:{}-4; Belmont',
        'Psalms 8:3-9:10, Psalm 15:3-{}; Belmont',
      )
      .run();
  });

  it('test_pattern_38_psalm_15_and_8_range', () => {
    new TestCase('Psalm 15:3-4, 8:3 - 9:10; Belmont')
      .tune('Psalm 15:3-4, 8:3 - 9:10; {}')
      .segments(ctxVerses('15', '3', '4', 'Belmont'), [psalm('Psalm 15:'), from('3-'), to('4,')])
      .psalm('Psalm {}:3-4, 8:3 - 9:10; Belmont')
      .verses('Psalm 15:{}-4, 8:3 - 9:10; Belmont', 'Psalm 15:3-{}, 8:3 - 9:10; Belmont')
      .segments(ctxVerse('8', '3', 'Belmont'), [psalm(' 8:'), from('3 -')])
      .psalm('Psalm 15:3-4, {}:3 - 9:10; Belmont')
      .fromVerse('Psalm 15:3-4, 8:{} - 9:10; Belmont')
      .segments(ctxVerseTo('9', '10', 'Belmont'), [psalm(' 9:'), to('10;'), tune(' Belmont')])
      .psalm('Psalm 15:3-4, 8:3 - {}:10; Belmont')
      .toVerse('Psalm 15:3-4, 8:3 - 9:{}; Belmont')
      .run();
  });

  it('test_pattern_39_psalm_two_cross_ranges', () => {
    new TestCase('Psalm 1:2 - 3:5, 8:3 - 9:10; Belmont')
      .tune('Psalm 1:2 - 3:5, 8:3 - 9:10; {}')
      .segments(ctxVerse('1', '2', 'Belmont'), [psalm('Psalm 1:'), from('2 -')])
      .psalm('Psalm {}:2 - 3:5, 8:3 - 9:10; Belmont')
      .fromVerse('Psalm 1:{} - 3:5, 8:3 - 9:10; Belmont')
      .segments(ctxVerseTo('3', '5', 'Belmont'), [psalm(' 3:'), to('5,')])
      .psalm('Psalm 1:2 - {}:5, 8:3 - 9:10; Belmont')
      .toVerse('Psalm 1:2 - 3:{}, 8:3 - 9:10; Belmont')
      .segments(ctxVerse('8', '3', 'Belmont'), [psalm(' 8:'), from('3 -')])
      .psalm('Psalm 1:2 - 3:5, {}:3 - 9:10; Belmont')
      .fromVerse('Psalm 1:2 - 3:5, 8:{} - 9:10; Belmont')
      .segments(ctxVerseTo('9', '10', 'Belmont'), [psalm(' 9:'), to('10;'), tune(' Belmont')])
      .psalm('Psalm 1:2 - 3:5, 8:3 - {}:10; Belmont')
      .toVerse('Psalm 1:2 - 3:5, 8:3 - 9:{}; Belmont')
      .run();
  });

  it('test_pattern_40_psalms_list_range_tune', () => {
    new TestCase('Psalms 5,7,8,2-3; Belmont')
      .tune('Psalms 5,7,8,2-3; {}')
      .segments(ctxPsalm('5', 'Belmont'), [psalm('Psalms 5,')])
      .psalm('Psalms {},7,8,2-3; Belmont')
      .fromVerse('Psalms 5:{},7,8,2-3; Belmont')
      .segments(ctxPsalm('7', 'Belmont'), [psalm('7,')])
      .psalm('Psalms 5,{},8,2-3; Belmont')
      .fromVerse('Psalms 5,7:{},8,2-3; Belmont')
      .segments(ctxPsalm('8', 'Belmont'), [psalm('8,')])
      .psalm('Psalms 5,7,{},2-3; Belmont')
      .fromVerse('Psalms 5,7,8:{},2-3; Belmont')
      .segments(ctxPsalm('2', 'Belmont'), [psalm('2-')])
      .psalm('Psalms 5,7,8,{}-3; Belmont')
      .fromVerse('Psalms 5,7,8,2:{}-3; Belmont')
      .segments(ctxPsalm('3', 'Belmont'), [psalm('3;'), tune(' Belmont')])
      .psalm('Psalms 5,7,8,2-{}; Belmont')
      .toVerse('Psalms 5,7,8,2-3:{}; Belmont')
      .run();
  });

  it('test_pattern_41_psalms_list_range_with_verses_tune', () => {
    new TestCase('Psalms 5,7,8,2-3,7:1-2; Belmont')
      .tune('Psalms 5,7,8,2-3,7:1-2; {}')
      .segments(ctxPsalm('5', 'Belmont'), [psalm('Psalms 5,')])
      .psalm('Psalms {},7,8,2-3,7:1-2; Belmont')
      .fromVerse('Psalms 5:{},7,8,2-3,7:1-2; Belmont')
      .segments(ctxPsalm('7', 'Belmont'), [psalm('7,')])
      .psalm('Psalms 5,{},8,2-3,7:1-2; Belmont')
      .fromVerse('Psalms 5,7:{},8,2-3,7:1-2; Belmont')
      .segments(ctxPsalm('8', 'Belmont'), [psalm('8,')])
      .psalm('Psalms 5,7,{},2-3,7:1-2; Belmont')
      .fromVerse('Psalms 5,7,8:{},2-3,7:1-2; Belmont')
      .segments(ctxPsalm('2', 'Belmont'), [psalm('2-')])
      .psalm('Psalms 5,7,8,{}-3,7:1-2; Belmont')
      .fromVerse('Psalms 5,7,8,2:{}-3,7:1-2; Belmont')
      .segments(ctxPsalm('3', 'Belmont'), [psalm('3,')])
      .psalm('Psalms 5,7,8,2-{},7:1-2; Belmont')
      .toVerse('Psalms 5,7,8,2-3:{},7:1-2; Belmont')
      .segments(ctxVerses('7', '1', '2', 'Belmont'), [
        psalm('7:'),
        from('1-'),
        to('2;'),
        tune(' Belmont'),
      ])
      .psalm('Psalms 5,7,8,2-3,{}:1-2; Belmont')
      .verses('Psalms 5,7,8,2-3,7:{}-2; Belmont', 'Psalms 5,7,8,2-3,7:1-{}; Belmont')
      .run();
  });

  it('test_multiple_spaces_no_punctuation_psalm_verse_tune', () => {
    new TestCase('Psalm 23   1-4   Belmont')
      .tune('Psalm 23   1-4   {}')
      .segments(ctxVerses('23', '1', '4', 'Belmont'), [
        psalm('Psalm 23   '),
        from('1-'),
        to('4   '),
        tune('Belmont'),
      ])
      .psalm('Psalm {}   1-4   Belmont')
      .verses('Psalm 23   {}-4   Belmont', 'Psalm 23   1-{}   Belmont')
      .run();
  });

  it('test_multiple_spaces_no_punctuation_psalm_part_tune', () => {
    new TestCase('Psalm 119   p1   Isaac')
      .tune('Psalm 119   p1   {}')
      .segments(ctxPart('119', '1', 'Isaac'), [psalm('Psalm 119   '), part('p1   '), tune('Isaac')])
      .psalm('Psalm {}   p1   Isaac')
      .part('Psalm 119   p{}   Isaac')
      .run();
  });

  it('test_multiple_spaces_with_punctuation_psalm_verses_tune', () => {
    new TestCase('Psalm 23:   1-4;   Belmont')
      .tune('Psalm 23:   1-4;   {}')
      .segments(ctxVerses('23', '1', '4', 'Belmont'), [
        psalm('Psalm 23:'),
        from('   1-'),
        to('4;'),
        tune('   Belmont'),
      ])
      .psalm('Psalm {}:   1-4;   Belmont')
      .verses('Psalm 23:   {}-4;   Belmont', 'Psalm 23:   1-{};   Belmont')
      .run();
  });

  it('test_multiple_spaces_around_dash_and_colon', () => {
    new TestCase('Psalm 23   :   1   -   4;   Belmont')
      .tune('Psalm 23   :   1   -   4;   {}')
      .segments(ctxVerses('23', '1', '4', 'Belmont'), [
        psalm('Psalm 23   :'),
        from('   1   -'),
        to('   4;'),
        tune('   Belmont'),
      ])
      .psalm('Psalm {}   :   1   -   4;   Belmont')
      .verses(
        'Psalm 23   :   {}   -   4;   Belmont',
        'Psalm 23   :   1   -   {};   Belmont',
      )
      .run();
  });

  it('test_multiple_spaces_with_comma_psalms', () => {
    new TestCase('Psalms 2,   5:   1-2')
      .tune('Psalms 2,   5:   1-2; {}')
      .segments(ctxPsalm('2'), [psalm('Psalms 2,')])
      .psalm('Psalms {},   5:   1-2')
      .fromVerse('Psalms 2:{},   5:   1-2')
      .segments(ctxVerses('5', '1', '2'), [psalm('   5:'), from('   1-'), to('2')])
      .psalm('Psalms 2,   {}:   1-2')
      .verses('Psalms 2,   5:   {}-2', 'Psalms 2,   5:   1-{}')
      .run();
  });

  it('test_multiple_spaces_part_with_semicolon', () => {
    new TestCase('Psalm 119   p1;   Isaac')
      .tune('Psalm 119   p1;   {}')
      .segments(ctxPart('119', '1', 'Isaac'), [psalm('Psalm 119   '), part('p1;'), tune('   Isaac')])
      .psalm('Psalm {}   p1;   Isaac')
      .part('Psalm 119   p{};   Isaac')
      .run();
  });

  it('test_multiple_spaces_cross_chapter', () => {
    new TestCase('Psalm 3:   7   -   5:   6')
      .tune('Psalm 3:   7   -   5:   6; {}')
      .segments(ctxVerse('3', '7'), [psalm('Psalm 3:'), from('   7   -')])
      .psalm('Psalm {}:   7   -   5:   6')
      .fromVerse('Psalm 3:   {}   -   5:   6')
      .segments(ctxVerseTo('5', '6'), [psalm('   5:'), to('   6')])
      .psalm('Psalm 3:   7   -   {}:   6')
      .toVerse('Psalm 3:   7   -   5:   {}')
      .run();
  });

  it('test_psalm_range_7_1_9_5_belmont', () => {
    new TestCase('Psalm 7:1-9:5; Belmont')
      .tune('Psalm 7:1-9:5; {}')
      .segments(ctxVerse('7', '1', 'Belmont'), [psalm('Psalm 7:'), from('1-')])
      .psalm('Psalm {}:1-9:5; Belmont')
      .fromVerse('Psalm 7:{}-9:5; Belmont')
      .segments(ctxVerseTo('9', '5', 'Belmont'), [psalm('9:'), to('5;'), tune(' Belmont')])
      .psalm('Psalm 7:1-{}:5; Belmont')
      .toVerse('Psalm 7:1-9:{}; Belmont')
      .run();
  });

  it('test_psalm_range_same_psalm_and_verse_numbers', () => {
    new TestCase('Psalm 7:7-9:9; Belmont')
      .tune('Psalm 7:7-9:9; {}')
      .segments(ctxVerse('7', '7', 'Belmont'), [psalm('Psalm 7:'), from('7-')])
      .psalm('Psalm {}:7-9:9; Belmont')
      .fromVerse('Psalm 7:{}-9:9; Belmont')
      .segments(ctxVerseTo('9', '9', 'Belmont'), [psalm('9:'), to('9;'), tune(' Belmont')])
      .psalm('Psalm 7:7-{}:9; Belmont')
      .toVerse('Psalm 7:7-9:{}; Belmont')
      .run();
  });

  it('test_empty_selection', () => {
    new TestCase('')
      .segments(ctxEmpty(), [{ text: '', focus: null }])
      .psalm('Psalm {}')
      .tune('{}')
      .run();
  });
});
