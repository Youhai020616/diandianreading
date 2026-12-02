import React, { useEffect, useMemo, useRef, useState } from "react";
import { IconArrowLeft, IconArrowRight, IconClose, IconSearch, IconSparkles } from "../Icons";
import type { Library3DBook } from "./libraryBookModel";
import { buildGuideBookSheets, ThreeBookFlipEngine } from "./threeBookFlipScene";

interface LibrarySpreadReaderProps {
  book: Library3DBook;
  initialNight: boolean;
  muted?: boolean;
  inReadingList: boolean;
  downloading?: boolean;
  onToggleReadingList: (book: Library3DBook) => void;
  onOpenFullBook: (book: Library3DBook) => void;
  onSearchFullBook: (title: string) => void;
  onAskBook: (title: string, author?: string) => void;
  onClose: () => void;
}

/**
 * Interactive 3D Skinned-Mesh Curving Page-Flip Reading Guide Studio (styled after threejs-book.vercel.app):
 * - Full-bleed dark studio backdrop with soft floor shadow & floating 3D curving pages
 * - Direct click on right/left pages flips forward/backward; drag orbits 360° smoothly
 * - Centered floating rounded-full pill navigation bar (< | 封面 | 导读 1..N | 封底 | >) with
 *   translucent dark pills, crisp 1px white hover rings, bright off-white active pill, and cascade flips
 */
export const LibrarySpreadReader: React.FC<LibrarySpreadReaderProps> = ({
  book,
  muted = false,
  inReadingList,
  downloading = false,
  onToggleReadingList,
  onOpenFullBook,
  onSearchFullBook,
  onAskBook,
  onClose,
}) => {
  const sheets = useMemo(() => buildGuideBookSheets(book), [book]);
  const totalPages = sheets.length; // 0 = Cover, 1..N-1 = Open Spreads, N = Back Cover
  const [currentPage, setCurrentPage] = useState(0);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ThreeBookFlipEngine | null>(null);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return undefined;

    setCurrentPage(0);
    const engine = new ThreeBookFlipEngine(
      host,
      book,
      sheets,
      {
        onPageChange: (page) => setCurrentPage(page),
      },
      1, // Smoothly peel open from Cover straight into Page 1 (导读介绍)!
    );
    engine.setMuted(muted);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, sheets]);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
      } else if (ev.key === "ArrowRight" || ev.key === " ") {
        ev.preventDefault();
        engineRef.current?.goToPage(Math.min(totalPages, currentPage + 1));
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        engineRef.current?.goToPage(Math.max(0, currentPage - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentPage, onClose, totalPages]);

  const navPills = useMemo(() => {
    const items: Array<{ page: number; label: string }> = [{ page: 0, label: "封面" }];
    for (let i = 1; i < totalPages; i++) {
      items.push({ page: i, label: `导读 ${i}` });
    }
    items.push({ page: totalPages, label: "封底" });
    return items;
  }, [totalPages]);

  const goTo = (page: number) => {
    engineRef.current?.goToPage(page);
  };

  return (
    <div
      className="threebook-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`3D 导读翻阅 · 《${book.title}》`}
    >
      {/* Fullscreen Three.js 3D Curved Page-Flip Canvas */}
      <div ref={canvasHostRef} className="threebook-canvas-host" />

      {/* Minimalist Overlay Chrome matching threejs-book.vercel.app */}
      <main className="threebook-chrome">
        {/* Top Row: Subtle Book Mark (left) + Sleek Action Pills (right) */}
        <header className="threebook-topbar">
          <div className="threebook-brand" title={book.title}>
            <span className="threebook-brand-glyph" aria-hidden="true">✦</span>
            <div className="threebook-brand-meta">
              <strong>《{book.title}》</strong>
              <span>{book.author || book.publisher || "点点 3D 导读"}</span>
            </div>
          </div>

          <div className="threebook-actions">
            {book.file ? (
              <button
                type="button"
                className="threebook-action-pill is-primary"
                onClick={() => {
                  onClose();
                  onOpenFullBook(book);
                }}
              >
                <span>翻开全本阅读</span>
              </button>
            ) : book.zlibBook ? (
              <button
                type="button"
                className="threebook-action-pill is-primary"
                disabled={downloading}
                onClick={() => onSearchFullBook(book.title)}
              >
                <span>{downloading ? "下载中…" : "下载并阅读"}</span>
              </button>
            ) : (
              <button
                type="button"
                className="threebook-action-pill is-primary"
                onClick={() => {
                  onClose();
                  onSearchFullBook(book.title);
                }}
              >
                <IconSearch size={13} />
                <span>获取全本</span>
              </button>
            )}

            <button
              type="button"
              className={`threebook-action-pill ${inReadingList ? "is-saved" : ""}`}
              onClick={() => onToggleReadingList(book)}
            >
              <span>{inReadingList ? "★ 已在书单" : "☆ 书单"}</span>
            </button>

            <button
              type="button"
              className="threebook-action-pill"
              onClick={() => {
                onClose();
                onAskBook(book.title, book.author || undefined);
              }}
            >
              <IconSparkles size={13} />
              <span>问点点</span>
            </button>

            <button
              type="button"
              className="threebook-action-pill is-close"
              onClick={onClose}
              title="合上并返回 3D 书店 (Esc)"
              aria-label="合上并返回 3D 书店"
            >
              <IconClose size={14} />
              <span>返回</span>
            </button>
          </div>
        </header>

        {/* Bottom Floating Pill Navigation Bar (exact threejs-book.vercel.app silhouette & styling!) */}
        <footer className="threebook-bottom-wrap">
          <div className="threebook-hint">点击书页翻页 · 拖拽 360° 环顾 · 滚轮缩放 · Esc 返回</div>
          <nav className="threebook-pill-bar" aria-label="3D 导读页码导航">
            <button
              type="button"
              className="threebook-pill is-arrow"
              disabled={currentPage <= 0}
              onClick={() => goTo(currentPage - 1)}
              aria-label="上一页"
            >
              <IconArrowLeft size={16} />
            </button>

            {navPills.map((item) => (
              <button
                key={item.page}
                type="button"
                className={`threebook-pill ${currentPage === item.page ? "is-active" : ""}`}
                onClick={() => goTo(item.page)}
              >
                {item.label}
              </button>
            ))}

            <button
              type="button"
              className="threebook-pill is-arrow"
              disabled={currentPage >= totalPages}
              onClick={() => goTo(currentPage + 1)}
              aria-label="下一页"
            >
              <IconArrowRight size={16} />
            </button>
          </nav>
        </footer>
      </main>
    </div>
  );
};
