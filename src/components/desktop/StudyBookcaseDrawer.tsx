import React, { useEffect } from "react";
import type {
  BookRecord,
  BrowserTabSummary,
  DownloadedBookFile,
  DraftRecord,
  NotebookItemKind,
  NotebookRecord,
} from "../../types/desktop";
import { StudyBookshelf3D } from "./StudyBookshelf3D";

interface StudyBookcaseDrawerProps {
  open: boolean;
  theme: "light" | "dark";
  books: BookRecord[];
  downloadFiles: DownloadedBookFile[];
  drafts: DraftRecord[];
  notebooks: NotebookRecord[];
  activeBrowserTab: BrowserTabSummary | null;
  onClose(): void;
  onReadLocalBook(file: DownloadedBookFile): void;
  onOpenNotesBook(bookId: string): void;
  onAskBook(title: string, author?: string): void;
  onOpenNotebook(notebookId: string): void;
  onCreateNotebook(input: { name: string; icon?: string; description?: string }): Promise<boolean>;
  onAddNotebookItem(
    notebookId: string,
    item: { itemKind: NotebookItemKind; itemRef: string; title: string; meta?: string },
  ): Promise<void>;
  onRemoveNotebookItem(notebookId: string, itemId: string): Promise<void>;
  onDeleteNotebook(notebookId: string): Promise<void>;
  onOpenDraftById(draftId: string): void;
  onOpenWebUrl(url: string): void;
  onAskNotebook(notebook: NotebookRecord): void;
  onOpenDiscover(): void;
  onOpenBrowser(): void;
  onOpenAi(): void;
}

/**
 * Interactive 3D Nordic White-Oak Bookcase focus modal launched directly by clicking
 * the painted bookcase in the study room — gives full-width room for the 60fps
 * physics BookRailShelf, 3D frosted Topic Space folders, and random reading highlight stand.
 */
export const StudyBookcaseDrawer: React.FC<StudyBookcaseDrawerProps> = ({
  open,
  theme,
  books,
  downloadFiles,
  drafts,
  notebooks,
  activeBrowserTab,
  onClose,
  onReadLocalBook,
  onOpenNotesBook,
  onAskBook,
  onOpenNotebook,
  onCreateNotebook,
  onAddNotebookItem,
  onRemoveNotebookItem,
  onDeleteNotebook,
  onOpenDraftById,
  onOpenWebUrl,
  onAskNotebook,
  onOpenDiscover,
  onOpenBrowser,
  onOpenAi,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`study-bookcase-backdrop theme-${theme}`}
      role="dialog"
      aria-modal="true"
      aria-label="我的 3D 白橡木书柜"
      onClick={onClose}
    >
      <div className="study-bookcase-modal" onClick={(e) => e.stopPropagation()}>
        <StudyBookshelf3D
          theme={theme}
          books={books}
          downloadFiles={downloadFiles}
          drafts={drafts}
          notebooks={notebooks}
          activeBrowserTab={activeBrowserTab}
          onClose={onClose}
          onReadLocalBook={(file) => {
            onClose();
            onReadLocalBook(file);
          }}
          onOpenNotesBook={(id) => {
            onClose();
            onOpenNotesBook(id);
          }}
          onAskBook={(title, author) => {
            onClose();
            onAskBook(title, author);
          }}
          onOpenNotebook={(id) => {
            onClose();
            onOpenNotebook(id);
          }}
          onCreateNotebook={onCreateNotebook}
          onAddNotebookItem={onAddNotebookItem}
          onRemoveNotebookItem={onRemoveNotebookItem}
          onDeleteNotebook={onDeleteNotebook}
          onOpenDraftById={(id) => {
            onClose();
            onOpenDraftById(id);
          }}
          onOpenWebUrl={(url) => {
            onClose();
            onOpenWebUrl(url);
          }}
          onAskNotebook={(nb) => {
            onClose();
            onAskNotebook(nb);
          }}
          onOpenDiscover={() => {
            onClose();
            onOpenDiscover();
          }}
          onOpenBrowser={() => {
            onClose();
            onOpenBrowser();
          }}
          onOpenAi={() => {
            onClose();
            onOpenAi();
          }}
        />
      </div>
    </div>
  );
};
