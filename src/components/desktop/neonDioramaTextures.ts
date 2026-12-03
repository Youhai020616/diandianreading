import * as THREE from "three";
import keleSpriteUrl from "../../assets/kele-pet.webp";
import roomDayUrl from "../../assets/study-room/room-day.webp";
import roomNightOnUrl from "../../assets/study-room/room-night-on.webp";
import win10HeroWallpaperUrl from "../../assets/study-room/win10-hero-wallpaper.webp";

export interface DioramaPhotoFramesConfig {
  /** Large red-gingham photo frame on lower-left shelf (Quad 0) */
  large?: string | null;
  /** Small dark-floral photo frame next to pencil cup (Quad 2) */
  small?: string | null;
  /** Upper-right shelf photo frame (Quad 1) */
  upper?: string | null;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  srcCrop?: { sx: number; sy: number; sw: number; sh: number },
): void {
  const sw = srcCrop ? srcCrop.sw : img.naturalWidth || img.width;
  const sh = srcCrop ? srcCrop.sh : img.naturalHeight || img.height;
  const sx0 = srcCrop ? srcCrop.sx : 0;
  const sy0 = srcCrop ? srcCrop.sy : 0;
  if (sw <= 0 || sh <= 0) return;

  const srcAspect = sw / sh;
  const dstAspect = dw / dh;
  let sx = sx0;
  let sy = sy0;
  let cw = sw;
  let ch = sh;
  if (srcAspect > dstAspect) {
    cw = sh * dstAspect;
    sx = sx0 + (sw - cw) * 0.5;
  } else {
    ch = sw / dstAspect;
    sy = sy0 + (sh - ch) * 0.5;
  }
  ctx.drawImage(img, sx, sy, cw, ch, dx, dy, dw, dh);
}

/**
 * Generates matched Day & Night 1024x1024 UV atlases (`flipY = false`) for the 3 framed
 * photos on the wall shelves (`nodes.frame`), replacing the original author portraits with
 * 点点读书 artwork (or user-uploaded custom photos) while preserving exact UV orientation.
 */
