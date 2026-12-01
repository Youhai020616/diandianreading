import React, { useEffect, useRef } from "react";
import type { ResolvedStudyWeather, RoomLightingState } from "./studyWeather";

/**
 * Theme #3「像素书房」: a retro pixel-art study room drawn procedurally on a fixed 480x270 logical
 * grid (16:9, each cell = 4px of the 1920x1080 stage) and upscaled with nearest-neighbour.
 * - No image assets: wall, floor, desk, bookcase, lamp, mug, laptop, notebook and window are all rects.
 * - Object positions are locked to the same normalized hotspot geometry as the illustrated theme
 *   (see `.study-hotspot-*` in 28-study-desktop.css), so every interaction works unchanged.
 * - Four global-illumination palettes (day / sunset / night-on / night-off) + a pixel sky with
 *   live weather behind the window glass, animated at 60fps (static under prefers-reduced-motion).
 */

const GRID_W = 480;
const GRID_H = 270;

// Window glass hole: matches `.study-window-sky-slot` (left 25.4%, top 12.8%, width 26.8%, height 35.6%).
const WIN = { x: 122, y: 35, w: 128, h: 96 };

// 4x4 ordered-dither matrix (Bayer) for pixel-art light pools, shadows and glows.
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Ctx = CanvasRenderingContext2D;

interface RoomPalette {
  ceiling: string;
  wall: string;
  wallShade: string;
  baseboard: string;
  floor: string;
  floorDark: string;
  floorLight: string;
  desk: string;
  deskDark: string;
  deskLight: string;
  oak: string;
  oakDark: string;
  oakLight: string;
  rug: string;
  rugAlt: string;
  rugBorder: string;
  curtain: string;
  curtainShade: string;
  bookColors: readonly string[];
  outline: string;
  metal: string;
  metalLight: string;
  shade: string;
  /** rgba — soft shadow under furniture. */
  shadow: string;
  /** rgba — window light cast onto the floor (empty string = none). */
  windowLight: string;
  /** rgba — desk lamp pool when the lamp is lit (empty string = lamp off). */
  lampGlow: string;
  pictureSky: string;
  pictureHill: string;
}

const DAY_PALETTE: RoomPalette = {
  ceiling: "#f3e9d4",
  wall: "#e9d8b3",
  wallShade: "#ddc79d",
  baseboard: "#c9a877",
  floor: "#c48c56",
  floorDark: "#a06d3a",
  floorLight: "#d49d66",
  desk: "#d6ad7a",
  deskDark: "#a37a49",
  deskLight: "#e9c998",
  oak: "#d9b98a",
  oakDark: "#a27d50",
  oakLight: "#ecd4ab",
  rug: "#c96a55",
  rugAlt: "#e3b48f",
  rugBorder: "#7d3b32",
  curtain: "#c96a55",
  curtainShade: "#a9513f",
  bookColors: ["#c94f4f", "#3f7fbf", "#4f9d6a", "#d9a441", "#8a5fbf", "#e07a3f", "#3aa0a8", "#b5487a"],
  outline: "#4a3222",
  metal: "#5a4a3a",
  metalLight: "#8a7a66",
  shade: "#3f8f5a",
  shadow: "rgba(60,40,20,0.22)",
  windowLight: "rgba(255,244,200,0.26)",
  lampGlow: "",
  pictureSky: "#8fc6f0",
  pictureHill: "#5f9f6e",
};

const SUNSET_PALETTE: RoomPalette = {
  ...DAY_PALETTE,
  ceiling: "#f1c9a2",
  wall: "#e6b286",
  wallShade: "#d69c70",
  baseboard: "#b8865a",
  floor: "#b07a45",
  floorDark: "#8c5c30",
  floorLight: "#c28c55",
  desk: "#c99868",
  deskDark: "#93673c",
  deskLight: "#dcb184",
  oak: "#c99b69",
  oakDark: "#88653d",
  oakLight: "#e0b987",
  rug: "#a8584a",
  rugAlt: "#d19c7c",
  rugBorder: "#6a3029",
  curtain: "#b5584a",
  curtainShade: "#8f4138",
  outline: "#4a2a18",
  shadow: "rgba(60,30,20,0.26)",
  windowLight: "rgba(255,170,90,0.32)",
  pictureSky: "#f0a878",
  pictureHill: "#7a5f5a",
};

