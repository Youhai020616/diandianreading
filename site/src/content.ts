import type { GuideSlug } from "./guides-types";
import type { Lang } from "./i18n";
import type { DesktopOS } from "./installerDevice";
import { IMG, type Shot } from "./media";
import { INSTALLERS, LICENSE_URL, PLUGINS_URL, RELEASES_URL, REPO, SECURITY_URL, VERSION } from "./siteConfig";

export { INSTALLERS, LICENSE_URL, PLUGINS_URL, RELEASES_URL, REPO, SECURITY_URL, VERSION, type Shot };

export interface Feature {
  id: string;
  num: string;
  title: string;
  lede: string;
  points: string[];
  shots: Shot[];
  /** "split": text beside the picture. "wide": text above a full-width picture. */
  layout: "split" | "wide";
  guideSlug?: GuideSlug;
  guideCta?: string;
}

/** A headline line made of plain and highlighted runs. */
export type TitleLine = Array<{ text: string; mark?: boolean }>;

export interface SiteCopy {
  meta: { title: string; description: string };
  nav: {
    features: string;
    guides: string;
    tools: string;
    compare: string;
    developers: string;
    faq: string;
    download: string;
    langLabel: string;
  };
  hero: {
    eyebrow: string;
    title: TitleLine[];
    lede: string;
    download: string;
    source: string;
    meta: string;
    dayAlt: string;
    nightAlt: string;
    lampOff: string;
    lampOn: string;
    noteDay: string;
    noteNight: string;
  };
  fragments: { eyebrow: string; title: string; notes: string[]; answer: string; flow: string[]; flowLabel: string };
  features: { title: string; items: Feature[] };
  guidesShowcase: {
    eyebrow: string;
    title: string;
    lede: string;
    allGuides: string;
    compareCta: string;
  };
  dev: {
    eyebrow: string;
    title: string;
    lede: string;
    notePrefix: string;
    noteSuffix: string;
    button: string;
    guideLink: string;
    code: string;
  };
  download: {
    title: string;
    meta: string;
    all: string;
    recommended: string;
    fallback: string;
    chooseMac: string;
    checkCPU: string;
    install: Record<DesktopOS, string>;
    firstLaunch: string;
  };
  faq: { title: string; items: Array<{ q: string; a: string }> };
  footer: {
    tagline: string;
    guides: string;
    compare: string;
    llms: string;
    releases: string;
    security: string;
    license: string;
    linksLabel: string;
  };
}

const pluginCode = (description: string, registerNote: [string, string]) => `// plugins/my-plugin/index.mjs
import { defineTool } from "@deepseek-ai/dsh-tools";

export const name = "my-plugin";
export const inject = ["tools"];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "my_tool",
      description: "${description}",
      parameters: { query: { type: "string" } },
      async execute(args) {
        return { echo: args.query ?? "" };
      },
    }),
  );
}

// ${registerNote[0]}
// ${registerNote[1]}`;

