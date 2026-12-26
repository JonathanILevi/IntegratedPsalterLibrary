import { formatTuneMetre } from '@integrated-psalter/data/metre';
import { loadPsalm } from '@integrated-psalter/data/psalm';
import { getTuneInfo, loadTune } from '@integrated-psalter/data/tune';
import {
  buildAbc,
  PlaybackState,
  renderAnimatedStaff,
  type AnimatedStaffResult,
  type LordsNameStyle,
  type StaffPsalmSpec,
} from '@integrated-psalter/render-staff';
import {
  formatConcreteSelection,
  parseConcreteSelection,
  type ConcreteSelection,
} from '@integrated-psalter/selection/concrete';

if (!('switch' in HTMLInputElement.prototype)) {
  document.documentElement.classList.add('no-native-switch');
}

const PRESETS: readonly { readonly label: string; readonly query: string }[] = [
  { label: 'Ps 23; Belmont Irish', query: 'Psalm 23:1-4; Belmont Irish' },
  { label: 'Ps 100a; Old 100th Irish', query: 'Psalm 100a; Old 100th Irish' },
  { label: 'Ps 148a; Darwall Irish', query: 'Psalm 148a; Darwall Irish' },
  { label: 'Ps 101:1-2a; Abbey FCC', query: 'Psalm 101:1-2a; Abbey FCC' },
  { label: 'Ps 101:2b-3; Abbey FCC', query: 'Psalm 101:2b-3; Abbey FCC' },
  { label: 'Ps 23; All Saints New (CMD)', query: 'Psalm 23; All Saints New' },
  { label: 'Ps 100a; Aberfeldy (LMR)', query: 'Psalm 100a; Aberfeldy' },
  { label: 'Ps 119 p:1; Crimond FCC', query: 'Psalm 119 p:1; Crimond FCC' },
  { label: 'Belmont Irish (Tune Only)', query: 'Belmont Irish' },
  { label: 'Ps 67a; Boylston (SM)', query: 'Psalm 67a; Boylston' },
];

const FORMAT_PRESETS = ['swa tb', 'sw a tb', 'sw', 'sa tb', 'sw a t b'] as const;

const selectionInput = document.getElementById('selection-input') as HTMLInputElement;
const presetsGrid = document.getElementById('presets-grid') as HTMLDivElement;
const formatPresetsGrid = document.getElementById('format-presets') as HTMLDivElement;
const headerStatusBadge = document.getElementById('header-status-badge') as HTMLSpanElement;
const queryValidBadge = document.getElementById('query-valid-badge') as HTMLSpanElement;
const themeToggleBtn = document.getElementById('theme-toggle-btn') as HTMLButtonElement;
const stageContent = document.getElementById('stage-content') as HTMLDivElement;
const errorBannerContainer = document.getElementById('error-banner-container') as HTMLDivElement;
const staffPaper = document.getElementById('staff-paper') as HTMLDivElement;
const abcOutput = document.getElementById('abc-output') as HTMLElement;
const detailsOutput = document.getElementById('details-output') as HTMLDivElement;

const inputStaffFormat = document.getElementById('input-staff-format') as HTMLInputElement;
const inputSynthFormat = document.getElementById('input-synth-format') as HTMLInputElement;
const inputStaffWidth = document.getElementById('input-staff-width') as HTMLInputElement;
const inputScale = document.getElementById('input-scale') as HTMLInputElement;
const scaleLabel = document.getElementById('scale-label') as HTMLSpanElement;
const toggleOneSvg = document.getElementById('toggle-one-svg') as HTMLInputElement;

const toggleIntegrate = document.getElementById('toggle-integrate') as HTMLInputElement;
const toggleDynamics = document.getElementById('toggle-dynamics') as HTMLInputElement;
const toggleProno = document.getElementById('toggle-prono') as HTMLInputElement;
const toggleSelahs = document.getElementById('toggle-selahs') as HTMLInputElement;
const selectLordsName = document.getElementById('select-lords-name') as HTMLSelectElement;
const toggleHideTitle = document.getElementById('toggle-hide-title') as HTMLInputElement;
const toggleHidePsalmTitle = document.getElementById('toggle-hide-psalm-title') as HTMLInputElement;
const toggleHideTuneTitle = document.getElementById('toggle-hide-tune-title') as HTMLInputElement;
const toggleHideMetre = document.getElementById('toggle-hide-metre') as HTMLInputElement;
const toggleHideComposer = document.getElementById('toggle-hide-composer') as HTMLInputElement;