const NIGHT_ON_PALETTE: RoomPalette = {
  ceiling: "#2e3252",
  wall: "#3b3f62",
  wallShade: "#343857",
  baseboard: "#262844",
  floor: "#5a4334",
  floorDark: "#43322a",
  floorLight: "#6b5240",
  desk: "#6b5238",
  deskDark: "#43321f",
  deskLight: "#84684a",
  oak: "#6a5238",
  oakDark: "#3a2a1a",
  oakLight: "#86693f",
  rug: "#5e3a3f",
  rugAlt: "#7a5650",
  rugBorder: "#3a2028",
  curtain: "#4a2e3c",
  curtainShade: "#351f2b",
  bookColors: ["#7a3a3a", "#2f5a8a", "#3a6e4c", "#8a6a30", "#5a4380", "#8a5230", "#2a6e74", "#7a3054"],
  outline: "#141018",
  metal: "#2a2a36",
  metalLight: "#4a4a58",
  shade: "#2c6a42",
  shadow: "rgba(0,0,0,0.4)",
  windowLight: "rgba(120,160,255,0.08)",
  lampGlow: "rgba(255,214,130,0.5)",
  pictureSky: "#2a3a62",
  pictureHill: "#1e2a3a",
};

const NIGHT_OFF_PALETTE: RoomPalette = {
  ...NIGHT_ON_PALETTE,
  ceiling: "#1b1e38",
  wall: "#242845",
  wallShade: "#1f223c",
  baseboard: "#171930",
  floor: "#3a3140",
  floorDark: "#2a2432",
  floorLight: "#453b4c",
  desk: "#3d332e",
  deskDark: "#261f1c",
  deskLight: "#4a3f38",
  oak: "#3a3026",
  oakDark: "#1f1912",
  oakLight: "#483c30",
  rug: "#3a2a34",
  rugAlt: "#4a3840",
  rugBorder: "#241820",
  curtain: "#2a1e2a",
  curtainShade: "#1c141c",
  bookColors: ["#4a2626", "#1e3a58", "#26483a", "#54441f", "#382a50", "#52341f", "#1a464a", "#4a1f34"],
  shadow: "rgba(0,0,0,0.5)",
  windowLight: "rgba(140,180,255,0.18)",
  lampGlow: "",
  pictureSky: "#16203a",
  pictureHill: "#101824",
};

const SKY_BANDS = {
  clear: ["#5fa9ea", "#78b9f0", "#93c9f5", "#b3d9f8", "#d3eafc", "#eef7ff"],
  sunset: ["#5b6cae", "#8f74b4", "#c9819a", "#ea9679", "#f7b47a", "#ffd48f"],
  night: ["#0a1230", "#0e1a3c", "#132348", "#182d55", "#1e3863", "#254470"],
  overcast: ["#8fa3b8", "#a3b4c6", "#b6c5d4", "#c8d4df", "#d9e2ea", "#e9eff4"],
  rain: ["#6f859c", "#849aab", "#99acba", "#aec0cc", "#c3d2dc", "#d8e3ea"],
  storm: ["#44546a", "#526278", "#617288", "#708297", "#8293a6", "#95a5b6"],
  snow: ["#9db3cb", "#b1c4d9", "#c5d5e6", "#d9e5f0", "#e9f1f8", "#f6f9fd"],
  fog: ["#b9c6d2", "#c6d1db", "#d3dce4", "#e0e7ed", "#eaeff4", "#f4f7fa"],
} as const;

const px = (ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};

/** Fill a region with an ordered-dither pattern at the given opacity (0..1). */
const dither = (ctx: Ctx, x: number, y: number, w: number, h: number, color: string, alpha: number): void => {
  const threshold = Math.round(Math.max(0, Math.min(1, alpha)) * 16);
  if (threshold <= 0) return;
  ctx.fillStyle = color;
  for (let yy = y; yy < y + h; yy++) {
    const row = (yy & 3) * 4;
    for (let xx = x; xx < x + w; xx++) {
      if (BAYER4[row + (xx & 3)]! < threshold) ctx.fillRect(xx, yy, 1, 1);
    }
  }
};

