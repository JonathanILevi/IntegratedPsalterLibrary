import { describe, expect, it } from 'vitest';
import {
  ConcretePortionError,
  concretePortionStanzaCount,
  createConcretePortion,
  createPsalmPortion,
  formatConcretePortion,
  formatPsalmPortion,
  fullPsalmConcretePortion,
  fullPsalmPortion,
  PsalmPortionError,
  resolvePortion,
  uncheckedConcretePortion,
  unresolvePortion,
} from '../src/portion/index.js';
import { parsePsalmName } from '../src/psalm/index.js';

describe('portion', () => {
  it('handles full psalm and verse ranges with round-trip conversion', () => {
    const p23 = parsePsalmName('23');

    const cpFull = fullPsalmConcretePortion(p23);
    expect(cpFull.stanzaRange).toEqual({ start: 0, end: 5 });
    expect(concretePortionStanzaCount(cpFull)).toBe(5);

    const ppFull = unresolvePortion(cpFull);
    expect(ppFull).toEqual(fullPsalmPortion(p23));
    expect(ppFull.fromVerse).toBe('1');
    expect(ppFull.toVerse).toBe('6');
    expect(resolvePortion(ppFull)).toEqual(cpFull);

    const pp = createPsalmPortion(p23, '1', '3');
    expect(pp.fromVerse).toBe('1');
    expect(pp.toVerse).toBe('3');
    const cp = resolvePortion(pp);
    expect(cp.stanzaRange).toEqual({ start: 0, end: 2 });
    expect(unresolvePortion(cp)).toEqual(pp);

    expect(formatPsalmPortion(pp)).toBe('23:1-3');
    expect(formatConcretePortion(cp)).toBe('23:0..2');
    expect(formatPsalmPortion(createPsalmPortion(p23, '3', '3'))).toBe('23:3');
  });

  it('rejects invalid verse boundaries and ranges', () => {
    const p23 = parsePsalmName('23');

    expect(() => createPsalmPortion(p23, '99', '3')).toThrow(PsalmPortionError);
    expect(() => createPsalmPortion(p23, '1', '99')).toThrow(PsalmPortionError);
    expect(() => createPsalmPortion(p23, '5', '2')).toThrow(PsalmPortionError);

    expect(createConcretePortion(p23, 0, 5).stanzaRange).toEqual({ start: 0, end: 5 });
    expect(() => createConcretePortion(p23, 0, 6)).toThrow(ConcretePortionError);
    expect(() => createConcretePortion(p23, 3, 2)).toThrow(ConcretePortionError);
    expect(() => createConcretePortion(p23, 2, 2)).toThrow(ConcretePortionError);

    expect(uncheckedConcretePortion(p23, 1, 3).stanzaRange).toEqual({ start: 1, end: 3 });
  });
});
