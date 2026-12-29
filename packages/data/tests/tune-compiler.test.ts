import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTune } from '../src/tune/parse.js';
import {
  AbcCompileError,
  compileAbc,
  compileStaffLine,
  compileTune,
  compileTuneAll,
  compileTuneInfo,
  compileTuneRaw,
  compileTuneRecommendations,
  compileWords,
  formatTuneMetre,
  parseTuneMetre,
  slugifyTuneName,
} from '../src/tune-compiler/index.js';

const ABC_DIR =
  process.env.PSALTER_ABC_DIR ?? '/home/jonathan/IntegratedPsalterData/sources/abcTunes';
const COREWORK_TUNES_DIR = join(
  process.env.PSALTER_DATA_DIR ?? '/home/jonathan/corework/rust/crates/core/data',
  'tunes',
);

describe('slugifyTuneName and metre helpers', () => {
  it('slugifies Unicode, punctuation, and case identically to @integrated-psalter/data', () => {
    expect(slugifyTuneName('Abbey <FCC>')).toBe('abbeyfcc');
    expect(slugifyTuneName("Angels' Song (1st form)")).toBe('angelssong1stform');
    expect(slugifyTuneName('Café — No. 1!')).toBe('cafeno1');
  });

  it('round-trips TuneMetre formatting and parsing', () => {
    for (const raw of ['CM', 'CMD', 'CMDR', 'CMO', 'CMR', 'LM', 'LMD', 'LMR', 'SM', 'SMD', 'SMR', '87 87', '87 87 D', '66 66 D', '66 66 88 R', '10 10 10 10 10']) {
      expect(formatTuneMetre(parseTuneMetre(raw))).toBe(raw);
    }
  });
});

describe('compileStaffLine', () => {
  it('skips slurred, tied, and beamed notes while keeping syllable count accurate', () => {
    const slurred = compileStaffLine('(GA) B | c2 ||');
    expect(slurred.line).toBe('(G\\A) B | c2 ||');
    expect(slurred.syllables).toBe(3);
    expect(slurred.extendedFe).toBe(false);

    const tied = compileStaffLine('G-G A ||');
    expect(tied.line).toBe('G-\\G A ||');
    expect(tied.syllables).toBe(2);

    const beamed = compileStaffLine('G/A/ B ||');
    expect(beamed.line).toBe('G/\\A/ B ||');
    expect(beamed.syllables).toBe(2);

    const dotted = compileStaffLine('G>A B ||');
    expect(dotted.line).toBe('G>A B ||');
    expect(dotted.syllables).toBe(3);

    const dottedSlurred = compileStaffLine('(G>A) B ||');
    expect(dottedSlurred.line).toBe('(G>\\A) B ||');
    expect(dottedSlurred.syllables).toBe(2);
  });

  it('handles chords, grace notes, decorations, and "<(" / ">)" ignored notes', () => {
    const chord = compileStaffLine('[CEG] A ||');
    expect(chord.line).toBe('[CEG] A ||');
    expect(chord.syllables).toBe(2);

    const grace = compileStaffLine('{G}A B ||');
    expect(grace.line).toBe('{G}A B ||');
    expect(grace.syllables).toBe(2);

    const ignored = compileStaffLine('"<(" A/">)"AA | d ||');
    expect(ignored.line).toBe('"<(" \\A/">)"\\AA | d ||');
    expect(ignored.syllables).toBe(2);
  });

  it('detects extended feminine ending on final slurred/beamed note', () => {
    const fe = compileStaffLine('E | (GF) ||');
    expect(fe.extendedFe).toBe(true);
    expect(fe.line).toBe('E | (GF) ||');
    expect(fe.lineWithTab).toBe('E | (GF) ||\t');
    expect(fe.syllables).toBe(2);
  });
});

describe('compileWords', () => {
  it('compiles default words and antiphonal per-voice words with syllable ranges', () => {
    expect(
      compileWords('1234', 'CM', [{ s: 14, a: 14, t: 14, b: 14 }, { s: 14, a: 14, t: 14, b: 14 }]),
    ).toEqual([{ kind: 'all', words: '12' }, { kind: 'all', words: '34' }]);

    expect(
      compileWords('12 34 {s:4} {t:4(1-4)}', 'CMR', [{ s: 14, a: 14, t: 14, b: 14 }, { s: 20, a: 14, t: 18, b: 14 }]),
    ).toEqual([{ kind: 'all', words: '12' }, { kind: 'voices', s: '344', a: '34', t: '344(1-4)', b: '34' }]);
  });

  it('throws when note count and %%words disagree', () => {
    expect(() => compileWords('12', 'CM', [{ s: 15, a: 14, t: 14, b: 14 }])).toThrow();
    expect(() => compileWords('1234', 'CM', [{ s: 14, a: 14, t: 14, b: 14 }])).toThrow();
  });
});

