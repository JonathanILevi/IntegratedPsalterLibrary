import type { RecommendationEntry } from '../internal/types.js';
import { parseTuneMetre } from '../metre/index.js';
import type { TuneData, TuneSystemData, TuneWords } from '../tune/parse.js';
import { slugifyTuneName } from '../tune/slug.js';
import { defaultWordsSpec } from './metre.js';
import { parseTuneRecDirective } from './recommendations.js';
import { compileStaffLine } from './staff.js';
import { compileWords, type SystemVoiceLengths, type VoicePart } from './words.js';

/** Error thrown when compiling raw ABC tune source fails. */
export class AbcCompileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AbcCompileError';
  }
}

/** Options controlling {@link compileAbc}. */
export interface CompileAbcOptions {
  /** Require every voice line to end with `||` or `|]`. Defaults to `false`. */
  readonly strictBarlines?: boolean;
  /** Keep legacy trailing `\t` on voice lines that have extended feminine endings. Defaults to `false`. */
  readonly preserveExtendedFeTab?: boolean;
}

/** Compiled output for a single `T:` instance within an ABC file. */
export interface CompiledTuneInstance {
  /** Canonical tune slug (from `slugifyTuneName(name)`). */
  readonly slug: string;
  /** Menu/display name (before `;` if manual title was given). */
  readonly name: string;
  /** Rendered title (computed across multi-`T:` instances or given after `;`). */
  readonly title: string;
  /** All alias slugs (always includes `slug`). */
  readonly aliases: readonly string[];
  /** Search keyword slugs from `%%keyword` (via `slugifyTuneName`). */
  readonly keywords: readonly string[];
  /** Parsed {@link TuneData} ready for runtime use. */
  readonly data: TuneData;
  /** Serialized `.tune` text matching the static data store format. */
  readonly tuneText: string;
  /** Extended-fe flags per system and voice. */
  readonly extendedFe: readonly Record<VoicePart, boolean>[];
}

/** Full compilation result for an ABC source file (which may define multiple `T:` instances). */
export interface CompiledAbcResult {
  readonly composer: string;
  readonly origin: string;
  readonly metreString: string;
  readonly abcHeader: string;
  readonly instances: readonly CompiledTuneInstance[];
  readonly recommendations: readonly RecommendationEntry[];
}

interface DraftInstance {
  name: string;
  slug: string;
  aliases: string[];
  keywords: string[];
  manualTitle: boolean;
  title: string;
  titleBuilder: string[];
}

function stripComment(line: string): string {
  const idx = line.indexOf('%');
  return (idx === -1 ? line : line.slice(0, idx)).trim();
}

function formatWordsLine(words: TuneWords): string {
  if (words.kind === 'all') {
    return `words: ${words.words}`;
  }
  return `words: s=${words.s}, a=${words.a}, t=${words.t}, b=${words.b}`;
}

/** Serializes a tune into the exact `.tune` file text format used by IntegratedPsalter. */
export function formatTuneFile(params: {
  readonly title: string;
  readonly composer: string;
  readonly origin: string;
  readonly metreString: string;
  readonly abcHeader: string;
  readonly systems: readonly TuneSystemData[];
}): string {
  const metaSection = [
    `title: ${params.title.trim()}`,
    `composer: ${params.composer.trim()}`,
    `origin: ${params.origin.trim()}`,
    `metre: ${params.metreString.trim()}`,
  ].join('\n');

  const systemBlocks = params.systems.map((sys) =>
    [
      formatWordsLine(sys.words),
      sys.s,
      sys.a,
      sys.t,
      sys.b,
    ].join('\n'),
  );

  return `${metaSection}\n\n---\n\n${params.abcHeader.trim()}\n\n---\n\n${systemBlocks.join('\n\n')}\n`;
}

function finalizeInstanceTitles(instances: DraftInstance[]): void {
  for (const inst of instances) {
    if (inst.manualTitle) {
      continue;
    }
    const suffixes = inst.titleBuilder.map((tb) => {
      const idx = tb.indexOf('<');
      return idx === -1 ? '' : tb.slice(idx);
    });
    const uniqueSuffixes = new Set(suffixes);
    let postFix = '';
    let bases = inst.titleBuilder;
    if (uniqueSuffixes.size === 1) {
      const shared = suffixes[0] ?? '';
      postFix = shared.length > 0 ? ` ${shared}` : '';
      bases = inst.titleBuilder.map((tb) => {
        const idx = tb.indexOf('<');
        return (idx === -1 ? tb : tb.slice(0, idx)).trim();
      });
    }
    inst.title = `${bases.join(' | ')}${postFix}`.trim();
  }
}

