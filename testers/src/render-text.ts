import { clearOfflineCache } from '@integrated-psalter/data';
import {
  renderText,
  type Indent666688,
  type StanzaGrouping,
  type TextRenderOptions,
} from '@integrated-psalter/render-text';
import {
  formatConcreteSelection,
  parseConcreteSelection,
  psalmTitleHeader,
  type ConcreteSelection,
} from '@integrated-psalter/selection/concrete';
import {
  fetchPsalmSelectionData,
  type PsalmSelectionData,
} from '@integrated-psalter/selection/data';
import { formatHtmlSnippet } from './shared.js';

if (!('switch' in HTMLInputElement.prototype)) {
  document.documentElement.classList.add('no-native-switch');
}

const PRESETS: readonly { readonly label: string; readonly query: string }[] = [
  { label: 'Ps 1 (CM)', query: 'Psalm 1' },
  { label: 'Ps 3 (Em-dash)', query: 'Psalm 3' },
  { label: 'Ps 23 (CM)', query: 'Psalm 23' },
  { label: 'Ps 23 + Tune', query: 'Psalm 23:1-3; Belmont Irish' },
  { label: 'Ps 100a (LM)', query: 'Psalm 100a' },
  { label: 'Ps 100b (CM 2nd)', query: 'Psalm 100b' },
  { label: 'Ps 119 Part 1', query: 'Psalm 119 p:1' },
  { label: 'Ps 119 Part 1-3', query: 'Psalm 119 p:1-3' },
  { label: 'Ps 148a (66 66 88)', query: 'Psalm 148a' },
  { label: 'Ps 23 Portions', query: 'Psalm 23:1-3, 5-end' },
  { label: 'Cross-Psalm 3-5', query: 'Psalm 3:7-5:6' },
];

const DEFAULT_CUSTOM_CSS = `.textView {
  font-size: 16pt;
}
.textView-title {
  font-size: 2em;
}
.textView-versionTitle {
  font-size: 1.3em;
}
.textView-subtitle {
  font-size: 0.5em;
}
.textView-dynamic {
  font-size: 0.7em;
  /* color: initial; */
}
.textView-mark {
  /* color: initial; */
}
.textView-selah {
  /* color: initial; */
}
.textView-feminineEnding {
  /* font-style: italic; */
}
.textView-feminineEnding::before {
  /* content: "~"; */
}
.textView-singleCount {
  /* text-decoration: underline; */
}
.textView-lordsName {
  /* font-variant: small-caps; */
}`;

const selectionInput = document.getElementById('selection-input') as HTMLInputElement;
const presetsGrid = document.getElementById('presets-grid') as HTMLDivElement;
const headerStatusBadge = document.getElementById('header-status-badge') as HTMLSpanElement;
const queryValidBadge = document.getElementById('query-valid-badge') as HTMLSpanElement;
const selectionInfoEl = document.getElementById('selection-info') as HTMLDivElement;
const themeToggleBtn = document.getElementById('theme-toggle-btn') as HTMLButtonElement;
const stageContent = document.getElementById('stage-content') as HTMLDivElement;
const errorBannerContainer = document.getElementById('error-banner-container') as HTMLDivElement;
const psalterPaper = document.getElementById('psalter-paper') as HTMLDivElement;
const htmlOutput = document.getElementById('html-output') as HTMLElement;
const detailsOutput = document.getElementById('details-output') as HTMLDivElement;
const jsonOutput = document.getElementById('json-output') as HTMLElement;
const footerOptionsSummary = document.getElementById('footer-options-summary') as HTMLDivElement;

const toggleDynamics = document.getElementById('toggle-dynamics') as HTMLInputElement;
const toggleProno = document.getElementById('toggle-prono') as HTMLInputElement;
const toggleSelahs = document.getElementById('toggle-selahs') as HTMLInputElement;
const selectGrouping = document.getElementById('select-grouping') as HTMLSelectElement;
const selectIndent666688 = document.getElementById('select-indent666688') as HTMLSelectElement;
const inputOfflineIndent = document.getElementById('input-offline-indent') as HTMLInputElement;
const inputLmIndent = document.getElementById('input-lm-indent') as HTMLInputElement;

const customCssInput = document.getElementById('custom-css-input') as HTMLTextAreaElement;
const customStylesTag = document.getElementById('custom-text-styles') as HTMLStyleElement;
const resetCssBtn = document.getElementById('reset-css-btn') as HTMLButtonElement;

const runAsyncBtn = document.getElementById('run-async-render-btn') as HTMLButtonElement;
const clearCacheBtn = document.getElementById('clear-cache-btn') as HTMLButtonElement;
const asyncRenderStatus = document.getElementById('async-render-status') as HTMLDivElement;

