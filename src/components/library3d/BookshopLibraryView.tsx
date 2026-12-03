// @refresh reset
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  CompanionHistorySnapshot,
  CompanionModelOverride,
  CompanionModelOverrideInput,
  CompanionRoomContext,
  DownloadedBookFile,
  ZlibBookItem,
} from "../../types/desktop";
import { DownloadedBooksView, type WeReadImportStatus } from "../DownloadedBooksView";
import { IconClose } from "../Icons";
import { formatUserError } from "../../utils/formatError";
import {
  getStudyAvatarPreset,
  loadSavedStudyAvatarConfig,
  type StudyAvatarConfig,
} from "../desktop/studyAvatarModel";
import {
  CompanionChatHud,
  type CompanionToolBanner,
} from "../desktop/companion/CompanionChatHud";
import { useOptionalStudyMusic } from "../desktop/StudyMusicContext";
import {
  buildLibrary3DBooks,
  filterLibrary3DBooks,
  type Library3DBook,
} from "./libraryBookModel";
import {
  BookshopLibraryEngine,
  type BookshopCameraMode,
  type BookshopHotspotHoverInfo,
  type BookshopHoverInfo,
} from "./bookshopScene";
import type { LibraryAvatarScreenAnchor } from "./libraryAvatarController";
import { LibrarySpreadReader } from "./LibrarySpreadReader";

export type LibraryViewDisplayMode = "3d" | "list";

const LIBRARY_VIEW_MODE_KEY = "diandian.library.viewMode.v1";
const READING_LIST_STORAGE_KEY = "diandian.library3d.readingList.v1";

// Session-persistent cache for live Discover bookshop feeds so shelves stay rock-steady across tab switches
let cachedLiveBookshopItems: ZlibBookItem[] = [];

function getLiveItemsSignature(items: readonly ZlibBookItem[]): string {
  return items.map((i) => `${i.bookRef || i.id || i.title}|${i.coverUrl || ""}`).join("\n");
}

function loadSavedLibraryViewMode(): LibraryViewDisplayMode {
  try {
    const raw = window.localStorage.getItem(LIBRARY_VIEW_MODE_KEY);
    if (raw === "list" || raw === "3d") return raw;
  } catch {
    // Ignore storage errors
  }
  return "3d";
}

