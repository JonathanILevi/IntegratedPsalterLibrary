// Shared JavaScript presets for the Integrated Psalter Library Playground.
// Used by /playground/ (and kept in sync with the snippets on / and /examples/).

export const PLAYGROUND_PRESETS = {
  'text-short': {
    title: 'Quick Start: Text (Short)',
    group: 'Quick Starts',
    code: `import { fetchPsalmSelectionData } from '@integrated-psalter/selection/data';
import { injectTextViewStyles, renderText } from '@integrated-psalter/render-text';

injectTextViewStyles();

const data = await fetchPsalmSelectionData('Psalm 23:1-4');
document.getElementById('output').appendChild(renderText(data));`,
  },

  'text-long': {
    title: 'Quick Start: Text (Long)',
    group: 'Quick Starts',
    code: `import { parseCst } from '@integrated-psalter/selection/cst';
import { resolveSelection } from '@integrated-psalter/selection/concrete';
import { fetchPsalmSelectionData } from '@integrated-psalter/selection/data';
import { injectTextViewStyles, renderText } from '@integrated-psalter/render-text';

injectTextViewStyles();

const selection = parseCst('Psalm 23:1-4');
const concreteSelection = resolveSelection(selection);
const data = await fetchPsalmSelectionData(concreteSelection);

// Browser DOM (no innerHTML)
const el = renderText(data, {
  dynamics: true,
  pronoMarks: true,
  selahs: true,
  groupStanzas: 'selection',
});
document.getElementById('output').appendChild(el);`,
  },

  'staff-short': {
    title: 'Quick Start: Staff (Short)',
    group: 'Quick Starts',
    code: `import { fetchSelectionData } from '@integrated-psalter/selection/data';
import { buildAbc, injectStaffViewStyles, renderAbc } from '@integrated-psalter/render-staff';

injectStaffViewStyles();

const { psalmData, tuneData } = await fetchSelectionData('Psalm 23:1-4; Belmont Irish');
const abc = buildAbc(tuneData, psalmData);
const { element } = await renderAbc(abc);
document.getElementById('output').appendChild(element);`,
  },

  'staff-long': {
    title: 'Quick Start: Staff (Long)',
    group: 'Quick Starts',
    code: `import { loadPsalm } from '@integrated-psalter/data/psalm';
import { loadTune } from '@integrated-psalter/data/tune';
import { parseConcreteSelection } from '@integrated-psalter/selection/concrete';
import {
  buildAbc,
  injectStaffViewStyles,
  renderAnimatedStaff,
} from '@integrated-psalter/render-staff';

injectStaffViewStyles();

const selection = parseConcreteSelection('Psalm 23:1-4; Belmont Irish');
const [tuneData, psalmDatas] = await Promise.all([
  loadTune(selection.tune),
  Promise.all(selection.portions.map((p) => loadPsalm(p.psalm))),
]);

const abc = buildAbc(
  tuneData,
  {
    title: selection.psalmTitle?.psalmTitle,
    portions: selection.portions.map((p, i) => ({
      psalmData: psalmDatas[i],
      stanzaFrom: p.stanzaRange.start,
      stanzaTo: p.stanzaRange.end,
    })),
  },
  {
    staffFormat: 'swa tb',
    integrate: true,
    dynamics: true,
    lordsName: 'smallCaps',
  },
);

const result = await renderAnimatedStaff(
  abc,
  () => buildAbc(tuneData, null, { integrate: false, staffFormat: 'satb' }),
  { staffWidth: 960, scale: 1.0 },
  { staffFormat: 'satb' },
);

const playBtn = document.createElement('button');
playBtn.textContent = 'Play';
playBtn.onclick = () => result.controller.play();

const stopBtn = document.createElement('button');
stopBtn.textContent = 'Stop';
stopBtn.onclick = () => result.controller.stop();

const output = document.getElementById('output');
output.append(playBtn, ' ', stopBtn, result.element);`,
  },

  'render-text': {
    title: '1. Render Psalm Text',
    group: 'Examples',
    code: `import { fetchPsalmSelectionData } from '@integrated-psalter/selection/data';
import { injectTextViewStyles, renderText } from '@integrated-psalter/render-text';

injectTextViewStyles();

const data = await fetchPsalmSelectionData('Psalm 23:1-3; Belmont Irish');

// Browser DOM (no innerHTML)
const el = renderText(data, {
  dynamics: true,
  pronoMarks: true,
  selahs: true,
  groupStanzas: 'selection',
});
document.getElementById('output').appendChild(el);`,
  },

  'render-staff': {
    title: '2. Interactive SATB Staff & Web Audio Synth',
    group: 'Examples',
    code: `import { loadPsalm } from '@integrated-psalter/data/psalm';
import { loadTune } from '@integrated-psalter/data/tune';
import { parseConcreteSelection } from '@integrated-psalter/selection/concrete';
import {
  buildAbc,
  injectStaffViewStyles,
  renderAnimatedStaff,
} from '@integrated-psalter/render-staff';

injectStaffViewStyles();

const selection = parseConcreteSelection('Psalm 100a; Old 100th Irish');
const [tuneData, psalmDatas] = await Promise.all([
  loadTune(selection.tune),
  Promise.all(selection.portions.map((p) => loadPsalm(p.psalm))),
]);

const abc = buildAbc(
  tuneData,
  {
    title: selection.psalmTitle?.psalmTitle,
    portions: selection.portions.map((p, i) => ({
      psalmData: psalmDatas[i],
      stanzaFrom: p.stanzaRange.start,
      stanzaTo: p.stanzaRange.end,
    })),
  },
  {
    staffFormat: 'swa tb',
    integrate: true,
    lordsName: 'smallCaps',
  },
);

const result = await renderAnimatedStaff(
  abc,
  () => buildAbc(tuneData, null, { integrate: false, staffFormat: 'satb' }),
  { staffWidth: 960, scale: 1.0 },
  { staffFormat: 'satb' },
);

// Playback requires a user gesture in browsers
const playBtn = document.createElement('button');
playBtn.textContent = 'Play';
playBtn.onclick = () => result.controller.play();

const stopBtn = document.createElement('button');
stopBtn.textContent = 'Stop';
stopBtn.onclick = () => result.controller.stop();

const output = document.getElementById('output');
output.append(playBtn, ' ', stopBtn, result.element);`,
  },

  'selection-editing': {
    title: '3. Parse CST, Normalize & Cursor Context',
    group: 'Examples',
    code: `import { cstToString, parseCst } from '@integrated-psalter/selection/cst';
import { getContext } from '@integrated-psalter/selection/context';
import { normalizeSelection } from '@integrated-psalter/selection/normalize';

const raw = 'ps 23:1-4; belmont irish';
const cst = parseCst(raw);

// Lossless round-trip
console.log('Lossless round-trip:', cstToString(cst) === raw);

// Canonical normalization
console.log('Normalized:', normalizeSelection(raw));

// Cursor context at offset 5 (inside "23")
const ctx = getContext(raw, 5);
console.log('Context focus at offset 5:', ctx.focus);`,
  },

  'live-abc-compile': {
    title: '4. Synchronous ABC Compilation',
    group: 'Examples',
    code: `import {
  compileTune,
  compileTuneInfo,
  compileTuneRaw,
  compileTuneRecommendations,
} from '@integrated-psalter/data/tune-compiler';

const rawAbc = \`%abc-2.1
X:1
T:Custom Demo <Live>
%%alias Custom Alias
%%rec irish 23
P:CM
C:Example Composer
M:4/4
L:1/4
%%printtempo 0
Q:1/4=96
K:Gmaj
[V:S] G | GBAG | (GF)GG || c | BAA^G | A2 ||
[V:A] D | DGFE | ED/C/B, || E | =FC/D/EE | E2 ||
[V:T] B, | DDDB, | CA,B, || C | DA,B,B, | C2 ||
[V:B] G, | DG,D,E, | C,D,G, || A, | D,=F,E,E, | A,2 ||
[V:S] d | BGcB | AGF || D | EGGF | G2 |]
[V:A] D | DDGF | EB,D || D | CDED | D2 |]
[V:T] A, | G,B,CD | EG,A, || G, | G,G,C/B,/A, | B,2 |]
[V:B] F, | G,G,/=F,/E,D, | C,E,D, || B,, | C,B,,A,,D, | G,,2 |]
\`;

const info = compileTuneInfo(rawAbc);
const recs = compileTuneRecommendations(rawAbc);
const tune = compileTune(rawAbc);
const raw = compileTuneRaw(rawAbc);

console.log('Info:', { name: info.name, slug: info.slug, metre: info.metre });
console.log('Recommendations:', recs);
console.log('Systems:', tune.systems.length);
console.log('--- Canonical .tune ---\\n' + raw);`,
  },

  'offline-sync': {
    title: '5. Offline-First Sync & Catalog Queries',
    group: 'Examples',
    code: `import {
  checkForUpdates,
  getOfflineStatus,
  offlineAll,
  prefetch,
} from '@integrated-psalter/data';
import { getPsalmInfo, loadPsalm } from '@integrated-psalter/data/psalm';
import { getTuneInfo, loadTune, resolveTuneSlug } from '@integrated-psalter/data/tune';

// Synchronous catalog lookups (TLA-loaded)
const ps23Info = getPsalmInfo('23');
const slug = resolveTuneSlug('Abbey <FCC>');
const abbeyInfo = slug ? getTuneInfo(slug) : undefined;

// Prefetch a small subset (uncomment offlineAll() to cache the full corpus)
await prefetch({ psalms: ['23', '100a'], tunes: ['belmontirish', 'old100thirish'] });
// await offlineAll();

// Check cache status & updates
const status = await getOfflineStatus();
const updates = await checkForUpdates();
console.log({ ps23Info, abbeyInfo, status, updates });

// Cache-first parsed loads
const ps23 = await loadPsalm('23');
const abbey = await loadTune('abbeyfcc');
console.log('Loaded:', ps23.stanzas.length, 'stanzas;', abbey.title);`,
  },
};
