import type { GuideSlug } from "./guides-types";
import type { Lang } from "./i18n";
import { SITE_UPDATED_AT } from "./siteConfig";

export type CompareSlug =
  | "diandianreading-vs-obsidian-weread-plugin"
  | "diandianreading-vs-readwise-reader"
  | "diandianreading-vs-calibre"
  | "diandianreading-vs-zlib-cli"
  | "diandianreading-vs-koodo-reader";

export interface OneOnOneComparison {
  slug: CompareSlug;
  competitorName: string;
  updatedAt: string;
  title: string;
  shortTitle: string;
  description: string;
  keywords: string[];
  quickVerdict: string;
  tableHeaders: [string, string, string];
  tableRows: Array<[string, string, string]>;
  chooseCompetitorTitle: string;
  chooseCompetitor: string[];
  chooseDiandianTitle: string;
  chooseDiandian: string[];
  faqs: Array<{ q: string; a: string }>;
  relatedGuideSlugs: GuideSlug[];
}

export const COMPARE_SLUGS: readonly CompareSlug[] = [
  "diandianreading-vs-obsidian-weread-plugin",
  "diandianreading-vs-readwise-reader",
  "diandianreading-vs-calibre",
  "diandianreading-vs-zlib-cli",
  "diandianreading-vs-koodo-reader",
] as const;

