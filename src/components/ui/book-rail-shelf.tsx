import * as React from "react";
import { createPortal } from "react-dom";

export interface RailBookItem {
  id: string;
  /** Full book title shown in caption and lifted 3D detail sheet. */
  title: string;
  /** Short clean title printed vertically on the narrow hardcover spine. */
  spineTitle?: string;
  /** Author or source subtitle. */
  author?: string;
  /** Short description / blurb printed on the 3D back cover and detail panel. */
  description?: string;
  /** Real front cover image URL or data URL. */
  coverImage?: string;
  /** Deterministic clothbound spine & fallback cover gradient. */
  spineBg: string;
  /** Spine foreground ink colour. */
  spineInk: string;
  /** Spine accent band colour. */
  bandColor: string;
  /** Short badge tag (e.g. "EPUB", "12 条划线"). */
  tag?: string;
  /** Short metadata chips listed in the lifted 3D inspection view. */
  details?: string[];
  /** Primary action button label inside the lifted 3D inspection view. */
  primaryActionLabel?: string;
}

export interface BookRailShelfProps {
  items: RailBookItem[];
  /** Turns books to the front one by one gently until the reader interacts. */
  autoplay?: boolean;
  interval?: number;
  /** Notifies parent when hovered/active book changes so parent can display a clean header caption. */
  onActiveChange?: (item: RailBookItem | null) => void;
  /** Called when the user clicks the primary action button on a lifted book. */
  onPrimaryAction?: (item: RailBookItem) => void;
  /** Called when the user clicks "问点点聊这本书" on a lifted book. */
  onAskBook?: (item: RailBookItem) => void;
  /** Maximum book height in pixels (lower values fit more stacked bookcase shelves cleanly). */
  maxHeight?: number;
  className?: string;
}

const ASPECT = 0.68; // Classic portrait hardcover proportion
const REST_ANGLE = -68;
const PERSPECTIVE = 1200;
const GAP = 0.03;
const EDGE_PAD = 18;
const MAX_H = 228;
const MIN_WIDE_H = 142;
const CAROUSEL_H = 210;
const SPINE_WIDTH_FACTOR = 0.25;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

/** Realistic Lambert directional shading as a book rotates from spine-out (-68°) to face-on (0°). */
function lambertShade(angle: number) {
  const rad = (angle * Math.PI) / 180;
  const diffuse = Math.max(0, Math.sin(rad) * 0.32 + Math.cos(rad) * 0.94);
  return 0.74 + 0.26 * diffuse;
}

function footprint(h: number, angle: number) {
  const e = clamp(1 - angle / REST_ANGLE, 0, 1);
  const ease = e * e * (3 - 2 * e);
  return h * ASPECT * (SPINE_WIDTH_FACTOR + (0.98 - SPINE_WIDTH_FACTOR) * ease);
}

type Sim = {
  x: number[];
  vx: number[];
  tx: number[];
  turn: number[];
  vturn: number[];
  tturn: number[];
  rock: number[];
  vrock: number[];
  drag: number;
  grab: number;
  free: number;
  last: number;
  raf: number;
};

function emptySim(): Sim {
  return {
    x: [],
    vx: [],
    tx: [],
    turn: [],
    vturn: [],
    tturn: [],
    rock: [],
    vrock: [],
    drag: -1,
    grab: 0,
    free: 0,
    last: 0,
    raf: 0,
  };
}

/**
 * Interactive 60fps critically-damped 3D Bookshelf Rail:
 * - Books stand grounded directly on the oak shelf showing crisp opaque hardcover spines.
 * - Brushing across the shelf smoothly rotates the hovered book face-on while parting neighbors.
 * - Grabbing & dragging slides and pushes neighboring books cleanly along the plank.
 * - Clicking lifts the book in a 3D FLIP arc into a 360° draggable front/back inspection view.
 */
