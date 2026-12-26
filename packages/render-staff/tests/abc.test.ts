import fs from 'node:fs';
import path from 'node:path';
import { parsePsalmData, type PsalmData } from '@integrated-psalter/data/psalm/parse';
import { parseTuneData } from '@integrated-psalter/data/tune/parse';
import type { Metre } from '@integrated-psalter/data/metre';
import { parseConcreteSelection } from '@integrated-psalter/selection/concrete';
import { buildPsalmSelectionData } from '@integrated-psalter/selection/data';
import { describe, expect, it } from 'vitest';
import {
  ABC_ATTRIBUTION_LINE,
  buildAbc,
  calcStaffFormat,
  METRE_BEATS,
  parseStaffPsalmStanzas,
  toSmallCaps,
} from '../src/abc/index.js';

const DEFAULT_DATA_DIR =
  process.env.PSALTER_DATA_DIR || '/home/jonathan/corework/rust/crates/core/data';
const HAS_CORPUS =
  fs.existsSync(path.join(DEFAULT_DATA_DIR, 'psalms', '23.psalm')) &&
  fs.existsSync(path.join(DEFAULT_DATA_DIR, 'tunes', 'abbeyfcc.tune'));

const SAMPLE_PSALM_23 = `subtitle: A Psalm of David.
metre: CM
from_verses: 1, 2, 3, 4, 5, 6
to_verses: 1, 2, 3, 4, 5, 6

---

{1}{d|p}The {L|Lord}'s my shep<->herd, I'll not want.
{2}He makes me down to lie
In pas<->tures green: he lead<->eth me
the qui<->et wa<->ters by.

{3}{d|m}My soul he doth re<->store a<->gain;
and me to walk doth make
With<->in the paths of righ<->teous<->ness,
e'en for his own name's sake.
`;

const SAMPLE_TUNE_ABBEY = `title: Abbey <FCC>
composer:
origin: Scottish Psalter, 1615
metre: CM

---

M:4/4
L:1/4
%%printtempo 0
Q:1/4=88
K:Gmaj

---

words: 12
G2 | GBAG | GFG2 || c2 | BAA^G | A2 ||
D2 | DGFE | ED/\\C/B,2 || E2 | =FC/\\D/EE | E2 ||
B,2 | DDDB, | CA,B,2 || C2 | DA,B,B, | C2 ||
G,2 | B,G,D,E, | C,D,G,2 || A,2 | D,=F,E,E, | A,2 ||

words: 34
d2 | BGc>B | AGF2 || D2 | EGGF | G2 |]
D2 | DDGF | EB,/\\C/D2 || D2 | CDED | D2 |]
A,2 | G,B,CD | EG,A,2 || G,2 | G,G,C/\\B,/A, | B,2 |]
F,2 | G,G,/=\\F,/E,D, | C,E,D,2 || B,,2 | C,B,,A,,D, | G,,2 |]
`;

