import type { Lang } from "./i18n";
import { SITE_UPDATED_AT } from "./siteConfig";

export type ToolSlug = "kindle-to-obsidian" | "weread-to-obsidian-formatter" | "ai-tone-checker";

export const TOOL_SLUGS: readonly ToolSlug[] = [
  "kindle-to-obsidian",
  "weread-to-obsidian-formatter",
  "ai-tone-checker",
] as const;

export interface ToolMeta {
  slug: ToolSlug;
  badge: string;
  updatedAt: string;
  title: string;
  shortTitle: string;
  description: string;
  keywords: string[];
  privacyBanner: string;
  sampleInput: string;
  faqs: Array<{ q: string; a: string }>;
}

export interface ToolsIndexCopy {
  meta: { title: string; description: string };
  eyebrow: string;
  title: string;
  lede: string;
  openTool: string;
  privacyNote: string;
}

export const TOOLS_INDEX_COPY: Record<Lang, ToolsIndexCopy> = {
  zh: {
    meta: {
      title: "免费在线读书效率工具（纯浏览器离线运行）· 点点读书 diandianreading",
      description:
        "3 款 100% 浏览器本地离线运行、零上传的免费读书小工具：Kindle My Clippings.txt 转 Obsidian Markdown、微信读书笔记转 Obsidian Callout 格式化器、以及「去 AI 味」书评体检与 STYLE.md 生成器。",
    },
    eyebrow: "免费在线工具 · FREE OFFLINE TOOLS",
    title: "零上传、纯浏览器运行的读书小工具",
    lede: "所有转换与文本分析都在你的浏览器本地内存中完成，绝不上传任何笔记、划线或书评到服务器。如果你希望全自动批量同步与跨书 AI 伴读，随时可以免费下载开源桌面端点点读书。",
    openTool: "立即免费使用",
    privacyNote: "100% 浏览器离线计算 · 不上传服务器 · 免费无注册",
  },
  en: {
    meta: {
      title: "Free Offline Reading & Obsidian Web Tools · diandianreading",
      description:
        "Three 100% browser-local, zero-upload reading utilities: Kindle My Clippings.txt to Obsidian Markdown converter, WeRead highlight formatter, and Anti-AI-Cliché checker + STYLE.md generator.",
    },
    eyebrow: "FREE OFFLINE WEB TOOLS",
    title: "Zero-upload reading tools that run in your browser",
    lede: "Every parser and analyzer runs locally in browser memory—your clippings and drafts never touch a server. Want automated library sync and cross-book AI? Download the free MIT desktop studio anytime.",
    openTool: "Open free tool",
    privacyNote: "100% browser-local · Zero uploads · Free & no login",
  },
};

const SAMPLE_KINDLE_ZH = `窄门 (安德烈·纪德)
- 您在位置 #184-186的标注 | 添加于 2026年11月12日星期四 下午9:14:02

你们要努力进窄门。因为引到灭亡，那门是宽的，路是大的，进去的人也多。
==========
窄门 (安德烈·纪德)
- 您在位置 #412-415的标注 | 添加于 2026年11月13日星期五 下午10:08:19

我甚至希望我所爱的不是你，而是某种比你更高的东西，然而我所爱的一切高尚之处又都离不开你。
==========
置身事内：中国政府与经济发展 (兰小欢)
- 您在位置 #1025-1028的标注 | 添加于 2026年11月18日星期三 上午8:45:11

生活过得好一点，比大多数宏大更宏大。
==========`;

const SAMPLE_KINDLE_EN = `The Art of Doing Science and Engineering (Richard W. Hamming)
- Your Highlight on Location 412-415 | Added on Thursday, November 12, 2026 9:14:02 PM

It is better to solve the right problem the wrong way than the wrong problem the right way.
==========
The Art of Doing Science and Engineering (Richard W. Hamming)
- Your Highlight on Location 890-893 | Added on Friday, November 13, 2026 10:08:19 PM

Luck favors the prepared mind. If you do not work on important problems, it is unlikely you will do important work.
==========`;

