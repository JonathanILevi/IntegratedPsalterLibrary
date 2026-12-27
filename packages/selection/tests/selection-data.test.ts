import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePsalmData } from '@integrated-psalter/data/psalm/parse';
import { getTuneInfo } from '@integrated-psalter/data/tune';
import { parseTuneData } from '@integrated-psalter/data/tune/parse';
import {
  ConcreteSelectionError,
  getConcreteSelectionFrom,
  parseConcreteSelection,
} from '../src/concrete/index.js';
import { parseCst } from '../src/cst/index.js';
import {
  buildPsalmSelectionData,
  buildSelectionData,
  fetchSelectionData,
  injectAddedDynamicIntoLine,
  lineHasHeadDynamic,
} from '../src/data/index.js';

const PSALM_1_RAW = `subtitle: 
metre: CM
from_verses: 1, 1b, 3, 3b, 5, 6
to_verses: 1a, 2, 3a, 4, 5, 6

---

{1}{d|m}That man hath per<->fect bless<->ed<->ness,
who walk<->eth not a<->stray{m|_}
In coun<->sel of un<->god<->ly men,
nor stands in sin<->ners' way,

Nor sit<->teth in the scorn<->er's chair:
{2}But plac<->eth his de<->light{m|_}
Up<->on {L|God}'s law, and med<->i<->tates{m|_}
on his law day and night.

{3}{d|mf}He shall be like a tree that grows
near plant<->ed by a riv{f|er},
Which in his sea<->son yields his fruit,
and his leaf fad<->eth nev{f|er}:

And all he doth shall pros<->per well
{4}{d|mp}The wick<->ed are not so;
But like they are un<->to the chaff,
which wind drives to and fro.
`;

const PSALM_3_RAW = `subtitle: A Psalm of David, when he fled from Absalom his son.
metre: CM
from_verses: 1, 3, 5, 7
to_verses: 2, 4, 6, 8

---

{1}{d|mp}O {L|Lord}, how are my foes in<->creas'd?
a<->gainst me man<->y rise.
{2}Man<->y say of my soul, For him
in {L|God} no suc<->cour lies.

{3}{d|m}Yet thou my shield and glo<->ry art,
th' e<->xalt<->er of my head.
{4}I cry'd un<->to the {L|Lord}, he heard
me from his ho<->ly hill.
`;

const TUNE_ISAAC_RAW = `title: Isaac
composer: Unknown
origin: Scotland
metre: CM

---

M:4/4
L:1/4
K:C

---

words: 12
C2 | D2 | E2 | F2 ||
C2 | D2 | E2 | F2 ||
C2 | D2 | E2 | F2 ||
C2 | D2 | E2 | F2 ||
`;