/** Radial light pool / shadow with Bayer dithering so it fades in pixel steps. */
const ditherRadial = (
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  maxAlpha: number,
): void => {
  ctx.fillStyle = color;
  for (let yy = Math.floor(cy - ry); yy <= cy + ry; yy++) {
    const row = (yy & 3) * 4;
    for (let xx = Math.floor(cx - rx); xx <= cx + rx; xx++) {
      const dx = (xx - cx) / rx;
      const dy = (yy - cy) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1) continue;
      const alpha = maxAlpha * (1 - d) * (1 - d);
      if (BAYER4[row + (xx & 3)]! < Math.round(alpha * 16)) ctx.fillRect(xx, yy, 1, 1);
    }
  }
};

/** Axis-aligned trapezoid drawn scanline by scanline to keep pixel edges crisp (no anti-aliasing). */
const trapezoid = (
  ctx: Ctx,
  yTop: number,
  yBot: number,
  topL: number,
  topR: number,
  botL: number,
  botR: number,
  color: string,
): void => {
  ctx.fillStyle = color;
  const steps = Math.max(1, yBot - yTop - 1);
  for (let y = yTop; y < yBot; y++) {
    const k = (y - yTop) / steps;
    const l = Math.round(topL + (botL - topL) * k);
    const r = Math.round(topR + (botR - topR) * k);
    ctx.fillRect(l, y, r - l, 1);
  }
};

/** Crisp pixel circle built from integer scanlines. */
const pixelDisc = (ctx: Ctx, cx: number, cy: number, r: number, color: string): void => {
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.round(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
  }
};

/** Deterministic LCG so the bookcase layout is identical on every redraw. */
const makeRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

function drawBookcase(ctx: Ctx, p: RoomPalette): void {
  const left = 322;
  const right = 443;
  const top = 18;
  const bottom = 202;
  const rnd = makeRandom(20260101);

  dither(ctx, left - 2, bottom, right - left + 4, 7, p.shadow, 0.6);
  px(ctx, left, top, right - left, bottom - top, p.oak);
  px(ctx, left, top, right - left, 2, p.oakLight);
  px(ctx, left + 4, top + 8, right - left - 8, bottom - top - 10, p.oakDark);

  // Plant on top of the bookcase
  px(ctx, 330, 8, 16, 10, "#b5613c");
  px(ctx, 331, 6, 14, 2, "#c9704a");
  px(ctx, 333, 0, 4, 8, "#3f8f5a");
  px(ctx, 339, 1, 4, 7, "#4fa86a");
  px(ctx, 336, 2, 3, 6, "#357a4c");

  const innerL = left + 6;
  const innerR = right - 6;
  const shelfH = 3;
  const compartment = 34;
  for (let s = 0; s < 5; s++) {
    const ceil = top + 8 + s * compartment + (s > 0 ? shelfH : 0);
    const floorY = ceil + compartment - (s > 0 ? shelfH : 0) + shelfH;
    // Books on this shelf
    let x = innerL + 2 + Math.round(rnd() * 4);
    let i = 0;
    while (x < innerR - 6) {
      const w = 3 + Math.round(rnd() * 4);
      if (rnd() < 0.12) {
        x += 4 + Math.round(rnd() * 6); // gap between book groups
        continue;
      }
      const h = 18 + Math.round(rnd() * 8);
      const color = p.bookColors[Math.floor(rnd() * p.bookColors.length)] ?? p.bookColors[0]!;
      px(ctx, x, floorY - h, w, h, color);
      px(ctx, x, floorY - h, 1, h, "rgba(255,255,255,0.18)");
      px(ctx, x + 1, floorY - h + 3, w - 2, 1, "rgba(0,0,0,0.25)");
      px(ctx, x + 1, floorY - 6, w - 2, 1, "rgba(0,0,0,0.25)");
      x += w + 1;
      i++;
      if (i > 40) break;
    }
    // Shelf board
    px(ctx, innerL - 2, floorY, innerR - innerL + 4, shelfH, p.oak);
    px(ctx, innerL - 2, floorY, innerR - innerL + 4, 1, p.oakLight);
  }
}

