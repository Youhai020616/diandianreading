# 点点读书 (diandianreading) SEO & GEO 长期增长执行手册

> 本手册配合 `site/` 的静态预渲染（SSG）多路由官网架构、JSON-LD、`sitemap.xml`、`robots.txt`、`llms.txt` 与 `llms-full.txt` 使用，用于打通「站内技术地基 → 搜索引擎收录 → 站外第三方共识 → AI 引擎高频推荐」的完整闭环。

---

## 一、部署上线后 30 分钟必做清单（立竿见影）

将本次改动推送并由 Vercel 部署到 `https://diandianreading.com` 后，立即按顺序完成以下 5 件事：

### 1. 线上冒烟检查（2 分钟）
在终端执行以下检查，确认线上真实输出而非旧缓存：

```bash
# 1) 确认首页已是完整 SSG HTML（应 > 30 KB，不再是 1.4 KB 空壳）
curl -sS https://diandianreading.com/ | wc -c
curl -sS https://diandianreading.com/en/ | wc -c

# 2) 确认核心索引、双生 Markdown、RSS、Manifest、免费工具、1v1 对比与 AI 事实页均返回 HTTP 200
for p in robots.txt sitemap.xml llms.txt llms-full.txt rss.xml en/rss.xml manifest.webmanifest index.md en/index.md ai-info/ ai-info.md download/ security/ changelog/ about/ tools/ tools/kindle-to-obsidian/ compare/diandianreading-vs-obsidian-weread-plugin/ research/reading-to-obsidian-2026/ og-zh.png og-en.png; do
  echo -n "/$p -> "
  curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" "https://diandianreading.com/$p"
done

# 3) 确认 /assets/* 已启用 immutable 强缓存，且不存在路径仍返回真实 404
curl -sS -I https://diandianreading.com/nonexistent-seo-probe | head -n 5
```

