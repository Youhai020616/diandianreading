# 点点读书 (diandianreading) 站外首发稿件模板包

> 以下 6 份稿件覆盖 **V2EX、小众软件、少数派、知乎（2 篇高意图问答）、Reddit（英文合规版）**，全部基于 `v2.0.0-beta.6` 真实功能编写，统一品牌实体锚点（`点点读书 (diandianreading)`），可直接按需微调个人口吻后发布。
>
> 建议配图全部可直接使用仓库已有素材：`docs/media/hero_zh.gif`、`docs/screenshots/workspace-overview.png`、`docs/screenshots/feature-3-reader.png`、`docs/screenshots/feature-4-ask.png`、`docs/screenshots/feature-5-visual.png`、`docs/screenshots/feature-6-obsidian.jpg`、`site/public/og-zh.png`、`site/public/og-en.png`。

---

## 模板 1：V2EX（节点：分享创造）

**推荐标题（二选一）**：
- `开源了一个本地优先的个人读书创作工作台「点点读书」：微信读书/Kindle + 双语 EPUB + AI 跨书伴读 + 无损导出 Obsidian`
- `为了不再在 6 个软件之间反复切，我基于 Electron + DeepSeek Harness 开源了「点点读书」桌面工作台`

**正文**：

平时看书记笔记，一直觉得链路太割裂了：找书一个地方、传进微信读书或 Kindle 一个步骤、读英文原版想逐段对照翻译又得开别的工具、想让 AI 结合我以前划过的书聊一聊只能疯狂复制粘贴、AI 写完的书评一股“总而言之/不仅如此”的 AI 腔、想发小红书还要再开排版软件抠书封、最后同步进 Obsidian 还老怕把我手写的双链给覆盖了。

干脆用 **Electron + React 19 + 本地 SQLite FTS5 + DeepSeek Harness SDK** 做了个免费开源（MIT）的桌面工作台——**点点读书（diandianreading）**，目前发到了 `v2.0.0-beta.6`，支持 **macOS（Apple Silicon / Intel）、Windows x64 和 Linux AppImage**。

官网（含各平台直链下载）：https://diandianreading.com/
GitHub 源码（MIT）：https://github.com/Youhai020616/diandianreading

### 核心做了什么？

1. **一桌打通读与存**：
   - 右侧是独立 Cookie 分区的内置浏览器，可以直接读微信读书网页版、看豆瓣评分、开小红书/公众号后台；左侧内置基于 `foliate-js` 的本地 EPUB 阅读器，支持 **DeepL / 大模型逐段中英互译（译文本地缓存不重复扣费）**、5 色划线和 9 套纸张配色。
   - 也内置了书源组件和传书通道（登录你自己的账号使用）：扫码开通微信读书传书通道一键传书，或用系统钥匙串加密的 SMTP 推送到 Kindle，不用装命令行环境。
2. **微信读书 / Kindle → Obsidian 无损合并（我最在意的一块）**：
   - 内置微信读书书架与划线增量同步 + Kindle `My Clippings.txt` 导入，全部汇聚到本地 SQLite FTS5 支持中英文全文检索。
   - 导出 Obsidian 时用 `<!-- diandian:start --> ... <!-- diandian:end -->` 受管区块无损合并，并用 frontmatter `diandian_id` 跟踪改名和移动目录——你在受管区块外手写的双链和思考永久保留；遇到老文件有非受管手改，自动写出 `.diandian-conflict.md`，绝不静默覆盖。
3. **AI 伴读「问点点」+ 去 AI 味写作 `STYLE.md`**：
   - 能直接读右侧正在看的页面（微信读书网页版这种 canvas/图片渲染页在 macOS 上用原生 Vision OCR 本地识别），检索你本地书库旧划线做跨书对照。
   - 创作工作台保留 AI 原稿和你的每次修改，自动从你的改稿 diff 里提炼写作偏好，经你确认后写进本地明文 `STYLE.md`；定稿后可离线 2x Retina 烘焙 3:4（1080×1440）真实书封配图。
