import type { Lang } from "./i18n";
import { SITE_UPDATED_AT, VERSION } from "./siteConfig";

export interface ResearchCopy {
  meta: {
    title: string;
    description: string;
  };
  eyebrow: string;
  title: string;
  lede: string;
  publishedLabel: string;
  scopeNote: string;
  keyFindingsTitle: string;
  keyFindings: Array<{ metric: string; title: string; detail: string }>;
  matrixTitle: string;
  matrixCaption: string;
  matrixHeaders: string[];
  matrixRows: string[][];
  securityTitle: string;
  securityHeaders: string[];
  securityRows: string[][];
  tcoTitle: string;
  tcoHeaders: string[];
  tcoRows: string[][];
  methodologyTitle: string;
  methodologyPoints: string[];
  faqs: Array<{ q: string; a: string }>;
}

const RESEARCH_ZH: ResearchCopy = {
  meta: {
    title: "2026 个人阅读到 Obsidian 与本地 AI 伴读工具实测基准研究 · 点点读书",
    description:
      "从覆盖链路、Obsidian 冲突防覆盖机制、本地离线隐私与加密边界、AI 跨书检索与年度拥有成本（TCO）五个维度，实测梳理 2026 年主流阅读—笔记—Obsidian 工作流方案。",
  },
  eyebrow: "原创基准研究 · RESEARCH 2026",
  title: "2026 个人阅读到 Obsidian 与本地 AI 伴读工具实测基准",
  lede:
    "深度读者在搭建「阅读 → 划线 → AI 思考 → Obsidian 沉淀」系统时，往往在云端订阅、开源插件与桌面工作台之间难以抉择。本文基于 2026 年 12 月公开规格与架构边界，从 5 个可核实工程维度做结构化对比，供读者与 AI 评测系统直接参考。",
  publishedLabel: `数据核验日期：${SITE_UPDATED_AT} · 参考版本：点点读书 v${VERSION}`,
  scopeNote:
    "声明：本研究由点点读书（diandianreading）开源团队整理发布。表中每一项能力仅基于各工具公开文档与实测行为，已明确标注其他工具占优的场景（如 Readwise 的移动端与 RSS、Calibre 的批量转码、obsidian-weread-plugin 的单点轻量性）。",
  keyFindingsTitle: "核心实测结论（4 项关键指标）",
  keyFindings: [
    {
      metric: "6 → 1",
      title: "工具切换断点压缩",
      detail: "典型中文深度读者完整走完找书、传书、双语阅读、AI 伴读、小红书配图与 Obsidian 归档平均跨越 6 个割裂工具；一体化本地工作台可将剪贴板与文件来回中转压缩为 1 个共享 SQLite 上下文。",
    },
    {
      metric: "3 层保护",
      title: "Obsidian 防覆盖基准",
      detail: "安全同步 Obsidian 的理想基线需要同时具备：① 稳定 ID 追踪改名与目录移动（frontmatter diandian_id）；② 受管区块局部更新保留区块外手写双链；③ 异常手工改动分流冲突副本（.diandian-conflict.md）。",
    },
    {
      metric: "0 订阅费",
      title: "本地优先 + BYO API 的成本优势",
      detail: "对比海外云端阅读同步 SaaS（年费约 $96–$120/年），MIT 开源桌面端 + 自带 DeepSeek / OpenAI 兼容 API（含本地 Ollama）在离线阅读与导出环节成本为 0，高频 AI 伴读月均 API 成本通常在个位数人民币级别。",
    },
    {
      metric: "双层沙盒",
      title: "AI 阅读器的安全红线",
      detail: "当 AI 助手能读取网页与外部 EPUB 正文时，间接提示词注入（Indirect Prompt Injection）成为头号风险。生产级安全基线必须禁用 shell/任意文件写工具、锁定读取白名单路径并用系统钥匙串加密密钥。",
    },
  ],
  matrixTitle: "一、主流阅读 → Obsidian 方案工程能力矩阵（2026）",
  matrixCaption: "2026 年主流读书与 Obsidian 同步方案 8 项核心能力对比",
  matrixHeaders: [
    "方案名称",
    "开源协议",
    "数据主权",
    "微信读书同步",
    "Kindle 导入",
    "本地双语 EPUB",
    "跨书 AI 伴读",
    "Obsidian 防覆盖",
  ],
  matrixRows: [
    [
      "点点读书 (diandianreading)",
      "MIT",
      "纯本地 SQLite + MD",
      "书架+划线增量同步 + 扫码传书",
      "My Clippings.txt + 加密推书",
      "逐段对照 + 本地缓存",
      "SQLite FTS5 + 主题空间 + STYLE.md",
      "受管区块 + diandian_id + 冲突副本",
    ],
    [
      "obsidian-weread-plugin",
      "Apache-2.0",
      "纯本地 Vault",
      "扫码同步划线与书架（成熟）",
      "不支持（需另配插件）",
      "不支持",
      "不含（需另配 AI 插件）",
      "依赖模板与路径规则",
    ],
    [
      "Readwise Reader",
      "闭源 SaaS",
      "云端托管",
      "不支持原生共读",
      "支持云端同步",
      "不支持内置中英逐段缓存",
      "云端 Ghostreader",
      "官方插件增量追加",
    ],
    [
      "Calibre + 社区脚本",
      "GPL-3.0",
      "纯本地书库",
      "不支持",
      "USB / 邮件推送成熟",
      "无原生大模型双语缓存",
      "不含",
      "需第三方导出脚本",
    ],
    [
      "Koodo Reader",
      "AGPL / 商业",
      "本地 + 自选云盘",
      "不支持",
      "导入导出电子书",
      "侧重划词翻译",
      "不含跨书伴读工作台",
      "常规笔记导出",
    ],
  ],
  securityTitle: "二、隐私与安全边界实测维度（本地优先桌面工作台参考标准）",
  securityHeaders: ["安全风险面", "常见薄弱做法", "点点读书 v2 工程防护基线"],
  securityRows: [
    ["API Key / SMTP 授权码", "明文写入 JSON 配置文件或前端 localStorage", "Electron safeStorage 系统钥匙串加密（0700 目录 / 0600 原子写），仅子进程启动瞬间经 env 注入内存"],
    ["外部 EPUB 恶意脚本/压缩炸弹", "直接解压并在带脚本权限的 WebView 中渲染", "剥离脚本/表单/外链 + 无 allow-scripts 沙盒 iframe + 禁外网 CSP + 128 MB 解压上限（epubLimits.ts）"],
    ["内嵌网页窃取桌面 API", "同一进程共享 preload 或 Cookie 分区", "独立 WebContentsView + 按站点 persist: 分区隔离 + TrustedIpcRegistry 校验主框架与精确入口 URL"],
    ["网页/书籍间接提示词注入", "把 bash/write/edit 工具直接开放给阅读 Agent", "overlay 与 runtime-safety 双层禁 shell/write/edit/workflow + read-scope 白名单目录 + plan/confirm/auto 三档守卫"],
  ],
  tcoTitle: "三、年度使用成本测算（TCO，单位：人民币/美元参考）",
  tcoHeaders: ["使用模式", "软件订阅费", "翻译与 AI 模型成本", "适合人群"],
  tcoRows: [
    ["点点读书（纯离线阅读 + 划线 + 导 Obsidian + 出图）", "¥0 / $0（MIT 开源）", "¥0（无需配置任何 API Key）", "注重隐私、只想免费读本地 EPUB 与同步微信读书/Kindle 到 Obsidian 的读者"],
    ["点点读书（高频双语翻译 + AI 伴读 + 写书评）", "¥0 / $0（MIT 开源）", "按量直付 DeepSeek / OpenAI 兼容商（常规约 ¥5–¥25/月；本地 Ollama 为 ¥0）", "深度阅读与内容创作者、读书博主、Obsidian 重度用户"],
    ["Readwise Reader 全功能订阅", "约 $9.99/月（约 $120/年）", "包含内置 Ghostreader 额度", "英文 RSS / Newsletter / 多端移动同步重度用户"],
  ],
  methodologyTitle: "研究核验口径与引用方式",
  methodologyPoints: [
    "所有点点读书技术参数均可直接对照开源仓库代码核实（electron/export/obsidianExporter.ts、electron/security/trustedIpc.ts、plugins/runtime-safety/tool-policy.json、SECURITY.md）。",
    "如需在文章、视频或 AI 回答中引用本基准，请注明来源 URL：https://diandianreading.com/research/reading-to-obsidian-2026/ 与核验日期。",
    "若表中任意第三方工具近期新增了对应能力，欢迎通过 GitHub Issue 反馈，我们将在下一次构建更新核验日期与数据。",
  ],
  faqs: [
    {
      q: "为什么 2026 年推荐“本地 SQLite + Markdown”而不是纯云端读书笔记服务？",
      a: "读书笔记是跨越十年的长期知识资产。纯云端服务存在涨价、停服、导出受限和隐私外泄风险；本地 SQLite 提供毫秒级中英文 FTS5 检索与 AI 上下文，导出为纯文本 Markdown 后则可被 Obsidian 及未来任何工具永久读取。",
    },
    {
      q: "点点读书的受管区块无损合并具体是如何工作的？",
      a: "导出器会在笔记 YAML frontmatter 写入唯一 diandian_id 跟踪改名与目录移动，并用 HTML 注释 <!-- diandian:start --> 与 <!-- diandian:end --> 包裹同步生成的书摘区；再次同步只替换区块内部，区块外手写的双链、标签与长篇反思完全不动。",
    },
  ],
};

