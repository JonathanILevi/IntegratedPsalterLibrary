import type { Metre } from '@integrated-psalter/data/metre';
import type { PsalmName } from '@integrated-psalter/data/psalm';
import type { SelectionMetre } from '../cst/index.js';

export type ConcreteSelectionErrorCode =
  | 'INVALID_PSALM'
  | 'VERSION_REQUIRED'
  | 'VERSION_NOT_APPLICABLE'
  | 'INVALID_METRE'
  | 'INVALID_PART'
  | 'INVALID_VERSE'
  | 'INVALID_TUNE'
  | 'INCOMPATIBLE_METRE';

export interface ConcreteSelectionErrorDetails {
  readonly psalm?: string | PsalmName;
  readonly portionIndex?: number;
  readonly metre?: SelectionMetre;
  readonly part?: number;
  readonly fromInvalid?: boolean;
  readonly toInvalid?: boolean;
  readonly tune?: string;
  readonly expected?: Metre;
  readonly found?: Metre;
}

/** Structured error thrown when resolving a selection fails validation. */
export class ConcreteSelectionError extends Error {
  readonly code: ConcreteSelectionErrorCode;
  readonly psalm?: string;
  readonly portionIndex?: number;
  readonly metre?: SelectionMetre;
  readonly part?: number;
  readonly fromInvalid?: boolean;
  readonly toInvalid?: boolean;
  readonly tune?: string;
  readonly expected?: Metre;
  readonly found?: Metre;

  constructor(code: ConcreteSelectionErrorCode, details: ConcreteSelectionErrorDetails = {}) {
    let message: string;
    switch (code) {
      case 'INVALID_PSALM':
        message = `Psalm ${details.psalm} does not exist.`;
        break;
      case 'VERSION_REQUIRED':
        message = `Psalm ${details.psalm} requires a version (a/b).`;
        break;
      case 'VERSION_NOT_APPLICABLE':
        message = `Psalm ${details.psalm} does not have multiple versions.`;
        break;
      case 'INVALID_METRE':
        message = `Psalm ${details.psalm} does not have a ${details.metre} version.`;
        break;
      case 'INVALID_PART':
        message = `Part ${details.part} does not exist for Psalm ${details.psalm}.`;
        break;
      case 'INVALID_VERSE':
        message = `Invalid verse range for Psalm ${details.psalm}.`;
        break;
      case 'INVALID_TUNE':
        message = `Tune ${details.tune} does not exist in the database.`;
        break;
      case 'INCOMPATIBLE_METRE':
        message = `Portion ${details.portionIndex} has metre ${details.found}, but selection requires ${details.expected}.`;
        break;
    }
    super(message);
    this.name = 'ConcreteSelectionError';
    this.code = code;
    this.psalm = details.psalm;
    this.portionIndex = details.portionIndex;
    this.metre = details.metre;
    this.part = details.part;
    this.fromInvalid = details.fromInvalid;
    this.toInvalid = details.toInvalid;
    this.tune = details.tune;
    this.expected = details.expected;
    this.found = details.found;
  }
}