const ZH: SiteCopy = {
  meta: {
    title: "点点读书 (diandianreading) · 开源个人读书创作发布工作台（微信读书 / Kindle / AI 伴读 / Obsidian）",
    description:
      "点点读书（diandianreading）是一款免费开源（MIT）的跨平台桌面端个人读书、AI 伴读与创作发布工作台（macOS / Windows / Linux）。把搜书、传微信读书与 Kindle、本地双语 EPUB 阅读、跨书问 AI、去 AI 味写作、小红书 3:4 书封配图和无损导出 Obsidian 收进同一张书桌。",
  },
  nav: {
    features: "功能",
    guides: "指南",
    tools: "工具",
    compare: "对比",
    developers: "开发者",
    faq: "常见问题",
    download: "下载",
    langLabel: "切换语言",
  },
  hero: {
    eyebrow: "DIANDIAN READING · 点点读书 · 开源桌面工作台",
    title: [[{ text: "个人读书" }], [{ text: "创作发布", mark: true }, { text: "工作台" }]],
    lede:
      "点点读书（diandianreading）是一款免费开源（MIT）的本地优先桌面应用：把找书、传微信读书或 Kindle、本地双语 EPUB 阅读、划线、跨书问 AI、去 AI 味写作、小红书出图与无损导出 Obsidian 收进一张书桌。前一步留下的划线和想法，直接成为下一步的素材。",
    download: "下载桌面版",
    source: "在 GitHub 查看源码",
    meta: `v${VERSION} · macOS · Windows · Linux · 免费开源（MIT） · 本地 SQLite`,
    dayAlt: "点点读书的搜书页、右侧微信读书和 AI 伴读面板（白天模式）",
    nightAlt: "同一画面的夜读模式",
    lampOff: "拉绳关灯，切换夜读模式",
    lampOn: "拉绳开灯，切换白天模式",
    noteDay: "拉一下灯绳\n切换夜读 →",
    noteNight: "再拉一下\n开灯 →",
  },
  fragments: {
    eyebrow: "为什么做点点读书",
    title: "以前，一本书要经过六七个工具。",
    notes: [
      "去书源网站找书",
      "想办法传进微信读书或 Kindle",
      "复制段落，贴进聊天窗口问 AI",
      "忍受满屏「AI 腔」的总结",
      "打开排版工具做小红书配图",
      "再整理一遍，塞进 Obsidian",
    ],
    answer: "现在，它们在同一张书桌上。",
    flow: ["找书", "传书", "阅读", "问 AI", "写作", "出图", "沉淀"],
    flowLabel: "使用流程",
  },
  features: {
    title: "主要功能",
    items: [
      {
        id: "search",
        num: "01",
        title: "搜书与下载",
        lede: "登录一次，之后只管找书。",
        points: [
          "在右侧内置浏览器登录你自己的 Z-Library 账号，登录状态自动同步。",
          "按书名、作者、ISBN 搜索，按格式和排序筛选，随时看到当天剩余的下载次数。",
          "书籍详情页一键在右侧打开豆瓣评分和书评。",
        ],
        shots: [{ ...IMG.search, alt: "搜书结果：格式和排序筛选、当天剩余下载次数" }],
        layout: "split",
        guideSlug: "zlibrary-to-weread-kindle",
        guideCta: "查看搜书与传书指南 →",
      },
      {
        id: "send",
        num: "02",
        title: "一键传到微信读书或 Kindle",
        lede: "下载好的书，留在你习惯的地方读。",
        points: [
          "EPUB / PDF / MOBI / AZW3 / TXT 一键传进微信读书书架。",
          "网页版微信读书没有传书接口：第一次传书时扫码开通传书通道，扫完自动接着上传那本书。",
          "也可以通过邮件推送到 Kindle，邮箱授权码用系统钥匙串加密保存。",
        ],
        shots: [{ ...IMG.send, alt: "微信读书传书通道与 Kindle 邮件推送" }],
        layout: "split",
        guideSlug: "zlibrary-to-weread-kindle",
        guideCta: "了解传微信读书与 Kindle 细节 →",
      },
      {
        id: "read",
        num: "03",
        title: "两种阅读方式，内置中英互译",
        lede: "右边读微信读书网页版，或者在本地慢慢读。",
        points: [
          "右侧内置浏览器直接读微信读书网页版，不同账号的 Cookie 互相隔离；选中文字可存为笔记、发给问点点或写进草稿。",
          "本地 EPUB 阅读器逐段中英互译：自动识别原文语言，用 DeepL 或你配置的大模型翻译，译文缓存在本地。",
          "划线 5 种颜色、写想法、划词翻译；日夜模式、9 套配色和纸张质感随时切换。",
        ],
        shots: [
          { ...IMG.reader, alt: "本地阅读器：中文原文与英文译文对照" },
          { ...IMG.themes, alt: "划词工具条、夜间模式、主题面板与划词翻译" },
        ],
        layout: "wide",
        guideSlug: "bilingual-epub-reader",
        guideCta: "查看本地双语 EPUB 阅读指南 →",
      },
      {
        id: "ask",
        num: "04",
        title: "AI 伴读「问点点」",
        lede: "它记得你划过什么、想过什么。",
        points: [
          "能读你右侧正在看的页面；微信读书网页版这类图片式渲染的页面，先在本机用 macOS 自带的文字识别读出这一屏。",
          "检索你书库里的旧划线和想法，做跨书对照和讲解，比如「和我读过的书碰一碰」。",
          "几本书、网页和草稿可以放进同一个主题空间，一起当作上下文。",
        ],
        shots: [{ ...IMG.ask, alt: "问点点把《窄门》和你在其他书里的划线做对照" }],
        layout: "split",
        guideSlug: "weread-to-obsidian",
        guideCta: "了解跨书检索与知识沉淀工作流 →",
      },
      {
        id: "write",
        num: "05",
        title: "从读书笔记到小红书、公众号",
        lede: "像你本人动笔，而不是像一个聊天机器人。",
        points: [
          "划线一键写入草稿，或让 AI 读完一本书的全部划线和想法，起草一篇书评。",
          "创作工作台保留 AI 原稿和你的每一次修改；从你的改动里提炼写作习惯，经你确认后写进 STYLE.md。",
          "生成 3:4 小红书配图（4 种版式、5 套配色、自动匹配真实书封），或复制富文本，到右侧打开的小红书、公众号后台粘贴发布。",
        ],
        shots: [{ ...IMG.visual, alt: "小红书配图工坊：书封首图版式，自动匹配真实书封" }],
        layout: "split",
        guideSlug: "ai-reading-writing-xiaohongshu",
        guideCta: "查看去 AI 味写作与小红书配图指南 →",
      },
      {
        id: "obsidian",
        num: "06",
        title: "一键导出到 Obsidian",
        lede: "读过的书，沉淀成你自己的知识库。",
        points: [
          "划线和想法存在本机 SQLite，支持中英文全文检索；内置微信读书书架/划线增量同步与 Kindle 导入。",
          "一本书的笔记、书架索引或草稿一键导出为 Markdown；受管区块无损合并保留你的手写双链，非受管改动会另存冲突副本，绝不覆盖。",
          "桌面上的小金毛每天推一条旧划线给你，⌘⇧D 随手摘录剪贴板里的句子。",
        ],
        shots: [{ ...IMG.obsidian, alt: "左边是点点读书的阅读笔记，右边是导出到 Obsidian 的同一本书" }],
        layout: "wide",
        guideSlug: "weread-to-obsidian",
        guideCta: "查看微信读书无损导出 Obsidian 完整指南 →",
      },
    ],
  },
  guidesShowcase: {
    eyebrow: "深度场景指南与方案对比",
    title: "按你的真实阅读场景，直接上手",
    lede: "每篇指南都包含分步操作、工具对比表与常见问题，帮你快速评估并跑通自己的读书工作流。",
    allGuides: "浏览全部指南",
    compareCta: "点点读书 vs 拼装工具链对比",
  },
  dev: {
    eyebrow: "给开发者 · 基于 DeepSeek Harness",
    title: "兼容 Harness 插件生态",
    lede: "点点读书的 AI 能力都是 Harness 原生插件。照同样的格式写一个，登记一行就能加载。",
    notePrefix: "出于安全，默认关闭了 shell、workflow 等自带能力，原因见",
    noteSuffix: "。",
    button: "看看 5 个现成插件",
    guideLink: "阅读插件开发与安全架构指南 →",
    code: pluginCode("告诉模型这个工具做什么", ["最后在 pluginEntries 里登记一行", "（electron/agent/supervisor.ts）"]),
  },
  download: {
    title: "下载点点读书",
    meta: `v${VERSION} · 预发布版`,
    recommended: "本机推荐",
    fallback: "GitHub 备用下载",
    chooseMac: "已识别为 Mac，可在「关于本机」查看芯片后选择。",
    checkCPU: "此系统提供 x64 安装包，请确认电脑使用 Intel 或 AMD 64 位处理器。",
    all: "全部版本",
    install: {
      macOS: "在「关于本机」查看芯片型号。打开对应的 DMG，把「点点读书」拖入「应用程序」。",
      Windows: "运行下载的 x64 安装程序（.exe）。",
      Linux: "在文件属性中允许 AppImage 作为程序执行，然后双击打开。",
    },
    firstLaunch: "要使用 AI 伴读，请在左下角「模型」填入 DeepSeek 或兼容 OpenAI 接口的 API Key。",
  },
  faq: {
    title: "常见问题",
    items: [
      {
        q: "为什么提示「无法验证开发者」或「已损坏」？",
        a: "安装包还没有经过 Apple 签名和公证（安装包内也附带了「打不开怎么办.txt」）。先打开一次，再到「系统设置 → 隐私与安全性」点「仍要打开」；如提示已损坏，可在终端执行 xattr -cr \"/Applications/点点读书.app\"（权限不足时前面加 sudo）。",
      },
      {
        q: "支持哪些电脑？",
        a: "支持 Apple Silicon 和 Intel Mac，以及使用 Intel 或 AMD 64 位处理器的 Windows 和 Linux 电脑。图像文字识别和从本机浏览器导入登录状态目前仅支持 macOS；其他系统可直接在应用内登录。",
      },
      {
        q: "需要准备什么？",
        a: "一个 DeepSeek 或任意 OpenAI 兼容接口的 API Key。搜书需要你自己的 Z-Library 账号，传微信读书需要扫码开通传书通道，推送 Kindle 需要一个发件邮箱。书源组件和 AI 引擎需要的 Node.js 都已内置。",
      },
      {
        q: "我的数据存在哪里？",
        a: "书库、划线、草稿和修改记录存在你电脑上的 SQLite；阅读画像和写作风格是两份本地文本文件。使用 AI 功能时，相关内容会发送给你自己配置的模型服务，详见 SECURITY.md。",
      },
      {
        q: "点点读书和手机上的「点点阅读」「点点穿书」「十点读书」有关系吗？",
        a: "没有关系。点点读书（diandianreading）是一款免费开源（MIT）的跨平台桌面端个人读书、AI 伴读与 Obsidian 创作工作台，官网为 diandianreading.com，与网文小说或听书 App 无关。",
      },
      { q: "收费吗？", a: "应用免费，以 MIT 协议开源。模型调用按你自己的服务商计费。" },
    ],
  },
  footer: {
    tagline: "点点读书 (diandianreading) · 开源个人读书创作发布工作台",
    guides: "场景指南",
    compare: "方案对比",
    llms: "llms.txt",
    releases: "Releases",
    security: "安全说明",
    license: "MIT 协议",
    linksLabel: "页脚链接",
  },
};

