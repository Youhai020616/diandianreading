import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Library3DBook } from "./libraryBookModel";
import { BookFoleyAudio } from "./bookFoleyAudio";
import {
  createBookBackCoverTexture,
  createEditorialFrontCoverMaps,
  extractPaletteFromCoverImage,
  getBookBasePalette,
} from "./bookshopTextures";

export interface GuideBookPageContent {
  kind: "front-cover" | "title-page" | "guide" | "cta" | "back-cover";
  label: string;
  eyebrow?: string;
  heading?: string;
  paragraphs?: readonly string[];
  metaRows?: ReadonlyArray<{ label: string; value: string }>;
  pageNumber?: number;
}

export interface GuideBookSheetSpec {
  sheetIndex: number;
  front: GuideBookPageContent;
  back: GuideBookPageContent;
}

export interface ThreeBookFlipCallbacks {
  onPageChange?: (page: number, totalPages: number) => void;
}

const PAGE_WIDTH = 1.28;
const PAGE_HEIGHT = 1.71;
const PAGE_DEPTH = 0.0034;
const PAGE_SEGMENTS = 30;
const SEGMENT_WIDTH = PAGE_WIDTH / PAGE_SEGMENTS;

const EASING_FACTOR = 0.52;
const EASING_FACTOR_FOLD = 0.34;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Cover load failed"));
    img.src = src;
  });
}

function wrapTextLines(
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
        lines[lines.length - 1] = `${lines[lines.length - 1]!.slice(0, -1)}…`;
        return lines;
      }
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Builds rich, structured multi-sheet guide content for ANY book in the 3D bookshop
 * (live Discover bestsellers, curated classics, or local EPUBs) so clicking any book
 * immediately unfolds a tactile multi-page 3D guide booklet!
 */
