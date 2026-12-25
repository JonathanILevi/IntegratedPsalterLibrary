import type { RecommendationEntry } from '../internal/types.js';
import { slugifyTuneName } from '../tune/slug.js';

/**
 * Parses lines from a recommendation source file (`sources/recommendations/<src>.txt`).
 * Each non-empty line has the format `<psalm>[: <verses>]; <tune1>[; <tune2>...]`.
 */
export function parseRecommendationFile(content: string, src: string): RecommendationEntry[] {
  const entries: RecommendationEntry[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }
    const parts = line.split(';');
    const psalmPart = parts[0]!;
    const colonIdx = psalmPart.indexOf(':');
    const psalm = (colonIdx === -1 ? psalmPart : psalmPart.slice(0, colonIdx)).trim();
    const verses = colonIdx === -1 ? '1-end' : psalmPart.slice(colonIdx + 1).trim();

    for (let i = 1; i < parts.length; i++) {
      const tuneRaw = parts[i]!.trim();
      if (tuneRaw.length === 0) {
        continue;
      }
      entries.push({
        psalm,
        verses,
        tune: slugifyTuneName(tuneRaw),
        src,
      });
    }
  }
  return entries;
}

/**
 * Parses a single `%%rec <src> <psalm>[: <verses>]` directive from an ABC header
 * and expands it across all tune instance slugs in that ABC file.
 */
export function parseTuneRecDirective(
  directiveBody: string,
  tuneSlugs: readonly string[],
): RecommendationEntry[] {
  const trimmed = directiveBody.trim();
  const spaceIdx = trimmed.indexOf(' ');
  if (spaceIdx === -1) {
    return [];
  }
  const src = trimmed.slice(0, spaceIdx).trim();
  const rest = trimmed.slice(spaceIdx + 1).trim();
  const psalmPart = rest.split(';')[0]!;
  const colonIdx = psalmPart.indexOf(':');
  const psalm = (colonIdx === -1 ? psalmPart : psalmPart.slice(0, colonIdx)).trim();
  const verses = colonIdx === -1 ? '1-end' : psalmPart.slice(colonIdx + 1).trim();

  return tuneSlugs.map((slug) => ({
    psalm,
    verses,
    tune: slugifyTuneName(slug),
    src,
  }));
}

/** Formats a recommendation for a psalm -> tune lookup (matches `prec.d`'s `toStringPsalmlessSelection`). */
export function formatTuneRecommendation(rec: RecommendationEntry): string {
  const partPrefix = rec.psalm.startsWith('119p') ? `p${rec.psalm.slice(4)}; ` : '';
  const versePrefix = rec.verses === '1-end' ? '' : `${rec.verses}; `;
  return `${partPrefix}${versePrefix}${rec.tune}`;
}

/** Formats a recommendation for a tune -> psalm lookup (matches `prec.d`'s `toStringSelection`). */
export function formatPsalmRecommendation(rec: RecommendationEntry): string {
  return rec.verses === '1-end' ? rec.psalm : `${rec.psalm}: ${rec.verses}`;
}

/** Deduplicates recommendation entries preserving first-seen order. */
export function deduplicateRecommendations(
  entries: readonly RecommendationEntry[],
): RecommendationEntry[] {
  const seen = new Set<string>();
  const out: RecommendationEntry[] = [];
  for (const rec of entries) {
    const key = `${rec.psalm}\0${rec.verses}\0${rec.tune}\0${rec.src}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(rec);
    }
  }
  return out;
}