const copyHtmlBtn = document.getElementById('copy-html-btn') as HTMLButtonElement;
const copyJsonBtn = document.getElementById('copy-json-btn') as HTMLButtonElement;

const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
const panels = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'));

let paperIsParchment = true;
let latestSelection: ConcreteSelection | null = null;
let latestData: PsalmSelectionData | null = null;
let lastRawHtml = '';
let lastRawJson = 'null';
let requestSeq = 0;

function readOptions(): TextRenderOptions {
  const offLineIndent = Number.parseInt(inputOfflineIndent.value, 10);
  const lmLineIndent = Number.parseInt(inputLmIndent.value, 10);
  return {
    dynamics: toggleDynamics.checked,
    pronoMarks: toggleProno.checked,
    selahs: toggleSelahs.checked,
    groupStanzas: selectGrouping.value as StanzaGrouping,
    indent666688: selectIndent666688.value as Indent666688,
    offLineIndent: Number.isFinite(offLineIndent) ? Math.max(0, offLineIndent) : 8,
    lmLineIndent: Number.isFinite(lmLineIndent) ? Math.max(0, lmLineIndent) : 0,
  };
}

function updateFooter(opts: TextRenderOptions): void {
  footerOptionsSummary.textContent =
    `Dynamics: ${opts.dynamics ? 'ON' : 'OFF'} | ` +
    `PronoMarks: ${opts.pronoMarks ? 'ON' : 'OFF'} | ` +
    `Selahs: ${opts.selahs ? 'ON' : 'OFF'} | ` +
    `Grouping: ${opts.groupStanzas} | ` +
    `666688: ${opts.indent666688}`;
}

