import { contextBridge, ipcRenderer } from "electron";
import type { ReaderTranslationInput, ReaderTranslationSettingsInput } from "../src/types/desktop";
import type { BookGuideRequest, DownloadCoverHint, ReaderAnnotationInput } from "../src/types/desktop";
import type {
  AgentEvent, AppMenuActionEvent, AppQuickActionEvent, BrowserStateSnapshot, CarouselDeckPayload, CompanionStreamEvent, ConceptVisualPayload,
  ConnectionsChangedEvent, DesktopBridgeApi, DockContextMenuItem, HighlightSortOrder, MonthlyPosterPayload, OmniboxSuggestionItem, PetQuickQuoteEvent, PetWindowState, ReadingCardPayload, StudyTvBounds, StudyTvStateSnapshot, WeReadQrEvent, WeReadSyncProgressEvent,
} from "../src/types/desktop";

const desktopApi = {
  account: {
    current: () => ipcRenderer.invoke("account:current"),
    canRemember: () => ipcRenderer.invoke("account:can-remember"),
    browser: (remember) => ipcRenderer.invoke("account:browser", remember),
    cancelBrowser: () => ipcRenderer.invoke("account:cancel-browser"),
    code: (email: string) => ipcRenderer.invoke("account:code", email),
    verify: (email: string, code: string, remember: boolean) => ipcRenderer.invoke("account:verify", email, code, remember),
    logout: () => ipcRenderer.invoke("account:logout"),
    onChange: (callback: () => void) => {
      const listener = () => callback();
      ipcRenderer.on("account:changed", listener);
      return () => { ipcRenderer.removeListener("account:changed", listener); };
    },
  },
  official: {
    wallet: (accountId, cursor) => ipcRenderer.invoke("official:wallet", accountId, cursor),
    redeem: (accountId, code) => ipcRenderer.invoke("official:redeem", accountId, code),
    models: (accountId) => ipcRenderer.invoke("official:models", accountId),
    run: (accountId, runId) => ipcRenderer.invoke("official:run", accountId, runId),
    ask: (input) => ipcRenderer.invoke("official:ask", input),
    stop: (turn) => ipcRenderer.invoke("official:stop", turn),
    onDelta: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, value: { clientTurnId: string; text: string }) => callback(value);
      ipcRenderer.on("official:delta", listener);
      return () => { ipcRenderer.removeListener("official:delta", listener); };
    },
  },
  app: {
    info: () => ipcRenderer.invoke("app:info"),
    setTheme: (theme: "light" | "dark") => ipcRenderer.invoke("app:set-theme", theme),
    capturePane: (input: {
      kind: "window" | "browser" | "browser-bottom";
      rect: { x: number; y: number; width: number; height: number };
      toolbarHeight?: number;
    }) => ipcRenderer.invoke("app:capture-pane", input),
    getLocalWeather: (input?: { city?: string; forceRefresh?: boolean }) =>
      ipcRenderer.invoke("app:get-local-weather", input),
    showDockMenu: (input) => ipcRenderer.invoke("app:show-dock-menu", input),
    onThemeChanged: (callback: (payload: { theme: "light" | "dark" }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { theme: "light" | "dark" }) => callback(payload);
      ipcRenderer.on("app:theme-changed", listener);
      return () => {
        ipcRenderer.removeListener("app:theme-changed", listener);
      };
    },
    onQuickAction: (callback: (payload: AppQuickActionEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AppQuickActionEvent) => callback(payload);
      ipcRenderer.on("app:quick-action", listener);
      return () => {
        ipcRenderer.removeListener("app:quick-action", listener);
      };
    },
    onMenuAction: (callback: (payload: AppMenuActionEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AppMenuActionEvent) => callback(payload);
      ipcRenderer.on("app:menu-action", listener);
      // Deliver a command chosen while this window was still opening or loading.
      void ipcRenderer.invoke("app:take-menu-action").then((payload) => {
        if (payload) callback(payload);
      }).catch(() => undefined);
      return () => {
        ipcRenderer.removeListener("app:menu-action", listener);
      };
    },
  },
  roomMarket: {
    catalog: () => ipcRenderer.invoke("rooms:catalog"),
    onDisabled: callback => {
      const listener = (_event: Electron.IpcRendererEvent, disabled: import("../src/types/desktop/roomMarket").DisabledRoom[]) => callback(disabled);
      ipcRenderer.on("rooms:disabled", listener);
      return () => ipcRenderer.removeListener("rooms:disabled", listener);
    },
    preview: (id, light) => ipcRenderer.invoke("rooms:preview", id, light),
    downloads: () => ipcRenderer.invoke("rooms:downloads"),
    install: (id, version) => ipcRenderer.invoke("rooms:install", id, version),
    cancel: id => ipcRenderer.invoke("rooms:cancel", id),
    load: id => ipcRenderer.invoke("rooms:load", id),
    rollback: id => ipcRenderer.invoke("rooms:rollback", id),
    remove: id => ipcRenderer.invoke("rooms:remove", id),
    submit: input => ipcRenderer.invoke("rooms:submit", input),
    submissions: () => ipcRenderer.invoke("rooms:submissions"),
    withdraw: (account, id) => ipcRenderer.invoke("rooms:withdraw", account, id),
    unlist: (account, id) => ipcRenderer.invoke("rooms:unlist", account, id),
  },
  settings: {
    getModel: () => ipcRenderer.invoke("settings:get-model"),
    listModels: () => ipcRenderer.invoke("settings:list-models"),
    saveModel: (input: {
      provider: "deepseek" | "openai-compatible";
      model: string;
      baseUrl: string;
      apiKey?: string;
      clearApiKey?: boolean;
      allowPlaintextKey?: boolean;
    }) => ipcRenderer.invoke("settings:save-model", input),
    testModel: (input: {
      baseUrl: string;
      model: string;
      apiKey?: string;
      useSavedKey?: boolean;
    }) => ipcRenderer.invoke("settings:test-model", input),
    openKeyPortal: (presetId: string) => ipcRenderer.invoke("settings:open-key-portal", presetId),
  },
  safety: {
    getMode: () => ipcRenderer.invoke("safety:get-mode"),
    setMode: (mode: "plan" | "confirm" | "auto") => ipcRenderer.invoke("safety:set-mode", mode),
  },
  twin: {
    get: () => ipcRenderer.invoke("twin:get"),
    save: (input: { profileMd?: string; styleMd?: string }) => ipcRenderer.invoke("twin:save", input),
    distillDiff: (draftId: string) => ipcRenderer.invoke("twin:distill-diff", { draftId }),
    acceptStyleRules: (rules: string[]) => ipcRenderer.invoke("twin:accept-style-rules", rules),
  },
  browser: {
    getState: () => ipcRenderer.invoke("browser:get-state"),
    openUrl: (url?: string, newTab?: boolean) => ipcRenderer.invoke("browser:open-url", { url, newTab }),
    navigate: (action: "back" | "forward" | "reload" | "stop" | "home" | "weread") =>
      ipcRenderer.invoke("browser:navigate", action),
    selectTab: (tabId: string) => ipcRenderer.invoke("browser:select-tab", tabId),
    closeTab: (tabId: string) => ipcRenderer.invoke("browser:close-tab", tabId),
    addAccount: (label: string) => ipcRenderer.invoke("browser:add-account", label),
    switchAccount: (accountId: string) => ipcRenderer.invoke("browser:switch-account", accountId),
    readPage: (maxChars?: number) => ipcRenderer.invoke("browser:read-page", { maxChars }),
    setBounds: (rect: { x: number; y: number; width: number; height: number }) =>
      ipcRenderer.send("browser:set-bounds", rect),
    setVisible: (visible: boolean) => ipcRenderer.invoke("browser:set-visible", visible),
    setSuppressed: (suppressed: boolean) => ipcRenderer.send("browser:set-suppressed", suppressed),
    showMoreMenu: (pos: { x: number; y: number }) => ipcRenderer.invoke("browser:show-more-menu", pos),
    pickSearchEngine: (input: { x: number; y: number; currentId: string }) =>
      ipcRenderer.invoke("browser:pick-search-engine", input),
    setSearchEngine: (engineId: string) => ipcRenderer.invoke("browser:set-search-engine", engineId),
    getSuggestions: (input: { query: string; engineId?: string }) =>
      ipcRenderer.invoke("browser:get-suggestions", input),
    showOmniboxSuggestions: (input: {
      x: number;
      y: number;
      width: number;
      query: string;
      items: OmniboxSuggestionItem[];
      activeIndex: number;
    }) => ipcRenderer.invoke("browser:show-omnibox-suggestions", input),
    hideOmniboxSuggestions: () => ipcRenderer.invoke("browser:hide-omnibox-suggestions"),
    pickCookieFile: () => ipcRenderer.invoke("browser:pick-cookie-file"),
    parseCookieText: (rawText: string) => ipcRenderer.invoke("browser:parse-cookie-text", rawText),
    applyCookieImport: (input: { importToken: string; selectedDomains: string[] }) =>
      ipcRenderer.invoke("browser:apply-cookie-import", input),
    discardCookieImport: (importToken: string) =>
      ipcRenderer.invoke("browser:discard-cookie-import", importToken),
    listLocalBrowsers: () => ipcRenderer.invoke("browser:list-local-browsers"),
    inspectLocalBrowser: (profileId: string) =>
      ipcRenderer.invoke("browser:inspect-local-browser", profileId),
    importLocalBrowser: (input: { profileId: string; groups: string[] }) =>
      ipcRenderer.invoke("browser:import-local-browser", input),
    onStateChanged: (callback: (snapshot: BrowserStateSnapshot) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, snapshot: BrowserStateSnapshot) => callback(snapshot);
      ipcRenderer.on("browser:state", listener);
      return () => {
        ipcRenderer.removeListener("browser:state", listener);
      };
    },
  },
  browserMenu: {
    getData: () => ipcRenderer.invoke("browser-menu:get-data"),
    zoom: (action: "in" | "out" | "reset") => ipcRenderer.invoke("browser-menu:zoom", action),
    runAction: (action: "copy-url" | "open-external" | "import-cookie" | "open-downloads" | "open-settings") =>
      ipcRenderer.invoke("browser-menu:action", action),
    selectEngine: (engineId: string) => ipcRenderer.invoke("browser-menu:select-engine", engineId),
    pickSuggestion: (url: string) => ipcRenderer.invoke("browser-menu:pick-suggestion", url),
    pickDockAction: (actionId: string) => ipcRenderer.invoke("browser-menu:pick-dock-action", actionId),
    close: () => ipcRenderer.invoke("browser-menu:close"),
    onData: (
      callback: (data: {
        mode?: "more" | "search-engine" | "omnibox-suggest" | "dock-context";
        openSeq?: number;
        url?: string;
        zoomPercent?: number;
        currentEngineId?: string;
        query?: string;
        items?: OmniboxSuggestionItem[];
        dockItems?: DockContextMenuItem[];
        caretOffsetX?: number;
        activeIndex?: number;
        theme?: "light" | "dark";
      }) => void,
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        data: {
          mode?: "more" | "search-engine" | "omnibox-suggest" | "dock-context";
          openSeq?: number;
          url?: string;
          zoomPercent?: number;
          currentEngineId?: string;
          query?: string;
          items?: OmniboxSuggestionItem[];
          dockItems?: DockContextMenuItem[];
          caretOffsetX?: number;
          activeIndex?: number;
          theme?: "light" | "dark";
        },
      ) => callback(data);
      ipcRenderer.on("browser-menu:data", listener);
      return () => {
        ipcRenderer.removeListener("browser-menu:data", listener);
      };
    },
    onMainAction: (
      callback: (action: {
        kind: "import-cookie" | "open-settings" | "notified" | "suggestion-picked";
        message?: string;
      }) => void,
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        action: {
          kind: "import-cookie" | "open-settings" | "notified" | "suggestion-picked";
          message?: string;
        },
      ) => callback(action);
      ipcRenderer.on("browser-menu:main-action", listener);
      return () => {
        ipcRenderer.removeListener("browser-menu:main-action", listener);
      };
    },
  },
  agent: {
    send: (prompt: string, opts?: boolean | { newSession?: boolean; sessionId?: string | null }) =>
      ipcRenderer.invoke(
        "agent:send",
        typeof opts === "boolean"
          ? { prompt, newSession: opts }
          : {
              prompt,
              newSession: opts?.newSession === true,
              sessionId: opts?.sessionId ?? null,
            },
      ),
    stop: () => ipcRenderer.invoke("agent:stop"),
    reset: () => ipcRenderer.invoke("agent:reset"),
    selectSession: (harnessSessionId: string | null) =>
      ipcRenderer.invoke("agent:select-session", harnessSessionId),
    listSessions: (limit?: number) => ipcRenderer.invoke("agent:list-sessions", limit),
    getSession: (id: string) => ipcRenderer.invoke("agent:get-session", id),
    saveSession: (input: Record<string, unknown>) => ipcRenderer.invoke("agent:save-session", input),
    deleteSession: (id: string) => ipcRenderer.invoke("agent:delete-session", id),
    onEvent: (callback: (event: AgentEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AgentEvent) => callback(payload);
      ipcRenderer.on("agent:event", listener);
      return () => {
        ipcRenderer.removeListener("agent:event", listener);
      };
    },
  },
  reader: {
    open: (filePath: string) => ipcRenderer.invoke("reader:open", filePath),
    getTranslationSettings: () => ipcRenderer.invoke("reader:get-translation-settings"),
    saveTranslationSettings: (input: ReaderTranslationSettingsInput) => ipcRenderer.invoke("reader:save-translation-settings", input),
    openDeepLPortal: () => ipcRenderer.invoke("reader:open-deepl-portal"),
    translate: (input: ReaderTranslationInput) => ipcRenderer.invoke("reader:translate", input),
    readCachedTranslations: (input: Omit<ReaderTranslationInput, "requestId">) => ipcRenderer.invoke("reader:cached-translations", input),
    cancelTranslation: (requestId: string) => ipcRenderer.invoke("reader:cancel-translation", requestId),
    saveLocation: (documentId: string, cfi: string) => ipcRenderer.invoke("reader:save-location", documentId, cfi),
    addAnnotation: (input: ReaderAnnotationInput) => ipcRenderer.invoke("reader:add-annotation", input),
    removeAnnotation: (documentId: string, highlightId: string) =>
      ipcRenderer.invoke("reader:remove-annotation", documentId, highlightId),
    resolveHighlight: (id: string) => ipcRenderer.invoke("reader:resolve-highlight", id),
  },
  library: {
    listBooks: (query?: string) => ipcRenderer.invoke("library:list-books", query),
    getBook: (id: string) => ipcRenderer.invoke("library:get-book", id),
    createBook: (input: Record<string, unknown>) => ipcRenderer.invoke("library:create-book", input),
    updateBook: (input: Record<string, unknown>) => ipcRenderer.invoke("library:update-book", input),
    deleteBook: (id: string) => ipcRenderer.invoke("library:delete-book", id),
    listHighlights: (bookId: string, query?: string, sort?: HighlightSortOrder) =>
      ipcRenderer.invoke("library:list-highlights", { bookId, query, sort }),
    searchHighlights: (query: string, limit?: number) =>
      ipcRenderer.invoke("library:search-highlights", { query, limit }),
    addHighlight: (input: Record<string, unknown>) => ipcRenderer.invoke("library:add-highlight", input),
    updateHighlightNote: (id: string, note: string) =>
      ipcRenderer.invoke("library:update-highlight-note", { id, note }),
    deleteHighlight: (id: string) => ipcRenderer.invoke("library:delete-highlight", id),
    importNotesText: (input: Record<string, unknown>) => ipcRenderer.invoke("library:import-notes-text", input),
    importNotesFile: (input?: Record<string, unknown>) => ipcRenderer.invoke("library:import-notes-file", input),
    captureFromBrowser: (input?: Record<string, unknown>) =>
      ipcRenderer.invoke("library:capture-from-browser", input),
    lookupMetadata: (query: string, bookId?: string) => ipcRenderer.invoke("library:lookup-metadata", query, bookId),
    applyMetadata: (bookId: string, lookupId: string, index: number) =>
      ipcRenderer.invoke("library:apply-metadata", bookId, lookupId, index),
    getBookCover: (bookId: string) => ipcRenderer.invoke("library:get-book-cover", bookId),
    getCoverByUrl: (coverUrl: string) => ipcRenderer.invoke("library:get-cover-by-url", coverUrl),
    getWeReadShelf: () => ipcRenderer.invoke("library:weread-get-shelf"),
    syncWeReadShelf: () => ipcRenderer.invoke("library:weread-sync-shelf"),
    openWeReadBookInBrowser: (wereadBookId: string) =>
      ipcRenderer.invoke("library:open-weread-book-in-browser", wereadBookId),
    listWeReadNotebooks: () => ipcRenderer.invoke("library:weread-list-notebooks"),
    syncWeReadBooks: (books: unknown[], options?: { autoExportObsidian?: boolean }) =>
      ipcRenderer.invoke("library:weread-sync-books", options ? { books, ...options } : books),
    onWeReadSyncProgress: (callback: (payload: WeReadSyncProgressEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: WeReadSyncProgressEvent) => callback(payload);
      ipcRenderer.on("library:weread-sync-progress", listener);
      return () => {
        ipcRenderer.removeListener("library:weread-sync-progress", listener);
      };
    },
    openHighlightInBrowser: (highlightId: string) =>
      ipcRenderer.invoke("library:open-highlight-in-browser", highlightId),
    openBookInBrowser: (bookId: string) =>
      ipcRenderer.invoke("library:open-book-in-browser", bookId),
    randomRecall: (excludeId?: string) => ipcRenderer.invoke("library:random-recall", excludeId),
    readingStats: (monthKey?: string) => ipcRenderer.invoke("library:reading-stats", monthKey),
    findRelatedHighlights: (text: string, limit?: number) =>
      ipcRenderer.invoke("library:find-related-highlights", { text, limit }),
    getBookGuide: (input: BookGuideRequest) => ipcRenderer.invoke("library:get-book-guide", input),
  },
  notebooks: {
    list: () => ipcRenderer.invoke("notebooks:list"),
    create: (input: { name: string; icon?: string; description?: string }) =>
      ipcRenderer.invoke("notebooks:create", input),
    delete: (id: string) => ipcRenderer.invoke("notebooks:delete", id),
    addItem: (input: { notebookId: string; itemKind: string; itemRef: string; title: string; meta?: string }) =>
      ipcRenderer.invoke("notebooks:add-item", input),
    removeItem: (notebookId: string, itemId: string) =>
      ipcRenderer.invoke("notebooks:remove-item", { notebookId, itemId }),
  },
  drafts: {
    list: (bookId?: string) => ipcRenderer.invoke("drafts:list", bookId),
    get: (id: string) => ipcRenderer.invoke("drafts:get", id),
    create: (input: Record<string, unknown>) => ipcRenderer.invoke("drafts:create", input),
    appendRevision: (input: Record<string, unknown>) => ipcRenderer.invoke("drafts:append-revision", input),
    delete: (id: string) => ipcRenderer.invoke("drafts:delete", id),
  },
  cards: {
    templates: () => ipcRenderer.invoke("cards:templates"),
    previewHtml: (payload: ReadingCardPayload) => ipcRenderer.invoke("cards:preview-html", payload),
    bakeCopyPng: (payload: ReadingCardPayload) => ipcRenderer.invoke("cards:bake-copy-png", payload),
    bakeSavePng: (payload: ReadingCardPayload) => ipcRenderer.invoke("cards:bake-save-png", payload),
    splitCarousel: (input: Record<string, unknown>) => ipcRenderer.invoke("cards:split-carousel", input),
    bakeCopyCarouselSlide: (input: Record<string, unknown>) =>
      ipcRenderer.invoke("cards:bake-copy-carousel-slide", input),
    bakeExportCarouselFolder: (deck: CarouselDeckPayload) =>
      ipcRenderer.invoke("cards:bake-export-carousel-folder", deck),
    bakeCopyPoster: (payload: MonthlyPosterPayload) => ipcRenderer.invoke("cards:bake-copy-poster", payload),
    bakeSavePoster: (payload: MonthlyPosterPayload) => ipcRenderer.invoke("cards:bake-save-poster", payload),
    extractConcept: (input: { title: string; content: string; bookId?: string; bookTitle?: string }) =>
      ipcRenderer.invoke("cards:extract-concept", input),
    previewConceptHtml: (payload: ConceptVisualPayload) =>
      ipcRenderer.invoke("cards:preview-concept-html", payload),
    bakeCopyConcept: (payload: ConceptVisualPayload) => ipcRenderer.invoke("cards:bake-copy-concept", payload),
    bakeSaveConcept: (payload: ConceptVisualPayload) => ipcRenderer.invoke("cards:bake-save-concept", payload),
  },
  obsidian: {
    getVault: () => ipcRenderer.invoke("obsidian:get-vault"),
    listVaults: () => ipcRenderer.invoke("obsidian:list-vaults"),
    setVault: (vaultPath: string) => ipcRenderer.invoke("obsidian:set-vault", vaultPath),
    pickVault: () => ipcRenderer.invoke("obsidian:pick-vault"),
    getConfig: () => ipcRenderer.invoke("obsidian:get-config"),
    saveConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke("obsidian:save-config", patch),
    exportBook: (bookId: string) => ipcRenderer.invoke("obsidian:export-book", bookId),
    exportAllBooks: (input?: { bookIds?: string[]; includeEmpty?: boolean }) =>
      ipcRenderer.invoke("obsidian:export-all-books", input),
    exportBookshelf: () => ipcRenderer.invoke("obsidian:export-bookshelf"),
    exportDraft: (draftId: string) => ipcRenderer.invoke("obsidian:export-draft", draftId),
    openDeepLink: (deepLink: string) => ipcRenderer.invoke("obsidian:open-deep-link", deepLink),
  },
  router: {
    status: () => ipcRenderer.invoke("router:status"),
    connections: () => ipcRenderer.invoke("router:connections"),
    setDomain: (domain: string) => ipcRenderer.invoke("router:set-domain", domain),
    doctor: () => ipcRenderer.invoke("router:doctor"),
    openZlibLogin: (domain?: string) => ipcRenderer.invoke("router:open-zlib-login", domain),
    syncZlibFromBrowser: (preferredDomain?: string) =>
      ipcRenderer.invoke("router:sync-zlib-from-browser", preferredDomain),
    loginZlibCookieFile: (domain?: string) => ipcRenderer.invoke("router:login-zlib-cookie-file", domain),
    logoutZlib: () => ipcRenderer.invoke("router:logout-zlib"),
    startWeReadQr: () => ipcRenderer.invoke("router:start-weread-qr"),
    cancelWeReadQr: () => ipcRenderer.invoke("router:cancel-weread-qr"),
    logoutWeRead: () => ipcRenderer.invoke("router:logout-weread"),
    onWeReadQrEvent: (callback: (event: WeReadQrEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: WeReadQrEvent) => callback(payload);
      ipcRenderer.on("router:weread-qr", listener);
      return () => {
        ipcRenderer.removeListener("router:weread-qr", listener);
      };
    },
    onConnectionsChanged: (callback: (event: ConnectionsChangedEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ConnectionsChangedEvent) => callback(payload);
      ipcRenderer.on("router:connections-changed", listener);
      return () => {
        ipcRenderer.removeListener("router:connections-changed", listener);
      };
    },
    openKindleConfig: () => ipcRenderer.invoke("router:open-kindle-config"),
    getKindleConfig: () => ipcRenderer.invoke("router:get-kindle-config"),
    saveKindleConfig: (input: Record<string, unknown>) =>
      ipcRenderer.invoke("router:save-kindle-config", input),
    testKindleConfig: (input: Record<string, unknown>) =>
      ipcRenderer.invoke("router:test-kindle-config", input),
    search: (input: { query: string; format?: string; limit?: number; page?: number; order?: string }) =>
      ipcRenderer.invoke("router:search", input),
    recommended: (forceRefresh?: boolean) => ipcRenderer.invoke("router:recommended", { forceRefresh }),
    mostPopular: (forceRefresh?: boolean) => ipcRenderer.invoke("router:most-popular", { forceRefresh }),
    favorites: (forceRefresh?: boolean) => ipcRenderer.invoke("router:favorites", { forceRefresh }),
    history: (forceRefresh?: boolean) => ipcRenderer.invoke("router:history", { forceRefresh }),
    downloadHistoryPage: (page: number, forceRefresh?: boolean) =>
      ipcRenderer.invoke("router:download-history-page", { page, forceRefresh }),
    downloadHistoryBook: (bookRef: string, hint?: DownloadCoverHint) =>
      ipcRenderer.invoke("router:download-history-book", { bookRef, hint }),
    download: (bookRef: string, hint?: DownloadCoverHint) =>
      ipcRenderer.invoke("router:download", { bookRef, hint }),
    importLocalBooks: (mode: "files" | "directory") => ipcRenderer.invoke("router:import-local-books", mode),
    importBookText: (input: { title: string; text: string }) => ipcRenderer.invoke("router:import-book-text", input),
    listDownloadedBooks: () => ipcRenderer.invoke("router:list-downloaded-books"),
    getDownloadedBookCover: (filePath: string) => ipcRenderer.invoke("router:get-downloaded-book-cover", filePath),
    openDownloadedBook: (filePath: string) => ipcRenderer.invoke("router:open-downloaded-book", filePath),
    openDownloadDir: (filePath?: string) => ipcRenderer.invoke("router:open-download-dir", filePath),
    pickEbookFile: () => ipcRenderer.invoke("router:pick-ebook-file"),
    sendKindle: (filePath: string) => ipcRenderer.invoke("router:send-kindle", filePath),
    importWeRead: (filePath: string, options?: { fromLibrary?: boolean }) =>
      ipcRenderer.invoke("router:import-weread", filePath, options),
    readBookMeta: (filePath: string) => ipcRenderer.invoke("router:meta-read", filePath),
    fetchBookMetaMatches: (filePath: string, sources?: string[]) =>
      ipcRenderer.invoke("router:meta-fetch", { filePath, sources }),
    applyBookMeta: (input: Record<string, unknown>) => ipcRenderer.invoke("router:meta-apply", input),
  },
  pet: {
    getState: () => ipcRenderer.invoke("pet:get-state"),
    toggle: () => ipcRenderer.invoke("pet:toggle"),
    show: () => ipcRenderer.invoke("pet:show"),
    hide: () => ipcRenderer.invoke("pet:hide"),
    setExpanded: (expanded: boolean) => ipcRenderer.invoke("pet:set-expanded", expanded),
    setMode: (mode: "collapsed" | "nudge" | "expanded") => ipcRenderer.invoke("pet:set-mode", mode),
    claimDailyRecall: () => ipcRenderer.invoke("pet:claim-daily-recall"),
    muteRecallToday: () => ipcRenderer.invoke("pet:mute-recall-today"),
    sendToDraft: (payload: Record<string, unknown>) => ipcRenderer.invoke("pet:send-to-draft", payload),
    moveBy: (dx: number, dy: number) => ipcRenderer.send("pet:move-by", { dx, dy }),
    dragStart: (screenX: number, screenY: number) => ipcRenderer.send("pet:drag-start", { screenX, screenY }),
    dragMove: (screenX: number, screenY: number) => ipcRenderer.send("pet:drag-move", { screenX, screenY }),
    dragEnd: () => ipcRenderer.send("pet:drag-end"),
    focusMain: () => ipcRenderer.invoke("pet:focus-main"),
    onStateChanged: (callback: (state: PetWindowState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: PetWindowState) => callback(state);
      ipcRenderer.on("pet:state", listener);
      return () => {
        ipcRenderer.removeListener("pet:state", listener);
      };
    },
    onQuickQuote: (callback: (payload: PetQuickQuoteEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: PetQuickQuoteEvent) => callback(payload);
      ipcRenderer.on("pet:quick-quote", listener);
      return () => {
        ipcRenderer.removeListener("pet:quick-quote", listener);
      };
    },
  },
  music: {
    getLibrary: () => ipcRenderer.invoke("music:get-library"),
    importLocal: (mode: "files" | "directory") => ipcRenderer.invoke("music:import-local", mode),
    removeLocalTrack: (trackId: string) => ipcRenderer.invoke("music:remove-local-track", trackId),
    clearLocalTracks: () => ipcRenderer.invoke("music:clear-local-tracks"),
    getLocalLyrics: (trackId: string) => ipcRenderer.invoke("music:get-local-lyrics", trackId),
    startNeteaseQr: () => ipcRenderer.invoke("music:netease-qr-start"),
    pollNeteaseQr: (unikey: string) => ipcRenderer.invoke("music:netease-qr-poll", unikey),
    refreshNeteaseAccount: () => ipcRenderer.invoke("music:netease-refresh-account"),
    logoutNetease: () => ipcRenderer.invoke("music:netease-logout"),
    getNeteaseUserPlaylists: () => ipcRenderer.invoke("music:netease-user-playlists"),
    getNeteasePlaylistDetail: (input: { idOrUrl: string; pin?: boolean }) =>
      ipcRenderer.invoke("music:netease-playlist-detail", input),
    removePinnedNeteasePlaylist: (playlistId: string) =>
      ipcRenderer.invoke("music:netease-remove-pinned", playlistId),
    getNeteaseRecommendedSongs: () => ipcRenderer.invoke("music:netease-recommend"),
    searchNeteaseSongs: (query: string) => ipcRenderer.invoke("music:netease-search", query),
    getNeteaseSongUrl: (songId: number) => ipcRenderer.invoke("music:netease-song-url", songId),
    getNeteaseSongLyric: (songId: number) => ipcRenderer.invoke("music:netease-song-lyric", songId),
    resolveBilibiliInput: (input: { queryOrUrl: string; pin?: boolean }) =>
      ipcRenderer.invoke("music:bili-resolve", input),
    searchBilibili: (query: string) => ipcRenderer.invoke("music:bili-search", query),
    removePinnedBilibiliPlaylist: (playlistId: string) =>
      ipcRenderer.invoke("music:bili-remove-pinned", playlistId),
    getBilibiliAudioUrl: (input: { bvid: string; cid?: number }) =>
      ipcRenderer.invoke("music:bili-audio-url", input),
    getSpotifyPlaylistDetail: (input: { idOrUrl: string; pin?: boolean }) =>
      ipcRenderer.invoke("music:spotify-playlist-detail", input),
    removePinnedSpotifyPlaylist: (playlistId: string) =>
      ipcRenderer.invoke("music:spotify-remove-pinned", playlistId),
    getSpotifyDesktopStatus: () => ipcRenderer.invoke("music:spotify-desktop-status"),
    getSpotifyDesktopState: () => ipcRenderer.invoke("music:spotify-desktop-state"),
    playSpotifyDesktopTrack: (input: { trackUri: string; contextUri?: string }) =>
      ipcRenderer.invoke("music:spotify-desktop-play", input),
    controlSpotifyDesktop: (input: { action: string; value?: number }) =>
      ipcRenderer.invoke("music:spotify-desktop-control", input),
    openSpotifyExternal: (uriOrUrl: string) => ipcRenderer.invoke("music:spotify-open-external", uriOrUrl),
    syncFloatingState: (payload) => ipcRenderer.invoke("music:floating-sync", payload),
    getFloatingState: () => ipcRenderer.invoke("music:floating-get-state"),
    sendFloatingAction: (action) => ipcRenderer.invoke("music:floating-action", action),
    floatingDragStart: () => ipcRenderer.send("music:floating-drag-start"),
    floatingDragMove: () => ipcRenderer.send("music:floating-drag-move"),
    floatingDragEnd: () => ipcRenderer.send("music:floating-drag-end"),
    onFloatingState: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: Parameters<typeof callback>[0]) =>
        callback(payload);
      ipcRenderer.on("music:floating-state", listener);
      return () => {
        ipcRenderer.removeListener("music:floating-state", listener);
      };
    },
    onFloatingAction: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, action: Parameters<typeof callback>[0]) =>
        callback(action);
      ipcRenderer.on("music:floating-action", listener);
      return () => {
        ipcRenderer.removeListener("music:floating-action", listener);
      };
    },
  },
  flash: {
    listGames: () => ipcRenderer.invoke("flash:list-games"),
    getCuratedCatalog: () => ipcRenderer.invoke("flash:curated-catalog"),
    searchArchiveGames: (query: string) => ipcRenderer.invoke("flash:search-archive", query),
    installArchiveGame: (input: { identifier: string; title?: string }) =>
      ipcRenderer.invoke("flash:install-archive", input),
    importLocal: (mode: "files" | "directory") => ipcRenderer.invoke("flash:import-local", mode),
    importDroppedBuffer: (input: { fileName: string; bytes: Uint8Array }) =>
      ipcRenderer.invoke("flash:import-buffer", input),
    addRemoteUrl: (input: { url: string; title?: string; progressKey?: string }) =>
      ipcRenderer.invoke("flash:add-url", input),
    cancelDownload: () => ipcRenderer.invoke("flash:cancel-download"),
    togglePin: (gameId: string) => ipcRenderer.invoke("flash:toggle-pin", gameId),
    renameGame: (input: { gameId: string; title: string }) => ipcRenderer.invoke("flash:rename-game", input),
    markPlayed: (gameId: string) => ipcRenderer.invoke("flash:mark-played", gameId),
    removeGame: (gameId: string) => ipcRenderer.invoke("flash:remove-game", gameId),
    onDownloadProgress: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: Parameters<typeof callback>[0]) =>
        callback(payload);
      ipcRenderer.on("flash:download-progress", listener);
      return () => {
        ipcRenderer.removeListener("flash:download-progress", listener);
      };
    },
  },
  tv: {
    getState: () => ipcRenderer.invoke("tv:get-state"),
    openUrl: (url: string) => ipcRenderer.invoke("tv:open-url", url),
    setBounds: (bounds: StudyTvBounds) => ipcRenderer.send("tv:set-bounds", bounds),
    navigate: (action: "back" | "forward" | "reload" | "stop") => ipcRenderer.invoke("tv:navigate", action),
    setMuted: (muted: boolean) => ipcRenderer.invoke("tv:set-muted", muted),
    setBackgroundPlay: (enabled: boolean) => ipcRenderer.invoke("tv:set-background-play", enabled),
    powerOff: () => ipcRenderer.invoke("tv:power-off"),
    addChannel: (input: { name?: string; url: string; subtitle?: string }) =>
      ipcRenderer.invoke("tv:add-channel", input),
    removeChannel: (id: string) => ipcRenderer.invoke("tv:remove-channel", id),
    onStateChanged: (callback: (snapshot: StudyTvStateSnapshot) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, snapshot: StudyTvStateSnapshot) =>
        callback(snapshot);
      ipcRenderer.on("tv:state", listener);
      return () => {
        ipcRenderer.removeListener("tv:state", listener);
      };
    },
  },
  companion: {
    getHistory: (avatarId: string) => ipcRenderer.invoke("companion:get-history", avatarId),
    send: (input) => ipcRenderer.invoke("companion:send", input),
    abort: () => ipcRenderer.invoke("companion:abort"),
    clearHistory: (avatarId: string) => ipcRenderer.invoke("companion:clear-history", avatarId),
    listMemories: (avatarId: string) => ipcRenderer.invoke("companion:list-memories", avatarId),
    addMemory: (input) => ipcRenderer.invoke("companion:add-memory", input),
    deleteMemory: (id: string) => ipcRenderer.invoke("companion:delete-memory", id),
    listArcadeApps: () => ipcRenderer.invoke("companion:list-arcade-apps"),
    getArcadeApp: (id: string) => ipcRenderer.invoke("companion:get-arcade-app", id),
    saveArcadeApp: (input) => ipcRenderer.invoke("companion:save-arcade-app", input),
    deleteArcadeApp: (id: string) => ipcRenderer.invoke("companion:delete-arcade-app", id),
    toggleArcadePin: (input) => ipcRenderer.invoke("companion:toggle-arcade-pin", input),
    markArcadePlayed: (id: string) => ipcRenderer.invoke("companion:mark-arcade-played", id),
    repairArcadeApp: (input) => ipcRenderer.invoke("companion:repair-arcade-app", input),
    listGameStats: (avatarId: string) => ipcRenderer.invoke("companion:list-game-stats", avatarId),
    recordGameResult: (input) => ipcRenderer.invoke("companion:record-game-result", input),
    getModelOverride: () => ipcRenderer.invoke("companion:get-model-override"),
    saveModelOverride: (input) => ipcRenderer.invoke("companion:save-model-override", input),
    onEvent: (callback: (event: CompanionStreamEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: CompanionStreamEvent) =>
        callback(payload);
      ipcRenderer.on("companion:event", listener);
      return () => {
        ipcRenderer.removeListener("companion:event", listener);
      };
    },
  },
} satisfies DesktopBridgeApi;

contextBridge.exposeInMainWorld("diandian", desktopApi);