function drawRoom(ctx: Ctx, p: RoomPalette, lighting: RoomLightingState): void {
  ctx.clearRect(0, 0, GRID_W, GRID_H);

  // Ceiling + wall + baseboard
  px(ctx, 0, 0, GRID_W, 10, p.ceiling);
  px(ctx, 0, 10, GRID_W, 1, p.wallShade);
  px(ctx, 0, 11, GRID_W, 185, p.wall);
  px(ctx, 0, 196, GRID_W, 4, p.baseboard);
  px(ctx, 0, 196, GRID_W, 1, p.oakLight);

  // Framed pixel landscape on the wall between window and bookcase
  px(ctx, 262, 48, 40, 48, p.oakDark);
  px(ctx, 264, 50, 36, 44, p.pictureSky);
  px(ctx, 264, 78, 36, 16, p.pictureHill);
  px(ctx, 270, 72, 10, 6, p.pictureHill);
  px(ctx, 288, 54, 6, 6, "#fff3b0");
  px(ctx, 262, 48, 40, 2, p.oakLight);

  // Floor planks
  const floorTop = 200;
  px(ctx, 0, floorTop, GRID_W, GRID_H - floorTop, p.floor);
  for (let row = 0; row * 9 < GRID_H - floorTop; row++) {
    const y = floorTop + row * 9;
    if (row % 2 === 1) px(ctx, 0, y, GRID_W, 9, p.floorLight);
    px(ctx, 0, y, GRID_W, 1, p.floorDark);
    const seam = row % 2 === 0 ? 60 + row * 37 : 140 + row * 41;
    for (let x = seam % 120; x < GRID_W; x += 120) px(ctx, x, y + 1, 1, 8, p.floorDark);
  }

  // Window light cast on the floor
  if (p.windowLight) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(WIN.x + 18, floorTop);
    ctx.lineTo(WIN.x + WIN.w + 10, floorTop);
    ctx.lineTo(WIN.x + WIN.w + 40, GRID_H);
    ctx.lineTo(WIN.x - 12, GRID_H);
    ctx.closePath();
    ctx.clip();
    dither(ctx, 0, floorTop, GRID_W, GRID_H - floorTop, p.windowLight, 0.55);
    ctx.restore();
  }

  // Woven rug on the walkable floor
  const rug = { x: 262, y: 212, w: 174, h: 50 };
  dither(ctx, rug.x - 2, rug.y + rug.h, rug.w + 4, 4, p.shadow, 0.5);
  px(ctx, rug.x, rug.y, rug.w, rug.h, p.rugBorder);
  px(ctx, rug.x + 3, rug.y + 3, rug.w - 6, rug.h - 6, p.rug);
  for (let y = rug.y + 3; y < rug.y + rug.h - 3; y += 6) {
    for (let x = rug.x + 3 + ((y / 6) % 2 === 0 ? 0 : 6); x < rug.x + rug.w - 9; x += 12) {
      px(ctx, x, y, 6, 6, p.rugAlt);
    }
  }
  px(ctx, rug.x + 3, rug.y + 3, rug.w - 6, 1, "rgba(255,255,255,0.14)");

  // Desk (back edge 61.5% / front edge ~85% — matches the lamp, mug, laptop & notebook hotspots)
  dither(ctx, 6, 262, 246, 6, p.shadow, 0.6);
  px(ctx, 14, 256, 10, 8, p.deskDark);
  px(ctx, 232, 256, 10, 8, p.deskDark);
  px(ctx, 12, 228, 236, 30, p.deskDark);
  px(ctx, 12, 228, 236, 2, p.deskLight);
  px(ctx, 6, 206, 244, 22, p.desk);
  px(ctx, 6, 206, 244, 1, p.deskLight);
  px(ctx, 6, 227, 244, 1, p.outline);

  // Lit desk lamp: a dithered light cone under the shade plus a pool on the desktop, painted before
  // the furniture so objects stand in front of the light (classic pixel-art lighting).
  if (p.lampGlow) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(24, 136);
    ctx.lineTo(72, 136);
    ctx.lineTo(122, 206);
    ctx.lineTo(0, 206);
    ctx.closePath();
    ctx.clip();
    dither(ctx, 0, 136, 122, 70, p.lampGlow, 0.22);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(6, 206, 244, 22);
    ctx.clip();
    ditherRadial(ctx, 50, 216, 88, 13, p.lampGlow, 0.65);
    ctx.restore();
  }

  // Curtains flanking the window
  for (const side of [0, 1]) {
    const cx = side === 0 ? 104 : 254;
    for (let i = 0; i < 5; i++) {
      px(ctx, cx + i * 3, 24, 3, 124, i % 2 === 0 ? p.curtain : p.curtainShade);
    }
  }
  px(ctx, 100, 22, 164, 3, p.metal);
  px(ctx, 100, 22, 164, 1, p.metalLight);

  // Window frame + mullions. Punch the glass hole first (the illustrated theme does this with alpha in
  // its artwork) so the animated sky layer shows through; everything inside the hole is redrawn after.
  ctx.clearRect(WIN.x, WIN.y, WIN.w, WIN.h);
  px(ctx, WIN.x - 6, WIN.y - 6, WIN.w + 12, 6, p.oak);
  px(ctx, WIN.x - 6, WIN.y - 6, WIN.w + 12, 1, p.oakLight);
  px(ctx, WIN.x - 6, WIN.y + WIN.h, WIN.w + 12, 6, p.oak);
  px(ctx, WIN.x - 6, WIN.y - 6, 6, WIN.h + 12, p.oak);
  px(ctx, WIN.x + WIN.w, WIN.y - 6, 6, WIN.h + 12, p.oak);
  px(ctx, WIN.x + WIN.w, WIN.y - 6, 1, WIN.h + 12, p.oakDark);
  px(ctx, WIN.x + WIN.w / 2 - 1, WIN.y, 2, WIN.h, p.oak);
  px(ctx, WIN.x, WIN.y + WIN.h / 2 - 1, WIN.w, 2, p.oak);
  // Sill
  px(ctx, WIN.x - 12, WIN.y + WIN.h + 6, WIN.w + 24, 6, p.oakLight);
  px(ctx, WIN.x - 12, WIN.y + WIN.h + 11, WIN.w + 24, 1, p.oakDark);

  drawBookcase(ctx, p);

  // Desk lamp (hotspot 3.8%..17.4% x 42%..79.5%)
  const lampLit = lighting === "night-on";
  px(ctx, 22, 216, 40, 6, p.metal);
  px(ctx, 22, 216, 40, 1, p.metalLight);
  px(ctx, 40, 122, 4, 94, p.metal);
  px(ctx, 40, 122, 1, 94, p.metalLight);
  px(ctx, 42, 118, 26, 4, p.metal);
  // Shade (trapezoid pointing down-right over the desk)
  trapezoid(ctx, 112, 134, 28, 68, 22, 74, p.shade);
  px(ctx, 28, 112, 40, 2, "rgba(255,255,255,0.18)");
  px(ctx, 22, 133, 52, 2, p.outline);
  if (lampLit) {
    px(ctx, 30, 135, 36, 2, "#ffe9a0");
    px(ctx, 44, 137, 8, 4, "#fff6cc");
  }

  // Laptop (hotspot 18.2%..35.8% x 61.5%..84.3%; screen overlay 23%..34.6% x 63.3%..75.7%)
  trapezoid(ctx, 208, 218, 107, 169, 84, 182, p.metalLight);
  for (let y = 210; y < 216; y += 2) {
    for (let x = 96 + (y - 210); x < 170 - (y - 210); x += 4) px(ctx, x, y, 3, 1, "#7a8392");
  }
  px(ctx, 84, 217, 98, 2, p.metal);
  px(ctx, 107, 168, 62, 40, "#2b2f3a");
  px(ctx, 109, 170, 58, 36, "#1e2a44");
  px(ctx, 107, 168, 62, 1, "#4a5060");

  // Open notebook + pen (hotspot 34.8%..49.3% x 73.6%..84.8%)
  px(ctx, 170, 213, 68, 15, p.outline);
  px(ctx, 171, 214, 32, 13, "#f6f0e0");
  px(ctx, 205, 214, 32, 13, "#efe7d4");
  for (let y = 217; y < 226; y += 3) {
    px(ctx, 174, y, 26, 1, "#cfc5ad");
    px(ctx, 208, y, 26, 1, "#cfc5ad");
  }
  px(ctx, 203, 214, 2, 13, "#d8ccb2");
  px(ctx, 212, 210, 14, 2, "#2b2f3a");
  px(ctx, 226, 210, 2, 2, "#d9a441");

  // Coffee mug (hotspot 13.4%..19.6% x 69%..79.6%)
  px(ctx, 72, 207, 16, 18, "#f3efe6");
  px(ctx, 72, 207, 3, 18, "#ffffff");
  px(ctx, 85, 207, 3, 18, "#cfc8bb");
  px(ctx, 74, 207, 12, 2, "#5a3a22");
  px(ctx, 88, 211, 5, 2, "#f3efe6");
  px(ctx, 88, 213, 2, 6, "#f3efe6");
  px(ctx, 88, 219, 5, 2, "#f3efe6");
  px(ctx, 72, 224, 16, 1, p.outline);
}