export function BookRailShelf({
  items,
  autoplay = false,
  interval = 3000,
  onActiveChange,
  onPrimaryAction,
  onAskBook,
  maxHeight = MAX_H,
  className,
}: BookRailShelfProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const count = items.length;
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const slots = React.useRef<(HTMLButtonElement | null)[]>([]);
  const rocks = React.useRef<(HTMLSpanElement | null)[]>([]);
  const turns = React.useRef<(HTMLSpanElement | null)[]>([]);
  const spines = React.useRef<(HTMLSpanElement | null)[]>([]);
  const shades = React.useRef<(HTMLSpanElement | null)[]>([]);
  const shadows = React.useRef<(HTMLSpanElement | null)[]>([]);

  const sim = React.useRef(emptySim());
  const [size, setSize] = React.useState({ width: 0, h: 196, carousel: false });
  const [active, setActive] = React.useState<number | null>(null);
  const [focusIndex, setFocusIndex] = React.useState(0);
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);
  const [reduced, setReduced] = React.useState(false);
  const [playing, setPlaying] = React.useState(autoplay);
  const [lifted, setLifted] = React.useState<number | null>(null);

  const returnFocus = React.useRef<number | null>(null);
  const pendingOpen = React.useRef(-1);
  const hoverLockUntil = React.useRef(0);
  const pointer = React.useRef({
    id: -1,
    index: -1,
    x: 0,
    y: 0,
    t: 0,
    moved: false,
    kind: "",
    swipe: 0,
    lastX: 0,
    lastT: 0,
    v: 0,
  });

  const live = React.useRef({
    active: null as number | null,
    size,
    reduced,
    count,
    openIndex: null as number | null,
    carouselIndex: 0,
  });
  live.current = { ...live.current, active, size, reduced, count, openIndex };

  const carouselIndex = size.carousel ? (active ?? live.current.carouselIndex) : null;

  React.useEffect(() => {
    onActiveChange?.(active === null ? null : (items[active] ?? null));
  }, [active, items, onActiveChange]);

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  React.useEffect(() => {
    setPlaying(autoplay);
  }, [autoplay]);

  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = (width: number) => {
      if (width < 20) return;
      const restK = footprint(1, REST_ANGLE) + GAP;
      const activeK = footprint(1, 0) + GAP;
      // Reserve explicit outer margins (EDGE_PAD * 2 + breathing slack) so settled targets never fight cabinet walls
      const usable = Math.max(60, width - EDGE_PAD * 2 - 12);
      const fit = usable / (Math.max(1, count) * restK + (activeK - restK));
      const carousel = fit < MIN_WIDE_H;
      const h = carousel
        ? Math.min(Math.min(CAROUSEL_H, maxHeight), Math.max(132, width * 0.42))
        : Math.min(maxHeight, fit);
      setSize((old) =>
        Math.abs(old.width - width) < 0.5 && old.carousel === carousel && Math.abs(old.h - h) < 0.5
          ? old
          : { width, h: Math.round(h), carousel },
      );
    };
    measure(stage.clientWidth);
    const observer = new ResizeObserver((entries) => {
      const box = entries[0];
      if (box) measure(box.contentRect.width);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [count, maxHeight]);

  const targets = React.useCallback(
    (h: number, width: number, carousel: boolean, front: number | null) => {
      const feet = items.map((_, i) => footprint(h, i === front ? 0 : REST_ANGLE) + h * GAP);
      if (carousel) {
        const centre = clamp(front ?? 0, 0, Math.max(0, feet.length - 1));
        const xs = feet.map(() => 0);
        xs[centre] = width / 2;
        for (let i = centre + 1; i < feet.length; i++) {
          xs[i] = (xs[i - 1] ?? 0) + ((feet[i - 1] ?? 0) + (feet[i] ?? 0)) / 2;
        }
        for (let i = centre - 1; i >= 0; i--) {
          xs[i] = (xs[i + 1] ?? 0) - ((feet[i + 1] ?? 0) + (feet[i] ?? 0)) / 2;
        }
        return xs;
      }
      const total = feet.reduce((sum, f) => sum + f, 0);
      let cursor = Math.max(EDGE_PAD, (width - total) / 2);
      return feet.map((f) => {
        const x = cursor + f / 2;
        cursor += f;
        return x;
      });
    },
    [items],
  );

  const paint = React.useCallback((i: number) => {
    const s = sim.current;
    const { h } = live.current.size;
    const w = h * ASPECT;
    const slot = slots.current[i];
    if (!slot) return;

    const angle = s.turn[i] ?? REST_ANGLE;
    const rock = s.rock[i] ?? 0;
    const e = clamp(1 - angle / REST_ANGLE, 0, 1);

    // Subtle lift only while facing forward; resting books sit 100% flush on the wooden plank
    const liftY = -e * 6;
    slot.style.transform = `translate3d(${((s.x[i] ?? 0) - w / 2).toFixed(2)}px, ${liftY.toFixed(2)}px, 0)`;

    const rk = rocks.current[i];
    if (rk) rk.style.transform = `rotate(${rock.toFixed(3)}deg)`;

    const tu = turns.current[i];
    const sp = spines.current[i];
    // Clean, ghost-free crossfade around the 45% turn midpoint:
    // At rest (e = 0): spine is 100% crisp opaque, turned cover is 0% (zero double-exposure!).
    if (tu) {
      tu.style.transform = `perspective(${PERSPECTIVE}px) rotateY(${angle.toFixed(2)}deg)`;
      tu.style.opacity = clamp((e - 0.36) / 0.22, 0, 1).toFixed(3);
    }
    if (sp) {
      sp.style.opacity = clamp((0.56 - e) / 0.22, 0, 1).toFixed(3);
      sp.style.transform = `perspective(${PERSPECTIVE}px) rotateY(${(Math.min(1, e * 1.7) * -86).toFixed(2)}deg)`;
    }

    const sh = shades.current[i];
    if (sh) sh.style.opacity = (1 - lambertShade(angle)).toFixed(3);

    const shadow = shadows.current[i];
    if (shadow) {
      const sx = Math.max(0.24, Math.abs(Math.cos((angle * Math.PI) / 180)));
      shadow.style.transform = `scaleX(${sx.toFixed(3)})`;
    }
  }, []);

  const step = React.useCallback(
    (now: number) => {
      const s = sim.current;
      const n = live.current.count;
      const dt = s.last ? Math.min(0.032, (now - s.last) / 1000) : 1 / 60;
      s.last = now;
      const { h, width, carousel } = live.current.size;
      let busy = false;
      const sub = 2;
      const sdt = dt / sub;

      for (let k = 0; k < sub; k++) {
        for (let i = 0; i < n; i++) {
          const before = s.vx[i] ?? 0;
          if (i !== s.drag) {
            const restoring = now > s.free;
            const stiff = restoring ? 120 : 0;
            // Near-critical damping (0.96) keeps book sliding silky with zero oscillatory jitter
            const damp = restoring ? 2 * Math.sqrt(120) * 0.96 : 4.2;
            const ax = -stiff * ((s.x[i] ?? 0) - (s.tx[i] ?? 0)) - damp * before;
            s.vx[i] = before + ax * sdt;
            s.x[i] = (s.x[i] ?? 0) + (s.vx[i] ?? 0) * sdt;
          }
          const accel = ((s.vx[i] ?? 0) - before) / sdt;

          // Smooth critically-damped cover rotation (0.92 damping = zero nervous wobble)
          const ta =
            -125 * ((s.turn[i] ?? REST_ANGLE) - (s.tturn[i] ?? REST_ANGLE)) -
            2 * Math.sqrt(125) * 0.92 * (s.vturn[i] ?? 0);
          s.vturn[i] = (s.vturn[i] ?? 0) + ta * sdt;
          s.turn[i] = (s.turn[i] ?? REST_ANGLE) + (s.vturn[i] ?? 0) * sdt;

          // Gentle, weighty hardcover rock on the shelf
          const ra = -42 * (s.rock[i] ?? 0) - 6.2 * (s.vrock[i] ?? 0) + clamp(accel, -3000, 3000) * 0.0014;
          s.vrock[i] = (s.vrock[i] ?? 0) + ra * sdt;
          s.rock[i] = clamp((s.rock[i] ?? 0) + (s.vrock[i] ?? 0) * sdt, -3.5, 3.5);
        }

        // Only enforce collision while actively dragging/coasting or preventing overlap during wide turns
        const isDraggingOrCoasting = s.drag >= 0 || now < s.free;
        const gapFactor = isDraggingOrCoasting ? 0.012 : 0.008;
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < n - 1; i++) {
            const a = s.x[i] ?? 0;
            const b = s.x[i + 1] ?? 0;
            const minGap =
              (footprint(h, s.turn[i] ?? REST_ANGLE) + footprint(h, s.turn[i + 1] ?? REST_ANGLE)) / 2 + h * gapFactor;
            const overlap = minGap - (b - a);
            if (overlap <= 0) continue;
            if (i === s.drag) s.x[i + 1] = b + overlap;
            else if (i + 1 === s.drag) s.x[i] = a - overlap;
            else {
              s.x[i] = a - overlap / 2;
              s.x[i + 1] = b + overlap / 2;
            }
            const va = s.vx[i] ?? 0;
            const vb = s.vx[i + 1] ?? 0;
            if (va > vb) {
              const shared = (va + vb) / 2;
              if (i !== s.drag) s.vx[i] = shared;
              if (i + 1 !== s.drag) s.vx[i + 1] = shared;
            }
          }
        }

        if (!carousel && n > 0 && isDraggingOrCoasting) {
          const first = EDGE_PAD + footprint(h, s.turn[0] ?? REST_ANGLE) / 2;
          const last = width - EDGE_PAD - footprint(h, s.turn[n - 1] ?? REST_ANGLE) / 2;
          if ((s.x[0] ?? 0) < first) {
            s.x[0] = first;
            s.vx[0] = Math.abs(s.vx[0] ?? 0) * 0.2;
          }
          if ((s.x[n - 1] ?? 0) > last) {
            s.x[n - 1] = last;
            s.vx[n - 1] = -Math.abs(s.vx[n - 1] ?? 0) * 0.2;
          }
        }
      }

      for (let i = 0; i < n; i++) {
        paint(i);
        if (
          Math.abs(s.vx[i] ?? 0) > 0.35 ||
          (now > s.free && Math.abs((s.x[i] ?? 0) - (s.tx[i] ?? 0)) > 0.25) ||
          Math.abs((s.turn[i] ?? REST_ANGLE) - (s.tturn[i] ?? REST_ANGLE)) > 0.06 ||
          Math.abs(s.vturn[i] ?? 0) > 0.06 ||
          Math.abs(s.rock[i] ?? 0) > 0.02 ||
          Math.abs(s.vrock[i] ?? 0) > 0.05
        ) {
          busy = true;
        }
      }

      if (s.drag >= 0 || now < s.free) busy = true;
      if (busy) {
        s.raf = requestAnimationFrame(step);
      } else {
        s.raf = 0;
        s.last = 0;
        for (let i = 0; i < n; i++) {
          if (now > s.free) s.x[i] = s.tx[i] ?? 0;
          s.turn[i] = s.tturn[i] ?? REST_ANGLE;
          s.rock[i] = 0;
          s.vrock[i] = 0;
          paint(i);
        }
      }
    },
    [paint],
  );

  const kick = React.useCallback(() => {
    const s = sim.current;
    if (live.current.reduced) {
      for (let i = 0; i < live.current.count; i++) {
        s.x[i] = s.tx[i] ?? 0;
        s.turn[i] = s.tturn[i] ?? REST_ANGLE;
        s.vx[i] = 0;
        s.vturn[i] = 0;
        s.rock[i] = 0;
        s.vrock[i] = 0;
        paint(i);
      }
      return;
    }
    if (!s.raf) {
      s.last = 0;
      s.raf = requestAnimationFrame(step);
    }
  }, [paint, step]);

  const impulse = React.useCallback(
    (i: number, amount: number) => {
      const s = sim.current;
      if (live.current.reduced || i < 0 || i >= live.current.count) return;
      s.vrock[i] = (s.vrock[i] ?? 0) + amount;
      kick();
    },
    [kick],
  );

  React.useLayoutEffect(() => {
    if (!size.width) return;
    const s = sim.current;
    const front = size.carousel ? (active ?? live.current.carouselIndex) : active;
    const xs = targets(size.h, size.width, size.carousel, front);
    const fresh = s.x.length !== count;
    for (let i = 0; i < count; i++) {
      s.tx[i] = (xs[i] ?? 0) + (size.carousel ? pointer.current.swipe : 0);
      s.tturn[i] = i === front ? 0 : REST_ANGLE;
      if (fresh || reduced) {
        s.x[i] = s.tx[i] ?? 0;
        s.vx[i] = 0;
        s.turn[i] = s.tturn[i] ?? REST_ANGLE;
        s.vturn[i] = 0;
        s.rock[i] = 0;
        s.vrock[i] = 0;
      }
    }
    if (fresh) {
      s.x.length = count;
    }
    for (let i = 0; i < count; i++) paint(i);
    kick();
  }, [size, active, count, reduced, targets, paint, kick]);

  React.useEffect(
    () => () => {
      cancelAnimationFrame(sim.current.raf);
      sim.current.raf = 0;
    },
    [],
  );

  React.useLayoutEffect(() => {
    if (openIndex !== null || lifted !== null || returnFocus.current === null) return;
    const index = returnFocus.current;
    returnFocus.current = null;
    slots.current[index]?.focus({ preventScroll: true });
  }, [openIndex, lifted]);

  const choose = React.useCallback(
    (index: number | null) => {
      setActive((old) => {
        if (old === index) return old;
        hoverLockUntil.current = performance.now() + 90;
        if (index !== null) {
          impulse(index - 1, -8);
          impulse(index + 1, 8);
        }
        if (index !== null) live.current.carouselIndex = index;
        return index;
      });
    },
    [impulse],
  );

  const stop = React.useCallback(() => setPlaying(false), []);

  React.useEffect(() => {
    if (!playing || reduced || openIndex !== null || count === 0 || !size.width) return;
    let timer = window.setTimeout(function advance() {
      const current = live.current.active;
      choose(current === null ? 0 : (current + 1) % live.current.count);
      timer = window.setTimeout(advance, interval);
    }, active === null ? 1100 : interval);
    return () => window.clearTimeout(timer);
  }, [playing, reduced, openIndex, count, interval, size.width, choose, active]);

  const openBookModal = React.useCallback(
    (index: number) => {
      stop();
      setActive(index);
      setOpenIndex(index);
    },
    [stop],
  );

  const closeBookModal = React.useCallback(() => {
    setOpenIndex(null);
  }, []);

  function nearest(clientX: number, clientY: number) {
    const stage = stageRef.current;
    if (!stage) return null;
    const box = stage.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    const { h } = live.current.size;
    if (y < 0 || y > h + 24) return null;
    const s = sim.current;
    let best: number | null = null;
    let distance = Infinity;
    for (let i = 0; i < live.current.count; i++) {
      // Hit-test against target slot position (s.tx) so moving books never oscillate under a stationary cursor!
      const cx = s.drag >= 0 ? (s.x[i] ?? 0) : (s.tx[i] ?? s.x[i] ?? 0);
      const half = footprint(h, s.tturn[i] ?? REST_ANGLE) / 2 + 2;
      const d = Math.abs(x - cx);
      if (d < half && d < distance) {
        best = i;
        distance = d;
      }
    }
    return best;
  }

  const onPointerMove = (event: React.PointerEvent) => {
    const p = pointer.current;
    const s = sim.current;
    const stage = stageRef.current;
    if (p.id === event.pointerId && stage) {
      const dx = event.clientX - p.x;
      const now = performance.now();
      if (!p.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(event.clientY - p.y)) {
        p.moved = true;
        stop();
        if (stage.isConnected) {
          try {
            stage.setPointerCapture(event.pointerId);
          } catch {
            // Non-fatal
          }
        }
        if (!live.current.size.carousel && p.index >= 0) {
          s.drag = p.index;
          s.grab = event.clientX - stage.getBoundingClientRect().left - (s.x[p.index] ?? 0);
        }
      }
      if (p.moved) {
        const v = (event.clientX - p.lastX) / Math.max(1, now - p.lastT);
        p.v = p.v * 0.6 + v * 0.4;
        p.lastX = event.clientX;
        p.lastT = now;
        if (s.drag >= 0) {
          const x = event.clientX - stage.getBoundingClientRect().left - s.grab;
          s.vx[s.drag] = p.v * 1000;
          s.x[s.drag] = x;
          s.free = now + 780;
          kick();
        } else if (live.current.size.carousel) {
          p.swipe = dx;
          const xs = targets(
            live.current.size.h,
            live.current.size.width,
            true,
            live.current.active ?? live.current.carouselIndex,
          );
          for (let i = 0; i < live.current.count; i++) s.tx[i] = (xs[i] ?? 0) + dx;
          kick();
        }
      }
      return;
    }

    if (event.pointerType !== "mouse" || live.current.size.carousel || live.current.openIndex !== null) return;
    if (performance.now() < hoverLockUntil.current) return;

    const current = live.current.active;
    const box = stage?.getBoundingClientRect();
    if (current !== null && box) {
      // Keep the currently turned-front book locked while cursor remains anywhere over its full open cover
      const localX = event.clientX - box.left;
      const openCenter = s.tx[current] ?? s.x[current] ?? 0;
      const openHalf = footprint(live.current.size.h, 0) / 2 + 6;
      if (Math.abs(localX - openCenter) <= openHalf) return;
    }

    const hit = nearest(event.clientX, event.clientY);
    if (hit !== null && hit !== current) {
      stop();
      choose(hit);
    }
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const hit = nearest(event.clientX, event.clientY);
    const now = performance.now();
    pendingOpen.current = -1;
    pointer.current = {
      id: event.pointerId,
      index: hit ?? -1,
      x: event.clientX,
      y: event.clientY,
      t: now,
      moved: false,
      kind: event.pointerType,
      swipe: 0,
      lastX: event.clientX,
      lastT: now,
      v: 0,
    };
  };

  const finishPointer = (event: React.PointerEvent, cancelled: boolean) => {
    const p = pointer.current;
    if (p.id !== event.pointerId) return;
    const s = sim.current;
    const stage = stageRef.current;
    try {
      if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    } catch {
      // Non-fatal
    }
    pointer.current = { ...p, id: -1 };
    if (s.drag >= 0) {
      s.drag = -1;
      s.free = performance.now() + 600;
      kick();
      return;
    }
    if (p.moved && live.current.size.carousel) {
      const dx = event.clientX - p.x;
      const current = live.current.active ?? live.current.carouselIndex;
      const delta = Math.abs(dx) > 36 || Math.abs(p.v) > 0.42 ? (dx < 0 ? 1 : -1) : 0;
      pointer.current.swipe = 0;
      choose(clamp(current + delta, 0, live.current.count - 1));
      return;
    }
    if (cancelled || p.moved || p.index < 0) return;
    stop();
    const touch = p.kind !== "mouse";
    if (touch && live.current.active !== p.index) choose(p.index);
    else pendingOpen.current = p.index;
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    stop();
    const from = active ?? focusIndex;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? count - 1
          : clamp(from + (event.key === "ArrowRight" ? 1 : -1), 0, count - 1);
    setFocusIndex(next);
    choose(next);
    slots.current[next]?.focus({ preventScroll: true });
  };

  const h = size.h;
  const boxW = Math.round(h * ASPECT);
  const spineW = Math.max(28, Math.round(boxW * 0.27));

  return (
    <div className={`book-rail-root ${className ?? ""}`}>
      <div
        ref={stageRef}
        className="book-rail-stage"
        role="group"
        aria-label="物理拨书书架"
        style={{ height: h + 10 }}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onPointerLeave={(e) => {
          if (
            e.pointerType === "mouse" &&
            pointer.current.id < 0 &&
            !size.carousel &&
            !document.activeElement?.matches("[data-rail-book]:focus-visible")
          ) {
            choose(null);
          }
        }}
        onKeyDown={onKeyDown}
      >
        {items.map((item, i) => {
          const turned = active === i;
          return (
            <button
              key={item.id}
              ref={(node) => {
                slots.current[i] = node;
              }}
              type="button"
              data-rail-book={i}
              data-front={turned || undefined}
              tabIndex={i === (active ?? focusIndex) ? 0 : -1}
              aria-label={`《${item.title}》`}
              aria-pressed={turned}
              className="book-rail-slot"
              style={{
                width: boxW,
                height: h,
                zIndex: turned ? 35 : 10 + i,
                visibility: lifted === i ? "hidden" : undefined,
              }}
              onFocus={() => {
                setFocusIndex(i);
                if (pointer.current.id < 0) {
                  stop();
                  choose(i);
                }
              }}
              onClick={(event) => {
                const pending = pendingOpen.current;
                pendingOpen.current = -1;
                if (event.detail === 0 || pending === i) openBookModal(i);
              }}
            >
              <span
                ref={(node) => {
                  rocks.current[i] = node;
                }}
                className="book-rail-rock"
              >
                {/* Grounded contact shadow directly where the book meets the oak plank */}
                <span
                  ref={(node) => {
                    shadows.current[i] = node;
                  }}
                  className="book-rail-shadow"
                  aria-hidden="true"
                />

                {/* Crisp opaque 3D Spine face (visible when book stands sideways at -68°) */}
                <span
                  ref={(node) => {
                    spines.current[i] = node;
                  }}
                  className="book-rail-spine-face"
                  style={{
                    width: spineW,
                    marginLeft: -Math.round(spineW / 2),
                    background: item.spineBg,
                    color: item.spineInk,
                  }}
                  aria-hidden="true"
                >
                  <span className="book-rail-band" style={{ background: item.bandColor }} />
                  <span className="book-rail-spine-text">{item.spineTitle || item.title}</span>
                  <span className="book-rail-band" style={{ background: item.bandColor }} />
                </span>

                {/* Turning 3D Front Cover (0% opacity at rest -> 100% opaque when facing forward) */}
                <span
                  ref={(node) => {
                    turns.current[i] = node;
                  }}
                  className="book-rail-turn"
                >
                  <span
                    className="book-rail-front-cover"
                    style={!item.coverImage ? { background: item.spineBg, color: item.spineInk } : undefined}
                  >
                    {item.coverImage ? (
                      <img src={item.coverImage} alt={item.title} draggable={false} />
                    ) : (
                      <span className="book-rail-cover-fallback">
                        <span className="book-rail-cover-tag">{item.tag || "BOOK"}</span>
                        <span className="book-rail-cover-title">{item.title}</span>
                        {item.author && <span className="book-rail-cover-author">{item.author}</span>}
                      </span>
                    )}
                    <span className="book-rail-edge-spine" style={{ background: item.spineBg }} aria-hidden="true" />
                    <span className="book-rail-edge-pages" aria-hidden="true" />
                    <span className="book-rail-sheen" aria-hidden="true" />
                    <span
                      ref={(node) => {
                        shades.current[i] = node;
                      }}
                      className="book-rail-lambert"
                      aria-hidden="true"
                    />
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {size.carousel && count > 1 && (
        <div className="book-rail-dots" role="group" aria-label="切换书目">
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              className={`book-rail-dot ${carouselIndex === i ? "active" : ""}`}
              aria-label={`查看《${item.title}》`}
              onClick={() => {
                stop();
                choose(i);
              }}
            />
          ))}
        </div>
      )}

      {openIndex !== null && items[openIndex] && (
        <BookInspectModal
          uid={uid}
          item={items[openIndex]}
          index={openIndex}
          total={count}
          reduced={reduced}
          source={() => turns.current[openIndex]?.getBoundingClientRect() ?? null}
          onLift={(lift) => setLifted(lift ? openIndex : null)}
          onPrimaryAction={onPrimaryAction}
          onAskBook={onAskBook}
          onClose={() => {
            const idx = openIndex;
            returnFocus.current = idx;
            closeBookModal();
            impulse(idx, (idx % 2 ? 1 : -1) * 12);
          }}
        />
      )}
    </div>
  );
}

