import keleSpriteUrl from "../../assets/kele-pet.webp";
import roomDayUrl from "../../assets/study-room/room-day.webp";
import roomNightOnUrl from "../../assets/study-room/room-night-on.webp";

export type PinboardItemKind = "polaroid" | "photo" | "note";

export type PinboardNoteColor = "butter" | "blush" | "mint" | "sky" | "kraft";

export interface PinboardItem {
  id: string;
  kind: PinboardItemKind;
  /** Center X in percentage of corkboard width (0..100) */
  x: number;
  /** Center Y in percentage of corkboard height (0..100) */
  y: number;
  /** Card width in percentage of corkboard width (10..48) */
  width: number;
  /** Optional explicit card height in percentage of corkboard height (for resized note cards) */
  height?: number;
  /** Rotation in degrees (-16..16) */
  rotation: number;
  /** Image URL (bundled asset or compressed data URL) for polaroid / photo */
  imageUrl?: string;
  /** Optional sprite crop (used for bundled default pet portrait) */
  imageCrop?: "kele-cell";
  /** Caption below Polaroid or title of note */
  caption: string;
  /** Sub-caption (date or book source, e.g. 《悉达多》) */
  source?: string;
  /** Main body text for reading note cards */
  body?: string;
  /** Paper tint for note cards */
  noteColor?: PinboardNoteColor;
  /** Pin accent color */
  pinColor?: string;
}

export const PINBOARD_STORAGE_KEY = "diandian.neonPinboardItems.v1";

export const NOTE_COLOR_PALETTE: Record<
  PinboardNoteColor,
  { label: string; bg: string; border: string; ink: string; sub: string }
> = {
  butter: { label: "奶油黄", bg: "#fef3c7", border: "#f59e0b", ink: "#292524", sub: "#78350f" },
  blush: { label: "樱花粉", bg: "#fce7f3", border: "#ec4899", ink: "#292524", sub: "#831843" },
  mint: { label: "薄荷绿", bg: "#dcfce7", border: "#22c55e", ink: "#1c2a22", sub: "#166534" },
  sky: { label: "晴空蓝", bg: "#e0f2fe", border: "#0ea5e9", ink: "#1e293b", sub: "#075985" },
  kraft: { label: "复古牛皮", bg: "#f3e5d0", border: "#b45309", ink: "#2b2118", sub: "#7c4a1d" },
};

export const PIN_COLORS = ["#ef4444", "#f59e0b", "#38bdf8", "#10b981", "#a855f7"] as const;

export function createDefaultPinboardItems(): PinboardItem[] {
  return [
    {
      id: "default-polaroid-1",
      kind: "polaroid",
      x: 16,
      y: 23,
      width: 15,
      rotation: -5,
      imageUrl: roomDayUrl,
      caption: "午后书房一角",
      source: "2026 · 慢读",
      pinColor: "#ef4444",
    },
    {
      id: "default-polaroid-2",
      kind: "polaroid",
      x: 34,
      y: 25,
      width: 14.5,
      rotation: 3.5,
      imageUrl: keleSpriteUrl,
      imageCrop: "kele-cell",
      caption: "书房陪读员 · 可乐",
      source: "Daily",
      pinColor: "#f59e0b",
    },
    {
      id: "default-polaroid-3",
      kind: "polaroid",
      x: 53,
      y: 24,
      width: 15,
      rotation: -2.5,
      imageUrl: roomNightOnUrl,
      caption: "夜读与暖灯",
      source: "Midnight",
      pinColor: "#38bdf8",
    },
    {
      id: "default-note-1",
      kind: "note",
      x: 20,
      y: 66,
      width: 24,
      rotation: -2,
      caption: "今日书摘",
      body: "默默蓄力，成长自己，因为深度进化和大幅蜕变，只能在长久耐受孤独的人身上发生。",
      source: "《你越清醒，关系越稳》",
      noteColor: "butter",
      pinColor: "#ef4444",
    },
    {
      id: "default-note-2",
      kind: "note",
      x: 50,
      y: 69,
      width: 24,
      rotation: 2,
      caption: "读书感悟",
      body: "读书不是为了记住所有答案，而是让书里的一句话，恰好照亮你此刻正在经历的困惑。",
      source: "点点书房随记",
      noteColor: "kraft",
      pinColor: "#f59e0b",
    },
    {
      id: "default-note-3",
      kind: "note",
      x: 80,
      y: 48,
      width: 25,
      rotation: -1.5,
      caption: "书房灵感墙指南",
      body: "点击上方按钮可上传你自己的拍立得照片、普通贴图，或一键从本地书架导入读书划线，按住卡片即可自由拖拽排版。",
      source: "我的个人书房",
      noteColor: "sky",
      pinColor: "#10b981",
    },
  ];
}