function loadSavedReadingList(): string[] {
  try {
    const raw = window.localStorage.getItem(READING_LIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface BookshopLibraryViewProps {
  theme: "light" | "dark";
  files: DownloadedBookFile[];
  books: BookRecord[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onDiscover: () => void;
  onSearchInDiscover: (query: string) => void;
  onOpenHistoryImport: () => void;
  onRead: (file: DownloadedBookFile) => void;
  onOpenNotesBook: (bookId: string) => void;
  onAskBook?: (title: string, author?: string) => void;
  imports: Readonly<Record<string, WeReadImportStatus | undefined>>;
  onImport: (file: DownloadedBookFile) => void;
  onOpenConnections: () => void;
  onOpenWeReadShelf: () => void;
  onReturnToStudyRoom?: () => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
}

export const BookshopLibraryView: React.FC<BookshopLibraryViewProps> = ({
  theme,
  files,
  books,
  loading,
  error,
  onRefresh,
  onDiscover,
  onSearchInDiscover,
  onOpenHistoryImport,
  onRead,
  onOpenNotesBook,
  imports,
  onImport,
  onOpenConnections,
  onOpenWeReadShelf,
  onReturnToStudyRoom,
  onNotify,
}) => {
  const studyMusic = useOptionalStudyMusic();
  const [viewMode, setViewMode] = useState<LibraryViewDisplayMode>(loadSavedLibraryViewMode);
  const [avatarConfig, setAvatarConfig] = useState<StudyAvatarConfig>(loadSavedStudyAvatarConfig);
  const [cameraMode, setCameraMode] = useState<BookshopCameraMode>(() =>
    loadSavedStudyAvatarConfig().presetId === "none" ? "first_person" : "third_person",
  );
  const [hotspotHover, setHotspotHover] = useState<BookshopHotspotHoverInfo | null>(null);
  const [nearNorthDoor, setNearNorthDoor] = useState(false);
  const [avatarAnchor, setAvatarAnchor] = useState<LibraryAvatarScreenAnchor | null>(null);
  const [avatarBubble, setAvatarBubble] = useState<string | null>(null);
  const [avatarBubbleCanChat, setAvatarBubbleCanChat] = useState(false);
  const [avatarReadingBook, setAvatarReadingBook] = useState<Library3DBook | null>(null);
  const avatarBubbleTimerRef = useRef<number | null>(null);
  const greetIndexRef = useRef(0);

  // Living Companion Agent HUD state inside 3D Library (completely isolated from Reading AI)
  const [companionChatOpen, setCompanionChatOpen] = useState(false);
  const [companionHistory, setCompanionHistory] = useState<CompanionHistorySnapshot | null>(null);
  const [companionModelOverride, setCompanionModelOverride] = useState<CompanionModelOverride | null>(null);
  const [companionStreaming, setCompanionStreaming] = useState(false);
  const [companionStreamText, setCompanionStreamText] = useState("");
  const [companionActiveTool, setCompanionActiveTool] = useState<CompanionToolBanner | null>(null);
  const [quietMode, setQuietMode] = useState(false);
  const activeTurnIdRef = useRef<string | null>(null);
  const [liveItems, setLiveItems] = useState<ZlibBookItem[]>(() => cachedLiveBookshopItems);
  const [liveRefreshing, setLiveRefreshing] = useState(false);
  const [downloadingBookId, setDownloadingBookId] = useState<string | null>(null);
  const [foleyMuted, setFoleyMuted] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [readingListOpen, setReadingListOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hoverInfo, setHoverInfo] = useState<BookshopHoverInfo | null>(null);
  const [heldBook, setHeldBook] = useState<Library3DBook | null>(null);
  const [spreadBook, setSpreadBook] = useState<Library3DBook | null>(null);
  const [readingListIds, setReadingListIds] = useState<string[]>(loadSavedReadingList);
  const [openingAnim, setOpeningAnim] = useState(false);
  const [showWalkHint, setShowWalkHint] = useState(true);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BookshopLibraryEngine | null>(null);
  const mountedBooksRef = useRef<readonly Library3DBook[] | null>(null);

  const isNight = theme === "dark";

  // Pull real Discover feeds (recommended + mostPopular + favorites) quietly so shelves burst with real covers & downloadable books!
  const fetchLiveFeeds = useCallback(async (forceRefresh = false) => {
    const router = window.diandian?.router;
    if (!router) return;
    setLiveRefreshing(true);
    try {
      const [rec, pop, fav] = await Promise.allSettled([
        router.recommended(forceRefresh),
        router.mostPopular(forceRefresh),
        router.favorites(forceRefresh),
      ]);
      const combined: ZlibBookItem[] = [];
      if (rec.status === "fulfilled" && Array.isArray(rec.value)) combined.push(...rec.value);
      if (pop.status === "fulfilled" && Array.isArray(pop.value)) combined.push(...pop.value);
      if (fav.status === "fulfilled" && Array.isArray(fav.value)) combined.push(...fav.value);
      if (combined.length > 0) {
        const nextSig = getLiveItemsSignature(combined);
        if (forceRefresh || nextSig !== getLiveItemsSignature(cachedLiveBookshopItems)) {
          cachedLiveBookshopItems = combined;
          setLiveItems(combined);
        }
      }
    } finally {
      setLiveRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (cachedLiveBookshopItems.length === 0) {
      void fetchLiveFeeds(false);
    }
  }, [fetchLiveFeeds]);

  // Auto-fade bottom walk control whisper after 8s so the 3D bookshop stays completely serene
  useEffect(() => {
    if (viewMode !== "3d") return undefined;
    const t = window.setTimeout(() => setShowWalkHint(false), 8500);
    return () => window.clearTimeout(t);
  }, [viewMode]);

  const allLibraryBooks = useMemo(
    () => buildLibrary3DBooks(files, books, liveItems),
    [files, books, liveItems],
  );

  const searchMatches = useMemo(() => {
    if (!query.trim()) return [];
    return filterLibrary3DBooks(allLibraryBooks, query, "all").slice(0, 8);
  }, [query, allLibraryBooks]);

  const readingListBooks = useMemo(() => {
    const idSet = new Set(readingListIds);
    return allLibraryBooks.filter((b) => idSet.has(b.id));
  }, [allLibraryBooks, readingListIds]);

  const toggleReadingList = (book: Library3DBook) => {
    const exists = readingListIds.includes(book.id);
    const next = exists ? readingListIds.filter((id) => id !== book.id) : [book.id, ...readingListIds];
    setReadingListIds(next);
    try {
      window.localStorage.setItem(READING_LIST_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    onNotify(
      exists ? `已将《${book.title}》移出书单` : `已将《${book.title}》加入书单`,
      "info",
    );
  };

  const switchViewMode = (next: LibraryViewDisplayMode) => {
    setViewMode(next);
    setMenuOpen(false);
    try {
      window.localStorage.setItem(LIBRARY_VIEW_MODE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const executeOpenBook = async (book: Library3DBook) => {
    if (book.file) {
      if (book.canOpenInline) {
        onRead(book.file);
        return;
      }
      try {
        await window.diandian.router.openDownloadedBook(book.file.filePath);
      } catch (cause) {
        onNotify(formatUserError(cause, "打开电子书失败"), "error");
        onRefresh();
      }
      return;
    }
    if (book.samplePages && book.samplePages.length > 0) {
      setSpreadBook(book);
      return;
    }
    if (book.bookRecord) {
      onOpenNotesBook(book.bookRecord.id);
    }
  };

  const triggerAnimatedOpen = (book: Library3DBook) => {
    if (openingAnim) return;
    const engine = engineRef.current;
    if (!engine) {
      void executeOpenBook(book);
      return;
    }
    setOpeningAnim(true);
    engine.openHeldBook((opened) => {
      setOpeningAnim(false);
      void executeOpenBook(opened);
    });
  };

  const handleDownloadAndReadLiveBook = async (book: Library3DBook) => {
    if (!book.zlibBook || downloadingBookId) return;
    setDownloadingBookId(book.id);
    onNotify(`正在下载《${book.title}》…`, "info");
    try {
      const z = book.zlibBook;
      const res = await window.diandian.router.download(z.bookRef, {
        title: z.title,
        author: z.author,
        isbn: z.isbn,
        publisher: z.publisher,
        year: z.year,
        coverUrl: z.coverUrl,
      });
      onRefresh();
      const updatedFiles = await window.diandian.router.listDownloadedBooks().catch(() => []);
      const downloaded =
        (res.filePath && updatedFiles.find((f) => f.filePath === res.filePath)) ||
        updatedFiles[0];
      if (downloaded && downloaded.format.toLowerCase() === "epub") {
        onNotify(`《${book.title}》已入馆，正在为你翻开阅读！`, "success");
        engineRef.current?.putBackBook(true);
        onRead(downloaded);
      } else {
        onNotify(`《${book.title}》已下载到书房。`, "success");
      }
    } catch (cause) {
      onNotify(formatUserError(cause, "下载电子书失败"), "error");
    } finally {
      setDownloadingBookId(null);
    }
  };

  const handleQuickImport = async () => {
    setMenuOpen(false);
    try {
      const result = await window.diandian.router.importLocalBooks("files");
      if (result.canceled) return;
      if (result.added || result.existing) onRefresh();
      const summary = [
        result.added && `已上架 ${result.added} 本新书`,
        result.existing && `${result.existing} 本已在馆中`,
        result.failures.length && `${result.failures.length} 项失败`,
      ]
        .filter(Boolean)
        .join("，");
      onNotify(summary || "未选择支持的电子书。", result.failures.length ? "error" : "success");
    } catch (cause) {
      onNotify(formatUserError(cause, "导入书籍失败"), "error");
    }
  };

  const activeAvatarPreset = useMemo(
    () => (avatarConfig.presetId === "none" || avatarConfig.presetId === "custom" ? null : getStudyAvatarPreset(avatarConfig.presetId)),
    [avatarConfig.presetId],
  );
  const activeCompanionAvatarId =
    avatarConfig.presetId === "none" ? "shibu" : avatarConfig.presetId;
  const activeCompanionName =
    activeAvatarPreset?.name ??
    (avatarConfig.presetId === "custom" ? avatarConfig.customFileName?.replace(/\.vrm$/i, "") || "书房伙伴" : "点点");
  const activeCompanionAccent = activeAvatarPreset?.accentColor ?? "#f59e0b";

  const showAvatarBubble = useCallback((text: string, durationMs = 3600, allowChatAction = false) => {
    setAvatarBubble(text);
    setAvatarBubbleCanChat(allowChatAction);
    if (avatarBubbleTimerRef.current !== null) {
      window.clearTimeout(avatarBubbleTimerRef.current);
    }
    avatarBubbleTimerRef.current = window.setTimeout(() => {
      setAvatarBubble(null);
      setAvatarBubbleCanChat(false);
      avatarBubbleTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    const syncConfig = () => {
      const next = loadSavedStudyAvatarConfig();
      setAvatarConfig(next);
      engineRef.current?.setAvatarConfig(next);
    };
    window.addEventListener("storage", syncConfig);
    window.addEventListener("focus", syncConfig);
    return () => {
      window.removeEventListener("storage", syncConfig);
      window.removeEventListener("focus", syncConfig);
      if (avatarBubbleTimerRef.current !== null) {
        window.clearTimeout(avatarBubbleTimerRef.current);
      }
    };
  }, []);

  // Load isolated Companion history & model override for the synced avatar
  useEffect(() => {
    if (avatarConfig.presetId === "none") return;
    const api = window.diandian?.companion;
    if (!api) return;
    let cancelled = false;
    void api
      .getHistory(activeCompanionAvatarId)
      .then((snap) => {
        if (!cancelled) setCompanionHistory(snap);
      })
      .catch(() => undefined);
    if (api.getModelOverride) {
      void api
        .getModelOverride()
        .then((ov) => {
          if (!cancelled) setCompanionModelOverride(ov);
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [activeCompanionAvatarId, avatarConfig.presetId]);

  const handleGuideToBook = useCallback(
    (bookIdOrTitle: string, speech?: string, mood?: "neutral" | "happy" | "relaxed" | "thinking" | "surprised" | "playful") => {
      const engine = engineRef.current;
      if (!engine) return;
      const matched = engine.guideAvatarToBook(bookIdOrTitle, {
        mood: mood ?? "happy",
        onArrived: (book) => {
          showAvatarBubble(speech || `找到《${book.title}》啦，已经帮你拿在手里了～`, 6500);
        },
      });
      if (matched) {
        showAvatarBubble(`我去帮你把《${matched.title}》拿过来～`, 2800);
      } else {
        onNotify(`当前书架上暂未找到《${bookIdOrTitle}》`, "info");
      }
    },
    [onNotify, showAvatarBubble],
  );

  // Subscribe to Companion Agent stream events while inside the 3D Library
  useEffect(() => {
    const api = window.diandian?.companion;
    if (!api) return undefined;
    return api.onEvent((ev) => {
      if (ev.type === "turn-start") {
        if (ev.avatarId !== activeCompanionAvatarId) return;
        activeTurnIdRef.current = ev.turnId;
        setCompanionStreaming(true);
        setCompanionStreamText("");
        setCompanionActiveTool(null);
        return;
      }
      if (activeTurnIdRef.current && ev.turnId !== activeTurnIdRef.current) return;

      if (ev.type === "delta") {
        setCompanionStreamText((prev) => prev + ev.text);
      } else if (ev.type === "tool-status") {
        setCompanionActiveTool(
          ev.status === "done"
            ? null
            : { toolName: ev.toolName, label: ev.label, status: ev.status },
        );
      } else if (ev.type === "action") {
        if (ev.action.type === "guide_to_library_book") {
          handleGuideToBook(
            ev.action.bookId || ev.action.bookTitle,
            ev.action.speech,
            ev.action.mood,
          );
        } else if (ev.action.type === "memory_saved") {
          const savedMemory = ev.action.memory;
          setCompanionHistory((prev) =>
            prev
              ? {
                  ...prev,
                  memories: [savedMemory, ...prev.memories.filter((m) => m.id !== savedMemory.id)],
                }
              : prev,
          );
        }
      } else if (ev.type === "turn-done") {
        setCompanionStreaming(false);
        setCompanionStreamText("");
        setCompanionActiveTool(null);
        activeTurnIdRef.current = null;
        setCompanionHistory((prev) =>
          prev ? { ...prev, messages: [...prev.messages, ev.message] } : prev,
        );
      } else if (ev.type === "turn-error") {
        setCompanionStreaming(false);
        setCompanionStreamText("");
        setCompanionActiveTool(null);
        activeTurnIdRef.current = null;
        onNotify(ev.message, "error");
      }
    });
  }, [activeCompanionAvatarId, handleGuideToBook, onNotify]);

  // Press `T` in the 3D Library to toggle Companion Chat cleanly
  useEffect(() => {
    if (viewMode !== "3d" || spreadBook || avatarConfig.presetId === "none") return undefined;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (ev.key.toLowerCase() === "t" && !ev.repeat) {
        ev.preventDefault();
        setMenuOpen(false);
        setReadingListOpen(false);
        setCompanionChatOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [avatarConfig.presetId, spreadBook, viewMode]);

  const handleSendCompanionMessage = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      const api = window.diandian?.companion;
      if (!text || !api || companionStreaming) return;

      // Prioritize user's downloaded local books + live bestsellers + curated classics (up to 42 compact items)
      const catalogSample = [...allLibraryBooks]
        .sort((a, b) => {
          const sa = (a.file ? 50 : 0) + (a.kind === "live" ? 30 : 10);
          const sb = (b.file ? 50 : 0) + (b.kind === "live" ? 30 : 10);
          return sb - sa;
        })
        .slice(0, 42)
        .map((b) => ({
          id: b.id,
          title: b.title,
          author: b.author || undefined,
          department: b.department,
          owned: Boolean(b.file),
        }));

      const roomContext: CompanionRoomContext = {
        scene: "library",
        avatarId: activeCompanionAvatarId,
        avatarName: activeCompanionName,
        currentSpot: null,
        isWalking: false,
        isNight,
        musicPlaying: Boolean(studyMusic?.isPlaying),
        musicTitle: studyMusic?.currentTrack?.title,
        libraryContext: {
          totalBooks: allLibraryBooks.length,
          heldBookTitle: heldBook?.title,
          catalogSample,
        },
      };

      setCompanionHistory((prev) =>
        prev
          ? {
              ...prev,
              messages: [
                ...prev.messages,
                {
                  id: `local_u_${Date.now()}`,
                  avatarId: activeCompanionAvatarId,
                  role: "user",
                  content: text,
                  actions: [],
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : prev,
      );
      setCompanionStreaming(true);
      setCompanionStreamText("");
      void api
        .send({
          avatarId: activeCompanionAvatarId,
          text,
          roomContext,
        })
        .catch((err) => {
          setCompanionStreaming(false);
          onNotify(formatUserError(err, "发送给伙伴失败"), "error");
        });
    },
    [
      activeCompanionAvatarId,
      activeCompanionName,
      allLibraryBooks,
      companionStreaming,
      heldBook?.title,
      isNight,
      onNotify,
      studyMusic?.currentTrack?.title,
      studyMusic?.isPlaying,
    ],
  );

  const handleSaveCompanionModelOverride = useCallback(
    async (input: CompanionModelOverrideInput) => {
      const api = window.diandian?.companion;
      if (!api?.saveModelOverride) return;
      const saved = await api.saveModelOverride(input);
      setCompanionModelOverride(saved);
      const snap = await api.getHistory(activeCompanionAvatarId).catch(() => null);
      if (snap) setCompanionHistory(snap);
      onNotify(
        saved.enabled ? `已启用伙伴独立模型：${saved.model || saved.inheritedModel}` : "已恢复复用全局模型配置",
        "success",
      );
    },
    [activeCompanionAvatarId, onNotify],
  );

  const open3DGuideBook = (book: Library3DBook) => {
    setSpreadBook(book);
  };

  const handlersRef = useRef({
    open3DGuideBook,
    onReturnToStudyRoom,
    showAvatarBubble,
    activeCompanionName,
  });
  handlersRef.current = {
    open3DGuideBook,
    onReturnToStudyRoom,
    showAvatarBubble,
    activeCompanionName,
  };

  // Mount Sunlit Open-Back 3D Indie Bookshop
  useEffect(() => {
    if (viewMode !== "3d") return undefined;
    const host = canvasHostRef.current;
    if (!host) return undefined;

    const engine = new BookshopLibraryEngine(host, allLibraryBooks, isNight, {
      onHoverBook: setHoverInfo,
      onHoverHotspot: setHotspotHover,
      onHeldBookChange: setHeldBook,
      onAvatarReadingBookChange: setAvatarReadingBook,
      onOpenBookRequest: (book) => handlersRef.current.open3DGuideBook(book),
      onCameraModeChange: setCameraMode,
      onAvatarScreenAnchor: setAvatarAnchor,
      onNearNorthDoorChange: setNearNorthDoor,
      onAvatarClick: () => {
        const readingBook = engine.getAvatarReadingBook();
        const casualGreetings = [
          "阳光刚好，慢慢逛书架吧～",
          "看到喜欢的封面直接点就能拿起来翻哦～",
          "这几排书架上藏了不少好书呢～",
          "需要帮你找哪本书的话，随时叫我～",
        ];
        const line = readingBook
          ? `我正在翻《${readingBook.title}》呢～`
          : casualGreetings[greetIndexRef.current++ % casualGreetings.length]!;
        handlersRef.current.showAvatarBubble(line, 4200, true);
      },
      onReturnToStudyRoom: () => handlersRef.current.onReturnToStudyRoom?.(),
    });
    engine.setMuted(foleyMuted);
    engineRef.current = engine;
    mountedBooksRef.current = allLibraryBooks;

    if (loadSavedStudyAvatarConfig().presetId !== "none") {
      window.setTimeout(() => {
        handlersRef.current.showAvatarBubble("阳光书店到啦～想找哪本书告诉我，我带你去书架！", 3800);
      }, 650);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
      mountedBooksRef.current = null;
      setHoverInfo(null);
      setHotspotHover(null);
      setHeldBook(null);
      setAvatarReadingBook(null);
      setAvatarAnchor(null);
      setNearNorthDoor(false);
      setOpeningAnim(false);
    };
    // eslint-disable-next-line eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, BookshopLibraryEngine]);

  useEffect(() => {
    engineRef.current?.setNightMode(isNight);
  }, [isNight]);

  useEffect(() => {
    engineRef.current?.setMuted(foleyMuted);
  }, [foleyMuted]);

  useEffect(() => {
    engineRef.current?.setPaused(Boolean(spreadBook), Boolean(spreadBook));
  }, [spreadBook]);

  // Autonomous library browsing loop: when not in quiet mode and user is idle in third-person,
  // companion naturally strolls between sunlit bookshelves to inspect displayed books.
  useEffect(() => {
    if (
      viewMode !== "3d" ||
      quietMode ||
      cameraMode !== "third_person" ||
      heldBook ||
      spreadBook ||
      companionStreaming ||
      avatarConfig.presetId === "none"
    ) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      engineRef.current?.strollAvatarToRandomShelf();
    }, 44_000);
    return () => window.clearInterval(timer);
  }, [avatarConfig.presetId, cameraMode, companionStreaming, heldBook, quietMode, spreadBook, viewMode]);

  useEffect(() => {
    if (!engineRef.current || mountedBooksRef.current === allLibraryBooks) return;
    mountedBooksRef.current = allLibraryBooks;
    engineRef.current.updateBooks(allLibraryBooks);
  }, [allLibraryBooks]);

  // Silently warm up deep book guide cache while inspecting a held or companion-handed book
  useEffect(() => {
    const target = heldBook ?? avatarReadingBook;
    if (!target || !window.diandian?.library?.getBookGuide) return undefined;
    const timer = window.setTimeout(() => {
      void window.diandian?.library
        ?.getBookGuide({
          title: target.title,
          author: target.author || undefined,
          publisher: target.publisher || undefined,
          publishedYear: target.publishedYear || undefined,
          isbn: target.bookRecord?.isbn || undefined,
          description: target.description || undefined,
          filePath: target.file?.filePath,
          bookId: target.bookRecord?.id,
        })
        .catch(() => undefined);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [avatarReadingBook, heldBook]);

  if (viewMode === "list") {
    return (
      <div className="library3d-list-shell">
        <div className="library3d-list-banner">
          <div className="library3d-mode-switch" role="tablist" aria-label="图书馆视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={false}
              className="library3d-mode-btn"
              onClick={() => switchViewMode("3d")}
            >
              ✦ 返回 3D 书店
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={true}
              className="library3d-mode-btn is-active"
              onClick={() => switchViewMode("list")}
            >
              本地文件 ({files.length})
            </button>
          </div>
        </div>
        <div className="library3d-list-body">
          <DownloadedBooksView
            files={files}
            loading={loading}
            error={error}
            onRefresh={onRefresh}
            onDiscover={onDiscover}
            onOpenHistoryImport={onOpenHistoryImport}
            onRead={onRead}
            imports={imports}
            onImport={onImport}
            onOpenConnections={onOpenConnections}
            onOpenWeReadShelf={onOpenWeReadShelf}
            onNotify={onNotify}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bookshop-stage ${isNight ? "is-night" : "is-day"} ${heldBook ? "is-holding" : ""} ${openingAnim ? "is-opening" : ""}`}
    >
      {/* 100% Pure Unobstructed Sunlit 3D Bookshop Canvas */}
      <div ref={canvasHostRef} className="library3d-canvas-host" />

      {/* Whisper-Thin Center Crosshair (first-person mode only) */}
      {cameraMode === "first_person" && !heldBook && !spreadBook && (
        <div className="bookshop-crosshair" aria-hidden="true">+</div>
      )}

      {/* Minimalist Top-Left Portal & Camera Mode Bar */}
      {!spreadBook && (
        <div className={`bookshop-topleft ${heldBook ? "is-dimmed" : ""}`}>
          {onReturnToStudyRoom && (
            <button
              type="button"
              className="bookshop-hud-btn"
              onClick={onReturnToStudyRoom}
              title="返回 3D 点点书房（也可点击北墙胡桃木大门）"
            >
              ← 回书房
            </button>
          )}
          {avatarConfig.presetId !== "none" && (
            <button
              type="button"
              className={`bookshop-hud-btn ${cameraMode === "third_person" ? "is-active" : ""}`}
              onClick={() => engineRef.current?.toggleCameraMode()}
              title="切换第三人称漫游 / 第一人称视角（快捷键 V）"
            >
              {cameraMode === "third_person" ? "第三人称 · V" : "第一人称 · V"}
            </button>
          )}
        </div>
      )}

      {/* Floating Overhead Companion Speech Bubble & Quick Actions */}
      {(avatarBubble || avatarReadingBook) &&
        avatarAnchor?.visible &&
        cameraMode === "third_person" &&
        !heldBook &&
        !spreadBook && (
          <div
            className={`bookshop-avatar-bubble ${avatarReadingBook || (avatarBubbleCanChat && !companionChatOpen) ? "has-action" : ""}`}
            style={{
              left: `${Math.round(avatarAnchor.x)}px`,
              top: `${Math.round(avatarAnchor.y)}px`,
            }}
            role="status"
            aria-live="polite"
          >
            {avatarBubble && <span>{avatarBubble}</span>}
            {(avatarReadingBook || (avatarBubbleCanChat && !companionChatOpen)) && (
              <div className="bookshop-avatar-bubble-actions">
                {avatarReadingBook && (
                  <button
                    type="button"
                    className="bookshop-avatar-take-btn"
                    onClick={() => engineRef.current?.takeAvatarReadingBook()}
                  >
                    📖 接过《{avatarReadingBook.title}》翻看
                  </button>
                )}
                {avatarBubbleCanChat && !companionChatOpen && (
                  <button
                    type="button"
                    className="bookshop-avatar-chat-btn"
                    onClick={() => {
                      setMenuOpen(false);
                      setReadingListOpen(false);
                      setAvatarBubbleCanChat(false);
                      setCompanionChatOpen(true);
                    }}
                  >
                    聊聊
                  </button>
                )}
              </div>
            )}
          </div>
        )}

      {/* Unified Top-Right Controls: Companion Chat + ★ LIST + ☰ (clears hanging lamp & bottom-right vinyl disc!) */}
      {!spreadBook && (
        <div className={`bookshop-topright ${heldBook ? "is-dimmed" : ""}`}>
          {avatarConfig.presetId !== "none" && (
            <button
              type="button"
              className={`bookshop-hud-btn is-companion ${companionChatOpen ? "is-active" : ""}`}
              onClick={() => {
                setMenuOpen(false);
                setReadingListOpen(false);
                setCompanionChatOpen((v) => !v);
              }}
              title={`和${activeCompanionName}聊书并让 TA 帮你拿书（快捷键 T）`}
            >
              <span
                className="bookshop-companion-dot"
                style={{ background: activeCompanionAccent }}
                aria-hidden="true"
              />
              <span>{companionChatOpen ? "收起对话" : `和${activeCompanionName}挑书 · T`}</span>
            </button>
          )}

          <button
            type="button"
            className={`bookshop-hud-btn ${readingListOpen ? "is-active" : ""}`}
            onClick={() => {
              setReadingListOpen((v) => !v);
              setMenuOpen(false);
              setCompanionChatOpen(false);
            }}
          >
            ★ 书单{readingListBooks.length > 0 ? ` (${readingListBooks.length})` : ""}
          </button>

          <button
            type="button"
            className={`bookshop-hud-btn is-icon ${menuOpen ? "is-active" : ""}`}
            onClick={() => {
              setMenuOpen((v) => !v);
              setReadingListOpen(false);
              setCompanionChatOpen(false);
            }}
            aria-label="书店菜单与找书"
            title="找书 / 书店菜单"
          >
            ☰
          </button>
        </div>
      )}

      {/* Sleek Dark Translucent READING LIST Panel (matching 3d-bookshop's exact dark card aesthetic!) */}
      {readingListOpen && !spreadBook && (
        <aside className="bookshop-panel" aria-label="想读书单">
          <div className="bookshop-panel-head">
            <span>READING LIST · 想读书单</span>
            <button
              type="button"
              className="bookshop-panel-close"
              onClick={() => setReadingListOpen(false)}
              aria-label="关闭书单"
            >
              <IconClose size={13} />
            </button>
          </div>
          {readingListBooks.length === 0 ? (
            <p className="bookshop-panel-empty">
              在书架上拿起喜欢的书，点击「加入书单」即可留在这里。
            </p>
          ) : (
            <div className="bookshop-panel-list">
              {readingListBooks.map((b) => (
                <div key={b.id} className="bookshop-list-item">
                  <div className="bookshop-list-info">
                    <strong>{b.title}</strong>
                    <span>{b.author || b.publisher}</span>
                  </div>
                  <div className="bookshop-list-btns">
                    <button
                      type="button"
                      className="bookshop-mini-btn"
                      onClick={() => {
                        setReadingListOpen(false);
                        engineRef.current?.focusBookById(b.id, true);
                      }}
                    >
                      拿起
                    </button>
                    <button
                      type="button"
                      className="bookshop-mini-btn"
                      onClick={() => {
                        setReadingListOpen(false);
                        if (b.file) void executeOpenBook(b);
                        else if (b.zlibBook) void handleDownloadAndReadLiveBook(b);
                        else onSearchInDiscover(b.title);
                      }}
                    >
                      {b.file ? "阅读" : "获取"}
                    </button>
                    <button
                      type="button"
                      className="bookshop-mini-btn is-danger"
                      onClick={() => toggleReadingList(b)}
                    >
                      移除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      {/* Sleek Dark Translucent ☰ Menu (Search + Import + Local Files + Reset + Sound) */}
      {menuOpen && !spreadBook && (
        <aside className="bookshop-panel" aria-label="书店菜单">
          <div className="bookshop-panel-head">
            <span>BOOKSHOP · 馆内导航</span>
            <button
              type="button"
              className="bookshop-panel-close"
              onClick={() => setMenuOpen(false)}
              aria-label="关闭菜单"
            >
              <IconClose size={13} />
            </button>
          </div>

          <div className="bookshop-menu-search">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`在 ${allLibraryBooks.length} 本藏书中找书…`}
              aria-label="在书店中找书"
            />
          </div>

          {query.trim() && (
            <div className="bookshop-panel-list is-compact">
              {searchMatches.length === 0 ? (
                <div className="bookshop-list-item">
                  <span className="bookshop-panel-empty">店里未找到《{query.trim()}》</span>
                  <button
                    type="button"
                    className="bookshop-mini-btn"
                    onClick={() => {
                      setMenuOpen(false);
                      onSearchInDiscover(query.trim());
                    }}
                  >
                    搜书
                  </button>
                </div>
              ) : (
                searchMatches.map((b) => (
                  <div key={b.id} className="bookshop-list-item">
                    <div className="bookshop-list-info">
                      <strong>{b.title}</strong>
                      <span>{b.author || b.format}</span>
                    </div>
                    <button
                      type="button"
                      className="bookshop-mini-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        engineRef.current?.focusBookById(b.id, true);
                      }}
                    >
                      飞去拿起
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="bookshop-menu-rows">
            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => {
                setMenuOpen(false);
                engineRef.current?.resetCamera();
              }}
            >
              <span>回到书店入口</span>
              <em>RESET</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              disabled={liveRefreshing}
              onClick={() => void fetchLiveFeeds(true)}
            >
              <span>{liveRefreshing ? "正在更新书架选书…" : "刷新书店实时推荐书"}</span>
              <em>FEED</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => setFoleyMuted((m) => !m)}
            >
              <span>翻书与拿取音效</span>
              <em>{foleyMuted ? "OFF" : "ON"}</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => void handleQuickImport()}
            >
              <span>导入本地 EPUB / PDF</span>
              <em>BYOB</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => switchViewMode("list")}
            >
              <span>切换本地文件清单 ({files.length})</span>
              <em>LIST</em>
            </button>
          </div>
        </aside>
      )}

      {/* Clean Bottom Hover / Door Proximity Pill */}
      {hoverInfo && !heldBook && !spreadBook ? (
        <div className="bookshop-interact-hint" role="status" aria-live="polite">
          <span>点击拿起 · {hoverInfo.book.title}</span>
        </div>
      ) : hotspotHover && !heldBook && !spreadBook ? (
        <div className="bookshop-interact-hint" role="status" aria-live="polite">
          <span>
            {hotspotHover.kind === "northDoor"
              ? "点击大门 · 返回点点书房"
              : `点击和 ${activeCompanionName} 聊聊`}
          </span>
        </div>
      ) : nearNorthDoor && !heldBook && !spreadBook && onReturnToStudyRoom ? (
        <button
          type="button"
          className="bookshop-door-prompt"
          onClick={onReturnToStudyRoom}
        >
          <kbd>E</kbd>
          <span>返回点点书房</span>
        </button>
      ) : showWalkHint && !heldBook && !spreadBook ? (
        <div className="bookshop-walk-hint" aria-hidden="true">
          {cameraMode === "third_person"
            ? "WASD / 点击漫游 · 拖拽环顾 · V 切视角 · T 聊天"
            : "WASD 漫步 · 拖拽环顾 · V 切视角 · 点击拿书"}
        </div>
      ) : null}

      {/* Isolated Living Companion Chat HUD (Library Catalog Aware + Fetch-Book Handoff) */}
      <CompanionChatHud
        open={companionChatOpen && !spreadBook && avatarConfig.presetId !== "none"}
        sceneMode="library"
        avatarName={activeCompanionName}
        accentColor={activeCompanionAccent}
        persona={companionHistory?.persona ?? null}
        messages={companionHistory?.messages ?? []}
        memories={companionHistory?.memories ?? []}
        hasModelConfigured={companionHistory?.hasModelConfigured ?? true}
        modelOverride={companionModelOverride}
        streaming={companionStreaming}
        streamingText={companionStreamText}
        activeTool={companionActiveTool}
        quietMode={quietMode}
        onClose={() => setCompanionChatOpen(false)}
        onSend={handleSendCompanionMessage}
        onAbort={() => void window.diandian?.companion?.abort()}
        onClearHistory={() => {
          void window.diandian?.companion?.clearHistory(activeCompanionAvatarId).then(() => {
            setCompanionHistory((prev) => (prev ? { ...prev, messages: [] } : prev));
          });
        }}
        onDeleteMemory={(id) => {
          void window.diandian?.companion?.deleteMemory(id).then(() => {
            setCompanionHistory((prev) =>
              prev ? { ...prev, memories: prev.memories.filter((m) => m.id !== id) } : prev,
            );
          });
        }}
        onSaveModelOverride={handleSaveCompanionModelOverride}
        onToggleQuietMode={() => {
          const nextQuiet = !quietMode;
          setQuietMode(nextQuiet);
          if (nextQuiet) {
            engineRef.current?.stopAvatarWalk();
            engineRef.current?.setAvatarExpression("relaxed", 3.5);
            showAvatarBubble("好呀，我安安静静待在这边陪你～", 2800);
          } else {
            engineRef.current?.setAvatarExpression("happy", 3.5);
            showAvatarBubble("好咧，我去书架那边转转看看新书～", 2800);
            window.setTimeout(() => {
              engineRef.current?.strollAvatarToRandomShelf();
            }, 120);
          }
        }}
        onOpenCabinet={() => undefined}
        onOpenBoardGame={() => undefined}
        onLaunchArcadeApp={() => undefined}
        onGuideToLibraryBook={(bookId, bookTitle) =>
          handleGuideToBook(bookId || bookTitle, `找到《${bookTitle}》啦，已经帮你拿在手里了～`)
        }
      />

      {/* Holding Book Top & Bottom Minimalist Controls */}
      {heldBook && !openingAnim && !spreadBook && (
        <>
          <div className="bookshop-rotate-hint" aria-hidden="true">
            CLICK TO READ GUIDE · 点击书本翻开 3D 导读 · 拖拽 360° 端详
          </div>

          <div className="bookshop-holding-ui" role="region" aria-label={`正在端详《${heldBook.title}》`}>
            {heldBook.file ? (
              <>
                <button
                  type="button"
                  className="bookshop-hold-btn is-accent"
                  onClick={() => triggerAnimatedOpen(heldBook)}
                >
                  翻开全本阅读
                </button>
                <button
                  type="button"
                  className="bookshop-hold-btn"
                  onClick={() => setSpreadBook(heldBook)}
                >
                  3D 导读
                </button>
              </>
            ) : heldBook.zlibBook ? (
              <>
                <button
                  type="button"
                  className="bookshop-hold-btn is-accent"
                  disabled={downloadingBookId === heldBook.id}
                  onClick={() => void handleDownloadAndReadLiveBook(heldBook)}
                >
                  {downloadingBookId === heldBook.id ? "下载中…" : "下载并阅读"}
                </button>
                <button
                  type="button"
                  className="bookshop-hold-btn"
                  onClick={() => setSpreadBook(heldBook)}
                >
                  翻开 3D 导读
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="bookshop-hold-btn is-accent"
                  onClick={() => setSpreadBook(heldBook)}
                >
                  翻开 3D 导读
                </button>
                <button
                  type="button"
                  className="bookshop-hold-btn"
                  onClick={() => {
                    const title = heldBook.title;
                    engineRef.current?.putBackBook(true);
                    onSearchInDiscover(title);
                  }}
                >
                  获取全本
                </button>
              </>
            )}

            <button
              type="button"
              className={`bookshop-hold-btn ${readingListIds.includes(heldBook.id) ? "is-saved" : ""}`}
              onClick={() => toggleReadingList(heldBook)}
            >
              {readingListIds.includes(heldBook.id) ? "★ 已在书单" : "☆ 加入书单"}
            </button>

            <button
              type="button"
              className="bookshop-hold-btn"
              onClick={() => engineRef.current?.putBackBook()}
            >
              放回书架
            </button>
          </div>
        </>
      )}

      {/* Interactive 3D Curved Page-Flip Guide Studio (threejs-book.vercel.app UI!) */}
      {spreadBook && (
        <LibrarySpreadReader
          book={spreadBook}
          initialNight={isNight}
          muted={foleyMuted}
          inReadingList={readingListIds.includes(spreadBook.id)}
          downloading={downloadingBookId === spreadBook.id}
          onToggleReadingList={toggleReadingList}
          onOpenFullBook={(book) => {
            engineRef.current?.putBackBook(true);
            void executeOpenBook(book);
          }}
          onSearchFullBook={(title) => {
            if (spreadBook.zlibBook) {
              setSpreadBook(null);
              void handleDownloadAndReadLiveBook(spreadBook);
            } else {
              setSpreadBook(null);
              engineRef.current?.putBackBook(true);
              onSearchInDiscover(title);
            }
          }}
          onClose={() => setSpreadBook(null)}
        />
      )}
    </div>
  );
};
