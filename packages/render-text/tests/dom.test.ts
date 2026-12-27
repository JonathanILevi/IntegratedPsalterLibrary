import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parsePsalmData } from '@integrated-psalter/data/psalm/parse';
import { parseConcreteSelection } from '@integrated-psalter/selection/concrete';
import {
  buildPsalmSelectionData,
  fetchPsalmSelectionData,
} from '@integrated-psalter/selection/data';
import { calcIndent, renderText } from '../src/dom/index.js';
import { injectTextViewStyles, TEXT_VIEW_CSS } from '../src/styles/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

class FakeTextNode {
  readonly nodeType = 3;
  constructor(public textContent: string) {}
  toHtml(): string {
    return escapeHtml(this.textContent);
  }
}

class FakeElement {
  readonly nodeType = 1;
  readonly tagName: string;
  readonly attributes = new Map<string, string>();
  readonly children: (FakeElement | FakeTextNode)[] = [];

  constructor(tag: string) {
    this.tagName = tag.toLowerCase();
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }

  set className(val: string) {
    this.attributes.set('class', val);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  appendChild<T extends FakeElement | FakeTextNode>(child: T): T {
    this.children.push(child);
    return child;
  }

  querySelector(selector: string): FakeElement | null {
    const match = /^style\[([^=]+)="([^"]+)"\]$/.exec(selector);
    if (!match) return null;
    const [, attr, val] = match;
    for (const child of this.children) {
      if (child instanceof FakeElement) {
        if (child.tagName === 'style' && child.getAttribute(attr!) === val) {
          return child;
        }
        const nested = child.querySelector(selector);
        if (nested) return nested;
      }
    }
    return null;
  }

  toHtml(): string {
    let attrStr = '';
    for (const [k, v] of this.attributes) {
      attrStr += ` ${k}="${escapeHtml(v)}"`;
    }
    const inner = this.children.map((c) => c.toHtml()).join('');
    return `<${this.tagName}${attrStr}>${inner}</${this.tagName}>`;
  }
}