const COMPARISONS_ZH: OneOnOneComparison[] = [
  {
    slug: "diandianreading-vs-obsidian-weread-plugin",
    competitorName: "obsidian-weread-plugin",
    updatedAt: SITE_UPDATED_AT,
    title: "点点读书 vs obsidian-weread-plugin（2026）：微信读书同步 Obsidian 怎么选？",
    shortTitle: "点点读书 vs obsidian-weread-plugin",
    description:
      "深度对比点点读书（diandianreading）与 Obsidian 热门微信读书插件 obsidian-weread-plugin：覆盖范围、受管区块无损合并、改名追踪、Kindle/EPUB 融合、AI 跨书伴读与小红书配图能力。",
    keywords: [
      "点点读书 vs obsidian-weread-plugin",
      "obsidian-weread-plugin 替代",
      "微信读书导出Obsidian防覆盖",
      "微信读书 Obsidian 同步工具对比",
    ],
    quickVerdict:
      "如果你只在 Obsidian 内做单向“拉取微信读书划线”，obsidian-weread-plugin 足够轻量且成熟；如果你还希望把找书传书、Kindle My Clippings.txt、本地双语 EPUB 阅读、SQLite 跨书 AI 伴读、去 AI 味写书评和小红书 3:4 配图串在同一张书桌，且需要 <!-- diandian:start --> 受管区块无损合并与 diandian_id 改名追踪保护手写双链，选点点读书（diandianreading）。",
    tableHeaders: ["对比维度", "点点读书 (diandianreading)", "obsidian-weread-plugin"],
    tableRows: [
      ["产品形态", "独立跨平台桌面工作台（macOS / Win / Linux，MIT 开源）", "Obsidian 社区插件（运行在 Obsidian 内，开源）"],
      ["微信读书同步能力", "书架与笔记本增量同步（new/updated/synced 去重）+ 自动推 Obsidian + 书架总览索引", "扫码同步微信读书划线、想法、书评与元数据，支持自定义模板与 Canvas"],
      ["手写双链与改名防覆盖", "受管区块（<!-- diandian:start -->…<!-- diandian:end -->）无损合并 + frontmatter diandian_id 改名/移动追踪 + .diandian-conflict.md 冲突副本", "依赖模板变量与文件路径规则；改名或大改正文结构后需注意同步配置"],
      ["融合 Kindle 与本地 EPUB", "原生内置本地双语 EPUB 阅读器 + 导入 Kindle My Clippings.txt，统一存入 SQLite FTS5 再导出", "仅覆盖微信读书来源，Kindle/EPUB 需另装其他插件"],
      ["搜书与向微信读书传书", "内置书源组件与扫码传书通道，一键传 EPUB/PDF 到微信读书书架或推 Kindle", "不含搜书与向微信读书上传书籍功能"],
      ["AI 伴读与创作出图", "内置「问点点」跨书检索旧划线、STYLE.md 去 AI 味写作、离线 3:4 小红书书封配图", "不含 AI 伴读或社媒视觉出图，需搭配其他 Obsidian AI 插件"],
    ],
    chooseCompetitorTitle: "更适合继续用 obsidian-weread-plugin，如果：",
    chooseCompetitor: [
      "你几乎所有阅读都在手机微信读书完成，只需要一个装在 Obsidian 里就能定时拉划线的轻量插件。",
      "你已经深度定制了 Handlebars/Jinja 模板与 Obsidian Canvas 书架，不想引入额外的桌面应用。",
    ],
    chooseDiandianTitle: "更适合切换到点点读书，如果：",
    chooseDiandian: [
      "你的阅读来源跨越微信读书、Kindle 和本地英文原版 EPUB，想统一沉淀进同一个 SQLite 知识库与 Obsidian Vault。",
      "你经常在 Obsidian 里重命名笔记、移动目录或手写大段双链思考，需要受管区块无损合并与冲突副本兜底。",
      "你希望从搜书、传书、双语共读、AI 跨书碰撞到写书评、做小红书 3:4 书封配图全部在一个免费开源工作台里跑通。",
    ],
    faqs: [
      {
        q: "点点读书和 obsidian-weread-plugin 可以共存于同一个 Obsidian Vault 吗？",
        a: "可以。点点读书默认导出到独立子目录（DiandianReading/Books 与 DiandianReading/Drafts），你可以自由修改目录路径，不会干扰你既有插件生成的目录。",
      },
      {
        q: "点点读书需要装在 Obsidian 插件市场里吗？",
        a: "不需要。点点读书是独立的 Electron 桌面应用，在设置页选定你的 Obsidian Vault 目录即可一键无损导出 Markdown，无需在 Obsidian 内安装任何第三方插件。",
      },
    ],
    relatedGuideSlugs: ["weread-to-obsidian", "bilingual-epub-reader"],
  },
  {
    slug: "diandianreading-vs-readwise-reader",
    competitorName: "Readwise Reader",
    updatedAt: SITE_UPDATED_AT,
    title: "点点读书 vs Readwise Reader（2026）：本地开源工作台还是云端付费订阅？",
    shortTitle: "点点读书 vs Readwise Reader",
    description:
      "对比点点读书（diandianreading）与 Readwise Reader：开源本地优先 vs 云端闭源订阅、微信读书与中文生态适配、双语 EPUB 翻译、Ghostreader vs 本地 SQLite 跨书 AI 伴读与年度成本。",
    keywords: [
      "Readwise 开源替代",
      "点点读书 vs Readwise Reader",
      "free open source Readwise alternative Obsidian",
      "本地优先 AI 阅读软件",
    ],
    quickVerdict:
      "如果你主要消费英文 RSS、Newsletter、Twitter 线程且需要全平台移动云同步，Readwise Reader 是非常优秀的付费 SaaS；如果你以深度读整本书（微信读书 / Kindle / 本地 EPUB）为主、在意数据本地归属与 MIT 开源、需要中英双语逐段对照与中文创作出图且不想每年支付订阅费，选点点读书。",
    tableHeaders: ["对比维度", "点点读书 (diandianreading)", "Readwise Reader"],
    tableRows: [
      ["定价与许可", "免费开源（MIT），BYO DeepSeek / OpenAI 兼容 API Key 按量计费", "闭源商业 SaaS，需按月或按年付费订阅"],
      ["数据与隐私", "书库与划线默认保存在本机。使用在线 AI 时会向所选服务发送问题和相关上下文", "云端托管同步，所有标注与文档保存在服务商云端"],
      ["中文阅读生态", "原生集成右侧微信读书网页版共读、微信读书书架同步、扫码传书、豆瓣评分、小红书配图与公众号富文本", "以英文网页/RSS/PDF/EPUB 为主，不支持微信读书原生共读与同步"],
      ["移动端覆盖", "桌面端为主（macOS / Windows / Linux），手机端通过传书通道衔接微信读书或 Kindle", "提供完整 iOS / Android / Web 云同步客户端"],
      ["AI 能力与可控性", "自带任意模型（含本地 Ollama），跨书 SQLite FTS5 检索 + 可编辑 STYLE.md + 3 档安全守卫 + Harness 插件扩展", "内置 Ghostreader 问答与总结，受限于平台自带功能与配额"],
      ["Obsidian 导出", "内置免费一键无损导出（受管区块合并 + 改名追踪 + 冲突副本）", "提供官方 Obsidian 同步插件（随付费订阅解锁）"],
    ],
    chooseCompetitorTitle: "更适合选 Readwise Reader，如果：",
    chooseCompetitor: [
      "你的核心需求是订阅大量英文 Newsletter、RSS、网页稍后阅读，并在 iPhone / iPad / Web 之间实时云同步。",
      "你愿意为省心的全托管云同步和官方移动端付费。",
    ],
    chooseDiandianTitle: "更适合选点点读书，如果：",
    chooseDiandian: [
      "你更关注深度读整本书（微信读书、Kindle 与本地双语 EPUB），希望把阅读直接转化为个人风格书评、小红书配图和 Obsidian 知识库。",
      "你坚持本地优先与开源可控，不想把私有读书笔记锁定在按年续费的云端 SaaS 里。",
    ],
    faqs: [
      {
        q: "点点读书能完全替代 Readwise 的每日回顾功能吗？",
        a: "针对书籍划线回顾，点点读书内置了桌面「小金毛」每天向你推送一条旧划线，同时支持全局快捷键 ⌘⇧D / Ctrl+Shift+D 随手摘录剪贴板金句并汇入本机 SQLite 书库。",
      },
      {
        q: "使用点点读书一年大概花多少钱？",
        a: "软件本体永久免费（MIT 开源）。不调用 AI 时花费为 0；按普通读者每月读 2–4 本书、使用 DeepSeek API 的实际用量，年度 API 费用通常只需数元到十几元人民币，远低于海外 SaaS 订阅。",
      },
    ],
    relatedGuideSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "ai-reading-writing-xiaohongshu"],
  },
  {
    slug: "diandianreading-vs-calibre",
    competitorName: "Calibre",
    updatedAt: SITE_UPDATED_AT,
    title: "点点读书 vs Calibre（2026）：电子书库管家还是 AI 共读创作工作台？",
    shortTitle: "点点读书 vs Calibre",
    description:
      "对比点点读书（diandianreading）与经典开源电子书管理软件 Calibre：格式转换与大库管理 vs 本地双语 EPUB 阅读、微信读书传书、AI 跨书伴读、STYLE.md 写作与 Obsidian 导出。",
    keywords: [
      "点点读书 vs Calibre",
      "Calibre 替代 AI 阅读",
      "Calibre vs diandianreading",
      "开源 EPUB 阅读器对比",
    ],
    quickVerdict:
      "Calibre 是管理上万本多格式电子书、批量编辑元数据与格式转换（AZW3/MOBI/PDF/EPUB）的不可替代标准；点点读书聚焦“把一本书读透并写出产出”——提供现代双语 EPUB 阅读、一键传微信读书与 Kindle、AI 跨书伴读、去 AI 味写作、小红书配图和 Obsidian 无损沉淀。两者非常互补。",
    tableHeaders: ["对比维度", "点点读书 (diandianreading)", "Calibre"],
    tableRows: [
      ["核心定位", "个人阅读、AI 伴读、创作发布与 Obsidian 知识沉淀工作台", "专业电子书库管理、元数据编辑与多格式转换引擎"],
      ["阅读器与双语翻译", "现代纸张美学本地 EPUB 阅读器（9 套主题、5 色划线、DeepL/大模型逐段中英互译缓存）", "支持几乎所有电子书格式阅读，但界面偏传统且无原生逐段双语对照"],
      ["微信读书生态", "原生支持扫码一键传微信读书、右侧内置浏览器共读与书架/划线增量同步", "不支持微信读书上传与划线同步"],
      ["格式转换与大书库", "专注 EPUB 本地阅读与常见格式传书，不做重型格式转码", "行业最强的多格式互相转换、去 DRM 插件生态与大库元数据管理"],
      ["AI 伴读与写作闭环", "原生跨书 SQLite FTS5 伴读、主题空间、STYLE.md 去 AI 味与 3:4 书封配图", "无原生 AI 伴读、创作版本链或社媒配图工作台"],
      ["Obsidian 沉淀", "内置受管区块无损合并导出 + 5 色 Callout + 冲突保护", "需借助额外脚本或第三方工具导出批注"],
    ],
    chooseCompetitorTitle: "更适合用 Calibre，如果：",
    chooseCompetitor: [
      "你需要批量整理成千上万本电子书的书名/封面/标签元数据，或频繁在 AZW3、MOBI、PDF、EPUB 之间转换格式。",
      "你需要通过 USB 连接 Kobo / Kindle 批量管理设备书库或搭建 OPDS 家庭书库服务器。",
    ],
    chooseDiandianTitle: "更适合用点点读书（或搭配 Calibre），如果：",
    chooseDiandian: [
      "你想提升单本书的阅读深度和输出效率：双语对照读原版、和 AI 跨书对话、写出像自己的书评与小红书图文、再无损导出 Obsidian。",
      "你需要把电子书一键传进微信读书，并把微信读书划线统一纳入本地知识库。",
    ],
    faqs: [
      {
        q: "可以把 Calibre 转换好的 EPUB 导入点点读书阅读吗？",
        a: "完全可以。很多人用 Calibre 做格式归档和转码，再把准备精读的 EPUB 拖进点点读书做双语阅读、AI 伴读和 Obsidian 沉淀，两者配合非常顺畅。",
      },
    ],
    relatedGuideSlugs: ["bilingual-epub-reader", "zlibrary-to-weread-kindle"],
  },
  {
    slug: "diandianreading-vs-zlib-cli",
    competitorName: "heartleo/zlib CLI",
    updatedAt: SITE_UPDATED_AT,
    title: "点点读书 vs heartleo/zlib CLI（2026）：命令行传书还是开箱即用桌面工作台？",
    shortTitle: "点点读书 vs heartleo/zlib CLI",
    description:
      "对比点点读书（diandianreading）与开源命令行工具 heartleo/zlib：点点读书内置 zlib 组件并封装图形化搜书、豆瓣评分直达、扫码传微信读书、钥匙串加密推 Kindle，以及完整的阅读、AI 伴读与 Obsidian 下游链路。",
    keywords: [
      "heartleo zlib 图形界面",
      "Z-Library 传微信读书 桌面端",
      "点点读书 vs zlib",
      "免命令行传微信读书 Kindle",
    ],
    quickVerdict:
      "如果你习惯纯终端脚本自动化，heartleo/zlib 是非常出色的开源 Go 工具；点点读书在安装包中直接内置了 heartleo/zlib 组件（保留原开源协议），不仅免去了终端安装与配置门槛，还把搜书后的豆瓣查分、扫码传微信读书、钥匙串加密推 Kindle、本地双语阅读、AI 伴读与 Obsidian 无损导出全部连成了一体。",
    tableHeaders: ["对比维度", "点点读书 (diandianreading)", "heartleo/zlib (CLI)"],
    tableRows: [
      ["使用门槛", "下载 DMG / EXE / AppImage 双击即用，零命令行与环境变量配置", "需要熟悉终端、CLI 参数与配置文件"],
      ["登录态与查书体验", "右侧隔离浏览器登录一次自动同步，图形化按格式/排序筛选并一眼看豆瓣评分", "命令行交互搜索与配置认证参数"],
      ["微信读书 & Kindle 传书", "首次扫码开通通道自动续传当前书籍；Kindle SMTP 授权码走系统钥匙串（safeStorage）加密", "支持扫码上传微信读书与配置 SMTP 推 Kindle"],
      ["下载后的阅读与沉淀", "内置本地双语 EPUB 阅读器、微信读书共读、AI 跨书伴读、小红书出图与 Obsidian 导出", "聚焦搜书下载与传书推送环节，不包含阅读器与笔记工作台"],
    ],
    chooseCompetitorTitle: "更适合直接用 heartleo/zlib CLI，如果：",
    chooseCompetitor: [
      "你偏爱纯终端工作流、无图形界面服务器环境，或需要把它嵌入自己的自动化 shell 脚本里。",
    ],
    chooseDiandianTitle: "更适合用点点读书，如果：",
    chooseDiandian: [
      "你想要 heartleo/zlib 同等的一键搜书与微信读书/Kindle 传书能力，但不想碰终端、配置文件或明文 SMTP 密码。",
      "你希望下载好书之后能顺手看豆瓣评分、在应用里双语阅读、问 AI 并把笔记沉淀进 Obsidian。",
    ],
    faqs: [
      {
        q: "点点读书安装包还需要我自己另外下载 heartleo/zlib 吗？",
        a: "不需要。macOS、Windows 和 Linux 安装包均已内置对应架构的 zlib 二进制文件与独立 Node 运行时，并保留其原始开源许可证声明（见 public/licenses/）。",
      },
    ],
    relatedGuideSlugs: ["zlibrary-to-weread-kindle", "weread-to-obsidian"],
  },
  {
    slug: "diandianreading-vs-koodo-reader",
    competitorName: "Koodo Reader",
    updatedAt: SITE_UPDATED_AT,
    title: "点点读书 vs Koodo Reader（2026）：多格式跨端同步还是 AI 共读创作工作台？",
    shortTitle: "点点读书 vs Koodo Reader",
    description:
      "对比两款开源跨平台桌面阅读器点点读书（diandianreading）与 Koodo Reader：格式支持、云盘同步、本地逐段双语翻译、微信读书生态打通、AI 跨书伴读与 Obsidian 无损导出。",
    keywords: [
      "点点读书 vs Koodo Reader",
      "开源 EPUB 阅读器 对比",
      "Koodo Reader 替代 Obsidian",
      "AI 双语电子书阅读器",
    ],
    quickVerdict:
      "如果你需要在一个阅读器里打开 EPUB/PDF/DJVU/CBR/漫画等多种格式并通过 WebDAV/云盘多端同步，Koodo Reader 覆盖面更广；如果你专注“深度阅读 + 思考产出”，需要本地 EPUB 逐段中英双语缓存、微信读书原生共读与同步、跨书 SQLite AI 伴读、去 AI 味书评写作、小红书 3:4 配图和无损 Obsidian 导出，点点读书更对口。",
    tableHeaders: ["对比维度", "点点读书 (diandianreading)", "Koodo Reader"],
    tableRows: [
      ["开源许可与费用", "桌面客户端按 MIT 协议开源，本地功能免费", "开源核心 + 部分云同步/高级特性提供商业授权选项"],
      ["电子书格式覆盖", "本地阅读专注沙盒化 EPUB；传微信读书支持 EPUB/PDF/MOBI/AZW3/TXT", "支持 EPUB、PDF、MOBI、AZW3、FB2、CBR/CBZ、DJVU 等丰富格式"],
      ["逐段双语对照翻译", "内置自动语种识别 + DeepL / 任意大模型逐段双语对照与本地持久缓存", "支持划词翻译与听书，非以大模型逐段双语缓存为主"],
      ["微信读书 & Kindle 整合", "右侧原生读微信读书、扫码传书、书架/划线增量同步 + Kindle My Clippings.txt 导入", "侧重本地与网盘/WebDAV 电子书库，不打通微信读书生态"],
      ["AI 伴读与创作发布", "基于 DeepSeek Harness 5 插件实现跨书碰撞、STYLE.md 去 AI 味与小红书 3:4 配图", "核心定位是跨平台电子书阅读器，不含去 AI 味写作与视觉出图"],
      ["Obsidian 深度集成", "一键受管区块无损合并 + diandian_id 改名追踪 + 5 色 Callout + 冲突保护", "支持通用笔记导出，非专为 Obsidian 无损双向工作流设计"],
    ],
    chooseCompetitorTitle: "更适合选 Koodo Reader，如果：",
    chooseCompetitor: [
      "你需要直接本地阅读大量 PDF、漫画（CBZ/CBR）、DJVU 或 FB2，并依赖 WebDAV / OneDrive / Dropbox 在多台设备间同步书库。",
    ],
    chooseDiandianTitle: "更适合选点点读书，如果：",
    chooseDiandian: [
      "你阅读以 EPUB、微信读书和 Kindle 为主，且核心诉求不只是“看完”，而是“双语读懂 + 跨书问 AI + 写成自己的文章/卡片 + 无损沉淀 Obsidian”。",
    ],
    faqs: [
      {
        q: "点点读书为什么把本地阅读聚焦在 EPUB 沙盒？",
        a: "EPUB 是流式语义文本，最适合实现无闪烁逐段中英双语对照、精确划线归档、跨书全文检索（FTS5）和 Obsidian 结构化导出；同时我们用无脚本 iframe 沙盒和防压缩炸弹上限保障本地打开外部电子书的安全。",
      },
    ],
    relatedGuideSlugs: ["bilingual-epub-reader", "weread-to-obsidian", "ai-reading-writing-xiaohongshu"],
  },
];

