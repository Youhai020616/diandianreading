import { useEffect, useState } from "react";
import type {
  ObsidianBatchExportOutcome,
  ObsidianExportConfig,
  ObsidianFolderMode,
  ObsidianTemplatePreset,
} from "../../types/desktop";
import { IconFolder, IconRefresh } from "../Icons";
import { ObsidianVaultPicker } from "../ObsidianVaultPicker";

const TEMPLATE_VARIABLES = [
  "{{title}}",
  "{{author}}",
  "{{shelf_group}}",
  "{{category}}",
  "{{reading_status}}",
  "{{reading_progress}}",
  "{{reading_time}}",
  "{{finished_at}}",
  "{{weread_url}}",
  "{{cover}}",
  "{{description}}",
  "{{reviews}}",
  "{{highlights}}",
];

/** Which Obsidian vault exports go to, template/folder preferences, and batch sync. */
export function ObsidianExportSettings() {
  const [vaultPath, setVaultPath] = useState<string | null>(null);
  const [changingVault, setChangingVault] = useState(false);
  const [readError, setReadError] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);

  const [config, setConfig] = useState<ObsidianExportConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedHint, setSavedHint] = useState("");
  const [syncingAll, setSyncingAll] = useState(false);
  const [batchResult, setBatchResult] = useState<ObsidianBatchExportOutcome | null>(null);
  const [batchError, setBatchError] = useState("");

  useEffect(() => {
    let active = true;
    setReadError(false);
    void Promise.all([
      window.diandian.obsidian.getVault(),
      window.diandian.obsidian.getConfig(),
    ]).then(
      ([{ vaultPath: path }, cfg]) => {
        if (!active) return;
        setVaultPath(path);
        setConfig(cfg);
      },
      () => {
        if (active) setReadError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [readAttempt]);

  const updateConfig = async (patch: Partial<ObsidianExportConfig>) => {
    if (!config) return;
    const optimistic = { ...config, ...patch };
    setConfig(optimistic);
    setSaving(true);
    setSavedHint("");
    try {
      const saved = await window.diandian.obsidian.saveConfig(patch);
      setConfig(saved);
      setSavedHint("已保存");
      setTimeout(() => setSavedHint(""), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleBatchExportAll = async () => {
    setSyncingAll(true);
    setBatchError("");
    setBatchResult(null);
    try {
      const res = await window.diandian.obsidian.exportAllBooks();
      setBatchResult(res);
    } catch (cause) {
      setBatchError(cause instanceof Error ? cause.message : "批量同步到 Obsidian 失败");
    } finally {
      setSyncingAll(false);
    }
  };

  const vaultName = vaultPath?.split(/[\\/]/).filter(Boolean).pop() || vaultPath;

  return (
    <section className="editorial-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h3 style={{ margin: 0, fontFamily: "var(--font-serif)", fontSize: 16 }}>导出到 Obsidian</h3>
        <p style={{ margin: "6px 0 0", color: "var(--ink-secondary)", lineHeight: 1.6 }}>
          支持单本或一键全量将书籍划线、整书书评与创作草稿同步到 Obsidian，按书内章节顺序排版，并自动保留你在 Obsidian 里手写的内容与自定义属性。
        </p>
      </div>

      {readError && (
        <div role="alert">
          <span>暂时无法读取当前连接的笔记库。</span>{" "}
          <button className="btn sm" type="button" onClick={() => setReadAttempt((n) => n + 1)}>重试</button>
        </div>
      )}
      {vaultPath === null && !readError && <div role="status">正在读取笔记库连接…</div>}
      {vaultPath && !changingVault && (
        <div className="conn-group">
          <div className="conn-row">
            <div className="conn-card-head">
              <strong className="conn-card-title" style={{ overflowWrap: "anywhere" }}>
                <IconFolder size={15} /> {vaultName}
              </strong>
              <span className="badge sage">已连接</span>
            </div>
            <div className="conn-card-meta" style={{ overflowWrap: "anywhere", userSelect: "text" }}>{vaultPath}</div>
            <div className="conn-card-actions" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                className="btn sm primary"
                type="button"
                disabled={syncingAll}
                onClick={() => void handleBatchExportAll()}
              >
                <IconRefresh size={13} />
                <span>{syncingAll ? "正在全量同步…" : "一键同步全部书目到 Obsidian"}</span>
              </button>
              <button className="btn sm" type="button" onClick={() => setChangingVault(true)}>更换笔记库</button>
            </div>
          </div>
        </div>
      )}
      {(vaultPath === "" || changingVault) && (
        <ObsidianVaultPicker
          actionLabel="连接这个笔记库"
          onConnect={async (path) => {
            setVaultPath(path);
            setChangingVault(false);
          }}
          onCancel={changingVault ? () => setChangingVault(false) : undefined}
          cancelLabel="取消更换"
        />
      )}

      {batchResult && (
        <div
          role="status"
          style={{
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--accent-soft)",
            color: "var(--ink)",
            fontSize: 12.5,
            lineHeight: 1.6,
          }}
        >
          <strong>批量同步完成：</strong>
          共处理 {batchResult.totalBooks} 本书目 · 新写入 {batchResult.writtenCount} · 无损合并 {batchResult.mergedCount} · 未变化跳过 {batchResult.unchangedCount}
          {batchResult.conflictCount > 0 ? ` · 正文区冲突 ${batchResult.conflictCount}（已输出冲突副本）` : ""}
          {batchResult.bookshelfMdPath ? ` · 已更新书架总览（${batchResult.bookshelfMdPath}${batchResult.bookshelfBasePath ? ` & ${batchResult.bookshelfBasePath}` : ""}）` : ""}
          {batchResult.errors.length > 0 ? ` · 失败 ${batchResult.errors.length}` : ""}
        </div>
      )}
      {batchError && (
        <div role="alert" style={{ padding: "10px 12px", borderRadius: 10, background: "var(--danger-soft)", color: "var(--danger)", fontSize: 12.5 }}>
          {batchError}
        </div>
      )}

      {config && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 4, borderTop: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 13.5 }}>目录、模板与自动同步偏好</strong>
            {(saving || savedHint) && (
              <span style={{ fontSize: 12, color: "var(--accent)" }}>{saving ? "保存中…" : savedHint}</span>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="field-group" style={{ margin: 0 }}>
              <label className="field-label">书籍保存子目录</label>
              <input
                className="input"
                value={config.booksSubdir}
                onChange={(e) => setConfig({ ...config, booksSubdir: e.target.value })}
                onBlur={() => void updateConfig({ booksSubdir: config.booksSubdir })}
                placeholder="DiandianReading/Books"
              />
            </div>

            <div className="field-group" style={{ margin: 0 }}>
              <label className="field-label">目录组织方式</label>
              <select
                className="input"
                value={config.folderMode}
                onChange={(e) => void updateConfig({ folderMode: e.target.value as ObsidianFolderMode })}
              >
                <option value="flat">单层平铺（推荐：书名.md）</option>
                <option value="shelf-group">按微信读书书架分组建子目录</option>
                <option value="category">按书籍分类建子目录</option>
                <option value="author">按作者建子目录</option>
                <option value="book-folder">每本书独立文件夹（旧版）</option>
              </select>
            </div>
          </div>

          <div className="field-group" style={{ margin: 0 }}>
            <label className="field-label">Markdown 导出风格</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {(
                [
                  { id: "callout", label: "Obsidian Callout 卡片风" },
                  { id: "classic", label: "极简引用风" },
                  { id: "custom", label: "自定义模板" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="quick-chip"
                  style={
                    config.templatePreset === preset.id
                      ? { background: "var(--accent-soft)", color: "var(--accent-hover)", borderColor: "var(--accent-border)" }
                      : undefined
                  }
                  onClick={() => void updateConfig({ templatePreset: preset.id as ObsidianTemplatePreset })}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {config.templatePreset === "custom" && (
            <div className="field-group" style={{ margin: 0 }}>
              <label className="field-label">自定义正文模板（托管区块内部渲染）</label>
              <textarea
                className="textarea mono"
                rows={6}
                value={config.customTemplate}
                onChange={(e) => setConfig({ ...config, customTemplate: e.target.value })}
                onBlur={() => void updateConfig({ customTemplate: config.customTemplate })}
                style={{ fontSize: 12 }}
              />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                {TEMPLATE_VARIABLES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="btn sm ghost mono"
                    style={{ fontSize: 11, padding: "2px 6px" }}
                    onClick={() => {
                      const next = `${config.customTemplate}${config.customTemplate.endsWith("\n") ? "" : "\n"}${v}`;
                      void updateConfig({ customTemplate: next });
                    }}
                  >
                    + {v}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 7, fontSize: 13 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.includeCover}
                onChange={(e) => void updateConfig({ includeCover: e.target.checked })}
              />
              <span>包含书籍封面图</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.includeColorStyle}
                onChange={(e) => void updateConfig({ includeColorStyle: e.target.checked })}
              />
              <span>保留微信读书划线颜色风格（红 / 紫 / 蓝 / 绿 / 黄）</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.includeWeReadLink}
                onChange={(e) => void updateConfig({ includeWeReadLink: e.target.checked })}
              />
              <span>附加微信读书原书直达链接</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.generateBookshelfIndex}
                onChange={(e) => void updateConfig({ generateBookshelfIndex: e.target.checked })}
              />
              <span>自动生成 Obsidian 书架总览（<code>书架.md</code> + 原生 <code>书架.base</code> 封面墙）</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.exportShelfWithoutNotes}
                onChange={(e) => void updateConfig({ exportShelfWithoutNotes: e.target.checked })}
              />
              <span>同步时也为微信读书书架上暂无划线的书生成单书卡片 .md（默认仅在 <code>书架.md</code> 总览列出）</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.autoSyncAfterWeRead}
                onChange={(e) => void updateConfig({ autoSyncAfterWeRead: e.target.checked })}
              />
              <span>微信读书同步完成后默认自动更新 Obsidian</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={config.dailyNoteEnabled}
                onChange={(e) => void updateConfig({ dailyNoteEnabled: e.target.checked })}
              />
              <span>将微信读书新增划线追加到 Obsidian Daily Note</span>
            </label>
          </div>

          {config.dailyNoteEnabled && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field-group" style={{ margin: 0 }}>
                <label className="field-label">Daily Note 目录</label>
                <input
                  className="input"
                  value={config.dailyNoteFolder}
                  onChange={(e) => setConfig({ ...config, dailyNoteFolder: e.target.value })}
                  onBlur={() => void updateConfig({ dailyNoteFolder: config.dailyNoteFolder })}
                  placeholder="Daily Notes"
                />
              </div>
              <div className="field-group" style={{ margin: 0 }}>
                <label className="field-label">日期路径格式</label>
                <select
                  className="input"
                  value={config.dailyNoteDateFormat}
                  onChange={(e) =>
                    void updateConfig({
                      dailyNoteDateFormat: e.target.value as "YYYY-MM-DD" | "YYYY/MM/YYYY-MM-DD",
                    })
                  }
                >
                  <option value="YYYY-MM-DD">YYYY-MM-DD.md</option>
                  <option value="YYYY/MM/YYYY-MM-DD">YYYY/MM/YYYY-MM-DD.md</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      <details style={{ color: "var(--ink-secondary)", fontSize: 12.5, lineHeight: 1.65 }}>
        <summary style={{ cursor: "pointer" }}>了解无损合并与导出规则</summary>
        <p>书籍笔记会自动按原书章节与句内位置排序，并把自动同步内容包裹在 <code>&lt;!-- diandian:start --&gt;</code> 与 <code>&lt;!-- diandian:end --&gt;</code> 之间。</p>
        <p>你在区块外手写的读后感、双链，以及自行添加的 YAML 属性与标签，下次同步时都会<strong>自动保留并无损合并</strong>；只有直接修改同步区块正文时才会生成 <code>.diandian-conflict.md</code> 保护原稿。</p>
        <p style={{ marginBottom: 0 }}>即使你在 Obsidian 中重命名或移动了笔记文件，点点读书也会通过 <code>diandian_id</code> 自动定位原文件，不会产生重复副本。</p>
      </details>
    </section>
  );
}
