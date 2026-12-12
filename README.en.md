<div align="center">
  <img src="build/icons/256x256.png" width="108" height="108" alt="diandianreading Logo" />
  <h1>diandianreading · 点点读书</h1>
  <p><strong>An open-source, local-first desktop studio for reading, AI co-reading, writing, and Obsidian publishing (macOS · Windows · Linux · MIT).</strong></p>
  <p>Bring book discovery, WeRead/Kindle routing, dual-engine bilingual EPUB reading, SQLite FTS5 cross-book AI synthesis, authentic STYLE.md writing, 3:4 book cards, and lossless Obsidian export onto one calm desk.</p>
  <p>
    <a href="https://diandianreading.com/en/">Website</a> ·
    <a href="https://diandianreading.com/en/download/">Download</a> ·
    <a href="https://diandianreading.com/en/guides/">Guides</a> ·
    <a href="https://diandianreading.com/en/tools/">Free Tools</a> ·
    <a href="https://diandianreading.com/en/compare/">Compare</a> ·
    <a href="https://diandianreading.com/en/ai-info/">AI Fact Sheet</a> ·
    <a href="./README.md">简体中文</a> ·
    <strong>English</strong> ·
    <a href="./SECURITY.md">Security</a>
  </p>
</div>

---

<p align="center">
  <img src="docs/media/hero_en.gif" width="900" alt="diandianreading: search, send to WeRead or Kindle, highlight, Xiaohongshu cards, export to Obsidian" />
</p>

## Why diandianreading?

For most serious readers, turning a book into lasting insight or published writing means juggling half a dozen disconnected tools: hunting down EPUBs, pushing files to WeRead or Kindle, pasting passages into a chat window, fighting generic AI-sounding prose, manually designing social cards, and copying notes over to Obsidian.

```mermaid
flowchart LR
  A["Discover & Route<br/>Z-Library · WeRead · Kindle"] --> B["Dual-Engine Co-Reading<br/>Native WebView + Bilingual EPUB"]
  B --> C["Capture & Collide<br/>SQLite FTS5 · Topic Notebooks · Pet"]
  C --> D["Authentic Writing Studio<br/>Immutable Revisions · Evolving STYLE.md"]
  D --> E["Visual & Vault Output<br/>3D Book Covers · Carousels · Obsidian"]
```

---

## Features

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/search_en.gif" width="420" alt="Search by title, author or ISBN" /><br />
      Search by title, author or ISBN
    </td>
    <td align="center" width="50%">
      <img src="docs/media/send_en.gif" width="420" alt="Send to WeRead or Kindle" /><br />
      Send to WeRead or Kindle
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/reader_en.gif" width="420" alt="Bilingual reading" /><br />
      Bilingual reading
    </td>
    <td align="center" width="50%">
      <img src="docs/media/notes_en.gif" width="420" alt="Highlights, notes, and Obsidian export" /><br />
      Highlights, notes, and Obsidian export
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/ask_en.gif" width="420" alt="AI reading companion" /><br />
      AI reading companion
    </td>
    <td align="center" width="50%">
      <img src="docs/media/studio_en.gif" width="420" alt="Xiaohongshu image studio" /><br />
      Xiaohongshu image studio
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/guard_en.gif" width="420" alt="Three permission tiers: read-only, confirm, fully automatic" /><br />
      Three permission tiers: read-only, confirm, fully automatic
    </td>
    <td align="center" width="50%">
      <img src="docs/media/pet_en.gif" width="320" alt="Desktop golden retriever" /><br />
      Desktop golden retriever
    </td>
  </tr>
</table>

### 1. Find and download books
- The book-source component ships with the installer; nothing else to install.
- Log in to Z-Library once in the built-in browser on the right and the session syncs automatically. Then search by title, author or ISBN, filter by format and sort order, browse your recommended, popular and saved lists, and see how many downloads you have left today.
- Open the Douban rating and reviews for any book in the right-hand browser with one click.

### 2. Send books to WeRead or Kindle
- Send downloaded EPUB / PDF / MOBI / AZW3 / TXT files to your WeRead shelf in one click. WeRead's web version has no upload API, so the first upload shows a QR code; scan it with WeChat and the book you were sending uploads right after.
- You can also email books to your Kindle. The app saves the SMTP authorization code on your device.