interface SkyLook {
  bands: readonly string[];
  hillFar: string;
  hillNear: string;
  cloud: string;
  cloudShade: string;
  sun: string;
  isNight: boolean;
  isSunset: boolean;
  isRain: boolean;
  isStorm: boolean;
  isSnow: boolean;
  isFog: boolean;
  isOvercast: boolean;
}

function resolveSkyLook(weather: ResolvedStudyWeather): SkyLook {
  const { condition, solarPhase } = weather;
  const isNight = solarPhase === "night";
  const isSunset = solarPhase === "sunset" || solarPhase === "dawn";
  const isRain = condition === "rain" || condition === "storm";
  const isStorm = condition === "storm";
  const isSnow = condition === "snow";
  const isFog = condition === "fog";
  const isOvercast = condition === "overcast" || isRain || isStorm;

  let bands: readonly string[] = SKY_BANDS.clear;
  if (isNight) bands = SKY_BANDS.night;
  else if (isStorm) bands = SKY_BANDS.storm;
  else if (isRain) bands = SKY_BANDS.rain;
  else if (isSnow) bands = SKY_BANDS.snow;
  else if (isFog) bands = SKY_BANDS.fog;
  else if (isSunset) bands = SKY_BANDS.sunset;
  else if (condition === "overcast") bands = SKY_BANDS.overcast;

  return {
    bands,
    hillFar: isNight ? "#1d2a44" : isSunset ? "#8d7a8a" : isOvercast ? "#6f8a8c" : "#7fb48a",
    hillNear: isNight ? "#111b30" : isSunset ? "#5b4a63" : isOvercast ? "#4f6a68" : "#4f8f5f",
    cloud: isNight ? "#6f7fa8" : isOvercast ? "#c3ccd6" : isSunset ? "#ffd9c2" : "#ffffff",
    cloudShade: isNight ? "#3a476a" : isOvercast ? "#8d99a8" : isSunset ? "#c48ea0" : "#cfe2f3",
    sun: isNight ? "#fff1c4" : isSunset ? "#ffe08a" : "#fff6c8",
    isNight,
    isSunset,
    isRain,
    isStorm,
    isSnow,
    isFog,
    isOvercast,
  };
}

