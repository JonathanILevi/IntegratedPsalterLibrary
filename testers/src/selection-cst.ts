import {
  cstPortions,
  cstTokens,
  cstToString,
  cstTunes,
  parseCst,
  spanLen,
  type CstNode,
} from '@integrated-psalter/selection/cst';
import { normalizeString } from '@integrated-psalter/selection/normalize';
import {
  attachPlainTextPasteAndSingleLine,
  collectTokensWithParent,
  formatCstNodeMeta,
  formatTokenKind,
  formatTokenParsedExtra,
  getCursorOffset,
  mutateTokenInCst,
  renderSyntaxHighlightedEditor,
  setCursorOffset,
  tokenRoleClass,
} from './shared.js';

const PRESETS = [
  'Psalm 23:1-4; Belmont Irish',
  'Psalm 119 p1-3, 5',
  'Psalm 7-8:2',
  'Psalm 3:7-5:6',
  'version 1 Psalm 100',
  'Psalm 23; Belmont #2',
  'Psalms 1, 2, 3',
  '23:1- ; Belmont Irish',
] as const;

let selectionText: string = PRESETS[0];
let selectedTokenIdx: number | null = null;
let tokenEditText = '';

const liveTitleEl = document.getElementById('liveTitle') as HTMLDivElement;
const presetButtonsEl = document.getElementById('preset-buttons') as HTMLDivElement;
const treeEl = document.getElementById('cst-tree') as HTMLUListElement;
const tokenDetailEl = document.getElementById('token-detail-container') as HTMLDivElement;
const cstSummaryEl = document.getElementById('cst-summary') as HTMLDivElement;
const restringifiedEl = document.getElementById('restringified-output') as HTMLSpanElement;
const roundtripBadgeEl = document.getElementById('roundtrip-badge') as HTMLSpanElement;
const normalizedEl = document.getElementById('normalized-output') as HTMLSpanElement;
const applyNormalizeBtn = document.getElementById('apply-normalize-btn') as HTMLButtonElement;

function renderPresets(): void {
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-preset';
    btn.textContent = preset;
    btn.addEventListener('click', () => {
      selectionText = preset;
      selectedTokenIdx = null;
      tokenEditText = '';
      renderAll();
    });
    presetButtonsEl.appendChild(btn);
  }
}

function selectToken(idx: number, text: string): void {
  selectedTokenIdx = idx;
  tokenEditText = text;
  // Toggle highlight classes in place so clicking inside contenteditable doesn't destroy the caret.
  for (const span of liveTitleEl.querySelectorAll<HTMLElement>('[data-idx]')) {
    const isSelected = span.getAttribute('data-idx') === String(idx);
    span.classList.toggle('selected', isSelected);
    span.classList.toggle('highlight-token-node', isSelected);
  }
  const cst = parseCst(selectionText);
  renderTree(cst);
  renderTokenDetail(cst);
}

function buildTreeNode(node: CstNode, state: { counter: number }): HTMLLIElement {
  const meta = formatCstNodeMeta(node.kind);
  const li = document.createElement('li');
  li.className = 'tree-item';

  const badge = document.createElement('span');
  badge.className = `tree-node-badge ${meta.tagClass}`;
  badge.textContent = meta.tagName;
  li.appendChild(badge);

  if (meta.detail.length > 0) {
    const detail = document.createElement('span');
    detail.style.color = '#8b949e';
    detail.style.marginLeft = '6px';
    detail.style.fontSize = '0.8rem';
    detail.textContent = `{${meta.detail}}`;
    li.appendChild(detail);
  }

  const ul = document.createElement('ul');
  ul.className = 'tree-children';

  for (const child of node.children) {
    if (child.kind === 'node') {
      ul.appendChild(buildTreeNode(child.node, state));
    } else {
      const tok = child.token;
      const idx = state.counter;
      state.counter += 1;

      const tokLi = document.createElement('li');
      tokLi.className = 'tree-item';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        selectedTokenIdx === idx
          ? 'tree-token-btn highlight-token-node'
          : 'tree-token-btn';

      const p1 = document.createElement('span');
      p1.style.color = '#6e7681';
      p1.textContent = 'Token(';

      const pKind = document.createElement('span');
      pKind.style.color = '#f0883e';
      pKind.textContent = formatTokenKind(tok.kind);

      const p2 = document.createElement('span');
      p2.style.color = '#6e7681';
      p2.textContent = ', "';

      const pText = document.createElement('span');
      pText.style.color = '#7ee787';
      pText.textContent = tok.kind.kind === 'whitespace' ? '␣' : tok.text;

      const p3 = document.createElement('span');
      p3.style.color = '#6e7681';
      p3.textContent = '")';

      const pSpan = document.createElement('span');
      pSpan.style.fontSize = '0.75rem';
      pSpan.style.color = '#484f58';
      pSpan.style.marginLeft = '6px';
      pSpan.textContent = `${tok.span.start}..${tok.span.end}`;

      btn.append(p1, pKind, p2, pText, p3, pSpan);
      btn.addEventListener('click', () => selectToken(idx, tok.text));

      tokLi.appendChild(btn);
      ul.appendChild(tokLi);
    }
  }

  li.appendChild(ul);
  return li;
}

