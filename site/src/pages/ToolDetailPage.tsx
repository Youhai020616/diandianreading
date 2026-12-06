import { useMemo, useState, type ChangeEvent } from "react";
import type { Lang } from "../i18n";
import { routePath } from "../routes";
import {
  STYLE_RULE_OPTIONS,
  analyzeAiTone,
  buildStyleMd,
  convertKindleClippings,
  formatWeReadNotes,
} from "../toolEngines";
import { TOOLS_BY_LANG, getTool, type ToolSlug } from "../toolsData";

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function KindleToolUI({ lang, sampleInput }: { lang: Lang; sampleInput: string }) {
  const [raw, setRaw] = useState(sampleInput);
  const [style, setStyle] = useState<"callout" | "quote">("callout");
  const [includeManagedBlock, setIncludeManagedBlock] = useState(true);
  const [includeFrontmatter, setIncludeFrontmatter] = useState(true);
  const [selectedBookIdx, setSelectedBookIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const result = useMemo(
    () => convertKindleClippings(raw, { style, includeManagedBlock, includeFrontmatter }),
    [raw, style, includeManagedBlock, includeFrontmatter],
  );
  const activeBook = result.books[Math.min(selectedBookIdx, Math.max(0, result.books.length - 1))];

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRaw(text);
    setSelectedBookIdx(0);
  };

  const handleCopy = async () => {
    if (!activeBook) return;
    await navigator.clipboard.writeText(activeBook.markdown);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="tool-workbench">
      <div className="tool-toolbar">
        <label className="btn btn-ghost btn-sm tool-file-btn">
          {lang === "zh" ? "选择本地 My Clippings.txt" : "Load My Clippings.txt"}
          <input type="file" accept=".txt,text/plain" onChange={(e) => void handleFile(e)} />
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRaw(sampleInput); setSelectedBookIdx(0); }}>
          {lang === "zh" ? "填充示例" : "Load sample"}
        </button>
        <label className="tool-check">
          <input type="checkbox" checked={style === "callout"} onChange={(e) => setStyle(e.target.checked ? "callout" : "quote")} />
          <span>{lang === "zh" ? "Obsidian Callout 样式" : "Obsidian Callout style"}</span>
        </label>
        <label className="tool-check">
          <input type="checkbox" checked={includeManagedBlock} onChange={(e) => setIncludeManagedBlock(e.target.checked)} />
          <span>{lang === "zh" ? "受管区块防覆盖标记" : "Managed-block markers"}</span>
        </label>
        <label className="tool-check">
          <input type="checkbox" checked={includeFrontmatter} onChange={(e) => setIncludeFrontmatter(e.target.checked)} />
          <span>YAML Frontmatter</span>
        </label>
      </div>

      <div className="tool-split">
        <div className="tool-pane">
          <label className="tool-label" htmlFor="kindle-input">
            {lang === "zh" ? "粘贴 My Clippings.txt 原文" : "Paste My Clippings.txt content"}
          </label>
          <textarea
            id="kindle-input"
            className="tool-textarea"
            value={raw}
            onChange={(e) => { setRaw(e.target.value); setSelectedBookIdx(0); }}
            rows={14}
          />
          <p className="tool-stats">
            {lang === "zh"
              ? `已解析 ${result.books.length} 本书 · ${result.totalEntries} 条有效划线（自动去重 ${result.deduplicatedCount} 条）`
              : `Parsed ${result.books.length} book(s) · ${result.totalEntries} highlights (${result.deduplicatedCount} duplicates removed)`}
          </p>
        </div>

        <div className="tool-pane">
          <div className="tool-output-head">
            <span className="tool-label">{lang === "zh" ? "Obsidian Markdown 输出预览" : "Obsidian Markdown preview"}</span>
            <div className="tool-output-actions">
              <button type="button" className="btn btn-sm" disabled={!activeBook} onClick={() => void handleCopy()}>
                {copied ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制 Markdown" : "Copy Markdown"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!activeBook}
                onClick={() => activeBook && downloadTextFile(`${activeBook.title.slice(0, 48)}.md`, activeBook.markdown)}
              >
                {lang === "zh" ? "下载 .md" : "Download .md"}
              </button>
            </div>
          </div>

          {result.books.length > 1 && (
            <div className="tool-book-tabs" role="tablist">
              {result.books.map((book, idx) => (
                <button
                  key={book.title}
                  type="button"
                  role="tab"
                  aria-selected={idx === selectedBookIdx}
                  className={idx === selectedBookIdx ? "tool-tab active" : "tool-tab"}
                  onClick={() => setSelectedBookIdx(idx)}
                >
                  {book.title} ({book.count})
                </button>
              ))}
            </div>
          )}

          <pre className="tool-pre">
            <code>{activeBook ? activeBook.markdown : lang === "zh" ? "请粘贴包含 ========== 分隔符的 Kindle Clippings 内容。" : "Paste valid Kindle clippings separated by ==========."}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}