function createFakeDocument(): Document {
  const head = new FakeElement('head');
  const fake = {
    head,
    createElement: (tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => new FakeTextNode(text),
  };
  return fake as unknown as Document;
}

const PSALM_1_RAW = `subtitle: 
metre: CM
from_verses: 1, 1b, 3, 3b, 5, 6
to_verses: 1a, 2, 3a, 4, 5, 6

---

{1}{d|m}That man hath per<->fect bless<->ed<->ness,
who walk<->eth not a<->stray{m|_}
In coun<->sel of un<->god<->ly men,
nor stands in sin<->ners' way,

Nor sit<->teth in the scorn<->er's chair:
{2}But plac<->eth his de<->light{m|_}
Up<->on {L|God}'s law, and med<->i<->tates{m|_}
on his law day and night.

{3}{d|mf}He shall be like a tree that grows
near plant<->ed by a riv{f|er},
Which in his sea<->son yields his fruit,
and his leaf fad<->eth nev{f|er}:

And all he doth shall pros<->per well
{4}{d|mp}The wick<->ed are not so;
But like they are un<->to the chaff,
which wind drives to and fro.
`;

const PSALM_3_RAW = `subtitle: A Psalm of David, when he fled from Absalom his son.
metre: CM
from_verses: 1, 3, 5, 7, 8
to_verses: 2, 4, 6, 7, 8

---

{1}{d|mp}O {L|Lord}, how are my foes in<->creas'd?
a<->gainst me man<->y rise.
{2}Man<->y say of my soul, For him
in {L|God} no suc<->cour lies.

{3}{d|m}Yet thou my shield and glo<->ry art,
th' e<->xalt<->er of my head.
{4}I cry'd un<->to the {L|Lord}, he heard
me from his ho<->ly hill.

{5}{d|p}I laid me down, and slept, I wak'd;
for {L|God} sus<->tain<->ed me.
{6}I will not fear, though tens of thousands
set round a<->gainst me be.

{7}{d|m}A<->rise, O {L|Lord}; save me, my {L|God};
for thou hast strook my foes
Up<->on the cheek<->bone, and the teeth
of wick<->ed men hast broke.

{8}{d|f}Sal<->va<-->tion doth appertain
un<->to the {L|Lord} a<->lone:
Thy bless<->ing, Lord, for ev<->er<->more
thy peo<->ple is up<->on.
`;

const PSALM_100A_RAW = `subtitle: A Psalm of praise.
metre: LM
from_verses: 1, 3
to_verses: 2, 4

---

{1}{d|f}All peo<->ple that on earth do dwell,
sing to the {L|Lord} with cheer<->ful voice.
{2}Him serve with mirth, his praise forth tell,
come ye be<->fore him and re<->joice.

{3}{d|mf}Know that the {L|Lord} is {L|God} in<->deed;
with<->out our aid he did us make:
We are his flock, he doth us feed,
and for his sheep he doth us take.
`;

const PSALM_119_RAW = `subtitle: 
metre: CM
from_verses: 1, 3, 9, 11
to_verses: 2, 4, 10, 12
part: 0 = ALEPH. The 1st Part.
part: 1 = BETH. The 2nd Part.

---

{1}{d|mf}Bless<->ed are they that un<->de<->fil'd,
and up<->right in the way,
Who in the {L|Lord}'s most ho<->ly law
do walk, and do not stray.

{2}Bless<->ed are they who to ob<->serve
his stat<->utes are in<->clin'd,
And who do seek the liv<->ing {L|Lord}
with their whole heart and mind.

{9}{d|mf}By what means shall a young man learn
his way to pu<->ri<->fy?
If he ac<->cord<->ing to thy word
there<->to con<->duct and guide.

{10}Un<->feign<->ed<->ly thee have I sought
with all my soul and heart:
O let me not from the right path
of thy com<->mands de<->part.
`;

const PSALM_136B_RAW = `subtitle: 
metre: 66 66 88
from_verses: 1, 2
to_verses: 1, 2

---

{1}{d|f}Praise God, for he is kind:
His mercy lasts for aye.
Give thanks with heart and mind
To God of gods alway:
For certainly
His mercies dure
Most firm and sure
Eternally.

{2}The Lord of lords praise ye,
Whose mercies still endure.
Great wonders only he
Doth work by his great pow'r:
For certainly
His mercies dure
Most firm and sure
Eternally.
`;

function renderToHtmlString(
  data: Parameters<typeof renderText>[0],
  options?: Parameters<typeof renderText>[1],
): string {
  const fakeDoc = createFakeDocument();
  return (renderText(data, options, fakeDoc) as unknown as FakeElement).toHtml();
}

describe('render-text dom & styles', () => {
  it('calculates indentation for all metres and 66 66 88 strategies', () => {
    // CM / SM / 10 10 10 10 10
    expect(calcIndent('CM', 0)).toBe(0);
    expect(calcIndent('CM', 1)).toBe(8);
    expect(calcIndent('CM', 2)).toBe(0);
    expect(calcIndent('CM', 3)).toBe(8);
    expect(calcIndent('SM', 1, { offLineIndent: 4 })).toBe(4);
    expect(calcIndent('10 10 10 10 10', 1)).toBe(8);

    // LM / 66 66
    expect(calcIndent('LM', 0)).toBe(0);
    expect(calcIndent('LM', 1)).toBe(0);
    expect(calcIndent('LM', 1, { lmLineIndent: 3 })).toBe(3);
    expect(calcIndent('66 66', 1, { lmLineIndent: 2 })).toBe(2);

    // 66 66 88
    expect(calcIndent('66 66 88', 0, { indent666688: 'secondHalf' })).toBe(0);
    expect(calcIndent('66 66 88', 3, { indent666688: 'secondHalf' })).toBe(0);
    expect(calcIndent('66 66 88', 4, { indent666688: 'secondHalf' })).toBe(8);
    expect(calcIndent('66 66 88', 7, { indent666688: 'secondHalf' })).toBe(8);

    expect(calcIndent('66 66 88', 0, { indent666688: 'offLines' })).toBe(0);
    expect(calcIndent('66 66 88', 1, { indent666688: 'offLines' })).toBe(8);
    expect(calcIndent('66 66 88', 1, { indent666688: 'offLines', lmLineIndent: 4 })).toBe(4);

    expect(calcIndent('66 66 88', 0, { indent666688: 'both', lmLineIndent: 2 })).toBe(0);
    expect(calcIndent('66 66 88', 1, { indent666688: 'both', lmLineIndent: 2 })).toBe(2);
    expect(calcIndent('66 66 88', 4, { indent666688: 'both', lmLineIndent: 2 })).toBe(8);
    expect(calcIndent('66 66 88', 5, { indent666688: 'both', lmLineIndent: 2 })).toBe(10);
  });

  it('renders Psalm 1 with header, verses, dynamics, lordsName, and feminine ending', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 1'), [p1]);
    const html = renderToHtmlString(data);

    expect(html).toContain('class="textView"');
    expect(html).toContain('<h1 class="textView-title">Psalm 1</h1>');
    expect(html).toContain('class="textView-psalmBody"');
    expect(html).toContain('class="textView-stanza"');
    expect(html).toContain('textView-headVerse');
    expect(html).toContain('textView-headDynamic');
    expect(html).toContain('That man hath perfect blessedness,');
    expect(html).toContain('textView-lordsName');
    expect(html).toContain('God');
    expect(html).toContain('textView-feminineEnding');
    expect(html).toContain('er');
  });

  it('renders versioned Psalm 100a header and subtitle', () => {
    const p100a = parsePsalmData(PSALM_100A_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 100a'), [p100a]);
    const html = renderToHtmlString(data);

    expect(html).toContain('<h1 class="textView-title">Psalm 100</h1>');
    expect(html).toContain('<h2 class="textView-versionTitle">First Version, LM</h2>');
    expect(html).toContain('<h6 class="textView-subtitle">A Psalm of praise.</h6>');
  });

  it('renders Psalm 119 part division headings', () => {
    const p119 = parsePsalmData(PSALM_119_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 119 p:1'), [p119]);
    const html = renderToHtmlString(data);

    expect(html).toContain('class="textView-partTitleArea"');
    expect(html).toContain('ALEPH. The 1st Part.');
    expect(html).toContain('Blessed are they that undefil&#39;d,');
  });

  it('omits dynamic column and tags when dynamics is false', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 1'), [p1]);
    const html = renderToHtmlString(data, { dynamics: false });

    expect(html).toContain('data-dynamics="false"');
    expect(html).not.toContain('textView-headDynamic');
    expect(html).not.toContain('textView-inlineDynamic');
    expect(html).not.toContain('textView-dynamicColumn');
  });

  it('handles pronunciation marks and em-dash option', () => {
    const p3 = parsePsalmData(PSALM_3_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 3'), [p3]);

    const defaultHtml = renderToHtmlString(data);
    expect(defaultHtml).toContain('Salvation doth appertain');
    expect(defaultHtml).not.toContain('textView-mark');

    const pronoHtml = renderToHtmlString(data, { pronoMarks: true });
    expect(pronoHtml).toContain('textView-mark');
    expect(pronoHtml).toContain('—');
  });

  it('supports stanza grouping options and never groups 66 66 88', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 1'), [p1]);

    const groupedHtml = renderToHtmlString(data);
    expect(groupedHtml.split('<p class="textView-stanza">').length - 1).toBe(2);

    const singleHtml = renderToHtmlString(data, { groupStanzas: 'none' });
    expect(singleHtml.split('<p class="textView-stanza">').length - 1).toBe(4);

    const p136b = parsePsalmData(PSALM_136B_RAW);
    const html136b = renderToHtmlString(
      {
        title: { psalmTitle: 'Psalm 136b:1-2', longPsalmTitle: null },
        metre: '66 66 88',
        subtitles: [],
        parts: [],
        stanzas: p136b.stanzas,
      },
      { groupStanzas: 'selection' },
    );
    expect(html136b.split('<p class="textView-stanza">').length - 1).toBe(2);
  });

  it('respects part boundaries when grouping stanzas', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const html = renderToHtmlString(
      {
        title: { psalmTitle: 'Psalm 119', longPsalmTitle: null },
        metre: 'CM',
        subtitles: [],
        parts: [
          { stanza: 0, name: 'Part 1' },
          { stanza: 1, name: 'Part 2' },
        ],
        stanzas: [p1.stanzas[0]!, p1.stanzas[1]!],
      },
      { groupStanzas: 'selection' },
    );
    expect(html.split('<p class="textView-stanza">').length - 1).toBe(2);
    expect(html).toContain('Part 1');
    expect(html).toContain('Part 2');
  });

  it('renders carried-over dynamic mark in parentheses', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 1:1b-2'), [p1]);
    const html = renderToHtmlString(data);

    expect(html).toContain('textView-addedDynamic');
    expect(html).toContain('(m)');
  });

  it('renders attribution footer with link to library.psalterapp.com', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 1'), [p1]);
    const html = renderToHtmlString(data);

    expect(html).toContain(
      '<div class="textView-attribution">Rendered using the <a href="https://library.psalterapp.com">Integrated Psalter Library</a>, from psalterapp.com and using tune and text data, by permission.</div>',
    );
  });

  it('omits attribution footer on psalterapp.com domains and includes it elsewhere', () => {
    const p1 = parsePsalmData(PSALM_1_RAW);
    const data = buildPsalmSelectionData(parseConcreteSelection('Psalm 1'), [p1]);

    const renderWithHost = (hostname: string) => {
      const fakeDoc = {
        ...createFakeDocument(),
        location: { hostname },
      } as unknown as Document;
      const el = renderText(data, {}, fakeDoc) as unknown as FakeElement;
      return el.toHtml();
    };

    expect(renderWithHost('psalterapp.com')).not.toContain('textView-attribution');
    expect(renderWithHost('app.psalterapp.com')).not.toContain('textView-attribution');
    expect(renderWithHost('PSALTERAPP.COM')).not.toContain('textView-attribution');
    expect(renderWithHost('notpsalterapp.com')).toContain('textView-attribution');
    expect(renderWithHost('example.com')).toContain('textView-attribution');
  });

  it('renders empty document without titleArea', () => {
    const html = renderToHtmlString({
      title: { psalmTitle: '', longPsalmTitle: null },
      metre: 'CM',
      subtitles: [],
      parts: [],
      stanzas: [],
    });
    expect(html).toBe(
      '<div class="textView" data-renderMode="text"><div></div><div class="textView-psalmBody" data-dynamics="true"></div><div class="textView-attribution">Rendered using the <a href="https://library.psalterapp.com">Integrated Psalter Library</a>, from psalterapp.com and using tune and text data, by permission.</div></div>',
    );
  });

  it('uses createTextNode safely for special HTML characters', () => {
    const html = renderToHtmlString({
      title: { psalmTitle: 'Psalm <1>', longPsalmTitle: null },
      metre: 'CM',
      subtitles: ['A & B "quoted"'],
      parts: [],
      stanzas: [['<img src=x onerror=alert(1)>']],
    });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<1>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('wraps whole-word "Lord" in subtitles with textView-lordsName span', () => {
    const html = renderToHtmlString({
      title: { psalmTitle: 'Psalm 18', longPsalmTitle: null },
      metre: 'CM',
      subtitles: [
        'To the chief Musician, A Psalm of David, the servant of the Lord, who spake unto the Lord the words of this song in the day that the Lord delivered him from the hand of all his enemies, and from the hand of Saul: And he said,',
        'A Prayer of Moses the man of God.',
        'Lordship and landlord stay plain.',
      ],
      parts: [],
      stanzas: [],
    });
    expect(html).toContain(
      '<h6 class="textView-subtitle">To the chief Musician, A Psalm of David, the servant of the <span class="textView-lordsName">Lord</span>, who spake unto the <span class="textView-lordsName">Lord</span> the words of this song in the day that the <span class="textView-lordsName">Lord</span> delivered him from the hand of all his enemies, and from the hand of Saul: And he said,</h6>',
    );
    expect(html).toContain('<h6 class="textView-subtitle">A Prayer of Moses the man of God.</h6>');
    expect(html).toContain('<h6 class="textView-subtitle">Lordship and landlord stay plain.</h6>');
  });

  it('renders endtitles after the psalm body and before attribution', () => {
    const html = renderToHtmlString({
      title: { psalmTitle: 'Psalm 72', longPsalmTitle: null },
      metre: 'CM',
      subtitles: ['A Psalm for Solomon.'],
      endtitles: ['The prayers of David the son of Jesse are ended.'],
      parts: [],
      stanzas: [['{19}And blessed be his glorious name']],
    });
    const bodyEnd = html.indexOf('</div>', html.indexOf('class="textView-psalmBody"'));
    const endSubIdx = html.indexOf(
      '<h6 class="textView-subtitle textView-endtitle">The prayers of David the son of Jesse are ended.</h6>',
    );
    const attrIdx = html.indexOf('class="textView-attribution"');
    expect(endSubIdx).toBeGreaterThan(bodyEnd);
    expect(attrIdx).toBeGreaterThan(endSubIdx);

    const withoutEndSub = renderToHtmlString({
      title: { psalmTitle: 'Psalm 72', longPsalmTitle: null },
      metre: 'CM',
      subtitles: ['A Psalm for Solomon.'],
      parts: [],
      stanzas: [['{1}O Lord, thy judgments give the king']],
    });
    expect(withoutEndSub).not.toContain('textView-endtitle');
  });

  it('works with async fetchPsalmSelectionData()', async () => {
    const data = await fetchPsalmSelectionData('Psalm 1');
    const html = renderToHtmlString(data);

    expect(html).toContain('<h1 class="textView-title">Psalm 1</h1>');
    expect(html).toContain('That man hath perfect blessedness,');
  });

  it('injects text view styles idempotently and matches styles/text-view.css', () => {
    const fakeDoc = createFakeDocument();
    const s1 = injectTextViewStyles(fakeDoc);
    const s2 = injectTextViewStyles(fakeDoc);
    expect(s1).toBe(s2);
    expect((fakeDoc.head as unknown as FakeElement).children).toHaveLength(1);

    const cssFile = readFileSync(join(__dirname, '../styles/text-view.css'), 'utf-8');
    expect(TEXT_VIEW_CSS).toBe(cssFile);
  });
});

