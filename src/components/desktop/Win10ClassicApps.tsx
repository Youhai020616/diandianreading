import React, { useEffect, useMemo, useRef, useState } from "react";
import type { BookRecord, DownloadedBookFile, DraftRecord } from "../../types/desktop";
import { Win10AppIcon, type Win10IconId } from "./Win10Icons";

/* ==================== Personalization & Theme Types ==================== */

export type Win10WallpaperId = "hero" | "light-1903" | "aurora" | "sunset";
export type Win10IconSize = "small" | "medium" | "large";

export interface Win10Personalization {
  wallpaper: Win10WallpaperId;
  accentColor: string;
  taskbarTheme: "dark" | "light";
  iconSize: Win10IconSize;
}

export const WIN10_ACCENT_PRESETS = [
  { name: "经典 Windows 蓝", hex: "#0078d4" },
  { name: "湖光青", hex: "#0099bc" },
  { name: "丁香紫", hex: "#744da9" },
  { name: "珊瑚红", hex: "#e74856" },
  { name: "森林绿", hex: "#10893e" },
  { name: "暖琥珀", hex: "#ca5010" },
] as const;

export const WIN10_WALLPAPER_PRESETS: ReadonlyArray<{
  id: Win10WallpaperId;
  label: string;
  desc: string;
}> = [
  { id: "hero", label: "Win10 经典光束", desc: "标志性深海蓝光束" },
  { id: "light-1903", label: "Win10 浅蓝微风", desc: "1903 经典亮蓝主题" },
  { id: "aurora", label: "极夜星岚", desc: "护眼深邃书房夜色" },
  { id: "sunset", label: "落日书房", desc: "暖金琥珀光影" },
];

/* ==================== 1. Authentic Windows 10 File Explorer («此电脑») ==================== */

type ExplorerSection = "this-pc" | "library" | "notes" | "drafts" | "desktop";

