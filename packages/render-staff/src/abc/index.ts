import {
  parseLine,
  type PsalmNode,
  type TagType,
} from '@integrated-psalter/data/markup';
import { formatTuneMetre, type Metre } from '@integrated-psalter/data/metre';
import {
  getLastDynamicMark,
  type PsalmData,
} from '@integrated-psalter/data/psalm';
import {
  getWordsForVoice,
  type TuneData,
  type TuneSystemData,
} from '@integrated-psalter/data/tune';
import type { PsalmSelectionData } from '@integrated-psalter/selection/data';

/** Error codes thrown by {@link StaffRenderError}. */
export type StaffRenderErrorCode = 'NO_TUNE' | 'FETCH_ERROR';

/** Error thrown when staff ABC generation or fetching fails. */
export class StaffRenderError extends Error {
  readonly code: StaffRenderErrorCode;

  constructor(code: StaffRenderErrorCode, message: string) {
    super(message);
    this.name = 'StaffRenderError';
    this.code = code;
  }
}

/** Rendering style for `{L|...}` LORD's-name tags in staff lyrics. */
export type LordsNameStyle = 'normal' | 'allCaps' | 'smallCaps';

/** Configuration options for building ABC notation from tune and psalm data. */
export interface AbcBuildOptions {
  readonly dynamics: boolean;
  readonly pronoMarks: boolean;
  readonly selahs: boolean;
  readonly lordsName: LordsNameStyle;
  readonly staffFormat: string;
  readonly integrate: boolean;
  readonly hideTitle: boolean;
  readonly hidePsalmTitle: boolean;
  readonly hideTuneTitle: boolean;
  readonly hideMetre: boolean;
  readonly hideComposer: boolean;
}

/** Attribution text included at the bottom of generated ABC notation strings. */
export const ABC_ATTRIBUTION_TEXT =
  'Compiled using the Integrated Psalter Library (https://library.psalterapp.com), from psalterapp.com and using tune and text data, by permission.';

/** ABC directive line emitted at the end of {@link buildAbc} output. */
export const ABC_ATTRIBUTION_LINE = `%%center ${ABC_ATTRIBUTION_TEXT}`;

/** Default options matching the legacy Scottish Metrical Psalter staff builder. */
export const DEFAULT_ABC_BUILD_OPTIONS: AbcBuildOptions = {
  dynamics: false,
  pronoMarks: false,
  selahs: false,
  lordsName: 'normal',
  staffFormat: 'swa tb',
  integrate: true,
  hideTitle: false,
  hidePsalmTitle: false,
  hideTuneTitle: false,
  hideMetre: false,
  hideComposer: false,
};

/** Merges partial ABC build options with {@link DEFAULT_ABC_BUILD_OPTIONS}. */
export function resolveAbcBuildOptions(
  partial?: Partial<AbcBuildOptions>,
): AbcBuildOptions {
  if (!partial) {
    return DEFAULT_ABC_BUILD_OPTIONS;
  }
  return {
    dynamics: partial.dynamics ?? DEFAULT_ABC_BUILD_OPTIONS.dynamics,
    pronoMarks: partial.pronoMarks ?? DEFAULT_ABC_BUILD_OPTIONS.pronoMarks,
    selahs: partial.selahs ?? DEFAULT_ABC_BUILD_OPTIONS.selahs,
    lordsName: partial.lordsName ?? DEFAULT_ABC_BUILD_OPTIONS.lordsName,
    staffFormat: partial.staffFormat ?? DEFAULT_ABC_BUILD_OPTIONS.staffFormat,
    integrate: partial.integrate ?? DEFAULT_ABC_BUILD_OPTIONS.integrate,
    hideTitle: partial.hideTitle ?? DEFAULT_ABC_BUILD_OPTIONS.hideTitle,
    hidePsalmTitle: partial.hidePsalmTitle ?? DEFAULT_ABC_BUILD_OPTIONS.hidePsalmTitle,
    hideTuneTitle: partial.hideTuneTitle ?? DEFAULT_ABC_BUILD_OPTIONS.hideTuneTitle,
    hideMetre: partial.hideMetre ?? DEFAULT_ABC_BUILD_OPTIONS.hideMetre,
    hideComposer: partial.hideComposer ?? DEFAULT_ABC_BUILD_OPTIONS.hideComposer,
  };
}

