// 100% browser-local offline utility engines for /tools/* (zero network calls, zero uploads).

export interface KindleBookOutput {
  title: string;
  author: string;
  count: number;
  markdown: string;
}

export interface KindleParseResult {
  books: KindleBookOutput[];
  totalEntries: number;
  deduplicatedCount: number;
}

export interface KindleConvertOptions {
  style: "callout" | "quote";
  includeManagedBlock: boolean;
  includeFrontmatter: boolean;
}

function slugId(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `dd-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function escapeYaml(value: string): string {
  return value.replace(/"/g, '\\"').replace(/\r?\n/g, " ").trim();
}

export function convertKindleClippings(raw: string, options: KindleConvertOptions): KindleParseResult {
  const blocks = raw
    .replace(/^\uFEFF/, "")
    .split(/={5,}\s*\r?\n?/)
    .map((b) => b.trim())
    .filter(Boolean);

  const byBook = new Map<string, { title: string; author: string; items: Array<{ meta: string; text: string }> }>();
  const seen = new Set<string>();
  let totalEntries = 0;
  let deduplicatedCount = 0;

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 3) continue;

    const header = lines[0]!;
    const meta = lines[1]!;
    const text = lines.slice(2).join("\n").trim();
    if (!text) continue;

    let title = header;
    let author = "Unknown";
    const parenMatch = header.match(/^(.*?)\s*[（(]([^()（）]+)[)）]\s*$/);
    if (parenMatch) {
      title = parenMatch[1]!.trim() || header;
      author = parenMatch[2]!.trim() || "Unknown";
    }

    const dedupKey = `${title}::${text.replace(/\s+/g, " ").toLowerCase()}`;
    if (seen.has(dedupKey)) {
      deduplicatedCount += 1;
      continue;
    }
    seen.add(dedupKey);
    totalEntries += 1;

    const existing = byBook.get(title) ?? { title, author, items: [] };
    existing.items.push({ meta, text });
    byBook.set(title, existing);
  }

  const books: KindleBookOutput[] = [];
  for (const entry of byBook.values()) {
    const parts: string[] = [];
    if (options.includeFrontmatter) {
      parts.push(
        "---",
        `title: "${escapeYaml(entry.title)}"`,
        `author: "${escapeYaml(entry.author)}"`,
        `source: kindle`,
        `diandian_id: "${slugId(entry.title)}"`,
        `highlights: ${entry.items.length}`,
        "tags: [reading, kindle, highlights]",
        "---",
        "",
      );
    }
    parts.push(`# ${entry.title}`, "", `> Author: ${entry.author} · Highlights: ${entry.items.length}`, "");

    const bodyLines: string[] = [];
    for (const item of entry.items) {
      const cleanMeta = item.meta.replace(/^-\s*/, "").trim();
      if (options.style === "callout") {
        bodyLines.push(`> [!quote] ${cleanMeta}`);
        for (const l of item.text.split("\n")) {
          bodyLines.push(`> ${l}`);
        }
        bodyLines.push("");
      } else {
        for (const l of item.text.split("\n")) {
          bodyLines.push(`> ${l}`);
        }
        bodyLines.push(`> — *${cleanMeta}*`, "");
      }
    }

    if (options.includeManagedBlock) {
      parts.push("<!-- diandian:start -->", ...bodyLines, "<!-- diandian:end -->", "");
      parts.push("## My Notes & Links", "", "- Add your own [[wikilinks]] outside the managed block so future syncs never overwrite them.");
    } else {
      parts.push(...bodyLines);
    }

    books.push({
      title: entry.title,
      author: entry.author,
      count: entry.items.length,
      markdown: parts.join("\n").trim() + "\n",
    });
  }

  return { books, totalEntries, deduplicatedCount };
}

export interface WeReadFormatOptions {
  bookTitle: string;
  author: string;
  style: "callout" | "quote";
  includeManagedBlock: boolean;
}

