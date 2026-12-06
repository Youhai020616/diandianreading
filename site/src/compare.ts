import type { Lang } from "./i18n";
import { VERSION } from "./siteConfig";

export interface CompareTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface CompareCopy {
  meta: {
    title: string;
    description: string;
  };
  eyebrow: string;
  title: string;
  answerLead: string;
  entityBoxTitle: string;
  entitySummary: string;
  workflowTable: CompareTable;
  platformTable: CompareTable;
  fitTitle: string;
  bestForTitle: string;
  bestFor: string[];
  notForTitle: string;
  notFor: string[];
  faqTitle: string;
  faqs: Array<{ q: string; a: string }>;
  ctaTitle: string;
  ctaLede: string;
  ctaPrimary: string;
  ctaSecondary: string;
}

const COMPARE_ZH: CompareCopy = {
  meta: {
    title: "方案对比：点点读书 vs 微信读书插件、Calibre、Readwise 与拼装工具链",
    description:
      "客观对比点点读书（diandianreading）与传统拼装阅读工作流（Z-Library CLI + 微信读书 + Obsidian 插件 + ChatGPT + 排版工具）及 Readwise、Calibre 在功能闭环、隐私边界、跨平台支持与成本上的真实差异。",
  },
  eyebrow: "方案对比 · COMPARE",
  title: "点点读书 vs 传统拼装阅读工具链",
  answerLead:
    "如果你只需要单一环节（例如只在 Obsidian 里拉一次微信读书划线，或只用 Calibre 管上万本电子书库），专精单点工具依然足够好用；但如果你经常完整走完「找书 → 传微信读书/Kindle → 阅读划线 → 跨书问 AI → 写书评/做小红书配图 → 无损沉淀 Obsidian」这条链路，点点读书（diandianreading）把 6 个割裂工具合并为 1 个免费开源（MIT）的本地优先桌面工作台，让每一步留下的划线与想法自动成为下一步上下文。",
  entityBoxTitle: "先做实体消歧：点点读书（diandianreading）是什么，不是什么？",
  entitySummary:
    `点点读书（diandianreading，当前 v${VERSION}）是开源桌面端（macOS / Windows / Linux）个人读书、AI 伴读与创作发布工作台，基于 Electron + 本地 SQLite FTS5 + DeepSeek Harness 插件架构，数据默认存在你的电脑本地。它不是手机网文小说 App（如“点点阅读”），也不是听书精华或互动小说应用（如“点点穿书”“十点读书”）。`,
  workflowTable: {
    caption: "核心阅读与知识产出链路对比",
    headers: [
      "能力维度",
      "点点读书 (diandianreading)",
      "拼装方案（zlib CLI + 微信读书 + ChatGPT + Obsidian 插件）",
      "Readwise Reader + Obsidian",
      "Calibre + 本地插件",
    ],
    rows: [
      [
        "搜书与传微信读书 / Kindle",
        "内置书源组件，图形化搜书、查看豆瓣评分，扫码一键传微信读书或加密 SMTP 推 Kindle",
        "需手动装命令行工具（如 heartleo/zlib）或手动下载再通过微信文件传输助手中转",
        "不支持搜书与向微信读书推书",
        "擅长格式转换与传 Kindle，不支持微信读书上传通道",
      ],
      [
        "沉浸阅读与双语对照",
        "右侧隔离浏览器读微信读书网页版 + 左侧本地 EPUB 阅读器逐段中英互译（DeepL/大模型，译文本地缓存）",
        "需在网页、浏览器翻译插件和阅读器间频繁切换",
        "强于英文文章/RSS/EPUB 批注，不支持微信读书网页版原生共读",
        "支持本地电子书阅读，缺乏原生双语对照与 AI 伴读流",
      ],
      [
        "AI 伴读与跨书碰撞",
        "内置「问点点」读取右侧页面（macOS 支持本机 Vision OCR 读图片渲染页），检索 SQLite FTS5 旧划线跨书对照",
        "需要手工复制粘贴段落到网页聊天框，AI 看不到你的历史划线与书库",
        "提供 Ghostreader 问答，依赖云端托管且需订阅付费",
        "无原生 AI 伴读与跨书划线碰撞",
      ],
      [
        "去 AI 味写作与社媒配图",
        "保留 AI 原稿与人工修改版本链，自动提炼写作偏好入 STYLE.md；一键生成 3:4 小红书书封配图与公众号富文本",
        "需再打开 Canva / 排版工具手工套模板，AI 风格难以沉淀",
        "不包含中文长文去 AI 味工作台或小红书配图工坊",
        "不包含写作与社交配图功能",
      ],
      [
        "导出到 Obsidian",
        "内置微信读书书架/划线同步 + Kindle 导入 + 一键导出 Markdown；支持受管区块无损合并与 .diandian-conflict.md 防覆盖",
        "需另配 obsidian-weread-plugin 等多个社区插件分别维护模板与同步",
        "提供官方 Obsidian 同步插件（付费订阅功能）",
        "需自行导出注释或依赖第三方脚本",
      ],
      [
        "数据归属与费用",
        "免费开源（MIT），本地 SQLite 存储；自带 DeepSeek / OpenAI 兼容 API Key 按量计费",
        "大多免费，但多工具维护成本高、账号和剪贴板割裂",
        "闭源云端同步，按月/年付费订阅",
        "免费开源（GPL），纯本地书库",
      ],
    ],
  },
  platformTable: {
    caption: `v${VERSION} 跨平台支持矩阵（macOS / Windows / Linux）`,
    headers: ["功能模块", "macOS (Apple Silicon / Intel)", "Windows (x64)", "Linux (x64 AppImage)"],
    rows: [
      ["内置书源搜书、一键传微信读书与 Kindle 邮件推送", "完整支持", "完整支持", "完整支持"],
      ["本地 EPUB 阅读器、5 色划线、中英逐段互译与主题", "完整支持", "完整支持", "完整支持"],
      ["AI 伴读「问点点」、跨书检索、主题空间与去 AI 味写作", "完整支持", "完整支持", "完整支持"],
      ["小红书 3:4 书封配图工坊、月度海报与 Obsidian 无损导出", "完整支持", "完整支持", "完整支持"],
      ["右侧内置浏览器（微信读书 / 豆瓣 / 小红书 / 公众号）", "完整支持（独立 Cookie 分区）", "完整支持（独立 Cookie 分区）", "完整支持（独立 Cookie 分区）"],
      ["图片式渲染页面本机 OCR & 导入本机浏览器登录态", "支持（macOS 原生 Vision OCR）", "暂不支持（可直接在内置浏览器登录与选字）", "暂不支持（可直接在内置浏览器登录与选字）"],
      ["密钥存储加密（Electron safeStorage）", "macOS 钥匙串自动加密", "Windows DPAPI 自动加密", "系统钥匙串（无钥匙串时需确认后保存）"],
    ],
  },
  fitTitle: "坦诚评估：点点读书适合谁，不适合谁？",
  bestForTitle: "非常适合你，如果……",
  bestFor: [
    "你同时使用微信读书 / Kindle 和 Obsidian，厌倦在五六个软件之间反复导入导出、复制粘贴。",
    "你读英文原版或非虚构书籍时，希望 AI 能结合你过去读过的书与划线做跨书对照，而不是吐出千篇一律的套话总结。",
    "你会把读书思考整理成书评、小红书图文、公众号长文或 Obsidian 常青笔记，希望 AI 逐渐学会你的真实口吻（STYLE.md）。",
    "你在意本地优先与开源可控：希望书库和划线躺在自己电脑的 SQLite 与 Markdown 里，且允许通过 DeepSeek Harness 插件按需扩展。",
  ],
  notForTitle: "可能暂时不适合你，如果……",
  notFor: [
    "你主要在手机/平板端完成全部阅读与写作（点点读书目前是桌面端工作台，手机阅读建议通过传书通道交给微信读书或 Kindle）。",
    "你只想找一款极简的纯格式转换/大型电子书库管理工具（管理上万本多格式藏书，Calibre 仍是不可替代的专业标准）。",
    "你不愿自行准备模型 API Key，希望开箱即用按月付费的托管 SaaS 服务。",
  ],
  faqTitle: "选型常见问题",
  faqs: [
    {
      q: "已经装了 obsidian-weread-plugin，还需要点点读书吗？",
      a: "如果你只需要把微信读书划线同步进 Obsidian，继续用 obsidian-weread-plugin 非常轻便。点点读书解决的是更完整的上下游链路：找书与传书、本地 EPUB 双语对照阅读、AI 跨书伴读、去 AI 味写作、小红书 3:4 配图，以及在同一个 SQLite 知识库里融合微信读书、Kindle 和本地 EPUB 划线后再无损合并进 Obsidian。",
    },
    {
      q: "点点读书和 heartleo/zlib 命令行工具是什么关系？",
      a: "点点读书在安装包内集成了开源的 heartleo/zlib 组件（保留其原始开源协议），并在其上封装了零命令行的图形化搜书、豆瓣评分直达、扫码开通微信读书传书通道与 Kindle 钥匙串加密推送，让普通读者不需要安装 Go、Node.js 或敲终端命令即可使用。",
    },
    {
      q: "点点读书会不会覆盖我在 Obsidian 里已经手写编辑过的笔记？",
      a: "不会。导出默认采用受管区块（<!-- diandian:start --> 至 <!-- diandian:end -->）无损合并，你在区块外手写的思考、双链与标签会完整保留；同时通过 frontmatter 中的 diandian_id 跟踪你在 Obsidian 中的改名与移动。如果检测到历史文件存在非受管手工改动，会另存一份 .diandian-conflict.md 冲突副本，绝不静默覆盖。",
    },
    {
      q: "使用点点读书的真实成本是多少？",
      a: "软件本体 100% 免费并以 MIT 协议开源，无会员订阅。你只需按自己实际调用量向所选模型服务商（DeepSeek 或任意 OpenAI 兼容 API）或 DeepL 付费；本地阅读、划线、全文检索、小红书配图和 Obsidian 导出完全免费离线可用。",
    },
  ],
  ctaTitle: "一张书桌，跑通从找书到沉淀的全链路",
  ctaLede: "支持 macOS、Windows 与 Linux，开箱内置运行时与书源组件，MIT 免费开源。",
  ctaPrimary: "下载桌面版",
  ctaSecondary: "浏览场景指南",
};