const EN: SiteCopy = {
  meta: {
    title: "diandianreading (点点读书) · Open-Source Desktop Studio for AI Reading, Bilingual EPUB & Obsidian",
    description:
      "diandianreading (点点读书) is a free, MIT-licensed desktop studio (macOS, Windows, Linux) uniting ebook routing to WeRead & Kindle, local bilingual EPUB reading, cross-book AI co-reading, STYLE.md writing, 3:4 book cards, and lossless Obsidian export.",
  },
  nav: {
    features: "Features",
    guides: "Guides",
    tools: "Tools",
    compare: "Compare",
    developers: "Developers",
    faq: "FAQ",
    download: "Download",
    langLabel: "Switch language",
  },
  hero: {
    eyebrow: "DIANDIAN READING · 点点读书 · OPEN-SOURCE DESKTOP STUDIO",
    title: [[{ text: "A personal studio for" }], [{ text: "reading, " }, { text: "writing & publishing", mark: true }]],
    lede:
      "diandianreading (点点读书) is a free, MIT-licensed, local-first desktop app that brings finding books, routing to WeRead or Kindle, bilingual EPUB reading, highlighting, cross-book AI Q&A, voice-preserving writing, book-cover cards, and lossless Obsidian export onto one desk.",
    download: "Download the desktop app",
    source: "View source on GitHub",
    meta: `v${VERSION} · macOS · Windows · Linux · Free, open source (MIT) · Chinese interface`,
    dayAlt: "diandianreading discover page, WeRead web reader, and AI reading companion (day mode)",
    nightAlt: "The same screen in night-reading mode",
    lampOff: "Pull the cord to turn the lamp off and switch to night reading",
    lampOn: "Pull the cord to turn the lamp on and switch to day mode",
    noteDay: "Pull the cord\nfor night reading →",
    noteNight: "Pull again\nfor the lights →",
  },
  fragments: {
    eyebrow: "Why diandianreading",
    title: "A book used to pass through six or seven tools.",
    notes: [
      "Hunt for the book on a book-source site",
      "Find a way to get it onto WeRead or Kindle",
      "Copy passages into a chat window to ask AI",
      "Put up with summaries that sound like AI",
      "Open a design tool for Xiaohongshu images",
      "Tidy it all up again for Obsidian",
    ],
    answer: "Now they share one desk.",
    flow: ["Find", "Send", "Read", "Ask AI", "Write", "Design", "Keep"],
    flowLabel: "Workflow",
  },
  features: {
    title: "Features",
    items: [
      {
        id: "search",
        num: "01",
        title: "Find and download books",
        lede: "Log in once, then just look for books.",
        points: [
          "Log in to your own Z-Library account in the built-in browser on the right; the session syncs automatically.",
          "Search by title, author or ISBN, filter by format and sort order, and see how many downloads you have left today.",
          "Open a book's Douban rating and reviews in the right-hand browser with one click.",
        ],
        shots: [{ ...IMG.search, alt: "Search results with format and sort filters and today's remaining downloads" }],
        layout: "split",
        guideSlug: "zlibrary-to-weread-kindle",
        guideCta: "Read book search & routing guide →",
      },
      {
        id: "send",
        num: "02",
        title: "Send books to WeRead or Kindle",
        lede: "Read your downloads wherever you already read.",
        points: [
          "Send EPUB / PDF / MOBI / AZW3 / TXT files to your WeRead shelf in one click.",
          "WeRead's web version has no upload API: the first upload shows a QR code, and once you scan it the book you were sending uploads right after.",
          "Or email books to your Kindle; the mailbox authorization code is encrypted with the system keychain.",
        ],
        shots: [{ ...IMG.send, alt: "WeRead upload channel and Kindle email delivery" }],
        layout: "split",
        guideSlug: "zlibrary-to-weread-kindle",
        guideCta: "See WeRead & Kindle setup details →",
      },
      {
        id: "read",
        num: "03",
        title: "Two ways to read, with Chinese–English translation",
        lede: "Read WeRead's web version on the right, or take your time locally.",
        points: [
          "The built-in browser on the right opens WeRead's web reader directly, with each account's cookies kept apart; select text to save a note, ask 问点点 or drop it into a draft.",
          "The local EPUB reader translates paragraph by paragraph between Chinese and English: it detects the source language, uses DeepL or your configured model, and caches translations locally.",
          "Highlights in 5 colors, notes and selection translation; day and night modes, 9 color themes and paper textures.",
        ],
        shots: [
          { ...IMG.reader, alt: "Local reader with the Chinese original and its English translation" },
          { ...IMG.themes, alt: "Selection toolbar, night mode, theme panel and selection translation" },
        ],
        layout: "wide",
        guideSlug: "bilingual-epub-reader",
        guideCta: "Explore the bilingual EPUB reader guide →",
      },
      {
        id: "ask",
        num: "04",
        title: "AI reading companion 问点点",
        lede: "It remembers what you highlighted and what you thought.",
        points: [
          "Reads the page open on the right; image-rendered pages such as WeRead's web reader are first read on your Mac with macOS's built-in text recognition.",
          "Searches your past highlights and thoughts to compare and explain ideas across books, e.g. “compare with books I've read”.",
          "Put several books, web pages and drafts into one topic notebook to use them together as context.",
        ],
        shots: [{ ...IMG.ask, alt: "问点点 comparing 《窄门》 with highlights from your other books" }],
        layout: "split",
        guideSlug: "weread-to-obsidian",
        guideCta: "See cross-book search & Obsidian workflow →",
      },
      {
        id: "write",
        num: "05",
        title: "From reading notes to Xiaohongshu and WeChat posts",
        lede: "Sounds like you wrote it, not like a chatbot.",
        points: [
          "Send a highlight to a draft, or let the AI read all of a book's highlights and thoughts and draft a review.",
          "The writing studio keeps the AI's original and every revision you make; it suggests writing habits drawn from your edits, and the ones you accept go into STYLE.md.",
          "Make 3:4 Xiaohongshu images (4 layouts, 5 color themes, real book covers matched automatically), or copy rich text and paste it into Xiaohongshu or the WeChat Official Accounts dashboard in the right-hand browser.",
        ],
        shots: [{ ...IMG.visual, alt: "Xiaohongshu image studio: cover layout with the real book cover" }],
        layout: "split",
        guideSlug: "ai-reading-writing-xiaohongshu",
        guideCta: "Read STYLE.md writing & visual studio guide →",
      },
      {
        id: "obsidian",
        num: "06",
        title: "One-click export to Obsidian",
        lede: "Turn what you've read into your own knowledge base.",
        points: [
          "Highlights and thoughts live in a local SQLite database with Chinese and English full-text search; sync WeRead shelves/highlights and import Kindle clippings too.",
          "Export book notes, a Bookshelf Index, or drafts as Markdown in one click; lossless managed-block merging preserves your handwritten wikilinks, with conflict copies instead of silent overwrites.",
          "The desktop golden retriever brings back one old highlight a day, and ⌘⇧D captures whatever sentence is on your clipboard.",
        ],
        shots: [{ ...IMG.obsidian, alt: "Reading notes in diandianreading (left) and the same book exported to Obsidian (right)" }],
        layout: "wide",
        guideSlug: "weread-to-obsidian",
        guideCta: "Read lossless WeRead & Kindle to Obsidian guide →",
      },
    ],
  },
  guidesShowcase: {
    eyebrow: "WORKFLOW GUIDES & COMPARISONS",
    title: "Deep guides for every step of your reading stack",
    lede: "Explore concrete walkthroughs, side-by-side comparison tables, and security architecture docs grounded in the real desktop app.",
    allGuides: "Browse all guides",
    compareCta: "Compare vs DIY reading stacks",
  },
  dev: {
    eyebrow: "For developers · built on DeepSeek Harness",
    title: "Compatible with Harness plugins",
    lede: "diandianreading's AI features are native Harness plugins. Write one in the same format and register it with one line to load it.",
    notePrefix: "For safety, built-in capabilities such as shell and workflow are off by default; see",
    noteSuffix: " for why.",
    button: "See the 5 built-in plugins",
    guideLink: "Read plugin development & security guide →",
    code: pluginCode("Tell the model what this tool does", ["Then register it with one line in pluginEntries", "(electron/agent/supervisor.ts)"]),
  },
  download: {
    title: "Download diandianreading",
    meta: `v${VERSION} · Pre-release`,
    recommended: "For this device",
    fallback: "Download from GitHub",
    chooseMac: "Mac detected. Check your chip in About This Mac to choose a download.",
    checkCPU: "The installer for this system requires a 64-bit Intel or AMD processor.",
    all: "All releases",
    install: {
      macOS: "Check your chip in About This Mac. Open the matching DMG and drag 点点读书 to Applications.",
      Windows: "Run the downloaded x64 installer (.exe).",
      Linux: "Mark the AppImage as executable in its file properties, then open it.",
    },
    firstLaunch: "To use the AI companion, add a DeepSeek or OpenAI-compatible API key under 模型 (Model) in the bottom-left corner.",
  },
  faq: {
    title: "FAQ",
    items: [
      {
        q: "Why does macOS say it can't verify the developer or the app is damaged?",
        a: "The installer is not yet signed or notarized by Apple (the DMG also includes a quick guide inside). Try to open it once, then click Open Anyway in System Settings → Privacy & Security, or run xattr -cr \"/Applications/点点读书.app\" in Terminal (prefix with sudo if prompted for permissions).",
      },
      {
        q: "Is the app in English?",
        a: "Not yet: the interface is in Chinese. The local reader translates books both ways between Chinese and English, and SQLite FTS5 search, AI Q&A, and Obsidian export work cleanly with English content.",
      },
      {
        q: "Which computers are supported?",
        a: "Installers are available for Apple Silicon and Intel Macs, and for Windows and Linux PCs with 64-bit Intel or AMD processors. Image-based page OCR and importing a local browser profile are available on macOS. On other platforms you can sign in using the built-in browser.",
      },
      {
        q: "What do I need?",
        a: "A DeepSeek or OpenAI-compatible API key. Searching needs your own Z-Library account, sending to WeRead needs a QR scan, and Kindle delivery needs a sending mailbox. The book-source component and the Node.js the AI engine needs are bundled.",
      },
      {
        q: "Where is my data stored?",
        a: "Your library, highlights, drafts and revision history are in SQLite on your computer; your reading profile and writing style are two local text files. When you use AI features, the relevant content is sent to the model provider you configured; see SECURITY.md.",
      },
      {
        q: "How is diandianreading (点点读书) different from similarly named Chinese mobile apps?",
        a: "diandianreading is an independent, free, MIT-licensed desktop studio for reading, AI co-reading, writing, and Obsidian knowledge management at diandianreading.com. It is unrelated to mobile web-novel or audio-summary apps.",
      },
      { q: "Does it cost anything?", a: "The app is free and open source under the MIT License. Model usage is billed by your own provider." },
    ],
  },
  footer: {
    tagline: "diandianreading (点点读书) · Open-source personal studio for reading, writing & publishing",
    guides: "Guides",
    compare: "Compare",
    llms: "llms.txt",
    releases: "Releases",
    security: "Security",
    license: "MIT License",
    linksLabel: "Footer links",
  },
};

export const COPY: Record<Lang, SiteCopy> = { zh: ZH, en: EN };
export const META: Record<Lang, SiteCopy["meta"]> = { zh: ZH.meta, en: EN.meta };