4. **给 V 友的架构与安全边界说明**：
   - AI 能力全是基于 **DeepSeek Harness** 写的 5 个原生 Cordis 插件（`plugins/` 目录下），跑在独立 Node 24 子进程里，通过 `127.0.0.1` 随机端口 + 24 字节随机 Bearer Token 本地桥通信。
   - 防间接提示词注入：默认在 overlay 与 `runtime-safety` 守卫两层彻底禁用 `bash/pwsh/write/edit/workflow`，提供 `plan`（只读）/ `confirm` / `auto` 三档权限，API Key 全走 Electron `safeStorage` 系统钥匙串加密。详见仓库 `SECURITY.md` 和 [插件与安全架构说明](https://diandianreading.com/guides/deepseek-harness-plugins/)。
   - 模型支持 DeepSeek 或任意 OpenAI 兼容接口（本地 Ollama 也能接）。

顶部做了根可以拉的吊灯灯绳，拉一下带物理音效切换夜读模式，算一点个人执念。

目前还在 beta 阶段（Mac 安装包暂未做 Apple 公证，DMG 里附了打开说明），欢迎各位提 Issue、拍砖，或者分享你们自己的阅读 + Obsidian 工作流！

---

## 模板 2：小众软件（appinn.com 投稿 / 论坛推荐）

**推荐标题**：
`点点读书（diandianreading）- 把搜书、传微信读书/Kindle、本地双语 EPUB、AI 跨书伴读、小红书书封配图与无损导出 Obsidian 收进同一张书桌[macOS/Win/Linux · 开源]`

**正文**：

**点点读书（diandianreading）** 是一款免费开源（MIT 协议）、本地优先的跨平台桌面端个人读书与创作工作台，支持 macOS（Apple Silicon & Intel）、Windows 和 Linux。

简单来说，它试图把深度读者平时散落在五六个软件里的动作合并到一个窗口里：**找书 → 传微信读书 / Kindle → 双语阅读与划线 → AI 跨书伴读 → 去 AI 味写书评 & 做小红书 3:4 书封配图 → 一键无损导出 Obsidian**。

> 注：它是一款桌面端开源工具，和手机应用商店里的网文类「点点阅读」没有关系。

### 几个用起来非常顺手的细节

- **拉一下顶部的灯绳切夜读模式**：窗口顶部悬着一盏可拖拽拉绳的吊灯，拉一下伴随清脆的钨丝灯开关声进入暗黑夜读主题。
- **不装命令行也能一键传微信读书 / Kindle**：安装包直接内置书源组件与独立运行时。登录自己的账号搜书、右侧直看豆瓣评分；针对网页版微信读书没有上传按钮的痛点，首次传书扫码开通通道后就能直接把 EPUB / PDF / MOBI / AZW3 / TXT 送进书架，也支持钥匙串加密的 Kindle 邮件推送。
- **右侧读微信读书，左侧本地逐段中英双语 EPUB**：本地 EPUB 阅读器支持自动识别中英文，调用 DeepL 或你配置的大模型做逐段对照翻译，且译文本地缓存不重复计费；支持 5 色划线、9 套护眼纸张主题。
- **记住你旧划线的 AI 伴读 + 会进化的 `STYLE.md`**：微信读书、Kindle（`My Clippings.txt`）与本地 EPUB 的划线统一存在本机 SQLite FTS5 里。右侧「问点点」能直接看你当前读的页（macOS 支持本地 OCR 读微信读书图片页），也能翻你过去读过的书做跨书对照。改稿时自动从你的手工修改里提炼写作习惯写入 `STYLE.md`，治好千篇一律的“AI 腔”。
- **离线生成 3:4 小红书真实书封配图**：定稿后 4 套版式 + 5 套配色自动匹配真实书封，离线渲染 1080×1440 高清卡片，直接复制富文本贴进右侧打开的小红书长文或公众号后台。
- **不会覆盖手稿的 Obsidian 导出**：支持微信读书书架与划线增量同步；导出 Obsidian 时只更新 `<!-- diandian:start -->` 到 `<!-- diandian:end -->` 受管区块，你在区块外手写的双链笔记和重命名移动全都会保留，异常手改自动生成 `.diandian-conflict.md` 冲突副本。

### 获取与体验
- 官网与国内加速下载：https://diandianreading.com/
- 完整场景指南（含微信读书导 Obsidian、双语 EPUB、方案对比）：https://diandianreading.com/guides/
- GitHub 开源地址：https://github.com/Youhai020616/diandianreading
- 费用说明：软件免费开源，本地阅读、划线、配图与 Obsidian 导出全离线免费；AI 伴读与翻译按你自带的 DeepSeek / OpenAI 兼容 API Key 或 DeepL 计费。

*(配图建议：`docs/media/hero_zh.gif` + `docs/screenshots/feature-3-reader.png` + `docs/screenshots/feature-5-visual.png` + `docs/screenshots/feature-6-obsidian.jpg`)*

---

## 模板 3：少数派 Matrix（深度工作流长文）

**推荐标题**：
`从 6 个工具收进一张书桌：我用开源的「点点读书」搭了一套本地优先的阅读、AI 伴读与 Obsidian 闭环`

**正文结构与可直接发布正文**：

### 为什么我放弃了“拼装式”读书工作流？

过去几年，我认真读完一本书并产出读书笔记的过程，几乎是一场跨软件体力活：
1. 在网页或命令行里找书；
2. 折腾怎么把电子书送进微信读书或 Kindle；
3. 读英文原版或难啃的非虚构时，一边看一边复制段落贴进 ChatGPT 问背景；
4. 读完后想写点东西，AI 给出的初稿满屏都是“不仅如此”“发人深省”；
5. 想顺手配两张发小红书或博客的卡片，又得打开设计软件找高清书封、调 3:4 排版；
6. 最后靠同步插件把划线导进 Obsidian，却发现自己在旧笔记里手写的双链和改过的目录又得重新整理。

工具本身个个优秀，但真正的损耗藏在**上下文断裂**里：你读到一半时的灵感、半年前在另一本书里划过的反例、以及你改稿时删掉的套话，从来没有沉淀在同一个系统里。

为了解决这个问题，我把整条链路收进了自己开源的桌面应用——**点点读书（diandianreading）**（MIT 协议，支持 macOS / Windows / Linux，官网 [diandianreading.com](https://diandianreading.com/)）。这篇文章不讲虚的，直接拆解这套本地优先工作流是怎么跑通五个核心环节的。

### 一、输入与阅读：微信读书网页版 + 本地双语 EPUB 双引擎

并不是所有书都适合同一种读法。中文通俗社科我更习惯同步到微信读书或 Kindle 用碎片时间读，而英文原版书或专业资料则希望完全离线留在电脑里慢慢啃。

点点读书把两种体验放进了左右分栏：
- **右侧是按站点隔离 Cookie 的内置浏览器**：直接打开微信读书网页版、豆瓣书评、小红书与公众号后台。需要传书时，内置开源书源组件支持登录个人账号搜书，首次传微信读书扫码开通通道即可一键送进书架，也支持钥匙串加密的 Kindle 邮件推送（详细流程可看 [搜书与传书指南](https://diandianreading.com/guides/zlibrary-to-weread-kindle/)）。
- **左侧是沙盒化的本地 EPUB 阅读器**：基于 `foliate-js`，剥离一切章节脚本与外网请求。开启双语对照后，自动识别原文语种并调用 DeepL 或大模型逐段翻译，**译文直接缓存在本机**，重读不重复扣费。配合 5 色划线和 9 套纸张配色，沉浸感很好（详见 [本地双语 EPUB 指南](https://diandianreading.com/guides/bilingual-epub-reader/)）。

*(插入截图：`docs/screenshots/feature-3-reader.png` 和 `docs/screenshots/feature-3-reader-themes.jpg`)*

### 二、AI 伴读：别让 AI 替你读书，让它替你“记得你读过什么”

市面上很多 AI 阅读工具都在做“一键总结全书”，但我觉得那恰恰毁掉了阅读的乐趣。真正有用的 AI 伴读应该做两件事：**看得见你正在读哪一页**，以及**记得你过去划过什么**。

点点读书把微信读书同步来的划线、Kindle `My Clippings.txt` 导入的摘录、以及本地 EPUB 的 5 色划线，统一存进本机 **SQLite FTS5** 全文索引数据库。
- 当你在右侧看微信读书网页版时，遇到 canvas 图片式渲染拿不到 DOM 文本的页面，macOS 会先用本机原生 Vision OCR 读出这一屏交给 AI 伴读「问点点」；
- 一键点「和我读过的书碰一碰」，它会自动检索你的旧划线库，把当下这段话和你半年前读过的另一本书并排对照；
- 写专题研究时，还可以把几本书、网页和草稿放进同一个「主题空间」一起作为上下文。

*(插入截图：`docs/screenshots/feature-4-ask.png`)*

### 三、从“AI 腔”到 `STYLE.md`：把改稿习惯沉淀成明文资产

很多人抱怨 AI 写的书评不能发，因为每次都要写几百字 Prompt 教它“别用排比、别说总而言之”。

在点点读书的创作工作台里，AI 初稿和你的每一次手工修改都会作为**不可变版本链**保留下来。每次保存修改，系统会比对“AI 写了什么”和“你亲手删改了什么”，从中提炼出具体的写作偏好建议（比如“少用抽象总结句、保留口语转折、观点先给反直觉案例”），**经你逐条确认后写入本地明文文件 `STYLE.md`**。以后每轮写作前由插件热挂载，越改越像你本人。

定稿之后，可以在视觉工坊里挑 4 套版式和 5 套配色，自动匹配真实书封，在断网沙盒里离屏烘焙 2x Retina 清晰度的 **1080×1440（3:4）小红书配图**，或直接复制带层级的富文本贴进公众号后台（详见 [去 AI 味写作与配图指南](https://diandianreading.com/guides/ai-reading-writing-xiaohongshu/)）。

*(插入截图：`docs/screenshots/feature-5-visual.png`)*

### 四、知识沉淀：真正不覆盖手稿的 Obsidian 无损导出

对 Obsidian 重度用户来说，最怕自动化导出把精心维护的双链和目录结构搞乱。点点读书在 `v2.0.0-beta.6` 重点升级了微信读书书架同步与 Obsidian 无损导出机制：
1. **改名与移动追踪**：每篇导出笔记都带有 frontmatter `diandian_id`，哪怕你在 Obsidian 里改了文件名或挪进别的子目录，下次导出依然能精准定位原文件，不会生成重复副本。
2. **受管区块无损合并**：导出只更新 `<!-- diandian:start -->` 与 `<!-- diandian:end -->` 之间的同步内容，你在区块外写的双链 `[[...]]`、MOC 索引和个人反思纹丝不动。
3. **非破坏性冲突保护**：遇到历史文件存在非受管手工改动时，自动写出 `.diandian-conflict.md` 冲突副本，绝不静默覆盖。

*(插入截图：`docs/screenshots/feature-6-obsidian.jpg`)*

### 五、坦诚说一句：它适合谁，不适合谁？

我也在官网放了一份完整的 [方案对比与选型清单](https://diandianreading.com/compare/)：
- **适合你**：同时用微信读书/Kindle + Obsidian，喜欢把读书思考沉淀成文章、图文或常青笔记，且在意本地 SQLite/Markdown 数据主权。
- **不适合你**：纯手机端阅读党、只需管理上万本藏书格式转换（请继续用 Calibre），或只想找全托管月付 SaaS 不愿自配 API Key 的用户。

点点读书以 MIT 协议完全开源，安装包内置运行时无需配置命令行环境，欢迎体验并在 GitHub 交流：
- 官网下载与完整指南：https://diandianreading.com/
- GitHub 源码与安全说明：https://github.com/Youhai020616/diandianreading

---

## 模板 4：知乎高意图问答 A（微信读书导出 Obsidian 类问题）

**适配问题**：
- 「如何将微信读书的笔记和划线导出到 Obsidian？」
- 「微信读书导出 Obsidian 有哪些好用的开源工具或插件？」

**正文**：

如果你的需求非常纯粹——**只把微信读书里的划线同步进 Obsidian**，最成熟轻便的方案依然是 Obsidian 社区插件 **`obsidian-weread-plugin`**，扫码即可把书架和划线拉进 Vault，自定义模板也很成熟。

但如果你和我一样，在同步之外还会遇到下面几个痛点：
1. 书不止在微信读书里——还有 **Kindle（`My Clippings.txt`）** 和 **本地英文原版 EPUB**，希望统一汇总检索后再导出 Obsidian；
2. 每次同步到 Obsidian，总担心把自己在笔记里**手写的双链思考、改过的目录/文件名**弄乱或覆盖；
3. 导出之前，还想让 AI 结合我过去读过的书做**跨书碰撞**，甚至顺手整理成书评或小红书 3:4 书封配图。

那可以看看我们开源的一款免费桌面端工作台——**点点读书（diandianreading）**（MIT 协议，支持 macOS / Windows / Linux）：

### 它在「微信读书 → Obsidian」环节具体怎么做的？

1. **微信读书书架与划线增量同步 + 去重**：在右侧内置浏览器登录微信读书网页版后，可一键同步书架与笔记本，自动识别新增/更新/已同步状态并去重写入本机 SQLite FTS5 数据库（同时支持导入 Kindle `My Clippings.txt` 与本地 EPUB 划线）。
2. **受管区块无损合并（不覆盖手写笔记）**：导出到 Obsidian 时，只增量更新 `<!-- diandian:start -->` 到 `<!-- diandian:end -->` 之间的内容；你在区块外手写的感悟、双链和标签完全保留。
3. **改名追踪 + 冲突副本防覆盖**：通过 frontmatter 的 `diandian_id` 追踪你在 Obsidian 里的改名和目录移动；如果旧文件存在非受管手工改动，会另存一份 `.diandian-conflict.md` 冲突副本，绝不静默覆盖。
4. **模板与索引完备**：支持 5 色划线自动映射为 Obsidian Callout、自动生成书架总览索引、支持自定义变量模板（进度/时长/微信读书直链/书评等）以及同步后自动推送 Obsidian。

完整的分步操作截图和方案对比我整理在了这里，按需自取：
- 微信读书无损导出 Obsidian 完整指南：https://diandianreading.com/guides/weread-to-obsidian/
- 点点读书 vs 微信读书插件 / Readwise / Calibre 对比：https://diandianreading.com/compare/
- GitHub 开源源码（MIT）：https://github.com/Youhai020616/diandianreading

---

## 模板 5：知乎高意图问答 B（开源本地双语 EPUB 阅读器 / AI 伴读类问题）

**适配问题**：
- 「有哪些好用的开源本地 EPUB 阅读器？最好支持中英双语对照和 AI 伴读」
- 「电脑上看英文原版 EPUB，怎么实现逐段双语对照还能导出 Obsidian？」

**正文**：

看英文原版 EPUB 如果靠“浏览器打开 + 翻译插件”，经常会遇到分页错乱、换页重复翻译扣费、划线和笔记散落在阅读器里导不出来的问题。

如果希望**完全本地优先、免费开源（MIT）、支持逐段中英双语对照又能接 AI 伴读和 Obsidian**，推荐试一下 **点点读书（diandianreading）**（macOS / Windows / Linux 桌面客户端）：

- **真正的逐段双语对照 + 本地译文缓存**：内置基于 `foliate-js` 的本地 EPUB 阅读器（无脚本安全沙盒，防恶意电子书脚本和压缩炸弹），自动识别原文是中文还是英文，支持调用 **DeepL 或任意 OpenAI 兼容大模型（DeepSeek / GPT / 本地 Ollama 等）** 逐段互译，**译文缓存在本地磁盘**，回头重读秒开不重复花钱。
- **长时段阅读体验**：支持单双栏切换、目录与脚注跳转、5 色划线、即时划词翻译、9 套护眼纸张主题（白纸/暖纸/Solarized/Nord 等）和日夜模式。
- **跨书 AI 伴读**：所有划线存本机 SQLite FTS5，选中任意一段可直接问右侧 AI 伴读，它还能检索你以前读过的其他书（包括微信读书和 Kindle 导入的划线）做跨书对照。
- **一键无损导出 Obsidian**：5 色划线直接映射为 Obsidian Callout，受管区块无损合并，不覆盖你的手写笔记。

软件本身免费开源，如果只读本地 EPUB、划线和导出 Obsidian，**不需要填任何 API Key，完全离线免费可用**。

- 双语 EPUB 阅读器详细图文介绍：https://diandianreading.com/guides/bilingual-epub-reader/
- 官网安装包下载：https://diandianreading.com/#download
- GitHub 开源仓库：https://github.com/Youhai020616/diandianreading

---

## 模板 6：Reddit（`r/ObsidianMD` / `r/opensource` — 100% 合规英文首发帖）

> ⚠️ **风控提示**：本模板已刻意避开所有易触发 Reddit 版规的敏感词，完全聚焦于 **local-first MIT open-source desktop app、lossless Obsidian managed-block sync、bilingual EPUB reader、Kindle `My Clippings.txt`、STYLE.md & security sandbox**，并坦诚提前说明目前 App UI 为中文。

**Recommended Title (`r/ObsidianMD`)**:
`I built a free, MIT open-source local-first desktop reading & writing workbench with lossless Obsidian export (managed-block merge + rename tracking + bilingual EPUB + Kindle/WeRead sync)`

**Body**:

Hey everyone,

I love Obsidian as my long-term knowledge vault, but I kept hitting two pain points in my reading workflow:

1. Highlights were fragmented across local EPUBs, Kindle `My Clippings.txt`, and WeRead—and syncing back to Obsidian always made me nervous about breaking renamed files or overwriting my own handwritten wikilinks.
2. When drafting book notes or reviews with an LLM, it never knew my past highlights and always defaulted to generic AI-sounding prose.

So I built and open-sourced **diandianreading (点点读书)** under the MIT license—a local-first Electron + SQLite FTS5 desktop studio for **macOS, Windows, and Linux**.

**Full disclosure upfront:** the desktop app UI labels are currently in **Chinese**, while the local EPUB reader, bilingual EN↔ZH translation, SQLite full-text search, AI Q&A, and Obsidian Markdown export all work seamlessly with English books and notes. (An English UI is something I'd love community feedback on!)

### What might be interesting to Obsidian users:

- **Lossless Obsidian export (no silent overwrites):**
  - Every exported note includes a frontmatter `diandian_id`, so if you rename the file or move it into a subfolder inside your vault, future exports still find and update the right file instead of creating duplicates.
  - Updates write strictly inside a managed block (`<!-- diandian:start -->` … `<!-- diandian:end -->`), leaving your own commentary, MOCs, and `[[wikilinks]]` untouched.
  - If an older unmanaged file was edited by hand, it writes a `.diandian-conflict.md` copy instead of overwriting your work.
  - Supports custom template variables, 5-color highlight-to-Callout mapping, optional Bookshelf Index generation, and Daily Notes integration.
- **Unified local SQLite FTS5 reading library:**
  - Read local EPUBs in a scriptless sandboxed iframe reader with paragraph-level EN↔ZH translation (DeepL or any OpenAI-compatible model, locally cached so re-reading doesn't re-bill).
  - Import Kindle `My Clippings.txt` and sync WeRead shelves/highlights into the same local SQLite database.
- **Cross-book AI companion + transparent `STYLE.md`:**
  - Ask the AI to compare what you're reading against past highlights in your local SQLite library.
  - Keeps immutable AI/human draft revisions and distills your real edit diffs into a plain-text `STYLE.md` file (only after you confirm each habit).
- **Security & privacy boundary (for fellow skeptics):**
  - Strictly local-first SQLite + Markdown, BYO API key (DeepSeek or any OpenAI-compatible endpoint, including local Ollama) encrypted via OS keychain (`safeStorage`).
  - The AI runtime runs in an isolated Node 24 subprocess (built on DeepSeek Harness plugins) with `bash`/`write`/`edit`/`workflow` disabled by default to defend against indirect prompt injection from books/web pages (`SECURITY.md` documents the full threat model).

**Links:**
- English overview & downloads: https://diandianreading.com/en/
- Lossless WeRead/Kindle → Obsidian guide: https://diandianreading.com/en/guides/weread-to-obsidian/
- Honest comparison vs Obsidian plugins / Readwise / Calibre: https://diandianreading.com/en/compare/
- GitHub (MIT): https://github.com/Youhai020616/diandianreading

Happy to answer any questions about the lossless merge algorithm, local SQLite FTS5 setup, or Electron/plugin sandboxing—and feedback on what would make an English UI version most useful to you is very welcome!
