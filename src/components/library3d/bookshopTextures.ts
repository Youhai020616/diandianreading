import * as THREE from "three";
import {
  HARDCOVER_PALETTES,
  type GalleryPaintingTheme,
  type HardcoverPalette,
  type Library3DBook,
} from "./libraryBookModel";

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
  srgb = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared thread-level woven linen bookcloth bump map — gives every hardcover authentic
 * tactile fabric micro-relief catching grazing sheen light under Studio IBL!
 */
export function createBookclothBumpMap(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 128, 128);

  // Interlocking warp & weft linen threads
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const weave = ((x >> 1) + (y >> 1)) % 2 === 0;
      const noise = ((x * 37 + y * 91) % 24) - 12;
      const v = Math.max(40, Math.min(220, (weave ? 154 : 104) + noise));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return finalizeTexture(canvas, 7, 10, 4, false);
}

/** Rich American black walnut gallery wood color + bump + roughness maps for the sculpted shelf. */
export function createWalnutPbrMaps(isNight: boolean): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const [colCanvas, colCtx] = makeCanvas(512, 512);
  const [bumpCanvas, bumpCtx] = makeCanvas(512, 512);

  const grad = colCtx.createLinearGradient(0, 0, 512, 0);
  if (isNight) {
    grad.addColorStop(0, "#3a2518");
    grad.addColorStop(0.45, "#4c3120");
    grad.addColorStop(0.78, "#3e2719");
    grad.addColorStop(1, "#332014");
  } else {
    grad.addColorStop(0, "#68442a");
    grad.addColorStop(0.45, "#7d5436");
    grad.addColorStop(0.78, "#6e492e");
    grad.addColorStop(1, "#5d3c25");
  }
  colCtx.fillStyle = grad;
  colCtx.fillRect(0, 0, 512, 512);

  bumpCtx.fillStyle = "#808080";
  bumpCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 220; i++) {
    const y = (i / 220) * 512;
    const waveA = Math.sin(i * 0.24) * 7;
    const waveB = Math.cos(i * 0.19) * 6;
    const isDark = i % 3 === 0;
    colCtx.strokeStyle = isDark ? "rgba(22, 10, 4, 0.2)" : "rgba(245, 206, 158, 0.075)";
    colCtx.lineWidth = 1 + (i % 3);
    colCtx.beginPath();
    colCtx.moveTo(0, y);
    colCtx.bezierCurveTo(170, y + waveA, 340, y - waveB, 512, y);
    colCtx.stroke();

    bumpCtx.strokeStyle = isDark ? "rgba(65, 65, 65, 0.45)" : "rgba(185, 185, 185, 0.35)";
    bumpCtx.lineWidth = 1 + (i % 2);
    bumpCtx.beginPath();
    bumpCtx.moveTo(0, y);
    bumpCtx.bezierCurveTo(170, y + waveA, 340, y - waveB, 512, y);
    bumpCtx.stroke();
  }

  return {
    map: finalizeTexture(colCanvas, 3, 1, 8, true),
    bumpMap: finalizeTexture(bumpCanvas, 3, 1, 4, false),
  };
}

/** Vibrant sunlit golden-honey oak floorboards running along Z toward the storefront windows! */
export function createSunlitOakFloorTexture(isNight: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const baseR = isNight ? 106 : 226;
  const baseG = isNight ? 76 : 169;
  const baseB = isNight ? 48 : 104;
  ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
  ctx.fillRect(0, 0, 512, 512);

  // Draw vertical staggered planks so on PlaneGeometry(-PI/2) planks stream cleanly toward North windows
  const plankCols = 8;
  const plankW = 512 / plankCols;
  const plankLen = 256;
  for (let col = 0; col < plankCols; col++) {
    const x = col * plankW;
    const offset = ((col * 3) % 5) * 52;
    for (let row = -1; row < 3; row++) {
      const y = row * plankLen + offset;
      const shade = ((col * 23 + row * 37) % 29) - 14;
      ctx.fillStyle = `rgb(${baseR + shade},${baseG + Math.round(shade * 0.84)},${baseB + Math.round(shade * 0.62)})`;
      ctx.fillRect(x, y, plankW - 1.6, plankLen - 1.6);

      // Subtle warm longitudinal oak grain lines
      for (let g = 0; g < 11; g++) {
        const gx = x + 3 + ((g * 5.2 + (col % 3)) % (plankW - 6));
        ctx.strokeStyle = g % 2 === 0 ? "rgba(128, 76, 30, 0.13)" : "rgba(255, 238, 206, 0.14)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.bezierCurveTo(gx + 1.2, y + 85, gx - 1.2, y + 170, gx, y + plankLen);
        ctx.stroke();
      }

      // Crisp golden-brown board seams matching sunlit gallery hardwood
      ctx.fillStyle = isNight ? "rgba(24, 14, 6, 0.55)" : "rgba(132, 78, 34, 0.36)";
      ctx.fillRect(x + plankW - 1.6, y, 1.6, plankLen);
      ctx.fillRect(x, y + plankLen - 1.6, plankW, 1.6);
    }
  }
  return finalizeTexture(canvas, 8, 5, 8, true);
}

/** Clean warm satin walnut bookcase wood texture (smooth horizontal grain matching indie bookshop shelves). */
export function createBookshopWalnutTexture(isNight: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  if (isNight) {
    grad.addColorStop(0, "#4e3322");
    grad.addColorStop(0.5, "#5d3e2a");
    grad.addColorStop(1, "#462d1e");
  } else {
    grad.addColorStop(0, "#7c5238");
    grad.addColorStop(0.5, "#8d5f42");
    grad.addColorStop(1, "#744c33");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 140; i++) {
    const y = (i / 140) * 512;
    ctx.strokeStyle = i % 3 === 0 ? "rgba(38, 18, 8, 0.12)" : "rgba(250, 218, 178, 0.08)";
    ctx.lineWidth = 1 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + Math.sin(i * 0.35) * 4, 340, y - Math.cos(i * 0.28) * 4, 512, y);
    ctx.stroke();
  }
  return finalizeTexture(canvas, 2, 1, 8, true);
}

