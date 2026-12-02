import React, { useEffect, useRef } from "react";
import type { ModulePaneId } from "../app/workspaceLayout";

export interface RectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PaneGenieFlight {
  id: number;
  paneId: ModulePaneId;
  direction: "minimize" | "restore";
  sourceCanvas: HTMLCanvasElement;
  paneRect: RectSnapshot;
  dockRect: RectSnapshot;
  isDark: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Build a fallback themed offscreen canvas when a pane opens for the very first time before ever being captured. */
export function buildFallbackPaneCanvas(
  rect: RectSnapshot,
  title: string,
  isDark: boolean,
): HTMLCanvasElement {
  const w = Math.max(240, Math.min(760, Math.round(rect.width)));
  const h = Math.max(240, Math.round((w / Math.max(1, rect.width)) * rect.height));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = isDark ? "#141923" : "#ffffff";
  ctx.fillRect(0, 0, w, h);

  const headerH = Math.round((38 / Math.max(1, rect.height)) * h);
  ctx.fillStyle = isDark ? "#1a2130" : "#f7fafe";
  ctx.fillRect(0, 0, w, headerH);
  ctx.fillStyle = isDark ? "rgba(148,179,232,0.14)" : "rgba(15,23,42,0.08)";
  ctx.fillRect(0, headerH, w, 1);

  ctx.fillStyle = isDark ? "#dbe7ff" : "#334155";
  ctx.font = `600 ${Math.max(11, Math.round(headerH * 0.36))}px -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText(title, 16, headerH / 2);

  // Subtle quiet surface lines
  ctx.fillStyle = isDark ? "rgba(148,179,232,0.08)" : "rgba(15,23,42,0.045)";
  const pad = Math.round(w * 0.08);
  ctx.beginPath();
  ctx.roundRect(pad, headerH + 28, w * 0.42, 16, 8);
  ctx.roundRect(pad, headerH + 58, w * 0.72, 12, 6);
  ctx.roundRect(pad, headerH + 80, w * 0.58, 12, 6);
  ctx.fill();
  return canvas;
}

/** Stitch a captured Electron screenshot (window region or browser toolbar + WebContentsView) into an offscreen canvas. */
export async function buildCapturedPaneCanvas(
  rect: RectSnapshot,
  captured: { dataUrl: string | null; toolbarDataUrl?: string | null } | null,
  title: string,
  isDark: boolean,
): Promise<HTMLCanvasElement> {
  const [pageImg, toolbarImg] = await Promise.all([
    captured?.dataUrl ? loadImage(captured.dataUrl) : Promise.resolve(null),
    captured?.toolbarDataUrl ? loadImage(captured.toolbarDataUrl) : Promise.resolve(null),
  ]);

  if (!pageImg && !toolbarImg) {
    return buildFallbackPaneCanvas(rect, title, isDark);
  }

  const targetW = Math.max(240, Math.min(760, Math.round(rect.width)));
  const scale = targetW / Math.max(1, rect.width);
  const targetH = Math.max(200, Math.round(rect.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = isDark ? "#141923" : "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);

  if (toolbarImg && pageImg) {
    // Browser pane: real 38px toolbar on top + real live WebContentsView pixels below
    const toolbarH = Math.max(18, Math.round(38 * scale));
    ctx.drawImage(toolbarImg, 0, 0, targetW, toolbarH);
    ctx.drawImage(pageImg, 0, toolbarH, targetW, Math.max(1, targetH - toolbarH));
  } else if (pageImg) {
    ctx.drawImage(pageImg, 0, 0, targetW, targetH);
  } else if (toolbarImg) {
    const toolbarH = Math.max(18, Math.round(38 * scale));
    ctx.drawImage(toolbarImg, 0, 0, targetW, toolbarH);
  }

  return canvas;
}

const GENIE_DURATION_MS = 560;
const GENIE_STRIPS = 140;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

function drawGenieFrame(
  ctx: CanvasRenderingContext2D,
  flight: PaneGenieFlight,
  rawT: number,
) {
  const { paneRect, dockRect, sourceCanvas, direction, isDark } = flight;
  const p = direction === "minimize" ? clamp01(rawT) : clamp01(1 - rawT);

  const px = paneRect.left;
  const py = paneRect.top;
  const pw = paneRect.width;
  const ph = paneRect.height;

  const sinkL = dockRect.left + 3;
  const sinkR = dockRect.left + Math.max(18, dockRect.width) - 3;
  // Tuck cleanly into the top edge of the floating Dock icon (behind the Dock capsule) so it never pokes below
  const sinkY = dockRect.top + 8;
  const spanY = Math.max(40, sinkY - py);

  // Authentic macOS 2-phase Genie physics:
  // 1) Side walls bend smoothly along a cosine S-curve toward the exact Dock icon width
  // 2) Bottom edge stretches down into the icon first, then the top slides smoothly through the curved funnel
  const bend = easeInOutCubic(clamp01(p / 0.44));
  const botSlide = easeOutCubic(clamp01(p / 0.52));
  const topSlide = easeInOutCubic(clamp01((p - 0.16) / 0.84));

  const topY = py + (sinkY - py) * topSlide;
  const botY = py + ph + (sinkY - (py + ph)) * botSlide;
  const visibleH = botY - topY;
  if (visibleH <= 0.75) return;

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const srcStripH = srcH / GENIE_STRIPS;
  const dstStripH = visibleH / GENIE_STRIPS;

  const evalEdges = (y: number): [number, number] => {
    const u = clamp01((y - py) / spanY);
    // Cosine S-curve: vertical tangent at top & bottom, liquid S-bend in the middle
    const s = (0.5 - 0.5 * Math.cos(Math.PI * u)) * bend;
    const xL = px + (sinkL - px) * s;
    const xR = px + pw + (sinkR - (px + pw)) * s;
    return [xL, xR];
  };

  ctx.save();
  ctx.globalAlpha = p > 0.9 ? clamp01((1 - p) / 0.1) : 1;

  // Build smooth curved silhouette path for soft macOS elevation shadow & crisp edge contour
  const buildSilhouette = () => {
    const steps = 40;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const y = topY + (i / steps) * visibleH;
      const [xL] = evalEdges(y);
      if (i === 0) ctx.moveTo(xL, y);
      else ctx.lineTo(xL, y);
    }
    for (let i = steps; i >= 0; i--) {
      const y = topY + (i / steps) * visibleH;
      const [, xR] = evalEdges(y);
      ctx.lineTo(xR, y);
    }
    ctx.closePath();
  };

  // Soft elevation shadow behind the bending real window
  ctx.save();
  buildSilhouette();
  ctx.shadowColor = isDark ? "rgba(0, 0, 0, 0.52)" : "rgba(15, 23, 42, 0.2)";
  ctx.shadowBlur = 24 * (1 - p * 0.5);
  ctx.shadowOffsetY = 8 * (1 - p * 0.5);
  ctx.fillStyle = isDark ? "rgba(20, 25, 35, 0.6)" : "rgba(255, 255, 255, 0.6)";
  ctx.fill();
  ctx.restore();

  // Clip cleanly above the Dock icon sink line so the liquid tail vanishes inside the icon
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, window.innerWidth, sinkY + 2);
  ctx.clip();

  // Render 140 horizontal slices of the real captured window pixels warped along the cosine S-curve
  for (let i = 0; i < GENIE_STRIPS; i++) {
    const dyStrip = topY + i * dstStripH;
    if (dyStrip > sinkY + 2) break;
    const [xL, xR] = evalEdges(dyStrip + dstStripH * 0.5);
    const dstW = Math.max(1, xR - xL);
    const sy = i * srcStripH;
    const sh = Math.min(srcH - sy, srcStripH + 0.75);
    ctx.drawImage(sourceCanvas, 0, sy, srcW, sh, xL, dyStrip, dstW, dstStripH + 0.85);
  }

  // Subtle curved rim line so white pages stay sharply defined while warping over white canvas
  buildSilhouette();
  ctx.strokeStyle = isDark ? "rgba(148, 179, 232, 0.24)" : "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

interface PaneGenieLayerProps {
  flights: readonly PaneGenieFlight[];
  onComplete(flight: PaneGenieFlight): void;
}

/**
 * Full-viewport Retina 2D Canvas performing true macOS Cosine S-Curve Genie mesh warps
 * on real Electron-captured window screenshots (zero fake skeleton cards).
 */
export const PaneGenieLayer: React.FC<PaneGenieLayerProps> = ({ flights, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const elapsedMsRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || flights.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);

    // Prune completed flights and initialize newly added flights at 0ms (never pre-aged before first paint!)
    const activeIds = new Set(flights.map((f) => f.id));
    for (const id of elapsedMsRef.current.keys()) {
      if (!activeIds.has(id)) elapsedMsRef.current.delete(id);
    }
    for (const f of flights) {
      if (!elapsedMsRef.current.has(f.id)) {
        elapsedMsRef.current.set(f.id, 0);
      }
    }

    let cancelled = false;
    let rafId = 0;
    let lastNow: number | null = null;
    const startedAtMap = new Map<number, number>();

    const tick = (now: number) => {
      if (cancelled) return;
      // Clamp per-frame delta to <= 32ms so minor hitches never skip the curve, while capping total wall-clock
      // duration so a Genie flight can NEVER freeze or get permanently stuck!
      const dt = lastNow === null ? 0 : Math.min(32, Math.max(0, now - lastNow));
      lastNow = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      const completed: PaneGenieFlight[] = [];
      for (const flight of flights) {
        if (!startedAtMap.has(flight.id)) startedAtMap.set(flight.id, now);
        const wallElapsed = now - (startedAtMap.get(flight.id) ?? now);
        const nextElapsed = (elapsedMsRef.current.get(flight.id) ?? 0) + dt;
        elapsedMsRef.current.set(flight.id, nextElapsed);
        const t = wallElapsed >= GENIE_DURATION_MS + 180 ? 1 : clamp01(nextElapsed / GENIE_DURATION_MS);
        drawGenieFrame(ctx, flight, t);
        if (t >= 1) {
          completed.push(flight);
        }
      }

      if (completed.length > 0) {
        for (const f of completed) {
          elapsedMsRef.current.delete(f.id);
          onCompleteRef.current(f);
        }
      }

      if (!cancelled && completed.length < flights.length) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [flights]);

  if (flights.length === 0) return null;
  return <canvas ref={canvasRef} className="pane-genie-canvas" aria-hidden="true" />;
};