const playPauseBtn = document.getElementById('play-pause-btn') as HTMLButtonElement;
const stopBtn = document.getElementById('stop-btn') as HTMLButtonElement;
const toggleLoop = document.getElementById('toggle-loop') as HTMLInputElement;
const playbackStateBadge = document.getElementById('playback-state-badge') as HTMLSpanElement;
const copyAbcBtn = document.getElementById('copy-abc-btn') as HTMLButtonElement;

const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
const panels = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'));

let paperIsParchment = true;
let activeResult: AnimatedStaffResult | null = null;
let lastAbc = '';
let requestSeq = 0;

function selectTab(targetTab: HTMLButtonElement): void {
  const targetIdx = tabs.indexOf(targetTab);
  if (targetIdx === -1) return;
  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i]!;
    const panel = panels[i]!;
    const selected = i === targetIdx;
    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    tab.tabIndex = selected ? 0 : -1;
    if (selected) {
      panel.removeAttribute('hidden');
      panel.tabIndex = 0;
    } else {
      panel.setAttribute('hidden', 'until-found');
      panel.removeAttribute('tabindex');
    }
  }
}

for (let i = 0; i < tabs.length; i++) {
  const tab = tabs[i]!;
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (ev: KeyboardEvent) => {
    let nextIdx: number | null = null;
    if (ev.key === 'ArrowRight') nextIdx = (i + 1) % tabs.length;
    else if (ev.key === 'ArrowLeft') nextIdx = (i - 1 + tabs.length) % tabs.length;
    else if (ev.key === 'Home') nextIdx = 0;
    else if (ev.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx !== null) {
      ev.preventDefault();
      const nextTab = tabs[nextIdx]!;
      selectTab(nextTab);
      nextTab.focus();
    }
  });
  panels[i]!.addEventListener('beforematch', () => selectTab(tab));
}

function showError(label: string, message: string): void {
  const banner = document.createElement('div');
  banner.className = 'error-banner';
  const strong = document.createElement('strong');
  strong.textContent = `${label} `;
  banner.append(strong, document.createTextNode(message));
  errorBannerContainer.replaceChildren(banner);
}

function clearError(): void {
  errorBannerContainer.replaceChildren();
}

function updatePlaybackUi(state: PlaybackState): void {
  playbackStateBadge.textContent = state;
  if (state === PlaybackState.Playing || state === PlaybackState.Priming) {
    playPauseBtn.textContent = '⏸ Pause';
  } else {
    playPauseBtn.textContent = '▶ Play';
  }
}

function disposeActive(): void {
  if (activeResult) {
    activeResult.dispose();
    activeResult = null;
  }
  playPauseBtn.disabled = true;
  stopBtn.disabled = true;
  updatePlaybackUi(PlaybackState.Stopped);
}

function addInfoRow(tbody: HTMLTableSectionElement, label: string, value: string): void {
  const tr = document.createElement('tr');
  const td1 = document.createElement('td');
  td1.textContent = label;
  const td2 = document.createElement('td');
  td2.textContent = value;
  tr.append(td1, td2);
  tbody.appendChild(tr);
}