interface BookInspectModalProps {
  uid: string;
  item: RailBookItem;
  index: number;
  total: number;
  reduced: boolean;
  source: () => DOMRect | null;
  onLift: (lifted: boolean) => void;
  onPrimaryAction?: (item: RailBookItem) => void;
  onAskBook?: (item: RailBookItem) => void;
  onClose: () => void;
}

/** Lifted 3D book modal: FLIP-lifts straight off the oak shelf and supports 360° drag spin (front ↔ back). */
function BookInspectModal({
  uid,
  item,
  index,
  total,
  reduced,
  source,
  onLift,
  onPrimaryAction,
  onAskBook,
  onClose,
}: BookInspectModalProps) {
  const figureRef = React.useRef<HTMLDivElement | null>(null);
  const spinRef = React.useRef<HTMLDivElement | null>(null);
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const [side, setSide] = React.useState<"front" | "back">("front");
  const [shown, setShown] = React.useState(false);
  const angle = React.useRef({
    value: 0,
    target: 0,
    velocity: 0,
    raf: 0,
    last: 0,
    dragging: false,
    startX: 0,
    startAngle: 0,
  });
  const closing = React.useRef(false);
  const titleId = `${uid}-book-modal-title`;

  const spin = React.useCallback(() => {
    const a = angle.current;
    const node = spinRef.current;
    const loop = (now: number) => {
      const dt = a.last ? Math.min(0.034, (now - a.last) / 1000) : 1 / 60;
      a.last = now;
      const accel = -95 * (a.value - a.target) - 2 * Math.sqrt(95) * 0.86 * a.velocity;
      a.velocity += accel * dt;
      a.value += a.velocity * dt;
      if (node) node.style.transform = `rotateY(${a.value.toFixed(2)}deg)`;
      if (Math.abs(a.value - a.target) < 0.05 && Math.abs(a.velocity) < 0.05) {
        a.value = a.target;
        if (node) node.style.transform = `rotateY(${a.value}deg)`;
        a.raf = 0;
        a.last = 0;
        return;
      }
      a.raf = requestAnimationFrame(loop);
    };
    if (reduced) {
      a.value = a.target;
      if (node) node.style.transform = `rotateY(${a.value}deg)`;
      return;
    }
    if (!a.raf) a.raf = requestAnimationFrame(loop);
  }, [reduced]);

  const turnTo = React.useCallback(
    (next: "front" | "back") => {
      const a = angle.current;
      const base = Math.round(a.value / 360) * 360;
      a.target = base + (next === "back" ? 180 : 0);
      if (Math.abs(a.target - a.value) > 180) a.target -= 360 * Math.sign(a.target - a.value);
      setSide(next);
      spin();
    },
    [spin],
  );

  React.useLayoutEffect(() => {
    const figure = figureRef.current;
    const from = source();
    closeRef.current?.focus({ preventScroll: true });
    let animation: Animation | null = null;
    if (figure && from && !reduced && from.width > 0) {
      const to = figure.getBoundingClientRect();
      const scale = from.height / Math.max(1, to.height);
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top - to.top;
      const lift = Math.min(72, Math.abs(dy) * 0.25 + 26);
      onLift(true);
      animation = figure.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
          {
            transform: `translate(${dx * 0.4}px, ${dy * 0.4 - lift}px) scale(${((scale + 1) / 2) * 1.03}) rotate(${dx > 0 ? -2.2 : 2.2}deg)`,
            offset: 0.5,
          },
          { transform: "none" },
        ],
        { duration: 560, easing: "cubic-bezier(.22,.85,.3,1)" },
      );
    }
    const raf = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(raf);
      animation?.cancel();
      cancelAnimationFrame(angle.current.raf);
      onLift(false);
    };
  }, [source, reduced, onLift]);

  const dismiss = React.useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setShown(false);
    const figure = figureRef.current;
    const to = source();
    if (!figure || !to || reduced || to.width === 0) {
      onClose();
      return;
    }
    const from = figure.getBoundingClientRect();
    const scale = to.height / Math.max(1, from.height);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top - from.top;
    const anim = figure.animate(
      [
        { transform: "none" },
        { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 24}px) scale(${(scale + 1) / 2})`, offset: 0.52 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
      ],
      { duration: 460, easing: "cubic-bezier(.42,0,.58,1)", fill: "forwards" },
    );
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onClose();
    };
    anim.onfinish = finish;
    window.setTimeout(finish, 520);
  }, [source, reduced, onClose]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        turnTo(side === "front" ? "back" : "front");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dismiss, turnTo, side]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={`book-rail-modal ${shown ? "is-shown" : ""}`}
    >
      <div className="book-rail-modal-backdrop" onClick={dismiss} aria-hidden="true" />

      <button ref={closeRef} type="button" className="book-rail-modal-close" onClick={dismiss}>
        <span>放回书架</span>
        <span aria-hidden="true">×</span>
      </button>

      <div className="book-rail-modal-grid">
        <div ref={figureRef} className="book-rail-modal-figure">
          <div
            className="book-rail-spin-stage"
            onPointerDown={(event) => {
              const a = angle.current;
              a.dragging = true;
              a.startX = event.clientX;
              a.startAngle = a.value;
              cancelAnimationFrame(a.raf);
              a.raf = 0;
              a.last = 0;
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // Non-fatal
              }
            }}
            onPointerMove={(event) => {
              const a = angle.current;
              if (!a.dragging) return;
              a.value = clamp(a.startAngle + (event.clientX - a.startX) * 0.52, a.startAngle - 220, a.startAngle + 220);
              if (spinRef.current) spinRef.current.style.transform = `rotateY(${a.value.toFixed(2)}deg)`;
            }}
            onPointerUp={() => {
              const a = angle.current;
              if (!a.dragging) return;
              a.dragging = false;
              const facing = ((a.value % 360) + 360) % 360;
              turnTo(facing > 90 && facing < 270 ? "back" : "front");
            }}
            onPointerCancel={() => {
              angle.current.dragging = false;
              turnTo(side);
            }}
          >
            <div ref={spinRef} className="book-rail-spin-body">
              <div
                className="book-rail-modal-face is-front"
                style={!item.coverImage ? { background: item.spineBg, color: item.spineInk } : undefined}
              >
                {item.coverImage ? (
                  <img src={item.coverImage} alt={item.title} draggable={false} />
                ) : (
                  <div className="book-rail-modal-fallback">
                    <span className="book-rail-cover-tag">{item.tag || "BOOK"}</span>
                    <strong>{item.title}</strong>
                    {item.author && <span>{item.author}</span>}
                  </div>
                )}
                <span className="book-rail-edge-spine" style={{ background: item.spineBg }} aria-hidden="true" />
                <span className="book-rail-edge-pages" aria-hidden="true" />
              </div>

              <div
                className="book-rail-modal-face is-back"
                style={{ background: item.spineBg, color: item.spineInk }}
              >
                <div className="book-rail-back-inner">
                  <span className="book-rail-back-kicker">BACK COVER · 书背简介</span>
                  <h4>《{item.title}》</h4>
                  {item.author && <p className="book-rail-back-author">{item.author}</p>}
                  <p className="book-rail-back-blurb">
                    {item.description || "左右拖动可自由翻转这本精装书；点击右侧按钮立即进入阅读或展开共读笔记。"}
                  </p>
                  <span className="book-rail-back-bar" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
          <span className="book-rail-drag-tip">按住书本左右拖动可翻转查看封底</span>
        </div>

        <div className="book-rail-modal-info">
          <span className="book-rail-modal-counter">
            {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
          </span>
          <h3 id={titleId}>《{item.title}》</h3>
          {item.author && <p className="book-rail-modal-author">{item.author}</p>}
          {item.description && <p className="book-rail-modal-desc">{item.description}</p>}

          {item.details && item.details.length > 0 && (
            <div className="book-rail-modal-chips">
              {item.details.map((d) => (
                <span key={d} className="book-rail-modal-chip">
                  {d}
                </span>
              ))}
            </div>
          )}

          <div className="book-rail-face-tabs" role="group" aria-label="切换封面与封底">
            <button
              type="button"
              className={side === "front" ? "active" : ""}
              onClick={() => turnTo("front")}
            >
              看封面
            </button>
            <button
              type="button"
              className={side === "back" ? "active" : ""}
              onClick={() => turnTo("back")}
            >
              看封底
            </button>
          </div>

          <div className="book-rail-modal-actions">
            {onPrimaryAction && (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  onClose();
                  onPrimaryAction(item);
                }}
              >
                {item.primaryActionLabel || "打开阅读"}
              </button>
            )}
            {onAskBook && (
              <button
                type="button"
                className="btn soft"
                onClick={() => {
                  onClose();
                  onAskBook(item);
                }}
              >
                问点点聊这本书
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default BookRailShelf;
