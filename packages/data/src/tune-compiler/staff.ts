/** Result of compiling a single ABC staff voice line. */
export interface CompiledStaffLine {
  /** Compiled ABC voice line with `\` skip markers, trimmed for `.tune` files. */
  readonly line: string;
  /** Compiled ABC voice line retaining trailing `\t` when `extendedFe` is true (legacy `pabc.d` format). */
  readonly lineWithTab: string;
  /** Number of sung syllables (non-skipped notes) in this line. */
  readonly syllables: number;
  /** Whether the line ends with an extended feminine-ending slur/beam marker. */
  readonly extendedFe: boolean;
}

interface NoteInfo {
  lineIndex: number;
  length: number;
  slurred: number;
  beamed: number;
  ignored: boolean;
  beamBrakeFollowing: boolean;
  tiedToRight: boolean;
  tiedToLeft: boolean;
  noteSkipped: boolean;
}

function createNote(): NoteInfo {
  return {
    lineIndex: 0,
    length: 1,
    slurred: 0,
    beamed: 0,
    ignored: false,
    beamBrakeFollowing: false,
    tiedToRight: false,
    tiedToLeft: false,
    noteSkipped: false,
  };
}

function isAsciiDigit(ch: string | undefined): boolean {
  if (!ch) {
    return false;
  }
  const code = ch.charCodeAt(0);
  return code >= 0x30 && code <= 0x39;
}

function isNoteLetter(ch: string): boolean {
  switch (ch) {
    case 'a':
    case 'b':
    case 'c':
    case 'd':
    case 'e':
    case 'f':
    case 'g':
    case 'A':
    case 'B':
    case 'C':
    case 'D':
    case 'E':
    case 'F':
    case 'G':
      return true;
    default:
      return false;
  }
}

/**
 * Compiles a single ABC voice staff body (after `[V:X]`), inserting `\` before
 * notes that do not take a new syllable (ties, slurs, beams, or `"<("..."">)"`
 * ignored notes) and counting sung syllables.
 *
 * Faithful port of `compileStaffLine` from `tunesource/TuneDatabaseConverter/pabc.d`.
 */
export function compileStaffLine(rawBody: string): CompiledStaffLine {
  let line = rawBody.replaceAll('/2', '/');
  const notes: NoteInfo[] = [];
  let noteI = -1;

  function getNote(index: number): NoteInfo {
    if (index < 0) {
      return createNote();
    }
    while (index >= notes.length) {
      notes.push(createNote());
    }
    return notes[index]!;
  }

  function noteDone(index: number): void {
    const prev = getNote(index - 1);
    const curr = getNote(index);
    if (!prev.beamBrakeFollowing && prev.length < 1 && curr.length < 1) {
      if (prev.beamed === 0) {
        prev.beamed = 1;
      }
      curr.beamed = prev.beamed + 1;
    }
  }

  let slurDepth = 0;
  let numNotes = 0;
  let inChord = false;
  let inChordNoteHit = false;
  let afterSlash = false;
  let ignoring = false;
  let ignoreNext = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '(') {
      if (isAsciiDigit(line[i + 1])) {
        continue;
      }
      if (slurDepth === 0) {
        getNote(noteI + 1).slurred += 1;
      }
      slurDepth += 1;
    } else if (ch === ')') {
      slurDepth -= 1;
    } else if (ch === '[') {
      inChord = true;
      inChordNoteHit = false;
    } else if (ch === ']') {
      inChord = false;
    } else if (ch === '{') {
      while (i < line.length && line[i] !== '}') {
        i += 1;
      }
    } else if (ch === '-') {
      getNote(noteI).tiedToRight = true;
      getNote(noteI + 1).tiedToLeft = true;
    } else if (ch === '>') {
      getNote(noteI).length *= 1.5;
      getNote(noteI + 1).length *= 0.5;
    } else if (ch === '!') {
      const nextBang = line.indexOf('!', i + 1);
      if (nextBang !== -1) {
        i = nextBang;
      }
    } else if (ch === '/') {
      getNote(noteI).length *= 0.5;
      afterSlash = true;
    } else if (ch === ' ' || ch === '|') {
      getNote(noteI).beamBrakeFollowing = true;
    } else if (ch === '"' && line.startsWith('"<("', i)) {
      i += '"<("'.length - 1;
      ignoring = true;
    } else if (ch === '"' && line.startsWith('">)"', i)) {
      i += '">)"'.length - 1;
      ignoring = false;
      ignoreNext = true;
    } else if (isAsciiDigit(ch)) {
      let end = i;
      while (end < line.length && isAsciiDigit(line[end])) {
        end += 1;
      }
      const num = Number.parseInt(line.slice(i, end), 10);
      i = end - 1;
      if (num > 0) {
        if (afterSlash) {
          const divisor = Math.trunc(num / 2);
          if (divisor > 0) {
            getNote(noteI).length /= divisor;
          }
        } else {
          getNote(noteI).length *= num;
        }
      }
    } else if (isNoteLetter(ch)) {
      if (inChord && inChordNoteHit) {
        continue;
      }
      if (!inChordNoteHit) {
        inChordNoteHit = true;
      }
      noteDone(noteI);
      noteI += 1;
      numNotes += 1;
      const curr = getNote(noteI);
      curr.lineIndex = i;
      if (slurDepth > 0 && curr.slurred === 0) {
        curr.slurred = getNote(noteI - 1).slurred + 1;
      }
      if (ignoring || ignoreNext) {
        curr.ignored = true;
      }
      afterSlash = false;
      ignoreNext = false;
    }
  }

  noteDone(noteI);
  const actualNotes = notes.slice(0, numNotes);

  let syllables = 0;
  let addedLineLength = 0;
  for (const note of actualNotes) {
    note.lineIndex += addedLineLength;
    if (note.tiedToLeft || note.slurred > 1 || note.beamed > 1 || note.ignored) {
      note.noteSkipped = true;
      line = `${line.slice(0, note.lineIndex)}\\${line.slice(note.lineIndex)}`;
      addedLineLength += 1;
    } else {
      syllables += 1;
    }
  }

  let extendedFe = false;
  let lineWithTab = line;
  const lastNote = actualNotes.length > 0 ? actualNotes[actualNotes.length - 1] : undefined;
  if (lastNote && lastNote.noteSkipped && (lastNote.slurred > 1 || lastNote.beamed > 1)) {
    extendedFe = true;
    const stripped = `${line.slice(0, lastNote.lineIndex)}${line.slice(lastNote.lineIndex + 1)}`;
    line = stripped;
    lineWithTab = `${stripped}\t`;
  }

  return {
    line: line.trim(),
    lineWithTab: lineWithTab.trimEnd() === lineWithTab ? lineWithTab : lineWithTab,
    syllables,
    extendedFe,
  };
}