function renderDetails(sel: ConcreteSelection | null): void {
  const frag = document.createDocumentFragment();

  const selCard = document.createElement('div');
  selCard.className = 'debug-card';
  const selTitle = document.createElement('div');
  selTitle.className = 'debug-card-title';
  selTitle.textContent = 'ConcreteSelection';
  selCard.appendChild(selTitle);

  if (sel) {
    const table = document.createElement('table');
    table.className = 'info-table';
    const tbody = document.createElement('tbody');
    addInfoRow(tbody, 'Formatted', formatConcreteSelection(sel));
    addInfoRow(tbody, 'Psalm Title', sel.psalmTitle?.psalmTitle ?? 'None');
    addInfoRow(tbody, 'Portions', String(sel.portions.length));
    addInfoRow(tbody, 'Tune Slug', sel.tune ?? 'None');
    table.appendChild(tbody);
    selCard.appendChild(table);
  } else {
    selCard.appendChild(document.createTextNode('No valid selection'));
  }
  frag.appendChild(selCard);

  const tuneCard = document.createElement('div');
  tuneCard.className = 'debug-card';
  const tuneTitle = document.createElement('div');
  tuneTitle.className = 'debug-card-title';
  tuneTitle.textContent = 'Tune Metadata';
  tuneCard.appendChild(tuneTitle);

  if (sel?.tune) {
    const info = getTuneInfo(sel.tune);
    const table = document.createElement('table');
    table.className = 'info-table';
    const tbody = document.createElement('tbody');
    addInfoRow(tbody, 'Name', info.name);
    addInfoRow(tbody, 'Metre', formatTuneMetre(info.metre));
    addInfoRow(tbody, 'Double Type', info.metre.doubleType);
    addInfoRow(tbody, 'Repeat', info.metre.repeat ? 'Yes' : 'No');
    addInfoRow(tbody, 'Composer', info.composer || '—');
    addInfoRow(tbody, 'Origin', info.origin || '—');
    table.appendChild(tbody);
    tuneCard.appendChild(table);
  } else {
    tuneCard.appendChild(document.createTextNode('No tune selected'));
  }
  frag.appendChild(tuneCard);

  detailsOutput.replaceChildren(frag);
}

async function refresh(): Promise<void> {
  const mySeq = ++requestSeq;
  disposeActive();

  const trimmed = selectionInput.value.trim();
  if (trimmed.length === 0) {
    clearError();
    headerStatusBadge.className = '';
    headerStatusBadge.textContent = '';
    queryValidBadge.className = '';
    queryValidBadge.textContent = '';
    staffPaper.replaceChildren();
    lastAbc = '';
    abcOutput.textContent = '';
    renderDetails(null);
    return;
  }

  let sel: ConcreteSelection;
  try {
    sel = parseConcreteSelection(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    headerStatusBadge.className = 'badge-pill badge-danger';
    headerStatusBadge.textContent = 'Invalid Selection';
    queryValidBadge.className = 'badge-pill badge-danger';
    queryValidBadge.textContent = 'Error';
    showError('Selection Parse Error:', msg);
    renderDetails(null);
    return;
  }

  renderDetails(sel);

  if (!sel.tune) {
    headerStatusBadge.className = 'badge-pill badge-warning';
    headerStatusBadge.textContent = 'No Tune';
    queryValidBadge.className = 'badge-pill badge-warning';
    queryValidBadge.textContent = 'No Tune';
    showError('Staff Error:', 'Selection must include a tune to render staff notation.');
    staffPaper.replaceChildren();
    lastAbc = '';
    abcOutput.textContent = '';
    return;
  }

  headerStatusBadge.className = 'badge-pill badge-verified';
  headerStatusBadge.textContent = sel.tune;
  queryValidBadge.className = 'badge-pill badge-verified';
  queryValidBadge.textContent = 'Valid';
  clearError();

  const staffWidth = Number.parseInt(inputStaffWidth.value, 10);
  const scale = Number.parseFloat(inputScale.value);

  try {
    const integrate = toggleIntegrate.checked;
    const wantPsalms = integrate && sel.portions.length > 0;
    const [tuneData, psalmDatas] = await Promise.all([
      loadTune(sel.tune),
      wantPsalms
        ? Promise.all(sel.portions.map((portion) => loadPsalm(portion.psalm)))
        : Promise.resolve(null),
    ]);
    const psalmSpec: StaffPsalmSpec | null = psalmDatas
      ? {
          title: sel.psalmTitle?.psalmTitle,
          portions: sel.portions.map((portion, idx) => ({
            psalmData: psalmDatas[idx]!,
            stanzaFrom: portion.stanzaRange.start,
            stanzaTo: portion.stanzaRange.end,
          })),
        }
      : null;

    const abc = buildAbc(tuneData, psalmSpec, {
      staffFormat: inputStaffFormat.value.trim() || 'swa tb',
      integrate,
      dynamics: toggleDynamics.checked,
      pronoMarks: toggleProno.checked,
      selahs: toggleSelahs.checked,
      lordsName: selectLordsName.value as LordsNameStyle,
      hideTitle: toggleHideTitle.checked,
      hidePsalmTitle: toggleHidePsalmTitle.checked,
      hideTuneTitle: toggleHideTuneTitle.checked,
      hideMetre: toggleHideMetre.checked,
      hideComposer: toggleHideComposer.checked,
    });
    const synthFormat = inputSynthFormat.value.trim() || 'satb';
    const result = await renderAnimatedStaff(
      abc,
      () => buildAbc(tuneData, null, { integrate: false, staffFormat: synthFormat }),
      {
        staffWidth: Number.isFinite(staffWidth) ? Math.max(300, staffWidth) : 960,
        oneSvgPerLine: toggleOneSvg.checked,
      },
      {
        staffFormat: synthFormat,
      },
    );

    if (mySeq !== requestSeq) {
      result.dispose();
      return;
    }

    result.element.style.setProperty('zoom', String(Number.isFinite(scale) ? scale : 1));
    activeResult = result;
    activeResult.controller.loop = toggleLoop.checked;
    activeResult.controller.addEventListener('statechange', (ev) => {
      const detail = (ev as CustomEvent<PlaybackState>).detail;
      updatePlaybackUi(detail);
    });

    staffPaper.replaceChildren(result.element);
    lastAbc = result.abc;
    abcOutput.textContent = result.abc;
    playPauseBtn.disabled = false;
    stopBtn.disabled = false;
  } catch (err) {
    if (mySeq !== requestSeq) return;
    const msg = err instanceof Error ? err.message : String(err);
    showError('Render Error:', msg);
    staffPaper.replaceChildren();
  }
}

function renderPresets(): void {
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-chip';
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      selectionInput.value = preset.query;
      void refresh();
    });
    presetsGrid.appendChild(btn);
  }

  for (const fmt of FORMAT_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-chip';
    btn.textContent = fmt;
    btn.addEventListener('click', () => {
      inputStaffFormat.value = fmt;
      void refresh();
    });
    formatPresetsGrid.appendChild(btn);
  }
}

