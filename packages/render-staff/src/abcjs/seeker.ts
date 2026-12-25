import type { AbcjsNoteTiming, AbcjsTuneObject } from './types.js';

function findAncestorSvg(node: EventTarget | null): SVGSVGElement | null {
  let curr = node instanceof Element ? node : null;
  while (curr) {
    if (curr.nodeName.toLowerCase() === 'svg') {
      return curr as SVGSVGElement;
    }
    curr = curr.parentElement;
  }
  return null;
}

function pointToSvg(svg: SVGSVGElement, clientX: number, clientY: number): DOMPoint | null {
  const ctm = svg.getScreenCTM();
  if (!ctm || typeof svg.createSVGPoint !== 'function') {
    return null;
  }
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  return pt.matrixTransform(ctm.inverse());
}

function rectDistance(p: DOMPoint, rect: AbcjsNoteTiming): number {
  if (rect.left === null) {
    return Number.MAX_VALUE;
  }
  if (p.y < rect.top || p.y > rect.top + rect.height) {
    return Number.MAX_VALUE;
  }
  if (p.x >= rect.left && p.x <= rect.left + rect.width) {
    return 0;
  }
  return p.x < rect.left ? rect.left - p.x : p.x - (rect.left + rect.width);
}

function timingBelongsToSvg(timing: AbcjsNoteTiming, svg: SVGSVGElement): boolean {
  if (!timing.elements || timing.elements.length === 0) {
    return true;
  }
  for (const group of timing.elements) {
    for (const el of group) {
      if ((el as SVGElement).ownerSVGElement === svg || svg.contains(el)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Attaches a click-to-seek handler to a rendered staff element.
 * Returns a cleanup function that removes the listener.
 */
export function createSeeker(
  el: HTMLElement,
  visualObj: AbcjsTuneObject,
  seekCallback: (progress: number) => void,
): () => void {
  const onClick = (ev: MouseEvent): void => {
    const timings = visualObj.noteTimings;
    if (!timings || timings.length === 0) {
      return;
    }
    const lastMs = timings[timings.length - 1]!.milliseconds;
    if (lastMs <= 0) {
      return;
    }

    const svg = findAncestorSvg(ev.target);
    if (!svg) {
      return;
    }
    const pt = pointToSvg(svg, ev.clientX, ev.clientY);
    if (!pt) {
      return;
    }

    let best: AbcjsNoteTiming | null = null;
    let bestDist = Number.MAX_VALUE;

    for (const timing of timings) {
      if (timing.type !== 'event') {
        continue;
      }
      if (!timingBelongsToSvg(timing, svg)) {
        continue;
      }
      const d = rectDistance(pt, timing);
      if (d < bestDist) {
        bestDist = d;
        best = timing;
      }
    }

    if (best !== null) {
      const progress = Math.max(0, Math.min(1, (best.milliseconds - 1) / lastMs));
      seekCallback(progress);
    }
  };

  el.addEventListener('click', onClick);
  return () => {
    el.removeEventListener('click', onClick);
  };
}
