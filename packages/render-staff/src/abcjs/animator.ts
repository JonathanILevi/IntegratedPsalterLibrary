import type { AbcjsLike, AbcjsTuneObject } from './types.js';

/** Controls note-highlight animation synchronized with an ABCJS visual object. */
export interface AnimatorController {
  play(): void;
  pause(): void;
  stop(): void;
  setProgress(progress: number): void;
  onStop(cb: () => void): void;
  dispose(): void;
}

/** Options for {@link createAnimator}. */
export interface AnimatorOptions {
  readonly stopCallback?: () => void;
  readonly highlightClass?: string;
}

/** Creates an {@link AnimatorController} that highlights active notes during playback. */
export function createAnimator(
  visualObj: AbcjsTuneObject,
  abcjs: AbcjsLike,
  options: AnimatorOptions = {},
): AnimatorController {
  const highlightClass = options.highlightClass ?? '-highlight';
  const stopCallbacks: (() => void)[] = [];
  if (options.stopCallback) {
    stopCallbacks.push(options.stopCallback);
  }

  let highlighted: Element[] = [];
  let disposed = false;

  const clearHighlights = (): void => {
    for (const note of highlighted) {
      note.classList.remove(highlightClass);
    }
    highlighted = [];
  };

  const timer = new abcjs.TimingCallbacks(visualObj, {
    eventCallback(ev) {
      if (disposed) {
        return;
      }
      if (ev && ev.measureStart && ev.left == null) {
        return;
      }

      clearHighlights();

      if (ev && ev.elements) {
        for (const noteGroup of ev.elements) {
          for (const el of noteGroup) {
            if (el.tagName.toLowerCase() !== 'text') {
              highlighted.push(el);
              el.classList.add(highlightClass);
            }
          }
        }
      } else {
        timer.stop();
        for (const cb of stopCallbacks) {
          cb();
        }
      }
    },
  });

  return {
    play() {
      if (!disposed) timer.start();
    },
    pause() {
      if (!disposed) timer.pause();
    },
    stop() {
      clearHighlights();
      timer.stop();
    },
    setProgress(progress: number) {
      if (!disposed) timer.setProgress(progress);
    },
    onStop(cb: () => void) {
      stopCallbacks.push(cb);
    },
    dispose() {
      disposed = true;
      clearHighlights();
      timer.stop();
    },
  };
}