const SAMPLE_WEREAD_ZH = `《置身事内：中国政府与经济发展》
兰小欢
◆ 第一章 地方政府的权力与事务
>> 事权划分的三大理论：公共服务的规模经济、信息复杂性、激励相容。
2026/11/20 发表想法
这三条不仅解释财政分权，几乎可以拿来分析任何大公司里的组织边界问题。
原文：实事求是地说，很多问题没有一劳永逸的制度解法，只能在集权与分权之间动态平衡。
◆ 第八章 总结：政府与经济发展
>> 生活过得好一点，比大多数宏大更宏大。
-- 来自微信读书`;

const SAMPLE_WEREAD_EN = `《Designing Data-Intensive Applications》
Martin Kleppmann
◆ Chapter 1 Reliable, Scalable, and Maintainable Applications
>> Reliability means continuing to work correctly, even when things go wrong.
2026/11/20 发表想法
The distinction between faults and failures is worth linking to my distributed systems MOC.
原文：A fault is usually defined as one component of the system deviating from its spec, whereas a failure is when the system as a whole stops providing the required service.
-- 来自微信读书`;

const SAMPLE_TONE_ZH = `在当今快速发展的时代，读完《置身事内》真是发人深省！不仅如此，这本书深刻揭示了地方财政与经济发展的底层逻辑！值得注意的是，土地财政是一把双刃剑，它既推动了城市化，又带来了债务挑战，总而言之，这是一本值得每一个人反复品读的佳作！`;

const SAMPLE_TONE_EN = `In today's fast-paced world, this book truly delves into the rich tapestry of human decision-making! Furthermore, it is worth noting that habit formation is a double-edged sword that acts as a game-changer for productivity! In conclusion, it is a testament to the power of small daily changes!`;

