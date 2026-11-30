import React, { useEffect, useMemo, useRef, useState } from "react";
import type { BookRecord, HighlightRecord } from "../../types/desktop";
import {
  compressPinboardImageFile,
  createDefaultPinboardItems,
  NOTE_COLOR_PALETTE,
  PIN_COLORS,
  type PinboardItem,
  type PinboardNoteColor,
} from "./pinboardModel";

interface PinboardStudioOverlayProps {
  items: PinboardItem[];
  books: BookRecord[];
  onChangeItems(next: PinboardItem[]): void;
  onExit(): void;
  onNotify?(msg: string, tone?: "info" | "success" | "error"): void;
}

type ModalMode =
  | null
  | { kind: "new-note" }
  | { kind: "edit"; itemId: string }
  | { kind: "import-highlights" }
  | { kind: "preview"; itemId: string };

type CardResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const RESIZE_EDGES: readonly CardResizeEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/**
 * Interactive Pinboard Studio rendered pixel-locked inside the 3D crimson-wall corkboard frame.
 * Users can upload Polaroids or borderless photos, write reading notes, import real bookshelf
 * highlights in 1 click, drag cards freely anywhere on the corkboard, rotate/scale them,
 * and every change immediately re-bakes onto the 3D corkboard mesh visible from Room Overview.
 */
