import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const siteDir = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = path.resolve(siteDir, "..");
// Resolve sharp from root node_modules (dev/maintainers run this script to refresh committed OG cards).
const sharp = require(path.join(repoRoot, "node_modules/sharp"));

const WIDTH = 1200;
const HEIGHT = 630;

function escapeXml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildOverlaySvg({ eyebrow, title, subtitleLine1, subtitleLine2, pills, footer, fontStack }) {
  const pillItems = [];
  let px = 64;
  let py = 420;
  for (const pill of pills) {
    const estWidth = Math.max(88, Math.round(pill.length * (/[A-Za-z]/.test(pill) ? 10.5 : 19) + 28));
    if (px + estWidth > 575) {
      px = 64;
      py += 44;
    }
    pillItems.push(`
      <rect x="${px}" y="${py}" width="${estWidth}" height="34" rx="17" fill="#ffffff" stroke="rgba(24,32,44,0.16)" stroke-width="1.2" />
      <text x="${px + estWidth / 2}" y="${py + 22}" text-anchor="middle" font-family="${fontStack}" font-size="14.5" font-weight="600" fill="#18202c">${escapeXml(pill)}</text>
    `);
    px += estWidth + 10;
  }

  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f6f4ef" />
      <stop offset="100%" stop-color="#ebe7dc" />
    </linearGradient>
    <linearGradient id="accentBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#3b76f6" />
      <stop offset="100%" stop-color="#6090fb" />
    </linearGradient>
    <filter id="cardShadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="0" dy="18" stdDeviation="20" flood-color="#18202c" flood-opacity="0.18" />
    </filter>
  </defs>

  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)" />
  <rect x="0" y="0" width="${WIDTH}" height="6" fill="url(#accentBar)" />

  <!-- Subtle editorial paper lines -->
  <line x1="64" y1="538" x2="560" y2="538" stroke="rgba(24,32,44,0.12)" stroke-width="1" />

  <!-- Brand eyebrow beside app icon -->
  <text x="142" y="92" font-family="${fontStack}" font-size="15" font-weight="700" letter-spacing="2.2" fill="#3b76f6">${escapeXml(eyebrow)}</text>
  <text x="142" y="118" font-family="${fontStack}" font-size="16" font-weight="600" fill="#6d7584">diandianreading.com · MIT Open Source</text>

  <!-- Main Title -->
  <text x="64" y="218" font-family="${fontStack}" font-size="64" font-weight="800" fill="#18202c">${escapeXml(title)}</text>

  <!-- Highlighter underline accent -->
  <rect x="64" y="236" width="180" height="8" rx="4" fill="rgba(59,118,246,0.22)" />

  <!-- Subtitle -->
  <text x="64" y="298" font-family="${fontStack}" font-size="25" font-weight="600" fill="#2c3545">${escapeXml(subtitleLine1)}</text>
  <text x="64" y="336" font-family="${fontStack}" font-size="20" font-weight="400" fill="#47505f">${escapeXml(subtitleLine2)}</text>

  <!-- Feature pills -->
  ${pillItems.join("\n")}

  <!-- Footer -->
  <text x="64" y="576" font-family="${fontStack}" font-size="16" font-weight="600" fill="#47505f">${escapeXml(footer)}</text>

  <!-- Card shadow backing for hero screenshot on right -->
  <rect x="610" y="92" width="546" height="446" rx="18" fill="#ffffff" filter="url(#cardShadow)" stroke="rgba(24,32,44,0.14)" stroke-width="1.5" />
</svg>
  `);
}

async function generateCard(outName, config) {
  const iconBuf = await sharp(path.join(repoRoot, "build/icons/256x256.png"))
    .resize(62, 62)
    .composite([
      {
        input: Buffer.from('<svg width="62" height="62"><rect x="0" y="0" width="62" height="62" rx="14" fill="#fff"/></svg>'),
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer();

  const shotW = 532;
  const shotH = 432;
  const shotMask = Buffer.from(`<svg width="${shotW}" height="${shotH}"><rect x="0" y="0" width="${shotW}" height="${shotH}" rx="12" fill="#fff"/></svg>`);
  const shotBuf = await sharp(path.join(siteDir, "src/assets/hero-day.jpg"))
    .resize(shotW, shotH, { fit: "cover", position: "left top" })
    .composite([{ input: shotMask, blend: "dest-in" }])
    .png()
    .toBuffer();

  const baseSvg = buildOverlaySvg(config);
  const outPath = path.join(siteDir, "public", outName);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  await sharp(baseSvg)
    .composite([
      { input: iconBuf, left: 64, top: 68 },
      { input: shotBuf, left: 617, top: 99 },
    ])
    .png({ compressionLevel: 9, palette: false })
    .toFile(outPath);

  const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`[og] Generated ${outPath} (${WIDTH}x${HEIGHT}, ${sizeKb} KB)`);
}

async function main() {
  const zhFont = "PingFang SC, Hiragino Sans GB, Heiti SC, sans-serif";
  const enFont = "Helvetica Neue, Arial, PingFang SC, sans-serif";

  await generateCard("og-zh.png", {
    eyebrow: "DIANDIAN READING",
    title: "点点读书",
    subtitleLine1: "个人读书 · AI 伴读 · 创作发布工作台",
    subtitleLine2: "把找书、传书、阅读、写作与沉淀收进一张书桌",
    pills: ["微信读书 / Kindle", "双语 EPUB", "AI 跨书伴读", "小红书 3:4 配图", "无损 Obsidian"],
    footer: "免费开源（MIT） · macOS · Windows · Linux · 本地优先 SQLite",
    fontStack: zhFont,
  });

  await generateCard("og-en.png", {
    eyebrow: "OPEN-SOURCE DESKTOP STUDIO",
    title: "diandianreading",
    subtitleLine1: "Reading, AI Co-Reading & Obsidian Studio",
    subtitleLine2: "Find, route, read bilingually, write & export locally",
    pills: ["WeRead & Kindle", "Bilingual EPUB", "Cross-Book AI", "STYLE.md", "Lossless Obsidian"],
    footer: "Free & Open Source (MIT) · macOS · Windows · Linux · Local SQLite",
    fontStack: enFont,
  });
}

main().catch((err) => {
  console.error("[og] Failed:", err);
  process.exit(1);
});