const TOOLS_ZH: ToolMeta[] = [
  {
    slug: "kindle-to-obsidian",
    badge: "Kindle → Obsidian",
    updatedAt: SITE_UPDATED_AT,
    title: "免费在线 Kindle My Clippings.txt 转 Obsidian Markdown 转换器",
    shortTitle: "Kindle 划线转 Obsidian",
    description:
      "100% 浏览器本地离线解析 Kindle My Clippings.txt：自动按书分组、去重，一键生成带 YAML frontmatter、diandian_id、受管区块防覆盖标记与 Obsidian Callout 样式的 Markdown 文件。",
    keywords: [
      "Kindle My Clippings.txt 转 Obsidian",
      "Kindle 划线导出 Markdown 在线工具",
      "Kindle highlights to Obsidian free tool",
    ],
    privacyBanner: "🔒 100% 浏览器本地解析：你选择或粘贴的 My Clippings.txt 绝不会上传到任何服务器。",
    sampleInput: SAMPLE_KINDLE_ZH,
    faqs: [
      {
        q: "从哪里找到 Kindle 的 My Clippings.txt？",
        a: "用数据线把 Kindle 连到电脑，打开 Kindle 磁盘中的 documents 文件夹，里面就能看到 My Clippings.txt，直接拖进或粘贴到上方文本框即可转换。",
      },
      {
        q: "上传的 My Clippings.txt 会发到你们服务器吗？",
        a: "绝不上传。整个解析、去重和 Markdown 生成全部在你的浏览器本地 JavaScript 内存中完成，断网也能正常使用。",
      },
      {
        q: "如果我有几十本书、想自动合并进本地书库和微信读书划线怎么弄？",
        a: "免费下载开源桌面端点点读书（diandianreading），可一键整库导入 My Clippings.txt 自动去重进本机 SQLite FTS5，并实现改名追踪与受管区块无损批量同步到 Obsidian。",
      },
    ],
  },
  {
    slug: "weread-to-obsidian-formatter",
    badge: "微信读书 → Obsidian",
    updatedAt: SITE_UPDATED_AT,
    title: "免费在线微信读书笔记转 Obsidian Callout & Markdown 格式化器",
    shortTitle: "微信读书笔记格式化器",
    description:
      "把微信读书 App 复制/导出的纯文本笔记一键转换为结构清晰的 Obsidian Markdown：自动识别书名、章节标题、划线与个人想法，输出 YAML Frontmatter、Callout 与受管区块防覆盖结构。",
    keywords: [
      "微信读书笔记转 Obsidian Markdown",
      "微信读书导出 Callout 格式化工具",
      "WeRead notes to Obsidian formatter",
    ],
    privacyBanner: "🔒 100% 浏览器本地运行：粘贴的微信读书划线与个人想法仅在本地转换，零云端传输。",
    sampleInput: SAMPLE_WEREAD_ZH,
    faqs: [
      {
        q: "支持解析微信读书 App 哪种导出格式？",
        a: "支持微信读书 App「导出笔记 → 复制到剪贴板」生成的标准纯文本格式（包含《书名》、◆ 章节、>> 划线、发表想法与原文段落）。",
      },
      {
        q: "想全自动批量同步整个微信读书书架而不手工复制粘贴怎么办？",
        a: "可以使用免费开源桌面端点点读书（diandianreading），支持微信读书书架与笔记本增量同步、自动去重与受管区块无损导出到 Obsidian Vault。",
      },
    ],
  },
  {
    slug: "ai-tone-checker",
    badge: "去 AI 味 × STYLE.md",
    updatedAt: SITE_UPDATED_AT,
    title: "免费在线「去 AI 味」书评体检 & STYLE.md 写作准则生成器",
    shortTitle: "去 AI 味体检 & STYLE.md 生成器",
    description:
      "纯浏览器离线检测书评/长文中的高频“AI 腔”套话（不仅如此、总而言之、深刻揭示、双刃剑、delve into 等）与长句过载，给出人味评分与修改建议，并一键生成点点读书可直接热加载的 STYLE.md。",
    keywords: [
      "去 AI 味 检测工具",
      "书评 AI 腔 体检",
      "STYLE.md 写作风格模板生成",
      "anti-AI cliché checker",
    ],
    privacyBanner: "🔒 100% 浏览器本地规则分析：草稿内容不经过任何外部模型或服务器。",
    sampleInput: SAMPLE_TONE_ZH,
    faqs: [
      {
        q: "生成的 STYLE.md 怎么在点点读书里使用？",
        a: "下载或复制生成的 STYLE.md 放入点点读书本地工作目录（或在创作工作台中直接编辑），twin-context 插件会在每轮 AI 伴读和书评起草前自动热加载你的风格底线。",
      },
      {
        q: "为什么去掉这些套话之后文章立刻像真人写的？",
        a: "大模型经过对齐训练后极易高频输出宏大过渡词与鸡汤总结；显式禁掉空洞连接词并强制以具体引文和短句开头，能显著提升文章的真实感与可读性。",
      },
    ],
  },
];