/** A single sliced psalm portion carrying full {@link PsalmData} for partial-verse detection. */
export interface StaffPsalmPortion {
  readonly psalmData: PsalmData;
  readonly stanzaFrom: number;
  readonly stanzaTo: number;
}

/** Psalm specification passed to {@link buildAbc} with full per-portion metadata. */
export interface StaffPsalmSpec {
  readonly title?: string;
  readonly portions: readonly StaffPsalmPortion[];
}

/** Accepted psalm input for {@link buildAbc}. */
export type AbcPsalmInput = PsalmSelectionData | StaffPsalmSpec | null | undefined;

/** A single voice slot parsed from a `staffFormat` string (e.g. `"swa tb"`). */
export interface StaffPartSpec {
  readonly part: string;
  showWords: boolean;
  readonly num: number;
}

/** Expected syllable/beat count per line for each canonical metre family. */
export const METRE_BEATS: Readonly<Record<Metre, readonly number[]>> = {
  CM: [8, 6, 8, 6],
  LM: [8, 8, 8, 8],
  SM: [6, 6, 8, 6],
  '66 66': [6, 6, 6, 6],
  '66 66 88': [6, 6, 6, 6, 4, 4, 4, 4],
  '10 10 10 10 10': [4, 6, 4, 6, 4, 6, 4, 6, 4, 6],
};

const SMALL_CAPS_MAP = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ';
const ONE_CHAR_BASE = '0123456789abcdefghijklmnopqrstuvwxz';
const NOTES = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
const TREBLE_PARTS = new Set(['s', 'a', 'T', 'B']);
const BASS_PARTS = new Set(['S', 'A', 't', 'b']);
const VOICE_KEYS = ['s', 'a', 't', 'b', 'S', 'A', 'T', 'B'] as const;

/** Converts ASCII lowercase letters to Unicode small-cap glyphs without mutating `String.prototype`. */
export function toSmallCaps(text: string): string {
  return text.replace(/[a-z]/g, (c) => SMALL_CAPS_MAP[c.charCodeAt(0) - 97] ?? c);
}

/** Parses a `staffFormat` string (e.g. `"swa tb"`) into an ABC `%%score` block and voice specs. */
export function calcStaffFormat(staffFormat: string): {
  readonly score: string;
  readonly parts: StaffPartSpec[];
} {
  const numOfStaffs: Record<(typeof VOICE_KEYS)[number], number> = {
    s: 0,
    a: 0,
    t: 0,
    b: 0,
    S: 0,
    A: 0,
    T: 0,
    B: 0,
  };
  const parts: StaffPartSpec[] = [];

  let abcStaffFormat = '(';
  let clef: '' | 'treble' | 'bass' = '';

  for (const ch of staffFormat) {
    if (ch === ' ') {
      if (!abcStaffFormat.endsWith('(')) {
        abcStaffFormat += ') (';
      }
      continue;
    }

    if (ch === 'w') {
      const last = parts[parts.length - 1];
      if (last) {
        last.showWords = true;
      }
      continue;
    }

    if (TREBLE_PARTS.has(ch)) {
      if (clef === 'bass' && !abcStaffFormat.endsWith('(')) {
        abcStaffFormat += ') (';
      }
      clef = 'treble';
      const key = ch as (typeof VOICE_KEYS)[number];
      abcStaffFormat += ` ${ch}${numOfStaffs[key]}`;
      parts.push({ part: ch, showWords: false, num: numOfStaffs[key] });
      numOfStaffs[key] += 1;
    } else if (BASS_PARTS.has(ch)) {
      if (clef === 'treble' && !abcStaffFormat.endsWith('(')) {
        abcStaffFormat += ') (';
      }
      clef = 'bass';
      const key = ch as (typeof VOICE_KEYS)[number];
      abcStaffFormat += ` ${ch}${numOfStaffs[key]}`;
      parts.push({ part: ch, showWords: false, num: numOfStaffs[key] });
      numOfStaffs[key] += 1;
    }
  }

  if (abcStaffFormat.endsWith('(')) {
    abcStaffFormat = abcStaffFormat.slice(0, -1);
  } else if (!abcStaffFormat.endsWith(')')) {
    abcStaffFormat += ')';
  }

  const vDefs: string[] = [];
  for (const part of VOICE_KEYS) {
    const count = numOfStaffs[part];
    for (let i = 0; i < count; i++) {
      if (part === 's' || part === 'a') {
        vDefs.push(`V:${part}${i} clef=treble`);
      } else if (part === 'T' || part === 'B') {
        vDefs.push(`V:${part}${i} clef=treble middle=B,`);
      } else if (part === 'S' || part === 'A') {
        vDefs.push(`V:${part}${i} clef=bass middle=D`);
      } else {
        vDefs.push(`V:${part}${i} clef=bass`);
      }
    }
  }

  return {
    score: `%%score ${abcStaffFormat}\n${vDefs.join('\n')}\n`,
    parts,
  };
}