function drawPixelCloud(ctx: Ctx, cx: number, cy: number, s: number, look: SkyLook, alpha: number): void {
  const body = look.cloud;
  const shade = look.cloudShade;
  ctx.globalAlpha = alpha;
  px(ctx, cx, cy + 6 * s, 24 * s, 4 * s, shade);
  px(ctx, cx + 2 * s, cy + 2 * s, 20 * s, 4 * s, body);
  px(ctx, cx + 6 * s, cy - 2 * s, 10 * s, 4 * s, body);
  px(ctx, cx, cy + 4 * s, 4 * s, 2 * s, shade);
  ctx.globalAlpha = 1;
}

function drawSky(ctx: Ctx, weather: ResolvedStudyWeather, windowOpen: boolean, t: number): void {
  const look = resolveSkyLook(weather);
  const { w, h } = WIN;
  ctx.save();
  ctx.beginPath();
  ctx.rect(WIN.x, WIN.y, w, h);
  ctx.clip();
  ctx.translate(WIN.x, WIN.y);

  const bandH = Math.ceil(h / look.bands.length);
  look.bands.forEach((color, i) => px(ctx, 0, i * bandH, w, bandH, color));

  const wind = Math.max(0.4, Math.min(2.4, weather.windKmh / 12)) * (windowOpen ? 1.4 : 1);

  // Sun / moon
  if (!look.isOvercast) {
    const sx = look.isSunset ? Math.round(w * 0.3) : Math.round(w * 0.22);
    const sy = look.isSunset ? Math.round(h * 0.62) : Math.round(h * 0.24);
    if (look.isNight) {
      pixelDisc(ctx, sx, sy, 7, look.sun);
      px(ctx, sx - 7, sy - 7, 7, 7, SKY_BANDS.night[0]!);
    } else {
      pixelDisc(ctx, sx, sy, 8, look.sun);
      pixelDisc(ctx, sx, sy, 5, "#ffffff");
    }
  }

  // Stars
  if (look.isNight && !look.isOvercast) {
    for (let i = 0; i < 42; i++) {
      const x = (i * 37 + 11) % w;
      const y = ((i * 53 + 5) % (h - 30)) + 2;
      const twinkle = (Math.sin(t * 1.6 + i * 0.9) + 1) * 0.5;
      if (twinkle < 0.35) continue;
      px(ctx, x, y, 1, 1, twinkle > 0.8 ? "#ffffff" : "#c8d6f5");
    }
  }

  // Clouds
  const cloudCount = Math.max(1, Math.min(4, Math.round((weather.cloudCover / 100) * 4)));
  for (let i = 0; i < cloudCount; i++) {
    const speed = (6 + (i % 3) * 3) * wind;
    const span = w + 60;
    const cx = Math.round(((i * 61 + t * speed) % span) - 30);
    const cy = 8 + (i % 3) * 10;
    const alpha = look.isOvercast ? 0.9 : look.isNight ? 0.3 : 0.85;
    drawPixelCloud(ctx, cx, cy, 1, look, alpha);
  }

  // Rolling hills
  for (let x = 0; x < w; x++) {
    const far = h - 26 + Math.round(Math.sin(x / 14) * 3);
    const near = h - 16 + Math.round(Math.sin(x / 9 + 2) * 3);
    px(ctx, x, far, 1, h - far, look.hillFar);
    px(ctx, x, near, 1, h - near, look.hillNear);
  }
  if (look.isNight) {
    for (let i = 0; i < 7; i++) {
      const pulse = Math.sin(t * 0.8 + i * 1.7) > 0;
      px(ctx, (i * 19 + 9) % (w - 8), h - 9 + (i % 2) * 3, 1, 1, pulse ? "#ffd98f" : "#8a7a50");
    }
  }

  // Rain / glass beads
  if (look.isRain) {
    const count = Math.round(40 + weather.rainIntensity * 60);
    for (let i = 0; i < count; i++) {
      const speed = 70 + (i % 7) * 14;
      const y = Math.round(((i * 53.7 + t * speed) % (h + 12)) - 12);
      const x = Math.round(((i * 29.3 + 7 - t * speed * 0.18 * wind) % w + w) % w);
      px(ctx, x, y, 1, look.isStorm ? 5 : 4, look.isNight ? "rgba(200,226,255,0.6)" : "rgba(246,251,255,0.75)");
    }
    for (let i = 0; i < 10 + Math.round(weather.rainIntensity * 8); i++) {
      const y = Math.round(((i * 37.9 + t * 4) % (h - 4)) + 2);
      const x = (i * 61.7 + 9) % (w - 4);
      px(ctx, x, y, 2, 3, "rgba(255,255,255,0.5)");
    }
    if (look.isStorm) {
      const cycle = t % 7.2;
      if (cycle > 6.8 && cycle < 6.96) {
        ctx.fillStyle = "rgba(235,245,255,0.4)";
        ctx.fillRect(0, 0, w, h);
        // Pixel lightning bolt
        const bx = 36 + Math.round(Math.sin(t) * 20);
        px(ctx, bx, 0, 3, 10, "#ffffff");
        px(ctx, bx - 5, 10, 3, 8, "#ffffff");
        px(ctx, bx + 2, 18, 3, 8, "#ffffff");
        px(ctx, bx - 3, 26, 3, 6, "#ffffff");
      }
    }
  } else if (look.isSnow) {
    for (let i = 0; i < 60; i++) {
      const speed = 12 + (i % 5) * 5;
      const y = Math.round(((i * 47.3 + 11 + t * speed) % (h + 6)) - 6);
      const x = Math.round(((i * 31.7 + 3 + Math.sin(t * 0.9 + i) * 4 + t * 2 * wind) % w + w) % w);
      const size = i % 3 === 0 ? 2 : 1;
      px(ctx, x, y, size, size, look.isNight ? "rgba(232,244,255,0.85)" : "#ffffff");
    }
  } else if (look.isFog) {
    for (let i = 0; i < 3; i++) {
      const y = Math.round(h * (0.45 + i * 0.18) + Math.sin(t * 0.2 + i) * 2);
      dither(ctx, 0, y, w, 6, "#f4f7fa", 0.5);
    }
  }

  // Glass tint
  px(ctx, 0, 0, w, h, look.isNight ? "rgba(20,30,70,0.18)" : "rgba(255,255,255,0.06)");
  ctx.restore();
}