const TOOLS_EN: ToolMeta[] = [
  {
    slug: "kindle-to-obsidian",
    badge: "Kindle → Obsidian",
    updatedAt: SITE_UPDATED_AT,
    title: "Free Offline Kindle My Clippings.txt to Obsidian Markdown Converter",
    shortTitle: "Kindle to Obsidian Converter",
    description:
      "Convert Kindle My Clippings.txt to clean Obsidian Markdown 100% locally in your browser: groups by book, deduplicates highlights, and generates YAML frontmatter, diandian_id, managed blocks, and Callouts.",
    keywords: [
      "Kindle My Clippings.txt to Obsidian",
      "convert Kindle highlights to Markdown offline",
      "free Kindle Obsidian converter",
    ],
    privacyBanner: "🔒 100% browser-local processing: your My Clippings.txt file never leaves your device.",
    sampleInput: SAMPLE_KINDLE_EN,
    faqs: [
      {
        q: "Where do I find My Clippings.txt on my Kindle?",
        a: "Connect your Kindle via USB, open the documents/ folder on the Kindle drive, and select or paste My Clippings.txt into the box above.",
      },
      {
        q: "Is my clippings file uploaded to a server?",
        a: "Never. All parsing, deduplication, and Markdown formatting happen strictly in browser memory—even with your network disconnected.",
      },
      {
        q: "How do I combine Kindle clippings with WeRead, local EPUBs, and AI search?",
        a: "Download diandianreading (MIT open source) to import My Clippings.txt into a unified local SQLite FTS5 library with cross-book AI Q&A and lossless Obsidian batch syncing.",
      },
    ],
  },
  {
    slug: "weread-to-obsidian-formatter",
    badge: "WeRead → Obsidian",
    updatedAt: SITE_UPDATED_AT,
    title: "Free Offline WeRead Notes to Obsidian Callout & Markdown Formatter",
    shortTitle: "WeRead to Obsidian Formatter",
    description:
      "Turn exported WeRead plain-text notes into structured Obsidian Markdown locally in your browser—auto-detecting chapters, highlights, and personal thoughts with Callout blocks and managed-block markers.",
    keywords: [
      "WeRead notes to Obsidian Markdown",
      "WeRead highlight formatter online",
      "Obsidian Callout book notes generator",
    ],
    privacyBanner: "🔒 100% browser-local formatting: your notes stay strictly on your machine.",
    sampleInput: SAMPLE_WEREAD_EN,
    faqs: [
      {
        q: "Which WeRead export format works best here?",
        a: "Paste text copied directly from WeRead's Export Notes action (including book title, ◆ chapter headings, >> highlights, and personal thoughts).",
      },
      {
        q: "Can I automate full-shelf WeRead to Obsidian syncing instead of pasting?",
        a: "Yes—use the free open-source desktop app diandianreading for incremental WeRead shelf/highlight sync and lossless managed-block Obsidian export.",
      },
    ],
  },
  {
    slug: "ai-tone-checker",
    badge: "Anti-Cliché × STYLE.md",
    updatedAt: SITE_UPDATED_AT,
    title: "Free Offline Anti-AI Cliché Checker & STYLE.md Voice Generator",
    shortTitle: "AI Cliché Checker & STYLE.md",
    description:
      "Detect high-frequency English & Chinese AI clichés (delve into, tapestry, furthermore, in conclusion, etc.) offline in your browser and generate a plain-text STYLE.md file ready for diandianreading.",
    keywords: [
      "AI cliché checker free offline",
      "remove AI tone book review",
      "STYLE.md AI writing voice generator",
    ],
    privacyBanner: "🔒 100% local heuristic analysis: your draft is never sent to any external API.",
    sampleInput: SAMPLE_TONE_EN,
    faqs: [
      {
        q: "How do I use the generated STYLE.md inside diandianreading?",
        a: "Save STYLE.md into your diandianreading workspace (or edit it inside the Writing Studio). The twin-context plugin hot-mounts it before every drafting turn.",
      },
      {
        q: "Does this tool work for both English and Chinese drafts?",
        a: "Yes—the local pattern engine checks both Chinese and English AI-sounding transitions, grandiose metaphors, exclamation spam, and overly dense sentences.",
      },
    ],
  },
];

export const TOOLS_BY_LANG: Record<Lang, ToolMeta[]> = {
  zh: TOOLS_ZH,
  en: TOOLS_EN,
};

export function getTool(lang: Lang, slug: ToolSlug): ToolMeta {
  const found = TOOLS_BY_LANG[lang].find((t) => t.slug === slug);
  if (!found) throw new Error(`Unknown tool slug "${slug}" for lang "${lang}"`);
  return found;
}
