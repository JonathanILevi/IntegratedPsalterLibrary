import { tokenizePsalmLine } from '@integrated-psalter/data/markup';
import {
  getLastDynamicMark,
  loadPsalm,
  type PsalmData,
  type PsalmPartData,
} from '@integrated-psalter/data/psalm';
import { loadTune, type TuneData } from '@integrated-psalter/data/tune';
import {
  getConcreteSelectionFrom,
  type ConcreteSelection,
  type PsalmTitle,
  type SelectionInput,
} from '../concrete/index.js';

/** Error thrown when building or fetching selection data fails. */
export class SelectionDataError extends Error {
  constructor(message: string) {
    super(`failed fetching psalm data: ${message}`);
    this.name = 'SelectionDataError';
  }
}

/** Merged, filtered, and modified psalm data representing a concrete selection. */
export interface PsalmSelectionData {
  readonly title: PsalmTitle;
  readonly metre: string;
  readonly subtitles: readonly string[];
  readonly endtitles?: readonly string[];
  readonly parts: readonly PsalmPartData[];
  readonly stanzas: readonly (readonly string[])[];
}

/** Combined selection data with optional psalm text data and optional tune music data. */
export interface SelectionData {
  readonly psalmData: PsalmSelectionData | null;
  readonly tuneData: TuneData | null;
}

/** Returns `true` if a psalm line already begins with a head dynamic mark (`{d|...}` or `{D|...}`). */
export function lineHasHeadDynamic(line: string): boolean {
  const gen = tokenizePsalmLine(line);
  while (true) {
    const step = gen.next();
    if (step.done) {
      return false;
    }
    const tok = step.value;
    if (tok.kind === 'openTag') {
      if (tok.tagType.kind === 'verse') {
        while (true) {
          const inner = gen.next();
          if (inner.done || inner.value.kind === 'closeTag') {
            break;
          }
        }
        continue;
      }
      if (tok.tagType.kind === 'dynamic' || tok.tagType.kind === 'addedDynamic') {
        return true;
      }
      return false;
    }
    return false;
  }
}

/** Injects `{D|<mark>}` after any leading verse tag, or at the start of the line. */
export function injectAddedDynamicIntoLine(line: string, mark: string): string {
  const first = tokenizePsalmLine(line).next();
  if (!first.done && first.value.kind === 'openTag' && first.value.tagType.kind === 'verse') {
    const closePos = line.indexOf('}');
    if (closePos !== -1) {
      return `${line.slice(0, closePos + 1)}{D|${mark}}${line.slice(closePos + 1)}`;
    }
  }
  return `{D|${mark}}${line}`;
}

/**
 * Builds {@link PsalmSelectionData} from a {@link ConcreteSelection} and a
 * positional array of preloaded {@link PsalmData} matching `selection.portions`.
 */
export function buildPsalmSelectionData(
  selection: ConcreteSelection,
  psalmDatas: readonly PsalmData[],
): PsalmSelectionData {
  if (selection.psalmTitle === null) {
    throw new SelectionDataError('Selection contains no psalm');
  }

  const distinctPsalms = new Set(selection.portions.map((p) => p.psalm));
  const multiPsalm = distinctPsalms.size > 1;

  const seenPsalms = new Set<string>();
  const seenEndPsalms = new Set<string>();
  const subtitles: string[] = [];
  const endtitles: string[] = [];
  const parts: PsalmPartData[] = [];
  const stanzas: string[][] = [];

  const len = Math.min(selection.portions.length, psalmDatas.length);
  for (let i = 0; i < len; i++) {
    const portion = selection.portions[i]!;
    const psalmData = psalmDatas[i]!;
    const pName = portion.psalm;

    if (!seenPsalms.has(pName)) {
      seenPsalms.add(pName);
      if (psalmData.subtitle.length > 0) {
        subtitles.push(
          multiPsalm ? `Psalm ${pName}: ${psalmData.subtitle}` : psalmData.subtitle,
        );
      }
    }

    const totalStanzas = psalmData.stanzas.length;
    const stanzaFrom = Math.min(portion.stanzaRange.start, totalStanzas);
    const stanzaTo = Math.min(portion.stanzaRange.end, totalStanzas);

    if (stanzaFrom >= stanzaTo) {
      continue;
    }

    if (
      psalmData.endtitle.length > 0 &&
      stanzaTo === totalStanzas &&
      !seenEndPsalms.has(pName)
    ) {
      seenEndPsalms.add(pName);
      endtitles.push(
        multiPsalm ? `Psalm ${pName}: ${psalmData.endtitle}` : psalmData.endtitle,
      );
    }

    for (const part of psalmData.parts) {
      if (part.stanza >= stanzaFrom && part.stanza < stanzaTo) {
        parts.push({
          stanza: stanzas.length + (part.stanza - stanzaFrom),
          name: part.name,
        });
      }
    }

    const lastDynamic = getLastDynamicMark(psalmData, stanzaFrom);

    for (let offset = 0; offset < stanzaTo - stanzaFrom; offset++) {
      const stanza = psalmData.stanzas[stanzaFrom + offset]!;
      const stanzaLines: string[] = [];
      for (let lineIdx = 0; lineIdx < stanza.length; lineIdx++) {
        const line = stanza[lineIdx]!;
        if (offset === 0 && lineIdx === 0 && lastDynamic !== null && !lineHasHeadDynamic(line)) {
          stanzaLines.push(injectAddedDynamicIntoLine(line, lastDynamic));
        } else {
          stanzaLines.push(line);
        }
      }
      stanzas.push(stanzaLines);
    }
  }

  return {
    title: selection.psalmTitle,
    metre: psalmDatas[0]?.metre ?? '',
    subtitles,
    endtitles,
    parts,
    stanzas,
  };
}

/** Fetches all required {@link PsalmData} concurrently and builds {@link PsalmSelectionData}. */
export async function fetchPsalmSelectionData(
  selection: SelectionInput,
): Promise<PsalmSelectionData> {
  const concrete = getConcreteSelectionFrom(selection);
  if (concrete.portions.length === 0 || concrete.psalmTitle === null) {
    throw new SelectionDataError('Selection contains no psalm');
  }
  const datas = await Promise.all(
    concrete.portions.map(async (portion) => {
      try {
        return await loadPsalm(portion.psalm);
      } catch (err) {
        throw new SelectionDataError(
          `${portion.psalm}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }),
  );
  return buildPsalmSelectionData(concrete, datas);
}

/** Builds {@link SelectionData} from preloaded psalm and optional tune data. */
export function buildSelectionData(
  selection: ConcreteSelection,
  psalmDatas: readonly PsalmData[],
  tuneData: TuneData | null = null,
): SelectionData {
  const psalmData =
    selection.psalmTitle !== null ? buildPsalmSelectionData(selection, psalmDatas) : null;
  return { psalmData, tuneData };
}

/** Fetches required psalm and tune data concurrently and builds {@link SelectionData}. */
export async function fetchSelectionData(
  selection: SelectionInput,
): Promise<SelectionData> {
  const concrete = getConcreteSelectionFrom(selection);
  const psalmPromise =
    concrete.psalmTitle !== null && concrete.portions.length > 0
      ? fetchPsalmSelectionData(concrete)
      : Promise.resolve(null);

  const tunePromise =
    concrete.tune !== null
      ? loadTune(concrete.tune).catch((err) => {
          throw new SelectionDataError(
            `${concrete.tune}: ${err instanceof Error ? err.message : String(err)}`,
          );
        })
      : Promise.resolve(null);

  const [psalmData, tuneData] = await Promise.all([psalmPromise, tunePromise]);
  return { psalmData, tuneData };
}