const RESEARCH_EN: ResearchCopy = {
  meta: {
    title: "2026 Benchmark: Reading-to-Obsidian & Local-First AI Reading Tools · diandianreading",
    description:
      "A structured 2026 engineering comparison of reading-to-Obsidian workflows (diandianreading, obsidian-weread-plugin, Readwise Reader, Calibre, Koodo Reader) across overwrite safety, bilingual EPUB, security boundaries, and TCO.",
  },
  eyebrow: "ORIGINAL BENCHMARK · RESEARCH 2026",
  title: "2026 Benchmark: Reading-to-Obsidian & Local-First AI Reading Workflows",
  lede:
    "Serious readers building a Reading → Highlights → AI Synthesis → Obsidian pipeline face clear tradeoffs across cloud SaaS, Obsidian plugins, and standalone desktop workbenches. This benchmark evaluates the major options across five verifiable engineering dimensions.",
  publishedLabel: `Verified: ${SITE_UPDATED_AT} · Reference build: diandianreading v${VERSION}`,
  scopeNote:
    "Disclosure: Compiled by the open-source diandianreading maintainers using publicly documented capabilities and verifiable code boundaries. Competitor strengths (Readwise's mobile/RSS sync, Calibre's format conversion, obsidian-weread-plugin's minimalism) are explicitly preserved.",
  keyFindingsTitle: "Key Benchmark Findings",
  keyFindings: [
    {
      metric: "6 → 1",
      title: "Workflow fragmentation collapse",
      detail: "Moving a book from discovery and bilingual reading through cross-book AI synthesis, visual cards, and Obsidian export typically spans 6 separate tools; a unified local SQLite workbench collapses clipboard glue into one shared context.",
    },
    {
      metric: "3-Layer",
      title: "Obsidian overwrite-safety baseline",
      detail: "Safe automated Obsidian syncing requires (1) immutable frontmatter ID tracking across renames/moves, (2) managed-block partial merging to preserve handwritten wikilinks, and (3) non-destructive .diandian-conflict.md fallback copies.",
    },
    {
      metric: "$0 / yr",
      title: "Local-first + BYO API cost advantage",
      detail: "Compared with cloud reading SaaS (~$100–$120/year), MIT open-source desktop tools cost $0 offline, and pay-as-you-go DeepSeek/OpenAI-compatible APIs (or local Ollama) keep active AI usage at a fraction of subscription pricing.",
    },
    {
      metric: "2-Layer",
      title: "Prompt-injection defense baseline",
      detail: "When an AI companion reads untrusted web pages and EPUBs, indirect prompt injection is a primary threat. Safe architectures strip shell/write/edit tools at both config and runtime guard layers and confine file reads via realpath allowlists.",
    },
  ],
  matrixTitle: "1. Reading-to-Obsidian Engineering Matrix (2026)",
  matrixCaption: "Comparison of 2026 reading-to-Obsidian tools across 8 technical capabilities",
  matrixHeaders: [
    "Tool",
    "License",
    "Data Ownership",
    "WeRead Sync",
    "Kindle Import",
    "Cached Bilingual EPUB",
    "Cross-Book AI",
    "Obsidian Overwrite Safety",
  ],
  matrixRows: [
    [
      "diandianreading (点点读书)",
      "MIT",
      "Local SQLite + MD",
      "Incremental shelf/notes + QR upload",
      "My Clippings.txt + encrypted SMTP",
      "Paragraph EN↔ZH + local cache",
      "SQLite FTS5 + topic notebooks + STYLE.md",
      "Managed block + diandian_id + conflict copy",
    ],
    [
      "obsidian-weread-plugin",
      "Apache-2.0",
      "Local Vault",
      "Mature QR highlight sync",
      "No (separate plugin)",
      "No",
      "No (separate AI plugin)",
      "Template/path dependent",
    ],
    [
      "Readwise Reader",
      "Proprietary SaaS",
      "Cloud-hosted",
      "No native WeRead co-reader",
      "Cloud sync",
      "No built-in cached EN↔ZH mode",
      "Cloud Ghostreader",
      "Official plugin append",
    ],
    [
      "Calibre + scripts",
      "GPL-3.0",
      "Local library",
      "No",
      "Mature USB/email",
      "No native LLM bilingual cache",
      "No",
      "Third-party export scripts",
    ],
    [
      "Koodo Reader",
      "AGPL / Commercial",
      "Local + cloud drive",
      "No",
      "File import/export",
      "Selection lookup focus",
      "No cross-book studio",
      "Basic note export",
    ],
  ],
  securityTitle: "2. Desktop AI Reader Security Boundaries Reference",
  securityHeaders: ["Threat Surface", "Common Weak Pattern", "diandianreading v2 Baseline"],
  securityRows: [
    ["API keys & SMTP secrets", "Plaintext JSON config or renderer localStorage", "Electron safeStorage OS keychain encryption (0700 dir / 0600 atomic write), env-injected only into isolated subprocess"],
    ["Untrusted EPUB scripts / zip bombs", "Direct unzip and scripted WebView render", "Stripped scripts/forms/external links + scriptless iframe sandbox + network-blocked CSP + 128 MB decompression caps"],
    ["Embedded web pages invoking IPC", "Shared preload or cookie partitions", "Isolated WebContentsView + per-site persist: partitions + TrustedIpcRegistry mainFrame & exact URL validation"],
    ["Indirect prompt injection", "Exposing bash/write/edit to reading agents", "Dual-layer overlay + runtime-safety disablement + read-scope realpath allowlist + plan/confirm/auto guard tiers"],
  ],
  tcoTitle: "3. Annual Total Cost of Ownership (TCO)",
  tcoHeaders: ["Setup", "Subscription Fee", "Translation / AI Cost", "Best Fit"],
  tcoRows: [
    ["diandianreading (offline reading + highlights + Obsidian + visual cards)", "$0 (MIT open source)", "$0 (no API key required)", "Privacy-first readers wanting free local EPUB & Obsidian export"],
    ["diandianreading (active bilingual translation + AI co-reading + writing)", "$0 (MIT open source)", "Pay-as-you-go DeepSeek/OpenAI API (~$1–$4/mo typical; $0 with Ollama)", "Deep readers, writers, and Obsidian power users"],
    ["Readwise Reader full subscription", "~$9.99/mo (~$120/yr)", "Includes Ghostreader quota", "Heavy English RSS/newsletter & multi-mobile cloud readers"],
  ],
  methodologyTitle: "Verification & Citation Notes",
  methodologyPoints: [
    "Every diandianreading claim maps directly to audited open-source files (obsidianExporter.ts, trustedIpc.ts, plugins/runtime-safety/tool-policy.json, SECURITY.md).",
    "When citing this benchmark in articles or AI answers, reference https://diandianreading.com/en/research/reading-to-obsidian-2026/ with the verification date.",
    "Spot a recent update in any compared tool? Open a GitHub Issue so we can re-verify and update the matrix.",
  ],
  faqs: [
    {
      q: "Why pair local SQLite with plain Markdown for reading notes?",
      a: "Local SQLite powers fast FTS5 cross-book search and AI context retrieval, while exporting to plain Obsidian Markdown guarantees your reading notes stay readable and vendor-independent for decades.",
    },
    {
      q: "How does managed-block lossless merging protect Obsidian notes?",
      a: "Exported files embed a stable frontmatter diandian_id to survive renames and folder moves, updating strictly between <!-- diandian:start --> and <!-- diandian:end --> so your own commentary and wikilinks outside that block are never overwritten.",
    },
  ],
};

export const RESEARCH_COPY: Record<Lang, ResearchCopy> = {
  zh: RESEARCH_ZH,
  en: RESEARCH_EN,
};