function renderStaffTag(
  tagType: TagType,
  content: string,
  lastVersePartial: string,
  lordsName: LordsNameStyle,
): string {
  switch (tagType.kind) {
    case 'verse':
      return content === lastVersePartial ? `${content}a~` : `${content}~`;
    case 'dynamic':
    case 'addedDynamic':
      return `(${content})`;
    case 'pronoMark':
    case 'selah':
    case 'feminineEnding':
    case 'singleCount':
    case 'staffOnly':
    case 'textOnly':
      return content;
    case 'lordsName':
      if (lordsName === 'allCaps') return content.toUpperCase();
      if (lordsName === 'smallCaps') return toSmallCaps(content);
      return content;
    case 'smallCaps':
      return content.toUpperCase();
    case 'other':
      return content;
  }
}

function renderStaffNodes(
  nodes: readonly PsalmNode[],
  lastVersePartial: string,
  lordsName: LordsNameStyle,
): string {
  let out = '';
  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        out += node.value;
        break;
      case 'mark':
        if (node.markType.kind === 'hyphen') {
          out += '-';
        } else if (node.markType.kind === 'space') {
          out += '~';
        } else if (node.markType.kind === 'emDash') {
          out += '--';
        }
        break;
      case 'tag':
        out += renderStaffTag(
          node.tagType,
          renderStaffNodes(node.children, lastVersePartial, lordsName),
          lastVersePartial,
          lordsName,
        );
        break;
    }
  }
  return out;
}

function isSelectionData(input: PsalmSelectionData | StaffPsalmSpec): input is PsalmSelectionData {
  return 'stanzas' in input;
}

function parseStaffLine(
  line: string,
  options: AbcBuildOptions,
  lastVersePartial: string,
  pendingDynamic: string | null,
  pendingPartialVerse: string | null,
): { readonly text: string; readonly usedDynamic: boolean; readonly usedPartialVerse: boolean } {
  const nodes = parseLine(line, {
    showStaffOnly: true,
    showTextOnly: false,
    showDynamics: options.dynamics,
    showPronoMarks: options.pronoMarks,
    showSelahs: options.selahs,
  });

  let out = '';
  let dyn = pendingDynamic;
  let pv = pendingPartialVerse;

  for (const node of nodes) {
    const isVerseTag = node.kind === 'tag' && node.tagType.kind === 'verse';
    const isDynamicTag =
      node.kind === 'tag' &&
      (node.tagType.kind === 'dynamic' || node.tagType.kind === 'addedDynamic');

    if (pv !== null && !isVerseTag) {
      out += pv;
      pv = null;
    }
    if (isVerseTag) {
      pv = null;
    }
    if (dyn !== null && !isVerseTag && !isDynamicTag) {
      out += dyn;
      dyn = null;
    }
    if (isDynamicTag) {
      dyn = null;
    }

    out += renderStaffNodes([node], lastVersePartial, options.lordsName);
  }

  return {
    text: out,
    usedDynamic: dyn !== pendingDynamic,
    usedPartialVerse: pv !== pendingPartialVerse,
  };
}