describe('render-staff/abc unit tests', () => {
  it('converts ASCII lowercase to small caps without mutating String.prototype', () => {
    expect(toSmallCaps('Lord')).toBe('Lᴏʀᴅ');
    expect('toSmallCaps' in String.prototype).toBe(false);
  });

  it('parses staffFormat strings into %%score and voice specs safely', () => {
    const swa = calcStaffFormat('swa tb');
    expect(swa.score).toContain('%%score ( s0 a0) ( t0 b0)');
    expect(swa.score).toContain('V:s0 clef=treble');
    expect(swa.score).toContain('V:a0 clef=treble');
    expect(swa.score).toContain('V:t0 clef=bass');
    expect(swa.score).toContain('V:b0 clef=bass');
    expect(swa.parts).toEqual([
      { part: 's', showWords: true, num: 0 },
      { part: 'a', showWords: false, num: 0 },
      { part: 't', showWords: false, num: 0 },
      { part: 'b', showWords: false, num: 0 },
    ]);

    const uppercase = calcStaffFormat('S A T B');
    expect(uppercase.score).toContain('V:S0 clef=bass middle=D');
    expect(uppercase.score).toContain('V:A0 clef=bass middle=D');
    expect(uppercase.score).toContain('V:T0 clef=treble middle=B,');
    expect(uppercase.score).toContain('V:B0 clef=treble middle=B,');

    // Leading 'w' without a preceding voice must not throw
    const safe = calcStaffFormat('w s');
    expect(safe.parts).toEqual([{ part: 's', showWords: false, num: 0 }]);
  });

  it('builds tune-only ABC and respects header hide flags', () => {
    const tune = parseTuneData(SAMPLE_TUNE_ABBEY);
    const abc = buildAbc(tune, null, {
      staffFormat: 'sa tb',
      hideComposer: true,
    });
    expect(abc).toContain('X:1\nT:Abbey <FCC>\nR:CM\n');
    expect(abc).not.toContain('\nC:');
    expect(abc).not.toContain('\nO:');
    expect(abc).not.toContain('\nw:');
    expect(abc).toContain('[V:s0]');
    expect(abc).toContain('[V:b0]');
    // Backslash skip markers must be stripped from emitted ABC
    expect(abc).not.toContain('\\');
    // Attribution directive is emitted at the bottom of the ABC string
    expect(abc.trimEnd().endsWith(ABC_ATTRIBUTION_LINE)).toBe(true);
    expect(abc).toContain('Compiled using the Integrated Psalter Library (https://library.psalterapp.com), from psalterapp.com and using tune and text data, by permission.');
  });

  it('integrates psalm lyrics with dynamics, lordsName styles, and PsalmSelectionData', () => {
    const tune = parseTuneData(SAMPLE_TUNE_ABBEY);
    const psalm = parsePsalmData(SAMPLE_PSALM_23);
    const abc = buildAbc(
      tune,
      { title: 'Psalm 23', portions: [{ psalmData: psalm, stanzaFrom: 0, stanzaTo: 2 }] },
      { dynamics: true, lordsName: 'allCaps', staffFormat: 'swa tb' },
    );

    expect(abc).toContain('T:Psalm 23\nT:Abbey <FCC>\nR:CM');
    expect(abc).toContain("w:[1|p] The LORD's my shep-herd, I'll not want.");
    expect(abc).toContain('w:[3|m] My soul he doth re-store a-gain;');

    // Also works with PsalmSelectionData from @integrated-psalter/selection/data
    const sel = parseConcreteSelection('Psalm 23:1-4; Abbey <FCC>');
    const selData = buildPsalmSelectionData(sel, [psalm]);
    const fromSelData = buildAbc(tune, selData, { lordsName: 'smallCaps' });
    expect(fromSelData).toContain('Lᴏʀᴅ');
    expect(fromSelData).toContain('w:[1] ');
  });

  it('handles skipNotes with !decoration! blocks safely (including unclosed !)', () => {
    const tune = parseTuneData(`title: Skip Test
metre: CM

---

M:4/4
L:1/4
K:Cmaj

---

words: 1
!fermata!C D\\ E F G A B c |
C D E F G A B c |
C D E F G A B c |
C D E F G A B c |
`);
    const psalm = parsePsalmData(`metre: CM
from_verses: 1
to_verses: 1

---

a b c d e f g h
i j k l m n
o p q r s t u v
w x y z one two
`);
    const abc = buildAbc(tune, { portions: [{ psalmData: psalm, stanzaFrom: 0, stanzaTo: 1 }] });
    expect(abc).toContain('!fermata!C D E F G A B c |');
    expect(abc).toContain('w:[1] a b ~ c d e f g h');
  });

  it('emits double hyphens for em-dash (<-->) marks in staff lyrics', () => {
    const tune = parseTuneData(SAMPLE_TUNE_ABBEY);
    const psalm = parsePsalmData(`metre: CM
from_verses: 8
to_verses: 8

---

{8}{d|f}Sal<->va<-->tion doth ap<->per<->tain
my med<->i<->ta<-->tion.
Sal<->va<-->tion doth ap<->per<->tain
my med<->i<->ta<-->tion.
`);
    const spec = { portions: [{ psalmData: psalm, stanzaFrom: 0, stanzaTo: 1 }] };

    const defaultStanzas = parseStaffPsalmStanzas(spec);
    expect(defaultStanzas[0]![0]).toBe('8~Sal-va--tion doth ap-per-tain');
    expect(defaultStanzas[0]![1]).toBe('my med-i-ta--tion.');

    const pronoStanzas = parseStaffPsalmStanzas(spec, { pronoMarks: true });
    expect(pronoStanzas[0]![0]).toBe('8~Sal-va--tion doth ap-per-tain');
    expect(pronoStanzas[0]![1]).toBe('my med-i-ta--tion.');

    const abc = buildAbc(tune, spec, { staffFormat: 'swa tb' });
    const lyricLines = abc.split('\n').filter((line) => line.startsWith('w:'));
    expect(lyricLines).toHaveLength(2);
    expect(lyricLines[0]).toBe('w:[8] Sal-va--tion doth ap-per-tain my med-i-ta--tion. ');
    expect(lyricLines[1]).toBe('w:Sal-va--tion doth ap-per-tain my med-i-ta--tion. ');
    expect(lyricLines.join('\n')).not.toContain('*');
  });

  it('formats mid-line dynamics as custom prefix columns (Psalm 117)', () => {
    const tune = parseTuneData(SAMPLE_TUNE_ABBEY);
    const psalm117 = parsePsalmData(`metre: CM
from_verses: 1, 2
to_verses: 1, 2

---

{1}{d|mf}O give ye praise un<->to the {L|Lord},
all na<-->tions that be;
Like<->wise, ye peo<->ple all, ac<->cord{m|_}
his name to mag<->ni<->fy.

{2}For great to us-ward ev<->er are
his lov<->ing-kind<->ness<->es:
{L|His} truth en<->dures for ev<->er<->more.
{d|f}The {L|Lord} O do ye bless.
`);
    const spec = { portions: [{ psalmData: psalm117, stanzaFrom: 0, stanzaTo: 2 }] };

    const abcWithDyn = buildAbc(tune, spec, { dynamics: true, staffFormat: 'swa tb' });
    const dynLines = abcWithDyn.split('\n').filter((line) => line.startsWith('w:'));
    expect(dynLines).toEqual([
      'w:[1|mf] O give ye praise un-to the Lord, all na--tions that be; ',
      'w:[2] For great to us-ward ev-er are his lov-ing-kind-ness-es: ',
      'w:Like-wise, ye peo-ple all, ac-cord his name to mag-ni-fy. ',
      'w:His truth en-dures for ev-er-more. [|f] The Lord O do ye bless. ',
    ]);

    const abcNoDyn = buildAbc(tune, spec, { dynamics: false, staffFormat: 'swa tb' });
    const noDynLines = abcNoDyn.split('\n').filter((line) => line.startsWith('w:'));
    expect(noDynLines).toEqual([
      'w:[1] O give ye praise un-to the Lord, all na--tions that be; ',
      'w:[2] For great to us-ward ev-er are his lov-ing-kind-ness-es: ',
      'w:Like-wise, ye peo-ple all, ac-cord his name to mag-ni-fy. ',
      'w:His truth en-dures for ev-er-more. The Lord O do ye bless. ',
    ]);
  });

  it('formats mid-line verse-only and verse+dynamic markers', () => {
    const tune = parseTuneData(SAMPLE_TUNE_ABBEY);
    const psalm23 = parsePsalmData(SAMPLE_PSALM_23);
    const psalm23Spec = { portions: [{ psalmData: psalm23, stanzaFrom: 0, stanzaTo: 1 }] };

    const abc23Dyn = buildAbc(tune, psalm23Spec, { dynamics: true, staffFormat: 'swa tb' });
    expect(abc23Dyn).toContain("[1|p] The Lord's my shep-herd, I'll not want. [2] He makes me down to lie ");

    const abc23NoDyn = buildAbc(tune, psalm23Spec, { dynamics: false, staffFormat: 'swa tb' });
    expect(abc23NoDyn).toContain("[1] The Lord's my shep-herd, I'll not want. [2] He makes me down to lie ");

    const psalm1Style = parsePsalmData(`metre: CM
from_verses: 3, 4
to_verses: 3, 4

---

And all he doth shall pros<->per well
{4}{d|mp}The wick<->ed are not so;
But like they are un<->to the chaff,
which wind drives to and fro.
`);
    const ps1Spec = { portions: [{ psalmData: psalm1Style, stanzaFrom: 0, stanzaTo: 1 }] };

    const abc1Dyn = buildAbc(tune, ps1Spec, { dynamics: true, staffFormat: 'swa tb' });
    expect(abc1Dyn).toContain('w:[3] And all he doth shall pros-per well [4|mp] The wick-ed are not so; ');

    const abc1NoDyn = buildAbc(tune, ps1Spec, { dynamics: false, staffFormat: 'swa tb' });
    expect(abc1NoDyn).toContain('w:[3] And all he doth shall pros-per well [4] The wick-ed are not so; ');
  });

  it('formats mid-psalm-line dynamics and preserves parenthesized text', () => {
    const tune = parseTuneData(SAMPLE_TUNE_ABBEY);
    const psalm = parsePsalmData(`metre: CM
from_verses: 1
to_verses: 1

---

Set free; {d|m}then shall my tongue a<->loud
to him. {d|ff}The {L|Lord} praise ye.
a b (two words) c d e f
{d|f}(for mer<->cy hath he ev{f|er}.)
`);
    const spec = { portions: [{ psalmData: psalm, stanzaFrom: 0, stanzaTo: 1 }] };

    const abcDyn = buildAbc(tune, spec, { dynamics: true, staffFormat: 'swa tb' });
    const dynLines = abcDyn.split('\n').filter((line) => line.startsWith('w:'));
    expect(dynLines[0]).toBe(
      'w:[1] Set free; [|m] then shall my tongue a-loud to him. [|ff] The Lord praise ye. ',
    );
    expect(dynLines[1]).toBe(
      'w:a b (two words) c d e f [|f] (for mer-cy hath he ever.) ',
    );

    const psalmParenWord = parsePsalmData(`metre: CM
from_verses: 1
to_verses: 1

---

Set free; {d|m}then shall my tongue a<->loud
to him. {d|ff}The {L|Lord} praise ye.
a b (word) c d e f g
{d|f}(for mer<->cy hath he ev{f|er}.)
`);
    const abcNoDyn = buildAbc(
      tune,
      { portions: [{ psalmData: psalmParenWord, stanzaFrom: 0, stanzaTo: 1 }] },
      { dynamics: false, staffFormat: 'swa tb' },
    );
    const noDynLines = abcNoDyn.split('\n').filter((line) => line.startsWith('w:'));
    expect(noDynLines[1]).toBe(
      'w:a b (word) c d e f g (for mer-cy hath he ever.) ',
    );
  });

  it('keeps skipNotes aligned before mid-line prefix columns', () => {
    const tune = parseTuneData(`title: Mid-line Skip Test
metre: CM

---

M:4/4
L:1/4
K:Cmaj

---

words: 12
C D\\ E F G A B c | d e f g a b |
C D E F G A B c | d e f g a b |
C D E F G A B c | d e f g a b |
C D E F G A B c | d e f g a b |
`);
    const psalm = parsePsalmData(`metre: CM
from_verses: 1
to_verses: 1

---

a b {d|f}c d e f g h
{2}{d|p}i j k l m n
o p q r s t u v
w x y z one two
`);
    const abc = buildAbc(
      tune,
      { portions: [{ psalmData: psalm, stanzaFrom: 0, stanzaTo: 1 }] },
      { dynamics: true },
    );
    expect(abc).toContain('w:[1] a b ~ [|f] c d e f g h [2|p] i j k l m n ');
  });

  it('exposes metre beat tables matching all canonical metres', () => {
    expect(METRE_BEATS.CM).toEqual([8, 6, 8, 6]);
    expect(METRE_BEATS['66 66 88']).toEqual([6, 6, 6, 6, 4, 4, 4, 4]);
    expect(METRE_BEATS['10 10 10 10 10']).toEqual([4, 6, 4, 6, 4, 6, 4, 6, 4, 6]);
  });
});