/** Engraved wooden/brass plaque for the Book of the Day lectern & counter. */
export function createPlaqueTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 148);
  const bg = ctx.createLinearGradient(0, 0, 512, 148);
  bg.addColorStop(0, "#352216");
  bg.addColorStop(1, "#26170e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 148);

  ctx.strokeStyle = "#dfc082";
  ctx.lineWidth = 3.5;
  ctx.strokeRect(10, 10, 492, 128);

  ctx.fillStyle = "#f7e0ae";
  ctx.font = '700 32px "Songti SC", "STSong", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 256, 56);

  ctx.fillStyle = "rgba(242, 216, 162, 0.78)";
  ctx.font = '600 17px "Courier New", monospace';
  ctx.fillText(subtitle, 256, 104);
  return finalizeTexture(canvas, 1, 1, 4, true);
}

/** Painterly impressionist fine-art canvas paintings hung directly between the spaced loft bookcases. */
export function createGalleryPaintingTexture(theme: GalleryPaintingTheme): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(384, 384);

  if (theme === "sunflowers") {
    const bg = ctx.createLinearGradient(0, 0, 0, 384);
    bg.addColorStop(0, "#e6cf74");
    bg.addColorStop(0.68, "#d7b95a");
    bg.addColorStop(0.69, "#c49b3b");
    bg.addColorStop(1, "#aa802b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 384, 384);

    // Ceramic ochre vase
    ctx.fillStyle = "#c88a32";
    ctx.beginPath();
    ctx.ellipse(192, 294, 62, 68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e0b356";
    ctx.fillRect(142, 240, 100, 26);

    // Stems & olive leaves
    ctx.strokeStyle = "#4c6a34";
    ctx.lineWidth = 6;
    const heads = [
      [192, 118, 36],
      [136, 152, 32],
      [252, 148, 34],
      [164, 198, 30],
      [226, 200, 31],
      [120, 214, 24],
      [268, 210, 25],
    ] as const;
    for (const [hx, hy] of heads) {
      ctx.beginPath();
      ctx.moveTo(192, 252);
      ctx.quadraticCurveTo((192 + hx) * 0.5, hy + 55, hx, hy);
      ctx.stroke();
    }
    // Impasto sunflower blossoms
    for (const [hx, hy, r] of heads) {
      for (let p = 0; p < 14; p++) {
        const a = (p / 14) * Math.PI * 2;
        ctx.fillStyle = p % 2 === 0 ? "#f2be26" : "#d89216";
        ctx.beginPath();
        ctx.ellipse(
          hx + Math.cos(a) * r * 0.72,
          hy + Math.sin(a) * r * 0.72,
          r * 0.42,
          r * 0.18,
          a,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = "#7a4416";
      ctx.beginPath();
      ctx.arc(hx, hy, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === "blue-tree") {
    // Luminous cobalt-lavender twilight sky with crimson/violet blossoming tree!
    const sky = ctx.createLinearGradient(0, 0, 384, 384);
    sky.addColorStop(0, "#3b56a8");
    sky.addColorStop(0.55, "#4c6dc4");
    sky.addColorStop(1, "#6682c8");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 384, 384);

    // Painterly blue-periwinkle brushwork in sky
    for (let i = 0; i < 160; i++) {
      const x = (i * 73) % 384;
      const y = (i * 47) % 320;
      ctx.fillStyle = i % 3 === 0 ? "rgba(136, 168, 236, 0.28)" : "rgba(52, 74, 152, 0.24)";
      ctx.fillRect(x, y, 22, 8);
    }

    // Distant warm horizon glow
    ctx.fillStyle = "rgba(176, 140, 170, 0.38)";
    ctx.fillRect(0, 300, 384, 84);

    // Sculptural dark gnarled trunk & spreading canopy branches
    ctx.strokeStyle = "#483440";
    ctx.lineCap = "round";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(212, 378);
    ctx.quadraticCurveTo(200, 270, 214, 188);
    ctx.stroke();

    const branches = [
      [212, 230, 118, 168],
      [212, 210, 314, 152],
      [210, 192, 148, 102],
      [214, 190, 276, 94],
      [214, 186, 206, 72],
    ] as const;
    ctx.lineWidth = 6;
    for (const [x0, y0, x1, y1] of branches) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) * 0.5, y0 - 24, x1, y1);
      ctx.stroke();
    }

    // Crimson, terracotta, rose & indigo impasto canopy dapples
    const canopyColors = ["#9d3d3c", "#c65848", "#6d457c", "#d88768", "#503966"];
    for (let i = 0; i < 140; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 24 + ((i * 19) % 118);
      const cx = 208 + Math.cos(ang) * rad * 1.18;
      const cy = 152 + Math.sin(ang) * rad * 0.76;
      ctx.fillStyle = canopyColors[i % canopyColors.length]!;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(cx, cy, 8 + (i % 10), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (theme === "coastal") {
    const sky = ctx.createLinearGradient(0, 0, 0, 220);
    sky.addColorStop(0, "#8ebce0");
    sky.addColorStop(1, "#f2ddc0");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 384, 220);
    ctx.fillStyle = "#3f7ca6";
    ctx.fillRect(0, 220, 384, 164);
    for (let i = 0; i < 55; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255, 240, 210, 0.35)" : "rgba(32, 74, 112, 0.35)";
      ctx.fillRect((i * 53) % 340, 226 + ((i * 29) % 146), 44, 5);
    }
    ctx.fillStyle = "#c88652";
    ctx.beginPath();
    ctx.moveTo(0, 248);
    ctx.lineTo(138, 170);
    ctx.lineTo(222, 232);
    ctx.lineTo(0, 286);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f9f0d2";
    ctx.beginPath();
    ctx.arc(294, 102, 28, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === "botanical") {
    ctx.fillStyle = "#efe6d2";
    ctx.fillRect(0, 0, 384, 384);
    ctx.strokeStyle = "#3c5f48";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(192, 344);
    ctx.quadraticCurveTo(176, 200, 204, 62);
    ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const ly = 304 - i * 26;
      const side = i % 2 === 0 ? 1 : -1;
      ctx.fillStyle = i % 3 === 0 ? "#4c7858" : "#6c9268";
      ctx.beginPath();
      ctx.ellipse(192 + side * 48, ly, 42, 16, side * -0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#c8523c";
    ctx.beginPath();
    ctx.arc(204, 72, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === "evening") {
    const night = ctx.createLinearGradient(0, 0, 0, 384);
    night.addColorStop(0, "#1c2c58");
    night.addColorStop(0.55, "#2b4278");
    night.addColorStop(1, "#4c382e");
    ctx.fillStyle = night;
    ctx.fillRect(0, 0, 384, 384);
    ctx.fillStyle = "#e6a83c";
    ctx.fillRect(24, 154, 168, 178);
    ctx.fillStyle = "#f8d87a";
    ctx.fillRect(46, 176, 124, 96);
    for (let s = 0; s < 16; s++) {
      ctx.fillStyle = "#fff1b8";
      ctx.beginPath();
      ctx.arc(40 + ((s * 67) % 310), 28 + ((s * 31) % 108), 3 + (s % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Sunlit minimalist terracotta arch
    ctx.fillStyle = "#eddcc4";
    ctx.fillRect(0, 0, 384, 384);
    ctx.fillStyle = "#c26c48";
    ctx.beginPath();
    ctx.moveTo(82, 340);
    ctx.lineTo(82, 172);
    ctx.arc(192, 172, 110, Math.PI, 0, false);
    ctx.lineTo(302, 340);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#76a4c8";
    ctx.beginPath();
    ctx.moveTo(126, 340);
    ctx.lineTo(126, 186);
    ctx.arc(192, 186, 66, Math.PI, 0, false);
    ctx.lineTo(258, 340);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#3f5b42";
    ctx.beginPath();
    ctx.ellipse(212, 274, 18, 62, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle woven canvas tooth overlay
  ctx.fillStyle = "rgba(255, 250, 240, 0.04)";
  for (let y = 0; y < 384; y += 4) ctx.fillRect(0, y, 384, 1);

  return finalizeTexture(canvas, 1, 1, 4, true);
}

/** Architectural lime-plaster gallery wall backdrop texture with subtle warm daylight falloff. */
export function createGalleryWallTexture(isNight: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const bg = ctx.createRadialGradient(256, 190, 30, 256, 256, 390);
  if (isNight) {
    bg.addColorStop(0, "#29221d");
    bg.addColorStop(0.6, "#1a1614");
    bg.addColorStop(1, "#100e0d");
  } else {
    bg.addColorStop(0, "#f7f0e3");
    bg.addColorStop(0.6, "#ece2d1");
    bg.addColorStop(1, "#dfd1bc");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 900; i++) {
    const x = (i * 83) % 512;
    const y = (i * 149) % 512;
    const r = 6 + (i % 22);
    ctx.fillStyle = isNight
      ? i % 2 === 0 ? "rgba(255, 224, 182, 0.014)" : "rgba(0, 0, 0, 0.032)"
      : i % 2 === 0 ? "rgba(255, 253, 248, 0.14)" : "rgba(156, 132, 98, 0.038)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, 2, 1, 4, true);
}

/** Soft contact-shadow decal placed directly beneath each standing book on the walnut plank. */
export function createBookContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, "rgba(12, 6, 2, 0.56)");
  grad.addColorStop(0.45, "rgba(12, 6, 2, 0.28)");
  grad.addColorStop(0.78, "rgba(12, 6, 2, 0.07)");
  grad.addColorStop(1, "rgba(12, 6, 2, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return finalizeTexture(canvas, 1, 1, 2, true);
}

/** Realistic fine-lined cream deckle paper block texture for fore-edge, head, and tail edges. */
export function createPageBlockTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, "#d8ccb5");
  grad.addColorStop(0.14, "#f7f1e3");
  grad.addColorStop(0.86, "#f4eddb");
  grad.addColorStop(1, "#d9ceb6");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  for (let x = 2; x < 126; x += 2) {
    ctx.fillStyle = x % 6 === 0 ? "rgba(122, 100, 72, 0.24)" : "rgba(168, 146, 112, 0.1)";
    ctx.fillRect(x, 0, 1, 256);
  }
  return finalizeTexture(canvas, 1, 1, 4, true);
}

/** Woven striped silk headband texture tucked at top & bottom of each curved spine! */
export function createHeadbandTexture(primary: string, accent: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(64, 16);
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 64, 16);
  ctx.fillStyle = accent;
  for (let x = 0; x < 64; x += 6) {
    ctx.fillRect(x, 0, 3, 16);
  }
  return finalizeTexture(canvas, 1, 1, 2, true);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chars = Array.from(clean);
  const lines: string[] = [];
  let line = "";
  for (const ch of chars) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) {
        lines[lines.length - 1] = lines[lines.length - 1]!.slice(0, -1) + "…";
        return lines;
      }
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function addClothWeaveOverlay(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = "rgba(255, 255, 255, 0.028)";
  for (let y = 0; y < h; y += 3) {
    ctx.fillRect(0, y, w, 1);
  }
  ctx.fillStyle = "rgba(0, 0, 0, 0.028)";
  for (let x = 0; x < w; x += 4) {
    ctx.fillRect(x, 0, 1, h);
  }
}

function addSpineHingeShading(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Deep physical debossed spine hinge groove (hallmark of luxury clothbound hardcovers!)
  const hinge = ctx.createLinearGradient(0, 0, 38, 0);
  hinge.addColorStop(0, "rgba(0,0,0,0.34)");
  hinge.addColorStop(0.32, "rgba(0,0,0,0.08)");
  hinge.addColorStop(0.46, "rgba(0,0,0,0.36)");
  hinge.addColorStop(0.56, "rgba(255,255,255,0.22)");
  hinge.addColorStop(0.75, "rgba(0,0,0,0.04)");
  hinge.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, 38, h);

  // Soft outer board vignette
  const rightLip = ctx.createLinearGradient(w - 14, 0, w, 0);
  rightLip.addColorStop(0, "rgba(0,0,0,0)");
  rightLip.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = rightLip;
  ctx.fillRect(w - 14, 0, 14, h);
}

export function getBookBasePalette(book: Library3DBook): HardcoverPalette {
  if (book.primaryColor) {
    return {
      name: book.artStyle,
      cover: book.primaryColor,
      spine: book.primaryColor,
      secondary: book.secondaryColor || book.primaryColor,
      accent: book.accentColor || "#e3c58f",
      ink: book.inkColor || "#faf6ee",
    };
  }
  return HARDCOVER_PALETTES[book.paletteIndex % HARDCOVER_PALETTES.length]!;
}

export function extractPaletteFromCoverImage(
  img: HTMLImageElement,
  fallback: HardcoverPalette,
): HardcoverPalette {
  try {
    const [canvas, ctx] = makeCanvas(24, 32);
    ctx.drawImage(img, 0, 0, 24, 32);
    const data = ctx.getImageData(0, 0, 24, 32).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;

    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 24; x++) {
        const idx = (y * 24 + x) * 4;
        const r = data[idx]!;
        const g = data[idx + 1]!;
        const b = data[idx + 2]!;
        const isEdge = x < 4 || x >= 20 || y < 4 || y >= 28;
        const w = isEdge ? 2.5 : 0.7;
        rSum += r * w;
        gSum += g * w;
        bSum += b * w;
        weightSum += w;
      }
    }
    if (weightSum <= 0) return fallback;
    const r = Math.round(rSum / weightSum);
    const g = Math.round(gSum / weightSum);
    const b = Math.round(bSum / weightSum);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
    const isLight = lum > 0.62;
    return {
      name: "extracted",
      cover: `rgb(${r}, ${g}, ${b})`,
      spine: `rgb(${clamp(r * 0.84)}, ${clamp(g * 0.84)}, ${clamp(b * 0.84)})`,
      secondary: `rgb(${clamp(r * 0.92)}, ${clamp(g * 0.92)}, ${clamp(b * 0.92)})`,
      accent: isLight ? "rgba(56, 38, 22, 0.55)" : "rgba(240, 212, 158, 0.82)",
      ink: isLight ? "#241c14" : "#fbf6ec",
    };
  } catch {
    return fallback;
  }
}

function finalizeBookTexture(canvas: HTMLCanvasElement, anisotropy = 8, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates BOTH the high-DPI editorial cover diffuse map AND a matched metallic gold-foil
 * roughness/metalness mask so foil borders, titles, seals & emblems genuinely glint under IBL!
 */
export function createEditorialFrontCoverMaps(
  book: Library3DBook,
  palette: HardcoverPalette,
): { colorMap: THREE.CanvasTexture; foilMaskMap: THREE.CanvasTexture } {
  const W = 512;
  const H = 720;
  const scale = 0.5;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);

  const foilCanvas = document.createElement("canvas");
  foilCanvas.width = 64;
  foilCanvas.height = 64;
  const fCtx = foilCanvas.getContext("2d")!;
  fCtx.fillStyle = "#080808";
  fCtx.fillRect(0, 0, 64, 64);

  const titleLen = Array.from(book.title).length;
  const displayFont = (large: number, med: number, small: number) =>
    titleLen <= 5 ? large : titleLen <= 10 ? med : small;

  const markFoilRect = (x: number, y: number, w: number, h: number, strokeWidth = 0) => {
    if (strokeWidth > 0) {
      fCtx.strokeStyle = "#e8e8e8";
      fCtx.lineWidth = strokeWidth;
      fCtx.strokeRect(x, y, w, h);
    } else {
      fCtx.fillStyle = "#d8d8d8";
      fCtx.fillRect(x, y, w, h);
    }
  };

  switch (book.artStyle) {
    case "penguin-band": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = palette.secondary;
      ctx.fillRect(0, 206, W, 304);
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 214, W, 5);
      ctx.fillRect(0, 498, W, 5);
      markFoilRect(0, 214, W, 5);
      markFoilRect(0, 498, W, 5);

      ctx.fillStyle = "#fff9ef";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author || "经典名作", W / 2 + 10, 114);

      ctx.fillStyle = palette.ink;
      const fs = displayFont(56, 44, 34);
      ctx.font = `700 ${fs}px "Songti SC", "STSong", Georgia, serif`;
      const lines = wrapLines(ctx, book.title, 380, 3);
      const cy = 344 - ((lines.length - 1) * fs * 1.32) * 0.5;
      lines.forEach((l, i) => ctx.fillText(l, W / 2 + 10, cy + i * fs * 1.32));
      if (book.subtitle) {
        ctx.font = "italic 20px Georgia, serif";
        ctx.globalAlpha = 0.72;
        ctx.fillText(book.subtitle, W / 2 + 10, 456, 380);
        ctx.globalAlpha = 1;
      }

      ctx.fillStyle = palette.secondary;
      ctx.beginPath();
      ctx.ellipse(W / 2 + 10, 616, 46, 32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.cover;
      ctx.font = "700 22px Georgia, serif";
      ctx.fillText("典", W / 2 + 10, 617);
      fCtx.fillStyle = "#e0e0e0";
      fCtx.beginPath();
      fCtx.ellipse(W / 2 + 10, 616, 46, 32, 0, 0, Math.PI * 2);
      fCtx.fill();
      break;
    }

    case "swiss-grid": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = palette.secondary;
      ctx.fillRect(0, 368, W, 352);
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(365, 368, 128, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.cover;
      ctx.beginPath();
      ctx.arc(365, 368, 56, 0, Math.PI * 2);
      ctx.fill();

      fCtx.fillStyle = "#c8c8c8";
      fCtx.beginPath();
      fCtx.arc(365, 368, 128, 0, Math.PI * 2);
      fCtx.fill();
      fCtx.fillStyle = "#080808";
      fCtx.beginPath();
      fCtx.arc(365, 368, 56, 0, Math.PI * 2);
      fCtx.fill();

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const fs = displayFont(60, 48, 36);
      ctx.font = `800 ${fs}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      const lines = wrapLines(ctx, book.title, 396, 3);
      lines.forEach((l, i) => ctx.fillText(l, 64, 72 + i * (fs * 1.24)));

      if (book.subtitle) {
        ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.globalAlpha = 0.85;
        ctx.fillText(book.subtitle, 64, 286, 350);
        ctx.globalAlpha = 1;
      }

      ctx.fillStyle = "#ffffff";
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author || "", 64, 608, 380);
      ctx.globalAlpha = 0.72;
      ctx.font = '500 16px "Courier New", monospace';
      ctx.fillText(book.publisher, 64, 648, 380);
      ctx.globalAlpha = 1;
      break;
    }

    case "chinese-vertical": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);

      const wash = ctx.createLinearGradient(0, 460, 0, H);
      wash.addColorStop(0, "rgba(0,0,0,0)");
      wash.addColorStop(1, "rgba(0,0,0,0.14)");
      ctx.fillStyle = wash;
      ctx.fillRect(0, 460, W, 260);

      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(326, 62, 114, 464);
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = 3;
      ctx.strokeRect(326, 62, 114, 464);
      ctx.lineWidth = 1;
      ctx.strokeRect(334, 70, 98, 448);
      markFoilRect(326, 62, 114, 464, 4);

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const chars = Array.from(book.title).slice(0, 8);
      const step = Math.min(54, 380 / Math.max(1, chars.length));
      const fs = Math.min(48, Math.round(step * 0.84));
      ctx.font = `700 ${fs}px "Songti SC", "STSong", "Noto Serif SC", serif`;
      const startY = 294 - ((chars.length - 1) * step) * 0.5;
      chars.forEach((ch, idx) => ctx.fillText(ch, 383, startY + idx * step));

      // Vermilion chop seal
      ctx.fillStyle = "#b03229";
      ctx.fillRect(102, 506, 54, 54);
      ctx.strokeStyle = "#f9efe2";
      ctx.lineWidth = 2;
      ctx.strokeRect(107, 511, 44, 44);
      ctx.fillStyle = "#f9efe2";
      ctx.font = '700 24px "Songti SC", serif';
      ctx.fillText("典", 129, 535);
      markFoilRect(102, 506, 54, 54);

      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.78;
      ctx.font = '500 22px "Songti SC", "PingFang SC", serif';
      ctx.textAlign = "left";
      ctx.fillText(book.author, 86, 448, 210);
      ctx.font = '400 17px "Songti SC", serif';
      ctx.fillText(book.publisher, 86, 620, 320);
      ctx.globalAlpha = 1;
      break;
    }

    case "botanical-arch": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(92, 510);
      ctx.lineTo(92, 230);
      ctx.arc(266, 230, 174, Math.PI, 0, false);
      ctx.lineTo(440, 510);
      ctx.closePath();
      ctx.fillStyle = palette.secondary;
      ctx.fill();
      ctx.clip();

      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(266, 224, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(18, 42, 30, 0.42)";
      ctx.beginPath();
      ctx.arc(174, 520, 195, Math.PI * 1.1, Math.PI * 1.95);
      ctx.fill();
      ctx.fillStyle = "rgba(14, 34, 24, 0.62)";
      ctx.beginPath();
      ctx.arc(364, 540, 210, Math.PI * 1.05, Math.PI * 1.9);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(92, 510);
      ctx.lineTo(92, 230);
      ctx.arc(266, 230, 174, Math.PI, 0, false);
      ctx.lineTo(440, 510);
      ctx.closePath();
      ctx.stroke();

      fCtx.strokeStyle = "#f0f0f0";
      fCtx.lineWidth = 5;
      fCtx.beginPath();
      fCtx.moveTo(92, 510);
      fCtx.lineTo(92, 230);
      fCtx.arc(266, 230, 174, Math.PI, 0, false);
      fCtx.lineTo(440, 510);
      fCtx.closePath();
      fCtx.stroke();
      fCtx.fillStyle = "#e0e0e0";
      fCtx.beginPath();
      fCtx.arc(266, 224, 62, 0, Math.PI * 2);
      fCtx.fill();

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fs = displayFont(46, 38, 30);
      ctx.font = `700 ${fs}px "Songti SC", Georgia, serif`;
      ctx.fillText(book.title, 266, 578, 396);
      ctx.fillStyle = palette.accent;
      ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author, 266, 636, 376);
      break;
    }

    case "celestial-scifi": {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, palette.cover);
      grad.addColorStop(1, palette.secondary);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "rgba(255,250,235,0.7)";
      for (let s = 0; s < 55; s++) {
        const sx = ((s * 97 + book.paletteIndex * 41) % 430) + 52;
        const sy = ((s * 149 + book.pages * 7) % 640) + 40;
        const sr = s % 5 === 0 ? 2.4 : 1.1;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = 0.72;
      fCtx.strokeStyle = "#e8e8e8";
      fCtx.lineWidth = 3;
      for (const r of [92, 138, 184]) {
        ctx.beginPath();
        ctx.ellipse(268, 388, r, r * 0.44, -0.35, 0, Math.PI * 2);
        ctx.stroke();
        fCtx.beginPath();
        fCtx.ellipse(268, 388, r, r * 0.44, -0.35, 0, Math.PI * 2);
        fCtx.stroke();
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(268, 388, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.cover;
      ctx.beginPath();
      ctx.arc(290, 376, 46, 0, Math.PI * 2);
      ctx.fill();

      fCtx.fillStyle = "#f2f2f2";
      fCtx.beginPath();
      fCtx.arc(268, 388, 54, 0, Math.PI * 2);
      fCtx.fill();
      fCtx.fillStyle = "#080808";
      fCtx.beginPath();
      fCtx.arc(290, 376, 46, 0, Math.PI * 2);
      fCtx.fill();

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fs = displayFont(56, 44, 34);
      ctx.font = `700 ${fs}px "Songti SC", "PingFang SC", sans-serif`;
      const lines = wrapLines(ctx, book.title, 386, 2);
      lines.forEach((l, i) => ctx.fillText(l, 268, 134 + i * (fs * 1.28)));
      if (book.subtitle) {
        ctx.fillStyle = palette.accent;
        ctx.font = '500 18px "Courier New", monospace';
        ctx.fillText(book.subtitle, 268, 228, 386);
      }

      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.85;
      ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author, 268, 626, 376);
      ctx.globalAlpha = 1;
      break;
    }

    case "vintage-gilt": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(52, 42, 418, 636);
      ctx.lineWidth = 1.4;
      ctx.strokeRect(66, 56, 390, 608);
      markFoilRect(52, 42, 418, 636, 5);
      markFoilRect(66, 56, 390, 608, 2.5);

      for (const [cx, cy] of [
        [66, 56],
        [456, 56],
        [66, 664],
        [456, 664],
      ] as const) {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(cx - 8, cy - 8, 16, 16);
        markFoilRect(cx - 8, cy - 8, 16, 16);
      }

      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(261, 412);
      ctx.lineTo(321, 472);
      ctx.lineTo(261, 532);
      ctx.lineTo(201, 472);
      ctx.closePath();
      ctx.stroke();

      fCtx.strokeStyle = "#f4f4f4";
      fCtx.lineWidth = 4;
      fCtx.beginPath();
      fCtx.moveTo(261, 412);
      fCtx.lineTo(321, 472);
      fCtx.lineTo(261, 532);
      fCtx.lineTo(201, 472);
      fCtx.closePath();
      fCtx.stroke();

      ctx.fillStyle = palette.accent;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '600 18px "Courier New", monospace';
      ctx.fillText(book.publishedYear || "CLASSIC EDITION", 261, 114);

      ctx.fillStyle = palette.ink;
      const fs = displayFont(52, 42, 33);
      ctx.font = `700 ${fs}px "Songti SC", Georgia, serif`;
      fCtx.fillStyle = "#ececec";
      fCtx.textAlign = "center";
      fCtx.textBaseline = "middle";
      fCtx.font = ctx.font;
      const lines = wrapLines(ctx, book.title, 340, 3);
      const sy = 248 - ((lines.length - 1) * fs * 1.32) * 0.5;
      lines.forEach((l, i) => {
        ctx.fillText(l, 261, sy + i * fs * 1.32);
        fCtx.fillText(l, 261, sy + i * fs * 1.32);
      });

      ctx.fillStyle = palette.accent;
      ctx.font = '500 22px "Songti SC", serif';
      ctx.fillText(book.author, 261, 602, 340);
      break;
    }

    case "horizon-wave": {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, palette.cover);
      sky.addColorStop(0.55, palette.secondary);
      sky.addColorStop(1, palette.cover);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(266, 352, 56, 0, Math.PI * 2);
      ctx.fill();
      fCtx.fillStyle = "#ececec";
      fCtx.beginPath();
      fCtx.arc(266, 352, 56, 0, Math.PI * 2);
      fCtx.fill();

      [0.22, 0.36, 0.55, 0.78].forEach((alpha, idx) => {
        const wy = 415 + idx * 62;
        ctx.fillStyle = `rgba(14, 24, 30, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(0, H);
        ctx.lineTo(0, wy);
        ctx.bezierCurveTo(160, wy - 44 + idx * 8, 350, wy + 46 - idx * 8, W, wy - 14);
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fill();
      });

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fs = displayFont(54, 44, 34);
      ctx.font = `700 ${fs}px "Songti SC", Georgia, serif`;
      const lines = wrapLines(ctx, book.title, 386, 2);
      lines.forEach((l, i) => ctx.fillText(l, 266, 138 + i * (fs * 1.3)));

      ctx.fillStyle = palette.accent;
      ctx.font = '500 21px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author, 266, 640, 376);
      break;
    }

    case "minimal-frame": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = palette.secondary;
      ctx.fillRect(84, 86, 360, 360);
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(264, 266, 86, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.cover;
      ctx.fillRect(264, 178, 92, 176);

      fCtx.fillStyle = "#dadada";
      fCtx.beginPath();
      fCtx.arc(264, 266, 86, 0, Math.PI * 2);
      fCtx.fill();
      fCtx.fillStyle = "#080808";
      fCtx.fillRect(264, 178, 92, 176);

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fs = displayFont(46, 38, 30);
      ctx.font = `700 ${fs}px "Songti SC", Georgia, serif`;
      const lines = wrapLines(ctx, book.title, 376, 2);
      lines.forEach((l, i) => ctx.fillText(l, 264, 520 + i * (fs * 1.28)));
      ctx.globalAlpha = 0.74;
      ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author, 264, 632, 356);
      ctx.globalAlpha = 1;
      break;
    }

    case "split-diagonal": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = palette.secondary;
      ctx.beginPath();
      ctx.moveTo(0, 440);
      ctx.lineTo(W, 250);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 440);
      ctx.lineTo(W, 250);
      ctx.stroke();

      fCtx.strokeStyle = "#f0f0f0";
      fCtx.lineWidth = 7;
      fCtx.beginPath();
      fCtx.moveTo(0, 440);
      fCtx.lineTo(W, 250);
      fCtx.stroke();

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const fs = displayFont(58, 46, 36);
      ctx.font = `800 ${fs}px "Songti SC", "PingFang SC", sans-serif`;
      const lines = wrapLines(ctx, book.title, 386, 3);
      lines.forEach((l, i) => ctx.fillText(l, 64, 86 + i * (fs * 1.25)));

      ctx.fillStyle = palette.accent;
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author, 64, 594, 376);
      break;
    }

    case "bold-poster": {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = palette.secondary;
      ctx.fillRect(52, 46, 418, 18);
      ctx.fillRect(52, 656, 418, 18);
      ctx.fillRect(52, 390, 418, 150);
      markFoilRect(52, 46, 418, 18);
      markFoilRect(52, 656, 418, 18);

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const fs = displayFont(64, 52, 40);
      ctx.font = `900 ${fs}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      const lines = wrapLines(ctx, book.title, 396, 3);
      lines.forEach((l, i) => ctx.fillText(l, 58, 118 + i * (fs * 1.22)));

      ctx.fillStyle = "#ffffff";
      ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author, 72, 434, 370);
      ctx.globalAlpha = 0.85;
      ctx.font = '500 18px "Courier New", monospace';
      ctx.fillText(book.subtitle || book.publisher, 72, 480, 370);
      ctx.globalAlpha = 1;
      break;
    }

    case "editorial-stripe": {
      ctx.fillStyle = palette.secondary;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, 122, H);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(122, 0, 8, H);
      markFoilRect(122, 0, 8, H);

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const fs = displayFont(52, 42, 33);
      ctx.font = `700 ${fs}px "Songti SC", Georgia, serif`;
      const lines = wrapLines(ctx, book.title, 312, 3);
      lines.forEach((l, i) => ctx.fillText(l, 160, 126 + i * (fs * 1.32)));

      ctx.fillStyle = palette.cover;
      ctx.fillRect(160, 396, 120, 4);
      markFoilRect(160, 396, 120, 4);

      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.8;
      ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(book.author, 160, 430, 306);
      ctx.font = '500 16px "Courier New", monospace';
      ctx.fillText(`${book.publisher} · ${book.publishedYear || ""}`, 160, 616, 306);
      ctx.globalAlpha = 1;
      break;
    }

    case "warm-linen":
    default: {
      ctx.fillStyle = palette.cover;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = palette.secondary;
      ctx.fillRect(114, 250, 300, 240);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(104, 240, 320, 260);
      markFoilRect(104, 240, 320, 260, 3);

      ctx.strokeStyle = "rgba(255,248,236,0.5)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(264, 370, 74, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = palette.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fs = displayFont(48, 40, 32);
      ctx.font = `700 ${fs}px "Songti SC", Georgia, serif`;
      const lines = wrapLines(ctx, book.title, 376, 2);
      lines.forEach((l, i) => ctx.fillText(l, 264, 124 + i * (fs * 1.28)));
      ctx.font = '500 21px "Songti SC", serif';
      ctx.fillText(book.author, 264, 586, 356);
      break;
    }
  }

  addClothWeaveOverlay(ctx, W, H);
  addSpineHingeShading(ctx, W, H);

  return {
    colorMap: finalizeBookTexture(canvas, 8, true),
    foilMaskMap: finalizeBookTexture(foilCanvas, 4, false),
  };
}

/** Paints a loaded real published book cover image cleanly onto a crisp hardcover front texture. */
export function createRealFrontCoverTexture(img: HTMLImageElement): THREE.CanvasTexture {
  const W = 256;
  const H = 360;
  const [canvas, ctx] = makeCanvas(W, H);
  const scale = Math.max(W / Math.max(1, img.naturalWidth), H / Math.max(1, img.naturalHeight));
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
  // Gentle physical spine hinge shading along left edge
  const hinge = ctx.createLinearGradient(0, 0, 14, 0);
  hinge.addColorStop(0, "rgba(0,0,0,0.22)");
  hinge.addColorStop(0.55, "rgba(0,0,0,0.04)");
  hinge.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, 14, H);
  return finalizeBookTexture(canvas, 4, true);
}

/** Procedural vertical spine texture matching each book's real cover color palette. */
export function createBookSpineTexture(
  book: Library3DBook,
  palette: HardcoverPalette,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 360;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(0.5, 0.5);
  ctx.fillStyle = palette.spine;
  ctx.fillRect(0, 0, 128, 720);
  addClothWeaveOverlay(ctx, 128, 720);

  // Subtle gilt decorative spine bands
  ctx.fillStyle = palette.accent;
  ctx.fillRect(8, 46, 112, 5);
  ctx.fillRect(8, 56, 112, 1.5);
  ctx.fillRect(8, 662, 112, 1.5);
  ctx.fillRect(8, 668, 112, 5);

  ctx.save();
  ctx.translate(64, 344);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = palette.ink;
  ctx.font = '700 32px "Songti SC", "STSong", "PingFang SC", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const shortTitle =
    Array.from(book.title).length > 16 ? `${Array.from(book.title).slice(0, 15).join("")}…` : book.title;
  ctx.fillText(shortTitle, 0, 0, 480);
  ctx.restore();

  ctx.fillStyle = palette.accent;
  ctx.font = '600 18px "Courier New", monospace';
  ctx.textAlign = "center";
  ctx.fillText("✦", 64, 636);

  return finalizeBookTexture(canvas, 4, true);
}

/** Procedural back cover displaying rich blurb, edition metadata, and personal reading stats. */
export function createBookBackCoverTexture(
  book: Library3DBook,
  palette: HardcoverPalette,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(0.5, 0.5);
  ctx.fillStyle = palette.cover;
  ctx.fillRect(0, 0, 512, 720);
  addClothWeaveOverlay(ctx, 512, 720);

  const hinge = ctx.createLinearGradient(474, 0, 512, 0);
  hinge.addColorStop(0, "rgba(0,0,0,0)");
  hinge.addColorStop(0.45, "rgba(255,255,255,0.16)");
  hinge.addColorStop(0.56, "rgba(0,0,0,0.34)");
  hinge.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = hinge;
  ctx.fillRect(474, 0, 38, 720);

  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(44, 44, 412, 632);
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.45;
  ctx.strokeRect(54, 54, 392, 612);
  ctx.globalAlpha = 1;

  ctx.fillStyle = palette.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 28px "Songti SC", "STSong", Georgia, serif';
  const titleLines = wrapLines(ctx, book.title, 330, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, 250, 110 + i * 38));

  if (book.author) {
    ctx.fillStyle = palette.accent;
    ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(book.author, 250, 188);
  }

  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(150, 222);
  ctx.lineTo(350, 222);
  ctx.stroke();

  const blurb =
    book.description ||
    "收录于点点 3D 实体图书馆。拿起可 360° 端详装帧与烫金细节，直接翻开书页试读，或一键搜寻全本入藏个人书房。";

  ctx.fillStyle = palette.ink;
  ctx.globalAlpha = 0.9;
  ctx.textAlign = "left";
  ctx.font = '400 21px "Songti SC", "STSong", "PingFang SC", serif';
  const blurbLines = wrapLines(ctx, blurb, 336, 7);
  blurbLines.forEach((line, idx) => ctx.fillText(line, 82, 270 + idx * 36));
  ctx.globalAlpha = 1;

  const statsParts: string[] = [];
  if (book.canOpenInline) statsParts.push("全本 EPUB 已在馆");
  else if (book.format) statsParts.push(book.format);
  if (book.pages > 0) statsParts.push(`${book.pages} 页`);
  if (book.highlightCount > 0) statsParts.push(`${book.highlightCount} 条划线`);
  if (book.publishedYear) statsParts.push(book.publishedYear);

  ctx.textAlign = "center";
  ctx.fillStyle = palette.accent;
  ctx.font = '600 17px "Courier New", monospace';
  ctx.fillText(statsParts.join(" · ") || "DIANDIAN EDITION", 250, 584);

  ctx.fillStyle = palette.ink;
  ctx.globalAlpha = 0.68;
  ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText(book.publisher || "点点图书馆藏本", 250, 622);
  ctx.globalAlpha = 1;

  return finalizeBookTexture(canvas, 4, true);
}

/**
 * Renders real legible editorial typography directly onto a 3D curved open-book page surface
 * so flipping pages inside the 3D viewport genuinely shows that book's real Chinese text!
 */
export function createOpen3DPageTexture(
  book: Library3DBook,
  pageIndex: number,
  side: "left" | "right",
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 720);

  // Warm matte ivory book paper with realistic gutter shading near the spine
  ctx.fillStyle = "#f9f3e6";
  ctx.fillRect(0, 0, 512, 720);

  const gutter =
    side === "right"
      ? ctx.createLinearGradient(0, 0, 64, 0)
      : ctx.createLinearGradient(512, 0, 448, 0);
  gutter.addColorStop(0, "rgba(48, 34, 18, 0.28)");
  gutter.addColorStop(0.42, "rgba(48, 34, 18, 0.08)");
  gutter.addColorStop(1, "rgba(48, 34, 18, 0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(side === "right" ? 0 : 448, 0, 64, 720);

  // Running header
  ctx.fillStyle = "rgba(92, 74, 52, 0.56)";
  ctx.font = '500 15px "Songti SC", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(side === "left" ? `《${book.title}》` : book.author || book.publisher, 256, 46, 380);

  // Page content
  const pages = book.samplePages && book.samplePages.length > 0 ? book.samplePages : [];
  const page = pages[pageIndex];
  const padL = side === "right" ? 72 : 56;
  const textW = 384;
  let y = 104;

  if (page) {
    if (page.heading) {
      ctx.fillStyle = "#2b2016";
      ctx.font = '700 25px "Songti SC", "STSong", Georgia, serif';
      ctx.textAlign = "left";
      ctx.fillText(page.heading, padL, y, textW);
      y += 46;
      ctx.fillStyle = "rgba(164, 122, 68, 0.45)";
      ctx.fillRect(padL, y - 22, 72, 2);
    }

    ctx.fillStyle = "#33281e";
    ctx.font = '400 20px "Songti SC", "STSong", "PingFang SC", serif';
    ctx.textAlign = "left";
    for (const para of page.paragraphs) {
      const lines = wrapLines(ctx, `　　${para}`, textW, 8);
      for (const line of lines) {
        if (y > 630) break;
        ctx.fillText(line, padL, y);
        y += 33;
      }
      y += 12;
      if (y > 630) break;
    }
  } else {
    ctx.fillStyle = "rgba(146, 108, 62, 0.8)";
    ctx.font = '600 26px "Songti SC", Georgia, serif';
    ctx.textAlign = "center";
    ctx.fillText("✦", 256, 268);
    ctx.fillStyle = "#3a2c1e";
    ctx.font = '600 22px "Songti SC", serif';
    ctx.fillText("试读页已阅毕", 256, 326);
    ctx.fillStyle = "rgba(74, 58, 42, 0.78)";
    ctx.font = '400 18px "PingFang SC", sans-serif';
    ctx.fillText("点击下方「搜书下载全本」", 256, 376);
    ctx.fillText("即可将完整 EPUB 收进你的书房", 256, 408);
  }

  // Footer page number
  ctx.fillStyle = "rgba(92, 74, 52, 0.56)";
  ctx.font = '500 15px "Courier New", monospace';
  ctx.textAlign = "center";
  ctx.fillText(`— ${pageIndex + 1} —`, 256, 678);

  return finalizeBookTexture(canvas, 8, true);
}