/** Parses psalm stanzas into ABC-ready lyric lines preserving verse/dynamic head markers. */
export function parseStaffPsalmStanzas(
  psalmInput: AbcPsalmInput,
  options?: Partial<AbcBuildOptions>,
): string[][] {
  if (!psalmInput) {
    return [];
  }
  const opts = resolveAbcBuildOptions(options);

  if (isSelectionData(psalmInput)) {
    return psalmInput.stanzas.map((stanza) =>
      stanza.map(
        (line) => parseStaffLine(line, opts, '', null, null).text,
      ),
    );
  }

  const allStanzas: string[][] = [];
  for (const portion of psalmInput.portions) {
    const { psalmData } = portion;
    const totalStanzas = psalmData.stanzas.length;
    const from = Math.min(Math.max(0, portion.stanzaFrom), totalStanzas);
    const to = Math.min(Math.max(from, portion.stanzaTo), totalStanzas);
    if (from >= to) {
      continue;
    }

    const nextFromVerse = psalmData.fromVerses[to];
    const lastVersePartial =
      to < psalmData.toVerses.length && nextFromVerse?.endsWith('b')
        ? nextFromVerse.slice(0, -1)
        : '';

    let pendingDynamic: string | null = null;
    if (opts.dynamics) {
      const lastDyn = getLastDynamicMark(psalmData, from);
      if (lastDyn !== null) {
        pendingDynamic = `(${lastDyn})`;
      }
    }

    const startVerse = psalmData.fromVerses[from];
    let pendingPartialVerse: string | null =
      startVerse !== undefined ? renderStaffTag({ kind: 'verse' }, startVerse, lastVersePartial, opts.lordsName) : null;

    for (let sIdx = from; sIdx < to; sIdx++) {
      const stanza = psalmData.stanzas[sIdx]!;
      const parsedLines: string[] = [];
      for (const line of stanza) {
        const res = parseStaffLine(line, opts, lastVersePartial, pendingDynamic, pendingPartialVerse);
        parsedLines.push(res.text);
        if (res.usedDynamic) pendingDynamic = null;
        if (res.usedPartialVerse) pendingPartialVerse = null;
      }
      allStanzas.push(parsedLines);
    }
  }

  return allStanzas;
}

function getPsalmTitleFromInput(psalmInput: AbcPsalmInput): string | undefined {
  if (!psalmInput) {
    return undefined;
  }
  if (isSelectionData(psalmInput)) {
    return psalmInput.title.psalmTitle || undefined;
  }
  return psalmInput.title || undefined;
}

const LYRIC_PREFIX_WITH_DYNAMICS_RE =
  /(^|[ \-*_|])(?:(\d+[ab]?)~(?:\((\w+)\))?|\((\w+)\))/g;
const LYRIC_PREFIX_VERSE_ONLY_RE = /(^|[ \-*_|])(\d+[ab]?)~/g;

function formatPrefixReplacement(
  fullLine: string,
  matchLen: number,
  offset: number,
  sep: string,
  verse: string | undefined,
  dynamic: string | undefined,
): string {
  const prefix = dynamic ? `[${verse ?? ''}|${dynamic}]` : `[${verse}]`;
  const afterIdx = offset + matchLen;
  const hasFollowing = afterIdx < fullLine.length && fullLine[afterIdx] !== ' ';
  return `${sep}${prefix}${hasFollowing ? ' ' : ''}`;
}

function formatLyricLineWithPrefix(
  line: string,
  skipNotes: readonly number[],
  dynamics: boolean,
): string {
  const withSkips = addSkipNotesToLine(line, skipNotes);
  if (dynamics) {
    return withSkips.replace(
      LYRIC_PREFIX_WITH_DYNAMICS_RE,
      (
        match,
        sep: string,
        verse: string | undefined,
        dynWithVerse: string | undefined,
        dynOnly: string | undefined,
        offset: number,
      ) =>
        formatPrefixReplacement(
          withSkips,
          match.length,
          offset,
          sep,
          verse,
          dynWithVerse ?? dynOnly,
        ),
    );
  }
  return withSkips.replace(
    LYRIC_PREFIX_VERSE_ONLY_RE,
    (match, sep: string, verse: string, offset: number) =>
      formatPrefixReplacement(withSkips, match.length, offset, sep, verse, undefined),
  );
}

