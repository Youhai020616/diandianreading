import type { FlashArchiveSearchItem, FlashCuratedCatalogItem } from "../../src/types/desktop/flash";

const FLASH_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ARCHIVE_ID_RE = /^[A-Za-z0-9._-]{2,120}$/;

/**
 * Curated playable Flash classics:
 * - Official Ruffle author-authorized demo games/animations (ruffle.rs/demo/swfs/*)
 * - Verified lightweight Internet Archive public Flash library classics
 * Fetched on-demand & cached locally in userData (zero copyrighted SWFs bundled in repo).
 */
export const CURATED_FLASH_CATALOG: ReadonlyArray<FlashCuratedCatalogItem> = [
  {
    id: "curated:gold-miner",
    title: "黄金矿工 · Gold Miner",
    subtitle: "经典抓金块休闲神作 · 方向键 ↓ 出钩",
    category: "休闲",
    sizeLabel: "299 KB",
    kind: "archive",
    archiveId: "gold01_202103_flash",
    swfUrl: "https://archive.org/download/gold01_202103_flash/gold01.swf",
  },
  {
    id: "curated:super-mario-flash-2",
    title: "超级玛丽 2 · Super Mario Flash 2",
    subtitle: "高人气经典横版闯关 · 方向键 + 空格",
    category: "动作",
    sizeLabel: "3.7 MB",
    kind: "archive",
    archiveId: "super-mario-flash-2",
    swfUrl: "https://archive.org/download/super-mario-flash-2/super-mario-flash-2.swf",
  },
  {
    id: "curated:bloons-td-3",
    title: "气球塔防 3 · Bloons TD 3",
    subtitle: "殿堂级策略塔防经典 · 纯鼠标爽玩",
    category: "塔防",
    sizeLabel: "1.3 MB",
    kind: "archive",
    archiveId: "bloons-tower-defense-3_202201",
    swfUrl: "https://archive.org/download/bloons-tower-defense-3_202201/Bloons_Tower_Defense_3.swf",
  },
  {
    id: "curated:fancy-pants-1",
    title: "花裤衩大冒险 · Fancy Pants 1",
    subtitle: "丝滑手绘火柴人跑酷 · 方向键 + S 跳跃",
    category: "动作",
    sizeLabel: "2.3 MB",
    kind: "archive",
    archiveId: "FPA-1",
    swfUrl: "https://archive.org/download/FPA-1/fancy-pants-adventur-301.swf",
  },
  {
    id: "curated:bubble-shooter",
    title: "泡泡龙 · Bubble Shooter",
    subtitle: "经典彩色泡泡消除 · 纯鼠标轻松解压",
    category: "益智",
    sizeLabel: "145 KB",
    kind: "archive",
    archiveId: "bubble-shooter_swf",
    swfUrl: "https://archive.org/download/bubble-shooter_swf/bubble-shooter.swf",
  },
  {
    id: "curated:tetris",
    title: "俄罗斯方块 · Tetris",
    subtitle: "永恒经典方块消除 · 方向键移动与旋转",
    category: "益智",
    sizeLabel: "455 KB",
    kind: "archive",
    archiveId: "tetris_20201126",
    swfUrl: "https://archive.org/download/tetris_20201126/Tetris.swf",
  },
  {
    id: "curated:pacman",
    title: "吃豆人 · Pac-Man",
    subtitle: "街机迷宫经典 · 39KB 秒开",
    category: "街机",
    sizeLabel: "39 KB",
    kind: "archive",
    archiveId: "pacman_flash_202011",
    swfUrl: "https://archive.org/download/pacman_flash_202011/pacman.swf",
  },
  {
    id: "curated:flyguy",
    title: "飞天小子 · FlyGuy",
    subtitle: "Ruffle 官方推荐 · 极度治愈的自由飞行",
    category: "休闲",
    sizeLabel: "595 KB",
    kind: "direct",
    swfUrl: "https://ruffle.rs/demo/swfs/flyguy.swf",
  },
  {
    id: "curated:age-of-war",
    title: "战争进化史 · Age of War",
    subtitle: "石器时代到未来机甲对推 · 童年神作",
    category: "塔防",
    sizeLabel: "3.5 MB",
    kind: "archive",
    archiveId: "flash_age_of_war",
    swfUrl: "https://archive.org/download/flash_age_of_war/age_of_war.swf",
  },
  {
    id: "curated:learn-to-fly-2",
    title: "企鹅学飞 2 · Learn to Fly 2",
    subtitle: "升级滑翔翼冲破冰山 · 超上头养成",
    category: "休闲",
    sizeLabel: "5.1 MB",
    kind: "archive",
    archiveId: "learn_to_fly_2",
    swfUrl: "https://archive.org/download/learn_to_fly_2/secure_Learn2Fly.swf",
  },
  {
    id: "curated:billiards",
    title: "台球大师 · Billiards",
    subtitle: "经典俯视桌球 · 鼠标拉杆瞄准击球",
    category: "休闲",
    sizeLabel: "215 KB",
    kind: "archive",
    archiveId: "axifer_billiards",
    swfUrl: "https://archive.org/download/axifer_billiards/axifer_billiards.swf",
  },
  {
    id: "curated:stick-rpg",
    title: "火柴人人生 · Stick RPG",
    subtitle: "经典开放街区火柴人养成 RPG",
    category: "动作",
    sizeLabel: "1.2 MB",
    kind: "archive",
    archiveId: "stick-rpg-complete",
    swfUrl: "https://archive.org/download/stick-rpg-complete/Stick-RPG-Complete.swf",
  },
  {
    id: "curated:alien-hominid",
    title: "外星原人 · Alien Hominid",
    subtitle: "Newgrounds 殿堂级横版射击 · Ruffle 官方",
    category: "射击",
    sizeLabel: "2.0 MB",
    kind: "direct",
    swfUrl: "https://ruffle.rs/demo/swfs/alien_hominid.swf",
  },
  {
    id: "curated:marvin-spectrum",
    title: "色彩特工 · Marvin Spectrum",
    subtitle: "经典颜色切换平台解谜 · Ruffle 官方",
    category: "益智",
    sizeLabel: "1.4 MB",
    kind: "direct",
    swfUrl: "https://ruffle.rs/demo/swfs/marvin_spectrum.swf",
  },
  {
    id: "curated:wasted-sky",
    title: "废土苍穹 · Wasted Sky",
    subtitle: "复古高难度空战射击 · Ruffle 官方",
    category: "射击",
    sizeLabel: "741 KB",
    kind: "direct",
    swfUrl: "https://ruffle.rs/demo/swfs/wasted_sky.swf",
  },
  {
    id: "curated:bitey",
    title: "森林疾跑者 · Bitey",
    subtitle: "Flash 黄金时代手绘动画代表作 · Ruffle 官方",
    category: "动画",
    sizeLabel: "3.3 MB",
    kind: "direct",
    swfUrl: "https://ruffle.rs/demo/swfs/bitey1.swf",
  },
];

