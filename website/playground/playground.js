import { PLAYGROUND_PRESETS } from './presets.js';

const DEFAULT_PRESET = 'text-short';

const presetSelect = document.getElementById('preset-select');
const editor = document.getElementById('code-editor');
const runBtn = document.getElementById('run-btn');
const resetBtn = document.getElementById('reset-btn');
const shareBtn = document.getElementById('share-btn');
const clearConsoleBtn = document.getElementById('clear-console-btn');
const consoleOut = document.getElementById('console-output');
const previewFrame = document.getElementById('preview-frame');
const runStatus = document.getElementById('run-status');
const editorStatus = document.getElementById('editor-status');

let activePresetKey = DEFAULT_PRESET;
let currentRunId = 0;

function encodeCode(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function decodeCode(b64url) {
  try {
    const padded = b64url.replaceAll('-', '+').replaceAll('_', '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function buildImportMap(origin) {
  return {
    imports: {
      '@integrated-psalter/data': `${origin}/packages/data/dist/index.js`,
      '@integrated-psalter/data/metre': `${origin}/packages/data/dist/metre/index.js`,
      '@integrated-psalter/data/psalm': `${origin}/packages/data/dist/psalm/index.js`,
      '@integrated-psalter/data/psalm/parse': `${origin}/packages/data/dist/psalm/parse.js`,
      '@integrated-psalter/data/tune': `${origin}/packages/data/dist/tune/index.js`,
      '@integrated-psalter/data/tune/parse': `${origin}/packages/data/dist/tune/parse.js`,
      '@integrated-psalter/data/tune/slug': `${origin}/packages/data/dist/tune/slug.js`,
      '@integrated-psalter/data/tune-compiler': `${origin}/packages/data/dist/tune-compiler/index.js`,
      '@integrated-psalter/data/portion': `${origin}/packages/data/dist/portion/index.js`,
      '@integrated-psalter/data/markup': `${origin}/packages/data/dist/markup/index.js`,
      '@integrated-psalter/data/recommendations': `${origin}/packages/data/dist/recommendations/index.js`,
      '@integrated-psalter/selection': `${origin}/packages/selection/dist/index.js`,
      '@integrated-psalter/selection/cst': `${origin}/packages/selection/dist/cst/index.js`,
      '@integrated-psalter/selection/context': `${origin}/packages/selection/dist/context/index.js`,
      '@integrated-psalter/selection/normalize': `${origin}/packages/selection/dist/normalize/index.js`,
      '@integrated-psalter/selection/concrete': `${origin}/packages/selection/dist/concrete/index.js`,
      '@integrated-psalter/selection/data': `${origin}/packages/selection/dist/data/index.js`,
      '@integrated-psalter/render-text': `${origin}/packages/render-text/dist/index.js`,
      '@integrated-psalter/render-text/dom': `${origin}/packages/render-text/dist/dom/index.js`,
      '@integrated-psalter/render-text/styles': `${origin}/packages/render-text/dist/styles/index.js`,
      '@integrated-psalter/abcjs': `${origin}/packages/abcjs/dist/index.js`,
      '@integrated-psalter/render-staff': `${origin}/packages/render-staff/dist/index.js`,
      '@integrated-psalter/render-staff/abc': `${origin}/packages/render-staff/dist/abc/index.js`,
      '@integrated-psalter/render-staff/abcjs': `${origin}/packages/render-staff/dist/abcjs/index.js`,
      '@integrated-psalter/render-staff/synth': `${origin}/packages/render-staff/dist/synth/index.js`,
      '@integrated-psalter/render-staff/styles': `${origin}/packages/render-staff/dist/styles/index.js`,
    },
  };
}

function escapeScriptClose(source) {
  return source.replaceAll('</script', '<\\/script');
}

function buildSrcdoc(code, runId) {
  const origin = window.location.origin;
  const importMapJson = JSON.stringify(buildImportMap(origin));
  const safeCode = escapeScriptClose(code);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${origin}/packages/render-text/styles/text-view.css">
  <link rel="stylesheet" href="${origin}/packages/render-staff/styles/staff-view.css">
  <script type="importmap">${importMapJson}<\/script>
  <style>
    body {
      margin: 0;
      padding: 1rem 1.25rem;
      background: #fbf9f4;
      color: #1a1814;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    button {
      font: inherit;
      font-size: 0.875rem;
      font-weight: 500;
      padding: 0.35rem 0.85rem;
      margin-bottom: 0.75rem;
      border-radius: 6px;
      border: 1px solid #c9c2b5;
      background: #ffffff;
      color: #1a1814;
      cursor: pointer;
    }
    button:hover {
      background: #f0ebe1;
    }
  </style>
</head>
<body>
  <div id="output"></div>
  <script>
    (function () {
      const RUN_ID = ${JSON.stringify(runId)};
      function serialize(val) {
        if (typeof val === 'string') return val;
        if (val instanceof Error) return val.stack || val.message;
        try {
          return JSON.stringify(val, null, 2);
        } catch {
          return String(val);
        }
      }
      function send(type, payload) {
        parent.postMessage({ source: 'ipl-playground', runId: RUN_ID, type, payload }, '*');
      }
      for (const level of ['log', 'warn', 'error']) {
        const orig = console[level].bind(console);
        console[level] = (...args) => {
          orig(...args);
          send('console', { level, text: args.map(serialize).join(' ') });
        };
      }
      window.addEventListener('error', (event) => {
        send('error', { text: event.error ? serialize(event.error) : event.message });
      });
      window.addEventListener('unhandledrejection', (event) => {
        send('error', { text: serialize(event.reason) });
      });
      window.__iplDone = () => send('done', {});
    })();
  <\/script>
  <script type="module">
${safeCode}
  <\/script>
  <script type="module">
    window.__iplDone();
  <\/script>
</body>
</html>`;
}

function clearConsole() {
  consoleOut.innerHTML = '';
  const empty = document.createElement('div');
  empty.className = 'pg-log-empty';
  empty.textContent = 'Console output will appear here.';
  consoleOut.appendChild(empty);
}

function appendLog(level, text) {
  const empty = consoleOut.querySelector('.pg-log-empty');
  if (empty) empty.remove();

  const row = document.createElement('div');
  row.className = `pg-log pg-log-${level}`;
  row.textContent = text;
  consoleOut.appendChild(row);
  consoleOut.scrollTop = consoleOut.scrollHeight;
}

function runCode() {
  currentRunId += 1;
  clearConsole();
  runStatus.textContent = 'Running…';
  previewFrame.srcdoc = buildSrcdoc(editor.value, currentRunId);
}

function populatePresets() {
  const groups = new Map();
  for (const [key, preset] of Object.entries(PLAYGROUND_PRESETS)) {
    const groupName = preset.group || 'Examples';
    if (!groups.has(groupName)) {
      groups.set(groupName, []);
    }
    groups.get(groupName).push({ key, preset });
  }

  for (const [groupName, items] of groups.entries()) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = groupName;
    for (const { key, preset } of items) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = preset.title;
      optgroup.appendChild(opt);
    }
    presetSelect.appendChild(optgroup);
  }
}

function loadPreset(key, shouldUpdateUrl = true) {
  const preset = PLAYGROUND_PRESETS[key] ? key : DEFAULT_PRESET;
  activePresetKey = preset;
  presetSelect.value = preset;
  editor.value = PLAYGROUND_PRESETS[preset].code;
  editorStatus.textContent = 'Preset';
  if (shouldUpdateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set('example', preset);
    url.hash = '';
    history.replaceState(null, '', url.toString());
  }
  runCode();
}

window.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.source !== 'ipl-playground' || data.runId !== currentRunId) {
    return;
  }
  if (data.type === 'console') {
    appendLog(data.payload.level, data.payload.text);
  } else if (data.type === 'error') {
    appendLog('error', data.payload.text);
    runStatus.textContent = 'Error';
  } else if (data.type === 'done' && runStatus.textContent === 'Running…') {
    runStatus.textContent = 'Finished';
  }
});

presetSelect.addEventListener('change', () => loadPreset(presetSelect.value, true));
runBtn.addEventListener('click', runCode);
resetBtn.addEventListener('click', () => loadPreset(activePresetKey, true));
clearConsoleBtn.addEventListener('click', clearConsole);

shareBtn.addEventListener('click', async () => {
  const url = new URL(window.location.href);
  url.searchParams.set('example', activePresetKey);
  if (editor.value !== PLAYGROUND_PRESETS[activePresetKey]?.code) {
    url.hash = `code=${encodeCode(editor.value)}`;
  } else {
    url.hash = '';
  }
  history.replaceState(null, '', url.toString());
  try {
    await navigator.clipboard.writeText(url.toString());
    const prev = shareBtn.textContent;
    shareBtn.textContent = 'Copied!';
    setTimeout(() => {
      shareBtn.textContent = prev;
    }, 1400);
  } catch {
    shareBtn.textContent = 'Link Updated';
    setTimeout(() => {
      shareBtn.textContent = 'Copy Share Link';
    }, 1400);
  }
});

editor.addEventListener('input', () => {
  const isModified = editor.value !== PLAYGROUND_PRESETS[activePresetKey]?.code;
  editorStatus.textContent = isModified ? 'Modified' : 'Preset';
});

editor.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    runCode();
  }
});

// Initialize from URL query / hash
populatePresets();
const params = new URLSearchParams(window.location.search);
const requested = params.get('example');
const initialKey = requested && PLAYGROUND_PRESETS[requested] ? requested : DEFAULT_PRESET;
activePresetKey = initialKey;
presetSelect.value = initialKey;

const hashMatch = window.location.hash.match(/^#code=(.+)$/);
const sharedCode = hashMatch ? decodeCode(hashMatch[1]) : null;
if (sharedCode !== null) {
  editor.value = sharedCode;
  editorStatus.textContent = 'Shared link';
  runCode();
} else {
  editor.value = PLAYGROUND_PRESETS[initialKey].code;
  editorStatus.textContent = 'Preset';
  runCode();
}
