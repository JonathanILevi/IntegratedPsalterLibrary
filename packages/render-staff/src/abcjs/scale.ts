/**
 * Converts rendered ABCJS SVG element(s) to responsive `viewBox`-based scaling
 * and returns a function that updates displayed width by a scale multiplier.
 */
export function scaleAbcjs(el: Element): (scale: number) => void {
  if (el.nodeName.toLowerCase() === 'svg') {
    const width = Number(el.getAttribute('width') ?? '0');
    const height = Number(el.getAttribute('height') ?? '0');
    if (width > 0 && height > 0 && !el.getAttribute('viewBox')) {
      el.setAttribute('viewBox', `0 0 ${width} ${height}`);
    }
    el.removeAttribute('height');

    return (scale: number) => {
      if (width > 0) {
        el.setAttribute('width', String(width * scale));
      }
    };
  }

  const children = Array.from(el.children);
  const first = children[0];
  const width = first ? Number(first.getAttribute('width') ?? '0') : 0;

  for (const child of children) {
    child.removeAttribute('height');
  }

  return (scale: number) => {
    if (width <= 0) {
      return;
    }
    for (const child of children) {
      child.setAttribute('width', String(width * scale));
    }
  };
}
