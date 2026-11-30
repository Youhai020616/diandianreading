import { afterEach, describe, expect, it, vi } from "vitest";
import { hasActiveAncestorTransform, measureLayoutViewportRect } from "../src/app/browserBounds";

interface MockElSpec {
  transform?: string;
  rect?: { left: number; top: number; width: number; height: number };
  offsetLeft?: number;
  offsetTop?: number;
  offsetWidth?: number;
  offsetHeight?: number;
  clientLeft?: number;
  clientTop?: number;
  scrollLeft?: number;
  scrollTop?: number;
  parentElement?: HTMLElement | null;
  offsetParent?: HTMLElement | null;
}

function makeMockEl(spec: MockElSpec): HTMLElement {
  const el = {
    offsetLeft: spec.offsetLeft ?? 0,
    offsetTop: spec.offsetTop ?? 0,
    offsetWidth: spec.offsetWidth ?? 0,
    offsetHeight: spec.offsetHeight ?? 0,
    clientLeft: spec.clientLeft ?? 0,
    clientTop: spec.clientTop ?? 0,
    scrollLeft: spec.scrollLeft ?? 0,
    scrollTop: spec.scrollTop ?? 0,
    parentElement: spec.parentElement ?? null,
    offsetParent: spec.offsetParent ?? null,
    __transform: spec.transform ?? "none",
    getBoundingClientRect: () => ({
      left: spec.rect?.left ?? 0,
      top: spec.rect?.top ?? 0,
      width: spec.rect?.width ?? 0,
      height: spec.rect?.height ?? 0,
      right: (spec.rect?.left ?? 0) + (spec.rect?.width ?? 0),
      bottom: (spec.rect?.top ?? 0) + (spec.rect?.height ?? 0),
      x: spec.rect?.left ?? 0,
      y: spec.rect?.top ?? 0,
      toJSON: () => ({}),
    }),
  };
  return el as unknown as HTMLElement;
}

function installDomEnv(scrollX = 0, scrollY = 0) {
  const docEl = makeMockEl({ transform: "none" });
  vi.stubGlobal("document", { documentElement: docEl });
  vi.stubGlobal("window", {
    scrollX,
    scrollY,
    getComputedStyle: (node: HTMLElement) => ({
      transform: (node as unknown as { __transform?: string }).__transform ?? "none",
    }),
  });
  return docEl;
}

describe("browserBounds", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses getBoundingClientRect when no ancestor has a non-identity transform", () => {
    const docEl = installDomEnv();
    const pane = makeMockEl({ transform: "matrix(1, 0, 0, 1, 0, 0)", parentElement: docEl });
    const viewport = makeMockEl({
      transform: "none",
      parentElement: pane,
      rect: { left: 635.4, top: 38, width: 540.2, height: 820 },
      offsetLeft: 635,
      offsetTop: 38,
      offsetWidth: 540,
      offsetHeight: 820,
    });

    expect(hasActiveAncestorTransform(viewport)).toBe(false);
    expect(measureLayoutViewportRect(viewport)).toEqual({
      left: 635.4,
      top: 38,
      width: 540.2,
      height: 820,
    });
  });

  it("ignores WAAPI FLIP translate3d on an ancestor pane and returns the true final slot", () => {
    const docEl = installDomEnv();
    const stage = makeMockEl({
      transform: "none",
      parentElement: docEl,
      offsetLeft: 220,
      offsetTop: 0,
      offsetParent: null,
    });
    // Browser pane moved from x=0 to x=635 inside stage, while FLIP applies translate3d(-635px, 0, 0)
    const pane = makeMockEl({
      transform: "matrix(1, 0, 0, 1, -635, 0)",
      parentElement: stage,
      offsetLeft: 635,
      offsetTop: 0,
      offsetParent: stage,
    });
    const viewport = makeMockEl({
      transform: "none",
      parentElement: pane,
      offsetLeft: 0,
      offsetTop: 38,
      offsetWidth: 540,
      offsetHeight: 820,
      offsetParent: pane,
      // Transformed bounding rect still reports old/mid-flight left!
      rect: { left: 220, top: 38, width: 540, height: 820 },
    });

    expect(hasActiveAncestorTransform(viewport)).toBe(true);
    expect(measureLayoutViewportRect(viewport)).toEqual({
      left: 855,
      top: 38,
      width: 540,
      height: 820,
    });
  });

  it("ignores live drag scale(0.985) and accounts for borders and scroll offsets", () => {
    const docEl = installDomEnv(10, 5);
    const stage = makeMockEl({
      transform: "none",
      parentElement: docEl,
      offsetLeft: 100,
      offsetTop: 0,
      clientLeft: 1,
      clientTop: 2,
      scrollLeft: 4,
      scrollTop: 3,
      offsetParent: null,
    });
    const pane = makeMockEl({
      transform: "matrix(0.985, 0, 0, 0.985, -120, 0)",
      parentElement: stage,
      offsetLeft: 400,
      offsetTop: 0,
      offsetParent: stage,
    });
    const viewport = makeMockEl({
      transform: "none",
      parentElement: pane,
      offsetLeft: 0,
      offsetTop: 38,
      offsetWidth: 600,
      offsetHeight: 900,
      offsetParent: pane,
      rect: { left: 375, top: 44, width: 591, height: 886.5 },
    });

    expect(measureLayoutViewportRect(viewport)).toEqual({
      left: 400 + 100 + 1 - 4 - 10,
      top: 38 + 0 + 2 - 3 - 5,
      width: 600,
      height: 900,
    });
  });

  it("falls back to getBoundingClientRect when offset dimensions are zero", () => {
    const docEl = installDomEnv();
    const pane = makeMockEl({ transform: "matrix(1, 0, 0, 1, -200, 0)", parentElement: docEl });
    const viewport = makeMockEl({
      transform: "none",
      parentElement: pane,
      offsetWidth: 0,
      offsetHeight: 0,
      rect: { left: 300, top: 38, width: 500, height: 700 },
    });

    expect(measureLayoutViewportRect(viewport)).toEqual({
      left: 300,
      top: 38,
      width: 500,
      height: 700,
    });
  });
});