### 2. Google Search Console 提交与请求索引（5 分钟）
1. 登录 [Google Search Console](https://search.google.com/search-console) 并验证 `diandianreading.com`（推荐 DNS TXT 域资源验证）。
2. 在 **Sitemaps** 提交：`https://diandianreading.com/sitemap.xml`（包含全部 46 个中英双语页面 + `llms*.txt` + 双语 RSS 共 50 个规范 URL 与 `hreflang`）。
3. 使用 **网址检查 → 请求编入索引**，优先手工触发最核心的 8 个高杠杆页面：
   - `https://diandianreading.com/` 与 `https://diandianreading.com/en/`
   - `https://diandianreading.com/ai-info/` 与 `https://diandianreading.com/research/reading-to-obsidian-2026/`
   - `https://diandianreading.com/compare/diandianreading-vs-obsidian-weread-plugin/`
   - `https://diandianreading.com/compare/diandianreading-vs-readwise-reader/`
   - `https://diandianreading.com/tools/kindle-to-obsidian/` 与 `https://diandianreading.com/tools/ai-tone-checker/`
4. 打开 [Google 富媒体搜索结果测试](https://search.google.com/test/rich-results)，抽测首页与任意指南页，确认 `SoftwareApplication`、`FAQPage`、`HowTo`、`BreadcrumbList` 无报错。

### 3. Bing Webmaster Tools（极其关键：直接影响 ChatGPT Search 索引！）（5 分钟）
1. 登录 [Bing Webmaster Tools](https://www.bing.com/webmasters)（可直接从 Google Search Console 一键导入站点）。
2. 提交 `https://diandianreading.com/sitemap.xml`。
3. 启用 **URL Submission / IndexNow**，把 16 个核心 URL 一次性推入索引队列。
> ChatGPT Search 与 Microsoft Copilot 深度依赖 Bing 索引，补齐 Bing Webmaster Tools 往往比单做 Google 更快在 AI 搜索里看到效果。

### 4. 百度搜索资源平台（5 分钟）
1. 登录 [百度搜索资源平台](https://ziyuan.baidu.com/) 验证 `diandianreading.com`。
2. 在「普通收录 → Sitemap」提交 `https://diandianreading.com/sitemap.xml`，并在「API 提交」推送中文首页、`/compare/` 与 5 篇中文指南。
> 本次升级为完整 SSG 静态 HTML 后，Baiduspider 首轮即可直接抓到完整中文正文，收录效率会比纯 CSR 提升一个量级。

### 5. 升级 GitHub 仓库元数据（3 分钟）
在 `https://github.com/Youhai020616/diandianreading` 点击右侧 **About ⚙**：
- **Description（改为中英双语，同时覆盖中文和海外检索）**：
  ```text
  点点读书 (diandianreading) · Open-source local-first desktop AI reading, bilingual EPUB, STYLE.md writing & lossless Obsidian studio (WeRead / Kindle / DeepSeek Harness)
  ```
- **Website**：保持 `https://diandianreading.com/`
- **Topics（在现有 14 个基础上可补充）**：`obsidian-notes`, `bilingual-reading`, `local-first`, `knowledge-management`, `markdown`, `book-notes`
- **Social Preview**（Settings → General → Social preview）：直接上传仓库里刚生成的 `site/public/og-zh.png`（1200×630）。
- **开启 GitHub Discussions**（Settings → General → Features → Discussions）：建立 Q&A 和工作流分享板块，GitHub Discussions 的长尾问答页极易被 Google 和 AI 搜索引擎引用。

---

## 二、实体一致性规范（彻底解决“点点读书”重名碰撞）

由于中文搜索中存在「点点阅读（网文 App）」「点点穿书」「點點閱」「十点读书」等近名产品，所有对外文章、简介、视频简介、目录提交页请统一使用以下标准实体锚点：

- **标准中文实体**：`点点读书（diandianreading）— 免费开源（MIT）的跨平台桌面端 AI 读书与 Obsidian 创作工作台`
- **标准英文实体**：`diandianreading (点点读书) — Free, open-source (MIT), local-first desktop studio for AI co-reading, bilingual EPUB, and lossless Obsidian export`
- **固定外链组合**：主站 `https://diandianreading.com/` + GitHub `https://github.com/Youhai020616/diandianreading`

---

## 三、平台合规与风控红线（避免删帖的关键原则）

不同社区对书源的合规容忍度差异极大，发帖前务必遵守：

| 平台类型 | 核心卖点（主推） | 避坑红线（切勿踩雷） |
| :--- | :--- | :--- |
| **海外社区**（Reddit `r/ObsidianMD`、`r/ereader`、`r/opensource`、Hacker News、Product Hunt、AlternativeTo） | Local-first MIT 开源、Obsidian 受管区块无损合并（`diandian_id` 改名追踪）、本地沙盒双语 EPUB（DeepL/LLM 缓存）、Kindle `My Clippings.txt` 导入、透明 `STYLE.md` 去 AI 味、Electron + DeepSeek Harness 进程隔离安全架构；**诚实提前说明目前 UI 为中文** | **绝对不要在标题或正文突出 Z-Library**（Reddit / HN / Product Hunt 对影子书源零容忍，极易秒删或封号） |
| **中文效率社区**（少数派、小众软件、V2EX、知乎、掘金、B站、小红书） | 解决 6 个工具割裂痛点、微信读书书架与划线同步 + 无损合并 Obsidian、本地 EPUB 中英逐段对照、AI 跨书「碰一碰」、`STYLE.md` 去 AI 味写作 + 小红书 3:4 真实书封配图、拉绳夜灯等极客体验 | 对搜书环节克制表述为「内置书源组件、登录个人账号使用、不托管任何版权内容」，把重心放在阅读、AI 伴读、写作与 Obsidian 沉淀闭环 |

---

## 四、高权重站外信源播种路线图（决定 GEO 推荐率）

大模型做工具推荐的核心机制是**跨站权威共识（Co-occurrence & Citations）**。按实测 AI 引擎高频引用权重排序，建议分 4 周稳步推进：

### 第 1 周：种子引爆（拿第一批真实 Star 与高权重评测）
1. **V2EX「分享创造」**（首发模板见 `docs/launch-templates.md`）
2. **小众软件（appinn.com）投递 + 论坛发帖**（实测在“微信读书 Obsidian”“开源读书工具”类中文 AI 搜索中引用权重极高）
3. **知乎回答 2 个高搜索量长青问题**（微信读书导出 Obsidian / 开源本地双语 EPUB 阅读器）

### 第 2 周：深度长青信源（中文 GEO 压舱石）
4. **少数派 Matrix 投稿**：深度方法论文章（完整工作流 + 对比表 + 真实截图），少数派文章在 Google、百度、Kimi、DeepSeek 联网搜索中的生命周期长达数年。
5. **B站 / 小红书演示短视频**：用 `docs/media/` 已有动图素材剪一条 60–90 秒全流程实录（拉灯绳切夜读 → 微信读书共读 → 问点点跨书碰撞 → 生成 3:4 书封图 → 一键无损导 Obsidian），在简介和置顶评论放 `diandianreading.com` 和 GitHub 链接。

### 第 3 周：海外开源生态与目录页（英文 GEO 起飞）
6. **Reddit `r/ObsidianMD` & `r/opensource`**（严格使用合规模板）
7. **AlternativeTo 提交产品页**：把 `diandianreading` 关联为 **Readwise Reader**、**Calibre**、**Obsidian** 读书工作流和 **Koodo Reader** 的开源替代方案（AlternativeTo 是 ChatGPT/Perplexity 回答“alternative to X”时最常引用的信源之一！）。
8. **GitHub Awesome 列表提交 PR**：
   - `awesome-obsidian`（Reading / Highlights Sync 分类）
   - `awesome-deepseek` / DeepSeek Harness 生态展示
   - `awesome-electron` / `awesome-open-source-apps`

### 第 4 周：复盘与长尾加码
9. 根据 Google Search Console 与 Umami（`stats.freepost.io`）里真实冒出来的搜索词，在 `site/src/guides-zh.ts` 与 `site/src/guides-en.ts` 继续增补 2–3 篇高需求专题（例如「Kindle My Clippings.txt 整理导出 Obsidian 指南」「macOS 未签名开源应用安全打开与校验指南」「用本地 Ollama 跑免费离线 AI 伴读」）。

---

## 五、每两周一次的 SEO / GEO 追踪评测清单

建立一张简单记录表，每两周在无痕窗口分别测试 **Google、ChatGPT Search、Perplexity、DeepSeek 联网、Kimi** 对以下 10 个查询的结果（记录：① 是否出现点点读书、② 排第几位、③ 引用的是官网还是第三方来源）：

**中文 5 题**：
1. `点点读书`（检验是否稳定排消歧第 1 且描述准确）
2. `微信读书 划线 导出 Obsidian 开源 工具`
3. `开源 本地 EPUB 中英双语对照 阅读器`
4. `读书笔记 去AI味 写书评 小红书配图 工具`
5. `Z-Library 一键传微信读书 桌面端`

**英文 5 题**：
6. `diandianreading`
7. `WeRead highlights to Obsidian lossless sync`
8. `open source desktop AI EPUB reader Obsidian export`
9. `bilingual Chinese English EPUB reader DeepL local cache`
10. `DeepSeek Harness Electron open source example`

---

## 六、日常发版维护规范（零漂移）

以后每次发布新版本时：
1. 只需修改 `site/src/siteConfig.ts` 中的 `VERSION` 与 `SITE_UPDATED_AT`。
2. 在 `site/` 下运行：
   ```bash
   pnpm run check
   ```
   一条命令自动完成 TypeScript 严格检查、客户端构建、16 路由静态预渲染、`robots.txt`/`sitemap.xml`/`llms.txt`/`llms-full.txt` 生成，以及全套 12 项 SEO/GEO 自动化质检。
3. 若更换了首图或品牌视觉，在仓库根目录运行 `node site/scripts/generate-og.mjs` 即可一键重绘中英 `1200×630` OG 封面图。