function addSkipNotesToLine(line: string, skipNotes: readonly number[]): string {
  if (skipNotes.length === 0) {
    return line;
  }
  const skipSet = new Set(skipNotes);
  let out = line;
  let syl = 0;
  let i = 0;
  while (i < out.length) {
    const ch = out[i];
    if (ch === ' ' || ch === '-' || ch === '*') {
      syl += 1;
      if (skipSet.has(syl)) {
        i += 1;
        out = `${out.slice(0, i)}~ ${out.slice(i)}`;
      }
    }
    i += 1;
  }
  return out;
}

function sliceLyricBeats(
  rawLyricLine: string,
  beatSpec: string,
  metreLineLen: number,
): string {
  let startBeat = 1;
  let endBeat: number | null = null;

  if (!beatSpec.includes('-')) {
    const single = ONE_CHAR_BASE.indexOf(beatSpec);
    if (single !== -1) {
      startBeat = single;
      endBeat = single;
    }
  } else {
    const [startStr = '', endStr = ''] = beatSpec.split('-');
    if (startStr.length > 0) {
      const idx = ONE_CHAR_BASE.indexOf(startStr);
      startBeat = idx !== -1 ? idx : 1;
    }
    if (endStr.length > 0) {
      const idx = ONE_CHAR_BASE.indexOf(endStr);
      endBeat = idx !== -1 ? idx : null;
    }
  }

  let lyricLine = rawLyricLine;
  let startBeatIndex = 0;
  let endBeatIndex: number | undefined;
  let beat = 1;
  let spaceWillBreak = true;
  let beatAdded = true;
  let beatsFull = false;

  for (let j = 0; j < lyricLine.length; j++) {
    const ch = lyricLine[j];
    const addBeat = (): boolean => {
      if (endBeat !== null && beat === endBeat) {
        endBeatIndex = j + 1;
        beat += 1;
        return true;
      }
      spaceWillBreak = false;
      beat += 1;
      beatAdded = true;
      if (beat === metreLineLen) {
        beatsFull = true;
      }
      return false;
    };

    if (ch === ' ') {
      if (spaceWillBreak) {
        if (beatsFull) {
          lyricLine = `${lyricLine.slice(0, j)}~${lyricLine.slice(j + 1)}`;
        }
        if (addBeat()) {
          break;
        }
      }
    } else if (ch === '-') {
      if (beatsFull) {
        lyricLine = `${lyricLine.slice(0, j)}${lyricLine.slice(j + 1)}`;
        j -= 1;
      }
      if (addBeat()) {
        break;
      }
    } else {
      spaceWillBreak = true;
      if (beatAdded) {
        beatAdded = false;
        if (beat === startBeat) {
          startBeatIndex = j;
        }
      }
    }
  }

  const expectedLength = endBeat ?? metreLineLen;
  while (beat < expectedLength) {
    beat += 1;
    lyricLine += '*';
  }

  return lyricLine.slice(startBeatIndex, endBeatIndex);
}

function getSystemVoiceContent(system: TuneSystemData, voice: string): string {
  switch (voice.toLowerCase()) {
    case 's':
      return system.s;
    case 'a':
      return system.a;
    case 't':
      return system.t;
    case 'b':
      return system.b;
    default:
      return system.s;
  }
}

