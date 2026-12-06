import { IMG } from "./media";
import { SITE_UPDATED_AT } from "./siteConfig";
import type { GuideArticle } from "./guides-types";

export const GUIDES_ZH: GuideArticle[] = [
  {
    slug: "weread-to-obsidian",
    category: "知识库沉淀",
    badge: "微信读书 × Obsidian",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 5,
    title: "微信读书同步划线并无损导出 Obsidian 完整指南",
    shortTitle: "微信读书无损导出 Obsidian",
    description:
      "使用免费开源桌面应用点点读书（diandianreading），一站式同步微信读书书架与划线、导入 Kindle My Clippings.txt、通过 SQLite FTS5 跨书检索与 AI 伴读，并以受管区块无损合并方式安全导出至 Obsidian。",
    keywords: [
      "微信读书 导出 Obsidian",
      "微信读书 同步 笔记",
      "Obsidian 读书笔记模板",
      "Kindle 划线导出 Obsidian",
      "点点读书 Obsidian",
    ],
    directAnswer:
      "点点读书（diandianreading）是一款免费开源（MIT）的跨平台桌面工作台（macOS / Windows / Linux）。它内置微信读书书架与划线同步、Kindle My Clippings.txt 导入、本机 SQLite 中英文全文检索（FTS5）和一键导出 Obsidian 功能。导出采用受管区块（<!-- diandian:start --> 至 <!-- diandian:end -->）无损合并与 frontmatter diandian_id 追踪机制：你在 Obsidian 中移动文件、改名或手写双链思考都不会被覆盖，遇到外部非受管修改还会自动生成 .diandian-conflict.md 冲突副本。",
    keyFacts: [
      { label: "同步来源", value: "微信读书书架与划线 · Kindle My Clippings.txt · 本地 EPUB 划线" },
      { label: "保护机制", value: "受管区块无损合并 + frontmatter diandian_id 改名追踪 + 冲突副本防覆盖" },
      { label: "模板能力", value: "Callout / 经典 / 自定义变量模板 + 5 色划线标签 + 书架总览索引 + Daily Notes" },
      { label: "数据存储", value: "100% 本地 SQLite + Markdown，单向安全导出，不向任何第三方云端同步" },
    ],
    heroShot: {
      ...IMG.obsidian,
      alt: "左侧为点点读书本地阅读笔记与划线管理，右侧为一键导出至 Obsidian 的同书 Markdown 笔记",
    },
    comparison: {
      caption: "微信读书导出 Obsidian 常见方案对比",
      headers: ["对比项", "点点读书（桌面工作台）", "单独使用社区插件", "手动复制粘贴"],
      rows: [
        ["微信读书书架 & 划线增量同步", "内置状态识别（新增/更新/已同步）与去重，支持同步后自动推送 Obsidian", "支持扫码同步微信读书划线与模板", "完全手工整理，极易重复"],
        ["融合 Kindle & 本地 EPUB 笔记", "统一汇总到同一本地 SQLite FTS5 书库，再按统一模板导出 Obsidian", "仅覆盖微信读书，Kindle/EPUB 需另装插件", "多处分散"],
        ["Obsidian 手写内容防覆盖", "受管区块无损合并 + 改名追踪 + .diandian-conflict.md 冲突分流", "视模板配置而定，改动结构时容易冲突", "无自动化同步"],
        ["同步前后的 AI 跨书伴读与写作", "内置「问点点」直接检索旧划线做跨书碰撞、起草书评与出小红书图", "需另行配置 Obsidian AI 插件与提示词", "需反复复制到网页 AI"],
      ],
    },
    howToName: "如何用点点读书将微信读书与 Kindle 笔记无损导出到 Obsidian",
    howToSteps: [
      {
        name: "在右侧内置浏览器登录微信读书",
        text: "打开点点读书，在右侧隔离 Cookie 分区的内置浏览器中登录微信读书网页版；之后无需反复导出 Cookie，点点读书可直接同步书架与笔记本划线。",
      },
      {
        name: "同步微信读书书架/划线，或导入 Kindle 划线",
        text: "在「阅读笔记」页面点击微信读书同步，系统自动识别新增、更新与已同步书籍并去重导入本机 SQLite；如有 Kindle，也可一并导入 My Clippings.txt。",
      },
      {
        name: "选择 Obsidian 笔记库并配置导出模板",
        text: "在设置中绑定你的 Obsidian Vault 路径，按需选择 Callout 风格、5 色划线徽标、自动生成书架总览索引（Bookshelf Index）、自定义模板变量及「微信读书同步后自动导出」。",
      },
      {
        name: "一键导出并安心继续手写双链",
        text: "点击导出单本书笔记、草稿或批量同步。点点读书仅更新 <!-- diandian:start --> 与 <!-- diandian:end --> 之间的受管区块；你在区块外撰写的双链 [[概念]]、MOC 或个人总结永久保留。",
      },
    ],
    sections: [
      {
        id: "why-lossless",
        heading: "为什么普通导出容易把 Obsidian 笔记弄乱？",
        paragraphs: [
          "深度使用 Obsidian 的读者最怕两件事：一是把同步来的读书笔记改名、移进主题文件夹后，下次重新同步又在根目录生成了一份重复文件；二是在书摘下方辛苦写了大段双链思考，一更新划线就被整篇覆盖。",
          "点点读书把这两个问题从底层解决了：每篇导出的 Markdown 都带有一个唯一的 frontmatter 字段 diandian_id，即使你在 Obsidian 里重命名或挪动目录，导出器也会扫描并追踪到原文件；写入时只替换 <!-- diandian:start --> 到 <!-- diandian:end --> 之间的受管区块，区块外的手工笔记毫发无损。若历史文件没有受管标记且校验和发生变化，则会安全写出 .diandian-conflict.md 冲突副本。",
        ],
        bullets: [
          "严格单向导出并拒绝符号链接越界，确保只写入你授权的 Obsidian Vault 目录。",
          "支持 5 种划线颜色分别映射为对应 Obsidian Callout（important / example / info / success / tip）。",
          "支持自动生成书架索引页与 Daily Notes 联动，并内置 {{author}}、{{category}}、{{reading_progress}}、{{reading_time}}、{{weread_url}}、{{reviews}}、{{highlights}} 等模板变量。",
        ],
      },
      {
        id: "cross-book-ai",
        heading: "在导出 Obsidian 之前，先让旧划线「碰一碰」",
        paragraphs: [
          "把划线搬进 Obsidian 只是存储，真正的知识内化发生在阅读当下。因为你的微信读书、Kindle 与本地 EPUB 划线都汇集在点点读书的本地 SQLite FTS5 数据库中，你可以随时唤起右侧 AI 伴读「问点点」，让它检索你过去读过的书里有没有相似或相反的观点。",
          "跨书讨论后生成的书评或主题整理草稿，同样支持一键导出为 Markdown 放进 Obsidian 的 Drafts 目录，形成「读 → 问 → 写 → 存」的完整知识飞轮。",
        ],
        shot: {
          ...IMG.ask,
          alt: "AI 伴读问点点自动检索书库中的旧划线，与当前阅读书籍做跨书对照分析",
        },
      },
    ],
    faqs: [
      {
        q: "点点读书支持把整个微信读书书架的划线批量同步到 Obsidian 吗？",
        a: "支持。v2.0.0-beta.6 已内置微信读书书架与笔记本批量同步，自动区分新增、有更新与已同步的书籍并自动去重；开启「同步后自动导出 Obsidian」即可一条龙更新笔记库与书架总览索引。",
      },
      {
        q: "我在 Obsidian 里手动修改了导出的文件或移动了文件夹，再次导出会丢失内容吗？",
        a: "不会。点点读书通过 frontmatter 中的 diandian_id 追踪已改名或移动的笔记，并仅更新受管区块（<!-- diandian:start --> 到 <!-- diandian:end -->）内部；如果旧文件存在非受管手工改动，会另存 .diandian-conflict.md 冲突副本，绝不静默覆盖。",
      },
      {
        q: "除了微信读书，还支持导入哪些平台的划线？",
        a: "除了微信读书，点点读书原生支持导入 Kindle 的 My Clippings.txt（自动去重），以及你在点点读书内置本地 EPUB 阅读器中的 5 色划线和全局快捷键 ⌘⇧D / Ctrl+Shift+D 摘录的剪贴板句子。",
      },
      {
        q: "导出到 Obsidian 需要付费或配置复杂脚本吗？",
        a: "完全免费（MIT 开源），也不需要安装 Python、Node.js 或命令行脚本。安装包开箱即用，在设置页选择你的 Obsidian Vault 目录即可开始导出。",
      },
    ],
    relatedSlugs: ["zlibrary-to-weread-kindle", "bilingual-epub-reader", "ai-reading-writing-xiaohongshu"],
  },
  {
    slug: "zlibrary-to-weread-kindle",
    category: "找书与传书",
    badge: "Z-Library × 微信读书 / Kindle",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 4,
    title: "搜书并一键传微信读书或 Kindle（免命令行桌面端方案）",
    shortTitle: "搜书一键传微信读书 / Kindle",
    description:
      "不用折腾终端或手动找传书接口：点点读书内置开源书源组件，登录一次你自己的 Z-Library 账号即可按书名/作者/ISBN 搜书、查看豆瓣评分，并一键扫码传微信读书或加密邮件推送到 Kindle。",
    keywords: [
      "Z-Library 一键传微信读书",
      "微信读书 传书 桌面工具",
      "EPUB 推送 Kindle 桌面软件",
      "heartleo zlib 图形界面",
      "电子书搜书传书工具",
    ],
    directAnswer:
      "点点读书（diandianreading）在桌面安装包中完整内置了开源书源路由组件（heartleo/zlib）与独立运行时，无需安装命令行工具。在右侧内置浏览器登录一次你自己的 Z-Library 账号后，登录态自动同步；你可以按书名、作者或 ISBN 搜书、按格式排序筛选、一键在右侧打开豆瓣评分与书评，并将下载的 EPUB / PDF / MOBI / AZW3 / TXT 一键传进微信读书书架，或通过系统钥匙串加密保存的 SMTP 授权码推送至 Kindle。",
    keyFacts: [
      { label: "支持格式", value: "EPUB / PDF / MOBI / AZW3 / TXT" },
      { label: "目标阅读端", value: "微信读书书架（扫码开通传书通道）· Kindle（加密邮件推送）· 本地 EPUB 阅读器" },
      { label: "账号与依赖", value: "使用你自己的书源账号与发件邮箱；书源组件与 Node.js 均内置，免配环境" },
      { label: "安全隔离", value: "内嵌浏览器按站点隔离 Cookie；Kindle 邮箱授权码由系统钥匙串（safeStorage）加密保存" },
    ],
    heroShot: {
      ...IMG.search,
      alt: "点点读书搜书界面：支持按格式和排序筛选，并实时显示当日剩余下载次数",
    },
    comparison: {
      caption: "电子书搜书并传微信读书 / Kindle 常见路径对比",
      headers: ["环节", "点点读书（桌面工作台）", "命令行工具（如 heartleo/zlib）", "浏览器手动下载 + 手机中转"],
      rows: [
        ["环境安装", "下载安装包双击即用（macOS / Windows / Linux）", "需熟悉终端、配置文件与环境变量", "无需安装，但步骤割裂"],
        ["查看豆瓣评分与书评", "书籍详情页一键在右侧内置浏览器直达豆瓣", "需切回浏览器手动搜索书名", "频繁切换标签页"],
        ["传进微信读书", "首次传书弹二维码扫码开通通道，扫完自动续传当前书籍", "命令行扫码登录并执行上传命令", "下载 → 发微信文件传输助手 → 手机选微信读书打开"],
        ["推送到 Kindle", "图形化填一次邮箱授权码，系统钥匙串加密落盘，一键推送", "在配置文件明文或环境变量配置 SMTP", "手动打开邮箱写附件发送"],
      ],
    },
    howToName: "如何用点点读书搜书并一键传到微信读书或 Kindle",
    howToSteps: [
      {
        name: "在右侧内置浏览器登录你自己的 Z-Library 账号",
        text: "启动点点读书后，在右侧隔离浏览器窗口登录你自己的 Z-Library 账号，登录态会自动同步到左侧搜书页，无需手工抓 Cookie。",
      },
      {
        name: "按书名、作者或 ISBN 搜索，并顺手核对豆瓣评分",
        text: "在搜索框输入书名、作者或 ISBN，按 EPUB/PDF 等格式与排序筛选，界面会实时展示你账号当天的剩余下载次数；点一下即可在右侧看豆瓣书评。",
      },
      {
        name: "扫码开通微信读书传书通道，一键上传",
        text: "网页版微信读书没有公开上传接口。第一次点击「传到微信读书」时会弹出微信二维码，扫码开通通道后，点点读书会自动接着把刚才选中的那本书传进微信读书书架。",
      },
      {
        name: "或者一键邮件推送到 Kindle / 直接本地开读",
        text: "在设置页填入发件邮箱与 Kindle 收件地址（授权码通过 Electron safeStorage 加密保存），即可一键推送；不想上传云端时，也能直接用内置本地 EPUB 阅读器打开。",
      },
    ],
    sections: [
      {
        id: "weread-channel",
        heading: "为什么微信读书网页版传不了书，而点点读书可以一键传？",
        paragraphs: [
          "很多读者习惯在电脑上找电子书，却发现微信读书网页版没有直接上传本地书籍的按钮，以往只能先发到手机「文件传输助手」，再用微信读书打开，非常繁琐。",
          "点点读书在初次传书时引导你微信扫码开通专用传书通道，一旦授权完成，下载好的 EPUB、PDF、MOBI、AZW3 或 TXT 都能在电脑上一键送进你的微信读书书架，手机和平板立刻同步可见。",
        ],
        shot: {
          ...IMG.send,
          alt: "点点读书微信读书传书通道扫码界面与 Kindle 邮件推送配置",
        },
      },
      {
        id: "security-and-boundary",
        heading: "书源下载权限与安全边界说明",
        paragraphs: [
          "点点读书是完全本地优先的工具，不托管、不分发任何电子书内容，也不代存你的账号密码。所有搜索与下载均通过你自己的个人账号与本地网络完成。",
          "更重要的是，按安全策略设计，电子书下载不会暴露给 AI Agent 工具链——AI 助手绝不能擅自触发下载或读取你的登录 Cookie 与邮箱授权码，一切下载与传书均由你在界面上主动确认触发。",
        ],
      },
    ],
    faqs: [
      {
        q: "需要先在电脑上装 Homebrew、Go、Python 或 Node.js 吗？",
        a: "不需要。点点读书的 macOS、Windows 和 Linux 安装包已经完整内置了书源路由二进制组件与独立 Node 运行时，下载安装后即可直接使用。",
      },
      {
        q: "传进微信读书支持哪些电子书格式？",
        a: "支持 EPUB、PDF、MOBI、AZW3 和 TXT 五种常见电子书格式；其中 EPUB 格式在微信读书与点点读书本地阅读器中的重排和划线体验最好。",
      },
      {
        q: "Kindle 推送配置里的邮箱授权码安全吗？",
        a: "安全。邮箱 SMTP 授权码与大模型 API Key 一样，通过 Electron safeStorage 经由操作系统钥匙串（macOS Keychain / Windows DPAPI）加密保存（目录 0700、文件 0600 原子写），绝不写入明文日志或暴露给内嵌网页与 AI 模型。",
      },
      {
        q: "每次传书到微信读书都需要重新扫码吗？",
        a: "不需要。只在首次开通传书通道或登录态过期时扫码一次，之后日常传书直接一键完成。",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "deepseek-harness-plugins"],
  },
  {
    slug: "bilingual-epub-reader",
    category: "沉浸共读",
    badge: "本地双语 EPUB 阅读器",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 4,
    title: "开源本地 EPUB 中英双语对照阅读器（DeepL / 大模型逐段缓存）",
    shortTitle: "本地 EPUB 中英双语阅读器",
    description:
      "无需把电子书上传到任何云端：点点读书内置离线沙盒 EPUB 阅读器，支持自动识别中英文、DeepL 或任意 OpenAI 兼容大模型逐段双语对照翻译与本地缓存、5 色划线、9 套纸张主题和 AI 跨书伴读。",
    keywords: [
      "开源 EPUB 阅读器 双语对照",
      "本地 EPUB 中英互译 软件",
      "DeepL EPUB 双语阅读",
      "AI 伴读 EPUB 桌面客户端",
      "点点读书 本地阅读器",
    ],
    directAnswer:
      "点点读书（diandianreading）内置一款面向深度读者的开源（MIT）本地 EPUB 阅读器，支持 macOS、Windows 与 Linux。无需上传文件到任何云端，即可离线阅读本地 EPUB，并一键开启逐段中英双语对照（自动识别原文语言，可选 DeepL 或你配置的 DeepSeek / OpenAI 兼容大模型，译文自动缓存在本地不重复扣费）。同时内置 5 种颜色划线、想法批注、划词翻译、9 套护眼配色与纸张质感，且所有划线直接进入本机 SQLite FTS5 数据库供 AI 伴读检索与一键导出 Obsidian。",
    keyFacts: [
      { label: "双语翻译引擎", value: "自动语种识别 + DeepL / DeepSeek / 任意 OpenAI 兼容模型，逐段译文本地缓存" },
      { label: "阅读排版", value: "单双栏切换 · 字体/字号/行距调节 · 完整目录与脚注 · 日夜模式 + 9 套配色与纸张质感" },
      { label: "标注与检索", value: "5 色划线 · 想法笔记 · 划词翻译 · 一键发给「问点点」或写入创作草稿" },
      { label: "安全沙盒", value: "无脚本 iframe 沙盒渲染 + 防压缩炸弹解压上限（128 MB）+ 禁止章节外网请求" },
    ],
    heroShot: {
      ...IMG.reader,
      alt: "点点读书本地 EPUB 阅读器：中文原文与英文译文逐段双语对照排版",
    },
    comparison: {
      caption: "本地双语阅读 EPUB 方案对比",
      headers: ["特性", "点点读书本地 EPUB 阅读器", "网页端 EPUB + 浏览器翻译插件", "传统本地阅读器（Apple Books / Calibre）"],
      rows: [
        ["隐私与文件归属", "纯本地解析与无脚本沙盒渲染，书本不离本机", "依赖浏览器环境，常需上传或受插件权限限制", "纯本地阅读"],
        ["逐段中英双语对照", "原生逐段对照 + DeepL / 大模型任选 + 本地缓存复用", "易破坏 EPUB 分页排版，换页常需重译", "无内置逐段双语对照"],
        ["划线后直接问 AI 与写作", "划词直发「问点点」跨书检索旧划线，或一键进创作草稿", "只能复制粘贴到外部聊天窗口", "封闭在阅读器内部，难以联动 AI 与写作"],
        ["导出到 Obsidian", "一键无损导出为结构化 Markdown 与 5 色 Callout", "几乎无原生 Obsidian 导出能力", "需额外第三方提取工具"],
      ],
    },
    howToName: "如何用点点读书进行本地 EPUB 中英双语对照阅读",
    howToSteps: [
      {
        name: "导入本地 EPUB 或直接打开已下载书籍",
        text: "将电脑上的 .epub 电子书拖入点点读书本地书库（或直接点击搜书页下载好的图书），无需上传微信读书即可本地开读。",
      },
      {
        name: "配置 DeepL 或大模型翻译并开启逐段双语对照",
        text: "在设置页填入 DeepL Key 或已有的 DeepSeek / OpenAI 兼容 API Key（全部经系统钥匙串加密保存）。阅读时开启双语对照，阅读器自动识别原文是中文还是英文并逐段生成对照译文，同时将译文缓存在本地。",
      },
      {
        name: "调整纸张主题与单双栏排版",
        text: "在阅读器顶部切换白纸、暖纸、Solarized、Nord 等 9 套配色与纸张质感，按屏幕宽度选择单栏或双栏阅读，拉动顶部灯绳还可切换护眼夜读模式。",
      },
      {
        name: "划词标注、唤起 AI 伴读并沉淀至 Obsidian",
        text: "选中任意句子即可 5 色划线、写想法、单独划词翻译，或直接发给右侧「问点点」结合整本书和旧书库划线做深度讲解；读完后一键导出到 Obsidian。",
      },
    ],
    sections: [
      {
        id: "themes-and-comfort",
        heading: "为长时段深度阅读设计的视觉与交互细节",
        paragraphs: [
          "好用的本地阅读器不该让人在“工具感”里分心。点点读书基于 foliate-js 打造了细腻的本地排版引擎，完整支持 EPUB 章节目录、文内脚注跳转、字体字号行距自定义，以及 9 套经过护眼调校的日夜纸张配色。",
          "通过快捷键 ⌘⇧B / Ctrl+Shift+B 可一键进入纯享宽屏阅读模式，⌘L / Ctrl+L 随时唤起或收起 AI 伴读抽屉，在「专注沉浸」与「即时追问」之间无缝切换。",
        ],
        shot: {
          ...IMG.themes,
          alt: "点点读书阅读器划词工具条、夜间模式、9 套纸张配色面板与即时划词翻译",
        },
      },
      {
        id: "sandbox-safety",
        heading: "为什么 EPUB 阅读器也需要安全沙盒？",
        paragraphs: [
          "EPUB 本质上是包含 XHTML、CSS 与资源的压缩包，来源复杂的电子书可能携带恶意脚本、跟踪像素或 ZIP 压缩炸弹。",
          "点点读书在渲染任何 EPUB 章节前都会主动剥离脚本、表单、事件属性与外部跟踪链接，并在禁用 allow-scripts 且禁止外网请求的严格 iframe 沙盒中加载，同时在主进程和阅读器双端强制执行解压体积与条目数上限（epubLimits.ts），让你安心打开任何本地书源。",
        ],
      },
    ],
    faqs: [
      {
        q: "逐段双语翻译每次翻回去都会重新调用 API 扣费吗？",
        a: "不会。译文会持久化缓存在本机，重读同一章节或下次打开这本书时直接秒开本地缓存，不会重复请求 DeepL 或大模型。",
      },
      {
        q: "既可以把英文原版书翻译成中文，也支持中文书对照英文吗？",
        a: "支持。阅读器会自动识别段落原文语言，双向支持英译中与中译英，无论读英文原著还是学习中英双语表达都很顺手。",
      },
      {
        q: "只读本地 EPUB 不联网、不填 AI Key 可以免费使用吗？",
        a: "完全可以。本地 EPUB 阅读、排版主题、5 色划线、写想法、SQLite 全文检索和导出 Obsidian 全部离线免费可用，不需要填任何 API Key。",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "ai-reading-writing-xiaohongshu", "zlibrary-to-weread-kindle"],
  },
  {
    slug: "ai-reading-writing-xiaohongshu",
    category: "创作与视觉发布",
    badge: "去 AI 味写作 × 小红书配图",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 5,
    title: "从读书笔记到去 AI 味书评与小红书 3:4 书封配图工作流",
    shortTitle: "去 AI 味书评与小红书配图",
    description:
      "告别千篇一律的“AI 腔”书评和繁琐的手动套模板：点点读书保留 AI 初稿与你的每一次手工修改，自动将你的写作偏好提炼写入 STYLE.md，并离线烘焙 1080×1440 小红书 3:4 真实书封配图与公众号富文本。",
    keywords: [
      "读书笔记 小红书配图 工具",
      "书评 去 AI 味 写作工具",
      "小红书 3:4 书封卡片 生成",
      "读书博主 创作工作台",
      "公众号 读书文章 排版工具",
    ],
    directAnswer:
      "点点读书（diandianreading）内置「去 AI 味创作工作台」与「小红书视觉配图工坊」。你可以把整本书的划线与想法一键喂给 AI 起草书评初稿；工作台会保留不可变版本链（AI 原稿与你的每次修订），自动比对你的手工修改并提炼个人写作习惯，经你确认后写入本地 STYLE.md，让后续 AI 真正按你的口吻动笔。定稿后可离线烘焙 1080×1440（3:4）小红书配图（4 种版式、5 套配色、自动匹配真实书封）或复制带格式的富文本，在右侧内置浏览器直接粘贴发布到小红书或微信公众号后台。",
    keyFacts: [
      { label: "去 AI 味机制", value: "不可变修订版本链 + 自动 diff 提炼写作习惯 → 经确认写入本地 STYLE.md" },
      { label: "小红书出图规格", value: "3:4 高清 1080×1440（2x Retina 离线沙盒烘焙）· 4 种版式 · 5 套配色 · 自动匹配真实书封" },
      { label: "额外视觉产出", value: "多图套卡、概念图解卡片与书库月度阅读海报" },
      { label: "发布流转", value: "一键复制带标题/引用/列表的富文本，右侧内置浏览器直开小红书长文与公众号后台" },
    ],
    heroShot: {
      ...IMG.visual,
      alt: "点点读书小红书配图工坊：3:4 书封首图版式，自动匹配真实书籍封面与主题配色",
    },
    comparison: {
      caption: "读书笔记转化为书评与小红书图文的常见做法对比",
      headers: ["步骤", "点点读书（一体化工作台）", "ChatGPT + Canva / 稿定设计"],
      rows: [
        ["素材上下文", "直接读取整本书的划线、想法、跨书笔记与主题空间", "需手工筛选并多次粘贴段落进聊天框"],
        ["解决“AI 腔”套话", "从你真实的改稿差异中提炼写作偏好入 STYLE.md，越改越像你本人", "每次都要重新写冗长 Prompt 强调“不要像 AI”"],
        ["小红书 3:4 书封配图", "自动匹配真实书封，4 种书评版式 + 5 套配色一键离屏高清出图", "手工找高清书封图、抠图、对齐文字、逐张导出"],
        ["公众号 / 小红书发布", "一键复制标准富文本，右侧直接粘贴微调并同步归档 Obsidian", "跨多个排版器和网页后台来回拷贝"],
      ],
    },
    howToName: "如何用点点读书把划线变成个人风格书评与小红书配图",
    howToSteps: [
      {
        name: "汇总单书或主题空间的划线与想法",
        text: "在阅读笔记中选中单条金句写入草稿，或让「问点点」通读整本书（或一个跨书主题空间）的所有划线与个人批注，起草带真实引文出处的初稿。",
      },
      {
        name: "在创作工作台改稿，沉淀你的 STYLE.md",
        text: "像平时一样删掉你不喜欢的套话、替换成你习惯的句式与节奏。保存修订后，系统会自动对比 AI 原稿与你的改稿差异，提炼出具体的写作偏好建议，经你确认后热挂载进 STYLE.md。",
      },
      {
        name: "一键生成 3:4 小红书书封配图与套卡",
        text: "切到视觉工坊，选择 4 种版式与 5 套纸张/墨色主题，系统自动匹配真实书籍封面，通过离线 htmlcard:// 沙盒烘焙出 1080×1440 的 2x 高清 PNG。",
      },
      {
        name: "在右侧浏览器粘贴发布，并留档 Obsidian",
        text: "点击复制富文本或导出图片，在右侧内置浏览器打开小红书「写长文」或微信公众号后台直接粘贴发布；同时把定稿 Markdown 一键沉淀到 Obsidian 笔记库。",
      },
    ],
    sections: [
      {
        id: "style-md",
        heading: "STYLE.md：让 AI 学会“不写什么”，比教它“写什么”更重要",
        paragraphs: [
          "大多数人觉得 AI 书评一眼假，是因为模型习惯堆砌“不仅如此”“总而言之”“深刻揭示了”这类空洞连接词，而且缺乏你独有的切入视角和阅读经历。",
          "点点读书的 twin-context 插件会把你的阅读画像（PROFILE.md）和去 AI 味写作准则（STYLE.md）作为两份完全可读可改的纯文本留在本地。每一次你把 AI 的长难句改成短句、删掉鸡汤结尾，系统都会帮你归纳成可执行规则并在下一轮对话前热更新，同时保持系统提示词前缀稳定以命中大模型 KV 缓存，既省 Token 又越写越顺手。",
        ],
      },
      {
        id: "offline-card-baker",
        heading: "离线 2x Retina 卡片烘焙与真实书封匹配",
        paragraphs: [
          "小红书读书博主最耗时的体力活往往不是写字，而是找清晰无水印的书封、调 3:4 比例、控制每页字数不溢出。点点读书的 CardBakerService 在断网隔离的 htmlcard:// 分区离屏渲染卡片，输出锐利的 1080×1440 图像，同时支持基于月度阅读记录一键生成月度书单海报。",
        ],
      },
    ],
    faqs: [
      {
        q: "小红书配图导出的分辨率和比例是多少？会模糊吗？",
        a: "默认输出小红书最佳 3:4 竖版比例（1080×1440），采用 2x Retina 离屏烘焙，字体边缘和书封细节非常清晰，不会出现网页截图发虚的问题。",
      },
      {
        q: "STYLE.md 是黑盒吗？我可以自己直接编辑它吗？",
        a: "不是黑盒。PROFILE.md 和 STYLE.md 都是明文 Markdown 文件，任何提炼出的写作习惯都必须经你确认才会写入；你也可以随时手动增删条目，保存后下一轮对话立刻生效。",
      },
      {
        q: "小红书配图和富文本复制支持微信公众号吗？",
        a: "支持。草稿可以一键复制为保留标题、引用块、列表结构的富文本，直接粘贴进微信公众号后台或小红书长文编辑器即可保持清晰排版。",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "deepseek-harness-plugins"],
  },
  {
    slug: "deepseek-harness-plugins",
    category: "开发者与安全架构",
    badge: "DeepSeek Harness 插件生态",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 5,
    title: "基于 DeepSeek Harness 开发 AI 阅读插件与本地安全边界解析",
    shortTitle: "DeepSeek Harness 插件与安全架构",
    description:
      "深入了解点点读书 v2 如何基于 Electron 进程隔离与 DeepSeek Harness（Cordis）插件体系构建本地优先 AI Agent：5 个内置插件源码结构、一行注册自定义工具、plan/confirm/auto 三档守卫与零信任安全边界。",
    keywords: [
      "DeepSeek Harness 插件开发",
      "DeepSeek Harness Electron 桌面应用",
      "Cordis AI Agent 插件",
      "本地 AI Agent 工具守卫安全",
      "点点读书 插件架构",
    ],
    directAnswer:
      "点点读书 v2 将所有 AI 能力实现为独立的 DeepSeek Harness 原生 Cordis 插件（位于 plugins/ 目录，共 5 个内置插件），运行在与 Electron 主进程隔离的独立 Node 24 子进程中，通过仅监听 127.0.0.1 随机端口与 24 字节随机 Bearer Token 的本地桥通信。开发者只需按标准格式编写插件并在 electron/agent/supervisor.ts 登记一行即可加载；同时由 overlay 层与 runtime-safety 守卫双重禁用 shell/write/edit/workflow，并提供 plan（只读）、confirm（确认）、auto（自动）三档实时工具权限控制。",
    keyFacts: [
      { label: "运行时架构", value: "Electron 主进程 + 渲染沙盒 + 独立 Node 24 DeepSeek Harness SDK 子进程" },
      { label: "5 个内置插件", value: "reading-browser · reading-studio · twin-context · runtime-safety · live-stream" },
      { label: "三档权限守卫", value: "plan（只读规划）· confirm（安全确认）· auto（全自动），唯一真源 tool-policy.json" },
      { label: "热重载开发体验", value: "pnpm dev 下修改 plugins/** 仅在后台热重启 AI 子进程，主窗口状态不丢失" },
    ],
    heroShot: {
      ...IMG.guard,
      alt: "点点读书三档 AI 权限守卫界面：只读规划、安全确认与全自动模式切换",
    },
    comparison: {
      caption: "点点读书内置 5 个 DeepSeek Harness（Cordis）插件职责一览",
      headers: ["插件名称", "目录路径", "核心职责与安全约束"],
      rows: [
        ["reading-browser", "plugins/reading-browser", "读取右侧活跃标签页正文快照（含 macOS Vision OCR）、划词选区与受控导航；绝不接触或暴露 Cookie 与密码"],
        ["reading-studio", "plugins/reading-studio", "提供本地 SQLite 书库检索、存高光笔记、写不可变草稿修订版、单向导出 Obsidian 与查询书源状态"],
        ["twin-context", "plugins/twin-context", "热挂载用户本地 PROFILE.md 与 STYLE.md，同时稳定 system prompt 前缀以命中模型 KV 缓存"],
        ["runtime-safety", "plugins/runtime-safety", "基于 ctx.tools.guard 实施 plan/confirm/auto 守卫，并用 read-scope.mjs 锁定文件读取白名单目录"],
        ["live-stream", "plugins/live-stream", "拦截根会话 reasoning-delta 与 text-delta 增量帧，实时回推思考链与正文流式排版"],
      ],
    },
    howToName: "如何在点点读书中编写并加载一个自定义 DeepSeek Harness 插件",
    howToSteps: [
      {
        name: "克隆仓库并启动无打扰热重载环境",
        text: "环境要求 Node.js ≥ 24 与 pnpm。执行 git clone、pnpm install 与 pnpm dev（后台启动可用 DIANDIAN_START_HIDDEN=1 pnpm dev）。",
      },
      {
        name: "在 plugins/ 下新建插件模块并导出 apply(ctx)",
        text: "引入 @deepseek-ai/dsh-tools 的 defineTool，声明 export const name 与 inject = [\"tools\"]，在 apply(ctx) 中调用 ctx.tools.register 注册自定义工具。",
      },
      {
        name: "在 supervisor.ts 登记插件并按需配置只读策略",
        text: "在 electron/agent/supervisor.ts 的 pluginEntries 中登记一行即可热加载；如果新工具带写入副作用，建议将其工具名加入 plugins/runtime-safety/tool-policy.json 的 planDenied 列表。",
      },
      {
        name: "运行全量校验与测试",
        text: "执行 pnpm typecheck && pnpm test && pnpm build，测试会自动校验 tool-policy.json 与已注册工具的一致性以及 IPC 零信任契约。",
      },
    ],
    sections: [
      {
        id: "plugin-minimal-example",
        heading: "最小可用插件示例（20 行代码）",
        paragraphs: [
          "安全守卫默认采用“明确拦截危险系统工具，放行常规领域插件工具”的策略，因此你为个人阅读流扩展的新查询工具（例如连接个人豆瓣书单、Notion、Anki 或本地文献库）写完登记后立即可用，且 pnpm dev 修改插件只会在后台静默重启 AI 子进程。",
        ],
        code: `// plugins/my-plugin/index.mjs
import { defineTool } from "@deepseek-ai/dsh-tools";

export const name = "my-plugin";
export const inject = ["tools"];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "lookup_anki_cards",
      description: "按关键词检索本地阅读闪卡",
      parameters: { query: { type: "string" } },
      async execute(args) {
        return { query: args.query ?? "", cards: [] };
      },
    }),
  );
}

// 最后在 electron/agent/supervisor.ts 的 pluginEntries 登记一行即可加载`,
      },
      {
        id: "defense-in-depth",
        heading: "为什么默认关闭 Harness 自带的 shell / workflow / skill？",
        paragraphs: [
          "点点读书面对的真实威胁之一是「来自电子书正文或内嵌网页的间接提示词注入（Indirect Prompt Injection）」。如果 AI 拥有不受限的 bash、任意文件写入或可执行 JS 的 workflow 工具，一页恶意网页或 EPUB 就可能诱导模型越权。",
          "因此我们在 electron/agent/overlay.ts 与 plugins/runtime-safety 两层同时封禁了 bash、pwsh、write、edit、workflow、plugin_manager 与外部 skill 自动扫描，并通过 read-scope.mjs 将文件读取严格锁死在受控工作目录（workspace / spill / attachments），拒绝 .. 越界和符号链接逃逸。完整威胁模型请参阅仓库 SECURITY.md。",
        ],
      },
    ],
    faqs: [
      {
        q: "模型 API Key 会暴露给插件或写入配置文件吗？",
        a: "不会。密钥通过 Electron safeStorage 加密落盘，仅在拉起独立 Harness 子进程瞬间通过环境变量注入内存，绝不写入日志、overlay YAML 配置或渲染层状态。",
      },
      {
        q: "如果我的自定义插件确实需要调用 shell 或 workflow 怎么办？",
        a: "你可以在本地源码的 electron/agent/overlay.ts 与 plugins/runtime-safety/tool-policy.json 中显式解除对应工具限制，并结合三档权限守卫决定哪些操作在 confirm 模式下必须人工确认。",
      },
      {
        q: "只支持 DeepSeek 模型吗？能否接 Claude、GPT、Gemini 或本地 Ollama？",
        a: "不只支持 DeepSeek。凡是兼容 OpenAI Chat Completions 接口的云端服务或本地模型（如 Ollama / LM Studio / OpenRouter / SiliconFlow）都可以直接在左下角「模型」中配置使用。",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "ai-reading-writing-xiaohongshu"],
  },
];
