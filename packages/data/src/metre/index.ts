/** Canonical metre strings used in the Scottish Metrical Psalter. */
export type Metre =
  | 'CM'
  | 'LM'
  | 'SM'
  | '10 10 10 10 10'
  | '66 66'
  | '66 66 88';

/** All canonical metres in standard order. */
export const ALL_METRES: readonly Metre[] = [
  'CM',
  'LM',
  'SM',
  '10 10 10 10 10',
  '66 66',
  '66 66 88',
];

const METRE_SET: ReadonlySet<string> = new Set(ALL_METRES);

/** Error thrown when parsing an invalid metre string. */
export class MetreParseError extends Error {
  readonly input: string;

  constructor(input: string) {
    super(`unknown metre: "${input}"`);
    this.name = 'MetreParseError';
    this.input = input;
  }
}

/** Type guard checking whether a string is a valid canonical {@link Metre}. */
export function isMetre(value: string): value is Metre {
  return METRE_SET.has(value);
}

/** Parses a string into a {@link Metre}, throwing {@link MetreParseError} if unknown. */
export function parseMetre(value: string): Metre {
  if (isMetre(value)) {
    return value;
  }
  throw new MetreParseError(value);
}

/**
 * Returns `true` if the metre's textual representation is numeric.
 * Numeric metres take a space separator before tune alteration suffixes,
 * whereas letter-based metres append alteration suffixes directly.
 */
export function isNumericMetre(metre: Metre): boolean {
  return (
    metre === '10 10 10 10 10' ||
    metre === '66 66' ||
    metre === '66 66 88'
  );
}

/** Double classification of a tune metre: single, double, or offset double. */
export type MetreDoubleType = 'Single' | 'Double' | 'OffsetDouble';

/** Suffix string used when formatting a {@link MetreDoubleType}. */
export function metreDoubleTypeSuffix(doubleType: MetreDoubleType): '' | 'D' | 'O' {
  switch (doubleType) {
    case 'Single':
      return '';
    case 'Double':
      return 'D';
    case 'OffsetDouble':
      return 'O';
  }
}

export type TuneMetreParseErrorCode = 'EMPTY' | 'INVALID_METRE';

/** Error thrown when parsing an invalid tune metre string. */
export class TuneMetreParseError extends Error {
  readonly code: TuneMetreParseErrorCode;
  readonly input: string;

  constructor(code: TuneMetreParseErrorCode, input: string) {
    super(
      code === 'EMPTY'
        ? 'cannot parse empty tune metre'
        : `unknown tune metre base: "${input}"`,
    );
    this.name = 'TuneMetreParseError';
    this.code = code;
    this.input = input;
  }
}

/**
 * Complete metre configuration of a tune.
 * For Common Metre (`CM`), `feminineEndings = true` formats as `"87 87"`.
 */
export interface TuneMetre {
  readonly metre: Metre;
  readonly doubleType: MetreDoubleType;
  readonly repeat: boolean;
  readonly antiphonal: boolean;
  readonly feminineEndings: boolean;
}

/** Constructs a new {@link TuneMetre}. */
export function createTuneMetre(
  metre: Metre,
  doubleType: MetreDoubleType = 'Single',
  repeat = false,
  antiphonal = false,
  feminineEndings = false,
): TuneMetre {
  return { metre, doubleType, repeat, antiphonal, feminineEndings };
}

/** Creates a standard single {@link TuneMetre}. */
export function singleTuneMetre(metre: Metre): TuneMetre {
  return createTuneMetre(metre, 'Single', false, false, false);
}

/** Creates a double {@link TuneMetre}. */
export function doubleTuneMetre(metre: Metre): TuneMetre {
  return createTuneMetre(metre, 'Double', false, false, false);
}

/** Formats a {@link TuneMetre} into its canonical compact string (e.g. `"CMD"`, `"87 87 DR*"`). */
export function formatTuneMetre(tm: TuneMetre): string {
  const is8787 = tm.metre === 'CM' && tm.feminineEndings;
  const baseStr = is8787 ? '87 87' : tm.metre;
  const numeric = is8787 || isNumericMetre(tm.metre);

  const hasSuffix = tm.doubleType !== 'Single' || tm.repeat || tm.antiphonal;
  let out = baseStr;
  if (hasSuffix && numeric) {
    out += ' ';
  }
  out += metreDoubleTypeSuffix(tm.doubleType);
  if (tm.repeat) {
    out += 'R';
  }
  if (tm.antiphonal) {
    out += '*';
  }
  return out;
}

/** Parses a tune metre string into a {@link TuneMetre}, throwing {@link TuneMetreParseError} if invalid. */
export function parseTuneMetre(input: string): TuneMetre {
  let rem = input.trim();
  if (rem.length === 0) {
    throw new TuneMetreParseError('EMPTY', input);
  }

  let antiphonal = false;
  if (rem.endsWith('*')) {
    rem = rem.slice(0, -1);
    antiphonal = true;
  }

  let repeat = false;
  if (rem.endsWith('R')) {
    rem = rem.slice(0, -1);
    repeat = true;
  }

  let doubleType: MetreDoubleType = 'Single';
  if (rem.endsWith('D')) {
    rem = rem.slice(0, -1);
    doubleType = 'Double';
  } else if (rem.endsWith('O')) {
    rem = rem.slice(0, -1);
    doubleType = 'OffsetDouble';
  }

  const metreStr = rem.trimEnd();
  if (metreStr === '87 87') {
    return {
      metre: 'CM',
      doubleType,
      repeat,
      antiphonal,
      feminineEndings: true,
    };
  }

  if (!isMetre(metreStr)) {
    throw new TuneMetreParseError('INVALID_METRE', metreStr);
  }

  return {
    metre: metreStr,
    doubleType,
    repeat,
    antiphonal,
    feminineEndings: false,
  };
}

/** Structural equality check for two {@link TuneMetre} values. */
export function tuneMetreEquals(a: TuneMetre, b: TuneMetre): boolean {
  return (
    a.metre === b.metre &&
    a.doubleType === b.doubleType &&
    a.repeat === b.repeat &&
    a.antiphonal === b.antiphonal &&
    a.feminineEndings === b.feminineEndings
  );
}