export const PinboardStudioOverlay: React.FC<PinboardStudioOverlayProps> = ({
  items,
  books,
  onChangeItems,
  onExit,
  onNotify,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const polaroidInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const swapImageInputRef = useRef<HTMLInputElement | null>(null);
  const swapTargetIdRef = useRef<string | null>(null);
  const itemsRef = useRef<PinboardItem[]>(items);
  itemsRef.current = items;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalMode>(null);

  // Composer / editor draft fields
  const [draftCaption, setDraftCaption] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftSource, setDraftSource] = useState("");
  const [draftColor, setDraftColor] = useState<PinboardNoteColor>("butter");

  // Highlight importer state
  const [importBookId, setImportBookId] = useState<string>(() => books[0]?.id ?? "");
  const [importHighlights, setImportHighlights] = useState<HighlightRecord[]>([]);
  const [importLoading, setImportLoading] = useState(false);

  // Live pointer drag state
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  // Live 8-edge boundary resize state (rotation-aware, opposite edge stays anchored)
  const resizeRef = useRef<{
    id: string;
    kind: PinboardItem["kind"];
    edge: CardResizeEdge;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origWPx: number;
    origHPx: number;
    rotationRad: number;
  } | null>(null);

  useEffect(() => {
    if (modal?.kind !== "import-highlights") return;
    const targetBookId = importBookId || books[0]?.id || "";
    if (!targetBookId) {
      setImportHighlights([]);
      return;
    }
    if (targetBookId !== importBookId) setImportBookId(targetBookId);
    let alive = true;
    setImportLoading(true);
    void window.diandian.library
      .listHighlights(targetBookId)
      .then((list) => {
        if (!alive) return;
        setImportHighlights(list);
        setImportLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setImportHighlights([]);
        setImportLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [modal, importBookId, books]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );

  const nextSpot = (kind: PinboardItem["kind"]) => {
    const idx = items.length;
    if (kind === "polaroid") {
      const xs = [18, 36, 54, 72, 26, 62];
      return {
        x: xs[idx % xs.length]!,
        y: idx % 6 < 4 ? 24 + (idx % 2) * 2 : 58,
        rotation: ((idx % 5) - 2) * 3.2,
      };
    }
    const xs = [24, 52, 78, 34, 66];
    const ys = [64, 68, 56, 46, 72];
    return {
      x: xs[idx % xs.length]!,
      y: ys[idx % ys.length]!,
      rotation: ((idx % 5) - 2) * 2.2,
    };
  };

  const handleUploadImages = async (kind: "polaroid" | "photo", files: File[]) => {
    if (files.length === 0) return;
    const baseItems = itemsRef.current;
    const added: PinboardItem[] = [];
    for (let i = 0; i < Math.min(files.length, 6); i++) {
      const file = files[i]!;
      try {
        const dataUrl = await compressPinboardImageFile(file);
        const spot = nextSpot(kind);
        const baseName = file.name.replace(/\.[^.]+$/, "").slice(0, 14) || (kind === "polaroid" ? "我的拍立得" : "书房照片");
        const now = new Date();
        added.push({
          id: `${kind}-${Date.now()}-${i}`,
          kind,
          x: Math.min(86, Math.max(14, spot.x + i * 5)),
          y: Math.min(82, Math.max(20, spot.y + i * 3)),
          width: kind === "polaroid" ? 15.5 : 19,
          rotation: spot.rotation,
          imageUrl: dataUrl,
          caption: baseName,
          source: `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`,
          pinColor: PIN_COLORS[(baseItems.length + i) % PIN_COLORS.length],
        });
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : "图片处理失败", "error");
      }
    }
    if (added.length > 0) {
      const next = [...itemsRef.current, ...added];
      onChangeItems(next);
      setSelectedId(added[added.length - 1]!.id);
      onNotify?.(`已贴上 ${added.length} 张${kind === "polaroid" ? "拍立得" : "照片"}，可拖拽调整位置`, "success");
    }
  };

  const handleSwapPhoto = async (itemId: string, file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await compressPinboardImageFile(file);
      onChangeItems(
        itemsRef.current.map((it) =>
          it.id === itemId ? { ...it, imageUrl: dataUrl, imageCrop: undefined } : it,
        ),
      );
      setSelectedId(itemId);
      onNotify?.("已替换卡片图片", "success");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "图片替换失败", "error");
    }
  };

  const openNewNoteModal = () => {
    setDraftCaption("读书随笔");
    setDraftBody("");
    setDraftSource(books[0]?.title ? `《${books[0].title}》` : "点点书房");
    setDraftColor("butter");
    setModal({ kind: "new-note" });
  };

  const openEditModal = (item: PinboardItem) => {
    setDraftCaption(item.caption);
    setDraftBody(item.body ?? "");
    setDraftSource(item.source ?? "");
    setDraftColor(item.noteColor ?? "butter");
    setModal({ kind: "edit", itemId: item.id });
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    if (modal.kind === "new-note") {
      const cleanBody = draftBody.trim();
      if (!cleanBody) return;
      const spot = nextSpot("note");
      const item: PinboardItem = {
        id: `note-${Date.now()}`,
        kind: "note",
        x: spot.x,
        y: spot.y,
        width: 23,
        rotation: spot.rotation,
        caption: draftCaption.trim() || "读书笔记",
        body: cleanBody,
        source: draftSource.trim() || undefined,
        noteColor: draftColor,
        pinColor: PIN_COLORS[items.length % PIN_COLORS.length],
      };
      onChangeItems([...items, item]);
      setSelectedId(item.id);
      setModal(null);
      onNotify?.("已贴上新的读书笔记卡片", "success");
      return;
    }

    if (modal.kind === "edit") {
      onChangeItems(
        items.map((it) =>
          it.id === modal.itemId
            ? {
                ...it,
                caption: draftCaption.trim() || it.caption,
                source: draftSource.trim() || undefined,
                ...(it.kind === "note" ? { body: draftBody.trim(), noteColor: draftColor } : {}),
              }
            : it,
        ),
      );
      setModal(null);
    }
  };

  const handlePinHighlight = (hl: HighlightRecord, bookTitle: string) => {
    const spot = nextSpot("note");
    const colorOrder: PinboardNoteColor[] = ["butter", "kraft", "sky", "mint", "blush"];
    const item: PinboardItem = {
      id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: "note",
      x: spot.x,
      y: spot.y,
      width: 24,
      rotation: spot.rotation,
      caption: hl.chapter ? hl.chapter.slice(0, 14) : "书摘划线",
      body: hl.quote.slice(0, 280) + (hl.note ? `\n批注：${hl.note.slice(0, 100)}` : ""),
      source: `《${bookTitle}》`,
      noteColor: colorOrder[items.length % colorOrder.length],
      pinColor: PIN_COLORS[items.length % PIN_COLORS.length],
    };
    onChangeItems([...items, item]);
    setSelectedId(item.id);
    setModal(null);
    onNotify?.(`已将《${bookTitle}》的划线贴到灵感墙`, "success");
  };

  const updateSelected = (updater: (it: PinboardItem) => PinboardItem) => {
    if (!selectedId) return;
    onChangeItems(items.map((it) => (it.id === selectedId ? updater(it) : it)));
  };

  const bringToFront = (id: string) => {
    const idx = items.findIndex((i) => i.id === id);
    if (idx < 0 || idx === items.length - 1) return;
    const next = [...items];
    const [picked] = next.splice(idx, 1);
    if (picked) next.push(picked);
    onChangeItems(next);
  };

  const handleCardPointerDown = (item: PinboardItem, ev: React.PointerEvent<HTMLDivElement>) => {
    if ((ev.target as HTMLElement).closest("button, .pinboard-card-handle")) return;
    ev.stopPropagation();
    setSelectedId(item.id);
    bringToFront(item.id);
    dragRef.current = {
      id: item.id,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: item.x,
      origY: item.y,
      moved: false,
    };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handleCardPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const host = boardRef.current;
    if (!drag || !host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPct = ((ev.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((ev.clientY - drag.startY) / rect.height) * 100;
    if (Math.abs(dxPct) > 0.3 || Math.abs(dyPct) > 0.3) {
      drag.moved = true;
    }
    const nx = Math.max(8, Math.min(92, drag.origX + dxPct));
    const ny = Math.max(12, Math.min(88, drag.origY + dyPct));
    onChangeItems(
      itemsRef.current.map((it) => (it.id === drag.id ? { ...it, x: nx, y: ny } : it)),
    );
  };

  const handleCardPointerUp = () => {
    dragRef.current = null;
  };

  const handleResizePointerDown = (
    item: PinboardItem,
    edge: CardResizeEdge,
    ev: React.PointerEvent<HTMLDivElement>,
  ) => {
    ev.stopPropagation();
    const host = boardRef.current;
    const cardEl = (ev.currentTarget.parentElement as HTMLElement | null);
    if (!host || !cardEl) return;
    const boardRect = host.getBoundingClientRect();
    const origWPx = (item.width / 100) * boardRect.width;
    const origHPx = item.height
      ? (item.height / 100) * boardRect.height
      : Math.max(60, cardEl.offsetHeight);

    setSelectedId(item.id);
    bringToFront(item.id);
    resizeRef.current = {
      id: item.id,
      kind: item.kind,
      edge,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: item.x,
      origY: item.y,
      origWPx,
      origHPx,
      rotationRad: (item.rotation * Math.PI) / 180,
    };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handleResizePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    const host = boardRef.current;
    if (!r || !host) return;
    const boardRect = host.getBoundingClientRect();
    if (boardRect.width <= 0 || boardRect.height <= 0) return;

    const dxPx = ev.clientX - r.startX;
    const dyPx = ev.clientY - r.startY;
    const cosN = Math.cos(-r.rotationRad);
    const sinN = Math.sin(-r.rotationRad);
    const localDx = dxPx * cosN - dyPx * sinN;
    const localDy = dxPx * sinN + dyPx * cosN;

    const sx = r.edge.includes("e") ? 1 : r.edge.includes("w") ? -1 : 0;
    const sy = r.edge.includes("s") ? 1 : r.edge.includes("n") ? -1 : 0;

    let newWPx = r.origWPx;
    let newHPx = r.origHPx;
    let nextHeightPct: number | undefined;

    if (r.kind === "note") {
      const minW = boardRect.width * 0.12;
      const maxW = boardRect.width * 0.52;
      const minH = boardRect.height * 0.14;
      const maxH = boardRect.height * 0.72;
      if (sx !== 0) newWPx = Math.max(minW, Math.min(maxW, r.origWPx + sx * localDx));
      if (sy !== 0) newHPx = Math.max(minH, Math.min(maxH, r.origHPx + sy * localDy));
      nextHeightPct = (newHPx / boardRect.height) * 100;
    } else {
      // Polaroids & photos scale proportionally from any corner or edge
      const aspect = r.origWPx / Math.max(1, r.origHPx);
      const minW = boardRect.width * 0.1;
      const maxW = boardRect.width * 0.48;
      let deltaW = 0;
      if (sx !== 0 && sy !== 0) {
        deltaW = (sx * localDx + sy * localDy * aspect) * 0.5;
      } else if (sx !== 0) {
        deltaW = sx * localDx;
      } else if (sy !== 0) {
        deltaW = sy * localDy * aspect;
      }
      newWPx = Math.max(minW, Math.min(maxW, r.origWPx + deltaW));
      newHPx = newWPx / aspect;
    }

    const actualDw = newWPx - r.origWPx;
    const actualDh = newHPx - r.origHPx;
    const shiftLocalX = sx * actualDw * 0.5;
    const shiftLocalY = sy * actualDh * 0.5;
    const cosP = Math.cos(r.rotationRad);
    const sinP = Math.sin(r.rotationRad);
    const shiftWorldX = shiftLocalX * cosP - shiftLocalY * sinP;
    const shiftWorldY = shiftLocalX * sinP + shiftLocalY * cosP;

    const nextX = Math.max(6, Math.min(94, r.origX + (shiftWorldX / boardRect.width) * 100));
    const nextY = Math.max(8, Math.min(92, r.origY + (shiftWorldY / boardRect.height) * 100));
    const nextWidthPct = (newWPx / boardRect.width) * 100;

    onChangeItems(
      itemsRef.current.map((it) =>
        it.id === r.id
          ? {
              ...it,
              x: nextX,
              y: nextY,
              width: nextWidthPct,
              ...(r.kind === "note" ? { height: nextHeightPct } : {}),
            }
          : it,
      ),
    );
  };

  const handleResizePointerUp = () => {
    resizeRef.current = null;
  };

  const previewItem =
    modal?.kind === "preview" ? items.find((i) => i.id === modal.itemId) ?? null : null;
  const editItem =
    modal?.kind === "edit" ? items.find((i) => i.id === modal.itemId) ?? null : null;

  return (
    <div
      ref={boardRef}
      className="pinboard-studio-root"
      onClick={() => setSelectedId(null)}
    >
      {/* Hidden file inputs for Polaroid / Photo / Swap — stopPropagation so synthetic .click() never clears selection */}
      <input
        ref={polaroidInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: "none" }}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void handleUploadImages("polaroid", files);
        }}
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: "none" }}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void handleUploadImages("photo", files);
        }}
      />
      <input
        ref={swapImageInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const file = e.target.files?.[0];
          const targetId = swapTargetIdRef.current ?? selectedId;
          e.target.value = "";
          if (targetId && file) void handleSwapPhoto(targetId, file);
        }}
      />

      {/* Curved decorative twine string matching the 3D CanvasTexture */}
      <svg
        className="pinboard-twine-svg"
        viewBox="0 0 1000 575"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M 30 49 Q 480 115 970 43"
          fill="none"
          stroke="rgba(214, 184, 146, 0.72)"
          strokeWidth="2.4"
        />
        <circle cx="35" cy="49" r="5" fill="#e11d48" />
        <circle cx="965" cy="43" r="5" fill="#e11d48" />
      </svg>

      {/* Compact Top Craft Bar inside the 3D wooden frame */}
      <div className="pinboard-craft-bar" onClick={(e) => e.stopPropagation()}>
        <div className="pinboard-craft-group">
          <button
            type="button"
            className="pinboard-craft-btn primary"
            onClick={() => polaroidInputRef.current?.click()}
            title="从本地上传图片并制作拍立得相片"
          >
            📷 + 拍立得
          </button>
          <button
            type="button"
            className="pinboard-craft-btn"
            onClick={() => photoInputRef.current?.click()}
            title="上传普通照片 / 书封 / 插画"
          >
            🖼 + 贴照片
          </button>
          <button
            type="button"
            className="pinboard-craft-btn"
            onClick={openNewNoteModal}
            title="写一张便利贴或读书笔记贴上墙"
          >
            📝 + 读书笔记
          </button>
          <button
            type="button"
            className="pinboard-craft-btn"
            onClick={() => setModal({ kind: "import-highlights" })}
            title="直接从本地书架导入读书划线"
          >
            📚 导入书架划线
          </button>
        </div>

        <div className="pinboard-craft-group">
          <button
            type="button"
            className="pinboard-craft-btn ghost"
            onClick={() => {
              onChangeItems(createDefaultPinboardItems());
              setSelectedId(null);
              onNotify?.("已恢复默认书房灵感墙", "info");
            }}
            title="恢复默认书房展示排版"
          >
            重置
          </button>
          <button
            type="button"
            className="pinboard-craft-btn ghost"
            onClick={onExit}
            title="退回 3D 书房全景 (Esc)"
          >
            ← 返回书房
          </button>
        </div>
      </div>

      {/* Pinned Polaroids, Photos & Reading Note Cards */}
      {items.map((item) => {
        const isSelected = selectedId === item.id;
        const noteTheme = NOTE_COLOR_PALETTE[item.noteColor || "butter"];
        const onTwine = item.kind === "polaroid" && item.y <= 34;

        return (
          <div
            key={item.id}
            className={`pinboard-card is-${item.kind} ${item.kind === "note" && item.height ? "has-custom-height" : ""} ${isSelected ? "is-selected" : ""}`}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              width: `${item.width}%`,
              ...(item.kind === "note" && item.height ? { height: `${item.height}%` } : undefined),
              transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
              ...(item.kind === "note"
                ? {
                    background: noteTheme.bg,
                    color: noteTheme.ink,
                    borderTopColor: noteTheme.border,
                  }
                : undefined),
            }}
            onPointerDown={(e) => handleCardPointerDown(item, e)}
            onPointerMove={handleCardPointerMove}
            onPointerUp={handleCardPointerUp}
            onPointerCancel={handleCardPointerUp}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedId(item.id);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              openEditModal(item);
            }}
            title="按住拖拽移动 · 拖拽四周边界缩放 · 双击编辑文字"
          >
            {/* 8-Edge / Corner Direct Resize Handles when selected */}
            {isSelected &&
              RESIZE_EDGES.map((edge) => (
                <div
                  key={edge}
                  className={`pinboard-card-handle is-edge-${edge}`}
                  onPointerDown={(e) => handleResizePointerDown(item, edge, e)}
                  onPointerMove={handleResizePointerMove}
                  onPointerUp={handleResizePointerUp}
                  onPointerCancel={handleResizePointerUp}
                  onClick={(e) => e.stopPropagation()}
                  title="拖拽缩放大小"
                />
              ))}
            {/* Clothespin on twine OR classic round pushpin */}
            {onTwine ? (
              <span className="pinboard-clothespin" aria-hidden="true" />
            ) : (
              <span
                className="pinboard-pushpin"
                style={{ background: item.pinColor || "#ef4444" }}
                aria-hidden="true"
              />
            )}

            {item.kind === "polaroid" && (
              <>
                <div className={`pinboard-polaroid-frame ${item.imageCrop === "kele-cell" ? "is-kele" : ""}`}>
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt={item.caption} draggable={false} />
                  ) : (
                    <div className="pinboard-img-placeholder">无图片</div>
                  )}
                </div>
                <div className="pinboard-polaroid-cap">{item.caption}</div>
                {item.source && <div className="pinboard-polaroid-date">{item.source}</div>}
              </>
            )}

            {item.kind === "photo" && (
              <div className="pinboard-photo-inner">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.caption} draggable={false} />
                ) : (
                  <div className="pinboard-img-placeholder">无图片</div>
                )}
                {item.caption && <div className="pinboard-photo-cap">{item.caption}</div>}
              </div>
            )}

            {item.kind === "note" && (
              <div className="pinboard-note-inner">
                <div className="pinboard-note-title" style={{ color: noteTheme.sub }}>
                  {item.caption}
                </div>
                <div className="pinboard-note-body">{item.body}</div>
                {item.source && (
                  <div className="pinboard-note-source" style={{ color: noteTheme.sub }}>
                    —— {item.source}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Floating Bottom Edit Dock for Currently Selected Card */}
      {selectedItem && !modal && (
        <div className="pinboard-selected-dock" onClick={(e) => e.stopPropagation()}>
          <span className="pinboard-dock-name">{selectedItem.caption}</span>
          <button
            type="button"
            className="pinboard-dock-btn is-icon"
            onClick={() =>
              updateSelected((it) => ({ ...it, rotation: Math.max(-16, it.rotation - 3) }))
            }
            title="向左微旋"
          >
            ↺
          </button>
          <button
            type="button"
            className="pinboard-dock-btn is-icon"
            onClick={() =>
              updateSelected((it) => ({ ...it, rotation: Math.min(16, it.rotation + 3) }))
            }
            title="向右微旋"
          >
            ↻
          </button>
          <button
            type="button"
            className="pinboard-dock-btn is-icon"
            onClick={() =>
              updateSelected((it) => ({ ...it, width: Math.max(11, it.width - 2) }))
            }
            title="缩小卡片"
          >
            −
          </button>
          <button
            type="button"
            className="pinboard-dock-btn is-icon"
            onClick={() =>
              updateSelected((it) => ({ ...it, width: Math.min(36, it.width + 2) }))
            }
            title="放大卡片"
          >
            +
          </button>
          {(selectedItem.kind === "polaroid" || selectedItem.kind === "photo") && (
            <button
              type="button"
              className="pinboard-dock-btn"
              onClick={() => {
                swapTargetIdRef.current = selectedItem.id;
                swapImageInputRef.current?.click();
              }}
            >
              换图
            </button>
          )}
          <button
            type="button"
            className="pinboard-dock-btn"
            onClick={() => openEditModal(selectedItem)}
          >
            编辑
          </button>
          <button
            type="button"
            className="pinboard-dock-btn"
            onClick={() => setModal({ kind: "preview", itemId: selectedItem.id })}
          >
            放大看
          </button>
          <button
            type="button"
            className="pinboard-dock-btn danger"
            onClick={() => {
              onChangeItems(items.filter((it) => it.id !== selectedItem.id));
              setSelectedId(null);
            }}
          >
            移除
          </button>
        </div>
      )}

      {/* Subtle Bottom Whisper Hint */}
      {!selectedItem && !modal && (
        <div className="pinboard-bottom-hint">
          拖动卡片自由排版 · 拍立得拖到顶部麻绳自动夹木夹 · 所有更改会自动同步到 3D 书房墙面
        </div>
      )}

      {/* Modal: New / Edit Reading Note or Photo Caption */}
      {(modal?.kind === "new-note" || modal?.kind === "edit") && (
        <div className="pinboard-modal-backdrop" onClick={() => setModal(null)}>
          <form
            className="pinboard-modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveModal}
          >
            <div className="pinboard-modal-head">
              <strong>
                {modal.kind === "new-note"
                  ? "贴一张读书笔记 / 书摘卡片"
                  : editItem?.kind === "note"
                    ? "编辑读书笔记卡片"
                    : "编辑相片配文"}
              </strong>
              <button type="button" onClick={() => setModal(null)}>
                ×
              </button>
            </div>

            <label className="pinboard-field">
              <span>{modal.kind === "edit" && editItem?.kind !== "note" ? "照片配文" : "卡片标题"}</span>
              <input
                type="text"
                value={draftCaption}
                onChange={(e) => setDraftCaption(e.target.value)}
                placeholder="例如：午后书房一角 / 今日书摘"
                maxLength={24}
                autoFocus
              />
            </label>

            {(modal.kind === "new-note" || editItem?.kind === "note") && (
              <>
                <label className="pinboard-field">
                  <span>摘录或思考正文</span>
                  <textarea
                    rows={4}
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                    placeholder="写下刚读到的一句金句、读书心得或今日灵感…"
                  />
                </label>

                <div className="pinboard-field">
                  <span>便签纸张风格</span>
                  <div className="pinboard-color-row">
                    {(Object.keys(NOTE_COLOR_PALETTE) as PinboardNoteColor[]).map((key) => {
                      const p = NOTE_COLOR_PALETTE[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`pinboard-color-chip ${draftColor === key ? "active" : ""}`}
                          style={{ background: p.bg, borderColor: p.border, color: p.ink }}
                          onClick={() => setDraftColor(key)}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <label className="pinboard-field">
              <span>{modal.kind === "edit" && editItem?.kind !== "note" ? "日期 / 小字标注" : "书籍出处 / 落款"}</span>
              <input
                type="text"
                value={draftSource}
                onChange={(e) => setDraftSource(e.target.value)}
                placeholder="例如：《悉达多》 / 2026.11.30"
                maxLength={26}
              />
            </label>

            <div className="pinboard-modal-actions">
              <button type="button" className="pinboard-craft-btn ghost" onClick={() => setModal(null)}>
                取消
              </button>
              <button type="submit" className="pinboard-craft-btn primary">
                {modal.kind === "new-note" ? "贴到灵感墙" : "保存修改"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Import Real Bookshelf Highlights onto the 3D Wall */}
      {modal?.kind === "import-highlights" && (
        <div className="pinboard-modal-backdrop" onClick={() => setModal(null)}>
          <div
            className="pinboard-modal-card is-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pinboard-modal-head">
              <strong>从本地书架导入读书划线</strong>
              <button type="button" onClick={() => setModal(null)}>
                ×
              </button>
            </div>

            {books.length === 0 ? (
              <div className="pinboard-import-empty">
                书架里还没有读书笔记，先在阅读笔记里收藏几条划线，或直接点击「+ 读书笔记」手写一张吧。
              </div>
            ) : (
              <div className="pinboard-import-split">
                <div className="pinboard-import-books">
                  {books.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`pinboard-import-book ${importBookId === b.id ? "active" : ""}`}
                      onClick={() => setImportBookId(b.id)}
                    >
                      {b.title}
                    </button>
                  ))}
                </div>

                <div className="pinboard-import-list">
                  {importLoading ? (
                    <div className="pinboard-import-empty">正在读取本书划线…</div>
                  ) : importHighlights.length === 0 ? (
                    <div className="pinboard-import-empty">这本书暂时还没有划线记录</div>
                  ) : (
                    importHighlights.map((hl) => {
                      const activeBook = books.find((b) => b.id === importBookId);
                      return (
                        <button
                          key={hl.id}
                          type="button"
                          className="pinboard-import-hl"
                          onClick={() => handlePinHighlight(hl, activeBook?.title || "阅读笔记")}
                        >
                          <p>“{hl.quote}”</p>
                          {hl.note && <span>批注：{hl.note}</span>}
                          <em>点击贴上灵感墙 →</em>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Full-Size Lightbox Preview */}
      {previewItem && (
        <div className="pinboard-modal-backdrop" onClick={() => setModal(null)}>
          <div className="pinboard-preview-card" onClick={(e) => e.stopPropagation()}>
            {previewItem.imageUrl && (
              previewItem.imageCrop === "kele-cell" ? (
                <div className="pinboard-polaroid-frame is-kele" style={{ width: 200, borderRadius: 6 }}>
                  <img src={previewItem.imageUrl} alt={previewItem.caption} draggable={false} />
                </div>
              ) : (
                <img
                  src={previewItem.imageUrl}
                  alt={previewItem.caption}
                  className="pinboard-preview-img"
                />
              )
            )}
            <div className="pinboard-preview-meta">
              <strong>{previewItem.caption}</strong>
              {previewItem.body && <p>{previewItem.body}</p>}
              {previewItem.source && <span>{previewItem.source}</span>}
            </div>
            <button
              type="button"
              className="pinboard-craft-btn ghost"
              onClick={() => setModal(null)}
            >
              关闭预览
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
