import type { TuneIndexEntry } from '../internal/types.js';
import {
  formatTuneMetre,
  parseTuneMetre,
} from '../metre/index.js';
import type { TuneData } from '../tune/parse.js';
import { slugifyTuneName } from '../tune/slug.js';
import {
  AbcCompileError,
  compileAbc,
  compileAbcTune,
  formatTuneFile,
  type CompileAbcOptions,
  type CompiledAbcResult,
  type CompiledTuneInstance,
} from './compiler.js';
import {
  deduplicateRecommendations,
  formatPsalmRecommendation,
  formatTuneRecommendation,
  parseRecommendationFile,
  parseTuneRecDirective,
} from './recommendations.js';

export { formatTuneMetre, parseTuneMetre, slugifyTuneName };
export {
  METRE_BEATS,
  defaultWordsSpec,
  getMetreBase,
  isDoubleMetre,
  lineBeats,
  numToSingleChar,
  singleCharToNum,
  type MetreFamily,
} from './metre.js';
export { compileStaffLine, type CompiledStaffLine } from './staff.js';
export {
  compileWords,
  parseWords,
  type SystemVoiceLengths,
  type VoicePart,
} from './words.js';
export {
  AbcCompileError,
  compileAbc,
  compileAbcTune,
  deduplicateRecommendations,
  formatPsalmRecommendation,
  formatTuneFile,
  formatTuneRecommendation,
  parseRecommendationFile,
  parseTuneRecDirective,
  type CompileAbcOptions,
  type CompiledAbcResult,
  type CompiledTuneInstance,
};

function getInstance(
  result: CompiledAbcResult,
  instanceIndex: number,
): CompiledTuneInstance {
  const instance = result.instances[instanceIndex];
  if (!instance) {
    throw new AbcCompileError(
      `requested tune instance index ${instanceIndex}, but ABC only defines ${result.instances.length}`,
    );
  }
  return instance;
}

/** Synchronous mirror of `loadTune`: compiles raw ABC text and returns {@link TuneData}. */
export function compileTune(
  abc: string,
  instanceIndex = 0,
  options?: CompileAbcOptions,
): TuneData {
  return getInstance(compileAbc(abc, options), instanceIndex).data;
}

/** Synchronous mirror of `loadTuneRaw`: compiles raw ABC text and returns serialized `.tune` text. */
export function compileTuneRaw(
  abc: string,
  instanceIndex = 0,
  options?: CompileAbcOptions,
): string {
  return getInstance(compileAbc(abc, options), instanceIndex).tuneText;
}

/** Synchronous mirror of `getTuneInfo` catalog entry: returns {@link TuneIndexEntry}. */
export function compileTuneInfo(
  abc: string,
  instanceIndex = 0,
  options?: CompileAbcOptions,
): TuneIndexEntry {
  const result = compileAbc(abc, options);
  const inst = getInstance(result, instanceIndex);
  return {
    slug: inst.slug,
    name: inst.name,
    title: inst.title,
    aliases: [...inst.aliases],
    keywords: [...inst.keywords],
    composer: result.composer,
    origin: result.origin,
    metre: result.metreString,
  };
}

/** Extracts formatted psalm recommendations from `%%rec` directives in raw ABC text. */
export function compileTuneRecommendations(
  abc: string,
  instanceIndex = 0,
  options?: CompileAbcOptions,
): string[] {
  const result = compileAbc(abc, options);
  const inst = getInstance(result, instanceIndex);
  const matching = deduplicateRecommendations(
    result.recommendations.filter((r) => r.tune === inst.slug),
  );
  const out: string[] = [];
  for (const rec of matching) {
    const formatted = formatPsalmRecommendation(rec);
    if (!out.includes(formatted)) out.push(formatted);
  }
  return out;
}

/** Compiles all `T:` instances contained in a raw ABC source string. */
export function compileTuneAll(
  abc: string,
  options?: CompileAbcOptions,
): readonly CompiledTuneInstance[] {
  return compileAbc(abc, options).instances;
}