export interface PixelRoomCanvasProps {
  lightingState: RoomLightingState;
  weather: ResolvedStudyWeather;
  windowOpen?: boolean;
  className?: string;
}

const GRID_PALETTE: Record<RoomLightingState, RoomPalette> = {
  day: DAY_PALETTE,
  sunset: SUNSET_PALETTE,
  "night-on": NIGHT_ON_PALETTE,
  "night-off": NIGHT_OFF_PALETTE,
};

/** Paint the static furniture layer (transparent inside the window glass) for one lighting state. */
export function paintPixelRoomLayer(ctx: Ctx, lightingState: RoomLightingState): void {
  ctx.clearRect(0, 0, GRID_W, GRID_H);
  drawRoom(ctx, GRID_PALETTE[lightingState], lightingState);
}

/** Paint one frame: animated pixel sky behind the window glass, then the room layer on top. */
export function paintPixelRoomFrame(
  ctx: Ctx,
  roomLayer: CanvasImageSource,
  weather: ResolvedStudyWeather,
  windowOpen: boolean,
  t: number,
): void {
  ctx.clearRect(0, 0, GRID_W, GRID_H);
  drawSky(ctx, weather, windowOpen, t);
  ctx.drawImage(roomLayer, 0, 0);
}

export const PixelRoomCanvas: React.FC<PixelRoomCanvasProps> = ({
  lightingState,
  weather,
  windowOpen = false,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const weatherRef = useRef(weather);
  weatherRef.current = weather;

  // Weather object identity changes on every parent re-resolve; key the effect on its visual inputs.
  const weatherKey = [
    weather.condition,
    weather.solarPhase,
    Math.round(weather.windKmh),
    weather.cloudCover,
    weather.rainIntensity,
  ].join("|");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = GRID_W;
    canvas.height = GRID_H;

    const room = document.createElement("canvas");
    room.width = GRID_W;
    room.height = GRID_H;
    const roomCtx = room.getContext("2d");
    if (!roomCtx) return;
    paintPixelRoomLayer(roomCtx, lightingState);

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let rafId = 0;
    const frame = (timeMs: number) => {
      paintPixelRoomFrame(ctx, room, weatherRef.current, windowOpen, reducedMotion ? 0 : timeMs / 1000);
      if (!reducedMotion) rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [lightingState, weatherKey, windowOpen]);

  return (
    <canvas
      ref={canvasRef}
      className={`study-room-layer is-active study-pixel-canvas ${className ?? ""}`}
      aria-hidden="true"
    />
  );
};
