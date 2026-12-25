import { describe, expect, it, vi } from 'vitest';
import {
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
});