describe('selection data', () => {
  it('checks head dynamics and injects {D|...}', () => {
    expect(lineHasHeadDynamic('{1}{d|m}That man')).toBe(true);
    expect(lineHasHeadDynamic('{d|mf}He shall be')).toBe(true);
    expect(lineHasHeadDynamic('{1}{D|p}That man')).toBe(true);
    expect(lineHasHeadDynamic('{1}That man')).toBe(false);
    expect(lineHasHeadDynamic('Nor sitteth in the chair')).toBe(false);

    expect(injectAddedDynamicIntoLine('{1}That man', 'mf')).toBe('{1}{D|mf}That man');
    expect(injectAddedDynamicIntoLine('Nor sitteth', 'p')).toBe('{D|p}Nor sitteth');
  });

  it('builds single, portion (with dynamic carryover), and multi-psalm selection data', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const p3 = parsePsalmData(PSALM_3_RAW);

    const full1 = buildPsalmSelectionData(parseConcreteSelection('Psalm 1'), [p1]);
    expect(full1.title.psalmTitle).toBe('Psalm 1');
    expect(full1.metre).toBe('CM');
    expect(full1.subtitles).toHaveLength(0);
    expect(full1.stanzas).toHaveLength(4);
    expect(full1.stanzas[0]![0]).toBe('{1}{d|m}That man hath per<->fect bless<->ed<->ness,');

    const portion = buildPsalmSelectionData(parseConcreteSelection('Psalm 1:1b-2'), [p1]);
    expect(portion.stanzas).toHaveLength(1);
    expect(portion.stanzas[0]![0]!.startsWith('{D|m}')).toBe(true);

    const multi = buildPsalmSelectionData(parseConcreteSelection('Psalm 1:1-2, 3:1-4'), [p1, p3]);
    expect(multi.metre).toBe('CM');
    expect(multi.subtitles).toEqual([
      'Psalm 3: A Psalm of David, when he fled from Absalom his son.',
    ]);
    expect(multi.stanzas).toHaveLength(4);
  });

  it('rejects incompatible metres and supports tune-only / combined SelectionData', async () => {
    try {
      parseConcreteSelection('Psalm 1:1-2, Psalm 100a');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConcreteSelectionError);
      expect((err as ConcreteSelectionError).code).toBe('INCOMPATIBLE_METRE');
      expect((err as ConcreteSelectionError).portionIndex).toBe(1);
    }

    const p3 = parsePsalmData(PSALM_3_RAW);
    const tIsaac = parseTuneData(TUNE_ISAAC_RAW);
    const sel = parseConcreteSelection('Psalm 3; Isaac');
    expect(sel.tune).toBe('isaac');
    expect(getTuneInfo(sel.tune!).name).toBe('Isaac');

    const built = buildSelectionData(sel, [p3], tIsaac);
    expect(built.psalmData?.title.psalmTitle).toBe('Psalm 3');
    expect(built.psalmData?.stanzas).toHaveLength(2);
    expect(built.tuneData?.title).toBe('Isaac');

    const fetched = await fetchSelectionData(sel);
    expect(fetched.psalmData?.title.psalmTitle).toBe('Psalm 3');
    expect(fetched.tuneData?.title).toBe('Isaac');

    const tuneOnly = await fetchSelectionData(parseConcreteSelection('; Isaac'));
    expect(tuneOnly.psalmData).toBeNull();
    expect(tuneOnly.tuneData?.title).toBe('Isaac');

    // Accepts string, CstNode, and ConcreteSelection via getConcreteSelectionFrom
    expect(getConcreteSelectionFrom('Psalm 3; Isaac')).toEqual(sel);
    expect(getConcreteSelectionFrom(parseCst('Psalm 3; Isaac'))).toEqual(sel);
    expect(getConcreteSelectionFrom(sel)).toBe(sel);

    const fromString = await fetchSelectionData('Psalm 3; Isaac');
    expect(fromString.psalmData?.title.psalmTitle).toBe('Psalm 3');
    expect(fromString.tuneData?.title).toBe('Isaac');

    const fromCst = await fetchSelectionData(parseCst('Psalm 3; Isaac'));
    expect(fromCst.psalmData?.title.psalmTitle).toBe('Psalm 3');
    expect(fromCst.tuneData?.title).toBe('Isaac');
  });

  it('includes endtitles only when the last stanza of the psalm is selected', () => {
    const p72 = parsePsalmData(`subtitle: A Psalm for Solomon.
endtitle: The prayers of David the son of Jesse are ended.
metre: CM
from_verses: 1, 19
to_verses: 18, 19

---

{1}First line
{18}Second line

{19}Last line
`);
    const p1 = parsePsalmData(PSALM_1_RAW);

    // Full psalm includes endtitle
    const full = buildPsalmSelectionData(
      {
        psalmTitle: { psalmTitle: 'Psalm 72', longPsalmTitle: null },
        portions: [{ psalm: '72', stanzaRange: { start: 0, end: 2 } }],
        tune: null,
      },
      [p72],
    );
    expect(full.endtitles).toEqual(['The prayers of David the son of Jesse are ended.']);

    // Tail portion including last stanza includes endtitle
    const tail = buildPsalmSelectionData(
      {
        psalmTitle: { psalmTitle: 'Psalm 72:19', longPsalmTitle: null },
        portions: [{ psalm: '72', stanzaRange: { start: 1, end: 2 } }],
        tune: null,
      },
      [p72],
    );
    expect(tail.endtitles).toEqual(['The prayers of David the son of Jesse are ended.']);

    // Earlier portion excluding last stanza omits endtitle
    const head = buildPsalmSelectionData(
      {
        psalmTitle: { psalmTitle: 'Psalm 72:1-18', longPsalmTitle: null },
        portions: [{ psalm: '72', stanzaRange: { start: 0, end: 1 } }],
        tune: null,
      },
      [p72],
    );
    expect(head.endtitles).toEqual([]);

    // Multi-psalm selection prefixes endtitle with psalm name
    const multi = buildPsalmSelectionData(
      {
        psalmTitle: { psalmTitle: 'Psalm 1, 72:19', longPsalmTitle: null },
        portions: [
          { psalm: '1', stanzaRange: { start: 0, end: 1 } },
          { psalm: '72', stanzaRange: { start: 1, end: 2 } },
        ],
        tune: null,
      },
      [p1, p72],
    );
    expect(multi.endtitles).toEqual([
      'Psalm 72: The prayers of David the son of Jesse are ended.',
    ]);
  });
});

const CORPUS_DIR =
  process.env.PSALTER_DATA_DIR ?? '/home/jonathan/corework/rust/crates/core/data';
const hasCorpus =
  existsSync(join(CORPUS_DIR, 'psalms')) && existsSync(join(CORPUS_DIR, 'tunes'));

describe.skipIf(!hasCorpus)('selection data corpus parity', () => {
  it('remaps Psalm 119 part indices across portions', async () => {
    const sel = parseConcreteSelection('Psalm 119 p2-3; Isaac');
    const data = await fetchSelectionData(sel);
    expect(data.psalmData).not.toBeNull();
    expect(data.psalmData!.stanzas).toHaveLength(12);
    expect(data.psalmData!.parts).toEqual([
      { stanza: 0, name: 'Beth:  The 2nd Part' },
      { stanza: 6, name: 'Gimel:  The 3rd Part' },
    ]);
    expect(data.tuneData?.title).toBe('Isaac');
  });
});
