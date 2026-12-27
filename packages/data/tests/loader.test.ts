import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  calcLastDynamicMark,
  getLastDynamicMark,
  parsePsalmData,
  PsalmDataError,
} from '../src/psalm/parse.js';
import {
  getWordsForVoice,
  parseTuneData,
  TuneDataError,
} from '../src/tune/parse.js';
import { singleTuneMetre, tuneMetreEquals } from '../src/metre/index.js';
import { getPsalmInfo, loadPsalm, parsePsalmName, PSALM_NAMES } from '../src/psalm/index.js';
import { getTuneInfo, getTuneSlug, loadTune, parseTuneAliasSlug, TUNE_LIST } from '../src/tune/index.js';

const SAMPLE_PSALM = `subtitle: A Psalm of David.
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
`;

const SAMPLE_TUNE = `title: Abbey <FCC>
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
G2  | GBAG    | GFG2     || c2  | BAA^G     | A2  ||
D2  | DGFE    | ED/\\C/B,2 || E2  | =FC/\\D/EE  | E2  ||
B,2 | DDDB,   | CA,B,2   || C2  | DA,B,B,   | C2  ||
G,2 | B,G,D,E, | C,D,G,2  || A,2 | D,=F,E,E, | A,2 ||

words: 34
d2  | BGc>B            | AGF2    || D2   | EGGF        | G2   |]
D2  | DDGF            | EB,/\\C/D2   || D2   | CDED        | D2   |]
A,2 | G,B,CD          | EG,A,2  || G,2  | G,G,C/\\B,/A, | B,2  |]
F,2 | G,G,/=\\F,/E,D, | C,E,D,2 || B,,2 | C,B,,A,,D,    | G,,2 |]
`;

const SAMPLE_TUNE_VOICES = `title: Bon Accord
composer: 
origin: 
metre: CMR

---

M:4/4
L:1/4
%%printtempo 0
Q:1/4=100
K:Gmaj

---

words: 12
d | dGG>G | a,b,a, || D | b,g,a,a, | g,3 ||
G | GDD>D | D>DF || D | DGGF | G3 ||
B, | B,DC>B, | A,G,A, || A, | G,B,DC | B,3 ||
G, | G,B,A,>G, | F,G,D, || F, | G,E,D,D, | G,3 ||

words: s=34, a=344, t=344, b=344
z | z4 | z2zd | cBAG | F>GAB | AGGF | G3 |]
z | z2zG | FEDF | ED/\\E/ F/ A,/ B,/ ^C/ | D>DFD | EB,/\\C/ D/\\E/ D/\\C/ | B,3 |]
D | CB,A,G, | DCB,A, | (G,/\\A,/\\B,/^\\C/\\D)G, | A,>A,A,D | CG,A,A, | G,3 |]
z | zG,F,E, | D,E,/\\F,/G,D, | E,/\\F,/G,F,E, | D,>D,D,B,, | C,E,D,D, | G,,3 |]
`;

describe('psalm & tune parsers', () => {
  it('parses a sample psalm and computes dynamic marks', () => {
    const data = parsePsalmData(SAMPLE_PSALM);
    expect(data.subtitle).toBe('A Psalm of David.');
    expect(data.endtitle).toBe('');
    expect(data.metre).toBe('CM');
    expect(data.fromVerses).toEqual(['1', '1b', '3', '3b', '5', '6']);
    expect(data.toVerses).toEqual(['1a', '2', '3a', '4', '5', '6']);
    expect(data.stanzas).toHaveLength(2);
    expect(data.stanzas[0]).toHaveLength(4);
    expect(data.stanzas[1]).toHaveLength(4);
    expect(data.stanzas[0]![0]).toBe('{1}{d|m}That man hath per<->fect bless<->ed<->ness,');
    expect(getLastDynamicMark(data, 0)).toBeNull();
    expect(getLastDynamicMark(data, 1)).toBe('m');
    expect(getLastDynamicMark(data, 2)).toBe('m');
  });

  it('computes calcLastDynamicMark directly', () => {
    const stanzas = [
      ['{1}{d|p}First line', 'Second line'],
      ['{2}{d:f}Third line', 'Fourth line'],
      ['Fifth line', 'Sixth line'],
    ];
    expect(calcLastDynamicMark(stanzas.slice(0, 0))).toBeNull();
    expect(calcLastDynamicMark(stanzas.slice(0, 1))).toBe('p');
    expect(calcLastDynamicMark(stanzas.slice(0, 2))).toBe('f');
    expect(calcLastDynamicMark(stanzas.slice(0, 3))).toBe('f');
  });

  it('parses sample tune with shared and per-voice words', () => {
    const data = parseTuneData(SAMPLE_TUNE);
    expect(data.title).toBe('Abbey <FCC>');
    expect(data.composer).toBe('');
    expect(data.origin).toBe('Scottish Psalter, 1615');
    expect(tuneMetreEquals(data.metre, singleTuneMetre('CM'))).toBe(true);
    expect(data.abcHeader).toContain('M:4/4');
    expect(data.abcHeader).toContain('K:Gmaj');
    expect(data.systems).toHaveLength(2);
    expect(data.systems[0]!.words).toEqual({ kind: 'all', words: '12' });
    expect(getWordsForVoice(data.systems[0]!.words, 's')).toBe('12');
    expect(data.systems[1]!.words).toEqual({ kind: 'all', words: '34' });

    const voiceData = parseTuneData(SAMPLE_TUNE_VOICES);
    expect(voiceData.systems).toHaveLength(2);
    expect(getWordsForVoice(voiceData.systems[1]!.words, 's')).toBe('34');
    expect(getWordsForVoice(voiceData.systems[1]!.words, 'a')).toBe('344');
    expect(getWordsForVoice(voiceData.systems[1]!.words, 't')).toBe('344');
    expect(getWordsForVoice(voiceData.systems[1]!.words, 'b')).toBe('344');
  });

  it('parses optional endtitle header', () => {
    const raw = `subtitle: A Psalm for Solomon.
endtitle: The prayers of David the son of Jesse are ended.
metre: CM
from_verses: 1
to_verses: 1

---

{1}Line one
`;
    const data = parsePsalmData(raw);
    expect(data.subtitle).toBe('A Psalm for Solomon.');
    expect(data.endtitle).toBe('The prayers of David the son of Jesse are ended.');
  });

  it('throws typed errors on malformed psalm/tune inputs', () => {
    expect(() => parsePsalmData('metre: CM\n')).toThrow(PsalmDataError);
    expect(() => parsePsalmData('metre: CM\nfrom_verses: 1\n---\nline')).toThrow(PsalmDataError);
    expect(() => parseTuneData('title: X\nmetre: CM\n')).toThrow(TuneDataError);
    expect(() =>
      parseTuneData('title: X\nmetre: CM\n---\nK:C\n---\nwords: 1\nA\nB\n'),
    ).toThrow(TuneDataError);
  });
});