/**
 * Compiles a raw ABC tune file string into one or more {@link CompiledTuneInstance}
 * objects (one per `T:` header) plus extracted `%%rec` recommendations.
 *
 * Pure, non-mutating, non-interactive port of `extractTuneData` from
 * `tunesource/TuneDatabaseConverter/pabc.d`.
 */
export function compileAbc(
  rawAbc: string,
  options: CompileAbcOptions = {},
): CompiledAbcResult {
  const lines = rawAbc.split(/\r?\n/);
  const strictBarlines = options.strictBarlines ?? false;
  const preserveExtendedFeTab = options.preserveExtendedFeTab ?? false;

  const instances: DraftInstance[] = [];
  const recDirectives: string[] = [];
  let metreString = '';
  let composer = '';
  let origin = '';
  const abcHeaderLines: string[] = [];

  interface DraftSystem {
    s: string;
    a: string;
    t: string;
    b: string;
    lengths: { s: number; a: number; t: number; b: number };
    extendedFe: { s: boolean; a: boolean; t: boolean; b: boolean };
  }
  const systems: DraftSystem[] = [];

  let wordsSrc = '';
  let inTune = false;
  let inHead = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]!;
    if (!inTune) {
      if (rawLine.startsWith('X:')) {
        inTune = true;
        inHead = true;
      }
      continue;
    }

    if (rawLine.startsWith('%%words ')) {
      wordsSrc += `{${rawLine.slice('%%words '.length).trim()}}`;
      continue;
    }
    if (rawLine.startsWith('%%words! ')) {
      wordsSrc += `{${rawLine.slice('%%words! '.length).trim()}}`;
      continue;
    }

    if (inHead) {
      if (rawLine.startsWith('T:')) {
        const t = stripComment(rawLine.slice(2));
        const semiIdx = t.indexOf(';');
        let name: string;
        let manualTitle: boolean;
        let title: string;
        let titleBuilder: string[];
        if (semiIdx !== -1) {
          name = t.slice(0, semiIdx).trim();
          manualTitle = true;
          title = t.slice(semiIdx + 1).trim();
          titleBuilder = [];
        } else {
          name = t.trim();
          manualTitle = false;
          title = '';
          titleBuilder = [name, ...instances.map((inst) => inst.name)];
        }
        const slug = slugifyTuneName(name);
        for (const existing of instances) {
          if (!existing.manualTitle) {
            existing.titleBuilder.push(name);
          }
        }
        instances.push({
          name,
          slug,
          aliases: [slug],
          keywords: [],
          manualTitle,
          title,
          titleBuilder,
        });
      } else if (rawLine.startsWith('%%alias ')) {
        const current = instances[instances.length - 1];
        if (!current) {
          throw new AbcCompileError('%%alias encountered before any T: header');
        }
        current.aliases.push(slugifyTuneName(stripComment(rawLine.slice('%%alias '.length))));
      } else if (rawLine.startsWith('%%keyword ')) {
        const current = instances[instances.length - 1];
        if (!current) {
          throw new AbcCompileError('%%keyword encountered before any T: header');
        }
        current.keywords.push(slugifyTuneName(stripComment(rawLine.slice('%%keyword '.length))));
      } else if (rawLine.startsWith('%%rec ')) {
        recDirectives.push(stripComment(rawLine.slice('%%rec '.length)));
      } else if (rawLine.startsWith('P:') || rawLine.startsWith('R:')) {
        metreString = rawLine.slice(2).trim();
      } else if (rawLine.startsWith('C:')) {
        composer = rawLine.slice(2).trim();
      } else if (rawLine.startsWith('O:')) {
        origin = rawLine.slice(2).trim();
      } else if (rawLine.startsWith('%') && !rawLine.startsWith('%%')) {
        // Ignore single-% comments in header
      } else if (!rawLine.includes('%%') && stripComment(rawLine) === '') {
        break;
      } else {
        if (rawLine.startsWith('K:')) {
          inHead = false;
          finalizeInstanceTitles(instances);
        }
        abcHeaderLines.push(rawLine.trim());
      }
      continue;
    }

    // Body: staff lines [V:S], [V:A], [V:T], [V:B]
    if (rawLine.startsWith('[V:') && rawLine.length >= 5) {
      const line = rawLine.trim();
      const voiceChar = line[3]!.toLowerCase();
      if (voiceChar !== 's' && voiceChar !== 'a' && voiceChar !== 't' && voiceChar !== 'b') {
        continue;
      }
      if (voiceChar === 's') {
        systems.push({
          s: '',
          a: '',
          t: '',
          b: '',
          lengths: { s: 0, a: 0, t: 0, b: 0 },
          extendedFe: { s: false, a: false, t: false, b: false },
        });
      }
      const sys = systems[systems.length - 1];
      if (!sys) {
        throw new AbcCompileError(`voice line [V:${voiceChar.toUpperCase()}] appeared before [V:S]`);
      }

      const body = line.slice(5);
      if (strictBarlines && !(line.endsWith('||') || line.endsWith('|]'))) {
        throw new AbcCompileError(
          `voice line [V:${voiceChar.toUpperCase()}] in system ${systems.length} does not end with "||" or "|]": ${line}`,
        );
      }

      const compiled = compileStaffLine(body);
      sys[voiceChar] = preserveExtendedFeTab ? compiled.lineWithTab.trimStart() : compiled.line;
      sys.lengths[voiceChar] = compiled.syllables;
      sys.extendedFe[voiceChar] = compiled.extendedFe;
    }
  }

  if (!inTune) {
    throw new AbcCompileError('ABC input does not contain an X: header');
  }
  if (instances.length === 0) {
    throw new AbcCompileError('ABC input does not contain any T: title header');
  }
  if (metreString.length === 0) {
    throw new AbcCompileError(`ABC input "${instances[0]!.name}" is missing a P: or R: metre header`);
  }

  let parsedMetre;
  try {
    parsedMetre = parseTuneMetre(metreString);
  } catch (err) {
    throw new AbcCompileError(
      `invalid metre "${metreString}" in "${instances[0]!.name}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const effectiveWordsSrc = wordsSrc.length > 0 ? wordsSrc : defaultWordsSpec(metreString);
  const systemLengths: SystemVoiceLengths[] = systems.map((s) => s.lengths);
  let compiledWords: TuneWords[];
  try {
    compiledWords = compileWords(effectiveWordsSrc, metreString, systemLengths);
  } catch (err) {
    throw new AbcCompileError(
      `failed to compile %%words in "${instances[0]!.name}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const tuneSystems: TuneSystemData[] = systems.map((sys, idx) => ({
    words: compiledWords[idx]!,
    s: sys.s,
    a: sys.a,
    t: sys.t,
    b: sys.b,
  }));
  const extendedFeList = systems.map((sys) => ({ ...sys.extendedFe }));
  const abcHeader = abcHeaderLines.join('\n').trim();

  const slugs = instances.map((inst) => inst.slug);
  const recommendations: RecommendationEntry[] = [];
  for (const dir of recDirectives) {
    recommendations.push(...parseTuneRecDirective(dir, slugs));
  }

  const compiledInstances: CompiledTuneInstance[] = instances.map((inst) => {
    const data: TuneData = {
      title: inst.title,
      composer,
      origin,
      metre: parsedMetre,
      abcHeader,
      systems: tuneSystems,
    };
    const tuneText = formatTuneFile({
      title: inst.title,
      composer,
      origin,
      metreString,
      abcHeader,
      systems: tuneSystems,
    });
    return {
      slug: inst.slug,
      name: inst.name,
      title: inst.title,
      aliases: inst.aliases,
      keywords: inst.keywords,
      data,
      tuneText,
      extendedFe: extendedFeList,
    };
  });

  return {
    composer,
    origin,
    metreString,
    abcHeader,
    instances: compiledInstances,
    recommendations,
  };
}

/**
 * Convenience function for external callers: compiles a raw ABC tune string
 * and returns a single {@link TuneData} object (defaulting to the first `T:` instance).
 */
export function compileAbcTune(
  rawAbc: string,
  instanceIndex = 0,
  options?: CompileAbcOptions,
): TuneData {
  const result = compileAbc(rawAbc, options);
  const instance = result.instances[instanceIndex];
  if (!instance) {
    throw new AbcCompileError(
      `requested tune instance index ${instanceIndex}, but ABC only defines ${result.instances.length}`,
    );
  }
  return instance.data;
}