describe('TuneCompiler 1:1 API parity with Tune', () => {
  const CUSTOM_ABC = `%abc-2.1
X:1
T:Test Tune <Live>
T:Alt Name <Live>
%%alias Live Alias
%%keyword Sample Keyword
%%rec irish 23
%%rec fcc 100a: 1-4
P:CM
C:Test Composer
O:Test Origin, 2026
M:4/4
L:1/4
K:Gmaj
[V:S] G | GBAG | (GF)GG || c | BAA^G | A2 ||
[V:A] D | DGFE | ED/C/B, || E | =FC/D/EE | E2 ||
[V:T] B, | DDDB, | CA,B, || C | DA,B,B, | C2 ||
[V:B] G, | DG,D,E, | C,D,G, || A, | D,=F,E,E, | A,2 ||
[V:S] d | BGcB | AGF || D | EGGF | G2 |]
[V:A] D | DDGF | EB,D || D | CDED | D2 |]
[V:T] A, | G,B,CD | EG,A, || G, | G,G,C/B,/A, | B,2 |]
[V:B] F, | G,G,/=F,/E,D, | C,E,D, || B,, | C,B,,A,,D, | G,,2 |]
`;

  it('matches parseTune(compileTuneRaw()) and exposes metadata & recommendations', () => {
    expect(compileTuneAll(CUSTOM_ABC)).toHaveLength(2);
    expect(compileTune(CUSTOM_ABC)).toEqual(parseTune(compileTuneRaw(CUSTOM_ABC)));

    const info0 = compileTuneInfo(CUSTOM_ABC, 0);
    expect(info0.slug).toBe('testtunelive');
    expect(info0.title).toBe('Test Tune | Alt Name <Live>');
    expect(info0.aliases).toEqual(['testtunelive']);

    const info1 = compileTuneInfo(CUSTOM_ABC, 1);
    expect(info1.aliases).toEqual(['altnamelive', 'livealias']);
    expect(info1.keywords).toEqual(['Sample Keyword']);

    expect(compileTuneRecommendations(CUSTOM_ABC)).toEqual(['23', '100a: 1-4']);

    const compiled = compileAbc(CUSTOM_ABC);
    expect(compiled.recommendations).toEqual([
      { psalm: '23', verses: '1-end', tune: 'testtunelive', src: 'irish' },
      { psalm: '23', verses: '1-end', tune: 'altnamelive', src: 'irish' },
      { psalm: '100a', verses: '1-4', tune: 'testtunelive', src: 'fcc' },
      { psalm: '100a', verses: '1-4', tune: 'altnamelive', src: 'fcc' },
    ]);
  });

  it('throws AbcCompileError on invalid input', () => {
    expect(() => compileAbc('T:No X header\nP:CM\nK:C\n')).toThrow(AbcCompileError);
    expect(() => compileAbc('X:1\nP:CM\nK:C\n')).toThrow(AbcCompileError);
    expect(() => compileAbc('X:1\nT:No Metre\nK:C\n')).toThrow(AbcCompileError);
  });
});

const hasFullCorpus = existsSync(ABC_DIR) && existsSync(COREWORK_TUNES_DIR);

describe.skipIf(!hasFullCorpus)('full 457-tune corpus parity against corework', () => {
  it('compiles all 436 .abc files to 457 tunes with legacy corework files byte-for-byte identical', () => {
    const abcFiles = readdirSync(ABC_DIR).filter((f) => f.endsWith('.abc')).sort();
    expect(abcFiles).toHaveLength(436);

    const compiled = new Map<string, string>();
    for (const file of abcFiles) {
      const res = compileAbc(readFileSync(join(ABC_DIR, file), 'utf8'));
      for (const inst of res.instances) compiled.set(inst.slug, inst.tuneText);
    }

    expect(compiled.size).toBe(457);
    expect(compiled.has('artaxerxesfcc')).toBe(true);
    const refFiles = readdirSync(COREWORK_TUNES_DIR).filter((f) => f.endsWith('.tune'));
    expect(refFiles).toHaveLength(456);
    for (const file of refFiles) {
      const slug = basename(file, '.tune');
      const text = compiled.get(slug);
      expect(text, `missing compiled tune for ${slug}`).toBeDefined();
      expect(text, `mismatch for tune "${slug}"`).toBe(readFileSync(join(COREWORK_TUNES_DIR, file), 'utf8'));
    }
  });
});
