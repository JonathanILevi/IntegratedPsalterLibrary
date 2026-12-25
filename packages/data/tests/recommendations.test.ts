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
});