### 3. Two ways to read, with Chinese–English translation
- **Built-in browser on the right**: read WeRead's web version directly, with shortcuts to Douban, Xiaohongshu and the WeChat Official Accounts dashboard; each account keeps its cookies separate. Select text to save it as a note, ask 问点点 about it, or drop it into a draft.
- **Local EPUB reader**: read books without uploading them anywhere, with fonts, size, line spacing, one- or two-column pages, table of contents and footnotes. Translate paragraph by paragraph between Chinese and English (the source language is detected; DeepL or your configured model does the work, and translations are cached locally).
- **Reading comfort**: select text to highlight it (5 colors), add a note, copy, translate or ask 问点点; switch between day and night modes, 9 color themes (white paper, warm paper, Solarized, Nord and more) and paper textures at any time.

<p align="center"><img src="docs/screenshots/feature-3-reader-themes.jpg" width="780" alt="Reader: selection toolbar, day and night modes, 9 color themes and paper textures" /></p>

### 4. AI reading companion 问点点
- Reads the page you have open on the right; image-rendered pages such as WeRead's web reader are first read on your Mac with macOS's built-in text recognition.
- Searches your past highlights and thoughts to compare and explain ideas across books. Common requests are one click away, e.g. "compare with books I've read", "write a Xiaohongshu post in my voice", "add evidence to this draft and remove the AI tone".
- Put several books, web pages and drafts into one topic notebook and 问点点 uses the whole set as context.
- Three permission levels: read-only planning, confirm before acting, fully automatic.

### 5. From reading notes to Xiaohongshu and WeChat posts
- Send a single highlight to a draft, or let the AI read all of a book's highlights and thoughts and draft a review.
- The writing studio keeps the AI's original and every revision you make, ready to compare. When you save a revision it suggests writing habits drawn from your edits; the ones you accept go into `STYLE.md`, and the AI follows them from then on.
- When the piece is done, generate 3:4 Xiaohongshu images (1080×1440, four layouts, five color themes, real book covers matched automatically), or copy it as rich text with headings, quotes and lists and paste it into Xiaohongshu's long-post editor or the WeChat Official Accounts dashboard, both available in the right-hand browser. The library can also produce a monthly reading poster.

### 6. One-click Obsidian export for a personal reading knowledge base
- Highlights and thoughts live in a local SQLite database with Chinese and English full-text search. Sync WeRead shelves and highlights incrementally or import Kindle `My Clippings.txt` without duplicates.
- After choosing an Obsidian vault, export book notes, a Bookshelf Index, or drafts as Markdown in one click. Lossless managed-block merging (`<!-- diandian:start -->` … `<!-- diandian:end -->`) preserves your handwritten notes and wikilinks while `diandian_id` tracks renames and moves; unmanaged edits spawn a safe `.diandian-conflict.md` copy instead of silent overwrites.
- The desktop golden retriever brings back one old highlight a day, and `⌘⇧D` captures whatever sentence is on your clipboard.

