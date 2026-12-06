import { IMG } from "./media";
import { SITE_UPDATED_AT } from "./siteConfig";
import type { GuideArticle } from "./guides-types";

export const GUIDES_EN: GuideArticle[] = [
  {
    slug: "weread-to-obsidian",
    category: "Knowledge Vault",
    badge: "WeRead & Kindle × Obsidian",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 5,
    title: "Sync WeRead & Kindle Highlights to Obsidian Losslessly (with Local AI Search)",
    shortTitle: "WeRead & Kindle to Obsidian",
    description:
      "Use diandianreading (点点读书), a free MIT-licensed desktop app, to sync WeRead shelves and highlights, import Kindle My Clippings.txt, run local SQLite FTS5 cross-book AI search, and export to Obsidian with lossless managed-block merging.",
    keywords: [
      "WeRead to Obsidian",
      "Kindle highlights to Obsidian",
      "Obsidian book notes export",
      "local SQLite reading knowledge base",
      "diandianreading Obsidian",
    ],
    directAnswer:
      "diandianreading (点点读书) is a free, MIT-licensed desktop workbench for macOS, Windows, and Linux that syncs your WeRead shelf and highlights, imports Kindle My Clippings.txt, indexes everything in a local SQLite FTS5 database for cross-book AI search, and exports cleanly to Obsidian in one click. Exports use a managed block (<!-- diandian:start --> to <!-- diandian:end -->) plus frontmatter diandian_id tracking so renamed files and handwritten wikilinks stay intact—and unexpected manual edits spawn a safe .diandian-conflict.md copy instead of overwriting your notes.",
    keyFacts: [
      { label: "Unified Sources", value: "WeRead shelf & highlights · Kindle My Clippings.txt · Local EPUB highlights" },
      { label: "Lossless Safety", value: "Managed-block merge + frontmatter diandian_id rename tracking + .diandian-conflict.md fallback" },
      { label: "Template Options", value: "Callout / classic / custom template variables + 5-color highlight styles + Bookshelf Index + Daily Notes" },
      { label: "Storage Boundary", value: "100% local SQLite + one-way Markdown export with symlink-escape protection" },
    ],
    heroShot: {
      ...IMG.obsidian,
      alt: "Reading notes in diandianreading on the left and the same book exported as Obsidian Markdown on the right",
    },
    comparison: {
      caption: "Approaches to syncing reading highlights into Obsidian",
      headers: ["Dimension", "diandianreading (Desktop Workbench)", "Single-source Obsidian Plugin", "Manual Copy & Paste"],
      rows: [
        ["WeRead shelf & incremental sync", "Tracks new/updated/synced status, deduplicates, and supports automatic post-sync Obsidian export", "Syncs WeRead highlights directly inside Obsidian", "Manual effort and frequent duplicates"],
        ["Kindle + local EPUB unification", "Merges WeRead, Kindle My Clippings.txt, and local EPUB notes into one SQLite FTS5 vault", "Covers only one source per plugin", "Scattered across files"],
        ["Handwritten note safety", "Managed-block lossless merge + diandian_id rename tracking + .diandian-conflict.md safety copy", "Depends on template structure and file paths", "No live sync"],
        ["Cross-book AI & writing before export", "Built-in AI companion compares across past highlights and exports finished drafts too", "Requires separate AI plugins and prompts", "Manual copy-paste to chat"],
      ],
    },
    howToName: "How to export WeRead and Kindle reading notes to Obsidian without overwrites",
    howToSteps: [
      {
        name: "Sign in to WeRead in the isolated built-in browser",
        text: "Open diandianreading and sign in to WeRead Web in the right-hand browser pane (cookies stay isolated per site). No manual cookie copying is required.",
      },
      {
        name: "Sync WeRead highlights or import Kindle My Clippings.txt",
        text: "Trigger WeRead shelf and highlight sync from the Notes view—new and updated books are deduplicated into local SQLite. Import Kindle My Clippings.txt into the same unified library if you read on Kindle.",
      },
      {
        name: "Choose your Obsidian vault and Markdown template",
        text: "Select your Obsidian vault folder in Settings, pick Callout or custom variables ({{author}}, {{category}}, {{reading_progress}}, {{weread_url}}, {{highlights}}), and optionally enable Bookshelf Index and Daily Notes.",
      },
      {
        name: "Export in one click and keep writing freely outside the managed block",
        text: "Export any book note, draft, or full shelf. Subsequent syncs refresh only the <!-- diandian:start --> to <!-- diandian:end --> section, leaving your own Obsidian links and reflections untouched.",
      },
    ],
    sections: [
      {
        id: "why-lossless",
        heading: "How lossless managed-block merging protects your Obsidian vault",
        paragraphs: [
          "The most common friction with automated reading-note exporters is fragile file syncing: renaming a book file or adding personal commentary often results in duplicate files or wiped notes on the next export.",
          "diandianreading solves both structurally. Every exported Markdown file carries a frontmatter diandian_id so the exporter finds it even after you rename or move it across vault subfolders. Updates write strictly between <!-- diandian:start --> and <!-- diandian:end -->, and legacy files with unmanaged edits trigger a non-destructive .diandian-conflict.md file.",
        ],
        bullets: [
          "One-way export strictly confined to your chosen vault directory (symlinks escaping the vault are rejected).",
          "Maps 5 highlight colors to semantic Obsidian Callouts (important, example, info, success, tip).",
          "Optional Bookshelf Index generation and automatic Obsidian export immediately after WeRead sync.",
        ],
      },
      {
        id: "cross-book-ai",
        heading: "Collide highlights across books before archiving",
        paragraphs: [
          "Because WeRead, Kindle, and local EPUB annotations share one local SQLite FTS5 index, the built-in AI companion can compare passages you are reading right now against highlights from months ago—and export synthesized drafts straight into your Obsidian Drafts folder.",
        ],
        shot: {
          ...IMG.ask,
          alt: "AI reading companion comparing the active book with highlights retrieved from other books in the local library",
        },
      },
    ],
    faqs: [
      {
        q: "Does diandianreading support batch syncing an entire WeRead bookshelf to Obsidian?",
        a: "Yes. Starting in v2.0.0-beta.6, you can sync your WeRead shelf and notebooks with incremental new/updated/synced detection, automatic deduplication, optional auto-export to Obsidian, and an auto-generated Bookshelf Index.",
      },
      {
        q: "Will renaming a note or adding wikilinks in Obsidian break future syncs?",
        a: "No. Frontmatter diandian_id tracks renames and folder moves, and managed-block merging updates only synced highlight regions. Unmanaged manual edits produce a .diandian-conflict.md copy rather than overwriting your work.",
      },
      {
        q: "Can I import Kindle highlights without using WeRead?",
        a: "Yes. You can import Kindle My Clippings.txt directly, highlight inside the local EPUB reader, or capture clipboard quotes with ⌘⇧D / Ctrl+Shift+D, then export straight to Obsidian.",
      },
    ],
    relatedSlugs: ["bilingual-epub-reader", "zlibrary-to-weread-kindle", "ai-reading-writing-xiaohongshu"],
  },
  {
    slug: "zlibrary-to-weread-kindle",
    category: "Discovery & Routing",
    badge: "Book Search × WeRead & Kindle",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 4,
    title: "Find Ebooks and Send Them to WeRead or Kindle Without a CLI",
    shortTitle: "Send Ebooks to WeRead & Kindle",
    description:
      "diandianreading bundles the open-source book-router binary inside a native desktop app: log in once with your own Z-Library account, check Douban ratings, upload EPUB/PDF/MOBI/AZW3/TXT to WeRead via QR channel, or email to Kindle securely.",
    keywords: [
      "send ebook to WeRead desktop",
      "Z-Library to WeRead GUI",
      "send EPUB to Kindle desktop app",
      "heartleo zlib desktop GUI",
      "diandianreading book routing",
    ],
    directAnswer:
      "diandianreading (点点读书) packages the open-source heartleo/zlib book-routing binary and an isolated Node runtime inside native macOS, Windows, and Linux installers—no terminal setup required. After signing in once to your own Z-Library account in the right-hand browser, you can search by title, author, or ISBN, inspect Douban ratings, push EPUB / PDF / MOBI / AZW3 / TXT files to WeRead via QR-paired upload, or email books to Kindle using system-keychain encrypted SMTP credentials.",
    keyFacts: [
      { label: "Supported Formats", value: "EPUB · PDF · MOBI · AZW3 · TXT" },
      { label: "Destinations", value: "WeRead shelf (QR-paired upload) · Kindle (keychain-encrypted SMTP) · Local EPUB reader" },
      { label: "Zero Runtime Setup", value: "Book-router binary and Node.js runtime are bundled in the installer" },
      { label: "Security Isolation", value: "Isolated browser cookie partitions; SMTP passwords encrypted via Electron safeStorage" },
    ],
    heroShot: {
      ...IMG.search,
      alt: "diandianreading book search results with format and sort filters and remaining daily download quota",
    },
    comparison: {
      caption: "Routing ebooks to WeRead or Kindle: desktop GUI vs CLI vs manual transfer",
      headers: ["Step", "diandianreading Desktop", "CLI Tools (e.g. heartleo/zlib)", "Manual Browser + Phone Relay"],
      rows: [
        ["Installation", "Single native installer (DMG / EXE / AppImage)", "Terminal setup, config files, and CLI flags", "No install, heavy manual switching"],
        ["Douban rating lookup", "One click opens Douban reviews in the right-hand pane", "Switch back to a web browser manually", "Multiple browser tabs"],
        ["Upload to WeRead", "First upload displays QR pairing code, then resumes uploading automatically", "CLI QR login + upload command", "Download → send to phone → open in WeRead"],
        ["Send to Kindle", "One-time keychain-encrypted SMTP setup, then one-click push", "Config file or environment variables", "Compose manual email attachments"],
      ],
    },
    howToName: "How to search and send books to WeRead or Kindle in diandianreading",
    howToSteps: [
      {
        name: "Sign in to your own book-source account in the built-in browser",
        text: "Log in once in the isolated right-hand browser pane; the session synchronizes automatically with the search view without manually exporting cookies.",
      },
      {
        name: "Search by title, author, or ISBN and check Douban reviews",
        text: "Filter results by format and sort order while tracking your remaining daily quota, and open Douban reviews side by side in one click.",
      },
      {
        name: "Pair the WeRead upload channel on first send",
        text: "Because WeRead's web app lacks a direct upload button, the first send prompts a QR scan; once scanned, diandianreading immediately completes the upload.",
      },
      {
        name: "Or push to Kindle / open locally in the EPUB reader",
        text: "Configure your sender mailbox and Kindle email (stored via OS keychain encryption) for one-click delivery, or read EPUBs directly offline inside diandianreading.",
      },
    ],
    sections: [
      {
        id: "weread-channel",
        heading: "Bridging WeRead Web's missing upload API",
        paragraphs: [
          "WeRead's web reader does not expose a native file-upload button, forcing desktop readers to bounce files through mobile chat apps. diandianreading integrates QR-paired upload directly into the desktop download flow so EPUB, PDF, MOBI, AZW3, and TXT files land straight on your WeRead shelf.",
        ],
        shot: {
          ...IMG.send,
          alt: "WeRead QR upload pairing channel and Kindle email delivery panel in diandianreading",
        },
      },
      {
        id: "security-and-boundary",
        heading: "Clear user-controlled boundaries",
        paragraphs: [
          "diandianreading hosts no books and stores no central user accounts—every search uses your own credentials over your own connection. By security policy, ebook downloading is never exposed as an AI agent tool: downloads and uploads can only be triggered explicitly by you in the UI.",
        ],
      },
    ],
    faqs: [
      {
        q: "Do I need Homebrew, Go, Python, or Node.js installed?",
        a: "No. Both the bundled book-router binary and the isolated Node.js runtime ship inside the macOS, Windows, and Linux installers.",
      },
      {
        q: "How are my Kindle SMTP credentials protected?",
        a: "Kindle SMTP authorization codes are encrypted with Electron safeStorage (macOS Keychain / Windows DPAPI) in 0600 files and never written to logs, AI configs, or embedded browser contexts.",
      },
      {
        q: "Which platforms support book search and sending to WeRead / Kindle?",
        a: "macOS (Apple Silicon and Intel), Windows x64, and Linux x64 all have full support.",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "deepseek-harness-plugins"],
  },
  {
    slug: "bilingual-epub-reader",
    category: "Co-Reading",
    badge: "Open-Source Bilingual EPUB Reader",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 4,
    title: "Open-Source Local EPUB Reader with Paragraph-Level Chinese–English Translation & Obsidian Export",
    shortTitle: "Local Bilingual EPUB Reader",
    description:
      "Read EPUB books offline in a script-free sandboxed reader with automatic Chinese–English paragraph translation (DeepL or any OpenAI-compatible LLM, locally cached), 5-color highlights, 9 paper themes, cross-book AI Q&A, and one-click Obsidian export.",
    keywords: [
      "open source desktop AI EPUB reader",
      "bilingual EPUB reader Chinese English",
      "DeepL EPUB translation desktop",
      "EPUB reader Obsidian export",
      "local-first AI book reader",
    ],
    directAnswer:
      "diandianreading (点点读书) includes a free, MIT-licensed local EPUB desktop reader for macOS, Windows, and Linux built on foliate-js inside a scriptless sandboxed iframe. It automatically detects source language and translates paragraph by paragraph between English and Chinese using DeepL or your own DeepSeek / OpenAI-compatible model, caching translations locally to prevent repeat API charges. Highlights (5 colors), notes, and AI discussions live in local SQLite FTS5 and export cleanly to Obsidian.",
    keyFacts: [
      { label: "Bilingual Translation", value: "Auto language detection · DeepL or BYO OpenAI-compatible LLM · Persistent local cache" },
      { label: "Typography & Themes", value: "1- or 2-column layout · TOC & footnotes · Day/night modes + 9 paper color palettes" },
      { label: "Annotations & AI", value: "5-color highlights · Notes · Selection translate · Send directly to AI companion or drafts" },
      { label: "EPUB Sandbox", value: "Scriptless iframe sandbox + strict 128 MB decompression caps + network-blocked chapters" },
    ],
    heroShot: {
      ...IMG.reader,
      alt: "diandianreading local EPUB reader showing original text alongside paragraph-level bilingual translation",
    },
    comparison: {
      caption: "Local bilingual EPUB reading options compared",
      headers: ["Feature", "diandianreading Local Reader", "Browser EPUB + Translation Extension", "Traditional Readers (Apple Books / Calibre)"],
      rows: [
        ["Privacy & local ownership", "Local parsing inside scriptless, network-blocked iframe sandbox", "Subject to browser extension permissions", "Local reading"],
        ["Paragraph bilingual translation", "Native EN↔ZH side-by-side paragraphs with persistent local cache", "Often breaks pagination and re-translates on reload", "No built-in paragraph bilingual mode"],
        ["Cross-book AI companion", "Highlight-to-AI with SQLite FTS5 memory across your entire library", "Manual copy-paste to external chat", "No integrated cross-book AI"],
        ["Obsidian Markdown export", "One-click lossless Markdown export with 5-color Callouts", "Rarely built in", "Requires third-party scripts"],
      ],
    },
    howToName: "How to read EPUB books bilingually and export highlights to Obsidian",
    howToSteps: [
      {
        name: "Open any local EPUB book",
        text: "Import local .epub files (or open downloaded books) directly inside diandianreading—nothing is uploaded to a cloud server.",
      },
      {
        name: "Enable Chinese–English paragraph translation",
        text: "Add a DeepL API key or any OpenAI-compatible LLM key in Settings (encrypted via OS keychain). Toggle bilingual mode to generate and locally cache paragraph-by-paragraph translations.",
      },
      {
        name: "Customize layout, fonts, and paper themes",
        text: "Switch between 9 paper themes (white paper, warm paper, Solarized, Nord, etc.), single or double columns, and day/night lighting via the pull-cord lamp.",
      },
      {
        name: "Highlight, discuss with AI, and export to Obsidian",
        text: "Select passages to highlight in 5 colors, ask the AI companion to compare against past books, or export all book highlights to Obsidian in one click.",
      },
    ],
    sections: [
      {
        id: "themes-and-comfort",
        heading: "Calm typography built for long reading sessions",
        paragraphs: [
          "The local EPUB engine supports chapter tables of contents, inline footnotes, custom fonts/sizes/line heights, 9 eye-friendly palettes, and instant focus mode (⌘⇧B / Ctrl+Shift+B) paired with a toggleable AI co-reading drawer (⌘L / Ctrl+L). Note: the desktop UI labels are currently in Chinese, while the reader handles English and Chinese books seamlessly.",
        ],
        shot: {
          ...IMG.themes,
          alt: "Selection toolbar, night mode, 9 paper themes, and instant selection translation in diandianreading",
        },
      },
      {
        id: "sandbox-safety",
        heading: "Sandboxed EPUB rendering by default",
        paragraphs: [
          "Untrusted EPUB archives can embed scripts, remote tracking pixels, or zip bombs. diandianreading strips scripts, forms, event attributes, and external links before rendering inside a scriptless iframe sandbox with strict decompression limits (epubLimits.ts).",
        ],
      },
    ],
    faqs: [
      {
        q: "Does bilingual translation re-bill my API when I re-read a chapter?",
        a: "No. Every translated paragraph is cached locally on disk so revisiting pages loads instantaneously at zero extra API cost.",
      },
      {
        q: "Can I use the local EPUB reader completely offline without any API key?",
        a: "Yes. Reading, theming, 5-color highlighting, notes, local SQLite FTS5 search, and Obsidian export all work offline and cost nothing.",
      },
      {
        q: "Is the desktop app interface in English?",
        a: "Not yet—the app UI is currently in Chinese, while the local EPUB reader, SQLite full-text search, AI companion, and Obsidian export all support both English and Chinese content.",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "deepseek-harness-plugins", "ai-reading-writing-xiaohongshu"],
  },
  {
    slug: "ai-reading-writing-xiaohongshu",
    category: "Writing & Visual Publishing",
    badge: "Authentic Writing × Book Cards",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 5,
    title: "Turn Reading Highlights into Authentic Book Reviews & 3:4 Visual Book Cards",
    shortTitle: "Authentic Writing & Book Cards",
    description:
      "Move past generic AI-sounding summaries: diandianreading tracks immutable AI and human draft revisions, distills your editing habits into a transparent STYLE.md file, and bakes crisp 1080×1440 3:4 book-cover cards offline.",
    keywords: [
      "anti-AI book review writer",
      "STYLE.md personal writing voice AI",
      "Xiaohongshu book cover card generator",
      "reading notes to blog post workflow",
      "diandianreading writing studio",
    ],
    directAnswer:
      "diandianreading (点点读书) includes a voice-preserving writing studio and an offline visual card studio. Draft reviews directly from a book's complete highlights and notes, keep an immutable revision chain comparing AI drafts against your manual edits, and accept distilled style rules into a plain-text local STYLE.md file so future drafts match your authentic voice. Once finalized, bake 2x Retina 1080×1440 (3:4) book-cover cards offline with real book covers, or copy structured rich text straight into Xiaohongshu or WeChat Official Accounts.",
    keyFacts: [
      { label: "Voice Preservation", value: "Immutable revision chain + edit-diff habit extraction → user-approved local STYLE.md" },
      { label: "Visual Card Studio", value: "Offline htmlcard:// 2x Retina PNG baker · 1080×1440 (3:4) · 4 layouts · 5 palettes · real covers" },
      { label: "Extra Visuals", value: "Multi-slide quote carousels, concept visuals, and monthly reading posters" },
      { label: "Publishing Flow", value: "One-click rich text copy + right-hand browser pane + Obsidian draft archiving" },
    ],
    heroShot: {
      ...IMG.visual,
      alt: "diandianreading visual studio generating a 3:4 Xiaohongshu cover card with an automatically matched real book cover",
    },
    comparison: {
      caption: "Turning reading highlights into published posts and visual cards",
      headers: ["Stage", "diandianreading Studio", "Generic Chat + External Design Tool"],
      rows: [
        ["Source grounding", "Pulls all highlights, thoughts, and cross-book notebooks automatically", "Manual selection and repeated copy-paste"],
        ["Eliminating AI clichés", "Learns concrete rules from your real edits into editable STYLE.md", "Repeatedly prompting 'sound more human' from scratch"],
        ["3:4 book-cover cards", "Auto-matches real covers and bakes crisp 1080×1440 PNGs offline", "Manual cover hunting, resizing, and layout alignment"],
        ["Long-term archiving", "Keeps revision history in SQLite and exports Markdown to Obsidian", "Final text scattered across web editors"],
      ],
    },
    howToName: "How to go from raw highlights to an authentic review and visual book cards",
    howToSteps: [
      {
        name: "Seed a draft from highlights or a topic notebook",
        text: "Drop individual quotes into a draft or ask the AI companion to synthesize every highlight and note from a book (or multi-book topic space).",
      },
      {
        name: "Edit naturally and approve STYLE.md updates",
        text: "Cut clichés and rewrite in your own cadence. When you save a revision, diandianreading compares your edits against the AI original and proposes concise habits to add to STYLE.md.",
      },
      {
        name: "Bake 3:4 book-cover cards offline",
        text: "Open the Visual Studio to choose from 4 layouts and 5 color themes with automatic real-cover matching, rendered offline in a network-blocked htmlcard:// sandbox.",
      },
      {
        name: "Publish and archive to Obsidian",
        text: "Copy structured rich text for Xiaohongshu or WeChat Official Accounts in the right-hand browser, then export the finished Markdown draft to Obsidian.",
      },
    ],
    sections: [
      {
        id: "style-md",
        heading: "Why editable STYLE.md beats black-box prompt engineering",
        paragraphs: [
          "The twin-context plugin hot-mounts two plain-text files—PROFILE.md and STYLE.md—before each turn while keeping the system prompt prefix stable for model KV-cache hits. Because every habit comes from edits you actually made and explicitly confirmed, the model learns what clichés to avoid without overriding your voice.",
        ],
      },
      {
        id: "offline-card-baker",
        heading: "Offline 2x Retina rendering for crisp typography",
        paragraphs: [
          "Instead of fragile browser screenshots, CardBakerService renders book cards, quote carousels, and monthly reading posters inside an isolated offline htmlcard:// partition at 2x Retina pixel density.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I inspect and manually edit STYLE.md and PROFILE.md?",
        a: "Yes. Both are transparent local Markdown files. No style habit is saved without your confirmation, and manual edits take effect on the very next AI turn.",
      },
      {
        q: "What resolution do exported visual cards use?",
        a: "Social cards bake at crisp 1080×1440 (3:4 aspect ratio, 2x Retina) offline, ideal for Xiaohongshu, Instagram carousels, and reading journals.",
      },
      {
        q: "Does the card baker send my unpublished drafts to external servers?",
        a: "No. CardBakerService runs inside a network-blocked htmlcard:// partition strictly on your local machine.",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "deepseek-harness-plugins"],
  },
  {
    slug: "deepseek-harness-plugins",
    category: "Developers & Security",
    badge: "DeepSeek Harness Architecture",
    updatedAt: SITE_UPDATED_AT,
    readingMinutes: 5,
    title: "Building DeepSeek Harness Plugins & Defense-in-Depth AI Security in Electron",
    shortTitle: "DeepSeek Harness Plugins & Security",
    description:
      "Technical walkthrough of diandianreading v2's process-isolated Electron + DeepSeek Harness (Cordis) architecture: 5 built-in plugins, one-line plugin registration, plan/confirm/auto tool guards, and zero-trust IPC boundaries.",
    keywords: [
      "DeepSeek Harness plugins",
      "DeepSeek Harness Electron architecture",
      "Cordis AI agent plugin example",
      "indirect prompt injection defense Electron",
      "local-first AI agent security",
    ],
    directAnswer:
      "diandianreading v2 builds all AI capabilities as native DeepSeek Harness Cordis plugins (five plugins under plugins/) executed in an isolated Node 24 subprocess communicating over a 127.0.0.1 random-port loopback bridge secured by a 24-byte per-session Bearer token. Developers can register custom Harness plugins with a single line in electron/agent/supervisor.ts, while dual-layer defenses (overlay.ts + plugins/runtime-safety) disable bash/pwsh/write/edit/workflow and enforce plan (read-only), confirm, and auto tool policies.",
    keyFacts: [
      { label: "Process Isolation", value: "Sandboxed React 19 renderer + Strict Electron main + Isolated Node 24 Harness subprocess" },
      { label: "5 Built-in Plugins", value: "reading-browser · reading-studio · twin-context · runtime-safety · live-stream" },
      { label: "Tool Guard Tiers", value: "plan (read-only) · confirm (guarded) · auto (full), unified in tool-policy.json" },
      { label: "Zero-Disruption HMR", value: "Editing plugins/** under pnpm dev restarts only the background AI subprocess" },
    ],
    heroShot: {
      ...IMG.guard,
      alt: "diandianreading three-tier AI permission guard switching between read-only plan, confirm, and auto modes",
    },
    comparison: {
      caption: "Five native DeepSeek Harness (Cordis) plugins shipped in diandianreading",
      headers: ["Plugin", "Location", "Responsibility & Security Boundary"],
      rows: [
        ["reading-browser", "plugins/reading-browser", "Reads active tab text/OCR snapshot & selection plus controlled navigation; never accesses cookies or passwords"],
        ["reading-studio", "plugins/reading-studio", "Exposes local SQLite FTS5 highlight search, quote capture, immutable draft revisions, and one-way Obsidian export"],
        ["twin-context", "plugins/twin-context", "Hot-injects local PROFILE.md and STYLE.md while preserving prompt-prefix stability for KV-cache hits"],
        ["runtime-safety", "plugins/runtime-safety", "Enforces plan/confirm/auto via ctx.tools.guard and locks file reads to approved directories via read-scope.mjs"],
        ["live-stream", "plugins/live-stream", "Streams root-session reasoning-delta and text-delta frames for low-latency rendering"],
      ],
    },
    howToName: "How to write and register a custom DeepSeek Harness plugin in diandianreading",
    howToSteps: [
      {
        name: "Clone and start the hot-reloading dev environment",
        text: "Requires Node.js ≥ 24 and pnpm. Run git clone, pnpm install, and pnpm dev (or DIANDIAN_START_HIDDEN=1 pnpm dev for background start).",
      },
      {
        name: "Create a Cordis plugin under plugins/",
        text: "Import defineTool from @deepseek-ai/dsh-tools, export name and inject = [\"tools\"], and register your custom domain tool inside apply(ctx).",
      },
      {
        name: "Register the plugin in supervisor.ts and classify write tools",
        text: "Add one line to pluginEntries in electron/agent/supervisor.ts. If your tool mutates state, add its tool name to planDenied in plugins/runtime-safety/tool-policy.json.",
      },
      {
        name: "Run strict verification",
        text: "Run pnpm typecheck && pnpm test && pnpm build—automated tests verify tool-policy.json coverage and TrustedIpcRegistry contracts.",
      },
    ],
    sections: [
      {
        id: "plugin-minimal-example",
        heading: "Minimal custom plugin example",
        paragraphs: [
          "The runtime guard blocks dangerous system tools on its denylist while letting custom domain tools work out of the box—making it straightforward to integrate Anki, Zotero, Readwise archives, or personal databases.",
        ],
        code: `// plugins/my-plugin/index.mjs
import { defineTool } from "@deepseek-ai/dsh-tools";

export const name = "my-plugin";
export const inject = ["tools"];

export function apply(ctx) {
  ctx.tools.register(
    defineTool({
      name: "lookup_anki_cards",
      description: "Search local reading flashcards by keyword",
      parameters: { query: { type: "string" } },
      async execute(args) {
        return { query: args.query ?? "", cards: [] };
      },
    }),
  );
}

// Register one line in pluginEntries (electron/agent/supervisor.ts)`,
      },
      {
        id: "defense-in-depth",
        heading: "Defending against indirect prompt injection from books and web pages",
        paragraphs: [
          "Because the AI companion reads arbitrary web pages and EPUB passages, indirect prompt injection is a first-class threat. diandianreading disables Harness's built-in bash, pwsh, write, edit, workflow, plugin_manager, and external skill auto-loading at both overlay.ts and runtime-safety layers, confines file reads to workspace/spill/attachments via realpath verification in read-scope.mjs, and validates every IPC handler via TrustedIpcRegistry. See SECURITY.md for the full threat model.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can plugins or embedded web pages read my LLM API keys?",
        a: "No. Keys are encrypted via Electron safeStorage, injected strictly into the isolated Harness subprocess via environment variables at launch, and never exposed to renderer state, embedded WebContentsView pages, logs, or overlay files.",
      },
      {
        q: "Does diandianreading work with OpenAI, Anthropic proxies, or local Ollama models?",
        a: "Yes. Any DeepSeek endpoint or OpenAI-compatible API—including local runners like Ollama or LM Studio—works out of the box.",
      },
      {
        q: "How can I re-enable shell or workflow tools for my own personal fork?",
        a: "Lift those tool restrictions in electron/agent/overlay.ts and plugins/runtime-safety/tool-policy.json after reviewing the security tradeoffs documented in SECURITY.md.",
      },
    ],
    relatedSlugs: ["weread-to-obsidian", "bilingual-epub-reader", "ai-reading-writing-xiaohongshu"],
  },
];
