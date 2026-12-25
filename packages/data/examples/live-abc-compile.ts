import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  compileTune,
  compileTuneAll,
  compileTuneInfo,
  compileTuneRaw,
  compileTuneRecommendations,
} from '../dist/tune-compiler/index.js';

const ABC_DIR =
  process.env.PSALTER_ABC_DIR ?? '/home/jonathan/IntegratedPsalterData/sources/abcTunes';

const CUSTOM_ABC = `%abc-2.1
X:1
T:Custom Demo <Live>
T:Demo Alternate <Live>
%%alias Custom Alias
%%keyword Live Example
%%rec irish 23
%%rec fcc 100a: 1-4
P:CM
C:Example Composer
O:2026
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
`;

console.log('=== 1. compileTune ===');
const data = compileTune(CUSTOM_ABC);
console.log({ title: data.title, metre: data.metre, systemsCount: data.systems.length });

console.log('\n=== 2. compileTuneInfo ===');
console.log(compileTuneInfo(CUSTOM_ABC, 1));

console.log('\n=== 3. compileTuneRecommendations ===');
console.log(compileTuneRecommendations(CUSTOM_ABC));

console.log('\n=== 4. compileTuneAll ===');
console.log(compileTuneAll(CUSTOM_ABC).map((i) => ({ slug: i.slug, title: i.title })));

console.log('\n=== 5. compileTuneRaw on Aberfeldy.abc ===');
const aberfeldyAbc = readFileSync(join(ABC_DIR, 'Aberfeldy.abc'), 'utf8');
console.log(compileTuneRaw(aberfeldyAbc));