export function buildGuideBookSheets(book: Library3DBook): GuideBookSheetSpec[] {
  const interiorPages: GuideBookPageContent[] = [];

  // Page 1 (Left of Spread 1): Archival Title & Book Edition Dossier
  const metaRows: Array<{ label: string; value: string }> = [];
  if (book.author) metaRows.push({ label: "作者", value: book.author });
  if (book.publisher) metaRows.push({ label: "出版", value: book.publisher });
  if (book.publishedYear) metaRows.push({ label: "年份", value: book.publishedYear });
  metaRows.push({
    label: "馆藏状态",
    value: book.canOpenInline
      ? `本地全本 (${book.format})`
      : book.zlibBook
        ? `可一键下载全本 (${book.format})`
        : book.format || "馆藏导读",
  });
  if (book.pages > 0) metaRows.push({ label: "篇幅参考", value: `约 ${book.pages} 页` });
  if (book.highlightCount > 0) metaRows.push({ label: "我的划线", value: `${book.highlightCount} 条笔记` });

  interiorPages.push({
    kind: "title-page",
    label: "扉页档案",
    eyebrow: "DIANDIAN READING GUIDE",
    heading: book.title,
    paragraphs: book.subtitle ? [book.subtitle] : [],
    metaRows,
  });

  // Page 2+: Guide Introduction & Authentic Sample Chapters
  const customSamples = (book.samplePages ?? []).filter((p) => p.paragraphs.length > 0);
  const isRichCurated = customSamples.length >= 2 && !customSamples[0]!.heading?.startsWith("导读 · ");

  if (isRichCurated) {
    // Include book blurb guide first, then authentic sample chapters!
    if (book.description?.trim()) {
      interiorPages.push({
        kind: "guide",
        label: "导读介绍",
        eyebrow: "导读介绍 · OVERVIEW",
        heading: `走进《${book.title}》`,
        paragraphs: [
          book.description.trim(),
          `翻往下一页即可直接试读精选章节，也可以随时点击右上角「加入书单」或「问点点」展开深度共读。`,
        ],
      });
    }
    for (let i = 0; i < Math.min(6, customSamples.length); i++) {
      const sp = customSamples[i]!;
      interiorPages.push({
        kind: "guide",
        label: `节选 ${i + 1}`,
        eyebrow: `馆藏试读 · EXCERPT 0${i + 1}`,
        heading: sp.heading || `《${book.title}》试读`,
        paragraphs: sp.paragraphs,
      });
    }
  } else {
    // Rich structured reading guide for live Discover bestsellers & local books
    const introParagraphs: string[] = [];
    if (book.description?.trim()) {
      introParagraphs.push(book.description.trim());
    } else {
      introParagraphs.push(
        `《${book.title}》是点点 3D 书店为你精选上架的真实馆藏书目${book.author ? `，由 ${book.author} 创作` : ""}。`,
      );
    }
    introParagraphs.push(
      book.canOpenInline
        ? "这本书的完整 EPUB 已经在你的本地书房中，看完导读后可直接点右上角「翻开全本阅读」进入沉浸式双页精读。"
        : book.zlibBook
          ? "点右上角「下载并阅读」即可直接把完整版电子书收进本地书房，立即打开正文、做划线批注并联动点点 AI 共读。"
          : "点右上角「获取全本」即可一键检索完整电子书，下载后会自动入藏你的个人书房与 3D 书架。",
    );

    interiorPages.push({
      kind: "guide",
      label: "导读介绍",
      eyebrow: "导读介绍 · READING GUIDE",
      heading: `关于《${book.title}》`,
      paragraphs: introParagraphs,
    });

    interiorPages.push({
      kind: "guide",
      label: "阅读线索",
      eyebrow: "阅读线索 · KEY ANGLES",
      heading: "读前切入与脉络",
      paragraphs: [
        `1. 带着核心问题翻开：试着先留意${book.author ? `${book.author}在` : ""}全书开篇抛出的核心命题与叙事视角，观察作者如何一步步展开论证或人物命运。`,
        "2. 边读边留痕：遇到击中你的段落随时划线写下当下感想，点点会自动汇总到你的「书摘笔记」与每日知识回顾中。",
        `3. 对话式深读：点击右上角「问点点」，可以让 AI 立即为你梳理《${book.title}》的全书章节结构、核心概念与延展书单。`,
      ],
    });

    interiorPages.push({
      kind: "guide",
      label: "共读提示",
      eyebrow: "共读思考 · REFLECTION",
      heading: "推荐共读问题",
      paragraphs: [
        `• 《${book.title}》最想回应的时代背景或人生处境是什么？`,
        "• 书中有哪一个观点或片段，与你过去的经验产生了强烈共鸣或反差？",
        "• 如果要把这本书浓缩成三句话推荐给朋友，你会怎么讲述它的价值？",
      ],
    });
  }

  // Closing CTA interior page (ensuring even count of interior pages before Back Cover!)
  interiorPages.push({
    kind: "cta",
    label: "全本阅读",
    eyebrow: "NEXT STEP · 继续阅读",
    heading: book.canOpenInline ? "完整全本已就绪" : "把这本书收进书房",
    paragraphs: [
      book.canOpenInline
        ? `《${book.title}》的完整正文已在本地馆藏，点击右上角「翻开全本阅读」即可开启沉浸精读与 AI 伴读。`
        : `喜欢《${book.title}》的导读吗？点击右上角「${book.zlibBook ? "下载并阅读" : "获取全本"}」即可获取完整电子书，或先点击「加入书单」留存在书店书单里。`,
    ],
  });

  // Pad to an even number of interior pages so every open spread has balanced left & right pages
  if (interiorPages.length % 2 !== 0) {
    interiorPages.push({
      kind: "guide",
      label: "阅读笔记",
      eyebrow: "NOTES · 留白页",
      heading: "此刻的阅读随想",
      paragraphs: [
        "好书往往从合上导读的那一刻真正开始。",
        `点击右上角「问点点」，与 AI 聊聊你对《${book.title}》的第一印象，或点击下方「封面 / 页码」自由翻阅每一页。`,
      ],
    });
  }

  // Assign crisp interior page numbers (1..N)
  for (let i = 0; i < interiorPages.length; i++) {
    interiorPages[i]!.pageNumber = i + 1;
  }

  // Assemble physical double-sided sheets:
  // Sheet 0: front = Front Cover, back = interior[0] (Left page of Spread 1)
  // Sheet k: front = interior[2k-1] (Right of Spread k), back = interior[2k] (Left of Spread k+1)
  // Last Sheet: front = interior[last], back = Back Cover
  const sheets: GuideBookSheetSpec[] = [];
  const totalSheets = interiorPages.length / 2 + 1;

  for (let s = 0; s < totalSheets; s++) {
    const front: GuideBookPageContent =
      s === 0
        ? { kind: "front-cover", label: "封面" }
        : interiorPages[s * 2 - 1]!;
    const back: GuideBookPageContent =
      s === totalSheets - 1
        ? { kind: "back-cover", label: "封底" }
        : interiorPages[s * 2]!;
    sheets.push({ sheetIndex: s, front, back });
  }

  return sheets;
}