interface WinFileExplorerAppProps {
  initialSection?: ExplorerSection;
  books: BookRecord[];
  downloadFiles: DownloadedBookFile[];
  drafts: DraftRecord[];
  desktopShortcuts: ReadonlyArray<{ id: string; icon: Win10IconId; label: string; onLaunch(): void }>;
  onReadBook(file: DownloadedBookFile): void;
  onOpenNotesBook(bookId: string): void;
  onOpenDrafts(): void;
  onOpenBookcase(): void;
  onOpenDiscover(): void;
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.(epub|pdf|mobi|azw3|txt)$/i, "").trim();
}

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return "电子书";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const WinFileExplorerApp: React.FC<WinFileExplorerAppProps> = ({
  initialSection = "this-pc",
  books,
  downloadFiles,
  drafts,
  desktopShortcuts,
  onReadBook,
  onOpenNotesBook,
  onOpenDrafts,
  onOpenBookcase,
  onOpenDiscover,
}) => {
  const [section, setSection] = useState<ExplorerSection>(initialSection);
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  const sectionLabels: Record<ExplorerSection, string> = {
    "this-pc": "此电脑",
    library: "本地书库",
    notes: "阅读笔记",
    drafts: "创作草稿",
    desktop: "桌面",
  };

  const q = query.trim().toLowerCase();
  const filteredFiles = useMemo(
    () => downloadFiles.filter((f) => !q || f.fileName.toLowerCase().includes(q)),
    [downloadFiles, q],
  );
  const filteredBooks = useMemo(
    () =>
      books.filter(
        (b) => !q || b.title.toLowerCase().includes(q) || (b.author ?? "").toLowerCase().includes(q),
      ),
    [books, q],
  );
  const filteredDrafts = useMemo(
    () => drafts.filter((d) => !q || (d.title || "未命名草稿").toLowerCase().includes(q)),
    [drafts, q],
  );

  const itemCount =
    section === "this-pc"
      ? 6
      : section === "library"
        ? filteredFiles.length
        : section === "notes"
          ? filteredBooks.length
          : section === "drafts"
            ? filteredDrafts.length
            : desktopShortcuts.length;

  return (
    <div className="win10-explorer-root">
      {/* Address & Search Bar */}
      <div className="win10-explorer-bar">
        <div className="win10-explorer-nav-btns">
          <button
            type="button"
            className="win10-explorer-nav-btn"
            disabled={section === "this-pc"}
            onClick={() => setSection("this-pc")}
            title="返回此电脑"
          >
            ↑
          </button>
        </div>
        <div className="win10-explorer-address">
          <span className="win10-explorer-crumb" onClick={() => setSection("this-pc")}>
            此电脑
          </span>
          {section !== "this-pc" && (
            <>
              <span className="win10-explorer-sep">›</span>
              <span className="win10-explorer-crumb is-current">{sectionLabels[section]}</span>
            </>
          )}
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`搜索 ${sectionLabels[section]}`}
          className="win10-explorer-search"
        />
      </div>

      {/* Main Split: Tree Sidebar + File Pane */}
      <div className="win10-explorer-body">
        <nav className="win10-explorer-sidebar" aria-label="资源管理器导航">
          <div className="win10-explorer-group-title">快速访问</div>
          {(
            [
              { id: "this-pc", label: "此电脑", icon: "this-pc" as Win10IconId },
              { id: "desktop", label: "桌面", icon: "settings" as Win10IconId },
              { id: "library", label: `本地书库 (${downloadFiles.length})`, icon: "library" as Win10IconId },
              { id: "notes", label: `阅读笔记 (${books.length})`, icon: "notes" as Win10IconId },
              { id: "drafts", label: `创作草稿 (${drafts.length})`, icon: "drafts" as Win10IconId },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`win10-explorer-nav-item ${section === item.id ? "active" : ""}`}
              onClick={() => {
                setSection(item.id);
                setQuery("");
              }}
            >
              <Win10AppIcon id={item.icon} size={15} />
              <span>{item.label}</span>
            </button>
          ))}

          <div className="win10-explorer-group-title" style={{ marginTop: 10 }}>
            快捷工具
          </div>
          <button type="button" className="win10-explorer-nav-item" onClick={onOpenBookcase}>
            <Win10AppIcon id="reader" size={15} />
            <span>3D 白橡木书柜</span>
          </button>
          <button type="button" className="win10-explorer-nav-item" onClick={onOpenDiscover}>
            <Win10AppIcon id="discover" size={15} />
            <span>找新书下载</span>
          </button>
        </nav>

        <div className="win10-explorer-main">
          {section === "this-pc" && (
            <div className="win10-thispc-view">
              <div className="win10-thispc-section-title">文件夹 (4)</div>
              <div className="win10-thispc-grid">
                {(
                  [
                    { id: "library", label: "本地书库", sub: `${downloadFiles.length} 本电子书`, icon: "library" as Win10IconId },
                    { id: "notes", label: "阅读笔记", sub: `${books.length} 本划线书目`, icon: "notes" as Win10IconId },
                    { id: "drafts", label: "创作草稿", sub: `${drafts.length} 篇文稿`, icon: "drafts" as Win10IconId },
                    { id: "desktop", label: "桌面快捷方式", sub: `${desktopShortcuts.length} 个应用`, icon: "this-pc" as Win10IconId },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="win10-thispc-card"
                    onClick={() => setSection(f.id)}
                  >
                    <Win10AppIcon id={f.icon} size={28} />
                    <div className="win10-thispc-meta">
                      <strong>{f.label}</strong>
                      <span>{f.sub}</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="win10-thispc-section-title" style={{ marginTop: 14 }}>
                设备和驱动器 (2)
              </div>
              <div className="win10-thispc-drives">
                <button
                  type="button"
                  className="win10-drive-card"
                  onClick={() => setSection("desktop")}
                >
                  <Win10AppIcon id="this-pc" size={28} />
                  <div className="win10-drive-info">
                    <strong>本地磁盘 (C:) · 点点系统</strong>
                    <div className="win10-drive-bar">
                      <div className="win10-drive-fill" style={{ width: "42%" }} />
                    </div>
                    <span>148 GB 可用，共 256 GB</span>
                  </div>
                </button>
                <button
                  type="button"
                  className="win10-drive-card"
                  onClick={() => setSection("library")}
                >
                  <Win10AppIcon id="library" size={28} />
                  <div className="win10-drive-info">
                    <strong>书房藏书盘 (D:) · 电子书库</strong>
                    <div className="win10-drive-bar">
                      <div className="win10-drive-fill" style={{ width: `${Math.min(86, 16 + downloadFiles.length * 4)}%` }} />
                    </div>
                    <span>已收录 {downloadFiles.length} 本书 · 双击浏览</span>
                  </div>
                </button>
              </div>
            </div>
          )}

          {section === "library" && (
            <div className={`win10-explorer-items ${viewMode === "grid" ? "is-grid" : "is-list"}`}>
              {filteredFiles.length === 0 ? (
                <div className="win10-empty">没有找到电子书，去「搜书发现」导入第一本吧</div>
              ) : (
                filteredFiles.map((file) => (
                  <button
                    key={file.filePath}
                    type="button"
                    className="win10-explorer-file"
                    onDoubleClick={() => onReadBook(file)}
                    onClick={() => {
                      if (viewMode === "list") onReadBook(file);
                    }}
                    title="打开阅读"
                  >
                    <Win10AppIcon id="reader" size={viewMode === "grid" ? 30 : 18} />
                    <span className="win10-explorer-file-name">{cleanFileTitle(file.fileName)}</span>
                    <span className="win10-explorer-file-meta">{formatFileSize(file.sizeBytes)}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {section === "notes" && (
            <div className={`win10-explorer-items ${viewMode === "grid" ? "is-grid" : "is-list"}`}>
              {filteredBooks.length === 0 ? (
                <div className="win10-empty">暂无阅读笔记书目</div>
              ) : (
                filteredBooks.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="win10-explorer-file"
                    onClick={() => onOpenNotesBook(b.id)}
                  >
                    <Win10AppIcon id="notes" size={viewMode === "grid" ? 30 : 18} />
                    <span className="win10-explorer-file-name">{b.title}</span>
                    <span className="win10-explorer-file-meta">{b.author || "阅读笔记"}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {section === "drafts" && (
            <div className={`win10-explorer-items ${viewMode === "grid" ? "is-grid" : "is-list"}`}>
              {filteredDrafts.length === 0 ? (
                <div className="win10-empty">暂无创作草稿</div>
              ) : (
                filteredDrafts.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className="win10-explorer-file"
                    onClick={onOpenDrafts}
                  >
                    <Win10AppIcon id="drafts" size={viewMode === "grid" ? 30 : 18} />
                    <span className="win10-explorer-file-name">{d.title || "未命名草稿"}</span>
                    <span className="win10-explorer-file-meta">Markdown</span>
                  </button>
                ))
              )}
            </div>
          )}

          {section === "desktop" && (
            <div className="win10-explorer-items is-grid">
              {desktopShortcuts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="win10-explorer-file"
                  onDoubleClick={s.onLaunch}
                  onClick={s.onLaunch}
                >
                  <Win10AppIcon id={s.icon} size={30} />
                  <span className="win10-explorer-file-name">{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Status Bar */}
      <div className="win10-explorer-status">
        <span>{itemCount} 个项目</span>
        <div className="win10-explorer-view-btns">
          <button
            type="button"
            className={viewMode === "list" ? "active" : ""}
            onClick={() => setViewMode("list")}
            title="详细信息"
          >
            ☰
          </button>
          <button
            type="button"
            className={viewMode === "grid" ? "active" : ""}
            onClick={() => setViewMode("grid")}
            title="大图标"
          >
            ⊞
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== 2. Authentic Windows 10 Standard Calculator ==================== */

export const WinCalculatorApp: React.FC = () => {
  const [display, setDisplay] = useState("0");
  const [expr, setExpr] = useState("");
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [resetNext, setResetNext] = useState(false);

  const fmt = (n: number): string => {
    if (!Number.isFinite(n)) return "无法除以零";
    const rounded = Number(n.toPrecision(12));
    return String(rounded);
  };

  const compute = (a: number, b: number, operator: string): number => {
    switch (operator) {
      case "+":
        return a + b;
      case "−":
        return a - b;
      case "×":
        return a * b;
      case "÷":
        return b === 0 ? Number.NaN : a / b;
      default:
        return b;
    }
  };

  const inputDigit = (d: string) => {
    if (display === "无法除以零") {
      setDisplay(d);
      setExpr("");
      setAcc(null);
      setOp(null);
      setResetNext(false);
      return;
    }
    if (resetNext || display === "0") {
      setDisplay(d);
      setResetNext(false);
    } else if (display.length < 16) {
      setDisplay(`${display}${d}`);
    }
  };

  const inputDot = () => {
    if (resetNext) {
      setDisplay("0.");
      setResetNext(false);
      return;
    }
    if (!display.includes(".")) setDisplay(`${display}.`);
  };

  const applyOperator = (nextOp: string) => {
    const val = Number(display);
    if (!Number.isFinite(val)) return;
    if (acc !== null && op && !resetNext) {
      const res = compute(acc, val, op);
      const str = fmt(res);
      setDisplay(str);
      setAcc(Number.isFinite(res) ? res : null);
      setExpr(`${str} ${nextOp}`);
    } else {
      setAcc(val);
      setExpr(`${fmt(val)} ${nextOp}`);
    }
    setOp(nextOp);
    setResetNext(true);
  };

  const evaluate = () => {
    const val = Number(display);
    if (acc === null || !op || !Number.isFinite(val)) return;
    const res = compute(acc, val, op);
    setExpr(`${fmt(acc)} ${op} ${fmt(val)} =`);
    setDisplay(fmt(res));
    setAcc(null);
    setOp(null);
    setResetNext(true);
  };

  const applyUnary = (kind: "pct" | "inv" | "sq" | "sqrt" | "neg") => {
    const val = Number(display);
    if (!Number.isFinite(val)) return;
    if (kind === "neg") {
      setDisplay(fmt(-val));
      return;
    }
    if (kind === "pct") {
      const next = acc !== null ? (acc * val) / 100 : val / 100;
      setDisplay(fmt(next));
      return;
    }
    if (kind === "inv") {
      setExpr(`1/(${fmt(val)})`);
      setDisplay(val === 0 ? "无法除以零" : fmt(1 / val));
      setResetNext(true);
      return;
    }
    if (kind === "sq") {
      setExpr(`sqr(${fmt(val)})`);
      setDisplay(fmt(val * val));
      setResetNext(true);
      return;
    }
    if (kind === "sqrt") {
      setExpr(`√(${fmt(val)})`);
      setDisplay(val < 0 ? "无效输入" : fmt(Math.sqrt(val)));
      setResetNext(true);
    }
  };

  const clearAll = () => {
    setDisplay("0");
    setExpr("");
    setAcc(null);
    setOp(null);
    setResetNext(false);
  };

  const backspace = () => {
    if (resetNext) return;
    if (display.length <= 1 || (display.length === 2 && display.startsWith("-"))) {
      setDisplay("0");
    } else {
      setDisplay(display.slice(0, -1));
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key >= "0" && e.key <= "9") inputDigit(e.key);
    else if (e.key === ".") inputDot();
    else if (e.key === "+") applyOperator("+");
    else if (e.key === "-") applyOperator("−");
    else if (e.key === "*") applyOperator("×");
    else if (e.key === "/") {
      e.preventDefault();
      applyOperator("÷");
    } else if (e.key === "Enter" || e.key === "=") {
      e.preventDefault();
      evaluate();
    } else if (e.key === "Backspace") backspace();
    else if (e.key === "Escape") clearAll();
  };

  return (
    <div className="win10-calc-root" tabIndex={0} onKeyDown={onKeyDown}>
      <div className="win10-calc-mode">☰ 标准</div>
      <div className="win10-calc-screen">
        <div className="win10-calc-expr">{expr || "\u00A0"}</div>
        <div className="win10-calc-value">{display}</div>
      </div>
      <div className="win10-calc-grid">
        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyUnary("pct")}>%</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={() => setDisplay("0")}>CE</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={clearAll}>C</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={backspace}>⌫</button>

        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyUnary("inv")}>¹/x</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyUnary("sq")}>x²</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyUnary("sqrt")}>²√x</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyOperator("÷")}>÷</button>

        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("7")}>7</button>
        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("8")}>8</button>
        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("9")}>9</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyOperator("×")}>×</button>

        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("4")}>4</button>
        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("5")}>5</button>
        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("6")}>6</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyOperator("−")}>−</button>

        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("1")}>1</button>
        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("2")}>2</button>
        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("3")}>3</button>
        <button type="button" className="win10-calc-btn is-fn" onClick={() => applyOperator("+")}>+</button>

        <button type="button" className="win10-calc-btn" onClick={() => applyUnary("neg")}>±</button>
        <button type="button" className="win10-calc-btn" onClick={() => inputDigit("0")}>0</button>
        <button type="button" className="win10-calc-btn" onClick={inputDot}>.</button>
        <button type="button" className="win10-calc-btn is-eq" onClick={evaluate}>=</button>
      </div>
    </div>
  );
};