themeToggleBtn.addEventListener('click', () => {
  paperIsParchment = !paperIsParchment;
  stageContent.classList.toggle('dark-mode-preview', !paperIsParchment);
  themeToggleBtn.textContent = paperIsParchment ? '🌙 Dark Paper' : '📜 Parchment';
});

inputScale.addEventListener('input', () => {
  const scale = Number.parseFloat(inputScale.value);
  scaleLabel.textContent = scale.toFixed(2);
  activeResult?.element.style.setProperty('zoom', String(scale));
});

playPauseBtn.addEventListener('click', () => activeResult?.controller.togglePlay());
stopBtn.addEventListener('click', () => activeResult?.controller.stop());
toggleLoop.addEventListener('change', () => {
  if (activeResult) {
    activeResult.controller.loop = toggleLoop.checked;
  }
});

copyAbcBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(lastAbc);
    copyAbcBtn.textContent = '✓ Copied!';
    window.setTimeout(() => {
      copyAbcBtn.textContent = '📋 Copy ABC';
    }, 1800);
  } catch {
    copyAbcBtn.textContent = 'Copy failed';
  }
});

selectionInput.addEventListener('input', () => void refresh());
for (const control of [
  inputStaffFormat,
  inputSynthFormat,
  inputStaffWidth,
  toggleOneSvg,
  toggleIntegrate,
  toggleDynamics,
  toggleProno,
  toggleSelahs,
  selectLordsName,
  toggleHideTitle,
  toggleHidePsalmTitle,
  toggleHideTuneTitle,
  toggleHideMetre,
  toggleHideComposer,
]) {
  control.addEventListener('change', () => void refresh());
}

renderPresets();
scaleLabel.textContent = Number.parseFloat(inputScale.value).toFixed(2);
void refresh();
