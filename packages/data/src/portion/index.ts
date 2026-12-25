import { getPsalmInfo, type PsalmInfo, type PsalmName } from '../psalm/index.js';

/** 0-indexed half-open stanza range `[start, end)`. */
export interface StanzaRange {
  readonly start: number;
  readonly end: number;
}

/** Verified concrete portion of a psalm with 0-indexed half-open stanza boundaries. */
export interface ConcretePortion {
  readonly psalm: PsalmName;
  readonly stanzaRange: StanzaRange;
}

/** Verified textual portion of a psalm represented by verse boundary strings. */
export interface PsalmPortion {
  readonly psalm: PsalmName;
  readonly fromVerse: string;
  readonly toVerse: string;
}

export type ConcretePortionErrorCode = 'EMPTY_STANZA_RANGE' | 'STANZA_OUT_OF_RANGE';

/** Error thrown when constructing an invalid {@link ConcretePortion}. */
export class ConcretePortionError extends Error {
  readonly code: ConcretePortionErrorCode;
  readonly start?: number;
  readonly end: number;
  readonly totalStanzas?: number;

  constructor(
    code: ConcretePortionErrorCode,
    details: { start?: number; end: number; totalStanzas?: number },
  ) {
    const message =
      code === 'EMPTY_STANZA_RANGE'
        ? `empty or inverted stanza range: ${details.start}..${details.end}`
        : `stanza range end ${details.end} exceeds psalm total stanzas ${details.totalStanzas}`;
    super(message);
    this.name = 'ConcretePortionError';
    this.code = code;
    this.start = details.start;
    this.end = details.end;
    this.totalStanzas = details.totalStanzas;
  }
}

export type PsalmPortionErrorCode =
  | 'INVALID_FROM_VERSE'
  | 'INVALID_TO_VERSE'
  | 'EMPTY_VERSE_RANGE';

/** Error thrown when constructing an invalid {@link PsalmPortion}. */
export class PsalmPortionError extends Error {
  readonly code: PsalmPortionErrorCode;
  readonly psalm: PsalmName;
  readonly verse?: string;
  readonly fromStanza?: number;
  readonly toStanza?: number;

  constructor(
    code: PsalmPortionErrorCode,
    details: {
      psalm: PsalmName;
      verse?: string;
      fromStanza?: number;
      toStanza?: number;
    },
  ) {
    let message: string;
    switch (code) {
      case 'INVALID_FROM_VERSE':
        message = `invalid starting verse "${details.verse}" for Psalm ${details.psalm}`;
        break;
      case 'INVALID_TO_VERSE':
        message = `invalid ending verse "${details.verse}" for Psalm ${details.psalm}`;
        break;
      case 'EMPTY_VERSE_RANGE':
        message = `invalid verse range for Psalm ${details.psalm}: stanza ${details.fromStanza} >= ${details.toStanza}`;
        break;
    }
    super(message);
    this.name = 'PsalmPortionError';
    this.code = code;
    this.psalm = details.psalm;
    this.verse = details.verse;
    this.fromStanza = details.fromStanza;
    this.toStanza = details.toStanza;
  }
}

/** Validates and constructs a {@link ConcretePortion}. */
export function createConcretePortion(
  psalm: PsalmName,
  start: number,
  end: number,
): ConcretePortion {
  if (start >= end || start < 0 || !Number.isInteger(start) || !Number.isInteger(end)) {
    throw new ConcretePortionError('EMPTY_STANZA_RANGE', { start, end });
  }
  const totalStanzas = getPsalmInfo(psalm).toVerses.length;
  if (end > totalStanzas) {
    throw new ConcretePortionError('STANZA_OUT_OF_RANGE', { end, totalStanzas });
  }
  return { psalm, stanzaRange: { start, end } };
}

/** Constructs a {@link ConcretePortion} without runtime bounds checking. */
export function uncheckedConcretePortion(
  psalm: PsalmName,
  start: number,
  end: number,
): ConcretePortion {
  return { psalm, stanzaRange: { start, end } };
}

/** Constructs a {@link ConcretePortion} covering the entire psalm. */
export function fullPsalmConcretePortion(psalm: PsalmName): ConcretePortion {
  const totalStanzas = getPsalmInfo(psalm).toVerses.length;
  return { psalm, stanzaRange: { start: 0, end: totalStanzas } };
}

