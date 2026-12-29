import { describe, expect, it } from 'vitest';
import { formatTuneMetre } from '../src/metre/index.js';
import {
  getTuneInfo,
  getTuneMetre,
  getTuneSlug,
  isTuneAliasSlug,
  isTuneSlug,
  parseTuneAliasSlug,
  resolveTuneName,
  slugifyTuneName,
  TUNE_LIST,
  TUNE_SLUGS,
  TuneAliasSlugError,
} from '../src/tune/index.js';

describe('tune', () => {
  it('slugifies tune names with NFKD normalization', () => {
    expect(slugifyTuneName('Abbey <Irish>')).toBe('abbeyirish');
    expect(slugifyTuneName('Abbey Irish')).toBe('abbeyirish');
    expect(slugifyTuneName('The Old 100th')).toBe('theold100th');
    expect(slugifyTuneName('Gräfenberg <FCC>')).toBe('grafenbergfcc');
    expect(slugifyTuneName('Belmont #2')).toBe('belmont2');
  });

  it('resolves through slugify -> alias -> canonical -> info pipeline', () => {
    const rawName = "Angels' Song (1st form)";
    const slugString = slugifyTuneName(rawName);
    expect(slugString).toBe('angelssong1stform');

    const aliasSlug = parseTuneAliasSlug(slugString);
    expect(aliasSlug).toBe('angelssong1stform');

    const canonicalSlug = getTuneSlug(aliasSlug);
    expect(canonicalSlug).toBe('angelssongstraight');
    expect(resolveTuneName(rawName)).toBe('angelssongstraight');

    const info = getTuneInfo(canonicalSlug);
    expect(info.slug).toBe('angelssongstraight');
    expect(formatTuneMetre(info.metre)).toBe('LM');
    expect(formatTuneMetre(getTuneMetre(canonicalSlug))).toBe('LM');
  });

  it('validates unknown aliases and canonical list invariants', () => {
    expect(isTuneAliasSlug('notatune')).toBe(false);
    expect(isTuneSlug('notatune')).toBe(false);
    expect(() => parseTuneAliasSlug('notatune')).toThrow(TuneAliasSlugError);

    expect(TUNE_SLUGS).toHaveLength(457);
    expect(new Set(TUNE_SLUGS).size).toBe(457);

    // TUNE_LIST must be sorted lexicographically
    for (let i = 1; i < TUNE_LIST.length; i++) {
      expect(TUNE_LIST[i - 1]! <= TUNE_LIST[i]!).toBe(true);
    }

    // Every alias resolves to a valid canonical slug whose info exists
    for (const alias of TUNE_LIST) {
      const slug = getTuneSlug(alias);
      expect(isTuneSlug(slug)).toBe(true);
      expect(getTuneInfo(slug).slug).toBe(slug);
    }
  });
});