export interface WeReadFormatResult {
  title: string;
  chapterCount: number;
  highlightCount: number;
  noteCount: number;
  markdown: string;
}

export function formatWeReadNotes(raw: string, options: WeReadFormatOptions): WeReadFormatResult {
  const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/);
  let detectedTitle = options.bookTitle.trim();
  let detectedAuthor = options.author.trim();
  const chapters: Array<{ heading: string; entries: Array<{ quote: string; note?: string }> }> = [];
  let currentChapter = { heading: "阅读划线 / Highlights", entries: [] as Array<{ quote: string; note?: string }> };

  const pushChapterIfNeeded = () => {
    if (currentChapter.entries.length > 0 && !chapters.includes(currentChapter)) {
      chapters.push(currentChapter);
    }
  };

  let pendingThought: string | null = null;
  let expectingOriginal = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^--\s*来自微信读书/.test(line) || /^\d+个笔记$/.test(line)) continue;

    if (!detectedTitle && /^《.+》$/.test(line)) {
      detectedTitle = line.slice(1, -1).trim();
      continue;
    }

    if (/^[◆●■]\s+/.test(line)) {
      pushChapterIfNeeded();
      currentChapter = { heading: line.replace(/^[◆●■]\s+/, "").trim(), entries: [] };
      pendingThought = null;
      expectingOriginal = false;
      continue;
    }

    if (/^\d{4}\/\d{1,2}\/\d{1,2}\s*发表想法/.test(line)) {
      pendingThought = "";
      expectingOriginal = false;
      continue;
    }

    if (/^原文[:：]/.test(line)) {
      const q = line.replace(/^原文[:：]\s*/, "").trim();
      if (q) {
        currentChapter.entries.push({ quote: q, note: pendingThought?.trim() || undefined });
        pendingThought = null;
        expectingOriginal = false;
      } else {
        expectingOriginal = true;
      }
      continue;
    }

    if (expectingOriginal) {
      currentChapter.entries.push({ quote: line, note: pendingThought?.trim() || undefined });
      pendingThought = null;
      expectingOriginal = false;
      continue;
    }

    if (pendingThought !== null && !/^>>/.test(line)) {
      pendingThought = pendingThought ? `${pendingThought}\n${line}` : line;
      continue;
    }

    if (/^>>\s*/.test(line)) {
      const q = line.replace(/^>>\s*/, "").trim();
      if (q) currentChapter.entries.push({ quote: q });
      continue;
    }

    if (/^(?:想法|点评|笔记)[:：]\s*/.test(line)) {
      const noteText = line.replace(/^(?:想法|点评|笔记)[:：]\s*/, "").trim();
      const last = currentChapter.entries[currentChapter.entries.length - 1];
      if (last && noteText) {
        last.note = last.note ? `${last.note}\n${noteText}` : noteText;
      }
      continue;
    }

    // Fallback: treat standalone non-empty sentence as a highlight quote (skipping short author line right after title).
    if (!detectedAuthor && detectedTitle && chapters.length === 0 && currentChapter.entries.length === 0 && line.length <= 24) {
      detectedAuthor = line;
      continue;
    }
    currentChapter.entries.push({ quote: line });
  }

  pushChapterIfNeeded();

  const finalTitle = detectedTitle || "WeRead Book Notes";
  const finalAuthor = detectedAuthor || "Unknown";
  let highlightCount = 0;
  let noteCount = 0;

  const body: string[] = [];
  for (const ch of chapters) {
    body.push(`## ${ch.heading}`, "");
    for (const item of ch.entries) {
      highlightCount += 1;
      if (item.note) noteCount += 1;
      if (options.style === "callout") {
        body.push("> [!tip] Highlight");
        for (const l of item.quote.split("\n")) body.push(`> ${l}`);
        if (item.note) {
          body.push(">", `> **💭 想法 / Note:** ${item.note.replace(/\n/g, " ")}`);
        }
        body.push("");
      } else {
        for (const l of item.quote.split("\n")) body.push(`> ${l}`);
        if (item.note) {
          body.push("", `- **想法 / Note**: ${item.note}`);
        }
        body.push("");
      }
    }
  }

  const out: string[] = [
    "---",
    `title: "${escapeYaml(finalTitle)}"`,
    `author: "${escapeYaml(finalAuthor)}"`,
    `source: weread`,
    `diandian_id: "${slugId(finalTitle)}"`,
    `highlights: ${highlightCount}`,
    "tags: [reading, weread, obsidian]",
    "---",
    "",
    `# ${finalTitle}`,
    "",
    `> 作者：${finalAuthor} · 划线：${highlightCount} · 想法：${noteCount}`,
    "",
  ];

  if (options.includeManagedBlock) {
    out.push("<!-- diandian:start -->", ...body, "<!-- diandian:end -->", "", "## 个人思考与双链", "", "- 在受管区块外补充你的 [[双链笔记]]，下次同步不会覆盖。");
  } else {
    out.push(...body);
  }

  return {
    title: finalTitle,
    chapterCount: chapters.length,
    highlightCount,
    noteCount,
    markdown: out.join("\n").trim() + "\n",
  };
}