/* ==================== 3. Classic Windows Minesweeper («扫雷») ==================== */

interface MineCell {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
}

const MINE_COLORS = ["", "#60a5fa", "#4ade80", "#f87171", "#a78bfa", "#fbbf24", "#2dd4bf", "#e2e8f0", "#94a3b8"];

function createEmptyBoard(size: number): MineCell[] {
  return Array.from({ length: size * size }, () => ({
    mine: false,
    revealed: false,
    flagged: false,
    adjacent: 0,
  }));
}

function populateMines(board: MineCell[], size: number, mines: number, safeIndex: number): MineCell[] {
  const next = board.map((c) => ({ ...c }));
  const total = size * size;
  const forbidden = new Set<number>([safeIndex]);
  const sr = Math.floor(safeIndex / size);
  const sc = safeIndex % size;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = sr + dr;
      const nc = sc + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) forbidden.add(nr * size + nc);
    }
  }
  let placed = 0;
  while (placed < mines) {
    const idx = Math.floor(Math.random() * total);
    if (forbidden.has(idx) || next[idx]!.mine) continue;
    next[idx]!.mine = true;
    placed++;
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      if (next[idx]!.mine) continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && next[nr * size + nc]!.mine) count++;
        }
      }
      next[idx]!.adjacent = count;
    }
  }
  return next;
}