function WeReadToolUI({ lang, sampleInput }: { lang: Lang; sampleInput: string }) {
  const [raw, setRaw] = useState(sampleInput);
  const [bookTitle, setBookTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [style, setStyle] = useState<"callout" | "quote">("callout");
  const [includeManagedBlock, setIncludeManagedBlock] = useState(true);
  const [copied, setCopied] = useState(false);

  const result = useMemo(
    () => formatWeReadNotes(raw, { bookTitle, author, style, includeManagedBlock }),
    [raw, bookTitle, author, style, includeManagedBlock],
  );

  const handleCopy = async () => {
    await navigator.clipboard.writeText(result.markdown);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="tool-workbench">
      <div className="tool-toolbar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRaw(sampleInput); setBookTitle(""); setAuthor(""); }}>
          {lang === "zh" ? "填充示例笔记" : "Load sample"}
        </button>
        <input
          type="text"
          className="tool-input"
          placeholder={lang === "zh" ? "覆盖书名（留空自动识别）" : "Override title (auto-detected)"}
          value={bookTitle}
          onChange={(e) => setBookTitle(e.target.value)}
        />
        <input
          type="text"
          className="tool-input"
          placeholder={lang === "zh" ? "覆盖作者（留空自动识别）" : "Override author (auto-detected)"}
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
        />
        <label className="tool-check">
          <input type="checkbox" checked={style === "callout"} onChange={(e) => setStyle(e.target.checked ? "callout" : "quote")} />
          <span>Callout</span>
        </label>
        <label className="tool-check">
          <input type="checkbox" checked={includeManagedBlock} onChange={(e) => setIncludeManagedBlock(e.target.checked)} />
          <span>{lang === "zh" ? "受管区块" : "Managed block"}</span>
        </label>
      </div>

      <div className="tool-split">
        <div className="tool-pane">
          <label className="tool-label" htmlFor="weread-input">
            {lang === "zh" ? "粘贴微信读书导出的纯文本笔记" : "Paste exported WeRead plain-text notes"}
          </label>
          <textarea
            id="weread-input"
            className="tool-textarea"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            rows={14}
          />
          <p className="tool-stats">
            {lang === "zh"
              ? `书名《${result.title}》 · ${result.chapterCount} 个章节 · ${result.highlightCount} 条划线 · ${result.noteCount} 条想法`
              : `${result.title} · ${result.chapterCount} chapter(s) · ${result.highlightCount} highlight(s) · ${result.noteCount} note(s)`}
          </p>
        </div>

        <div className="tool-pane">
          <div className="tool-output-head">
            <span className="tool-label">{lang === "zh" ? "Obsidian Markdown 输出" : "Obsidian Markdown output"}</span>
            <div className="tool-output-actions">
              <button type="button" className="btn btn-sm" onClick={() => void handleCopy()}>
                {copied ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制 Markdown" : "Copy Markdown"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => downloadTextFile(`${result.title.slice(0, 48)}.md`, result.markdown)}
              >
                {lang === "zh" ? "下载 .md" : "Download .md"}
              </button>
            </div>
          </div>
          <pre className="tool-pre">
            <code>{result.markdown}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}

function AiToneToolUI({ lang, sampleInput }: { lang: Lang; sampleInput: string }) {
  const [text, setText] = useState(sampleInput);
  const [selectedRules, setSelectedRules] = useState<string[]>([
    "no-filler-connectors",
    "no-grand-cliches",
    "short-sentences",
    "evidence-first",
  ]);
  const [copied, setCopied] = useState(false);

  const analysis = useMemo(() => analyzeAiTone(text, lang), [text, lang]);
  const styleMd = useMemo(() => buildStyleMd(selectedRules, lang), [selectedRules, lang]);

  const toggleRule = (id: string) => {
    setSelectedRules((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(styleMd);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="tool-workbench">
      <div className="tool-toolbar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setText(sampleInput)}>
          {lang === "zh" ? "恢复示例 AI 腔书评" : "Reset sample draft"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setText("")}>
          {lang === "zh" ? "清空" : "Clear"}
        </button>
      </div>

      <div className="tool-split">
        <div className="tool-pane">
          <label className="tool-label" htmlFor="tone-input">
            {lang === "zh" ? "粘贴你的书评、小红书文案或 AI 初稿" : "Paste your book review or AI draft"}
          </label>
          <textarea
            id="tone-input"
            className="tool-textarea"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
          />
          <div className="tone-score-card">
            <div>
              <span className="tone-score-label">{lang === "zh" ? "自然人味指数" : "Human-Voice Score"}</span>
              <strong className="tone-score-val">{analysis.score} / 100</strong>
            </div>
            <p className="tool-stats">
              {lang === "zh"
                ? `字数 ${analysis.charCount} · 检出 ${analysis.totalHits} 处 AI 腔/套话信号 · 过长句 ${analysis.longSentenceCount} 处`
                : `${analysis.charCount} chars · ${analysis.totalHits} AI cliché hit(s) · ${analysis.longSentenceCount} dense sentence(s)`}
            </p>
          </div>

          {analysis.hits.length > 0 ? (
            <ul className="tone-hit-list">
              {analysis.hits.map((hit) => (
                <li key={hit.phrase} className="tone-hit-item">
                  <div>
                    <strong>{hit.phrase}</strong> <span className="guide-badge">{hit.category} ×{hit.count}</span>
                  </div>
                  <p>{hit.suggestion}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tool-stats">
              {lang === "zh" ? "未检出明显高频 AI 套话，语感比较自然！" : "No obvious high-frequency AI clichés detected."}
            </p>
          )}
        </div>

        <div className="tool-pane">
          <div className="tool-output-head">
            <span className="tool-label">{lang === "zh" ? "勾选并生成你的 STYLE.md" : "Generate your STYLE.md"}</span>
            <div className="tool-output-actions">
              <button type="button" className="btn btn-sm" onClick={() => void handleCopy()}>
                {copied ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制 STYLE.md" : "Copy STYLE.md"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadTextFile("STYLE.md", styleMd)}>
                {lang === "zh" ? "下载 STYLE.md" : "Download STYLE.md"}
              </button>
            </div>
          </div>

          <div className="rule-checks">
            {STYLE_RULE_OPTIONS.map((rule) => (
              <label key={rule.id} className="tool-check">
                <input
                  type="checkbox"
                  checked={selectedRules.includes(rule.id)}
                  onChange={() => toggleRule(rule.id)}
                />
                <span>{lang === "zh" ? rule.labelZh : rule.labelEn}</span>
              </label>
            ))}
          </div>

          <pre className="tool-pre">
            <code>{styleMd}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}

export function ToolDetailPage({ lang, slug }: { lang: Lang; slug: ToolSlug }) {
  const tool = getTool(lang, slug);
  const homePath = routePath({ kind: "home", lang });
  const toolsPath = routePath({ kind: "tools-index", lang });
  const downloadPath = routePath({ kind: "download", lang });
  const otherTools = TOOLS_BY_LANG[lang].filter((t) => t.slug !== slug);

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <a href={toolsPath}>{lang === "zh" ? "在线工具" : "Tools"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{tool.shortTitle}</span>
          </nav>

          <div className="guide-card-meta">
            <span className="guide-badge">{tool.badge}</span>
            <span className="guide-time">{lang === "zh" ? "免费 · 本地离线" : "Free · Browser-local"}</span>
          </div>
          <h1 className="h1 subpage-title">{tool.title}</h1>
          <p className="lede">{tool.description}</p>
          <p className="privacy-pill">{tool.privacyBanner}</p>
        </div>
      </header>

      <section className="section">
        <div className="wrap">
          {slug === "kindle-to-obsidian" && <KindleToolUI lang={lang} sampleInput={tool.sampleInput} />}
          {slug === "weread-to-obsidian-formatter" && <WeReadToolUI lang={lang} sampleInput={tool.sampleInput} />}
          {slug === "ai-tone-checker" && <AiToneToolUI lang={lang} sampleInput={tool.sampleInput} />}
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap article-wrap">
          <div className="faq article-faq">
            <h2 className="h2">{lang === "zh" ? "工具常见问题" : "Tool FAQ"}</h2>
            {tool.faqs.map((item) => (
              <details key={item.q} open>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>

          <div className="compare-callout">
            <div>
              <p className="eyebrow">{lang === "zh" ? "升级到桌面全自动工作流" : "UPGRADE TO THE FULL DESKTOP STUDIO"}</p>
              <h2 className="h3">{lang === "zh" ? "免费下载开源桌面端「点点读书」" : "Download diandianreading (MIT Open Source)"}</h2>
              <p className="lede">
                {lang === "zh"
                  ? "告别手工复制粘贴：微信读书书架自动增量同步、Kindle 整库去重导入、本地双语 EPUB、跨书 AI 伴读与无损合并 Obsidian。"
                  : "Automate WeRead & Kindle sync, bilingual EPUB reading, cross-book AI synthesis, STYLE.md learning, and lossless Obsidian export."}
              </p>
            </div>
            <a className="btn" href={downloadPath}>
              {lang === "zh" ? "下载桌面版" : "Download desktop app"}
            </a>
          </div>

          <div className="related-block">
            <h2 className="h3">{lang === "zh" ? "更多免费离线工具" : "More Free Offline Tools"}</h2>
            <div className="guide-grid guide-grid-compact">
              {otherTools.map((other) => {
                const href = routePath({ kind: "tool-detail", lang, slug: other.slug });
                return (
                  <article key={other.slug} className="guide-card">
                    <span className="guide-badge">{other.badge}</span>
                    <h3 className="guide-card-title-sm">
                      <a href={href}>{other.shortTitle}</a>
                    </h3>
                    <p className="guide-card-desc">{other.description}</p>
                    <a className="guide-card-link" href={href}>
                      {lang === "zh" ? "立即使用 →" : "Open tool →"}
                    </a>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}