export interface AiToneHit {
  phrase: string;
  category: string;
  count: number;
  suggestion: string;
  ruleId: string;
}

export interface AiToneAnalysis {
  charCount: number;
  score: number; // 0..100 human-voice authenticity score
  totalHits: number;
  hits: AiToneHit[];
  longSentenceCount: number;
}

export interface StyleRuleOption {
  id: string;
  labelZh: string;
  labelEn: string;
  ruleZh: string;
  ruleEn: string;
}

export const STYLE_RULE_OPTIONS: readonly StyleRuleOption[] = [
  {
    id: "no-filler-connectors",
    labelZh: "禁用空洞过渡词（不仅如此 / 总而言之 / 值得注意的是）",
    labelEn: "Ban filler transitions (Furthermore / In conclusion / It is worth noting)",
    ruleZh: "禁止使用「不仅如此」「总而言之」「值得注意的是」「综上所述」「换句话说」等套话连接词，直接用事实和观点衔接。",
    ruleEn: "Avoid filler transitions such as 'Furthermore', 'In conclusion', 'It is worth noting', or 'Moreover'; transition through concrete facts.",
  },
  {
    id: "no-grand-cliches",
    labelZh: "禁用宏大套话（深刻揭示 / 发人深省 / 双刃剑 / delve into）",
    labelEn: "Ban grandiose AI clichés (delve into / tapestry / testament / double-edged sword)",
    ruleZh: "禁止使用「深刻揭示了」「发人深省」「是一把双刃剑」「在当今快速发展的时代」「引发我们深思」等空泛赞叹，改用书中的具体细节与个人亲历感受。",
    ruleEn: "Never use inflated clichés like 'delve into', 'rich tapestry', 'testament to', or 'double-edged sword'; cite specific book passages instead.",
  },
  {
    id: "short-sentences",
    labelZh: "控制单句长度，多用短句与具体主语",
    labelEn: "Prefer crisp sentences with concrete subjects",
    ruleZh: "单句尽量不超过 45 字；拆开层层嵌套的定语长句，主语尽量落到具体的人、书名或场景。",
    ruleEn: "Keep sentences concise and direct; break nested clauses and anchor subjects to concrete authors, characters, or scenes.",
  },
  {
    id: "evidence-first",
    labelZh: "先给原文引文或反直觉细节，再给观点",
    labelEn: "Lead with a concrete quote or counterintuitive detail before generalizing",
    ruleZh: "每个段落先抛出书中的具体引文、数字或反直觉案例，再给出一句克制的个人判断，不写鸡汤式升华结尾。",
    ruleEn: "Start key paragraphs with a real quote, example, or tension from the text before offering a restrained takeaway—no motivational wrap-up.",
  },
  {
    id: "no-exclamation-spam",
    labelZh: "克制感叹号与三段式排比",
    labelEn: "Avoid exclamation-mark spam and repetitive rule-of-three lists",
    ruleZh: "全文克制使用感叹号和「既……又……更……」机械排比，保持像和朋友聊天一样的自然语流。",
    ruleEn: "Avoid exclamation-mark overuse and mechanical three-part parallelisms; keep a natural conversational cadence.",
  },
];