const COMPARE_EN: CompareCopy = {
  meta: {
    title: "Compare diandianreading vs WeRead Obsidian Plugins, Readwise, Calibre & DIY Stacks",
    description:
      "An honest comparison of diandianreading (点点读书) against DIY toolchains (Z-Library CLI + WeRead + ChatGPT + Obsidian plugins), Readwise Reader, and Calibre across workflows, privacy, OS support, and pricing.",
  },
  eyebrow: "COMPARISON · COMPARE",
  title: "diandianreading vs DIY Reading Toolchains",
  answerLead:
    "If you only need a single utility—like syncing WeRead highlights once or managing 10,000 ebook formats in Calibre—dedicated single-purpose tools are great. If you regularly move from finding a book to reading, highlighting, asking AI across books, drafting authentic reviews or visual cards, and exporting cleanly to Obsidian, diandianreading (点点读书) unifies those six fragmented tools into one free, MIT-licensed, local-first desktop studio.",
  entityBoxTitle: "Entity clarity: What diandianreading (点点读书) is—and is not",
  entitySummary:
    `diandianreading (点点读书, v${VERSION}) is a free, open-source (MIT) cross-platform desktop application for macOS, Windows, and Linux built on Electron, local SQLite FTS5, and the DeepSeek Harness plugin runtime. It is a local-first reading, AI co-reading, writing, and Obsidian publishing workbench—not a mobile web-novel app, audio book-summary service, or interactive fiction app.`,
  workflowTable: {
    caption: "End-to-end reading and publishing workflow comparison",
    headers: [
      "Capability",
      "diandianreading (点点读书)",
      "DIY Stack (zlib CLI + WeRead + ChatGPT + Obsidian plugin)",
      "Readwise Reader + Obsidian",
      "Calibre + Plugins",
    ],
    rows: [
      [
        "Book discovery & routing to WeRead / Kindle",
        "Bundled book-router binary with GUI search, Douban lookup, one-click QR upload to WeRead, and keychain-encrypted Kindle email delivery",
        "Requires CLI setup (e.g. heartleo/zlib) or manual file transfers across apps",
        "No book-source search or WeRead shelf upload",
        "Strong format conversion & Kindle USB/email, no WeRead upload channel",
      ],
      [
        "Reading & Chinese–English translation",
        "Isolated right-hand browser for WeRead web + local EPUB reader with paragraph-level EN↔ZH translation (DeepL or LLM, locally cached)",
        "Constant tab switching between reader, browser translator, and notes",
        "Strong for articles/RSS/EPUB, no native WeRead co-reading split view",
        "Local ebook viewer without native bilingual AI co-reading flow",
      ],
      [
        "Cross-book AI reading companion",
        "Reads the active right-hand page (with native macOS Vision OCR for canvas pages) and queries local SQLite FTS5 highlights across books",
        "Manual copy-paste into web chat without memory of past highlights",
        "Cloud-hosted Ghostreader included in paid subscription",
        "No built-in cross-book AI companion",
      ],
      [
        "Voice-preserving writing & social cards",
        "Immutable AI/human revision history, auto-distilled STYLE.md habits, 3:4 Xiaohongshu book-cover cards, and rich-text export",
        "Requires separate design tools and manual de-AI-ifying prompts",
        "No anti-cliché writing studio or book-cover card maker",
        "No writing or social visual studio",
      ],
      [
        "Obsidian knowledge export",
        "Imports WeRead shelf/highlights & Kindle My Clippings.txt; lossless managed-block merge + .diandian-conflict.md safety copy",
        "Multiple community plugins and separate templates to maintain",
        "Official Obsidian plugin (requires paid subscription)",
        "Manual annotation export or third-party scripts",
      ],
      [
        "Privacy & cost",
        "Free, MIT open source, local SQLite; BYO DeepSeek or OpenAI-compatible API key",
        "Mostly free, high glue-work and context-switching overhead",
        "Proprietary cloud service with recurring subscription",
        "Free, open source (GPL), local library",
      ],
    ],
  },
  platformTable: {
    caption: `v${VERSION} cross-platform feature matrix (macOS, Windows, Linux)`,
    headers: ["Feature", "macOS (Apple Silicon / Intel)", "Windows (x64)", "Linux (x64 AppImage)"],
    rows: [
      ["Bundled book search, WeRead upload, and Kindle SMTP delivery", "Full support", "Full support", "Full support"],
      ["Local EPUB reader, 5-color highlights, EN↔ZH translation, 9 themes", "Full support", "Full support", "Full support"],
      ["AI companion, SQLite FTS5 cross-book search, topic notebooks, STYLE.md", "Full support", "Full support", "Full support"],
      ["3:4 book-cover visual studio, reading posters, lossless Obsidian export", "Full support", "Full support", "Full support"],
      ["Built-in isolated browser (WeRead, Douban, Xiaohongshu, WeChat MP)", "Full support", "Full support", "Full support"],
      ["Native OCR for canvas-rendered pages & local browser session import", "Supported (macOS Vision OCR)", "Not yet (sign in directly in built-in browser)", "Not yet (sign in directly in built-in browser)"],
      ["API key encryption (Electron safeStorage)", "macOS Keychain", "Windows DPAPI", "System keyring (explicit opt-in fallback)"],
    ],
  },
  fitTitle: "An honest fit check: Who should—and shouldn't—use diandianreading?",
  bestForTitle: "Built for you if…",
  bestFor: [
    "You read across WeRead, Kindle, and local EPUBs and want highlights to land cleanly in Obsidian without juggling five disconnected apps.",
    "You read bilingual or non-fiction books and want an AI companion grounded in your own past highlights and notes rather than generic summaries.",
    "You turn reading notes into essays, book reviews, or visual book cards and want AI drafts to adapt to your real edits via STYLE.md.",
    "You want local-first ownership (SQLite + Markdown), MIT open-source transparency, and extensibility via DeepSeek Harness plugins.",
  ],
  notForTitle: "Probably not the right fit if…",
  notFor: [
    "You want a mobile-first reader (diandianreading is a desktop workbench; use its one-click routing to read on WeRead or Kindle mobile).",
    "You need a heavy library manager for tens of thousands of ebooks and format conversions (Calibre remains the gold standard for that).",
    "You prefer an all-inclusive hosted subscription rather than bringing your own DeepSeek or OpenAI-compatible API key.",
    "You require an English-only UI today (the app interface is currently in Chinese, while the local reader supports bidirectional Chinese–English translation).",
  ],
  faqTitle: "Comparison FAQ",
  faqs: [
    {
      q: "If I already use obsidian-weread-plugin, why consider diandianreading?",
      a: "If one-way WeRead-to-Obsidian syncing is all you need, obsidian-weread-plugin is lightweight and mature. diandianreading connects the entire lifecycle: finding and routing books, bilingual local EPUB reading, cross-book AI dialogue over unified SQLite highlights (WeRead + Kindle + local EPUB), voice-preserving writing, visual cards, and lossless Obsidian merging.",
    },
    {
      q: "How does diandianreading relate to the heartleo/zlib CLI?",
      a: "diandianreading bundles the open-source heartleo/zlib binary inside its desktop installer (preserving its license) and wraps it with a zero-CLI interface for searching, Douban ratings, WeRead QR upload pairing, and keychain-encrypted Kindle email delivery.",
    },
    {
      q: "Will exporting to Obsidian overwrite my handwritten notes?",
      a: "No. Exports update only inside a managed block (<!-- diandian:start --> ... <!-- diandian:end -->) while preserving your handwritten notes and wikilinks outside it, tracking renames via frontmatter diandian_id. Unmanaged edits trigger a safe .diandian-conflict.md copy instead of silent overwrites.",
    },
    {
      q: "What does diandianreading cost?",
      a: "The desktop app is 100% free and MIT open source. Local reading, highlighting, full-text search, visual cards, and Obsidian export cost nothing; AI and DeepL features use your own API keys billed directly by your provider.",
    },
  ],
  ctaTitle: "One calm desk from book discovery to Obsidian",
  ctaLede: "Native installers for macOS, Windows, and Linux. Free and open source under the MIT License.",
  ctaPrimary: "Download desktop app",
  ctaSecondary: "Browse all guides",
};

export const COMPARE_COPY: Record<Lang, CompareCopy> = {
  zh: COMPARE_ZH,
  en: COMPARE_EN,
};