export function loadSavedPinboardItems(): PinboardItem[] {
  try {
    const raw = window.localStorage.getItem(PINBOARD_STORAGE_KEY);
    if (!raw) return createDefaultPinboardItems();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is PinboardItem =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as PinboardItem).id === "string" &&
          typeof (item as PinboardItem).x === "number" &&
          typeof (item as PinboardItem).y === "number",
      );
    }
  } catch {
    // Ignore storage read errors
  }
  return createDefaultPinboardItems();
}

export function savePinboardItems(items: PinboardItem[]): void {
  try {
    window.localStorage.setItem(PINBOARD_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors gracefully
  }
}

/** Downscale an uploaded photo to <= 640px JPEG data URL so localStorage & 3D canvas stay fast. */
export function compressPinboardImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("不支持的图片格式"));
      img.onload = () => {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.84));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  cropKele?: boolean,
): void {
  const fullW = img.naturalWidth || img.width;
  const fullH = img.naturalHeight || img.height;
  const sx0 = 0;
  const sy0 = cropKele ? (fullH / 8) * 0.1 : 0;
  const sw = cropKele ? fullW / 8 : fullW;
  const sh = cropKele ? (fullH / 8) * 0.88 : fullH;
  if (sw <= 0 || sh <= 0) return;

  const srcRatio = sw / sh;
  const dstRatio = dw / dh;
  let sx = sx0;
  let sy = sy0;
  let cw = sw;
  let ch = sh;
  if (srcRatio > dstRatio) {
    cw = sh * dstRatio;
    sx = sx0 + (sw - cw) * 0.5;
  } else {
    ch = sw / dstRatio;
    sy = sy0 + (sh - ch) * 0.5;
  }
  ctx.drawImage(img, sx, sy, cw, ch, dx, dy, dw, dh);
}

function wrapChineseLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const out: string[] = [];
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  for (const para of paragraphs) {
    let line = "";
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = ch;
        if (out.length >= maxLines) {
          out[out.length - 1] = `${out[out.length - 1]!.slice(0, -1)}…`;
          return out;
        }
      } else {
        line = test;
      }
    }
    if (line) out.push(line);
    if (out.length >= maxLines) return out.slice(0, maxLines);
  }
  return out;
}

/**
 * Renders the complete dark corkboard, top twine string, Polaroids with wooden clothespins,
 * photos, and reading-note cards onto a 1600x920 Canvas so the 3D wall pinboard in Room Overview
 * matches the live interactive PinboardStudioOverlay 1:1.
 */