function createStudioCoverTexture(img: HTMLImageElement): THREE.CanvasTexture {
  const W = 768;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(W / Math.max(1, img.naturalWidth), H / Math.max(1, img.naturalHeight));
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);

  // Subtle physical spine crease & edge depth
  const hinge = ctx.createLinearGradient(0, 0, 34, 0);
  hinge.addColorStop(0, "rgba(0,0,0,0.28)");
  hinge.addColorStop(0.45, "rgba(0,0,0,0.06)");
  hinge.addColorStop(0.65, "rgba(255,255,255,0.12)");
  hinge.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, 34, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createStudioPaperPageTexture(
  book: Library3DBook,
  content: GuideBookPageContent,
  side: "front" | "back",
): THREE.CanvasTexture {
  const W = 896;
  const H = 1200;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Warm fine cotton-ivory archival book paper
  const paperBg = ctx.createLinearGradient(0, 0, W, H);
  paperBg.addColorStop(0, "#fbf7ef");
  paperBg.addColorStop(0.55, "#f7f1e5");
  paperBg.addColorStop(1, "#f2eadb");
  ctx.fillStyle = paperBg;
  ctx.fillRect(0, 0, W, H);

  // Subtle paper fiber grain
  ctx.fillStyle = "rgba(126, 98, 66, 0.022)";
  for (let y = 0; y < H; y += 6) {
    ctx.fillRect(0, y, W, 1);
  }

  // Soft realistic spine gutter shading (front = right page -> gutter on LEFT; back = left page -> gutter on RIGHT)
  const isRightPage = side === "front";
  const gutter = isRightPage
    ? ctx.createLinearGradient(0, 0, 108, 0)
    : ctx.createLinearGradient(W, 0, W - 108, 0);
  gutter.addColorStop(0, "rgba(32, 22, 12, 0.24)");
  gutter.addColorStop(0.32, "rgba(32, 22, 12, 0.08)");
  gutter.addColorStop(1, "rgba(32, 22, 12, 0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(isRightPage ? 0 : W - 108, 0, 108, H);

  const padLeft = isRightPage ? 114 : 88;
  const padRight = isRightPage ? 88 : 114;
  const textW = W - padLeft - padRight;

  // Running header
  ctx.fillStyle = "rgba(104, 82, 56, 0.62)";
  ctx.font = '600 20px "Courier New", "Songti SC", Georgia, serif';
  ctx.textAlign = isRightPage ? "right" : "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    isRightPage ? (book.author || book.publisher || "DIANDIAN LIBRARY") : `《${book.title}》`,
    isRightPage ? W - padRight : padLeft,
    78,
    textW,
  );

  // Thin editorial top rule
  ctx.fillStyle = "rgba(164, 128, 82, 0.26)";
  ctx.fillRect(padLeft, 106, textW, 1.5);

  if (content.kind === "title-page") {
    // Elegant archival title & dossier page
    ctx.textAlign = "left";
    ctx.fillStyle = "#9d6e35";
    ctx.font = '700 20px "Courier New", monospace';
    ctx.fillText(content.eyebrow || "DIANDIAN READING GUIDE", padLeft, 200);

    ctx.fillStyle = "#221912";
    const titleChars = Array.from(book.title).length;
    const titleSize = titleChars <= 8 ? 64 : titleChars <= 16 ? 50 : 40;
    ctx.font = `700 ${titleSize}px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif`;
    const titleLines = wrapTextLines(ctx, book.title, textW, 3);
    let y = 278;
    for (const line of titleLines) {
      ctx.fillText(line, padLeft, y);
      y += titleSize * 1.32;
    }

    if (book.subtitle) {
      ctx.fillStyle = "rgba(74, 56, 38, 0.78)";
      ctx.font = 'italic 26px "Songti SC", Georgia, serif';
      const subLines = wrapTextLines(ctx, book.subtitle, textW, 2);
      for (const sl of subLines) {
        ctx.fillText(sl, padLeft, y + 6);
        y += 38;
      }
    }

    // Gold ornament line
    y += 28;
    ctx.fillStyle = "#b98948";
    ctx.fillRect(padLeft, y, 96, 3);
    y += 62;

    // Edition Dossier Table
    const rows = content.metaRows ?? [];
    for (const row of rows) {
      ctx.fillStyle = "rgba(126, 98, 66, 0.78)";
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(row.label, padLeft, y);

      ctx.fillStyle = "#2b2017";
      ctx.font = '500 24px "Songti SC", "PingFang SC", serif';
      ctx.fillText(row.value, padLeft + 140, y, textW - 140);

      ctx.fillStyle = "rgba(164, 128, 82, 0.16)";
      ctx.fillRect(padLeft, y + 26, textW, 1);
      y += 60;
    }

    // Bottom quiet reading colophon
    ctx.fillStyle = "rgba(116, 90, 62, 0.65)";
    ctx.font = '400 20px "Songti SC", "PingFang SC", serif';
    ctx.fillText("点点 3D 书店 · 沉浸式翻页导读本", padLeft, H - 156);
  } else if (content.kind === "cta") {
    ctx.textAlign = "center";
    const cx = W * 0.5;

    ctx.fillStyle = "#b8843e";
    ctx.font = '600 44px "Songti SC", Georgia, serif';
    ctx.fillText("✦", cx, 330);

    ctx.fillStyle = "#9d6e35";
    ctx.font = '700 20px "Courier New", monospace';
    ctx.fillText(content.eyebrow || "CONTINUE READING", cx, 404);

    ctx.fillStyle = "#231a12";
    ctx.font = '700 44px "Songti SC", "STSong", Georgia, serif';
    ctx.fillText(content.heading || "继续深度阅读", cx, 480, textW);

    ctx.fillStyle = "#b98948";
    ctx.fillRect(cx - 48, 528, 96, 3);

    ctx.fillStyle = "#3d3023";
    ctx.font = '400 28px "Songti SC", "PingFang SC", serif';
    let y = 602;
    for (const para of content.paragraphs ?? []) {
      const lines = wrapTextLines(ctx, para, textW - 40, 6);
      for (const line of lines) {
        ctx.fillText(line, cx, y);
        y += 48;
      }
      y += 20;
    }

    // Framed editorial badge hint
    ctx.strokeStyle = "rgba(184, 132, 62, 0.48)";
    ctx.lineWidth = 2;
    ctx.strokeRect(padLeft + 44, H - 290, textW - 88, 92);
    ctx.fillStyle = "#7a5425";
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText("右上角可一键下载/翻开全本或向点点 AI 提问", cx, H - 244, textW - 110);
  } else {
    // Rich Editorial Guide / Sample Chapter Page
    ctx.textAlign = "left";
    let y = 186;

    if (content.eyebrow) {
      ctx.fillStyle = "#9d6e35";
      ctx.font = '700 19px "Courier New", "PingFang SC", monospace';
      ctx.fillText(content.eyebrow, padLeft, y);
      y += 58;
    }

    if (content.heading) {
      ctx.fillStyle = "#201710";
      ctx.font = '700 40px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
      const hLines = wrapTextLines(ctx, content.heading, textW, 2);
      for (const hl of hLines) {
        ctx.fillText(hl, padLeft, y);
        y += 54;
      }
      ctx.fillStyle = "#b98948";
      ctx.fillRect(padLeft, y - 10, 76, 3);
      y += 42;
    }

    ctx.fillStyle = "#2f241a";
    ctx.font = '400 28px "Songti SC", "STSong", "PingFang SC", serif';
    for (const para of content.paragraphs ?? []) {
      const prefix = /^[•\d]/.test(para.trim()) ? "" : "　　";
      const lines = wrapTextLines(ctx, `${prefix}${para}`, textW, 12);
      for (const line of lines) {
        if (y > H - 150) break;
        ctx.fillText(line, padLeft, y);
        y += 49;
      }
      y += 22;
      if (y > H - 150) break;
    }
  }

  // Running footer page number
  ctx.fillStyle = "rgba(104, 82, 56, 0.62)";
  ctx.font = '500 21px "Courier New", monospace';
  ctx.textAlign = "center";
  ctx.fillText(content.pageNumber ? `— ${content.pageNumber} —` : "✦", W * 0.5, H - 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

interface PageRuntime {
  sheet: GuideBookSheetSpec;
  group: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  bones: THREE.Bone[];
  frontMat: THREE.MeshStandardMaterial;
  backMat: THREE.MeshStandardMaterial;
  turnedAt: number;
  lastOpened: boolean;
}

/**
 * Studio-grade 3D Skinned-Mesh Curving Page-Flip Book Engine (inspired by threejs-book.vercel.app):
 * - Multi-bone skeletal curved page bending with realistic S-curve turns, curved spine gutter,
 *   and organic wavy bottom contour over a dark studio gradient with a soft floor shadow
 * - Smooth staggered cascade when jumping across multiple spreads via the floating bottom pills
 * - Direct click on right/left pages flips forward/backward; smooth drag orbits 360° around the book!
 */
export class ThreeBookFlipEngine {
  private readonly container: HTMLElement;
  private readonly book: Library3DBook;
  private readonly sheets: readonly GuideBookSheetSpec[];
  private readonly callbacks: ThreeBookFlipCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly foley = new BookFoleyAudio();

  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly bookPivot = new THREE.Group();
  private readonly pagesGroup = new THREE.Group();
  private readonly pages: PageRuntime[] = [];
  private readonly pickMeshes: THREE.Object3D[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  private targetPage = 0;
  private delayedPage = 0;
  private cascadeTimer: number | null = null;
  private autoOpenTimer: number | null = null;

  // Smooth studio OrbitControls state (spherical around book center)
  private orbitTheta = 0.04;
  private targetOrbitTheta = 0.04;
  private orbitPhi = 1.48;
  private targetOrbitPhi = 1.48;
  private orbitRadius = 3.55;
  private targetOrbitRadius = 3.55;

  private isDragging = false;
  private dragMoved = 0;
  private lastPointer = { x: 0, y: 0 };

  private rafId = 0;
  private disposed = false;
  private lastFrameTime = performance.now();
  private elapsed = 0;
  private lastW = 0;
  private lastH = 0;
  private lastDpr = 1;
  private needsResize = false;
  private readonly ro: ResizeObserver;

  constructor(
    container: HTMLElement,
    book: Library3DBook,
    sheets: readonly GuideBookSheetSpec[],
    callbacks: ThreeBookFlipCallbacks = {},
    initialAutoOpenToPage = 1,
  ) {
    this.container = container;
    this.book = book;
    this.sheets = sheets;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.1, 40);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "threebook-canvas";
    this.container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.56;
    roomEnv.dispose();
    pmrem.dispose();

    // Soft gallery studio lighting + crisp floor contact shadow matching threejs-book.vercel.app
    const hemi = new THREE.HemisphereLight("#ffffff", "#3a3530", 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight("#fffbf2", 1.75);
    keyLight.position.set(2.2, 4.6, 3.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -3.2;
    keyLight.shadow.camera.right = 3.2;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -3.2;
    keyLight.shadow.bias = -0.0003;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#d6e4ff", 0.52);
    rimLight.position.set(-3.2, 2.2, -2.5);
    this.scene.add(rimLight);

    // Delicate floating contact shadow over the blurred sunlit 3D library background
    const shadowFloorGeo = new THREE.PlaneGeometry(14, 14);
    shadowFloorGeo.rotateX(-Math.PI / 2);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.16 });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.position.y = -1.16;
    shadowFloor.receiveShadow = true;
    this.scene.add(shadowFloor);
    this.disposables.push(shadowFloorGeo, shadowFloorMat);

    // Slight studio tilt for sculptural depth (book sits gracefully above the floor shadow)
    this.bookPivot.position.set(0, 0.1, 0);
    this.bookPivot.rotation.set(0.06, 0, 0);
    this.pagesGroup.position.x = -PAGE_WIDTH * 0.5;
    this.bookPivot.add(this.pagesGroup);
    this.scene.add(this.bookPivot);

    this.buildSkinnedPages();
    void this.hydrateRealFrontCover();

    this.bindEvents();
    this.applyOrbitCameraImmediate();
    this.syncSize();
    this.renderer.render(this.scene, this.camera);
    // Defer canvas resize to tick() right before render() to eliminate live-resize flashing
    this.ro = new ResizeObserver(() => {
      this.needsResize = true;
    });
    this.ro.observe(this.container);

    this.rafId = window.requestAnimationFrame(this.tick);

    // Gracefully open from Cover straight into Page 1 (导读介绍) right after appearing!
    if (initialAutoOpenToPage > 0 && initialAutoOpenToPage <= this.sheets.length) {
      this.autoOpenTimer = window.setTimeout(() => {
        if (!this.disposed) {
          this.goToPage(initialAutoOpenToPage);
        }
      }, 280);
    }
  }

  public setMuted(muted: boolean): void {
    this.foley.setMuted(muted);
  }

  public getTotalPages(): number {
    return this.sheets.length;
  }

  public goToPage(nextPage: number): void {
    const clamped = Math.max(0, Math.min(this.sheets.length, nextPage));
    if (clamped === this.targetPage) return;
    this.targetPage = clamped;
    this.callbacks.onPageChange?.(this.targetPage, this.sheets.length);
    this.scheduleCascadeStep();
  }

  private scheduleCascadeStep(): void {
    if (this.cascadeTimer !== null) {
      window.clearTimeout(this.cascadeTimer);
      this.cascadeTimer = null;
    }
    if (this.delayedPage === this.targetPage) return;

    const step = () => {
      if (this.disposed || this.delayedPage === this.targetPage) return;
      this.delayedPage += this.targetPage > this.delayedPage ? 1 : -1;
      this.foley.playPageTurn();
      if (this.delayedPage !== this.targetPage) {
        const delayMs = Math.abs(this.targetPage - this.delayedPage) > 2 ? 75 : 150;
        this.cascadeTimer = window.setTimeout(step, delayMs);
      }
    };

    step();
  }

  private createSkinnedPageGeometry(): THREE.BoxGeometry {
    const geo = new THREE.BoxGeometry(PAGE_WIDTH, PAGE_HEIGHT, PAGE_DEPTH, PAGE_SEGMENTS, 2);
    geo.translate(PAGE_WIDTH * 0.5, 0, 0);

    const pos = geo.attributes.position!;
    const v = new THREE.Vector3();
    const skinIndices: number[] = [];
    const skinWeights: number[] = [];

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const x = Math.max(0, v.x);
      const skinIndex = Math.min(PAGE_SEGMENTS, Math.floor(x / SEGMENT_WIDTH));
      const skinWeight = (x % SEGMENT_WIDTH) / SEGMENT_WIDTH;
      const nextIndex = Math.min(PAGE_SEGMENTS, skinIndex + 1);
      skinIndices.push(skinIndex, nextIndex, 0, 0);
      skinWeights.push(1 - skinWeight, skinWeight, 0, 0);
    }

    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
    return geo;
  }

  private buildSkinnedPages(): void {
    const sharedGeo = this.createSkinnedPageGeometry();
    this.disposables.push(sharedGeo);

    const edgeWhiteMat = new THREE.MeshStandardMaterial({ color: "#eee8dc", roughness: 0.88, metalness: 0 });
    const palette = getBookBasePalette(this.book);
    const spineEdgeMat = new THREE.MeshStandardMaterial({ color: palette.spine, roughness: 0.65, metalness: 0.04 });
    this.disposables.push(edgeWhiteMat, spineEdgeMat);

    const { colorMap: editorialFrontTex, foilMaskMap } = createEditorialFrontCoverMaps(this.book, palette);
    const backCoverTex = createBookBackCoverTexture(this.book, palette);
    this.disposables.push(editorialFrontTex, foilMaskMap, backCoverTex);

    for (let idx = 0; idx < this.sheets.length; idx++) {
      const sheet = this.sheets[idx]!;
      const isFrontCover = sheet.front.kind === "front-cover";
      const isBackCover = sheet.back.kind === "back-cover";

      const frontTex = isFrontCover
        ? editorialFrontTex
        : createStudioPaperPageTexture(this.book, sheet.front, "front");
      const backTex = isBackCover
        ? backCoverTex
        : createStudioPaperPageTexture(this.book, sheet.back, "back");

      if (!isFrontCover) this.disposables.push(frontTex);
      if (!isBackCover) this.disposables.push(backTex);

      const frontMat = new THREE.MeshStandardMaterial({
        map: frontTex,
        roughness: isFrontCover ? 0.36 : 0.78,
        metalness: isFrontCover ? 0.06 : 0,
      });
      const backMat = new THREE.MeshStandardMaterial({
        map: backTex,
        roughness: isBackCover ? 0.4 : 0.78,
        metalness: isBackCover ? 0.06 : 0,
      });
      this.disposables.push(frontMat, backMat);

      const materials = [
        edgeWhiteMat,
        isFrontCover || isBackCover ? spineEdgeMat : edgeWhiteMat,
        edgeWhiteMat,
        edgeWhiteMat,
        frontMat,
        backMat,
      ];

      // Build sequential horizontal bone chain along +X
      const bones: THREE.Bone[] = [];
      for (let b = 0; b <= PAGE_SEGMENTS; b++) {
        const bone = new THREE.Bone();
        bone.position.x = b === 0 ? 0 : SEGMENT_WIDTH;
        if (b > 0) bones[b - 1]!.add(bone);
        bones.push(bone);
      }

      const skeleton = new THREE.Skeleton(bones);
      const skinnedMesh = new THREE.SkinnedMesh(sharedGeo, materials);
      skinnedMesh.castShadow = true;
      skinnedMesh.receiveShadow = false;
      skinnedMesh.frustumCulled = false;
      skinnedMesh.add(bones[0]!);
      skinnedMesh.bind(skeleton);
      skinnedMesh.userData.sheetIndex = idx;

      const group = new THREE.Group();
      group.position.z = -idx * PAGE_DEPTH;
      group.add(skinnedMesh);

      this.pagesGroup.add(group);
      this.pickMeshes.push(skinnedMesh);
      this.pages.push({
        sheet,
        group,
        skinnedMesh,
        bones,
        frontMat,
        backMat,
        turnedAt: 0,
        lastOpened: false,
      });
    }
  }

  private async hydrateRealFrontCover(): Promise<void> {
    let dataUrl: string | null = null;
    try {
      if (this.book.file && window.diandian?.router?.getDownloadedBookCover) {
        dataUrl = await window.diandian.router.getDownloadedBookCover(this.book.file.filePath);
      }
      if (!dataUrl && this.book.remoteCoverUrl && window.diandian?.library?.getCoverByUrl) {
        dataUrl = await window.diandian.library.getCoverByUrl(this.book.remoteCoverUrl);
      }
      if (!dataUrl && this.book.bookRecord?.id && this.book.bookRecord.coverUrl && window.diandian?.library?.getBookCover) {
        dataUrl = await window.diandian.library.getBookCover(this.book.bookRecord.id);
      }
    } catch {
      dataUrl = null;
    }
    if (!dataUrl || this.disposed) return;

    try {
      const img = await loadImageElement(dataUrl);
      if (this.disposed) return;

      const coverPage = this.pages[0];
      const backPage = this.pages[this.pages.length - 1];
      if (coverPage) {
        const realCoverTex = createStudioCoverTexture(img);
        this.disposables.push(realCoverTex);
        coverPage.frontMat.map = realCoverTex;
        coverPage.frontMat.needsUpdate = true;
      }
      if (backPage && backPage.sheet.back.kind === "back-cover") {
        const matchedPalette = extractPaletteFromCoverImage(img, getBookBasePalette(this.book));
        const realBackTex = createBookBackCoverTexture(this.book, matchedPalette);
        this.disposables.push(realBackTex);
        backPage.backMat.map = realBackTex;
        backPage.backMat.needsUpdate = true;
      }
    } catch {
      // Keep crisp editorial cover
    }
  }

  private applyOrbitCameraImmediate(): void {
    const sinPhi = Math.sin(this.orbitPhi);
    this.camera.position.set(
      this.orbitRadius * sinPhi * Math.sin(this.orbitTheta),
      this.orbitRadius * Math.cos(this.orbitPhi) + 0.08,
      this.orbitRadius * sinPhi * Math.cos(this.orbitTheta),
    );
    this.camera.lookAt(0, 0.04, 0);
  }

  private syncSize(): void {
    this.needsResize = false;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w <= 0 || h <= 0 || (w === this.lastW && h === this.lastH && dpr === this.lastDpr)) return;
    this.lastW = w;
    this.lastH = h;
    this.lastDpr = dpr;
    this.camera.aspect = w / h;
    // Automatically keep full open two-page spread comfortably framed on narrower viewports!
    const idealRadius = w / h < 1.25 ? 4.4 : 3.55;
    this.targetOrbitRadius = Math.max(this.targetOrbitRadius, idealRadius - 0.5);
    if (this.elapsed < 0.1) {
      this.orbitRadius = idealRadius;
      this.targetOrbitRadius = idealRadius;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
  }

  private readonly onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = 0;
    this.lastPointer = { x: ev.clientX, y: ev.clientY };
    this.renderer.domElement.style.cursor = "grabbing";
    this.renderer.domElement.setPointerCapture(ev.pointerId);
  };

  private readonly onPointerMove = (ev: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = ev.clientX - this.lastPointer.x;
    const dy = ev.clientY - this.lastPointer.y;
    this.lastPointer = { x: ev.clientX, y: ev.clientY };
    this.dragMoved += Math.hypot(dx, dy);

    this.targetOrbitTheta = Math.max(-1.25, Math.min(1.25, this.targetOrbitTheta - dx * 0.0052));
    this.targetOrbitPhi = Math.max(0.75, Math.min(2.05, this.targetOrbitPhi - dy * 0.0044));
  };

  private readonly onPointerUp = (ev: PointerEvent) => {
    if (!this.isDragging) return;
    this.isDragging = false;
    try {
      this.renderer.domElement.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore already released capture
    }
    this.renderer.domElement.style.cursor = "grab";

    // Single click directly on a 3D page turns forward (right page) or backward (left page)!
    if (this.dragMoved < 6) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
      if (hits.length > 0) {
        const hitSheet = hits[0]!.object.userData.sheetIndex as number | undefined;
        if (typeof hitSheet === "number") {
          const isAlreadyOpened = this.delayedPage > hitSheet;
          this.goToPage(isAlreadyOpened ? hitSheet : hitSheet + 1);
          return;
        }
      }
      // Fallback: clicking right/left side of screen flips cleanly
      if (this.pointerNdc.x > 0.08) this.goToPage(this.targetPage + 1);
      else if (this.pointerNdc.x < -0.08) this.goToPage(this.targetPage - 1);
    }
  };

  private readonly onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    this.targetOrbitRadius = Math.max(2.35, Math.min(5.2, this.targetOrbitRadius + ev.deltaY * 0.0022));
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerUp);
    el.addEventListener("wheel", this.onWheel, { passive: false });
  }

  private unbindEvents(): void {
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onPointerDown);
    el.removeEventListener("pointermove", this.onPointerMove);
    el.removeEventListener("pointerup", this.onPointerUp);
    el.removeEventListener("pointercancel", this.onPointerUp);
    el.removeEventListener("wheel", this.onWheel);
  }

  private readonly tick = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.tick);

    const curDpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.needsResize || curDpr !== this.lastDpr) {
      this.syncSize();
    }

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.elapsed += dt;

    // 1. Smooth studio camera orbiting & gentle floating breath
    const camDamp = 1 - Math.exp(-8 * dt);
    this.orbitTheta = THREE.MathUtils.lerp(this.orbitTheta, this.targetOrbitTheta, camDamp);
    this.orbitPhi = THREE.MathUtils.lerp(this.orbitPhi, this.targetOrbitPhi, camDamp);
    this.orbitRadius = THREE.MathUtils.lerp(this.orbitRadius, this.targetOrbitRadius, camDamp);
    this.applyOrbitCameraImmediate();

    // Subtle <Float>-style studio levitation
    this.bookPivot.position.y = 0.09 + Math.sin(this.elapsed * 1.15) * 0.022;
    this.bookPivot.rotation.z = Math.sin(this.elapsed * 0.72) * 0.012;

    // Center closed cover (-W/2), open spread (0), or closed back cover (+W/2) cleanly!
    const bookClosed = this.delayedPage === 0 || this.delayedPage === this.sheets.length;
    const targetShiftX =
      this.delayedPage === 0
        ? -PAGE_WIDTH * 0.5
        : this.delayedPage === this.sheets.length
          ? PAGE_WIDTH * 0.5
          : 0;
    this.pagesGroup.position.x = THREE.MathUtils.lerp(
      this.pagesGroup.position.x,
      targetShiftX,
      1 - Math.exp(-6.5 * dt),
    );

    // 2. Symmetric double-arch open-book bone curvature + silky S-wave page-turn physics!
    const rotDamp = 1 - Math.exp(-9.5 * dt * (1 / EASING_FACTOR) * 0.55);
    const foldDamp = 1 - Math.exp(-9.5 * dt * (1 / EASING_FACTOR_FOLD) * 0.35);

    for (let i = 0; i < this.pages.length; i++) {
      const p = this.pages[i]!;
      const opened = this.delayedPage > i;

      if (p.lastOpened !== opened) {
        p.turnedAt = now;
        p.lastOpened = opened;
      }

      const rawTurn = Math.min(460, now - p.turnedAt) / 460;
      const turningTime = Math.sin(rawTurn * Math.PI);

      // Clean Z-stacking so active turning sheet glides cleanly above both open stacks with ZERO Z-fighting
      const stackRank = opened ? Math.max(0, this.delayedPage - 1 - i) : Math.max(0, i - this.delayedPage);
      const targetZ = -stackRank * PAGE_DEPTH + turningTime * 0.008;
      p.group.position.z = THREE.MathUtils.lerp(p.group.position.z, targetZ, 1 - Math.exp(-12 * dt));

      const bones = p.bones;
      // Mirror sign: Right page (+1) arches forward from spine then curves gently back; Left page (-1) mirrors it!
      const sideSign = opened ? -1 : 1;
      const fanRad = THREE.MathUtils.degToRad(stackRank * 0.72);

      for (let b = 0; b < bones.length; b++) {
        const bone = bones[b]!;
        let rotAngle = 0;
        let foldAngle = 0;

        if (bookClosed) {
          rotAngle = b === 0 ? (opened ? -Math.PI : 0) : 0;
        } else if (b === 0) {
          // Root bone emerges gently forward (+Z) out of the bound center spine gutter!
          rotAngle = opened
            ? -Math.PI + 0.36 - fanRad
            : -0.36 + fanRad;
        } else {
          // Symmetric double-arch & graceful S-wave bottom contour matching threejs-book.vercel.app
          let restCurve = 0;
          if (b <= 10) restCurve = 0.046;
          else if (b <= 22) restCurve = 0.007;
          else restCurve = -0.025;

          const turnWave =
            Math.sin((b * Math.PI) / bones.length) *
            turningTime *
            0.095 *
            (opened ? 1 : -1);

          rotAngle = sideSign * restCurve + turnWave;

          if (b > 7) {
            foldAngle =
              THREE.MathUtils.degToRad(opened ? -2.4 : 2.4) *
              Math.sin(((b - 7) * Math.PI) / (bones.length - 7)) *
              (0.18 + turningTime * 0.82);
          }
        }

        bone.rotation.y = THREE.MathUtils.lerp(bone.rotation.y, rotAngle, rotDamp);
        bone.rotation.x = THREE.MathUtils.lerp(bone.rotation.x, foldAngle, foldDamp);
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    if (this.cascadeTimer !== null) window.clearTimeout(this.cascadeTimer);
    if (this.autoOpenTimer !== null) window.clearTimeout(this.autoOpenTimer);
    this.ro.disconnect();
    this.unbindEvents();
    this.foley.dispose();
    this.envRT.dispose();
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed objects
      }
    }
    this.disposables.length = 0;
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