const COMPARISONS_EN: OneOnOneComparison[] = [
  {
    slug: "diandianreading-vs-obsidian-weread-plugin",
    competitorName: "obsidian-weread-plugin",
    updatedAt: SITE_UPDATED_AT,
    title: "diandianreading vs obsidian-weread-plugin (2026): Which WeRead to Obsidian Workflow Fits You?",
    shortTitle: "diandianreading vs obsidian-weread-plugin",
    description:
      "Side-by-side comparison of diandianreading and obsidian-weread-plugin: WeRead syncing, lossless managed-block merging, rename tracking, Kindle/EPUB unification, cross-book AI Q&A, and visual cards.",
    keywords: [
      "diandianreading vs obsidian-weread-plugin",
      "WeRead to Obsidian alternative",
      "lossless Obsidian book notes sync",
      "WeRead Kindle Obsidian unified",
    ],
    quickVerdict:
      "If you only want a lightweight Obsidian community plugin to pull WeRead highlights, obsidian-weread-plugin is proven and minimal. If you want one MIT open-source desktop studio uniting WeRead, Kindle My Clippings.txt, bilingual local EPUB reading, cross-book AI dialogue, STYLE.md writing, visual cards, and lossless managed-block Obsidian export with rename tracking, choose diandianreading.",
    tableHeaders: ["Dimension", "diandianreading (点点读书)", "obsidian-weread-plugin"],
    tableRows: [
      ["Form factor", "Standalone cross-platform desktop workbench (macOS, Windows, Linux; MIT)", "Obsidian community plugin running inside Obsidian"],
      ["WeRead highlight sync", "Incremental shelf & notebook sync with deduplication, Bookshelf Index, and auto-export", "QR login sync for WeRead highlights, thoughts, reviews, and custom templates"],
      ["Handwritten note safety", "Managed-block lossless merge (<!-- diandian:start -->…<!-- diandian:end -->) + frontmatter diandian_id rename tracking + .diandian-conflict.md fallback", "Relies on file-path & template conventions"],
      ["Kindle + local EPUB", "Unified local SQLite FTS5 library for WeRead, Kindle My Clippings.txt, and local EPUB highlights", "WeRead only; separate plugins needed for Kindle or EPUB"],
      ["Book routing & upload", "Bundled book-router GUI with WeRead QR upload channel and keychain-encrypted Kindle SMTP", "No book discovery or upload to WeRead"],
      ["AI co-reading & visual studio", "Built-in cross-book AI companion, STYLE.md revision studio, and offline 3:4 book-cover cards", "Requires separate Obsidian AI plugins and design tools"],
    ],
    chooseCompetitorTitle: "Choose obsidian-weread-plugin if:",
    chooseCompetitor: [
      "Almost all of your reading happens inside WeRead mobile and you only want a lightweight sync plugin inside Obsidian.",
      "You already maintain custom Handlebars/Jinja templates and Canvas layouts inside Obsidian.",
    ],
    chooseDiandianTitle: "Choose diandianreading if:",
    chooseDiandian: [
      "You read across WeRead, Kindle, and local bilingual EPUBs and want one searchable local SQLite FTS5 archive exporting cleanly to Obsidian.",
      "You regularly rename, reorganize, and annotate Obsidian book notes and want managed-block lossless merging plus conflict-copy safety.",
      "You want AI cross-book comparison, voice-preserving writing (STYLE.md), and 3:4 book cards in the same free desktop studio.",
    ],
    faqs: [
      {
        q: "Can diandianreading and obsidian-weread-plugin coexist in the same Obsidian vault?",
        a: "Yes. diandianreading exports into dedicated configurable folders (DiandianReading/Books and DiandianReading/Drafts) and never touches files outside its configured targets.",
      },
      {
        q: "Do I need to install an Obsidian plugin to export from diandianreading?",
        a: "No. Point diandianreading at your Obsidian vault directory in Settings and export directly as plain Markdown with YAML frontmatter.",
      },
    ],
    relatedGuideSlugs: ["weread-to-obsidian", "bilingual-epub-reader"],
  },
  {
    slug: "diandianreading-vs-readwise-reader",
    competitorName: "Readwise Reader",
    updatedAt: SITE_UPDATED_AT,
    title: "diandianreading vs Readwise Reader (2026): Open-Source Local Workbench vs Paid Cloud SaaS",
    shortTitle: "diandianreading vs Readwise Reader",
    description:
      "Compare diandianreading (MIT open-source, local-first desktop app) vs Readwise Reader across pricing, privacy, Chinese/WeRead workflows, bilingual EPUB reading, AI Q&A, and Obsidian sync.",
    keywords: [
      "free open source Readwise alternative",
      "diandianreading vs Readwise Reader",
      "local-first Readwise alternative Obsidian",
      "BYO API key AI reading app",
    ],
    quickVerdict:
      "Readwise Reader excels at cloud-synced RSS, newsletters, web articles, and mobile apps under a paid subscription. diandianreading is built for deep book reading—free, MIT open source, local-first SQLite, native WeRead & Kindle support, cached bilingual EN↔ZH EPUB reading, BYO model keys (including Ollama), and lossless Obsidian export with zero subscription fees.",
    tableHeaders: ["Dimension", "diandianreading (点点读书)", "Readwise Reader"],
    tableRows: [
      ["Pricing & license", "Free, MIT open source; bring your own DeepSeek / OpenAI-compatible API key", "Proprietary SaaS with recurring monthly/annual subscription"],
      ["Data ownership", "Books and highlights stay local by default. Online AI sends your question and relevant context to the provider you choose.", "Cloud-hosted sync across vendor servers"],
      ["Chinese & WeRead ecosystem", "Native WeRead split-pane reader, shelf/highlight sync, QR upload, Douban lookup, and 3:4 Xiaohongshu cards", "Focused on English web/RSS/PDF/EPUB; no native WeRead integration"],
      ["Mobile apps", "Desktop-first (macOS, Windows, Linux); route books to WeRead or Kindle for mobile reading", "Full native iOS, Android, and Web apps"],
      ["AI extensibility & security", "Any OpenAI-compatible API or local Ollama + editable STYLE.md + 3-tier tool guard + DeepSeek Harness plugins", "Built-in Ghostreader tied to platform quotas"],
      ["Obsidian sync", "Free built-in lossless managed-block Markdown export", "Official Obsidian plugin included with paid subscription"],
    ],
    chooseCompetitorTitle: "Choose Readwise Reader if:",
    chooseCompetitor: [
      "Your daily workflow centers on RSS feeds, newsletters, web clipping, and instant mobile cloud sync across iOS and Android.",
      "You want an English-native UI and a managed subscription rather than configuring your own API key.",
    ],
    chooseDiandianTitle: "Choose diandianreading if:",
    chooseDiandian: [
      "You want a free, MIT open-source, local-first desktop studio for deep book reading, bilingual EPUBs, WeRead/Kindle, and Obsidian.",
      "You want full control over your LLM provider (DeepSeek, OpenAI-compatible, or local Ollama) and transparent local SQLite/Markdown storage.",
    ],
    faqs: [
      {
        q: "Does diandianreading offer daily highlight resurfacing like Readwise?",
        a: "Yes. The built-in desktop golden retriever resurfaces one past highlight each day, and ⌘⇧D / Ctrl+Shift+D captures clipboard quotes into your local SQLite library.",
      },
      {
        q: "Note on UI language: is diandianreading available in English?",
        a: "The desktop UI labels are currently in Chinese, while local EPUB reading, EN↔ZH bilingual translation, SQLite FTS5 search, AI dialogue, and Obsidian export all handle English books and notes cleanly.",
      },
    ],
    relatedGuideSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "ai-reading-writing-xiaohongshu"],
  },
  {
    slug: "diandianreading-vs-calibre",
    competitorName: "Calibre",
    updatedAt: SITE_UPDATED_AT,
    title: "diandianreading vs Calibre (2026): Library Conversion Engine vs AI Reading & Obsidian Studio",
    shortTitle: "diandianreading vs Calibre",
    description:
      "Compare diandianreading and Calibre: heavy ebook library conversion vs sandboxed bilingual EPUB reading, WeRead/Kindle workflows, cross-book AI Q&A, STYLE.md writing, and lossless Obsidian export.",
    keywords: [
      "diandianreading vs Calibre",
      "Calibre alternative with AI and Obsidian",
      "open source bilingual EPUB reader",
    ],
    quickVerdict:
      "Calibre remains unmatched for managing huge multi-format ebook libraries, editing metadata, and converting formats. diandianreading complements it as the active reading-and-output studio: bilingual EPUB reading, WeRead/Kindle routing, cross-book AI dialogue, voice-preserving writing, and lossless Obsidian export.",
    tableHeaders: ["Dimension", "diandianreading (点点读书)", "Calibre"],
    tableRows: [
      ["Primary focus", "Active reading, bilingual translation, cross-book AI Q&A, writing studio, and Obsidian export", "Ebook library cataloging, bulk metadata editing, and multi-format conversion"],
      ["Local reader & bilingual mode", "Sandboxed EPUB reader with DeepL/LLM cached EN↔ZH paragraphs, 5-color highlights, and 9 paper themes", "Multi-format desktop viewer without native cached paragraph bilingual mode"],
      ["WeRead integration", "Native WeRead QR upload, isolated web co-reading, and shelf/highlight sync", "No WeRead upload or highlight sync"],
      ["Format conversion", "Focused on EPUB reading and multi-format sending; no heavy format transcoding", "Industry-standard converter across dozens of ebook formats"],
      ["AI & Obsidian pipeline", "Local SQLite FTS5 cross-book AI, STYLE.md writing studio, and lossless Obsidian export", "Requires separate scripts or third-party tools for annotations"],
    ],
    chooseCompetitorTitle: "Choose Calibre if:",
    chooseCompetitor: [
      "You maintain thousands of ebooks across exotic formats, need batch format conversion, or run a home OPDS content server.",
    ],
    chooseDiandianTitle: "Choose diandianreading (or pair it with Calibre) if:",
    chooseDiandian: [
      "You want a focused studio for the books you are actively reading—bilingual translation, cross-book AI synthesis, authentic writing, and lossless Obsidian export.",
    ],
    faqs: [
      {
        q: "Can I use Calibre and diandianreading together?",
        a: "Yes—many readers archive and convert books in Calibre, then drop the EPUB they are actively studying into diandianreading for bilingual reading, AI Q&A, and Obsidian export.",
      },
    ],
    relatedGuideSlugs: ["bilingual-epub-reader", "zlibrary-to-weread-kindle"],
  },
  {
    slug: "diandianreading-vs-zlib-cli",
    competitorName: "heartleo/zlib CLI",
    updatedAt: SITE_UPDATED_AT,
    title: "diandianreading vs heartleo/zlib CLI (2026): Terminal Tool vs All-in-One Desktop Studio",
    shortTitle: "diandianreading vs heartleo/zlib CLI",
    description:
      "How diandianreading wraps the open-source heartleo/zlib binary inside a zero-CLI desktop app with Douban lookup, QR WeRead upload, keychain-encrypted Kindle delivery, bilingual reading, AI Q&A, and Obsidian export.",
    keywords: [
      "heartleo zlib desktop GUI",
      "diandianreading vs zlib CLI",
      "send books to WeRead without CLI",
    ],
    quickVerdict:
      "heartleo/zlib is a great Go CLI for terminal-first workflows. diandianreading bundles the open-source heartleo/zlib binary (preserving its license) inside native macOS/Windows/Linux installers with zero CLI setup—and extends it with Douban ratings, OS-keychain encrypted Kindle SMTP, bilingual EPUB reading, cross-book AI Q&A, and lossless Obsidian export.",
    tableHeaders: ["Dimension", "diandianreading (点点读书)", "heartleo/zlib (CLI)"],
    tableRows: [
      ["Setup", "Native DMG / EXE / AppImage with bundled binary and isolated Node runtime", "Terminal installation, flags, and config files"],
      ["Session & discovery UX", "One-time sign-in in isolated built-in browser + visual format/sort filters + one-click Douban reviews", "Terminal search and CLI credentials"],
      ["WeRead & Kindle routing", "QR upload pairing with automatic resume; Kindle SMTP password encrypted via Electron safeStorage", "CLI QR upload and SMTP config"],
      ["Post-download workflow", "Local bilingual EPUB reader, WeRead co-reading, SQLite FTS5 AI companion, visual cards, and Obsidian export", "Focused strictly on discovery, download, and upload routing"],
    ],
    chooseCompetitorTitle: "Choose heartleo/zlib CLI if:",
    chooseCompetitor: [
      "You prefer pure terminal tools, headless servers, or integrating book routing into custom shell scripts.",
    ],
    chooseDiandianTitle: "Choose diandianreading if:",
    chooseDiandian: [
      "You want the same WeRead and Kindle routing with a visual desktop UI, OS-keychain secret storage, and a complete reading-to-Obsidian workbench downstream.",
    ],
    faqs: [
      {
        q: "Do I need to install heartleo/zlib separately when using diandianreading?",
        a: "No. The matching platform binary is bundled inside the diandianreading installer alongside its original license notice.",
      },
    ],
    relatedGuideSlugs: ["zlibrary-to-weread-kindle", "weread-to-obsidian"],
  },
  {
    slug: "diandianreading-vs-koodo-reader",
    competitorName: "Koodo Reader",
    updatedAt: SITE_UPDATED_AT,
    title: "diandianreading vs Koodo Reader (2026): Multi-Format Cloud Sync vs AI Reading & Obsidian Studio",
    shortTitle: "diandianreading vs Koodo Reader",
    description:
      "Compare open-source desktop readers diandianreading and Koodo Reader across supported formats, MIT licensing, cached bilingual EPUB translation, WeRead sync, cross-book AI, and Obsidian export.",
    keywords: [
      "diandianreading vs Koodo Reader",
      "open source EPUB reader comparison",
      "Koodo Reader alternative Obsidian",
    ],
    quickVerdict:
      "Koodo Reader shines when you want broad format coverage (PDF, comics, DJVU, FB2) and WebDAV/cloud-drive sync. The MIT-licensed diandianreading desktop app supports cached bilingual EPUB translation, WeRead and Kindle integration, SQLite FTS5 cross-book AI, STYLE.md writing, 3:4 cards, and Obsidian export.",
    tableHeaders: ["Dimension", "diandianreading (点点读书)", "Koodo Reader"],
    tableRows: [
      ["License & pricing", "MIT-licensed desktop app with free local features", "Open-source core with optional paid cloud/pro features"],
      ["Format coverage", "Sandboxed local EPUB reader; multi-format sending to WeRead/Kindle", "Wide format support including EPUB, PDF, MOBI, CBZ/CBR, DJVU, FB2"],
      ["Cached bilingual translation", "Built-in EN↔ZH paragraph translation via DeepL or BYO LLM with local cache", "Dictionary / selection lookup focused rather than LLM paragraph caching"],
      ["WeRead & Kindle sync", "Native WeRead co-reading, QR upload, shelf/highlight sync + Kindle My Clippings.txt", "Focused on local files and WebDAV/cloud drives"],
      ["AI & Obsidian workflow", "DeepSeek Harness plugins, cross-book AI, STYLE.md writing studio, and lossless Obsidian merge", "General ebook reader without voice-preserving writing or Obsidian merge engine"],
    ],
    chooseCompetitorTitle: "Choose Koodo Reader if:",
    chooseCompetitor: [
      "You read lots of PDFs, comics (CBR/CBZ), or DJVU files locally and rely on WebDAV/OneDrive library syncing.",
    ],
    chooseDiandianTitle: "Choose diandianreading if:",
    chooseDiandian: [
      "You read primarily in EPUB, WeRead, or Kindle and care most about turning reading into cross-book AI insights, authentic writing, visual cards, and a lossless Obsidian vault.",
    ],
    faqs: [
      {
        q: "Why does diandianreading focus its local reader on sandboxed EPUB?",
        a: "Reflowable EPUB enables clean paragraph-level bilingual alignment, reliable highlight anchoring, FTS5 full-text search, and structured Obsidian export—all inside a scriptless, network-blocked iframe sandbox.",
      },
    ],
    relatedGuideSlugs: ["bilingual-epub-reader", "weread-to-obsidian", "ai-reading-writing-xiaohongshu"],
  },
];

export const COMPARISONS_BY_LANG: Record<Lang, OneOnOneComparison[]> = {
  zh: COMPARISONS_ZH,
  en: COMPARISONS_EN,
};

export function getComparison(lang: Lang, slug: CompareSlug): OneOnOneComparison {
  const found = COMPARISONS_BY_LANG[lang].find((c) => c.slug === slug);
  if (!found) throw new Error(`Unknown comparison slug "${slug}" for lang "${lang}"`);
  return found;
}