export const WinMinesweeperApp: React.FC = () => {
  const [level, setLevel] = useState<"easy" | "medium">("easy");
  const size = level === "easy" ? 9 : 12;
  const mineTotal = level === "easy" ? 10 : 22;

  const [board, setBoard] = useState<MineCell[]>(() => createEmptyBoard(9));
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<"playing" | "won" | "lost">("playing");
  const [seconds, setSeconds] = useState(0);

  const resetGame = (nextLevel: "easy" | "medium" = level) => {
    const nextSize = nextLevel === "easy" ? 9 : 12;
    setLevel(nextLevel);
    setBoard(createEmptyBoard(nextSize));
    setStarted(false);
    setStatus("playing");
    setSeconds(0);
  };

  useEffect(() => {
    if (!started || status !== "playing") return;
    const id = window.setInterval(() => setSeconds((s) => Math.min(999, s + 1)), 1000);
    return () => window.clearInterval(id);
  }, [started, status]);

  const flaggedCount = board.filter((c) => c.flagged).length;

  const revealCell = (index: number) => {
    if (status !== "playing") return;
    let working = board.map((c) => ({ ...c }));
    if (working[index]!.flagged || working[index]!.revealed) return;

    if (!started) {
      working = populateMines(working, size, mineTotal, index);
      setStarted(true);
    }

    if (working[index]!.mine) {
      working.forEach((c) => {
        if (c.mine) c.revealed = true;
      });
      setBoard(working);
      setStatus("lost");
      return;
    }

    const queue = [index];
    while (queue.length > 0) {
      const cur = queue.pop()!;
      const cell = working[cur]!;
      if (cell.revealed || cell.flagged) continue;
      cell.revealed = true;
      if (cell.adjacent === 0) {
        const r = Math.floor(cur / size);
        const c = cur % size;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
              const ni = nr * size + nc;
              if (!working[ni]!.revealed && !working[ni]!.mine) queue.push(ni);
            }
          }
        }
      }
    }

    const safeLeft = working.filter((c) => !c.mine && !c.revealed).length;
    setBoard(working);
    if (safeLeft === 0) setStatus("won");
  };

  const toggleFlag = (e: React.MouseEvent, index: number) => {
    e.preventDefault();
    if (status !== "playing") return;
    setBoard((prev) =>
      prev.map((c, i) => (i === index && !c.revealed ? { ...c, flagged: !c.flagged } : c)),
    );
  };

  return (
    <div className="win10-mine-root">
      <div className="win10-mine-topbar">
        <div className="win10-mine-led">{String(Math.max(0, mineTotal - flaggedCount)).padStart(3, "0")}</div>
        <button type="button" className="win10-mine-face" onClick={() => resetGame(level)} title="重新开始">
          {status === "won" ? "😎" : status === "lost" ? "😵" : "🙂"}
        </button>
        <div className="win10-mine-led">{String(seconds).padStart(3, "0")}</div>
      </div>

      <div className="win10-mine-controls">
        <button
          type="button"
          className={`win10-mini-btn ${level === "easy" ? "primary" : ""}`}
          onClick={() => resetGame("easy")}
        >
          初级 9×9
        </button>
        <button
          type="button"
          className={`win10-mini-btn ${level === "medium" ? "primary" : ""}`}
          onClick={() => resetGame("medium")}
        >
          中级 12×12
        </button>
        <span className="win10-mine-hint">
          {status === "won" ? "🎉 排雷成功！" : status === "lost" ? "💥 踩雷了，点笑脸重来" : "左键翻开 · 右键插旗"}
        </span>
      </div>

      <div className="win10-mine-stage">
        <div
          className="win10-mine-board"
          style={{ gridTemplateColumns: `repeat(${size}, ${level === "easy" ? 26 : 22}px)` }}
        >
          {board.map((cell, idx) => (
            <button
              key={idx}
              type="button"
              className={`win10-mine-cell ${cell.revealed ? "is-open" : ""} ${cell.mine && cell.revealed ? "is-boom" : ""}`}
              style={{
                width: level === "easy" ? 26 : 22,
                height: level === "easy" ? 26 : 22,
                color: cell.revealed && cell.adjacent > 0 ? MINE_COLORS[cell.adjacent] : undefined,
              }}
              onClick={() => revealCell(idx)}
              onContextMenu={(e) => toggleFlag(e, idx)}
            >
              {cell.revealed
                ? cell.mine
                  ? "💣"
                  : cell.adjacent > 0
                    ? cell.adjacent
                    : ""
                : cell.flagged
                  ? "🚩"
                  : ""}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ==================== 4. Classic Windows Paint («画图») ==================== */

const PAINT_PALETTE = [
  "#0f172a", "#475569", "#ffffff", "#ef4444", "#f97316", "#facc15",
  "#22c55e", "#06b6d4", "#2563eb", "#7c3aed", "#ec4899", "#92400e",
] as const;

export const WinPaintApp: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);

  const [tool, setTool] = useState<"brush" | "eraser">("brush");
  const [color, setColor] = useState("#2563eb");
  const [size, setSize] = useState(4);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  }, []);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPos(e);
    lastPtRef.current = pt;
    ctx.fillStyle = tool === "eraser" ? "#ffffff" : color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, (tool === "eraser" ? size * 2.2 : size) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pt = getPos(e);
    ctx.strokeStyle = tool === "eraser" ? "#ffffff" : color;
    ctx.lineWidth = tool === "eraser" ? size * 2.2 : size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPtRef.current = pt;
  };

  const handleUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (historyRef.current.length > 20) historyRef.current.shift();
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || historyRef.current.length <= 1) return;
    historyRef.current.pop();
    const prev = historyRef.current[historyRef.current.length - 1];
    if (prev) ctx.putImageData(prev, 0, 0);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.download = `diandian-paint-${Date.now()}.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  };

  return (
    <div className="win10-paint-root">
      <div className="win10-paint-ribbon">
        <div className="win10-paint-group">
          <button
            type="button"
            className={`win10-mini-btn ${tool === "brush" ? "primary" : ""}`}
            onClick={() => setTool("brush")}
          >
            画笔
          </button>
          <button
            type="button"
            className={`win10-mini-btn ${tool === "eraser" ? "primary" : ""}`}
            onClick={() => setTool("eraser")}
          >
            橡皮
          </button>
          <label className="win10-paint-size">
            粗细
            <input
              type="range"
              min={1}
              max={20}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="win10-paint-swatches">
          {PAINT_PALETTE.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`win10-paint-swatch ${color === hex && tool === "brush" ? "active" : ""}`}
              style={{ background: hex }}
              onClick={() => {
                setColor(hex);
                setTool("brush");
              }}
              aria-label={`选择颜色 ${hex}`}
            />
          ))}
        </div>

        <div className="win10-paint-group">
          <button type="button" className="win10-mini-btn" onClick={handleUndo}>撤销</button>
          <button type="button" className="win10-mini-btn" onClick={handleClear}>清空</button>
          <button type="button" className="win10-mini-btn primary" onClick={handleSave}>导出 PNG</button>
        </div>
      </div>

      <div className="win10-paint-stage">
        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          className="win10-paint-canvas"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
        />
      </div>
    </div>
  );
};

/* ==================== 5. Authentic Windows 10 Command Prompt («cmd.exe») ==================== */

interface WinTerminalAppProps {
  books: BookRecord[];
  downloadFiles: DownloadedBookFile[];
  drafts: DraftRecord[];
  onLaunchApp(appName: string): boolean;
  onCloseSelf(): void;
}

export const WinTerminalApp: React.FC<WinTerminalAppProps> = ({
  books,
  downloadFiles,
  drafts,
  onLaunchApp,
  onCloseSelf,
}) => {
  const [lines, setLines] = useState<string[]>([
    "Microsoft Windows [版本 10.0.19045.5131]",
    "(c) 点点书房终端 (Diandian Study Edition)。保留所有权利。",
    "",
    '输入 "help" 查看可用命令，或输入 "books" / "neofetch" 探索书房系统。',
    "",
  ]);
  const [cmdInput, setCmdInput] = useState("");
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [histCursor, setHistCursor] = useState(-1);
  const [textColor, setTextColor] = useState("#e2e8f0");
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lines]);

  const runCommand = (raw: string) => {
    const trimmed = raw.trim();
    const promptLine = `C:\\Users\\Reader> ${raw}`;
    if (!trimmed) {
      setLines((prev) => [...prev, promptLine]);
      return;
    }

    setCmdHistory((prev) => [trimmed, ...prev.slice(0, 30)]);
    setHistCursor(-1);

    const [cmd, ...rest] = trimmed.split(/\s+/);
    const lower = (cmd ?? "").toLowerCase();
    const arg = rest.join(" ");

    if (lower === "cls" || lower === "clear") {
      setLines([]);
      return;
    }
    if (lower === "exit") {
      onCloseSelf();
      return;
    }

    const out: string[] = [promptLine];
    if (lower === "help") {
      out.push(
        "可用命令：",
        "  HELP          显示帮助信息",
        "  BOOKS         列出书房本地电子书架",
        "  DRAFTS        列出创作草稿箱",
        "  NEOFETCH      显示 Windows 10 书房系统规格",
        "  DIR / LS      列出当前目录文件",
        "  OPEN <应用>   打开应用 (ai / browser / calc / mine / paint / notes / settings)",
        "  COLOR <代码>  切换终端配色 (0a 矩阵绿 / 0b 极光蓝 / 0e 琥珀 / 07 默认)",
        "  VER / DATE / WHOAMI / ECHO / CLS / EXIT",
      );
    } else if (lower === "ver") {
      out.push("Microsoft Windows [版本 10.0.19045.5131 · Diandian Study 22H2]");
    } else if (lower === "whoami") {
      out.push("diandian-study-pc\\reader");
    } else if (lower === "date" || lower === "time") {
      out.push(`当前书房时间: ${new Date().toLocaleString("zh-CN")}`);
    } else if (lower === "echo") {
      out.push(arg);
    } else if (lower === "dir" || lower === "ls") {
      out.push(
        " 驱动器 C 中的卷是 DIANDIAN_OS",
        " C:\\Users\\Reader 的目录",
        "",
        `2026/11/30  11:55    <DIR>          本地书库 (${downloadFiles.length} 本)`,
        `2026/11/30  11:55    <DIR>          阅读笔记 (${books.length} 书)`,
        `2026/11/30  11:55    <DIR>          创作草稿 (${drafts.length} 篇)`,
        "2026/11/30  11:55    <DIR>          Desktop",
        "               4 个目录  148,240,128,000 可用字节",
      );
    } else if (lower === "books") {
      if (downloadFiles.length === 0) {
        out.push("本地书库暂无电子书。输入 open discover 可前往搜书。");
      } else {
        out.push(`共收录 ${downloadFiles.length} 本本地电子书：`);
        downloadFiles.slice(0, 15).forEach((f, i) => {
          out.push(`  [${String(i + 1).padStart(2, "0")}] ${cleanFileTitle(f.fileName)}`);
        });
      }
    } else if (lower === "drafts") {
      if (drafts.length === 0) {
        out.push("创作草稿箱目前为空。");
      } else {
        out.push(`共 ${drafts.length} 篇草稿：`);
        drafts.slice(0, 12).forEach((d, i) => {
          out.push(`  [${String(i + 1).padStart(2, "0")}] ${d.title || "未命名草稿"}`);
        });
      }
    } else if (lower === "neofetch") {
      out.push(
        "        ,.=:!!t3Z3z.,                reader@DIANDIAN-STUDY-PC",
        "       :tt:::tt333EE3                ------------------------",
        "       Et:::ztt33EEEL @Ee.,      .., OS: Windows 10 Pro Study 22H2",
        "      ;tt:::tt333EE7 ;EEEEEEttttt33# Kernel: Electron + React 19",
        "     :Et:::zt333EEQ. $EEEEEttttt33QL Books: " + `${Math.max(books.length, downloadFiles.length)} vols in shelf`,
        "     it::::tt333EEF @EEEEEEttttt33F  Drafts: " + `${drafts.length} documents`,
        "    ;3=*^```\"*4EEV :EEEEEEttttt33@.  GPU: 3D Baked Diorama WebGL",
        "    ,.=::::!t=., ` @EEEEEEtttz33QF   AI: DeepSeek Harness Ready",
      );
    } else if (lower === "color") {
      const code = arg.toLowerCase();
      if (code === "0a" || code === "green") setTextColor("#4ade80");
      else if (code === "0b" || code === "cyan") setTextColor("#38bdf8");
      else if (code === "0e" || code === "amber") setTextColor("#facc15");
      else setTextColor("#e2e8f0");
      out.push("已切换控制台配色。");
    } else if (lower === "open" && arg) {
      const ok = onLaunchApp(arg.toLowerCase());
      out.push(ok ? `正在启动 ${arg}…` : `未找到应用 "${arg}"，试试 ai / calc / mine / paint / browser / settings`);
    } else {
      out.push(`'${cmd}' 不是内部或外部命令，也不是可运行的程序。输入 help 查看可用命令。`);
    }

    out.push("");
    setLines((prev) => [...prev, ...out]);
  };

  return (
    <div
      className="win10-term-root"
      style={{ color: textColor }}
      onClick={() => inputRef.current?.focus()}
    >
      <div className="win10-term-output">
        {lines.map((line, i) => (
          <div key={i} className="win10-term-line">
            {line || "\u00A0"}
          </div>
        ))}
        <form
          className="win10-term-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            const val = cmdInput;
            setCmdInput("");
            runCommand(val);
          }}
        >
          <span className="win10-term-prompt">C:\Users\Reader&gt;</span>
          <input
            ref={inputRef}
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" && cmdHistory.length > 0) {
                e.preventDefault();
                const next = Math.min(cmdHistory.length - 1, histCursor + 1);
                setHistCursor(next);
                setCmdInput(cmdHistory[next] ?? "");
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                if (histCursor <= 0) {
                  setHistCursor(-1);
                  setCmdInput("");
                } else {
                  const next = histCursor - 1;
                  setHistCursor(next);
                  setCmdInput(cmdHistory[next] ?? "");
                }
              }
            }}
            className="win10-term-input"
            style={{ color: textColor }}
            autoFocus
            spellCheck={false}
          />
        </form>
        <div ref={endRef} />
      </div>
    </div>
  );
};

