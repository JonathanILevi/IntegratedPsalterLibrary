import {
  getPsalmInfo,
  isPsalmName,
  PSALM_119_PARTS,
  psalmNeedsVersion,
  psalmVersionMetres,
} from '@integrated-psalter/data/psalm';
import { getTuneInfo, TUNE_SLUGS } from '@integrated-psalter/data/tune';
import {
  ClearTarget,
  clearTarget,
  FocusType,
  getContext,
  getContextRaw,
  modifyFocus,
  RemoveTarget,
  removeTarget,
} from '@integrated-psalter/selection/context';
import { parseCst } from '@integrated-psalter/selection/cst';
import { normalizeString } from '@integrated-psalter/selection/normalize';
import {
  attachPlainTextPasteAndSingleLine,
  extractTuneBaseName,
  getCursorOffset,
  getTuneVariations,
  renderSyntaxHighlightedEditor,
  setCursorOffset,
} from './shared.js';

const PRESETS = [
  'Psalm 23:1-4; Belmont Irish',
  'Psalm 100a:1-5; Old 100th Irish',
  'Psalm 119 p1-3',
  'Psalm 3:7-5:6',
  'Psalm 23, 100b:1-2; Abbey FCC',
] as const;

let selectionText: string = PRESETS[0];
let cursorOffset = 0;
let isSyncing = false;

const liveTitleEl = document.getElementById('liveTitle') as HTMLDivElement;
const presetButtonsEl = document.getElementById('preset-buttons') as HTMLDivElement;
const cursorBadgeEl = document.getElementById('cursor-badge') as HTMLSpanElement;
const focusBadgeEl = document.getElementById('focus-badge') as HTMLSpanElement;

const psalmMenu = document.getElementById('psalmMenu') as HTMLSelectElement;
const partMenu = document.getElementById('partMenu') as HTMLSelectElement;
const versionMenu = document.getElementById('versionMenu') as HTMLSelectElement;
const verseFromMenu = document.getElementById('verseFromMenu') as HTMLSelectElement;
const verseToMenu = document.getElementById('verseToMenu') as HTMLSelectElement;
const tuneMenu = document.getElementById('tuneMenu') as HTMLInputElement;
const tuneOptionsList = document.getElementById('tune-options') as HTMLDataListElement;
const tuneVariationMenu = document.getElementById('tuneVariationMenu') as HTMLSelectElement;

const psalmMenuGroup = document.getElementById('psalmMenuGroup') as HTMLDivElement;
const partMenuGroup = document.getElementById('partMenuGroup') as HTMLDivElement;
const versionMenuGroup = document.getElementById('versionMenuGroup') as HTMLDivElement;
const verseFromMenuGroup = document.getElementById('verseFromMenuGroup') as HTMLDivElement;
const verseToMenuGroup = document.getElementById('verseToMenuGroup') as HTMLDivElement;
const tuneMenuGroup = document.getElementById('tuneMenuGroup') as HTMLDivElement;
const tuneVariationMenuGroup = document.getElementById('tuneVariationMenuGroup') as HTMLDivElement;

const contextJsonEl = document.getElementById('context-json') as HTMLPreElement;
const rawContextJsonEl = document.getElementById('raw-context-json') as HTMLPreElement;
const loggerEl = document.getElementById('logger') as HTMLDivElement;
const replaceToggle = document.getElementById('replace-toggle') as HTMLInputElement;

function log(message: string): void {
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  const time = new Date().toLocaleTimeString();
  entry.textContent = `[${time}] ${message}`;
  loggerEl.prepend(entry);
}

function populateStaticMenus(): void {
  for (let n = 1; n <= 150; n++) {
    const key = String(n);
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = psalmNeedsVersion(key) ? `Psalm ${n} (a/b)` : `Psalm ${n}`;
    psalmMenu.appendChild(opt);
  }

  for (let i = 0; i < PSALM_119_PARTS.length; i++) {
    const part = PSALM_119_PARTS[i]!;
    const opt = document.createElement('option');
    opt.value = String(i + 1);
    opt.textContent = `${i + 1} — ${part.name}`;
    partMenu.appendChild(opt);
  }

  const tuneNames = TUNE_SLUGS.map((slug) => getTuneInfo(slug).name).sort((a, b) =>
    a.localeCompare(b),
  );
  const frag = document.createDocumentFragment();
  for (const name of tuneNames) {
    const opt = document.createElement('option');
    opt.value = name;
    frag.appendChild(opt);
  }
  tuneOptionsList.appendChild(frag);
}

function renderPresets(): void {
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-preset';
    btn.textContent = preset;
    btn.addEventListener('click', () => {
      selectionText = preset;
      cursorOffset = 0;
      renderSyntaxHighlightedEditor(liveTitleEl, selectionText, null);
      syncFromEditor('Preset');
    });
    presetButtonsEl.appendChild(btn);
  }
}