function renderTree(cst: CstNode): void {
  const frag = document.createDocumentFragment();
  frag.appendChild(buildTreeNode(cst, { counter: 0 }));
  treeEl.replaceChildren(frag);
}

function addPropRow(
  tbody: HTMLTableSectionElement,
  label: string,
  value: string,
  valueColor?: string,
): void {
  const tr = document.createElement('tr');
  const tdLabel = document.createElement('td');
  tdLabel.className = 'token-prop-label';
  tdLabel.textContent = label;
  const tdValue = document.createElement('td');
  tdValue.className = 'token-prop-value';
  tdValue.textContent = value;
  if (valueColor) {
    tdValue.style.color = valueColor;
  }
  tr.append(tdLabel, tdValue);
  tbody.appendChild(tr);
}

function commitTokenEdit(): void {
  if (selectedTokenIdx === null) {
    return;
  }
  const cst = parseCst(selectionText);
  if (!mutateTokenInCst(cst, selectedTokenIdx, tokenEditText)) {
    return;
  }
  selectionText = cstToString(cst);
  const newCst = parseCst(selectionText);
  const newTokens = cstTokens(newCst);

  if (selectedTokenIdx < newTokens.length) {
    tokenEditText = newTokens[selectedTokenIdx]!.text;
  } else if (newTokens.length > 0) {
    selectedTokenIdx = newTokens.length - 1;
    tokenEditText = newTokens[selectedTokenIdx]!.text;
  } else {
    selectedTokenIdx = null;
    tokenEditText = '';
  }
  renderAll();
}

function renderTokenDetail(cst: CstNode): void {
  const card = document.createElement('div');
  card.className = 'token-detail-card';

  if (selectedTokenIdx === null) {
    card.style.color = '#8b949e';
    card.style.fontSize = '0.85rem';
    card.style.lineHeight = '1.5';
    card.textContent =
      'Click on any token in the syntax editor or CST tree to view all token properties and edit its value.';
    tokenDetailEl.replaceChildren(card);
    return;
  }

  const tokensWithParent = collectTokensWithParent(cst);
  const entry = tokensWithParent[selectedTokenIdx];
  if (!entry) {
    card.style.color = '#8b949e';
    card.style.fontSize = '0.85rem';
    card.textContent = 'Selected token index out of range.';
    tokenDetailEl.replaceChildren(card);
    return;
  }

  const { token, parentKind } = entry;
  const role = tokenRoleClass(token, parentKind);
  const roleClean = role.replace(/^token-/, '');

  const topRow = document.createElement('div');
  topRow.style.display = 'flex';
  topRow.style.justifyContent = 'space-between';
  topRow.style.alignItems = 'center';

  const heading = document.createElement('span');
  heading.style.color = '#58a6ff';
  heading.style.fontWeight = '700';
  heading.style.fontSize = '1rem';
  heading.textContent = `Token #${selectedTokenIdx}`;

  const roleBadge = document.createElement('span');
  roleBadge.className = `token-node ${role}`;
  roleBadge.style.padding = '2px 8px';
  roleBadge.style.fontWeight = '600';
  roleBadge.textContent = roleClean;

  topRow.append(heading, roleBadge);
  card.appendChild(topRow);

  const table = document.createElement('table');
  table.className = 'token-prop-table';
  const tbody = document.createElement('tbody');
  addPropRow(tbody, 'Kind', formatTokenKind(token.kind));
  addPropRow(tbody, 'Role', roleClean);
  addPropRow(
    tbody,
    'Span',
    `${token.span.start}..${token.span.end} (${spanLen(token.span)} code units)`,
  );
  const extra = formatTokenParsedExtra(token.kind);
  if (extra !== null) {
    addPropRow(tbody, 'Parsed', extra, '#7ee787');
  }
  table.appendChild(tbody);
  card.appendChild(table);

  const editBox = document.createElement('div');
  editBox.className = 'token-edit-box';

  const editLabel = document.createElement('label');
  editLabel.className = 'token-edit-label';
  editLabel.htmlFor = 'token-edit-input';
  editLabel.textContent = 'Text / Value (Editable)';

  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'token-edit-input';
  input.className = 'token-edit-input';
  input.value = tokenEditText;

  input.addEventListener('input', () => {
    tokenEditText = input.value;
    if (tokenEditText.length === 0 || selectedTokenIdx === null) {
      return;
    }
    const liveCst = parseCst(selectionText);
    if (mutateTokenInCst(liveCst, selectedTokenIdx, tokenEditText)) {
      selectionText = cstToString(liveCst);
      const updatedCst = parseCst(selectionText);
      renderSyntaxHighlightedEditor(liveTitleEl, selectionText, selectedTokenIdx);
      renderTree(updatedCst);
      renderSummaryAndFooter(updatedCst);
    }
  });

  input.addEventListener('change', commitTokenEdit);

  const hint = document.createElement('span');
  hint.style.fontSize = '0.75rem';
  hint.style.color = '#8b949e';
  hint.textContent = 'Live edits apply as you type. Emptying the box holds the token until Enter/blur.';

  editBox.append(editLabel, input, hint);
  card.appendChild(editBox);
  tokenDetailEl.replaceChildren(card);
}

