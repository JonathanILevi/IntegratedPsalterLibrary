import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TuneIndexEntry } from '../dist/internal/types.js';
import type { TuneData } from '../dist/tune/parse.js';

const PUBLIC_DIR =
  process.env.PSALTER_PUBLIC_DIR ?? '/home/jonathan/IntegratedPsalterData/public';
if (!existsSync(join(PUBLIC_DIR, 'manifest.json'))) {
  console.error(`manifest.json not found in ${PUBLIC_DIR}. Build IntegratedPsalterData first.`);
  process.exit(1);
}

globalThis.fetch = async (input) => {
  const fullPath = join(PUBLIC_DIR, new URL(String(input)).pathname.replace(/^\/+/, ''));
  return existsSync(fullPath)
    ? new Response(readFileSync(fullPath, 'utf8'), { status: 200 })
    : new Response('Not found', { status: 404 });
};

const {
  cacheAll,
  compileTune,
  compileTuneInfo,
  compileTuneRaw,
  compileTuneRecommendations,
  getTuneInfo,
  loadPsalmRaw,
  loadTune,
  loadTuneRaw,
} = await import('../dist/index.js');
const { getPsalmRecommendations } = await import('../dist/recommendations/index.js');

const USER_CUSTOM_ABC = `%abc-2.1
X:1
T:User Custom Tune
%%rec irish 23
P:CM
M:4/4
L:1/4
K:Gmaj
[V:S] G | GBAG | GFG || c | BAA^G | A2 ||
[V:A] D | DGFE | ED/C/B, || E | =FC/D/EE | E2 ||
[V:T] B, | DDDB, | CA,B, || C | DA,B,B, | C2 ||
[V:B] G, | DG,D,E, | C,D,G, || A, | D,=F,E,E, | A,2 ||
[V:S] d | BGcB | AGF || D | EGGF | G2 |]
[V:A] D | DDGF | EB,D || D | CDED | D2 |]
[V:T] A, | G,B,CD | EG,A, || G, | G,G,C/B,/A, | B,2 |]
[V:B] F, | G,G,/=F,/E,D, | C,E,D, || B,, | C,B,,A,,D, | G,,2 |]
`;

const customAbc: Record<string, string> = { usercustomtune: USER_CUSTOM_ABC };
async function loadCustomOrHostedTuneRaw(tune: string): Promise<string> {
  const abc = customAbc[tune];
  return abc !== undefined ? compileTuneRaw(abc) : loadTuneRaw(tune);
}

await cacheAll();

const hostedData: TuneData = await loadTune('aberfeldy');
const customData: TuneData = compileTune(USER_CUSTOM_ABC);
const hostedInfo: TuneIndexEntry | undefined = getTuneInfo('aberfeldy');
const customInfo: TuneIndexEntry = compileTuneInfo(USER_CUSTOM_ABC);
const hostedRecs = getPsalmRecommendations('aberfeldy' as Parameters<typeof getPsalmRecommendations>[0]);
const customRecs: string[] = compileTuneRecommendations(USER_CUSTOM_ABC);

console.log(`Hosted Psalm 23: ${(await loadPsalmRaw('23')).split('\n').length} lines`);
console.log(`Custom tune raw: ${(await loadCustomOrHostedTuneRaw('usercustomtune')).split('\n').length} lines`);
console.log(`Hosted Aberfeldy: "${hostedData.title}" | metre=${hostedInfo?.metre} | recs=${hostedRecs.length}`);
console.log(`Custom ABC tune: "${customData.title}" | metre=${customInfo.metre} | recs=${JSON.stringify(customRecs)}`);