function updateFocusHighlight(focus: FocusType | null): void {
  const groups = [
    psalmMenuGroup,
    partMenuGroup,
    versionMenuGroup,
    verseFromMenuGroup,
    verseToMenuGroup,
    tuneMenuGroup,
    tuneVariationMenuGroup,
  ];
  for (const group of groups) {
    group.classList.remove('focused');
  }
  switch (focus) {
    case 'Psalm':
      psalmMenuGroup.classList.add('focused');
      break;
    case 'Part':
      partMenuGroup.classList.add('focused');
      break;
    case 'Version':
      versionMenuGroup.classList.add('focused');
      break;
    case 'FromVerse':
      verseFromMenuGroup.classList.add('focused');
      break;
    case 'ToVerse':
      verseToMenuGroup.classList.add('focused');
      break;
    case 'Tune':
      tuneMenuGroup.classList.add('focused');
      break;
  }
}

function resetSelectOptions(select: HTMLSelectElement): void {
  const emptyOpt = document.createElement('option');
  emptyOpt.value = '';
  emptyOpt.textContent = '--';
  select.replaceChildren(emptyOpt);
}

function syncFromEditor(reason?: string): void {
  isSyncing = true;
  const cst = parseCst(selectionText);
  const ctx = getContext(cst, cursorOffset);
  const rawCtx = getContextRaw(cst, cursorOffset);

  cursorBadgeEl.textContent = `Cursor: ${cursorOffset}`;
  focusBadgeEl.textContent = `Focus: ${ctx.focus ?? '—'}`;
  contextJsonEl.textContent = JSON.stringify(ctx, null, 2);
  rawContextJsonEl.textContent = JSON.stringify(rawCtx, null, 2);

  updateFocusHighlight(ctx.focus);

  partMenuGroup.hidden = true;
  versionMenuGroup.hidden = true;
  tuneVariationMenuGroup.hidden = true;

  const psalmStr = ctx.psalm;
  if (psalmStr !== null && psalmStr.length > 0) {
    const cleanNum = psalmStr.replace(/[ab]$/i, '');
    const suffixMatch = /([ab])$/i.exec(psalmStr);
    const versionLetter = suffixMatch ? suffixMatch[1]!.toLowerCase() : '';

    psalmMenu.value = psalmMenu.querySelector(`option[value="${CSS.escape(cleanNum)}"]`)
      ? cleanNum
      : '';

    if (cleanNum === '119') {
      partMenuGroup.hidden = false;
      partMenu.value = ctx.portion?.kind === 'part' ? ctx.portion.part : '';
    }

    if (psalmNeedsVersion(cleanNum)) {
      versionMenuGroup.hidden = false;
      const metres = psalmVersionMetres(cleanNum);
      resetSelectOptions(versionMenu);
      const optA = document.createElement('option');
      optA.value = 'a';
      optA.textContent = metres ? `a — First (${metres[0]})` : 'a — First';
      const optB = document.createElement('option');
      optB.value = 'b';
      optB.textContent = metres ? `b — Second (${metres[1]})` : 'b — Second';
      versionMenu.append(optA, optB);
      versionMenu.value = versionLetter;
    }

    const resolvedCandidate = psalmNeedsVersion(cleanNum)
      ? `${cleanNum}${versionLetter === 'b' ? 'b' : 'a'}`
      : cleanNum;

    resetSelectOptions(verseFromMenu);
    resetSelectOptions(verseToMenu);

    if (isPsalmName(resolvedCandidate)) {
      const info = getPsalmInfo(resolvedCandidate);
      for (const v of info.fromVerses) {
        const opt = document.createElement('option');
        opt.value = v;
        opt.textContent = v;
        verseFromMenu.appendChild(opt);
      }

      const activeFrom = ctx.portion?.kind === 'verses' ? ctx.portion.from : '';
      let toVerses: readonly string[] = info.toVerses;
      if (activeFrom.length > 0) {
        const fromIdx = info.fromVerses.indexOf(activeFrom);
        if (fromIdx !== -1) {
          toVerses = info.toVerses.slice(fromIdx);
        }
      }

      for (const v of toVerses) {
        const opt = document.createElement('option');
        opt.value = v;
        opt.textContent = v;
        verseToMenu.appendChild(opt);
      }

      verseFromMenu.value = activeFrom;
      verseToMenu.value =
        ctx.portion?.kind === 'verses' && ctx.portion.to !== null ? ctx.portion.to : '';
    }
  } else {
    psalmMenu.value = '';
    resetSelectOptions(verseFromMenu);
    resetSelectOptions(verseToMenu);
  }

  const tuneStr = ctx.tune ?? '';
  tuneMenu.value = tuneStr;
  if (tuneStr.length > 0) {
    const baseName = extractTuneBaseName(tuneStr);
    const variations = getTuneVariations(baseName);
    if (variations.length > 1) {
      tuneVariationMenuGroup.hidden = false;
      resetSelectOptions(tuneVariationMenu);
      for (const variant of variations) {
        const opt = document.createElement('option');
        opt.value = variant;
        opt.textContent = variant;
        if (variant.toLowerCase() === tuneStr.toLowerCase()) {
          opt.selected = true;
        }
        tuneVariationMenu.appendChild(opt);
      }
    }
  }

  if (reason) {
    log(`${reason} | cursor=${cursorOffset} | ${JSON.stringify(ctx)}`);
  }

  isSyncing = false;
}

