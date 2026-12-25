import { loadTune } from '@integrated-psalter/data/tune';
import type { ConcreteSelection } from '@integrated-psalter/selection/concrete';
import { buildAbc, StaffRenderError } from '../abc/index.js';
import {
  createAnimator,
  createSeeker,
  renderAbc,
  resolveAbcjs,
  type AbcjsLike,
  type AnimatorController,
  type StaffRenderOptions,
  type StaffRenderResult,
} from '../abcjs/index.js';

/** Default soundfont URL used by {@link createSynth}. */
export const DEFAULT_SOUND_FONT_URL =
  'https://paulrosen.github.io/midi-js-soundfonts/abcjs/';

/** Playback state emitted by {@link SynthAnimator}. */
export const PlaybackState = {
  Stopped: 'stopped',
  Priming: 'priming',
  Playing: 'playing',
  Paused: 'paused',
} as const;
export type PlaybackState = (typeof PlaybackState)[keyof typeof PlaybackState];

/** Configuration options for Web Audio synth creation. */
export interface SynthOptions {
  readonly soundFontUrl?: string;
  readonly audioContext?: AudioContext;
  readonly onEnded?: () => void;
  readonly abcjs?: AbcjsLike;
  /** Voice layout for audio playback when built from a selection. Defaults to `"satb"`. */
  readonly staffFormat?: string;
}

/** Imperative playback interface returned by {@link createSynth}. */
export interface SynthController {
  play(): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
  prime(): Promise<void>;
  seek(progress: number): Promise<void>;
}

/**
 * Creates a lazily primed Web Audio synthesizer controller backed by `abcjs`.
 * Never attaches globals to `window`.
 */
export function createSynth(
  getAbc: () => Promise<string> | string,
  options: SynthOptions = {},
): SynthController {
  let primePromise: Promise<void> | null = null;
  let audioContext: AudioContext | null = options.audioContext ?? null;
  let synthInstance: ReturnType<AbcjsLike['synth']['CreateSynth'] extends new () => infer R ? () => R : never> | null = null;
  let abcProvider: (() => Promise<string> | string) | undefined = getAbc;

  const prime = (): Promise<void> => {
    primePromise ??= (async () => {
      const abcjs = await resolveAbcjs(options.abcjs);
      if (!audioContext) {
        audioContext = abcjs.synth.activeAudioContext() ?? new AudioContext();
      }
      const abc = await (abcProvider ? abcProvider() : '');
      abcProvider = undefined;

      const synth = new abcjs.synth.CreateSynth();
      synthInstance = synth;

      const visualObj = abcjs.renderAbc('*', abc)[0];
      if (!visualObj) {
        throw new Error('Failed to parse ABC for synth playback');
      }

      await synth.init({
        audioContext,
        visualObj,
        millisecondsPerMeasure: visualObj.millisecondsPerMeasure(),
        options: {
          soundFontUrl: options.soundFontUrl ?? DEFAULT_SOUND_FONT_URL,
          onEnded: options.onEnded,
        },
      });
      await synth.prime();
    })();
    return primePromise;
  };

  return {
    async play() {
      await prime();
      if (audioContext && audioContext.state === 'suspended') {
        await audioContext.resume();
      }
      await synthInstance?.start();
    },
    async prime() {
      await prime();
    },
    async pause() {
      if (!primePromise) return;
      await primePromise;
      await synthInstance?.pause();
    },
    async stop() {
      if (!primePromise) return;
      await primePromise;
      await synthInstance?.stop();
    },
    async seek(progress: number) {
      if (!primePromise) return;
      await primePromise;
      await synthInstance?.seek(progress);
    },
  };
}

/** Creates a {@link SynthController} playing the tune of a {@link ConcreteSelection}. */
export function createSelectionSynth(
  selection: ConcreteSelection,
  options: SynthOptions = {},
): SynthController {
  return createSynth(
    async () => {
      if (selection.tune === null) {
        throw new StaffRenderError('NO_TUNE', 'Selection contains no tune');
      }
      const tuneData = await loadTune(selection.tune);
      return buildAbc(tuneData, null, {
        integrate: false,
        staffFormat: options.staffFormat ?? 'satb',
      });
    },
    options,
  );
}