function selectTab(targetTab: HTMLButtonElement): void {
  const targetIdx = tabs.indexOf(targetTab);
  if (targetIdx === -1) {
    return;
  }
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

  const panel = panels[i]!;
  panel.addEventListener('beforematch', () => selectTab(tab));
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

function addInfoRow(tbody: HTMLTableSectionElement, label: string, value: string): void {
  const tr = document.createElement('tr');
  const td1 = document.createElement('td');
  td1.textContent = label;
  const td2 = document.createElement('td');
  td2.textContent = value;
  tr.append(td1, td2);
  tbody.appendChild(tr);
}

function renderSelectionInfo(sel: ConcreteSelection | null, err: string | null): void {
  if (err !== null) {
    const div = document.createElement('div');
    div.style.color = '#f87171';
    div.textContent = `Error: ${err}`;
    selectionInfoEl.replaceChildren(div);
    return;
  }
  if (sel === null) {
    const div = document.createElement('div');
    div.style.color = '#8b949e';
    div.textContent = 'Type a selection query above…';
    selectionInfoEl.replaceChildren(div);
    return;
  }

  const frag = document.createDocumentFragment();
  const titleRow = document.createElement('div');
  const titleStrong = document.createElement('strong');
  titleStrong.textContent = 'Display Title: ';
  titleRow.append(titleStrong, document.createTextNode(sel.psalmTitle?.psalmTitle ?? 'None'));

  const tuneRow = document.createElement('div');
  const tuneStrong = document.createElement('strong');
  tuneStrong.textContent = 'Resolved Tune: ';
  tuneRow.append(tuneStrong, document.createTextNode(sel.tune ?? 'None'));

  const portionsLabel = document.createElement('div');
  portionsLabel.style.marginTop = '0.45rem';
  portionsLabel.style.fontWeight = '600';
  portionsLabel.style.color = '#9ca3af';
  portionsLabel.textContent = 'Portions:';

  const ul = document.createElement('ul');
  ul.style.paddingLeft = '1.2rem';
  ul.style.margin = '0.2rem 0 0';
  for (const p of sel.portions) {
    const li = document.createElement('li');
    li.textContent = `Psalm ${p.psalm} (stanzas ${p.stanzaRange.start + 1}-${p.stanzaRange.end})`;
    ul.appendChild(li);
  }

  frag.append(titleRow, tuneRow, portionsLabel, ul);
  selectionInfoEl.replaceChildren(frag);
}

function renderDetailsTab(sel: ConcreteSelection | null, data: PsalmSelectionData | null): void {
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
    addInfoRow(tbody, 'Tune Slug', sel.tune ?? 'N/A');
    addInfoRow(tbody, 'Portions Count', String(sel.portions.length));
    table.appendChild(tbody);
    selCard.appendChild(table);
  } else {
    selCard.appendChild(document.createTextNode('No valid selection'));
  }
  frag.appendChild(selCard);

  const dataCard = document.createElement('div');
  dataCard.className = 'debug-card';
  const dataTitle = document.createElement('div');
  dataTitle.className = 'debug-card-title';
  dataTitle.textContent = 'PsalmSelectionData Properties';
  dataCard.appendChild(dataTitle);

  if (data) {
    const table = document.createElement('table');
    table.className = 'info-table';
    const tbody = document.createElement('tbody');
    addInfoRow(tbody, 'Title', data.title.psalmTitle);
    addInfoRow(tbody, 'Header Title', psalmTitleHeader(data.title));
    addInfoRow(tbody, 'Metre', data.metre);
    addInfoRow(tbody, 'Subtitles', String(data.subtitles.length));
    addInfoRow(tbody, 'Part Headings', String(data.parts.length));
    addInfoRow(tbody, 'Total Stanzas', String(data.stanzas.length));
    table.appendChild(tbody);
    dataCard.appendChild(table);
  } else {
    dataCard.appendChild(document.createTextNode('No selection data loaded'));
  }
  frag.appendChild(dataCard);

  const stanzasCard = document.createElement('div');
  stanzasCard.className = 'debug-card';
  stanzasCard.style.gridColumn = '1 / -1';
  const stanzasTitle = document.createElement('div');
  stanzasTitle.className = 'debug-card-title';
  stanzasTitle.textContent = 'Raw Stanzas & Lines';
  stanzasCard.appendChild(stanzasTitle);

  if (data && data.stanzas.length > 0) {
    const list = document.createElement('div');
    list.style.display = 'flex';
    list.style.flexDirection = 'column';
    list.style.gap = '0.75rem';
    list.style.fontFamily =
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    list.style.fontSize = '0.78rem';

    for (let sIdx = 0; sIdx < data.stanzas.length; sIdx++) {
      const box = document.createElement('div');
      box.style.background = 'rgba(0, 0, 0, 0.3)';
      box.style.padding = '0.65rem 0.85rem';
      box.style.borderRadius = '4px';
      box.style.borderLeft = '3px solid var(--accent)';

      const head = document.createElement('div');
      head.style.color = '#93c5fd';
      head.style.marginBottom = '0.3rem';
      head.style.fontWeight = '600';
      head.textContent = `Stanza ${sIdx + 1}`;
      box.appendChild(head);

      for (const line of data.stanzas[sIdx]!) {
        const lineDiv = document.createElement('div');
        lineDiv.style.whiteSpace = 'pre-wrap';
        lineDiv.textContent = line;
        box.appendChild(lineDiv);
      }
      list.appendChild(box);
    }
    stanzasCard.appendChild(list);
  } else {
    stanzasCard.appendChild(document.createTextNode('No stanzas available'));
  }
  frag.appendChild(stanzasCard);

  detailsOutput.replaceChildren(frag);
}

function renderWithLoadedData(): void {
  const opts = readOptions();
  updateFooter(opts);

  if (!latestData) {
    const placeholder = document.createElement('div');
    placeholder.style.color = '#9ca3af';
    placeholder.style.fontStyle = 'italic';
    placeholder.style.padding = '2rem 0';
    placeholder.style.textAlign = 'center';
    placeholder.textContent = latestSelection
      ? 'Loading psalm data…'
      : 'Enter a selection to render.';
    psalterPaper.replaceChildren(placeholder);
    lastRawHtml = '';
    htmlOutput.textContent = '';
    lastRawJson = 'null';
    jsonOutput.textContent = lastRawJson;
    renderDetailsTab(latestSelection, null);
    return;
  }

  const domEl = renderText(latestData, opts);
  psalterPaper.replaceChildren(domEl);

  lastRawHtml = domEl.outerHTML;
  htmlOutput.textContent = formatHtmlSnippet(lastRawHtml);

  lastRawJson = JSON.stringify(latestData, null, 2);
  jsonOutput.textContent = lastRawJson;

  renderDetailsTab(latestSelection, latestData);
}