const CLICHE_PATTERNS: Array<{ pattern: RegExp; phrase: string; categoryZh: string; categoryEn: string; suggestionZh: string; suggestionEn: string; ruleId: string }> = [
  { pattern: /不仅如此/g, phrase: "不仅如此", categoryZh: "空洞连接词", categoryEn: "Filler transition", suggestionZh: "删掉，直接接下一个事实或例子", suggestionEn: "Delete and jump straight to the next fact", ruleId: "no-filler-connectors" },
  { pattern: /总而言之|综上所述/g, phrase: "总而言之 / 综上所述", categoryZh: "套话总结", categoryEn: "Canned wrap-up", suggestionZh: "用一句具体观察或留白收尾，不要强行总结", suggestionEn: "End with one concrete observation instead of summarizing", ruleId: "no-filler-connectors" },
  { pattern: /值得注意的是|不可否认的是/g, phrase: "值得注意的是 / 不可否认", categoryZh: "空洞连接词", categoryEn: "Filler transition", suggestionZh: "直接说你注意到的具体点", suggestionEn: "State the observation directly", ruleId: "no-filler-connectors" },
  { pattern: /深刻揭示了?|发人深省|耐人寻味/g, phrase: "深刻揭示 / 发人深省", categoryZh: "宏大 AI 腔", categoryEn: "Inflated praise", suggestionZh: "换成「作者在第 X 章提到……」等具体描写", suggestionEn: "Cite the concrete chapter or argument instead", ruleId: "no-grand-cliches" },
  { pattern: /是一把双刃剑|双刃剑/g, phrase: "双刃剑", categoryZh: "宏大 AI 腔", categoryEn: "Cliché metaphor", suggestionZh: "直接写出具体收益和具体代价", suggestionEn: "Name the exact benefit and exact tradeoff", ruleId: "no-grand-cliches" },
  { pattern: /在当今.{0,8}时代|在这个.{0,8}的时代/g, phrase: "在当今……的时代", categoryZh: "作文开头套话", categoryEn: "Generic opener", suggestionZh: "删掉时代背景铺垫，直接切入书本身", suggestionEn: "Cut the macro opener and start with the book", ruleId: "no-grand-cliches" },
  { pattern: /赋能|抓手|闭环思维|底层逻辑/g, phrase: "赋能 / 抓手 / 底层逻辑", categoryZh: "黑话套话", categoryEn: "Buzzword", suggestionZh: "用日常动词讲清楚具体发生了什么", suggestionEn: "Replace with plain everyday verbs", ruleId: "no-grand-cliches" },
  { pattern: /\b(?:delve into|delving into|rich tapestry|testament to|double-edged sword)\b/gi, phrase: "delve into / tapestry / testament", categoryZh: "英文高频 AI 腔", categoryEn: "AI cliché", suggestionZh: "改用 explore/examine 或直接描写书中的论点", suggestionEn: "Replace with plain verbs or a specific passage", ruleId: "no-grand-cliches" },
  { pattern: /\b(?:furthermore|moreover|in conclusion|it is worth noting|needless to say)\b/gi, phrase: "Furthermore / In conclusion / worth noting", categoryZh: "英文空洞过渡", categoryEn: "Filler transition", suggestionZh: "删掉过渡词，直接陈述下一句", suggestionEn: "Delete the transition and state the point directly", ruleId: "no-filler-connectors" },
  { pattern: /\b(?:in today's fast-paced world|game-changer|unlock the power)\b/gi, phrase: "fast-paced world / game-changer", categoryZh: "英文营销套话", categoryEn: "Hype cliché", suggestionZh: "用具体对比或真实体验替代", suggestionEn: "Use concrete evidence or personal reading experience", ruleId: "no-grand-cliches" },
];

export function analyzeAiTone(text: string, lang: "zh" | "en"): AiToneAnalysis {
  const trimmed = text.trim();
  const charCount = trimmed.length;
  if (!trimmed) {
    return { charCount: 0, score: 100, totalHits: 0, hits: [], longSentenceCount: 0 };
  }

  const hits: AiToneHit[] = [];
  let totalHits = 0;

  for (const item of CLICHE_PATTERNS) {
    const matches = trimmed.match(item.pattern);
    if (matches && matches.length > 0) {
      totalHits += matches.length;
      hits.push({
        phrase: item.phrase,
        category: lang === "zh" ? item.categoryZh : item.categoryEn,
        count: matches.length,
        suggestion: lang === "zh" ? item.suggestionZh : item.suggestionEn,
        ruleId: item.ruleId,
      });
    }
  }

  const exclamations = (trimmed.match(/[!！]/g) || []).length;
  if (exclamations >= 3) {
    totalHits += exclamations - 2;
    hits.push({
      phrase: lang === "zh" ? `感叹号过多（${exclamations} 处）` : `Excessive exclamation marks (${exclamations})`,
      category: lang === "zh" ? "情绪夸张" : "Over-excited tone",
      count: exclamations,
      suggestion: lang === "zh" ? "大部分感叹号改为句号，让观点自己说话" : "Turn most exclamation marks into periods",
      ruleId: "no-exclamation-spam",
    });
  }

  const sentences = trimmed.split(/[。！？.!?\n]+/).map((s) => s.trim()).filter(Boolean);
  const longSentenceCount = sentences.filter((s) => {
    const isEn = /[a-zA-Z]{6,}/.test(s) && !/[\u4e00-\u9fa5]/.test(s);
    return isEn ? s.split(/\s+/).length > 32 : s.length > 65;
  }).length;

  const penalty = Math.min(82, totalHits * 11 + longSentenceCount * 5);
  const score = Math.max(18, 100 - penalty);
  return { charCount, score, totalHits, hits, longSentenceCount };
}

export function buildStyleMd(selectedIds: string[], lang: "zh" | "en"): string {
  const picked = STYLE_RULE_OPTIONS.filter((r) => selectedIds.includes(r.id));
  if (lang === "zh") {
    return [
      "# STYLE.md — 我的去 AI 味读书写作准则",
      "",
      "> 放入点点读书（diandianreading）本地工作目录后，twin-context 插件会在每轮对话与书评起草前自动热加载。",
      "",
      "## 写作底线",
      ...(picked.length > 0
        ? picked.map((r) => `- ${r.ruleZh}`)
        : ["- 保持克制、平实，优先引用书中具体细节和我的真实划线。"]),
      "",
      "## 结构偏好",
      "- 开头直接从最打动我的一个句子或反直觉场景切入，不写宏大背景铺垫。",
      "- 引文必须忠于我自己的书库划线，不编造页码或未读过的情节。",
      "",
    ].join("\n");
  }
  return [
    "# STYLE.md — Personal Anti-Cliché Reading Voice",
    "",
    "> Place this file in your diandianreading local workspace; the twin-context plugin hot-loads it before every AI drafting turn.",
    "",
    "## Voice Guardrails",
    ...(picked.length > 0
      ? picked.map((r) => `- ${r.ruleEn}`)
      : ["- Keep prose concise, grounded in specific book passages and my real highlights."]),
    "",
    "## Structure Preferences",
    "- Open with one concrete quote, scene, or tension from the book—never a macro cliché.",
    "- Ground arguments strictly in my saved highlights; never invent passages or citations.",
    "",
  ].join("\n");
}
