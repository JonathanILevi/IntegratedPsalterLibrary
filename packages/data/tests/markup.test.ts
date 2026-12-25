import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARSER_SETTINGS,
  isPsalmTag,
  parseLine,
  parseLineStructured,
  psalmNodesToPlainText,
  psalmNodeToPlainText,
  tokenizePsalmLine,
} from '../src/markup/index.js';

describe('markup tokenizer', () => {
  it('tokenizes verse and dynamic tags with hyphens', () => {
    const line = '{1}{d|m}That man hath per<->fect bless<->ed<->ness,';
    const tokens = Array.from(tokenizePsalmLine(line));
    expect(tokens).toEqual([
      { kind: 'openTag', tagType: { kind: 'verse' } },
      { kind: 'text', value: '1' },
      { kind: 'closeTag' },
      { kind: 'openTag', tagType: { kind: 'dynamic' } },
      { kind: 'text', value: 'm' },
      { kind: 'closeTag' },
      { kind: 'text', value: 'That man hath per' },
      { kind: 'mark', markType: { kind: 'hyphen' } },
      { kind: 'text', value: 'fect bless' },
      { kind: 'mark', markType: { kind: 'hyphen' } },
      { kind: 'text', value: 'ed' },
      { kind: 'mark', markType: { kind: 'hyphen' } },
      { kind: 'text', value: 'ness,' },
    ]);
  });

  it('tokenizes marks and pronunciation tags', () => {
    const line = 'who walk<->eth not a<->stray{m|_}';
    const tokens = Array.from(tokenizePsalmLine(line));
    expect(tokens).toEqual([
      { kind: 'text', value: 'who walk' },
      { kind: 'mark', markType: { kind: 'hyphen' } },
      { kind: 'text', value: 'eth not a' },
      { kind: 'mark', markType: { kind: 'hyphen' } },
      { kind: 'text', value: 'stray' },
      { kind: 'openTag', tagType: { kind: 'pronoMark' } },
      { kind: 'text', value: '_' },
      { kind: 'closeTag' },
    ]);
  });

  it('tokenizes em-dash mark', () => {
    const line = 'Sal<->va<-->tion';
    const tokens = Array.from(tokenizePsalmLine(line));
    expect(tokens).toEqual([
      { kind: 'text', value: 'Sal' },
      { kind: 'mark', markType: { kind: 'hyphen' } },
      { kind: 'text', value: 'va' },
      { kind: 'mark', markType: { kind: 'emDash' } },
      { kind: 'text', value: 'tion' },
    ]);
  });

  it('treats malformed <...> as plain text', () => {
    const tokens = Array.from(tokenizePsalmLine('a <bad> b <unclosed'));
    expect(tokens.filter((t) => t.kind === 'mark')).toHaveLength(0);
    expect(
      tokens
        .filter((t) => t.kind === 'text')
        .map((t) => t.value)
        .join(''),
    ).toBe('a <bad> b <unclosed');
  });
});

describe('markup parser', () => {
  it('parses simple structured line', () => {
    const line = '{1}{d|m}That man hath per<->fect bless<->ed<->ness,';
    const parsed = parseLineStructured(line, DEFAULT_PARSER_SETTINGS);

    expect(parsed.headVerse).not.toBeNull();
    expect(psalmNodeToPlainText(parsed.headVerse!)).toBe('1');
    expect(parsed.headDynamic).not.toBeNull();
    expect(psalmNodeToPlainText(parsed.headDynamic!)).toBe('m');
    expect(psalmNodesToPlainText(parsed.body)).toBe('That man hath perfect blessedness,');
  });

  it("parses Lord's name and prono marks", () => {
    const line = "Up<->on {L|God}'s law, and med<->i<->tates{m|_}";
    const parsed = parseLine(line, DEFAULT_PARSER_SETTINGS);
    expect(psalmNodesToPlainText(parsed)).toBe("Upon God's law, and meditates");

    const parsedProno = parseLine(line, {
      ...DEFAULT_PARSER_SETTINGS,
      showPronoMarks: true,
    });
    expect(parsedProno.some((n) => isPsalmTag(n, { kind: 'pronoMark' }))).toBe(true);
  });

  it('handles em-dash marks according to settings', () => {
    const line = 'med<->i<->ta<-->tion;';
    const parsedDefault = parseLine(line, DEFAULT_PARSER_SETTINGS);
    expect(psalmNodesToPlainText(parsedDefault)).toBe('meditation;');

    const parsedProno = parseLine(line, {
      ...DEFAULT_PARSER_SETTINGS,
      showPronoMarks: true,
    });
    expect(psalmNodesToPlainText(parsedProno)).toBe('medita—tion;');

    const parsedStaff = parseLine(line, {
      ...DEFAULT_PARSER_SETTINGS,
      showStaffOnly: true,
    });
    expect(psalmNodesToPlainText(parsedStaff)).toBe('medita—tion;');
  });

  it('parses added dynamic {D|mf}', () => {
    const line = "{1}{D|mf}The LORD's my shepherd";
    const parsed = parseLineStructured(line, DEFAULT_PARSER_SETTINGS);
    expect(parsed.headVerse).not.toBeNull();
    expect(psalmNodeToPlainText(parsed.headVerse!)).toBe('1');
    expect(parsed.headDynamic).not.toBeNull();
    expect(isPsalmTag(parsed.headDynamic!, { kind: 'addedDynamic' })).toBe(true);
    expect(psalmNodeToPlainText(parsed.headDynamic!)).toBe('mf');
  });

  it('skips nested disabled tags and ignores stray closing braces', () => {
    const line = 'A{i|skip {L|nested} here}B}C';
    const parsed = parseLine(line, DEFAULT_PARSER_SETTINGS);
    expect(psalmNodesToPlainText(parsed)).toBe('ABC');
  });
});