async function refreshSelection(): Promise<void> {
  const mySeq = ++requestSeq;
  const trimmed = selectionInput.value.trim();

  if (trimmed.length === 0) {
    clearError();
    latestSelection = null;
    latestData = null;
    headerStatusBadge.className = '';
    headerStatusBadge.textContent = '';
    queryValidBadge.className = '';
    queryValidBadge.textContent = '';
    renderSelectionInfo(null, null);
    renderWithLoadedData();
    return;
  }

  let sel: ConcreteSelection;
  try {
    sel = parseConcreteSelection(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    latestSelection = null;
    latestData = null;
    headerStatusBadge.className = 'badge-pill badge-danger';
    headerStatusBadge.textContent = 'Invalid Selection';
    queryValidBadge.className = 'badge-pill badge-danger';
    queryValidBadge.textContent = 'Error';
    showError('Selection Parse Error:', msg);
    renderSelectionInfo(null, msg);
    renderWithLoadedData();
    return;
  }

  latestSelection = sel;
  const count = sel.portions.length;
  headerStatusBadge.className = 'badge-pill badge-verified';
  headerStatusBadge.textContent = `${count} portion${count === 1 ? '' : 's'}`;
  queryValidBadge.className = 'badge-pill badge-verified';
  queryValidBadge.textContent = 'Valid';
  clearError();
  renderSelectionInfo(sel, null);

  if (sel.portions.length === 0) {
    latestData = null;
    renderWithLoadedData();
    return;
  }

  try {
    const data = await fetchPsalmSelectionData(sel);
    if (mySeq !== requestSeq) {
      return;
    }
    latestData = data;
    clearError();
    renderWithLoadedData();
  } catch (err) {
    if (mySeq !== requestSeq) {
      return;
    }
    const msg = err instanceof Error ? err.message : String(err);
    latestData = null;
    showError('Data Fetch Error:', msg);
    renderWithLoadedData();
  }
}

async function copyWithFeedback(button: HTMLButtonElement, text: string, defaultLabel: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = '✓ Copied!';
    window.setTimeout(() => {
      button.textContent = defaultLabel;
    }, 1800);
  } catch {
    button.textContent = 'Copy failed';
    window.setTimeout(() => {
      button.textContent = defaultLabel;
    }, 1800);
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
      void refreshSelection();
    });
    presetsGrid.appendChild(btn);
  }
}

themeToggleBtn.addEventListener('click', () => {
  paperIsParchment = !paperIsParchment;
  stageContent.classList.toggle('dark-mode-preview', !paperIsParchment);
  themeToggleBtn.textContent = paperIsParchment ? '🌙 Dark Paper' : '📜 Parchment';
});

selectionInput.addEventListener('input', () => {
  void refreshSelection();
});

for (const control of [
  toggleDynamics,
  toggleProno,
  toggleSelahs,
  selectGrouping,
  selectIndent666688,
  inputOfflineIndent,
  inputLmIndent,
]) {
  control.addEventListener('change', renderWithLoadedData);
  control.addEventListener('input', renderWithLoadedData);
}

customCssInput.value = DEFAULT_CUSTOM_CSS;
customStylesTag.textContent = DEFAULT_CUSTOM_CSS;
customCssInput.addEventListener('input', () => {
  customStylesTag.textContent = customCssInput.value;
});
resetCssBtn.addEventListener('click', () => {
  customCssInput.value = DEFAULT_CUSTOM_CSS;
  customStylesTag.textContent = DEFAULT_CUSTOM_CSS;
});

runAsyncBtn.addEventListener('click', async () => {
  if (!latestSelection) {
    asyncRenderStatus.style.color = '#f87171';
    asyncRenderStatus.textContent = '✗ No valid selection to render.';
    return;
  }
  const opts = readOptions();
  const start = performance.now();
  asyncRenderStatus.style.color = '#9ca3af';
  asyncRenderStatus.textContent = 'Running fetchPsalmSelectionData() + renderText()…';
  try {
    const data = await fetchPsalmSelectionData(latestSelection);
    const html = renderText(data, opts).outerHTML;
    const ms = (performance.now() - start).toFixed(1);
    asyncRenderStatus.style.color = '#3fb950';
    asyncRenderStatus.textContent = `✓ Succeeded in ${ms} ms (${html.length} chars)`;
  } catch (err) {
    asyncRenderStatus.style.color = '#f87171';
    asyncRenderStatus.textContent = `✗ ${err instanceof Error ? err.message : String(err)}`;
  }
});

clearCacheBtn.addEventListener('click', () => {
  void clearOfflineCache().then(() => {
    asyncRenderStatus.style.color = '#79c0ff';
    asyncRenderStatus.textContent = 'Cache cleared.';
  });
});

copyHtmlBtn.addEventListener('click', () =>
  void copyWithFeedback(copyHtmlBtn, lastRawHtml, '📋 Copy HTML'),
);
copyJsonBtn.addEventListener('click', () =>
  void copyWithFeedback(copyJsonBtn, lastRawJson, '📋 Copy JSON'),
);

renderPresets();
updateFooter(readOptions());
void refreshSelection();
