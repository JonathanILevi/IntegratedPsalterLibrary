import { loadIndexOfflineFirst } from '../internal/remote.js';
import type { RawRecommendationEntry, TuneCatalog } from '../internal/types.js';
import {
  fullPsalmConcretePortion,
  uncheckedConcretePortion,
  type ConcretePortion,
} from '../portion/index.js';
import { getPsalmInfo, type PsalmName } from '../psalm/index.js';
import type { TuneSlug } from '../tune/index.js';

/** Recommendation of a tune for a psalm, optionally scoped to a stanza portion. */
export interface TuneRecommendation {
  readonly tune: TuneSlug;
  readonly portion: ConcretePortion | null;
}

/** Recommendation of a psalm for a tune, optionally scoped to a stanza portion. */
export interface PsalmRecommendation {
  readonly psalm: PsalmName;
  readonly portion: ConcretePortion | null;
}

/** Partitioned tune recommendations for a requested psalm portion. */
export interface PortionRecommendations {
  readonly entire: readonly TuneRecommendation[];
  readonly overlap: readonly TuneRecommendation[];
}

// Reuses the deduplicated tunes catalog loaded offline-first via TLA (0 extra network requests).
const catalog = await loadIndexOfflineFirst<TuneCatalog>('tunes');

const tuneRecsCache = new Map<string, readonly TuneRecommendation[]>();
const psalmRecsCache = new Map<string, readonly PsalmRecommendation[]>();

function decodeTuneRecs(
  psalm: PsalmName,
  entries: readonly RawRecommendationEntry[],
): readonly TuneRecommendation[] {
  return entries.map((entry) => ({
    tune: entry[0] as TuneSlug,
    portion:
      entry.length === 3
        ? uncheckedConcretePortion(psalm, entry[1], entry[2])
        : null,
  }));
}

function decodePsalmRecs(
  entries: readonly RawRecommendationEntry[],
): readonly PsalmRecommendation[] {
  return entries.map((entry) => {
    const psalm = entry[0] as PsalmName;
    return {
      psalm,
      portion:
        entry.length === 3
          ? uncheckedConcretePortion(psalm, entry[1], entry[2])
          : null,
    };
  });
}

/** Resolves a {@link TuneRecommendation} to a {@link ConcretePortion} on `psalm`. */
export function tuneRecommendationToPortion(
  psalm: PsalmName,
  rec: TuneRecommendation,
): ConcretePortion {
  return rec.portion ?? fullPsalmConcretePortion(psalm);
}

/** Resolves a {@link PsalmRecommendation} to a {@link ConcretePortion}. */
export function psalmRecommendationToPortion(
  rec: PsalmRecommendation,
): ConcretePortion {
  return rec.portion ?? fullPsalmConcretePortion(rec.psalm);
}

/** Retrieves all tune recommendations for a given psalm. */
export function getTuneRecommendations(
  psalm: PsalmName,
): readonly TuneRecommendation[] {
  const cached = tuneRecsCache.get(psalm);
  if (cached !== undefined) return cached;
  const raw = catalog.recommendations.byPsalm[psalm];
  if (!raw) return [];
  const decoded = decodeTuneRecs(psalm, raw);
  tuneRecsCache.set(psalm, decoded);
  return decoded;
}

/** Retrieves all psalm recommendations for a given canonical tune. */
export function getPsalmRecommendations(
  tune: TuneSlug,
): readonly PsalmRecommendation[] {
  const cached = psalmRecsCache.get(tune);
  if (cached !== undefined) return cached;
  const raw = catalog.recommendations.byTune[tune];
  if (!raw) return [];
  const decoded = decodePsalmRecs(raw);
  psalmRecsCache.set(tune, decoded);
  return decoded;
}

/**
 * Partitions tune recommendations for `portion` into:
 * - `entire`: recommendations covering the entire requested portion
 * - `overlap`: recommendations partially overlapping the requested portion
 *
 * Non-overlapping recommendations are excluded.
 */
export function getPortionRecommendations(
  portion: ConcretePortion,
): PortionRecommendations {
  const recs = getTuneRecommendations(portion.psalm);
  const reqRange = portion.stanzaRange;
  const totalStanzas = getPsalmInfo(portion.psalm).toVerses.length;

  const entire: TuneRecommendation[] = [];
  const overlap: TuneRecommendation[] = [];

  for (const rec of recs) {
    const recRange =
      rec.portion === null ? { start: 0, end: totalStanzas } : rec.portion.stanzaRange;

    if (recRange.start <= reqRange.start && recRange.end >= reqRange.end) {
      entire.push(rec);
    } else if (recRange.start < reqRange.end && reqRange.start < recRange.end) {
      overlap.push(rec);
    }
  }

  return { entire, overlap };
}
