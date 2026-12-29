import { describe, expect, it } from 'vitest';
import { createConcretePortion, fullPsalmConcretePortion } from '../src/portion/index.js';
import { parsePsalmName } from '../src/psalm/index.js';
import {
  getPortionRecommendations,
  getPsalmRecommendations,
  getTuneRecommendations,
} from '../src/recommendations/index.js';
import { getTuneSlug, parseTuneAliasSlug } from '../src/tune/index.js';

describe('recommendations', () => {
  it('returns tune recommendations for Psalm 23', () => {
    const p23 = parsePsalmName('23');
    const recs = getTuneRecommendations(p23);
    expect(recs.length).toBeGreaterThan(0);

    const slugs = recs.map((r) => r.tune);
    expect(slugs).toContain('crimondfcc');
    expect(slugs).toContain('wiltshire');
    expect(slugs).toContain('torwood');

    for (const r of recs) {
      expect(r.portion).toBeNull();
    }
  });

  it('returns portion-scoped tune recommendations for Psalm 102a', () => {
    const p102a = parsePsalmName('102a');
    const recs = getTuneRecommendations(p102a);
    expect(recs.length).toBeGreaterThan(0);

    const burford = recs.find((r) => r.tune === 'burford');
    expect(burford).toBeDefined();
    expect(burford!.portion).not.toBeNull();
    expect(burford!.portion!.psalm).toBe('102a');
    expect(burford!.portion!.stanzaRange).toEqual({ start: 0, end: 10 });
  });

  it('returns psalm recommendations for abbeyfcc', () => {
    const abbey = getTuneSlug(parseTuneAliasSlug('abbeyfcc'));
    const recs = getPsalmRecommendations(abbey);
    expect(recs.length).toBeGreaterThan(0);

    const names = recs.map((r) => r.psalm);
    expect(names).toContain('4');
    expect(names).toContain('9');
    expect(names).toContain('82');
    expect(names).toContain('118');
    expect(names).toContain('126');

    expect(recs.find((r) => r.psalm === '4')?.portion).toBeNull();
    expect(recs.find((r) => r.psalm === '9')?.portion).not.toBeNull();
  });

  it('partitions portion recommendations for full Psalm 23', () => {
    const p23 = parsePsalmName('23');
    const { entire, overlap } = getPortionRecommendations(fullPsalmConcretePortion(p23));
    expect(entire.length).toBeGreaterThan(0);
    expect(overlap).toHaveLength(0);
    expect(entire.some((r) => r.tune === 'crimondfcc')).toBe(true);
  });

  it('partitions portion recommendations for subrange 102a 0..10', () => {
    const p102a = parsePsalmName('102a');
    const { entire, overlap } = getPortionRecommendations(createConcretePortion(p102a, 0, 10));

    expect(entire.some((r) => r.tune === 'burford')).toBe(true);
    expect(overlap.some((r) => r.tune === 'martyrsfcc')).toBe(true);
    expect(entire.some((r) => r.tune === 'belmontirish')).toBe(false);
    expect(overlap.some((r) => r.tune === 'belmontirish')).toBe(false);
  });

  it('excludes earlier disjoint recommendations for 102a 10..20', () => {
    const p102a = parsePsalmName('102a');
    const { entire, overlap } = getPortionRecommendations(createConcretePortion(p102a, 10, 20));
    expect(entire.some((r) => r.tune === 'burford')).toBe(false);
    expect(overlap.some((r) => r.tune === 'burford')).toBe(false);
  });

  it('expands recommendations to all <...> variations of a recommended tune', () => {
    const p23 = parsePsalmName('23');
    const p23Slugs = getTuneRecommendations(p23).map((r) => r.tune);
    expect(p23Slugs).toContain('crimondfcc');
    expect(p23Slugs).toContain('crimondirish');

    const abbeyFcc = getTuneSlug(parseTuneAliasSlug('abbeyfcc'));
    const abbeyIrish = getTuneSlug(parseTuneAliasSlug('abbeyirish'));
    const abbeyFccPsalms = getPsalmRecommendations(abbeyFcc).map((r) => r.psalm);
    const abbeyIrishPsalms = getPsalmRecommendations(abbeyIrish).map((r) => r.psalm);
    for (const psalm of ['9', '82', '118', '60', '108', '119']) {
      expect(abbeyFccPsalms).toContain(psalm);
      expect(abbeyIrishPsalms).toContain(psalm);
    }
    expect(getPsalmRecommendations(abbeyFcc)).toEqual(getPsalmRecommendations(abbeyIrish));

    const wigtonIrish = getTuneSlug(parseTuneAliasSlug('wigtonirish'));
    const wigtownFcc = getTuneSlug(parseTuneAliasSlug('wigtownfcc'));
    expect(getPsalmRecommendations(wigtonIrish).map((r) => r.psalm)).toContain('32');
    expect(getPsalmRecommendations(wigtonIrish).map((r) => r.psalm)).toContain('49');
    expect(getPsalmRecommendations(wigtownFcc).map((r) => r.psalm)).toContain('32');
    expect(getPsalmRecommendations(wigtownFcc).map((r) => r.psalm)).toContain('49');

    const howard = getTuneSlug(parseTuneAliasSlug('howard'));
    const howardAmerican = getTuneSlug(parseTuneAliasSlug('howardamerican'));
    expect(getPsalmRecommendations(howard)).not.toEqual(getPsalmRecommendations(howardAmerican));
  });

  it('groups tune variations adjacently and merges overlapping recommendations', () => {
    const p5 = getTuneRecommendations(parsePsalmName('5'));
    const moraviaFccIdx = p5.findIndex((r) => r.tune === 'moraviafcc');
    const moraviaIrishIdx = p5.findIndex((r) => r.tune === 'moraviairish');
    expect(moraviaFccIdx).toBeGreaterThanOrEqual(0);
    expect(moraviaIrishIdx).toBeGreaterThanOrEqual(0);
    expect(Math.abs(moraviaFccIdx - moraviaIrishIdx)).toBe(1);
    expect(p5.filter((r) => r.tune === 'moraviafcc')).toHaveLength(1);
    expect(p5.filter((r) => r.tune === 'moraviairish')).toHaveLength(1);
    expect(p5[moraviaFccIdx]!.portion).toBeNull();
    expect(p5[moraviaIrishIdx]!.portion).toBeNull();

    const p102a = getTuneRecommendations(parsePsalmName('102a'));
    const stLFccIdx = p102a.findIndex((r) => r.tune === 'stlawrencefcc');
    const stLIrishIdx = p102a.findIndex((r) => r.tune === 'stlawrenceirish');
    expect(stLFccIdx).toBeGreaterThanOrEqual(0);
    expect(stLIrishIdx).toBeGreaterThanOrEqual(0);
    expect(Math.abs(stLFccIdx - stLIrishIdx)).toBe(1);
    expect(p102a.filter((r) => r.tune === 'stlawrencefcc')).toHaveLength(1);
    expect(p102a.filter((r) => r.tune === 'stlawrenceirish')).toHaveLength(1);
    expect(p102a[stLFccIdx]!.portion?.stanzaRange).toEqual({ start: 9, end: 20 });
    expect(p102a[stLIrishIdx]!.portion?.stanzaRange).toEqual({ start: 9, end: 20 });
  });
});