/** Returns the number of stanzas covered by a {@link ConcretePortion}. */
export function concretePortionStanzaCount(portion: ConcretePortion): number {
  return portion.stanzaRange.end - portion.stanzaRange.start;
}

/** Returns the static {@link PsalmInfo} for a portion's psalm. */
export function portionPsalmInfo(portion: ConcretePortion | PsalmPortion): PsalmInfo {
  return getPsalmInfo(portion.psalm);
}

/** Converts a {@link ConcretePortion} back into its textual {@link PsalmPortion}. */
export function unresolvePortion(portion: ConcretePortion): PsalmPortion {
  const info = getPsalmInfo(portion.psalm);
  const fromVerse = info.fromVerses[portion.stanzaRange.start];
  const toVerse = info.toVerses[portion.stanzaRange.end - 1];
  if (fromVerse === undefined || toVerse === undefined) {
    throw new ConcretePortionError('STANZA_OUT_OF_RANGE', {
      end: portion.stanzaRange.end,
      totalStanzas: info.toVerses.length,
    });
  }
  return { psalm: portion.psalm, fromVerse, toVerse };
}

/** Formats a {@link ConcretePortion} as `"<psalm>:<start>..<end>"`. */
export function formatConcretePortion(portion: ConcretePortion): string {
  return `${portion.psalm}:${portion.stanzaRange.start}..${portion.stanzaRange.end}`;
}

/** Validates and constructs a {@link PsalmPortion} from verse boundary strings. */
export function createPsalmPortion(
  psalm: PsalmName,
  fromVerse: string,
  toVerse: string,
): PsalmPortion {
  const info = getPsalmInfo(psalm);
  const fromIdx = info.fromVerses.indexOf(fromVerse);
  if (fromIdx === -1) {
    throw new PsalmPortionError('INVALID_FROM_VERSE', { psalm, verse: fromVerse });
  }
  const toIdx = info.toVerses.indexOf(toVerse);
  if (toIdx === -1) {
    throw new PsalmPortionError('INVALID_TO_VERSE', { psalm, verse: toVerse });
  }
  const stanzaFrom = fromIdx;
  const stanzaTo = toIdx + 1;
  if (stanzaFrom >= stanzaTo) {
    throw new PsalmPortionError('EMPTY_VERSE_RANGE', {
      psalm,
      fromStanza: stanzaFrom,
      toStanza: stanzaTo,
    });
  }
  return { psalm, fromVerse, toVerse };
}

/** Constructs a {@link PsalmPortion} covering the entire psalm from first to last verse. */
export function fullPsalmPortion(psalm: PsalmName): PsalmPortion {
  const info = getPsalmInfo(psalm);
  return {
    psalm,
    fromVerse: info.fromVerses[0] ?? '',
    toVerse: info.toVerses[info.toVerses.length - 1] ?? '',
  };
}

/** Resolves a verified {@link PsalmPortion} into its stanza-based {@link ConcretePortion}. */
export function resolvePortion(portion: PsalmPortion): ConcretePortion {
  const info = getPsalmInfo(portion.psalm);
  const fromIdx = info.fromVerses.indexOf(portion.fromVerse);
  if (fromIdx === -1) {
    throw new PsalmPortionError('INVALID_FROM_VERSE', {
      psalm: portion.psalm,
      verse: portion.fromVerse,
    });
  }
  const toIdx = info.toVerses.indexOf(portion.toVerse);
  if (toIdx === -1) {
    throw new PsalmPortionError('INVALID_TO_VERSE', {
      psalm: portion.psalm,
      verse: portion.toVerse,
    });
  }
  return { psalm: portion.psalm, stanzaRange: { start: fromIdx, end: toIdx + 1 } };
}

/** Formats a {@link PsalmPortion} as `"<psalm>:<from>"` or `"<psalm>:<from>-<to>"`. */
export function formatPsalmPortion(portion: PsalmPortion): string {
  if (portion.fromVerse === portion.toVerse) {
    return `${portion.psalm}:${portion.fromVerse}`;
  }
  return `${portion.psalm}:${portion.fromVerse}-${portion.toVerse}`;
}
