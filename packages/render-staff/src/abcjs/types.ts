/** Bounding box rectangle attached to an ABCJS timing event. */
export interface AbcjsNoteTiming {
  readonly type: string;
  readonly milliseconds: number;
  readonly left: number | null;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly measureStart?: boolean;
  readonly elements?: readonly (readonly Element[])[];
}

/** Minimal visual object returned by `ABCJS.renderAbc`. */
export interface AbcjsTuneObject {
  readonly noteTimings?: readonly AbcjsNoteTiming[];
  millisecondsPerMeasure(): number;
}

/** Options forwarded to `ABCJS.renderAbc`. */
export interface AbcjsRenderOptions {
  staffwidth?: number;
  scale?: number;
  oneSvgPerLine?: boolean;
  expandToWidest?: boolean;
  add_classes?: boolean;
  selectTypes?: boolean;
  [key: string]: unknown;
}

/** Callback configuration for `ABCJS.TimingCallbacks`. */
export interface AbcjsTimingCallbackOptions {
  eventCallback(ev: AbcjsNoteTiming | null): void;
}

/** Minimal timing controller created by `new ABCJS.TimingCallbacks(...)`. */
export interface AbcjsTimingCallbacks {
  start(): void;
  pause(): void;
  stop(): void;
  setProgress(progress: number): void;
}

/** Minimal Web Audio synth instance created by `new ABCJS.synth.CreateSynth()`. */
export interface AbcjsSynthInstance {
  init(params: {
    audioContext: AudioContext;
    visualObj: AbcjsTuneObject;
    millisecondsPerMeasure: number;
    options?: {
      soundFontUrl?: string;
      onEnded?: () => void;
    };
  }): Promise<unknown>;
  prime(): Promise<unknown>;
  start(): unknown;
  pause(): unknown;
  stop(): unknown;
  seek(progress: number): unknown;
}

/** Structural interface covering the subset of `abcjs` v6 used by `@integrated-psalter/render-staff`. */
export interface AbcjsLike {
  renderAbc(
    output: HTMLElement | string,
    abc: string,
    params?: AbcjsRenderOptions,
  ): readonly AbcjsTuneObject[];
  readonly TimingCallbacks: new (
    visualObj: AbcjsTuneObject,
    options: AbcjsTimingCallbackOptions,
  ) => AbcjsTimingCallbacks;
  readonly synth: {
    readonly CreateSynth: new () => AbcjsSynthInstance;
    activeAudioContext(): AudioContext | null | undefined;
  };
}

/**
 * Resolves an `abcjs` instance from an explicit argument, `globalThis.ABCJS`,
 * or dynamic `import('@integrated-psalter/abcjs')`. Throws an explicit error if none is available.
 */
export async function resolveAbcjs(explicit?: AbcjsLike): Promise<AbcjsLike> {
  if (explicit) {
    return explicit;
  }
  const globalCandidate = (globalThis as { ABCJS?: AbcjsLike }).ABCJS;
  if (globalCandidate && typeof globalCandidate.renderAbc === 'function') {
    return globalCandidate;
  }
  try {
    // @ts-expect-error -- @integrated-psalter/abcjs types/index.d.ts is not a module
    const mod = (await import('@integrated-psalter/abcjs')) as unknown as {
      default?: AbcjsLike;
    } & Partial<AbcjsLike>;
    const resolved =
      mod.default && typeof mod.default.renderAbc === 'function'
        ? mod.default
        : typeof mod.renderAbc === 'function'
          ? (mod as AbcjsLike)
          : undefined;
    if (resolved) {
      return resolved;
    }
  } catch {
    // Fall through to descriptive error below
  }
  throw new Error(
    'abcjs is not available. Pass `{ abcjs }` explicitly, load abcjs globally as `window.ABCJS`, or install `@integrated-psalter/abcjs`.',
  );
}