function renderSummaryAndFooter(cst: CstNode): void {
  const portions = cstPortions(cst);
  const tokens = cstTokens(cst);
  const hasTune = cstTunes(cst).length > 0;

  const lines = [
    `• Total Portions: ${portions.length}`,
    `• Total Tokens: ${tokens.length}`,
    `• Tune Attached: ${hasTune ? 'Yes' : 'No'}`,
    `• Span: ${cst.span.start}..${cst.span.end} code units`,
  ];
  const frag = document.createDocumentFragment();
  for (const text of lines) {
    const div = document.createElement('div');
    div.textContent = text;
    frag.appendChild(div);
  }
  cstSummaryEl.replaceChildren(frag);

  const reStr = cstToString(cst);
  restringifiedEl.textContent = reStr;
  if (selectionText === reStr) {
    roundtripBadgeEl.className = 'badge-pill badge-verified';
    roundtripBadgeEl.textContent = '✓ 100% Lossless Round-Trip';
  } else {
    roundtripBadgeEl.className = 'badge-pill badge-danger';
    roundtripBadgeEl.textContent = 'Mismatch';
  }

  normalizedEl.textContent = normalizeString(selectionText);
}

function renderAll(preserveCursor?: number): void {
  const cst = parseCst(selectionText);
  renderSyntaxHighlightedEditor(liveTitleEl, selectionText, selectedTokenIdx);
  if (preserveCursor !== undefined) {
    setCursorOffset(liveTitleEl, preserveCursor);
  }
  renderTree(cst);
  renderTokenDetail(cst);
  renderSummaryAndFooter(cst);
}

function handleEditorInput(): void {
  const offset = getCursorOffset(liveTitleEl);
  selectionText = liveTitleEl.textContent ?? '';
  const cst = parseCst(selectionText);
  const tokens = cstTokens(cst);
  if (selectedTokenIdx !== null) {
    const tok = tokens[selectedTokenIdx];
    if (tok) {
      tokenEditText = tok.text;
    } else {
      selectedTokenIdx = null;
      tokenEditText = '';
    }
  }
  renderAll(offset);
}

liveTitleEl.addEventListener('input', handleEditorInput);
attachPlainTextPasteAndSingleLine(liveTitleEl, handleEditorInput);

liveTitleEl.addEventListener('click', (ev: MouseEvent) => {
  const target = ev.target;
  if (!(target instanceof Element)) {
    return;
  }
  const tokenEl = target.closest('[data-idx]');
  const idxAttr = tokenEl?.getAttribute('data-idx');
  if (!idxAttr) {
    return;
  }
  const idx = Number.parseInt(idxAttr, 10);
  if (!Number.isFinite(idx)) {
    return;
  }
  const cst = parseCst(selectionText);
  const tok = cstTokens(cst)[idx];
  if (tok) {
    selectToken(idx, tok.text);
  }
});

applyNormalizeBtn.addEventListener('click', () => {
  selectionText = normalizeString(selectionText);
  selectedTokenIdx = null;
  tokenEditText = '';
  renderAll();
});

renderPresets();
renderAll();