function formatSystemPart(
  rawContent: string,
  showWords: boolean,
  rawLineNums: string,
  psalmText: readonly (readonly string[])[] | null,
  tuneData: TuneData,
  dynamics: boolean,
): string {
  const skipNotes: number[] = [];

  if (showWords) {
    let sylNum = 0;
    for (let j = 0; j < rawContent.length; j++) {
      const ch = rawContent[j]!;
      if (ch === '!') {
        const nextBang = rawContent.indexOf('!', j + 1);
        if (nextBang === -1) {
          break;
        }
        j = nextBang;
      } else if (NOTES.has(ch)) {
        sylNum += 1;
      } else if (ch === '\\') {
        skipNotes.push(sylNum);
      }
    }
  }

  const content = rawContent.replaceAll('\\', '');
  if (!showWords || !psalmText) {
    return content;
  }

  const lineNums: number[] = [];
  const lineNumsBeats: string[] = [];
  for (let i = 0; i < rawLineNums.length; i++) {
    const ch = rawLineNums[i]!;
    if (ch === '(') {
      const closeIdx = rawLineNums.indexOf(')', i + 1);
      if (closeIdx === -1) {
        break;
      }
      if (lineNumsBeats.length > 0) {
        lineNumsBeats[lineNumsBeats.length - 1] = rawLineNums.slice(i + 1, closeIdx);
      }
      i = closeIdx;
    } else {
      const baseIdx = ONE_CHAR_BASE.indexOf(ch);
      if (baseIdx > 0) {
        lineNums.push(baseIdx - 1);
        lineNumsBeats.push('-');
      }
    }
  }

  const isDouble = tuneData.metre.doubleType !== 'Single';
  const metreBeats = METRE_BEATS[tuneData.metre.metre];
  let words = '';

  for (let stanzaI = 0; stanzaI < psalmText.length; stanzaI++) {
    if (isDouble && stanzaI % 2 === 1) {
      continue;
    }

    let line = '';
    for (let i = 0; i < lineNums.length; i++) {
      let lineId = lineNums[i]!;
      let stanzaOffset = 0;
      const baseStanza = psalmText[stanzaI]!;

      if (lineId >= baseStanza.length) {
        lineId -= baseStanza.length;
        stanzaOffset = 1;
      }

      const targetStanza = psalmText[stanzaI + stanzaOffset];
      if (!targetStanza || lineId >= targetStanza.length) {
        continue;
      }

      const lyricRaw = targetStanza[lineId]!;
      const slurBonus = rawContent.endsWith('\t') && i === lineNums.length - 1 ? 1 : 0;
      const metreLineLen = (metreBeats[lineId] ?? 8) + slurBonus;
      const sliced = sliceLyricBeats(lyricRaw, lineNumsBeats[i] ?? '-', metreLineLen);
      line += `${sliced.replaceAll('_', '~\u0332')} `;
    }

    words += `\nw:${formatLyricLineWithPrefix(line, skipNotes, dynamics)}`;
  }

  return content + words;
}

/**
 * Builds a complete ABC notation string from parsed {@link TuneData} and optional
 * psalm data. Pure and immutable: never mutates `tuneData`, `psalmInput`, or globals.
 */
export function buildAbc(
  tuneData: TuneData,
  psalmInput?: AbcPsalmInput,
  options?: Partial<AbcBuildOptions>,
): string {
  const opts = resolveAbcBuildOptions(options);
  const integrate = opts.integrate && psalmInput != null;
  const psalmText = integrate ? parseStaffPsalmStanzas(psalmInput, opts) : null;
  const psalmTitle = getPsalmTitleFromInput(psalmInput);

  const { score, parts } = calcStaffFormat(opts.staffFormat);
  const metreStr = formatTuneMetre(tuneData.metre);

  let header = 'X:1';
  if (psalmTitle && !opts.hideTitle && !opts.hidePsalmTitle) {
    header += `\nT:${psalmTitle}`;
  }
  if (!opts.hideTitle && !opts.hideTuneTitle) {
    header += `\nT:${tuneData.title}`;
  }
  if (!opts.hideMetre) {
    header += `\nR:${metreStr}`;
  }
  if (!opts.hideComposer) {
    header += `\nC:${tuneData.composer}`;
    header += `\nO:${tuneData.origin}`;
  }
  header += `\n${tuneData.abcHeader}\n${score}`;

  const systems = tuneData.systems.map((system) => {
    let staff = '';
    for (const partSpec of parts) {
      const voice = partSpec.part.toLowerCase();
      const showWords = psalmText !== null && partSpec.showWords;
      staff += `[V:${partSpec.part}${partSpec.num}] ${formatSystemPart(
        getSystemVoiceContent(system, voice),
        showWords,
        getWordsForVoice(system.words, voice),
        psalmText,
        tuneData,
        opts.dynamics,
      )}\n`;
    }
    return staff;
  });

  return `${header}${systems.join('')}${ABC_ATTRIBUTION_LINE}\n`;
}