/* ==================== 6. Authentic Windows 10 Settings («设置») ==================== */

interface WinSettingsAppProps {
  initialTab?: "personalize" | "system" | "about";
  personalization: Win10Personalization;
  onChangePersonalization(patch: Partial<Win10Personalization>): void;
  isNight: boolean;
  onToggleRoomTheme(): void;
  bookCount: number;
  draftCount: number;
  heroWallpaperUrl: string;
}

export const WinSettingsApp: React.FC<WinSettingsAppProps> = ({
  initialTab = "personalize",
  personalization,
  onChangePersonalization,
  isNight,
  onToggleRoomTheme,
  bookCount,
  draftCount,
  heroWallpaperUrl,
}) => {
  const [tab, setTab] = useState<"personalize" | "system" | "about">(initialTab);

  return (
    <div className="win10-settings-root">
      <nav className="win10-settings-sidebar">
        <div className="win10-settings-heading">设置</div>
        {(
          [
            { id: "personalize", label: "个性化", sub: "背景、强调色、任务栏" },
            { id: "system", label: "系统与显示", sub: "书房光影、图标大小" },
            { id: "about", label: "关于此电脑", sub: "设备规格与书库统计" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`win10-settings-nav-btn ${tab === item.id ? "active" : ""}`}
            onClick={() => setTab(item.id)}
          >
            <strong>{item.label}</strong>
            <span>{item.sub}</span>
          </button>
        ))}
      </nav>

      <div className="win10-settings-content">
        {tab === "personalize" && (
          <div className="win10-settings-panel">
            <h3>背景壁纸</h3>
            <div className="win10-wall-grid">
              {WIN10_WALLPAPER_PRESETS.map((wp) => (
                <button
                  key={wp.id}
                  type="button"
                  className={`win10-wall-card is-wp-${wp.id} ${personalization.wallpaper === wp.id ? "active" : ""}`}
                  style={
                    wp.id === "hero" && heroWallpaperUrl
                      ? { backgroundImage: `url(${heroWallpaperUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
                      : undefined
                  }
                  onClick={() => onChangePersonalization({ wallpaper: wp.id })}
                >
                  <span className="win10-wall-card-label">{wp.label}</span>
                </button>
              ))}
            </div>

            <h3>主题强调色</h3>
            <div className="win10-accent-row">
              {WIN10_ACCENT_PRESETS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  className={`win10-accent-chip ${personalization.accentColor === c.hex ? "active" : ""}`}
                  style={{ background: c.hex }}
                  onClick={() => onChangePersonalization({ accentColor: c.hex })}
                  title={c.name}
                >
                  {personalization.accentColor === c.hex ? "✓" : ""}
                </button>
              ))}
            </div>

            <h3>任务栏外观</h3>
            <div className="win10-settings-seg">
              <button
                type="button"
                className={`win10-mini-btn ${personalization.taskbarTheme === "dark" ? "primary" : ""}`}
                onClick={() => onChangePersonalization({ taskbarTheme: "dark" })}
              >
                深色任务栏（经典）
              </button>
              <button
                type="button"
                className={`win10-mini-btn ${personalization.taskbarTheme === "light" ? "primary" : ""}`}
                onClick={() => onChangePersonalization({ taskbarTheme: "light" })}
              >
                浅色任务栏（1903 风格）
              </button>
            </div>
          </div>
        )}

        {tab === "system" && (
          <div className="win10-settings-panel">
            <h3>桌面图标大小</h3>
            <div className="win10-settings-seg">
              {(
                [
                  { id: "small", label: "小图标" },
                  { id: "medium", label: "中等图标" },
                  { id: "large", label: "大图标" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`win10-mini-btn ${personalization.iconSize === opt.id ? "primary" : ""}`}
                  onClick={() => onChangePersonalization({ iconSize: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <h3>3D 书房环境光影</h3>
            <div className="win10-settings-row">
              <span>当前氛围：{isNight ? "霓虹静夜（Night）" : "暖金落日（Sunset Day）"}</span>
              <button type="button" className="win10-mini-btn primary" onClick={onToggleRoomTheme}>
                切换昼夜光影
              </button>
            </div>
          </div>
        )}

        {tab === "about" && (
          <div className="win10-settings-panel">
            <h3>设备规格</h3>
            <div className="win10-about-table">
              <div><span>设备名称</span><strong>DIANDIAN-STUDY-PC</strong></div>
              <div><span>系统版本</span><strong>Windows 10 书房专业版 (22H2)</strong></div>
              <div><span>OS 内部版本</span><strong>19045.5131</strong></div>
              <div><span>本地藏书规模</span><strong>{bookCount} 本书目</strong></div>
              <div><span>创作草稿数</span><strong>{draftCount} 篇文稿</strong></div>
              <div><span>AI 共读引擎</span><strong>DeepSeek Harness (已就绪)</strong></div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
