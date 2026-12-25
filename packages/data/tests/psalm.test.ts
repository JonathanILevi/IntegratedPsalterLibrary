import { describe, expect, it } from 'vitest';
import {
  getPsalmInfo,
  getPsalmNumber,
  getPsalmVersion,
  isPsalmName,
  isPsalmPart,
  parsePsalmName,
  parsePsalmPart,
  PSALM_119_PARTS,
  PSALM_NAMES,
  psalmNeedsVersion,
  PsalmNameError,
  PsalmPartError,
  psalmVersionFromMetre,
  psalmVersionMetres,
  psalmVersionSuffix,
  verseFromValid,
  versesValid,
  verseToValid,
} from '../src/psalm/index.js';

describe('psalm', () => {
  it('validates PsalmName and retrieves PsalmInfo', () => {
    const p23 = parsePsalmName('23');
    expect(p23).toBe('23');
    expect(getPsalmInfo(p23).metre).toBe('CM');
    expect(getPsalmNumber(p23)).toBe(23);
    expect(getPsalmVersion(p23)).toBeNull();

    expect(isPsalmName('999')).toBe(false);
    expect(() => parsePsalmName('999')).toThrow(PsalmNameError);
    expect(() => parsePsalmName('')).toThrow(PsalmNameError);
  });

  it('validates PsalmPart 1..=22', () => {
    expect(parsePsalmPart(1)).toBe(1);
    expect(parsePsalmPart(22)).toBe(22);
    expect(isPsalmPart(0)).toBe(false);
    expect(isPsalmPart(23)).toBe(false);
    expect(isPsalmPart(1.5)).toBe(false);
    expect(() => parsePsalmPart(0)).toThrow(PsalmPartError);
    expect(() => parsePsalmPart(23)).toThrow(PsalmPartError);
  });

  it('handles versioned psalms and metres', () => {
    const p100a = parsePsalmName('100a');
    expect(getPsalmNumber(p100a)).toBe(100);
    expect(getPsalmVersion(p100a)).toBe('First');
    expect(psalmVersionSuffix('First')).toBe('a');

    const p102b = parsePsalmName('102b');
    expect(getPsalmNumber(p102b)).toBe(102);
    expect(getPsalmVersion(p102b)).toBe('Second');
    expect(psalmVersionSuffix('Second')).toBe('b');

    expect(psalmNeedsVersion('100')).toBe(true);
    expect(psalmNeedsVersion('23')).toBe(false);
    expect(psalmVersionMetres('23')).toBeNull();

    const m100 = psalmVersionMetres('100');
    expect(m100).not.toBeNull();
    expect(psalmVersionFromMetre('100', m100![0])).toBe('First');
    expect(psalmVersionFromMetre('100', m100![1])).toBe('Second');
    expect(psalmVersionFromMetre('100', '66 66')).toBeNull();
  });

  it('validates invariants across all 163 PSALM_NAMES and PSALM_119_PARTS', () => {
    expect(PSALM_NAMES).toHaveLength(163);
    expect(PSALM_119_PARTS).toHaveLength(22);
    expect(PSALM_119_PARTS[0]).toEqual({ name: 'Aleph:  The 1st Part', stanza: 0 });
    expect(PSALM_119_PARTS[21]).toEqual({ name: 'Tau:  The 22nd Part', stanza: 126 });

    for (const p of PSALM_NAMES) {
      const n = getPsalmNumber(p);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(150);
      if (p.endsWith('a')) {
        expect(getPsalmVersion(p)).toBe('First');
      } else if (p.endsWith('b')) {
        expect(getPsalmVersion(p)).toBe('Second');
      } else {
        expect(getPsalmVersion(p)).toBeNull();
      }
      const info = getPsalmInfo(p);
      expect(info.fromVerses.length).toBe(info.toVerses.length);
      expect(info.fromVerses.length).toBeGreaterThan(0);
    }
  });

  it('validates verse boundaries', () => {
    const p23 = parsePsalmName('23');
    expect(verseFromValid('1', p23)).toBe(true);
    expect(verseFromValid('99', p23)).toBe(false);
    expect(verseToValid('6', p23)).toBe(true);
    expect(verseToValid('99', p23)).toBe(false);
    expect(versesValid('1', '6', p23)).toBe(true);
    expect(versesValid('1', '99', p23)).toBe(false);
  });
});