function applyFocusEdit(focus: FocusType, value: string, sourceLabel: string): void {
  if (isSyncing) {
    return;
  }
  const cst = parseCst(selectionText);
  const replace = replaceToggle.checked;
  const result = modifyFocus(cst, focus, value, cursorOffset, { replace });
  selectionText = result.text;
  cursorOffset = result.cursor;
  renderSyntaxHighlightedEditor(liveTitleEl, selectionText, null);
  syncFromEditor(`${sourceLabel} -> "${value}"${replace ? ' (replace)' : ''}`);
}

function applyClear(target: ClearTarget): void {
  const cst = parseCst(selectionText);
  const result = clearTarget(cst, target, cursorOffset);
  selectionText = result.text;
  cursorOffset = result.cursor;
  renderSyntaxHighlightedEditor(liveTitleEl, selectionText, null);
  syncFromEditor(`clearTarget(${target})`);
}

function applyRemove(target: RemoveTarget): void {
  const cst = parseCst(selectionText);
  const result = removeTarget(cst, target, cursorOffset);
  selectionText = result.text;
  cursorOffset = result.cursor;
  renderSyntaxHighlightedEditor(liveTitleEl, selectionText, null);
  syncFromEditor(`removeTarget(${target})`);
}

function handleEditorInput(): void {
  cursorOffset = getCursorOffset(liveTitleEl);
  selectionText = liveTitleEl.textContent ?? '';
  renderSyntaxHighlightedEditor(liveTitleEl, selectionText, null);
  setCursorOffset(liveTitleEl, cursorOffset);
  syncFromEditor('Input');
}

function handleCaretMove(): void {
  const nextCursor = getCursorOffset(liveTitleEl);
  if (nextCursor !== cursorOffset) {
    cursorOffset = nextCursor;
    syncFromEditor();
  }
}

liveTitleEl.addEventListener('input', handleEditorInput);
attachPlainTextPasteAndSingleLine(liveTitleEl, handleEditorInput);
liveTitleEl.addEventListener('click', handleCaretMove);
liveTitleEl.addEventListener('keyup', handleCaretMove);
document.addEventListener('selectionchange', () => {
  if (document.activeElement === liveTitleEl) {
    handleCaretMove();
  }
});

psalmMenu.addEventListener('change', () =>
  applyFocusEdit(FocusType.Psalm, psalmMenu.value, 'Psalm Menu'),
);
partMenu.addEventListener('change', () =>
  applyFocusEdit(FocusType.Part, partMenu.value, 'Part Menu'),
);
versionMenu.addEventListener('change', () =>
  applyFocusEdit(FocusType.Version, versionMenu.value, 'Version Menu'),
);
verseFromMenu.addEventListener('change', () =>
  applyFocusEdit(FocusType.FromVerse, verseFromMenu.value, 'Verse From'),
);
verseToMenu.addEventListener('change', () =>
  applyFocusEdit(FocusType.ToVerse, verseToMenu.value, 'Verse To'),
);
tuneMenu.addEventListener('change', () =>
  applyFocusEdit(FocusType.Tune, tuneMenu.value, 'Tune Menu'),
);
tuneVariationMenu.addEventListener('change', () =>
  applyFocusEdit(FocusType.Tune, tuneVariationMenu.value, 'Tune Variation'),
);

document.getElementById('remove-psalm-btn')?.addEventListener('click', () =>
  applyRemove(RemoveTarget.Psalm),
);
document.getElementById('remove-verses-btn')?.addEventListener('click', () =>
  applyRemove(RemoveTarget.Verses),
);
document.getElementById('remove-verse-btn')?.addEventListener('click', () =>
  applyRemove(RemoveTarget.Verse),
);
document.getElementById('remove-tune-btn')?.addEventListener('click', () =>
  applyRemove(RemoveTarget.Tune),
);
document.getElementById('clear-psalm-btn')?.addEventListener('click', () =>
  applyClear(ClearTarget.Psalm),
);
document.getElementById('clear-verses-btn')?.addEventListener('click', () =>
  applyClear(ClearTarget.Verses),
);
document.getElementById('clear-tune-btn')?.addEventListener('click', () =>
  applyClear(ClearTarget.Tune),
);
document.getElementById('normalize-btn')?.addEventListener('click', () => {
  selectionText = normalizeString(selectionText);
  cursorOffset = selectionText.length;
  renderSyntaxHighlightedEditor(liveTitleEl, selectionText, null);
  syncFromEditor('Normalize');
});
document.getElementById('clear-log-btn')?.addEventListener('click', () => {
  loggerEl.replaceChildren();
});

populateStaticMenus();
renderPresets();
renderSyntaxHighlightedEditor(liveTitleEl, selectionText, null);
syncFromEditor('Initialized');
