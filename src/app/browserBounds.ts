export interface ViewportBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const IDENTITY_TRANSFORM_RE =
  /^(?:none|matrix\(\s*1\s*,\s*0\s*,\s*0\s*,\s*1\s*,\s*0\s*,\s*0\s*\)|matrix3d\(\s*1\s*,\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*,\s*1\s*,\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*,\s*1\s*,\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*,\s*1\s*\))$/i;

/**
 * Returns true if `el` or any ancestor up to `document.body` currently has a non-identity
 * CSS/WAAPI `transform` (e.g. during FLIP slide animations or live drag).
 */
export function hasActiveAncestorTransform(el: HTMLElement): boolean {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return false;
  }
  let node: HTMLElement | null = el;
  while (node && node !== document.documentElement) {
    const transform = window.getComputedStyle(node).transform;
    if (transform && !IDENTITY_TRANSFORM_RE.test(transform.trim())) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * Measures the true untransformed layout viewport box of `el`.
 *
 * When no CSS/WAAPI transform is active on `el` or its ancestors, this delegates directly to
 * `getBoundingClientRect()` for subpixel accuracy. While a FLIP slide or live drag transform is
 * running, it walks the `offsetParent` layout chain instead so native Electron `WebContentsView`
 * bounds never get poisoned by transient mid-animation coordinates.
 */
export function measureLayoutViewportRect(el: HTMLElement): ViewportBox {
  if (!hasActiveAncestorTransform(el)) {
    const rect = el.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  const width = el.offsetWidth;
  const height = el.offsetHeight;
  if (width <= 0 || height <= 0) {
    const rect = el.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  let left = 0;
  let top = 0;
  let curr: HTMLElement | null = el;
  while (curr) {
    left += curr.offsetLeft;
    top += curr.offsetTop;
    const parent = curr.offsetParent as HTMLElement | null;
    if (parent) {
      left += parent.clientLeft - parent.scrollLeft;
      top += parent.clientTop - parent.scrollTop;
    }
    curr = parent;
  }

  const scrollX = typeof window !== "undefined" ? window.scrollX || 0 : 0;
  const scrollY = typeof window !== "undefined" ? window.scrollY || 0 : 0;

  return {
    left: left - scrollX,
    top: top - scrollY,
    width,
    height,
  };
}