export async function createPhotoFrameTextures(
  customFrames: DioramaPhotoFramesConfig = {},
): Promise<{ dayTex: THREE.CanvasTexture; nightTex: THREE.CanvasTexture }> {
  const [roomDayImg, roomNightImg, keleImg, customLargeImg, customSmallImg, customUpperImg] =
    await Promise.all([
      customFrames.large ? Promise.resolve(null) : loadHtmlImage(roomDayUrl),
      customFrames.large ? Promise.resolve(null) : loadHtmlImage(roomNightOnUrl),
      customFrames.small ? Promise.resolve(null) : loadHtmlImage(keleSpriteUrl),
      customFrames.large ? loadHtmlImage(customFrames.large) : Promise.resolve(null),
      customFrames.small ? loadHtmlImage(customFrames.small) : Promise.resolve(null),
      customFrames.upper ? loadHtmlImage(customFrames.upper) : Promise.resolve(null),
    ]);

  const buildAtlas = (isNight: boolean): THREE.CanvasTexture => {
    const [canvas, ctx] = makeCanvas(1024, 1024);
    ctx.fillStyle = isNight ? "#1c1926" : "#efe8dc";
    ctx.fillRect(0, 0, 1024, 1024);

    // Exact UV rects decoded from RoomModel.glb `nodes.frame` (flipY = false: v=0 top, v=1 bottom)
    const drawSlot = (
      u0: number,
      v0: number,
      u1: number,
      v1: number,
      rotate180: boolean,
      painter: (w: number, h: number) => void,
    ) => {
      // Slight 4px bleed around UV bounds eliminates dark seam edges on bilinear sampling
      const pad = 4;
      const x = Math.floor(u0 * 1024) - pad;
      const y = Math.floor(v0 * 1024) - pad;
      const w = Math.ceil((u1 - u0) * 1024) + pad * 2;
      const h = Math.ceil((v1 - v0) * 1024) + pad * 2;

      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.translate(x + w * 0.5, y + h * 0.5);
      if (rotate180) ctx.rotate(Math.PI);
      ctx.translate(-w * 0.5, -h * 0.5);
      painter(w, h);

      // Subtle Cycles-matched matte paper edge & night lighting dim
      if (isNight) {
        ctx.fillStyle = "rgba(18, 22, 48, 0.44)";
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    };

    // 1. Quad 0 — Large Red-Gingham Frame (UVs rotated 180° in RoomModel.glb)
    drawSlot(0.0078, 0.2806, 0.577, 0.9922, true, (w, h) => {
      const img = customLargeImg ?? (isNight ? roomNightImg ?? roomDayImg : roomDayImg);
      if (img) {
        drawCoverImage(ctx, img, 0, 0, w, h);
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#f5d7b0");
        g.addColorStop(1, "#c98b5b");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    });

    // 2. Quad 2 — Small Floral Frame next to pencil cup (upright 0°)
    drawSlot(0.6042, 0.0078, 0.9412, 0.4292, false, (w, h) => {
      if (customSmallImg) {
        drawCoverImage(ctx, customSmallImg, 0, 0, w, h);
        return;
      }
      // Cozy cream studio portrait backdrop with 点点小金毛可乐 (sprite cell 0,0)
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 16, w * 0.5, h * 0.5, w * 0.78);
      bg.addColorStop(0, "#fff8eb");
      bg.addColorStop(0.62, "#f3e3c9");
      bg.addColorStop(1, "#dfcaa8");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      if (keleImg) {
        // kele-pet.webp is 8x8 grid (1152x1536 -> each cell 144x192); row 0 col 0 is sitting puppy
        const cellW = (keleImg.naturalWidth || 1152) / 8;
        const cellH = (keleImg.naturalHeight || 1536) / 8;
        const padX = w * 0.08;
        const padY = h * 0.06;
        drawCoverImage(ctx, keleImg, padX, padY, w - padX * 2, h - padY * 2, {
          sx: 0,
          sy: cellH * 0.12,
          sw: cellW,
          sh: cellH * 0.88,
        });
      }
    });

    // 3. Quad 1 — Upper-Right Shelf Frame (upright 0°)
    drawSlot(0.6042, 0.4561, 0.9722, 0.9922, false, (w, h) => {
      if (customUpperImg) {
        drawCoverImage(ctx, customUpperImg, 0, 0, w, h);
        return;
      }
      // Minimalist Scandinavian editorial reading poster ("EX LIBRIS · 点点书房")
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#f6efe4");
      bg.addColorStop(1, "#e7dac6");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Warm terracotta sun arch
      ctx.fillStyle = "#d97757";
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.4, w * 0.25, 0, Math.PI * 2);
      ctx.fill();

      // Deep indigo sea/horizon band
      ctx.fillStyle = "#263656";
      ctx.fillRect(w * 0.14, h * 0.48, w * 0.72, h * 0.26);

      // Minimalist open-book silhouette in cream
      ctx.strokeStyle = "#f7efe4";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.68);
      ctx.quadraticCurveTo(w * 0.36, h * 0.58, w * 0.24, h * 0.64);
      ctx.moveTo(w * 0.5, h * 0.68);
      ctx.quadraticCurveTo(w * 0.64, h * 0.58, w * 0.76, h * 0.64);
      ctx.stroke();

      ctx.fillStyle = "#3a2e25";
      ctx.font = "700 22px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("EX LIBRIS", w * 0.5, h * 0.84);
      ctx.fillStyle = "#7a6652";
      ctx.font = "500 18px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText("点点书房 · 慢读时光", w * 0.5, h * 0.91);
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  return { dayTex: buildAtlas(false), nightTex: buildAtlas(true) };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, mirrorHorizontal = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (mirrorHorizontal) {
    // RoomModel.glb screen UVs run right-to-left (uDotRight = -1); mirror U so text reads left-to-right.
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.x = -1;
    tex.offset.x = 1;
  }
  tex.needsUpdate = true;
  return tex;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  day: readonly [number, number, number],
  night: readonly [number, number, number],
  t: number,
  alpha?: number,
): string {
  const r = Math.round(lerpNum(day[0], night[0], t));
  const g = Math.round(lerpNum(day[1], night[1], t));
  const b = Math.round(lerpNum(day[2], night[2], t));
  return alpha === undefined ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

/**
 * Product-matched studio backdrop rendered inside WebGL (`alpha: false`), smoothly
 * crossfading between 点点读书's Cloud-Blue Porcelain Day palette (`#dcebff -> #ebf3ff -> #d2e3fb`)
 * and Midnight Reading Slate-Navy Night palette (`#151e31 -> #101726 -> #0b101b`).
 */
export function createDynamicBackdropTexture(initialNightMix = 0): {
  texture: THREE.CanvasTexture;
  update: (nightMix: number) => void;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const texture = finalizeTexture(canvas);
  let lastMix = -1;

  const paint = (rawMix: number) => {
    const t = Math.max(0, Math.min(1, rawMix));
    if (Math.abs(t - lastMix) < 0.002) return;
    lastMix = t;

    const bg = ctx.createLinearGradient(0, 0, 14, size);
    bg.addColorStop(0, lerpRgb([220, 235, 255], [21, 30, 49], t));
    bg.addColorStop(0.5, lerpRgb([235, 243, 255], [16, 23, 38], t));
    bg.addColorStop(1, lerpRgb([210, 227, 251], [11, 16, 27], t));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Center studio halo: luminous porcelain glow in Day, calm reading-blue spotlight in Night.
    ctx.save();
    ctx.translate(size * 0.5, size * 0.49);
    ctx.scale(0.92, 1.04);
    const radius = size * 0.48;
    const spot = ctx.createRadialGradient(0, 0, 6, 0, 0, radius);
    spot.addColorStop(0, lerpRgb([255, 255, 255], [72, 122, 224], t, lerpNum(0.76, 0.24, t)));
    spot.addColorStop(0.54, lerpRgb([245, 250, 255], [38, 70, 138], t, lerpNum(0.32, 0.11, t)));
    spot.addColorStop(1, lerpRgb([216, 232, 255], [11, 16, 27], t, 0));
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gentle edge vignette in Day mode so the diorama's white cream wall pops with studio depth.
    const dayVignetteAlpha = (1 - t) * 0.14;
    if (dayVignetteAlpha > 0.005) {
      const vig = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.34, size * 0.5, size * 0.5, size * 0.72);
      vig.addColorStop(0, "rgba(148, 184, 238, 0)");
      vig.addColorStop(1, `rgba(148, 184, 238, ${dayVignetteAlpha.toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, size, size);
    }

    texture.needsUpdate = true;
  };

  paint(initialNightMix);
  return { texture, update: paint };
}

export function createBackdropSpotlightTexture(nightMix = 0): THREE.CanvasTexture {
  return createDynamicBackdropTexture(nightMix).texture;
}

/** Soft radial glow sprite texture for the floating 3D Day/Night orb (zero postprocessing cost). */
export function createOrbGlowSpriteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.92)");
  grad.addColorStop(0.28, "rgba(218, 240, 255, 0.48)");
  grad.addColorStop(0.65, "rgba(170, 212, 255, 0.14)");
  grad.addColorStop(1, "rgba(170, 212, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return finalizeTexture(canvas);
}

export interface VinylLaptopScreenState {
  title?: string;
  artist?: string;
  sourceLabel?: string;
  playing?: boolean;
}

/**
 * Dynamic 3D laptop screen texture showing 点点书房's warm-walnut Vinyl Turntable
 * instead of the original template's hardcoded static Spotify clone image.
 */
export function createVinylLaptopScreenCanvas(
  initial: VinylLaptopScreenState = {},
): { texture: THREE.CanvasTexture; update: (state: VinylLaptopScreenState) => void } {
  const w = 1024;
  const h = 640;
  const [canvas, ctx] = makeCanvas(w, h);
  const texture = finalizeTexture(canvas, true);

  const paint = (state: VinylLaptopScreenState) => {
    const title = state.title?.trim() || "点点书房 · 黑胶音乐台";
    const artist = state.artist?.trim() || "支持本地无损导入 · 网易云歌单 · 书房精选";
    const sourceLabel = state.sourceLabel?.trim() || "黑胶唱机";
    const playing = Boolean(state.playing);

    // Warm obsidian walnut backdrop
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#16141b");
    bg.addColorStop(0.52, "#1c1821");
    bg.addColorStop(1, "#121017");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle warm amber reading-lamp studio glow behind turntable
    const glow = ctx.createRadialGradient(310, 320, 24, 310, 320, 340);
    glow.addColorStop(0, playing ? "rgba(245, 168, 72, 0.28)" : "rgba(96, 148, 255, 0.16)");
    glow.addColorStop(0.55, playing ? "rgba(217, 119, 6, 0.08)" : "rgba(59, 118, 246, 0.05)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Left: Vinyl Turntable Platter + Concentric Grooves
    const cx = 295;
    const cy = 335;
    const r = 192;

    // Soft platter shadow
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 8, r + 14, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
    ctx.fill();

    // Brushed metallic platter rim
    ctx.beginPath();
    ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
    ctx.fillStyle = "#2b2733";
    ctx.fill();

    // Vinyl disc body
    const discGrad = ctx.createRadialGradient(cx - 48, cy - 52, 20, cx, cy, r);
    discGrad.addColorStop(0, "#2c2a34");
    discGrad.addColorStop(0.42, "#141319");
    discGrad.addColorStop(0.75, "#1f1d27");
    discGrad.addColorStop(1, "#0d0c11");
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = discGrad;
    ctx.fill();

    // Fine vinyl grooves
    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 1.2;
    for (let gr = 82; gr < r - 10; gr += 11) {
      ctx.beginPath();
      ctx.arc(cx, cy, gr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center warm label
    const labelGrad = ctx.createLinearGradient(cx - 66, cy - 66, cx + 66, cy + 66);
    labelGrad.addColorStop(0, playing ? "#f59e0b" : "#3b76f6");
    labelGrad.addColorStop(1, playing ? "#c2410c" : "#1d4ed8");
    ctx.beginPath();
    ctx.arc(cx, cy, 68, 0, Math.PI * 2);
    ctx.fillStyle = labelGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Spindle center hole
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fillStyle = "#16141b";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#e2c799";
    ctx.fill();

    // Brass tonearm
    const pivotX = cx + 196;
    const pivotY = cy - 160;
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 22, 0, Math.PI * 2);
    ctx.fillStyle = "#363140";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 10, 0, Math.PI * 2);
    ctx.fillStyle = "#d9b982";
    ctx.fill();

    ctx.strokeStyle = "#d9b982";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    if (playing) {
      ctx.lineTo(cx + 128, cy + 48);
      ctx.lineTo(cx + 92, cy + 84);
    } else {
      ctx.lineTo(cx + 214, cy + 54);
      ctx.lineTo(cx + 198, cy + 92);
    }
    ctx.stroke();
    ctx.restore();

    // Right: Editorial Typography & Now Playing Readout
    const tx = 552;
    ctx.fillStyle = playing ? "#fbbf24" : "#8ab4ff";
    ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText("DIANDIAN VINYL · 书房黑胶台", tx, 178);

    // Status pill
    ctx.fillStyle = playing ? "rgba(245, 158, 11, 0.18)" : "rgba(91, 147, 255, 0.16)";
    ctx.beginPath();
    ctx.roundRect(tx, 202, 168, 36, 18);
    ctx.fill();
    ctx.fillStyle = playing ? "#fde68a" : "#bfdbfe";
    ctx.font = '600 17px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(`${playing ? "● 正在播放" : "♪ 点击进入"} · ${sourceLabel}`.slice(0, 14), tx + 16, 226);

    // Track title (single-line truncated cleanly)
    ctx.fillStyle = "#f8f5ef";
    ctx.font = '700 40px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    const shortTitle = title.length > 12 ? `${title.slice(0, 11)}…` : title;
    ctx.fillText(shortTitle, tx, 314);

    // Artist / subtitle
    ctx.fillStyle = "rgba(226, 220, 232, 0.72)";
    ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    const shortArtist = artist.length > 20 ? `${artist.slice(0, 19)}…` : artist;
    ctx.fillText(shortArtist, tx, 360);

    // Decorative playback bar + audio spectrum hint
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.beginPath();
    ctx.roundRect(tx, 418, 390, 8, 4);
    ctx.fill();
    ctx.fillStyle = playing ? "#f59e0b" : "#5b93ff";
    ctx.beginPath();
    ctx.roundRect(tx, 418, playing ? 168 : 74, 8, 4);
    ctx.fill();

    // Footer hint
    ctx.fillStyle = "rgba(206, 200, 218, 0.56)";
    ctx.font = '500 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText("书房精选  ·  本地音乐导入  ·  网易云歌单", tx, 492);

    texture.needsUpdate = true;
  };

  paint(initial);
  return { texture, update: paint };
}

/**
 * High-resolution Windows 10 Hero-style desktop preview rendered onto the 3D monitor mesh
 * in Room Overview mode so flying into the live interactive `MonitorWinDesktop` feels seamless.
 */
export function createMonitorScreenTexture(
  recentBookTitle?: string,
  bookCount = 0,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 576);

  const paintDesktopOverlay = (heroImg: HTMLImageElement | null) => {
    if (heroImg) {
      drawCoverImage(ctx, heroImg, 0, 0, 1024, 576);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 1024, 576);
      bg.addColorStop(0, "#041226");
      bg.addColorStop(0.45, "#07254a");
      bg.addColorStop(1, "#0b3d75");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1024, 576);

      const rayGlow = ctx.createRadialGradient(640, 275, 22, 640, 275, 430);
      rayGlow.addColorStop(0, "rgba(96, 198, 255, 0.58)");
      rayGlow.addColorStop(0.4, "rgba(37, 132, 235, 0.28)");
      rayGlow.addColorStop(1, "rgba(4, 18, 38, 0)");
      ctx.fillStyle = rayGlow;
      ctx.fillRect(0, 0, 1024, 576);
    }

    // Authentic Win10 desktop icon silhouettes along left columns matching MonitorWinDesktop
    const iconColors = ["#38bdf8", "#f59e0b", "#0ea5e9", "#818cf8", "#10b981", "#38bdf8", "#e2e8f0", "#64748b"];
    iconColors.forEach((color, idx) => {
      const col = Math.floor(idx / 6);
      const row = idx % 6;
      const ix = 28 + col * 84;
      const iy = 24 + row * 78;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(ix + 8, iy + 2, 34, 34, 5);
      ctx.fill();

      ctx.fillStyle = "rgba(248, 250, 252, 0.86)";
      ctx.beginPath();
      ctx.roundRect(ix, iy + 44, 50, 7, 3);
      ctx.fill();
    });

    // Bottom authentic Windows 10 Acrylic dark taskbar
    ctx.fillStyle = "rgba(14, 17, 23, 0.86)";
    ctx.fillRect(0, 530, 1024, 46);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(0, 530, 1024, 1);

    // Win10 Start 4-pane logo
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(16, 543, 8, 8);
    ctx.fillRect(26, 543, 8, 8);
    ctx.fillRect(16, 553, 8, 8);
    ctx.fillRect(26, 553, 8, 8);

    // Sleek dark Fluent taskbar search pill (matches interactive MonitorWinDesktop)
    ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
    ctx.beginPath();
    ctx.roundRect(50, 539, 206, 28, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "rgba(203, 213, 225, 0.72)";
    ctx.font = "12px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText("搜索应用、文件或书籍…", 68, 557);

    // Task View glyph silhouette
    ctx.strokeStyle = "rgba(226, 232, 240, 0.8)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(272, 545, 11, 10);
    ctx.strokeRect(278, 549, 10, 9);

    // Pinned Fluent icon dots
    const pinned = ["#f59e0b", "#0ea5e9", "#818cf8", "#38bdf8", "#ef4444", "#94a3b8"];
    pinned.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(308 + i * 42, 542, 22, 22, 4);
      ctx.fill();
    });

    // Right system tray clock & status
    ctx.fillStyle = "rgba(241, 245, 249, 0.9)";
    ctx.font = "600 13px -apple-system, BlinkMacSystemFont, sans-serif";
    const trayHint = recentBookTitle
      ? `${bookCount} 本书 · 11:55`
      : "Windows 10";
    ctx.fillText(trayHint, 896, 558);
  };

  paintDesktopOverlay(null);
  const tex = finalizeTexture(canvas, true);
  void loadHtmlImage(win10HeroWallpaperUrl).then((img) => {
    if (!img) return;
    paintDesktopOverlay(img);
    tex.needsUpdate = true;
  });
  return tex;
}

/** High-resolution laptop screen texture styled as a sleek dark Lofi / Ambient Soundscape player. */
export function createLaptopPlayerTexture(
  trackLabel = "窗外微风 · 专注白噪音",
  playing = false,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(768, 480);
  ctx.fillStyle = "#101218";
  ctx.fillRect(0, 0, 768, 480);

  const topGrad = ctx.createLinearGradient(0, 0, 768, 170);
  topGrad.addColorStop(0, playing ? "#19432d" : "#251c33");
  topGrad.addColorStop(1, "#101218");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, 768, 192);

  const artGrad = ctx.createLinearGradient(50, 50, 176, 176);
  artGrad.addColorStop(0, "#ff7236");
  artGrad.addColorStop(0.55, "#ff2d88");
  artGrad.addColorStop(1, "#4b7eff");
  ctx.fillStyle = artGrad;
  ctx.beginPath();
  ctx.roundRect(50, 50, 126, 126, 15);
  ctx.fill();

  ctx.fillStyle = playing ? "#4ade80" : "#94a3b8";
  ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(playing ? "● PLAYING · FOCUS AUDIO" : "○ PAUSED · FOCUS AUDIO", 204, 86);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 30px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(trackLabel.slice(0, 16), 204, 132);

  ctx.fillStyle = "#9ca3af";
  ctx.font = "18px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("书房白噪音控制台 · 可在下方切换声景与音量", 204, 168);

  const tracks = [
    "细雨落窗 · Rainy Lo-Fi",
    "夜风轻拂 · Midnight Breeze",
    "暖炉微火 · Cozy Hearth",
    "雷雨深读 · Distant Storm",
  ];
  tracks.forEach((name, idx) => {
    const ry = 222 + idx * 54;
    ctx.fillStyle = idx === 0 && playing ? "rgba(74, 222, 128, 0.16)" : "rgba(255, 255, 255, 0.05)";
    ctx.beginPath();
    ctx.roundRect(50, ry, 668, 42, 10);
    ctx.fill();

    ctx.fillStyle = idx === 0 && playing ? "#4ade80" : "#e2e8f0";
    ctx.font = "18px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(`0${idx + 1}    ${name}`, 72, ry + 27);
  });

  return finalizeTexture(canvas, true);
}

export interface SmartTvScreenState {
  active: boolean;
  title?: string;
  previewDataUrl?: string | null;
}

/**
 * Dynamic Smart TV screen canvas mounted on the 3D TV mesh.
 * Shows an obsidian Smart TV launcher in standby, or renders the live captured video frame
 * from StudyTvService when a user leaves the TV zoomed view!
 */
export function createSmartTvScreenCanvas(): {
  texture: THREE.CanvasTexture;
  update: (state: SmartTvScreenState) => void;
} {
  const [canvas, ctx] = makeCanvas(960, 512);
  const texture = finalizeTexture(canvas, true);
  let lastKey = "";
  let loadedImgSrc: string | null = null;
  let loadedImg: HTMLImageElement | null = null;

  const drawStandby = (title?: string) => {
    const bg = ctx.createLinearGradient(0, 0, 960, 512);
    bg.addColorStop(0, "#0f1524");
    bg.addColorStop(0.55, "#151d30");
    bg.addColorStop(1, "#0b101b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 960, 512);

    // Subtle cinema radial aura
    const glow = ctx.createRadialGradient(480, 180, 20, 480, 180, 420);
    glow.addColorStop(0, "rgba(59, 118, 246, 0.28)");
    glow.addColorStop(0.6, "rgba(245, 158, 11, 0.08)");
    glow.addColorStop(1, "rgba(11, 16, 27, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 960, 512);

    // Top-left live pill
    ctx.fillStyle = "rgba(59, 118, 246, 0.22)";
    ctx.beginPath();
    ctx.roundRect(34, 26, 170, 30, 15);
    ctx.fill();
    ctx.fillStyle = "#93c5fd";
    ctx.font = "600 13px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("● SMART TV · 频道待命", 48, 46);

    // Centered brand heading
    ctx.textAlign = "center";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 40px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(title && title !== "点点客厅电视" ? title : "点点客厅电视", 480, 154);

    ctx.fillStyle = "rgba(203, 213, 225, 0.78)";
    ctx.font = "16px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText("点击拉近大屏 · 自由看剧 / 添加专属视频频道", 480, 188);

    // 5 glossy Smart TV channel cards
    const channels = [
      { bg: "#fb7299", label: "哔哩哔哩", tag: "视频" },
      { bg: "#dc2626", label: "YouTube", tag: "视频" },
      { bg: "#b91c1c", label: "央视频", tag: "直播" },
      { bg: "#059669", label: "爱奇艺", tag: "影视" },
      { bg: "#d97706", label: "+ 自选频道", tag: "定制" },
    ] as const;

    channels.forEach((ch, idx) => {
      const cx = 86 + idx * 162;
      const cy = 248;
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx, cy, 142, 168, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ch.bg;
      ctx.beginPath();
      ctx.roundRect(cx + 18, cy + 20, 44, 44, 12);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ch.tag, cx + 40, cy + 47);

      ctx.textAlign = "left";
      ctx.fillStyle = "#f8fafc";
      ctx.font = "600 16px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(ch.label, cx + 18, cy + 114);

      ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
      ctx.font = "12px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText("点击大屏进入", cx + 18, cy + 140);
    });

    texture.needsUpdate = true;
  };

  const drawFrame = (img: HTMLImageElement, title?: string) => {
    ctx.fillStyle = "#080b12";
    ctx.fillRect(0, 0, 960, 512);
    const scale = Math.max(960 / Math.max(1, img.width), 512 / Math.max(1, img.height));
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (960 - dw) / 2, (512 - dh) / 2, dw, dh);

    // Subtle bottom cinema gradient + channel badge
    const grad = ctx.createLinearGradient(0, 400, 0, 512);
    grad.addColorStop(0, "rgba(8, 11, 18, 0)");
    grad.addColorStop(1, "rgba(8, 11, 18, 0.84)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 400, 960, 112);

    ctx.textAlign = "left";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "600 18px -apple-system, BlinkMacSystemFont, sans-serif";
    const cleanTitle = (title || "点点客厅电视").slice(0, 36);
    ctx.fillText(`▶  ${cleanTitle}`, 30, 480);
    texture.needsUpdate = true;
  };

  drawStandby();

  return {
    texture,
    update(state: SmartTvScreenState) {
      const key = `${state.active ? 1 : 0}|${state.title ?? ""}|${state.previewDataUrl ?? ""}`;
      if (key === lastKey) return;
      lastKey = key;

      if (!state.active || !state.previewDataUrl) {
        drawStandby(state.active ? state.title : undefined);
        return;
      }

      if (loadedImg && loadedImgSrc === state.previewDataUrl && loadedImg.complete) {
        drawFrame(loadedImg, state.title);
        return;
      }

      const nextSrc = state.previewDataUrl;
      const img = new Image();
      img.onload = () => {
        loadedImg = img;
        loadedImgSrc = nextSrc;
        if (lastKey.endsWith(nextSrc)) {
          drawFrame(img, state.title);
        }
      };
      img.onerror = () => drawStandby(state.title);
      img.src = nextSrc;
    },
  };
}