export async function renderPinboardToCanvas(
  canvas: HTMLCanvasElement,
  items: PinboardItem[],
): Promise<void> {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Preload unique image URLs concurrently
  const uniqueUrls = Array.from(
    new Set(items.map((it) => it.imageUrl).filter((u): u is string => Boolean(u))),
  );
  const loadedPairs = await Promise.all(
    uniqueUrls.map(async (u) => [u, await loadImg(u)] as const),
  );
  const imgMap = new Map<string, HTMLImageElement | null>(loadedPairs);

  // 1. Rich charcoal-espresso corkboard backdrop with subtle woven grain & inner frame vignette
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.08, W * 0.5, H * 0.5, W * 0.7);
  bg.addColorStop(0, "#241d22");
  bg.addColorStop(0.65, "#191318");
  bg.addColorStop(1, "#110c10");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle deterministic cork speckles
  ctx.fillStyle = "rgba(255, 224, 196, 0.032)";
  for (let i = 0; i < 650; i++) {
    const px = ((i * 2654435761) >>> 0) % W;
    const py = ((i * 2246822519) >>> 0) % H;
    ctx.fillRect(px, py, (i % 3) + 1, (i % 2) + 1);
  }

  // Soft recessed shadow around outer border (inside the real 3D wooden frame)
  const edgeShade = ctx.createLinearGradient(0, 0, 0, 38);
  edgeShade.addColorStop(0, "rgba(0,0,0,0.58)");
  edgeShade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = edgeShade;
  ctx.fillRect(0, 0, W, 38);

  // 2. Curved twine string across top third (matching PinboardStudioOverlay SVG path)
  ctx.save();
  ctx.strokeStyle = "rgba(214, 184, 146, 0.72)";
  ctx.lineWidth = 3.2;
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.moveTo(W * 0.03, H * 0.085);
  ctx.quadraticCurveTo(W * 0.48, H * 0.2, W * 0.97, H * 0.075);
  ctx.stroke();
  ctx.restore();

  // Anchor brass tacks on both ends of the twine
  for (const [ax, ay] of [
    [W * 0.035, H * 0.086],
    [W * 0.965, H * 0.076],
  ] as const) {
    ctx.fillStyle = "#e11d48";
    ctx.beginPath();
    ctx.arc(ax, ay, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.arc(ax - 2, ay - 2, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Draw every pinned item
  for (const item of items) {
    const cx = (item.x / 100) * W;
    const cy = (item.y / 100) * H;
    const cardW = (item.width / 100) * W;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);

    if (item.kind === "polaroid") {
      const pad = Math.round(cardW * 0.065);
      const bottomPad = Math.round(cardW * 0.24);
      const photoW = cardW - pad * 2;
      const photoH = Math.round(photoW * 0.96);
      const cardH = pad + photoH + bottomPad;

      // Drop shadow + Polaroid matte cream paper
      ctx.shadowColor = "rgba(0, 0, 0, 0.52)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetX = 4;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#faf8f4";
      ctx.fillRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH);

      ctx.shadowColor = "transparent";
      const px = -cardW * 0.5 + pad;
      const py = -cardH * 0.5 + pad;

      // Photo area
      ctx.fillStyle = "#1f2430";
      ctx.fillRect(px, py, photoW, photoH);
      const img = item.imageUrl ? imgMap.get(item.imageUrl) : null;
      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py, photoW, photoH);
        ctx.clip();
        if (item.imageCrop === "kele-cell") {
          ctx.fillStyle = "#f5e6cf";
          ctx.fillRect(px, py, photoW, photoH);
        }
        drawCover(ctx, img, px, py, photoW, photoH, item.imageCrop === "kele-cell");
        ctx.restore();
      }

      // Handwritten-feel bottom caption
      ctx.fillStyle = "#2b2623";
      ctx.font = `600 ${Math.max(15, Math.round(cardW * 0.075))}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(item.caption.slice(0, 14), 0, py + photoH + bottomPad * 0.52);

      if (item.source) {
        ctx.fillStyle = "#7c726b";
        ctx.font = `500 ${Math.max(11, Math.round(cardW * 0.052))}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillText(item.source.slice(0, 18), 0, py + photoH + bottomPad * 0.84);
      }

      // Clothespin if hung near top twine, else red/brass pushpin
      if (item.y <= 34) {
        ctx.fillStyle = "#b57c4b";
        ctx.fillRect(-7, -cardH * 0.5 - 16, 14, 30);
        ctx.fillStyle = "#8a5830";
        ctx.fillRect(-7, -cardH * 0.5 - 2, 14, 3);
      } else {
        ctx.fillStyle = item.pinColor || "#ef4444";
        ctx.beginPath();
        ctx.arc(0, -cardH * 0.5 + 10, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (item.kind === "photo") {
      const cardH = Math.round(cardW * 0.72);
      const border = 8;

      ctx.shadowColor = "rgba(0, 0, 0, 0.52)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 7;
      ctx.fillStyle = "#f4f1ea";
      ctx.fillRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH);

      ctx.shadowColor = "transparent";
      const px = -cardW * 0.5 + border;
      const py = -cardH * 0.5 + border;
      const pw = cardW - border * 2;
      const ph = cardH - border * 2;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(px, py, pw, ph);

      const img = item.imageUrl ? imgMap.get(item.imageUrl) : null;
      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py, pw, ph);
        ctx.clip();
        drawCover(ctx, img, px, py, pw, ph, item.imageCrop === "kele-cell");
        ctx.restore();
      }

      if (item.caption) {
        ctx.fillStyle = "rgba(15, 20, 30, 0.68)";
        ctx.fillRect(px, py + ph - 28, pw, 28);
        ctx.fillStyle = "#f8fafc";
        ctx.font = `500 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
        ctx.textAlign = "left";
        ctx.fillText(item.caption.slice(0, 18), px + 10, py + ph - 9);
      }

      // Corner pushpin
      ctx.fillStyle = item.pinColor || "#f59e0b";
      ctx.beginPath();
      ctx.arc(0, -cardH * 0.5 + 8, 7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Reading Note / Sticky Quote Card
      const theme = NOTE_COLOR_PALETTE[item.noteColor || "butter"];
      const cardH = item.height ? Math.round((item.height / 100) * H) : Math.round(cardW * 0.74);

      ctx.shadowColor = "rgba(0, 0, 0, 0.48)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = theme.bg;
      ctx.fillRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH);

      ctx.shadowColor = "transparent";
      // Top accent tape stripe
      ctx.fillStyle = theme.border;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(-cardW * 0.5, -cardH * 0.5, cardW, 7);
      ctx.globalAlpha = 1;

      const pad = Math.round(cardW * 0.08);
      const left = -cardW * 0.5 + pad;
      const top = -cardH * 0.5 + pad + 10;

      ctx.textAlign = "left";
      ctx.fillStyle = theme.sub;
      ctx.font = `700 ${Math.max(13, Math.round(cardW * 0.056))}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      ctx.fillText(item.caption.slice(0, 16), left, top + 12);

      ctx.fillStyle = theme.ink;
      const bodyFontSize = Math.max(13, Math.round(cardW * 0.052));
      ctx.font = `500 ${bodyFontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      const availTextH = Math.max(bodyFontSize * 3, cardH - pad * 2 - 66);
      const maxLines = Math.max(3, Math.floor(availTextH / (bodyFontSize * 1.48)));
      const lines = wrapChineseLines(ctx, item.body || "", cardW - pad * 2, maxLines);
      lines.forEach((line, idx) => {
        ctx.fillText(line, left, top + 38 + idx * (bodyFontSize * 1.48));
      });

      if (item.source) {
        ctx.fillStyle = theme.sub;
        ctx.font = `600 ${Math.max(11, Math.round(cardW * 0.044))}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
        ctx.textAlign = "right";
        ctx.fillText(`—— ${item.source.slice(0, 18)}`, cardW * 0.5 - pad, cardH * 0.5 - pad + 2);
      }

      // Pushpin at top center
      ctx.fillStyle = item.pinColor || "#ef4444";
      ctx.beginPath();
      ctx.arc(0, -cardH * 0.5 + 11, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.arc(-2, -cardH * 0.5 + 9, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