### Workflow Guides & Comparison
- [Sync WeRead & Kindle Highlights to Obsidian Losslessly](https://diandianreading.com/en/guides/weread-to-obsidian/)
- [Find Ebooks and Send Them to WeRead or Kindle Without a CLI](https://diandianreading.com/en/guides/zlibrary-to-weread-kindle/)
- [Open-Source Local Bilingual EPUB Reader (DeepL / LLM Cached)](https://diandianreading.com/en/guides/bilingual-epub-reader/)
- [Turn Reading Highlights into Authentic Reviews & 3:4 Book Cards](https://diandianreading.com/en/guides/ai-reading-writing-xiaohongshu/)
- [DeepSeek Harness Plugins & Defense-in-Depth AI Security in Electron](https://diandianreading.com/en/guides/deepseek-harness-plugins/)
- [Compare diandianreading vs obsidian-weread-plugin, Readwise, Calibre, zlib CLI & Koodo Reader](https://diandianreading.com/en/compare/)
- [2026 Benchmark: Reading-to-Obsidian & Local-First AI Reading Tools](https://diandianreading.com/en/research/reading-to-obsidian-2026/)
- Free offline browser tools: [Kindle to Obsidian Converter](https://diandianreading.com/en/tools/kindle-to-obsidian/) · [WeRead Note Formatter](https://diandianreading.com/en/tools/weread-to-obsidian-formatter/) · [AI Cliché Checker & `STYLE.md` Generator](https://diandianreading.com/en/tools/ai-tone-checker/)

### 7. Built on DeepSeek Harness, compatible with Harness plugins
- The AI companion runs on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), with DeepSeek or any OpenAI-compatible model.
- diandianreading's own AI capabilities are native Harness plugins (five under `plugins/`). Third-party or your own Harness plugins load the same way: add them and register each with one line in `electron/agent/supervisor.ts`. The safety guard only blocks the tools on its list, so a new plugin's tools work out of the box. Under `pnpm dev`, editing a plugin only restarts the AI engine in the background.
- For safety, Harness's built-in shell, workflow, skill loading and plugin manager are turned off. Plugins that depend on them need those restrictions lifted in `electron/agent/overlay.ts` and `plugins/runtime-safety/tool-policy.json` first (see [SECURITY.md](./SECURITY.md) for why). If a new plugin has tools that write, add them to `planDenied` in `tool-policy.json` so read-only mode actually blocks them.

---

## Installation & Quick Start

### Option 1: Standalone Installer (Recommended)
Choose an installer on the [download page](https://diandianreading.com/#download) or in [GitHub Releases](https://github.com/Youhai020616/diandianreading/releases).

| System | Installation |
| --- | --- |
| macOS (Apple Silicon or Intel) | Check your chip in About This Mac, open the matching DMG and drag 点点读书 to Applications. |
| Windows x64 | Run the downloaded `.exe` installer. |
| Linux x64 | Mark the AppImage as executable in its file properties, then open it. |

The Mac app is not yet signed or notarized by Apple, so macOS blocks the first launch: try to open it once, then click **Open Anyway** in **System Settings → Privacy & Security**. Alternatively run `xattr -dr com.apple.quarantine "/Applications/点点读书.app"` in Terminal before opening it.
> Everything required at runtime—including the ebook router binary and an isolated Node.js runtime—is bundled inside the app. No Homebrew, Node.js, or terminal setup is required. Add your DeepSeek or OpenAI-compatible API key under **Model Settings** in the bottom-left corner to start co-reading.

### Option 2: Run from Source (Developers)
Prerequisites: **Node.js ≥ 24** and **pnpm**.

```bash
git clone https://github.com/Youhai020616/diandianreading.git
cd diandianreading
pnpm install

# Launch development mode (automatically fetches the pinned zlib binary into vendor/ on first run)
pnpm dev

# Start silently in the background without stealing window focus:
DIANDIAN_START_HIDDEN=1 pnpm dev
```

`pnpm dev` hot-reloads every layer without pulling the window to the foreground:

| Changed Files | Reload Behavior |
| :--- | :--- |
| `src/**` (React UI & CSS) | Instant Vite HMR in place |
| `plugins/**`, `electron/agent/sdkBridge.mjs` | Restarts only the background AI Harness child process |
| `electron/**/*.ts` (Main process & IPC) | Incremental `tsc --watch` build + hidden Electron restart (appears when you switch back) |

Verify and package:

```bash
# Full check before committing
pnpm typecheck && pnpm test && pnpm build

# Run the matching command on the target OS and CPU. Output: release/<version>/
pnpm dist:mac    # Apple Silicon or Intel
pnpm dist:win    # Windows x64
pnpm dist:linux  # Linux x64
```

### Local Features and Optional Services

You can read local books, use built-in study rooms, and bring your own API key (BYOK) for AI co-reading without a diandianreading account. In BYOK mode, the app sends your questions and relevant context directly to the model endpoint you configure.

In a development setup connected to the account service, click **登录点点** in the sidebar. Confirm the account in your system browser to return to the app. The website shows your balance and signed-in devices. Track room submissions in the desktop app. Signing out of the desktop app leaves your web session active.

The development version includes client code for optional accounts, a [study room store](./docs/room-market/README.md), and hosted AI. Google sign-in and the room catalog are live on the website. Hosted AI requires an invitation. The v2.0.0-beta.6 release does not include these features. Authors can create and validate rooms locally using the [room package specification](./docs/room-market/architecture.md) (in Chinese). See [SECURITY.md](./SECURITY.md) for details on what the app sends when you submit a room or ask the hosted AI a question.

### Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘B` / `Ctrl+B` | Toggle far-left navigation rail |
| `⌘⇧B` / `Ctrl+Shift+B` | Toggle left workspace (focus reading mode) |
| `⌘\` / `Ctrl+\` | Toggle right-hand reading browser |
| `⌘L` / `Ctrl+L` | Toggle right-hand **Ask Diandian** AI co-reading drawer |
| `⌘,` / `Ctrl+,` | Open **Connections & Preferences** |
| `⌘⇧D` / `Ctrl+Shift+D` | Summon the Golden Retriever pet with current clipboard quote |
| Pull-Cord Lamp | Pull the ceiling lamp cord to switch between Cloud-Blue Day and Dark Night themes |

---

## Architecture & Cordis Plugins

diandianreading v2 enforces strict **process-level isolation** across the Electron UI renderer, embedded third-party web pages, the offline card baker, and the DeepSeek Harness agent subprocess.

```mermaid
flowchart TB
  subgraph Renderer["Main Renderer (React 19 · contextIsolation + sandbox)"]
    UI["Discover / Local Shelf / Notes / Writing Studio / Visual Studio / Ask AI"]
  end

  subgraph Main["Electron Main Process (TypeScript Strict)"]
    IPC["TrustedIpcRegistry<br/>Verifies BrowserWindow + mainFrame + exact entry URL"]
    DB[("node:sqlite (WAL)<br/>Books / FTS5 Highlights / Revisions / Notebooks")]
    WV["Native WebContentsView<br/>Isolated persist: partitions + Vision OCR"]
    Baker["CardBakerService<br/>Offline htmlcard:// 2x Retina PNG baker"]
    Zlib["ZlibCliService<br/>Search / Metadata / WeRead Upload / Kindle SMTP"]
    Bridge["LocalBridgeServer<br/>127.0.0.1 random port + 24B Bearer Token"]
  end

  subgraph Harness["Isolated Node 24 Subprocess (DeepSeek Harness SDK + Cordis)"]
    P1["reading-browser<br/>Controlled page reader & navigation"]
    P2["reading-studio<br/>Highlight search / Drafts / Obsidian export"]
    P3["twin-context<br/>Hot-reloaded PROFILE.md & STYLE.md"]
    P4["runtime-safety<br/>plan / confirm / auto tool guard"]
    P5["live-stream<br/>Real-time reasoning & text delta streaming"]
  end

  UI <-->|"window.diandian"| IPC
  IPC --> DB
  IPC --> WV
  IPC --> Baker
  IPC --> Zlib
  Bridge <-->|"HTTP Loopback + Bearer"| Harness
  Bridge --> DB
  Bridge --> WV
```

### Five Custom Cordis Plugins (`plugins/`)
1. **`reading-browser`**: Gives the agent read-only access to the active tab's text/OCR snapshot and selection plus controlled URL navigation—never exposing cookies or credentials.
2. **`reading-studio`**: Exposes domain tools for searching local highlights, saving quotes, appending immutable AI draft revisions, exporting to Obsidian, and checking book-router status.
3. **`twin-context`**: Hot-injects your `PROFILE.md` and anti-cliché `STYLE.md` into the agent context while keeping the system prompt prefix stable for KV-cache hits.
4. **`runtime-safety`**: Enforces `plan` (read-only), `confirm` (guarded), and `auto` execution modes via `ctx.tools.guard`; disables arbitrary `bash / write / edit / workflow` tools at both the overlay and guard layers, and confines file reads via `read-scope.mjs` (`plugins/runtime-safety/tool-policy.json`).
5. **`live-stream`**: Streams root-session `reasoning-delta` and `text-delta` frames over the loopback bridge for low-latency live rendering.

---

## Security & Privacy

See **[SECURITY.md](./SECURITY.md)** for the full threat model and security boundaries:

- **Zero-trust IPC**: All windows run with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`; every `ipcMain` handler is registered through `TrustedIpcRegistry` and validates both `senderFrame === mainFrame` and exact app entry URL matching.
- **Local credential storage** uses Electron `safeStorage` when available. Without system encryption, saving a new primary model key in plaintext requires consent, and the app refuses to save DeepL keys. Kindle SMTP codes and separate model keys for companion characters may be stored unencrypted.
- **Sandboxed EPUB & card rendering**: EPUB chapters render inside scriptless sandboxed iframes with strict decompression caps (`epubLimits.ts`); share cards and posters render inside a network-blocked `htmlcard://` partition.

---

## License

The desktop client and public website in this repository are open source under the [MIT License](./LICENSE). The backend and administration console are closed source and maintained separately. Bundled third-party components (Electron, DeepSeek Harness, foliate-js, heartleo/zlib and others) retain their own licenses. See their LICENSE files and [`public/licenses/`](./public/licenses/).