const CORPUS_DIR =
  process.env.PSALTER_DATA_DIR ?? '/home/jonathan/corework/rust/crates/core/data';
const hasCorpus =
  existsSync(join(CORPUS_DIR, 'psalms')) && existsSync(join(CORPUS_DIR, 'tunes'));

describe.skipIf(!hasCorpus)('full psalm & tune corpus parity', () => {
  it('parses Psalm 119 with all 22 parts and 132 stanzas', () => {
    const raw = readFileSync(join(CORPUS_DIR, 'psalms', '119.psalm'), 'utf-8');
    const data = parsePsalmData(raw);
    expect(data.parts).toHaveLength(22);
    expect(data.parts[0]).toEqual({ name: 'Aleph:  The 1st Part', stanza: 0 });
    expect(data.parts[1]).toEqual({ name: 'Beth:  The 2nd Part', stanza: 6 });
    expect(data.parts[21]).toEqual({ name: 'Tau:  The 22nd Part', stanza: 126 });
    expect(data.stanzas).toHaveLength(132);
  });

  it('loads Psalm 23 and abbeyfcc', async () => {
    const p23 = parsePsalmName('23');
    const d1 = await loadPsalm(p23);
    expect(d1.metre).toBe('CM');
    expect(d1.stanzas).toHaveLength(5);

    const abbey = getTuneSlug(parseTuneAliasSlug('abbeyfcc'));
    const t1 = await loadTune(abbey);
    expect(t1.title).toBe('Abbey <FCC>');
    expect(tuneMetreEquals(t1.metre, singleTuneMetre('CM'))).toBe(true);
    expect(t1.systems).toHaveLength(2);
  });

  it('parses all 163 .psalm files and matches metadata', () => {
    for (const name of PSALM_NAMES) {
      const content = readFileSync(join(CORPUS_DIR, 'psalms', `${name}.psalm`), 'utf-8');
      const data = parsePsalmData(content);
      const info = getPsalmInfo(name);
      expect(data.metre, `metre mismatch in ${name}`).toBe(info.metre);
      expect(data.fromVerses.length, `fromVerses count in ${name}`).toBe(info.fromVerses.length);
      expect(data.toVerses.length, `toVerses count in ${name}`).toBe(info.toVerses.length);
      expect(data.stanzas.length, `stanzas count in ${name}`).toBe(info.toVerses.length);
    }
  });

  it('parses all 456 canonical .tune files and matches metadata', () => {
    const tested = new Set<string>();
    for (const alias of TUNE_LIST) {
      const slug = getTuneSlug(alias);
      if (tested.has(slug)) {
        continue;
      }
      tested.add(slug);

      const content = readFileSync(join(CORPUS_DIR, 'tunes', `${slug}.tune`), 'utf-8');
      const data = parseTuneData(content);
      const info = getTuneInfo(slug);

      const title = data.title.trim();
      const infoName = info.name.trim();
      const baseName = infoName.split(/[<()]/)[0]!.trim();
      const titleClean = title.replace(/\s+/g, '');
      const infoClean = infoName.replace(/\s+/g, '');
      expect(
        title === infoName ||
          titleClean === infoClean ||
          title.includes(baseName) ||
          titleClean.includes(infoClean) ||
          title.split('|').some((part) => part.trim().startsWith(baseName)),
        `title mismatch in ${slug}: data.title=${JSON.stringify(data.title)}, info.name=${JSON.stringify(info.name)}`,
      ).toBe(true);
      expect(tuneMetreEquals(data.metre, info.metre), `metre mismatch in ${slug}`).toBe(true);
      expect(data.composer, `composer mismatch in ${slug}`).toBe(info.composer);
      expect(data.origin, `origin mismatch in ${slug}`).toBe(info.origin);
      expect(data.systems.length, `systems empty in ${slug}`).toBeGreaterThan(0);
    }
    expect(tested.size).toBe(456);
  });
});
