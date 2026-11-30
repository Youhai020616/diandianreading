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

/**
 * Deep nocturnal indigo vertical gradient + subtle center lavender spotlight rendered
 * directly inside WebGL (`alpha: false`), matching the AT010303/Room_Portfolio backdrop
 * (`#1f1635 -> #180e2b -> #100a1d`) without triggering Chromium Viz alpha-tile exhaustion.
 */
export function createBackdropSpotlightTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const bg = ctx.createLinearGradient(0, 0, 26, 512);
  bg.addColorStop(0, "#1f1635");
  bg.addColorStop(0.5, "#180e2b");
  bg.addColorStop(1, "#100a1d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  ctx.save();
  ctx.translate(256, 250);
  ctx.scale(0.84, 1.05);
  const spot = ctx.createRadialGradient(0, 0, 12, 0, 0, 235);
  spot.addColorStop(0, "rgba(74, 48, 128, 0.34)");
  spot.addColorStop(0.55, "rgba(44, 28, 82, 0.16)");
  spot.addColorStop(1, "rgba(16, 10, 29, 0)");
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.arc(0, 0, 235, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return finalizeTexture(canvas);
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

    // Bottom authentic Windows 10 dark taskbar
    ctx.fillStyle = "rgba(16, 16, 18, 0.96)";
    ctx.fillRect(0, 530, 1024, 46);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(0, 530, 1024, 1);

    // Win10 Start 4-pane logo
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(16, 543, 8, 8);
    ctx.fillRect(26, 543, 8, 8);
    ctx.fillRect(16, 553, 8, 8);
    ctx.fillRect(26, 553, 8, 8);

    // Authentic light/dark Win10 taskbar search box
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillRect(50, 534, 210, 38);
    ctx.fillStyle = "#475569";
    ctx.font = "13px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText("在这里输入你要搜索的内容", 68, 558);

    // Pinned Fluent icon dots
    const pinned = ["#f59e0b", "#0ea5e9", "#818cf8", "#e2e8f0", "#38bdf8", "#94a3b8"];
    pinned.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(284 + i * 42, 542, 22, 22, 4);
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

  return finalizeTexture(canvas);
}

/** High-resolution foreground TV screen preview matching the live「点点搜书」DiscoverView UI. */
export function createTvScreenTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(960, 512);
  const bg = ctx.createLinearGradient(0, 0, 960, 512);
  bg.addColorStop(0, "#f9fafc");
  bg.addColorStop(1, "#eef2f8");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 960, 512);

  // Subtle top status pill
  ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
  ctx.beginPath();
  ctx.roundRect(24, 18, 126, 26, 13);
  ctx.fill();
  ctx.fillStyle = "#047857";
  ctx.font = "600 12px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("● 点点搜书 · 在线", 36, 35);

  // Centered brand title
  ctx.textAlign = "center";
  ctx.fillStyle = "#1e293b";
  ctx.font = "bold 42px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("点点搜书", 480, 128);
  ctx.fillStyle = "#64748b";
  ctx.font = "16px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("搜好书、一键下载到书架 · 点击电视进入探索", 480, 160);

  // Rounded search pill matching DiscoverView
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(210, 184, 540, 52, 26);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "16px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("搜书名、作者、ISBN 或关键词…", 242, 216);

  ctx.fillStyle = "#6b93f6";
  ctx.beginPath();
  ctx.roundRect(654, 192, 86, 36, 18);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 15px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("搜索", 697, 216);

  // 5 miniature recommended book cover cards matching DiscoverView home grid
  const covers = [
    { bg: "#2d6a4f", title: "素食者" },
    { bg: "#e2ece9", title: "蛤蟆先生" },
    { bg: "#f8fafc", title: "认知觉醒" },
    { bg: "#1e2436", title: "百年孤独" },
    { bg: "#c9353b", title: "非暴力沟通" },
  ] as const;

  covers.forEach((c, idx) => {
    const cx = 138 + idx * 142;
    const cy = 286;
    ctx.fillStyle = c.bg;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.12)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx, cy, 118, 164, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = c.bg === "#f8fafc" || c.bg === "#e2ece9" ? "#1e293b" : "#f8fafc";
    ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(c.title, cx + 59, cy + 88);
  });

  return finalizeTexture(canvas, true);
}