/** Coordinates an {@link AnimatorController} and {@link SynthController} with typed state events. */
export class SynthAnimator extends EventTarget {
  #state: PlaybackState = PlaybackState.Stopped;
  #pendingSeek: number | null = null;
  #playSeq = 0;

  readonly animator: AnimatorController;
  readonly synth: SynthController;
  loop = false;

  constructor(animator: AnimatorController, synth: SynthController) {
    super();
    this.animator = animator;
    this.synth = synth;

    this.animator.onStop(() => {
      this.#pendingSeek = 0;
      if (this.loop) {
        this.#startPlayback();
      } else {
        this.#setState(PlaybackState.Stopped);
      }
    });
  }

  get state(): PlaybackState {
    return this.#state;
  }

  get isPlaying(): boolean {
    return this.#state === PlaybackState.Playing || this.#state === PlaybackState.Priming;
  }

  #setState(next: PlaybackState): void {
    if (this.#state !== next) {
      this.#state = next;
      this.dispatchEvent(new CustomEvent<PlaybackState>('statechange', { detail: next }));
    }
  }

  #startPlayback(): void {
    const seq = ++this.#playSeq;
    this.#setState(PlaybackState.Priming);
    void this.synth.play().then(
      () => {
        if (seq !== this.#playSeq) {
          return;
        }
        this.animator.play();
        if (this.#pendingSeek !== null) {
          const target = this.#pendingSeek;
          this.#pendingSeek = null;
          this.animator.setProgress(target);
          void this.synth.seek(target);
        }
        this.#setState(PlaybackState.Playing);
      },
      () => {
        if (seq === this.#playSeq) {
          this.#setState(PlaybackState.Stopped);
        }
      },
    );
  }

  play(): void {
    if (!this.isPlaying) {
      this.#startPlayback();
    }
  }

  pause(): void {
    if (this.isPlaying) {
      this.#playSeq += 1;
      this.animator.pause();
      void this.synth.pause();
      this.#setState(PlaybackState.Paused);
    }
  }

  togglePlay(): void {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  prime(): void {
    if (!this.isPlaying) {
      void this.synth.prime();
    }
  }

  stop(): void {
    this.#playSeq += 1;
    this.#pendingSeek = null;
    this.animator.stop();
    void this.synth.stop();
    this.#setState(PlaybackState.Stopped);
  }

  seek(progress: number): void {
    const clamped = Math.max(0, Math.min(1, progress));
    this.animator.setProgress(clamped);
    if (this.isPlaying) {
      void this.synth.seek(clamped);
    } else {
      this.#pendingSeek = clamped;
      void this.synth.prime();
    }
  }

  dispose(): void {
    this.#playSeq += 1;
    this.#pendingSeek = null;
    this.animator.dispose();
    void this.synth.stop();
    this.#setState(PlaybackState.Stopped);
  }
}

/** Combined staff render result wired to playback animation and click-to-seek. */
export interface AnimatedStaffResult extends StaffRenderResult {
  readonly controller: SynthAnimator;
  dispose(): void;
}

/** Renders ABC notation with note-highlight animation, click-to-seek, and synth playback. */
export async function renderAnimatedStaff(
  abc: string,
  getSynthAbc?: (() => Promise<string> | string) | null,
  renderOptions: StaffRenderOptions = {},
  synthOptions: SynthOptions = {},
): Promise<AnimatedStaffResult> {
  const abcjs = await resolveAbcjs(renderOptions.abcjs ?? synthOptions.abcjs);
  const rendered = await renderAbc(abc, { ...renderOptions, abcjs });
  const animator = createAnimator(rendered.visualObj, abcjs);
  const synth = createSynth(getSynthAbc ?? (() => abc), { ...synthOptions, abcjs });
  const controller = new SynthAnimator(animator, synth);
  const removeSeeker = createSeeker(rendered.element, rendered.visualObj, (progress) =>
    controller.seek(progress),
  );

  return {
    ...rendered,
    controller,
    dispose() {
      removeSeeker();
      controller.dispose();
    },
  };
}
