import { describe, expect, it, vi } from 'vitest';
import { ABC_ATTRIBUTION_LINE } from '../src/abc/index.js';
import {
  absolutizeTextLineSpacing,
  renderAbcSync,
  type AbcjsLike,
  type AnimatorController,
} from '../src/abcjs/index.js';
import { STAFF_VIEW_CSS } from '../src/styles/index.js';
import {
  PlaybackState,
  SynthAnimator,
  type SynthController,
} from '../src/synth/index.js';

describe('render-staff/abcjs & synth helpers', () => {
  it('exports staff-view CSS stylesheet string', () => {
    expect(STAFF_VIEW_CSS).toContain('.abcjsStaffView');
    expect(STAFF_VIEW_CSS).toContain('.-highlight');
  });

  it('transitions SynthAnimator cleanly through playback states and loop restart', async () => {
    let stopCb: (() => void) | null = null;
    let resolvePlay: (() => void) | null = null;

    const animator: AnimatorController = {
      play: vi.fn(),
      pause: vi.fn(),
      stop: vi.fn(),
      setProgress: vi.fn(),
      onStop: (cb) => {
        stopCb = cb;
      },
      dispose: vi.fn(),
    };

    const synth: SynthController = {
      play: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolvePlay = resolve;
          }),
      ),
      pause: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
      prime: vi.fn(async () => {}),
      seek: vi.fn(async () => {}),
    };

    const states: PlaybackState[] = [];
    const controller = new SynthAnimator(animator, synth);
    controller.addEventListener('statechange', (ev) => {
      states.push((ev as CustomEvent<PlaybackState>).detail);
    });

    expect(controller.state).toBe(PlaybackState.Stopped);
    expect(controller.isPlaying).toBe(false);

    controller.play();
    expect(controller.state).toBe(PlaybackState.Priming);
    expect(controller.isPlaying).toBe(true);

    resolvePlay!();
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.state).toBe(PlaybackState.Playing);
    expect(animator.play).toHaveBeenCalledTimes(1);

    controller.pause();
    expect(controller.state).toBe(PlaybackState.Paused);
    expect(animator.pause).toHaveBeenCalledTimes(1);
    expect(synth.pause).toHaveBeenCalledTimes(1);

    // Seek while paused stores pending seek and primes synth
    controller.seek(0.42);
    expect(animator.setProgress).toHaveBeenCalledWith(0.42);
    expect(synth.prime).toHaveBeenCalledTimes(1);

    // Loop restart on animator stop
    controller.loop = true;
    stopCb!();
    expect(controller.state).toBe(PlaybackState.Priming);
    resolvePlay!();
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.state).toBe(PlaybackState.Playing);
    expect(synth.seek).toHaveBeenCalledWith(0);

    controller.dispose();
    expect(controller.state).toBe(PlaybackState.Stopped);
    expect(animator.dispose).toHaveBeenCalledTimes(1);
    expect(states[0]).toBe(PlaybackState.Priming);
  });

  it('strips ABC attribution before abcjs render and appends linked HTML footer', () => {
    class FakeTextNode {
      constructor(public textContent: string) {}
    }

    class FakeElement {
      readonly nodeName: string;
      readonly tagName: string;
      readonly attributes = new Map<string, string>();
      readonly children: (FakeElement | FakeTextNode)[] = [];
      readonly classList = {
        add: (cls: string) => {
          const prev = this.attributes.get('class');
          this.attributes.set('class', prev ? `${prev} ${cls}` : cls);
        },
      };

      constructor(tag: string) {
        this.tagName = tag.toLowerCase();
        this.nodeName = tag.toUpperCase();
      }

      get firstChild(): FakeElement | FakeTextNode | null {
        return this.children[0] ?? null;
      }

      get firstElementChild(): FakeElement | null {
        return (this.children.find((c) => c instanceof FakeElement) as FakeElement) ?? null;
      }

      set className(val: string) {
        this.attributes.set('class', val);
      }

      get className(): string {
        return this.attributes.get('class') ?? '';
      }

      setAttribute(k: string, v: string): void {
        this.attributes.set(k, v);
      }

      getAttribute(k: string): string | null {
        return this.attributes.get(k) ?? null;
      }

      removeAttribute(k: string): void {
        this.attributes.delete(k);
      }

      appendChild<T extends FakeElement | FakeTextNode>(child: T): T {
        this.children.push(child);
        return child;
      }

      removeChild(child: FakeElement | FakeTextNode): void {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
      }

      querySelectorAll(selector: string): FakeElement[] {
        const results: FakeElement[] = [];
        const tag = selector.toLowerCase();
        const walk = (node: FakeElement) => {
          for (const child of node.children) {
            if (child instanceof FakeElement) {
              if (child.tagName === tag) results.push(child);
              walk(child);
            }
          }
        };
        walk(this);
        return results;
      }

      toHtml(): string {
        let attrs = '';
        for (const [k, v] of this.attributes) {
          attrs += ` ${k}="${v}"`;
        }
        const inner = this.children
          .map((c) => (c instanceof FakeElement ? c.toHtml() : c.textContent))
          .join('');
        return `<${this.tagName}${attrs}>${inner}</${this.tagName}>`;
      }
    }

    const body = new FakeElement('body');
    const fakeDoc = {
      body,
      createElement: (tag: string) => new FakeElement(tag),
      createTextNode: (text: string) => new FakeTextNode(text),
    } as unknown as Document;

    const seenAbc: string[] = [];
    const mockAbcjs: AbcjsLike = {
      renderAbc: (el, abc) => {
        seenAbc.push(abc);
        const target = el as unknown as FakeElement;
        const svg = new FakeElement('svg');
        svg.setAttribute('width', '500');
        svg.setAttribute('height', '200');
        target.appendChild(svg);
        return [{ noteTimings: [], millisecondsPerMeasure: () => 2000 }];
      },
      TimingCallbacks: class {
        start() {}
        pause() {}
        stop() {}
        setProgress() {}
      },
      synth: {
        CreateSynth: class {
          async init() {}
          async prime() {}
          start() {}
          pause() {}
          stop() {}
          seek() {}
        },
        activeAudioContext: () => null,
      },
    };

    const inputAbc = `X:1\nT:Test\nK:C\nCDEF|\n${ABC_ATTRIBUTION_LINE}\n`;
    const res = renderAbcSync(inputAbc, mockAbcjs, {
      document: fakeDoc,
      oneSvgPerLine: false,
    });

    // Original ABC string is preserved on the result
    expect(res.abc).toBe(inputAbc);
    // Plain-text %%center directive was stripped before passing to abcjs
    expect(seenAbc[0]).not.toContain(ABC_ATTRIBUTION_LINE);
    // Rendered element wraps SVG + linked attribution footer
    const html = (res.element as unknown as FakeElement).toHtml();
    expect(html).toContain('class="abcjsStaffView"');
    expect(html).toContain('<svg');
    expect(html).toContain(
      '<div class="abcjsStaffView-attribution">Rendered using the <a href="https://library.psalterapp.com">Integrated Psalter Library</a>, from psalterapp.com and using tune and text data, by permission.</div>',
    );

    // Omits attribution footer on psalterapp.com and subdomains, includes it on other domains
    for (const [hostname, shouldHaveAttribution] of [
      ['psalterapp.com', false],
      ['app.psalterapp.com', false],
      ['PSALTERAPP.COM', false],
      ['notpsalterapp.com', true],
      ['example.com', true],
    ] as const) {
      const hostDoc = {
        ...fakeDoc,
        location: { hostname },
      } as unknown as Document;
      const hostRes = renderAbcSync(inputAbc, mockAbcjs, {
        document: hostDoc,
        oneSvgPerLine: false,
      });
      const hostHtml = (hostRes.element as unknown as FakeElement).toHtml();
      expect(hostHtml.includes('abcjsStaffView-attribution')).toBe(shouldHaveAttribution);
    }
  });

  it('satisfies AbcjsLike structural interface with minimal mock', () => {
    const mock: AbcjsLike = {
      renderAbc: () => [{ noteTimings: [], millisecondsPerMeasure: () => 2000 }],
      TimingCallbacks: class {
        start() {}
        pause() {}
        stop() {}
        setProgress() {}
      },
      synth: {
        CreateSynth: class {
          async init() {}
          async prime() {}
          start() {}
          pause() {}
          stop() {}
          seek() {}
        },
        activeAudioContext: () => null,
      },
    };
    expect(mock.renderAbc('', '')).toHaveLength(1);
  });

  it('absolutizeTextLineSpacing converts em dy on direct-child tspans only', () => {
    class MiniEl {
      readonly tagName: string;
      readonly attributes = new Map<string, string>();
      readonly children: MiniEl[] = [];

      constructor(tag: string, attrs: Record<string, string> = {}) {
        this.tagName = tag.toLowerCase();
        for (const [k, v] of Object.entries(attrs)) {
          this.attributes.set(k, v);
        }
      }

      getAttribute(k: string): string | null {
        return this.attributes.get(k) ?? null;
      }

      setAttribute(k: string, v: string): void {
        this.attributes.set(k, v);
      }

      appendChild(child: MiniEl): MiniEl {
        this.children.push(child);
        return child;
      }

      querySelectorAll(selector: string): MiniEl[] {
        const results: MiniEl[] = [];
        const tag = selector.toLowerCase();
        const walk = (node: MiniEl) => {
          for (const child of node.children) {
            if (child.tagName === tag) results.push(child);
            walk(child);
          }
        };
        walk(this);
        return results;
      }
    }

    const root = new MiniEl('div');
    const svg = root.appendChild(new MiniEl('svg'));

    // Standard lyric text with numeric font-size
    const lyricText = svg.appendChild(new MiniEl('text', { 'font-size': '13' }));
    const line1 = lyricText.appendChild(new MiniEl('tspan', { x: '10' }));
    const line2 = lyricText.appendChild(new MiniEl('tspan', { x: '10', dy: '1.2em' }));
    const nested = line2.appendChild(new MiniEl('tspan', { dy: '-0.3em' }));
    const line3 = lyricText.appendChild(new MiniEl('tspan', { x: '10', dy: '1.2em' }));
    const pxSpan = lyricText.appendChild(new MiniEl('tspan', { x: '10', dy: '10px' }));

    // Text with no font-size attribute should be skipped
    const noSizeText = svg.appendChild(new MiniEl('text'));
    const noSizeSpan = noSizeText.appendChild(new MiniEl('tspan', { dy: '1.2em' }));

    absolutizeTextLineSpacing(root as unknown as ParentNode);

    expect(line1.getAttribute('dy')).toBeNull();
    expect(line2.getAttribute('dy')).toBe('15.6');
    expect(line3.getAttribute('dy')).toBe('15.6');
    // Nested tspan (e.g. chord symbol / lyric prefix inner tspan) must be untouched
    expect(nested.getAttribute('dy')).toBe('-0.3em');
    // Non-em dy must be untouched
    expect(pxSpan.getAttribute('dy')).toBe('10px');
    // Text without font-size must be untouched
    expect(noSizeSpan.getAttribute('dy')).toBe('1.2em');
  });
});
