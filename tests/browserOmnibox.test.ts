import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildLocalOmniboxSuggestions as buildMainLocalSuggestions,
  fetchRemoteSearchSuggestions,
  matchQuickSites,
  mergeOmniboxSuggestions,
  parseBilibiliSuggestions,
  parseBingSuggestions,
  parseOpenSearchSuggestions,
  resolveSearchOrUrl,
  SEARCH_ENGINES,
} from "../electron/browser/searchEngines";
import { buildStartPageUrl } from "../electron/browser/startPage";
import { normalizeAllowedWebUrl } from "../electron/browser/urlPolicy";
import {
  BROWSER_SEARCH_ENGINES,
  BROWSER_SEARCH_ENGINE_STORAGE_KEY,
  buildLocalOmniboxSuggestions,
  DEFAULT_BROWSER_SEARCH_ENGINE_ID,
  getBrowserSearchEngine,
  loadBrowserSearchEngineId,
  resolveBrowserOmniboxInput,
  saveBrowserSearchEngineId,
  subscribeBrowserSearchEngine,
} from "../src/app/browserOmnibox";

describe("Browser Omnibox resolution", () => {
  it("returns null for empty or whitespace input", () => {
    expect(resolveBrowserOmniboxInput("")).toBeNull();
    expect(resolveBrowserOmniboxInput("   \t\n  ")).toBeNull();
  });

  it("navigates directly for explicit http/https URLs", () => {
    const res = resolveBrowserOmniboxInput("https://weread.qq.com/web/shelf?tab=1#top");
    expect(res).toMatchObject({
      kind: "url",
      url: "https://weread.qq.com/web/shelf?tab=1#top",
    });
    expect(normalizeAllowedWebUrl(res!.url)).toBe("https://weread.qq.com/web/shelf?tab=1#top");

    const httpRes = resolveBrowserOmniboxInput("http://example.com/books");
    expect(httpRes).toMatchObject({
      kind: "url",
      url: "http://example.com/books",
    });
  });

  it("navigates directly for bare domains with optional ports and paths", () => {
    expect(resolveBrowserOmniboxInput("weread.qq.com")).toMatchObject({
      kind: "url",
      url: "https://weread.qq.com/",
    });
    expect(resolveBrowserOmniboxInput("bilibili.com")).toMatchObject({
      kind: "url",
      url: "https://bilibili.com/",
    });
    expect(resolveBrowserOmniboxInput("github.com/Youhai020616/diandianreading")).toMatchObject({
      kind: "url",
      url: "https://github.com/Youhai020616/diandianreading",
    });
    expect(resolveBrowserOmniboxInput("example.co.uk:8443/path?a=1")).toMatchObject({
      kind: "url",
      url: "https://example.co.uk:8443/path?a=1",
    });
  });

  it("navigates directly for localhost and valid IPv4 addresses", () => {
    expect(resolveBrowserOmniboxInput("localhost:5173")).toMatchObject({
      kind: "url",
      url: "http://localhost:5173/",
    });
    expect(resolveBrowserOmniboxInput("localhost:3000/docs")).toMatchObject({
      kind: "url",
      url: "http://localhost:3000/docs",
    });
    expect(resolveBrowserOmniboxInput("127.0.0.1:8080/health")).toMatchObject({
      kind: "url",
      url: "http://127.0.0.1:8080/health",
    });
    // Out-of-range IPv4 falls back to search rather than crashing.
    expect(resolveBrowserOmniboxInput("999.999.999.999")).toMatchObject({
      kind: "search",
      query: "999.999.999.999",
    });
  });

  it("searches bare keywords, Chinese queries, version numbers, and code filenames", () => {
    const bare = resolveBrowserOmniboxInput("bilibili");
    expect(bare).toMatchObject({
      kind: "search",
      query: "bilibili",
      url: "https://cn.bing.com/search?q=bilibili",
    });
    expect(normalizeAllowedWebUrl(bare!.url)).toBe("https://cn.bing.com/search?q=bilibili");

    const cn = resolveBrowserOmniboxInput("三体 刘慈欣");
    expect(cn).toMatchObject({
      kind: "search",
      query: "三体 刘慈欣",
      url: `https://cn.bing.com/search?q=${encodeURIComponent("三体 刘慈欣")}`,
    });

    expect(resolveBrowserOmniboxInput("v2.0")).toMatchObject({ kind: "search", query: "v2.0" });
    expect(resolveBrowserOmniboxInput("node.js")).toMatchObject({ kind: "search", query: "node.js" });
    expect(resolveBrowserOmniboxInput("package.json")).toMatchObject({ kind: "search", query: "package.json" });
    expect(resolveBrowserOmniboxInput("book.epub")).toMatchObject({ kind: "search", query: "book.epub" });
    expect(resolveBrowserOmniboxInput("site:zhihu.com 三体")).toMatchObject({
      kind: "search",
      query: "site:zhihu.com 三体",
    });
    expect(resolveBrowserOmniboxInput("React: useEffect")).toMatchObject({
      kind: "search",
      query: "React: useEffect",
    });
    expect(resolveBrowserOmniboxInput("https:// 报错怎么办")).toMatchObject({
      kind: "search",
      query: "https:// 报错怎么办",
    });
  });

  it("builds valid allowlisted search URLs for every configured search engine", () => {
    const query = "黑塞 悉达多";
    const encoded = encodeURIComponent(query);

    for (const engine of BROWSER_SEARCH_ENGINES) {
      const res = resolveBrowserOmniboxInput(query, engine.id);
      expect(res).not.toBeNull();
      expect(res!.kind).toBe("search");
      expect(res!.engine.id).toBe(engine.id);
      expect(res!.url).toContain(encoded);
      expect(() => normalizeAllowedWebUrl(res!.url)).not.toThrow();
    }

    expect(resolveBrowserOmniboxInput("bilibili", "baidu")?.url).toBe("https://www.baidu.com/s?wd=bilibili");
    expect(resolveBrowserOmniboxInput("bilibili", "google")?.url).toBe("https://www.google.com/search?q=bilibili");
    expect(resolveBrowserOmniboxInput("悉达多", "weread")?.url).toBe(
      `https://weread.qq.com/web/search/books?keyword=${encodeURIComponent("悉达多")}`,
    );
    expect(resolveBrowserOmniboxInput("悉达多", "douban")?.url).toBe(
      `https://search.douban.com/book/subject_search?search_text=${encodeURIComponent("悉达多")}`,
    );
    expect(resolveBrowserOmniboxInput("读书", "bilibili")?.url).toBe(
      `https://search.bilibili.com/all?keyword=${encodeURIComponent("读书")}`,
    );
    expect(resolveBrowserOmniboxInput("读书", "zhihu")?.url).toBe(
      `https://www.zhihu.com/search?type=content&q=${encodeURIComponent("读书")}`,
    );
  });

  it("strictly rejects non-HTTP/HTTPS schemes rather than searching them", () => {
    const forbidden = [
      "file:///etc/passwd",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "chrome://settings",
      "ftp://files.example.com/book.epub",
      "mailto:test@example.com",
      "custom-app://open",
    ];
    for (const input of forbidden) {
      expect(() => resolveBrowserOmniboxInput(input)).toThrow(/HTTP\/HTTPS/);
    }
  });
});

