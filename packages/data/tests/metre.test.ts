import { describe, expect, it } from 'vitest';
import {
  ALL_METRES,
  createTuneMetre,
  doubleTuneMetre,
  formatTuneMetre,
  isMetre,
  isNumericMetre,
  MetreParseError,
  parseMetre,
  parseTuneMetre,
  singleTuneMetre,
  tuneMetreEquals,
  TuneMetreParseError,
} from '../src/metre/index.js';

describe('metre', () => {
  it('parses and formats all canonical metres', () => {
    for (const m of ALL_METRES) {
      expect(isMetre(m)).toBe(true);
      expect(parseMetre(m)).toBe(m);
    }
    expect(parseMetre('CM')).toBe('CM');
    expect(parseMetre('LM')).toBe('LM');
    expect(parseMetre('SM')).toBe('SM');
    expect(parseMetre('10 10 10 10 10')).toBe('10 10 10 10 10');
    expect(parseMetre('66 66')).toBe('66 66');
    expect(parseMetre('66 66 88')).toBe('66 66 88');

    expect(isNumericMetre('CM')).toBe(false);
    expect(isNumericMetre('LM')).toBe(false);
    expect(isNumericMetre('SM')).toBe(false);
    expect(isNumericMetre('66 66')).toBe(true);
    expect(isNumericMetre('66 66 88')).toBe(true);
    expect(isNumericMetre('10 10 10 10 10')).toBe(true);

    expect(isMetre('INVALID')).toBe(false);
    expect(() => parseMetre('INVALID')).toThrow(MetreParseError);
  });

  it('formats letter-based TuneMetre values', () => {
    expect(formatTuneMetre(singleTuneMetre('CM'))).toBe('CM');
    expect(formatTuneMetre(doubleTuneMetre('CM'))).toBe('CMD');
    expect(formatTuneMetre(createTuneMetre('CM', 'OffsetDouble'))).toBe('CMO');
    expect(formatTuneMetre(createTuneMetre('CM', 'Single', true))).toBe('CMR');
    expect(formatTuneMetre(createTuneMetre('CM', 'Double', true))).toBe('CMDR');
    expect(formatTuneMetre(createTuneMetre('CM', 'OffsetDouble', true, true))).toBe('CMOR*');
    expect(formatTuneMetre(createTuneMetre('CM', 'Single', false, true))).toBe('CM*');
  });

  it('formats numeric TuneMetre values', () => {
    expect(formatTuneMetre(singleTuneMetre('66 66'))).toBe('66 66');
    expect(formatTuneMetre(doubleTuneMetre('66 66'))).toBe('66 66 D');
    expect(formatTuneMetre(createTuneMetre('66 66 88', 'Single', true))).toBe('66 66 88 R');
    expect(formatTuneMetre(createTuneMetre('66 66 88', 'Double', true, true))).toBe('66 66 88 DR*');
    expect(formatTuneMetre(createTuneMetre('10 10 10 10 10', 'Single', false, true))).toBe('10 10 10 10 10 *');
  });

  it('formats and parses feminine endings (87 87)', () => {
    expect(formatTuneMetre(createTuneMetre('CM', 'Single', false, false, true))).toBe('87 87');
    expect(formatTuneMetre(createTuneMetre('CM', 'Double', false, false, true))).toBe('87 87 D');
    expect(formatTuneMetre(createTuneMetre('CM', 'Single', true, false, true))).toBe('87 87 R');
    expect(formatTuneMetre(createTuneMetre('CM', 'Double', true, false, true))).toBe('87 87 DR');
    expect(formatTuneMetre(createTuneMetre('CM', 'Double', true, true, true))).toBe('87 87 DR*');
    expect(formatTuneMetre(createTuneMetre('CM', 'Single', false, true, true))).toBe('87 87 *');

    const parsed = parseTuneMetre('87 87');
    expect(parsed).toEqual({
      metre: 'CM',
      doubleType: 'Single',
      repeat: false,
      antiphonal: false,
      feminineEndings: true,
    });

    const parsedD = parseTuneMetre('87 87 D');
    expect(parsedD.metre).toBe('CM');
    expect(parsedD.feminineEndings).toBe(true);
    expect(parsedD.doubleType).toBe('Double');
  });

  it('round-trips all 20 TuneMetre combinations', () => {
    const cases = [
      createTuneMetre('CM', 'Single', false, false, false),
      createTuneMetre('CM', 'Double', false, false, false),
      createTuneMetre('CM', 'OffsetDouble', false, false, false),
      createTuneMetre('CM', 'Single', true, false, false),
      createTuneMetre('CM', 'Double', true, false, false),
      createTuneMetre('CM', 'OffsetDouble', true, false, false),
      createTuneMetre('CM', 'Single', false, true, false),
      createTuneMetre('CM', 'Double', false, true, false),
      createTuneMetre('CM', 'Double', true, true, false),
      createTuneMetre('CM', 'Single', false, false, true),
      createTuneMetre('CM', 'Double', false, false, true),
      createTuneMetre('CM', 'Single', true, false, true),
      createTuneMetre('CM', 'Double', true, true, true),
      createTuneMetre('LM', 'Single', false, false, false),
      createTuneMetre('SM', 'Double', true, false, false),
      createTuneMetre('66 66', 'Single', false, false, false),
      createTuneMetre('66 66', 'Double', false, false, false),
      createTuneMetre('66 66', 'Single', true, false, false),
      createTuneMetre('66 66 88', 'Double', true, true, false),
      createTuneMetre('10 10 10 10 10', 'Single', false, true, false),
    ];

    for (const tm of cases) {
      const s = formatTuneMetre(tm);
      const parsed = parseTuneMetre(s);
      expect(tuneMetreEquals(parsed, tm), `mismatch on ${s}`).toBe(true);
    }
  });

  it('throws typed TuneMetreParseError on invalid input', () => {
    try {
      parseTuneMetre('   ');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TuneMetreParseError);
      expect((err as TuneMetreParseError).code).toBe('EMPTY');
    }

    try {
      parseTuneMetre('XYZ');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(TuneMetreParseError);
      expect((err as TuneMetreParseError).code).toBe('INVALID_METRE');
    }
  });
});