const CN_TO_EN_FLASH_ALIASES: ReadonlyArray<readonly [RegExp, string]> = [
  [/黄金矿工|挖金子/, "gold miner"],
  [/俄罗斯方块/, "tetris"],
  [/吃豆人/, "pacman"],
  [/贪吃蛇/, "snake"],
  [/超级玛丽|马里奥/, "mario"],
  [/植物大战僵尸/, "plants vs zombies"],
  [/合金弹头/, "metal slug"],
  [/拳皇/, "king of fighters"],
  [/泡泡龙|泡泡堂/, "bubble"],
  [/火柴人/, "stickman"],
  [/打砖块/, "breakout"],
  [/塔防|保卫萝卜/, "tower defense"],
  [/气球塔防/, "bloons"],
  [/连连看|麻将/, "mahjong"],
  [/扫雷/, "minesweeper"],
  [/赛车|飞车/, "racing"],
  [/跑酷/, "parkour"],
  [/台球|桌球/, "billiards"],
  [/坦克/, "tank"],
  [/象棋|国际象棋/, "chess"],
  [/滑雪/, "ski"],
];

type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export function normalizeArchiveSearchQuery(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  for (const [re, en] of CN_TO_EN_FLASH_ALIASES) {
    if (re.test(trimmed)) return en;
  }
  return trimmed.replace(/["'()\\:]/g, " ").replace(/\s+/g, " ").trim();
}

export function pickPrimaryArchiveSwfFile(
  files: ReadonlyArray<{ name?: string; size?: string | number; format?: string }>,
): { name: string; sizeBytes?: number } | null {
  const swfs = files
    .filter((f) => typeof f.name === "string" && /\.swf$/i.test(f.name))
    .map((f) => ({
      name: f.name!,
      sizeBytes: f.size !== undefined ? Number(f.size) : undefined,
      isRoot: !f.name!.includes("/"),
      looksLikePreloader: /preloader|loader/i.test(f.name!),
    }))
    .filter((f) => f.sizeBytes === undefined || !Number.isFinite(f.sizeBytes) || f.sizeBytes <= 60 * 1024 * 1024);

  if (swfs.length === 0) return null;

  swfs.sort((a, b) => {
    if (a.isRoot !== b.isRoot) return a.isRoot ? -1 : 1;
    if (a.looksLikePreloader !== b.looksLikePreloader) return a.looksLikePreloader ? 1 : -1;
    return (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0);
  });

  const best = swfs[0]!;
  return {
    name: best.name,
    sizeBytes: Number.isFinite(best.sizeBytes) ? best.sizeBytes : undefined,
  };
}

export class FlashCatalogClient {
  private readonly fetchFn: FetchLike;

  constructor(fetchImpl?: FetchLike) {
    this.fetchFn = fetchImpl ?? (globalThis.fetch.bind(globalThis) as unknown as FetchLike);
  }

  private async fetchJson<T>(url: string, externalSignal?: AbortSignal): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }
    try {
      const res = await this.fetchFn(url, {
        method: "GET",
        headers: {
          "User-Agent": FLASH_UA,
          Accept: "application/json",
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Internet Archive 返回 HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }
  }

  async searchArchiveGames(rawQuery: string): Promise<FlashArchiveSearchItem[]> {
    const clean = normalizeArchiveSearchQuery(rawQuery);
    if (!clean) return [];

    const tokens = clean.split(/\s+/).filter(Boolean).slice(0, 6);
    const titleExpr = tokens.map((t) => `"${t}"`).join(" AND ");
    const lucene = `collection:(softwarelibrary_flash_games OR softwarelibrary_flash) AND (${titleExpr})`;
    const params = new URLSearchParams();
    params.set("q", lucene);
    params.append("fl[]", "identifier");
    params.append("fl[]", "title");
    params.append("fl[]", "creator");
    params.append("fl[]", "downloads");
    params.append("fl[]", "item_size");
    params.append("sort[]", "downloads desc");
    params.set("rows", "28");
    params.set("page", "1");
    params.set("output", "json");

    const data = await this.fetchJson<{
      response?: {
        docs?: Array<{
          identifier?: string;
          title?: string | string[];
          creator?: string | string[];
          downloads?: number;
          item_size?: number;
        }>;
      };
    }>(`https://archive.org/advancedsearch.php?${params.toString()}`);

    const out: FlashArchiveSearchItem[] = [];
    const seen = new Set<string>();
    for (const doc of data.response?.docs ?? []) {
      const identifier = typeof doc.identifier === "string" ? doc.identifier.trim() : "";
      if (!identifier || !ARCHIVE_ID_RE.test(identifier) || seen.has(identifier)) continue;
      const sizeBytes =
        typeof doc.item_size === "number" && Number.isFinite(doc.item_size) && doc.item_size > 0
          ? doc.item_size
          : undefined;
      // Filter out unplayable giant bundles (> 55 MB) that exceed our cache cap or freeze WASM
      if (sizeBytes !== undefined && sizeBytes > 55 * 1024 * 1024) continue;
      seen.add(identifier);
      const rawTitle = Array.isArray(doc.title) ? doc.title[0] : doc.title;
      const rawCreator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
      out.push({
        identifier,
        title: String(rawTitle || identifier).trim(),
        creator: rawCreator ? String(rawCreator).trim() : undefined,
        downloads: typeof doc.downloads === "number" ? doc.downloads : undefined,
        sizeBytes,
      });
    }

    // Prioritize fast-loading classics (<= 12 MB) before slow mega-archives while preserving popularity
    const FAST_LIMIT = 12 * 1024 * 1024;
    out.sort((a, b) => {
      const aHeavy = (a.sizeBytes ?? 0) > FAST_LIMIT;
      const bHeavy = (b.sizeBytes ?? 0) > FAST_LIMIT;
      if (aHeavy !== bHeavy) return aHeavy ? 1 : -1;
      return (b.downloads ?? 0) - (a.downloads ?? 0);
    });

    return out.slice(0, 20);
  }

  async resolveArchiveSwfUrl(
    identifier: string,
    signal?: AbortSignal,
  ): Promise<{ swfUrl: string; title: string }> {
    const cleanId = identifier.trim();
    if (!ARCHIVE_ID_RE.test(cleanId)) {
      throw new Error("无效的 Internet Archive 游戏标识");
    }
    const meta = await this.fetchJson<{
      metadata?: { title?: string | string[] };
      files?: Array<{ name?: string; size?: string | number; format?: string }>;
    }>(`https://archive.org/metadata/${encodeURIComponent(cleanId)}`, signal);

    const picked = pickPrimaryArchiveSwfFile(meta.files ?? []);
    if (!picked) {
      throw new Error("该条目下未找到可直接游玩的 .swf 文件");
    }

    const encodedPath = picked.name
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/");
    const rawTitle = Array.isArray(meta.metadata?.title) ? meta.metadata?.title[0] : meta.metadata?.title;
    return {
      swfUrl: `https://archive.org/download/${encodeURIComponent(cleanId)}/${encodedPath}`,
      title: String(rawTitle || picked.name.replace(/\.swf$/i, "")).trim(),
    };
  }
}