const CORPUS_DIR =
  process.env.PSALTER_DATA_DIR ?? '/home/jonathan/corework/rust/crates/core/data';
const hasCorpus = existsSync(join(CORPUS_DIR, 'psalms'));

describe.skipIf(!hasCorpus)('render-text dom corpus smoke', () => {
  it('renders real Psalm 23, Psalm 100a, Psalm 119 p1-2, and Psalm 136b', async () => {
    const h23 = renderToHtmlString(await fetchPsalmSelectionData('Psalm 23'));
    expect(h23).toContain('<h1 class="textView-title">Psalm 23</h1>');

    const h100a = renderToHtmlString(await fetchPsalmSelectionData('Psalm 100a'));
    expect(h100a).toContain('<h1 class="textView-title">Psalm 100</h1>');
    expect(h100a).toContain('<h2 class="textView-versionTitle">First Version, LM</h2>');

    const h119 = renderToHtmlString(await fetchPsalmSelectionData('Psalm 119 p1-2'));
    expect(h119).toContain('Aleph:  The 1st Part');
    expect(h119).toContain('Beth:  The 2nd Part');

    const h136b = renderToHtmlString(await fetchPsalmSelectionData('Psalm 136b'));
    expect(h136b).toContain('<h1 class="textView-title">Psalm 136</h1>');
    expect(h136b).toContain('<h2 class="textView-versionTitle">Second Version, 66 66 88</h2>');
  });
});