describe("Browser search engine persistence", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to default engine on unknown ids and persists valid selections", () => {
    expect(getBrowserSearchEngine("non-existent").id).toBe(DEFAULT_BROWSER_SEARCH_ENGINE_ID);

    const store = new Map<string, string>();
    const target = new EventTarget();
    const fakeWindow = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    };
    vi.stubGlobal("window", fakeWindow);

    expect(loadBrowserSearchEngineId()).toBe("bing");

    const received: string[] = [];
    const unsubscribe = subscribeBrowserSearchEngine((id) => received.push(id));

    saveBrowserSearchEngineId("google");
    expect(store.get(BROWSER_SEARCH_ENGINE_STORAGE_KEY)).toBe("google");
    expect(loadBrowserSearchEngineId()).toBe("google");
    expect(received).toEqual(["google"]);

    store.set(BROWSER_SEARCH_ENGINE_STORAGE_KEY, "invalid-engine");
    expect(loadBrowserSearchEngineId()).toBe("bing");

    unsubscribe();
    saveBrowserSearchEngineId("baidu");
    expect(received).toEqual(["google"]);
  });
});

describe("Main-process search engines, suggestions, and start page", () => {
  it("keeps main-process and renderer search engine catalogs in exact parity", () => {
    expect(SEARCH_ENGINES.map((e) => e.id)).toEqual(BROWSER_SEARCH_ENGINES.map((e) => e.id));
    for (const engine of SEARCH_ENGINES) {
      expect(resolveSearchOrUrl("三体", engine.id)?.url).toBe(
        resolveBrowserOmniboxInput("三体", engine.id)?.url,
      );
    }
  });

  it("matches instant quick-site shortcuts and builds local omnibox suggestions", () => {
    expect(matchQuickSites("baidu")[0]).toMatchObject({
      name: "百度",
      url: "https://www.baidu.com/",
    });
    expect(matchQuickSites("bili")[0]).toMatchObject({
      name: "哔哩哔哩",
      url: "https://www.bilibili.com/",
    });

    const mainLocal = buildMainLocalSuggestions("baidu", "bing");
    const rendererLocal = buildLocalOmniboxSuggestions("baidu", "bing");
    expect(mainLocal).toEqual(rendererLocal);
    expect(mainLocal[0]).toMatchObject({
      kind: "search",
      text: "baidu",
      url: "https://cn.bing.com/search?q=baidu",
    });
    expect(mainLocal[1]).toMatchObject({
      kind: "site",
      text: "百度",
      url: "https://www.baidu.com/",
    });
  });

  it("parses Bing, OpenSearch, and Bilibili suggestion payloads safely", () => {
    expect(
      parseBingSuggestions({
        AS: {
          Results: [
            { Suggests: [{ Txt: "三体小说" }, { Txt: "<b>三体</b>电视剧" }] },
          ],
        },
      }),
    ).toEqual(["三体小说", "三体电视剧"]);

    expect(parseOpenSearchSuggestions(["三体", ["三体", "三体电子书"]])).toEqual([
      "三体",
      "三体电子书",
    ]);

    expect(
      parseBilibiliSuggestions({
        code: 0,
        result: {
          tag: [{ value: "三体解说" }, { term: "三体动画" }],
        },
      }),
    ).toEqual(["三体解说", "三体动画"]);
  });

  it("merges remote suggestions with deduplication and supports endpoint fallback", async () => {
    const calls: string[] = [];
    const mockFetcher = async (url: string) => {
      calls.push(url);
      if (url.includes("suggestqueries.google.com")) {
        throw new Error("blocked");
      }
      return {
        ok: true,
        async json() {
          return {
            AS: {
              Results: [{ Suggests: [{ Txt: "baidu" }, { Txt: "baidu网盘" }, { Txt: "baidu翻译" }] }],
            },
          };
        },
      };
    };

    const terms = await fetchRemoteSearchSuggestions("baidu", "google", mockFetcher);
    expect(calls[0]).toContain("suggestqueries.google.com");
    expect(calls[1]).toContain("cn.bing.com/qsonhs.aspx");
    expect(terms).toEqual(["baidu", "baidu网盘", "baidu翻译"]);

    const merged = mergeOmniboxSuggestions("baidu", "google", terms);
    expect(merged[0]).toMatchObject({ kind: "search", text: "baidu" });
    expect(merged[1]).toMatchObject({ kind: "site", text: "百度", url: "https://www.baidu.com/" });
    expect(merged.filter((item) => item.kind === "suggest").map((item) => item.text)).toEqual([
      "baidu网盘",
      "baidu翻译",
    ]);
  });

  it("builds a start page without hardcoded Douban fallback and honors selected default engine", () => {
    const bingHtml = decodeURIComponent(buildStartPageUrl("bing").replace(/^data:text\/html;charset=utf-8,/, ""));
    expect(bingHtml).not.toContain("location.href = 'https://book.douban.com/subject_search");
    expect(bingHtml).toContain("用必应搜索，或输入网址…");
    expect(bingHtml).toContain("https://cn.bing.com/search?q={q}");

    const baiduHtml = decodeURIComponent(buildStartPageUrl("baidu").replace(/^data:text\/html;charset=utf-8,/, ""));
    expect(baiduHtml).toContain("用百度搜索，或输入网址…");
  });
});
