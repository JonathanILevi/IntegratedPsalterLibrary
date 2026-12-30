import { describe, expect, it } from 'vitest';
import { tokenize } from '../src/cst/index.js';

describe('selection lexer', () => {
  it('tokenizes Psalm 23:1-4; Belmont losslessly', () => {
    const input = 'Psalm 23:1-4; Belmont';
    const tokens = tokenize(input);

    expect(tokens).toHaveLength(10);
    expect(tokens[0]!.kind).toEqual({ kind: 'keyword', keyword: 'Psalm' });
    expect(tokens[0]!.text).toBe('Psalm');
    expect(tokens[1]!.kind).toEqual({ kind: 'whitespace' });
    expect(tokens[2]!.kind).toEqual({ kind: 'number', num: 23, suffix: null });
    expect(tokens[3]!.kind).toEqual({ kind: 'punctuation' });
    expect(tokens[3]!.text).toBe(':');
    expect(tokens[4]!.kind).toEqual({ kind: 'number', num: 1, suffix: null });
    expect(tokens[5]!.kind).toEqual({ kind: 'punctuation' });
    expect(tokens[5]!.text).toBe('-');
    expect(tokens[6]!.kind).toEqual({ kind: 'number', num: 4, suffix: null });
    expect(tokens[7]!.kind).toEqual({ kind: 'punctuation' });
    expect(tokens[7]!.text).toBe(';');
    expect(tokens[8]!.kind).toEqual({ kind: 'whitespace' });
    expect(tokens[9]!.kind).toEqual({ kind: 'word' });
    expect(tokens[9]!.text).toBe('Belmont');

    expect(tokens.map((t) => t.text).join('')).toBe(input);
  });

  it('tokenizes part range p1-2', () => {
    const input = 'p1-2';
    const tokens = tokenize(input);

    expect(tokens).toHaveLength(3);
    expect(tokens[0]!.kind).toEqual({ kind: 'part', part: 1 });
    expect(tokens[0]!.text).toBe('p1');
    expect(tokens[1]!.kind).toEqual({ kind: 'punctuation' });
    expect(tokens[1]!.text).toBe('-');
    expect(tokens[2]!.kind).toEqual({ kind: 'number', num: 2, suffix: null });
    expect(tokens.map((t) => t.text).join('')).toBe(input);
  });

  it('tokenizes version and metre tokens', () => {
    const t1 = tokenize('version 1');
    expect(t1).toHaveLength(1);
    expect(t1[0]!.kind).toEqual({ kind: 'version', spec: { kind: 'number', value: 1 } });
    expect(t1[0]!.text).toBe('version 1');

    const tLm = tokenize('LM');
    expect(tLm).toHaveLength(1);
    expect(tLm[0]!.kind).toEqual({ kind: 'version', spec: { kind: 'metre', value: 'LM' } });
    expect(tLm[0]!.text).toBe('LM');

    const tPmVer = tokenize('PM version');
    expect(tPmVer).toHaveLength(1);
    expect(tPmVer[0]!.kind).toEqual({ kind: 'version', spec: { kind: 'metre', value: 'PM' } });
    expect(tPmVer[0]!.text).toBe('PM version');

    expect(tokenize('cm')[0]!.kind).toEqual({
      kind: 'version',
      spec: { kind: 'metre', value: 'CM' },
    });
    expect(tokenize('SM')[0]!.kind).toEqual({
      kind: 'version',
      spec: { kind: 'metre', value: 'SM' },
    });

    const tVerLm = tokenize('version LM');
    expect(tVerLm[0]!.kind).toEqual({ kind: 'version', spec: { kind: 'metre', value: 'LM' } });
    expect(tVerLm[0]!.text).toBe('version LM');
  });

  it('tokenizes named verses', () => {
    const input = 'begin-end';
    const tokens = tokenize(input);

    expect(tokens).toHaveLength(3);
    expect(tokens[0]!.kind).toEqual({ kind: 'namedVerse', named: 'Beginning' });
    expect(tokens[0]!.text).toBe('begin');
    expect(tokens[1]!.kind).toEqual({ kind: 'punctuation' });
    expect(tokens[1]!.text).toBe('-');
    expect(tokens[2]!.kind).toEqual({ kind: 'namedVerse', named: 'End' });
    expect(tokens[2]!.text).toBe('end');
    expect(tokens.map((t) => t.text).join('')).toBe(input);

    const allLower = tokenize('all');
    expect(allLower).toHaveLength(1);
    expect(allLower[0]!.kind).toEqual({ kind: 'namedVerse', named: 'All' });
    expect(allLower[0]!.text).toBe('all');

    const allUpper = tokenize('ALL');
    expect(allUpper).toHaveLength(1);
    expect(allUpper[0]!.kind).toEqual({ kind: 'namedVerse', named: 'All' });
    expect(allUpper[0]!.text).toBe('ALL');

    const walsall = tokenize('Walsall');
    expect(walsall).toHaveLength(1);
    expect(walsall[0]!.kind).toEqual({ kind: 'word' });
    expect(walsall[0]!.text).toBe('Walsall');

    const allSaints = tokenize('All Saints New');
    expect(allSaints).toHaveLength(5);
    expect(allSaints[0]!.kind).toEqual({ kind: 'namedVerse', named: 'All' });
    expect(allSaints[0]!.text).toBe('All');
    expect(allSaints[1]!.kind).toEqual({ kind: 'whitespace' });
    expect(allSaints[2]!.kind).toEqual({ kind: 'word' });
    expect(allSaints[2]!.text).toBe('Saints');
    expect(allSaints[3]!.kind).toEqual({ kind: 'whitespace' });
    expect(allSaints[4]!.kind).toEqual({ kind: 'word' });
    expect(allSaints[4]!.text).toBe('New');
  });

  it('tokenizes dot suffix and UTF-16 spans', () => {
    const input = '119˙';
    const tokens = tokenize(input);

    expect(tokens).toHaveLength(1);
    expect(tokens[0]!.kind).toEqual({ kind: 'number', num: 119, suffix: '˙' });
    expect(tokens[0]!.span).toEqual({ start: 0, end: input.length });
    expect(tokens[0]!.text).toBe('119˙');
    expect(tokens.map((t) => t.text).join('')).toBe(input);
  });
});