describe.skipIf(!HAS_CORPUS)('render-staff/abc full-corpus integration', () => {
  it('handles partial verses (Psalm 101 1-2a / 2b-3), CMD double tunes, and LMR per-voice words', () => {
    const ps101 = parsePsalmData(
      fs.readFileSync(path.join(DEFAULT_DATA_DIR, 'psalms', '101.psalm'), 'utf8'),
    );
    const stanzas1a = parseStaffPsalmStanzas({
      portions: [{ psalmData: ps101, stanzaFrom: 0, stanzaTo: 1 }],
    });
    expect(stanzas1a[0]!.join('\n')).toContain('2a~');

    const stanzas2b = parseStaffPsalmStanzas({
      portions: [{ psalmData: ps101, stanzaFrom: 1, stanzaTo: 3 }],
    });
    expect(stanzas2b[0]![0]).toMatch(/^2b~/);

    const allSaints = parseTuneData(
      fs.readFileSync(path.join(DEFAULT_DATA_DIR, 'tunes', 'allsaintsnew.tune'), 'utf8'),
    );
    const ps23 = parsePsalmData(
      fs.readFileSync(path.join(DEFAULT_DATA_DIR, 'psalms', '23.psalm'), 'utf8'),
    );
    const cmdAbc = buildAbc(allSaints, {
      title: 'Psalm 23',
      portions: [{ psalmData: ps23, stanzaFrom: 0, stanzaTo: ps23.stanzas.length }],
    });
    expect(cmdAbc).toContain('R:CMD');
    expect(cmdAbc).toContain('w:');

    const aberfeldy = parseTuneData(
      fs.readFileSync(path.join(DEFAULT_DATA_DIR, 'tunes', 'aberfeldy.tune'), 'utf8'),
    );
    const ps100a = parsePsalmData(
      fs.readFileSync(path.join(DEFAULT_DATA_DIR, 'psalms', '100a.psalm'), 'utf8'),
    );
    const lmrAbc = buildAbc(
      aberfeldy,
      {
        title: 'Psalm 100a',
        portions: [{ psalmData: ps100a, stanzaFrom: 0, stanzaTo: ps100a.stanzas.length }],
      },
      { staffFormat: 'sw tw' },
    );
    expect(lmrAbc).toContain('R:LMR');
    expect(lmrAbc).toContain('[V:s0]');
    expect(lmrAbc).toContain('[V:t0]');
    // Original tuneData words must remain untouched
    expect(aberfeldy.systems[1]!.words.kind).toBe('voices');
  });

  it('builds valid ABC for all 456 canonical .tune files paired with matching-metre psalms', () => {
    const psalmsDir = path.join(DEFAULT_DATA_DIR, 'psalms');
    const tunesDir = path.join(DEFAULT_DATA_DIR, 'tunes');

    const psalmByMetre = new Map<Metre, PsalmData>();
    for (const file of fs.readdirSync(psalmsDir)) {
      if (!file.endsWith('.psalm')) continue;
      const p = parsePsalmData(fs.readFileSync(path.join(psalmsDir, file), 'utf8'));
      if (!psalmByMetre.has(p.metre)) {
        psalmByMetre.set(p.metre, p);
      }
    }

    const tuneFiles = fs.readdirSync(tunesDir).filter((f) => f.endsWith('.tune'));
    expect(tuneFiles.length).toBe(456);

    for (const file of tuneFiles) {
      const tune = parseTuneData(fs.readFileSync(path.join(tunesDir, file), 'utf8'));
      const psalm = psalmByMetre.get(tune.metre.metre);
      expect(psalm, `missing psalm for metre ${tune.metre.metre}`).toBeDefined();

      const abc = buildAbc(
        tune,
        {
          title: `Test ${file}`,
          portions: [{ psalmData: psalm!, stanzaFrom: 0, stanzaTo: Math.min(2, psalm!.stanzas.length) }],
        },
        { staffFormat: 'swa tb' },
      );

      expect(abc, file).toContain('X:1\n');
      expect(abc, file).toContain('%%score ');
      expect(abc, file).toContain('[V:s0] ');
      expect(abc, file).toContain('\nw:');
    }
  });
});
