<div align="center">
  <img src="build/icons/256x256.png" width="108" height="108" alt="点点读书 Logo" />
  <h1>点点读书 · diandianreading</h1>
  <p><strong>开源跨平台桌面端个人读书、AI 伴读与创作发布工作台（macOS · Windows · Linux · MIT）</strong></p>
  <p>把「找书 · 传微信读书/Kindle · 双引擎沉浸共读 · AI 伴读 · 划线碰撞 · 去 AI 味写作 · 小红书视觉出图 · 无损导出 Obsidian」收进同一张书桌。</p>
  <p>
    <a href="https://diandianreading.com/">官网</a> ·
    <a href="https://diandianreading.com/download/">下载安装包</a> ·
    <a href="https://diandianreading.com/guides/">场景指南</a> ·
    <a href="https://diandianreading.com/tools/">免费在线工具</a> ·
    <a href="https://diandianreading.com/compare/">方案对比</a> ·
    <a href="https://diandianreading.com/ai-info/">AI 事实页</a> ·
    <strong>简体中文</strong> ·
    <a href="./README.en.md">English</a> ·
    <a href="./SECURITY.md">安全策略</a>
  </p>
</div>

---

<p align="center">
  <img src="docs/media/hero_zh.gif" width="900" alt="点点读书：搜书、传到微信读书或 Kindle、划线、小红书配图、导出 Obsidian" />
</p>

## 为什么做点点读书？

大多数深度读者的日常被切碎在六七个彼此割裂的工具里：去书源网站找书、想办法传进微信读书或 Kindle、一边看书一边把段落复制进聊天窗口问 AI、忍受满屏套话的「AI 腔」总结、手动去排版工具做小红书配图，最后还要再整理一份塞进 Obsidian。

```mermaid
flowchart LR
  A["搜书与传书<br/>Z-Library · 微信读书 · Kindle"] --> B["双引擎沉浸共读<br/>右侧网页阅读 + 本地双语 EPUB"]
  B --> C["划线与跨书碰撞<br/>SQLite FTS5 · 主题空间 · 小金毛偶遇"]
  C --> D["去 AI 味创作工作台<br/>不可变版本链 · 自动进化 STYLE.md"]
  D --> E["多形态成果输出<br/>小红书 3D 书封配图 · 套卡 · Obsidian"]
```

---

## 主要功能

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/search_zh.gif" width="420" alt="搜书：按书名、作者或 ISBN" /><br />
      搜书：按书名、作者或 ISBN
    </td>
    <td align="center" width="50%">
      <img src="docs/media/send_zh.gif" width="420" alt="传到微信读书或 Kindle" /><br />
      传到微信读书或 Kindle
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/reader_zh.gif" width="420" alt="中英对照阅读" /><br />
      中英对照阅读
    </td>
    <td align="center" width="50%">
      <img src="docs/media/notes_zh.gif" width="420" alt="划线、笔记、导出 Obsidian" /><br />
      划线、笔记、导出 Obsidian
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/ask_zh.gif" width="420" alt="AI 伴读「问点点」" /><br />
      AI 伴读「问点点」
    </td>
    <td align="center" width="50%">
      <img src="docs/media/studio_zh.gif" width="420" alt="小红书配图工坊" /><br />
      小红书配图工坊
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/media/guard_zh.gif" width="420" alt="三档权限：只读规划、安全确认、全自动" /><br />
      三档权限：只读规划、安全确认、全自动
    </td>
    <td align="center" width="50%">
      <img src="docs/media/pet_zh.gif" width="320" alt="桌面小金毛" /><br />
      桌面小金毛
    </td>
  </tr>
</table>

### 1. 搜书与下载
- 安装包已内置书源组件，不用另装命令行工具。
- 在右侧内置浏览器登录一次 Z-Library，登录状态会自动同步过来；之后可按书名、作者、ISBN 搜索，按格式和排序筛选，浏览推荐、热门和收藏书单，并随时看到当天剩余的下载次数。
- 书籍详情页可一键在右侧打开豆瓣评分和书评。

### 2. 一键传到微信读书或 Kindle
- 下载好的 EPUB / PDF / MOBI / AZW3 / TXT 可一键传进微信读书书架。网页版微信读书没有传书接口，第一次传书时会弹出二维码，用微信扫一下即可开通，扫完自动接着上传刚才那本书。
- 也可以通过自己的发件邮箱推送到 Kindle，授权码保存在本机。

### 3. 两种阅读方式，内置中英互译
- **右侧内置浏览器**：直接读微信读书网页版，也内置豆瓣、小红书、公众号后台等入口，不同账号的 Cookie 互相隔离。选中文字可一键存为笔记、发给问点点或写进草稿。
- **本地 EPUB 阅读器**：不传微信读书也能在应用里读，支持字体、字号、行距、单双栏、目录和脚注；可逐段中英互译（自动识别原文语言，用 DeepL 或你配置的大模型翻译，译文缓存在本地）。
- **阅读体验**：选中文字可以划线（5 种颜色）、写想法、复制、翻译或发给问点点；日夜模式、9 套配色（白纸、暖纸、Solarized、Nord 等）和纸张质感可以随时切换。

<p align="center"><img src="docs/screenshots/feature-3-reader-themes.jpg" width="780" alt="阅读器：划词工具条、日夜模式、9 套配色与纸张质感" /></p>

### 4. AI 伴读「问点点」
- 能读你右侧正在看的页面；微信读书网页版这类图片式渲染的页面，会先在本机用 macOS 自带的文字识别读出这一屏。
- 能检索你书库里的旧划线和想法，做跨书对照和讲解；常用动作一键发起，如「和我读过的书碰一碰」「按我的口吻写小红书长文」「给当前草稿加论据 & 去 AI 味」。
- 可以把几本书、网页和草稿放进同一个主题空间，问点点会把整组材料当作上下文。
- 权限分三档：只读规划、安全确认、全自动。

### 5. 从读书笔记到小红书、公众号
- 阅读笔记里的单条划线可一键写入草稿，也可以让 AI 读完一本书的全部划线和想法，起草一篇书评初稿。
- 创作工作台保留 AI 原稿和你的每一次修改，随时可以对照；保存修改后，会从你的改动里提炼写作习惯，经你确认后写进 `STYLE.md`，之后 AI 按你的口吻来写。
- 定稿后可生成小红书 3:4 配图（1080×1440，4 种版式、5 套配色，自动匹配真实书封），或复制带标题、引用、列表格式的富文本，在右侧内置浏览器打开的小红书「写长文」或公众号后台粘贴发布。书库还能生成月度阅读海报。

### 6. 一键导出到 Obsidian，搭建个人读书知识库
- 划线和想法存在本机 SQLite，支持中英文全文检索；内置微信读书书架/划线增量同步，Kindle 的 `My Clippings.txt` 也能导入进来，自动去重。
- 选好 Obsidian 笔记库后，一本书的笔记、书架总览索引或草稿可一键导出为 Markdown。支持 `<!-- diandian:start -->` 受管区块无损合并与 `diandian_id` 改名/移动追踪；如果历史文件存在非受管手工改动，会另存一份 `.diandian-conflict.md`，永不覆盖你的手稿。
- 桌面上的小金毛每天推一条旧划线给你，`⌘⇧D` 可随手摘录剪贴板里的句子。

### 场景指南与方案对比
想按具体需求快速上手或评估选型，可以直接看官网的专题文档：
- [微信读书同步划线并无损导出 Obsidian 完整指南](https://diandianreading.com/guides/weread-to-obsidian/)
- [搜书并一键传微信读书或 Kindle（免命令行桌面端方案）](https://diandianreading.com/guides/zlibrary-to-weread-kindle/)
- [开源本地 EPUB 中英双语对照阅读器（DeepL / 大模型逐段缓存）](https://diandianreading.com/guides/bilingual-epub-reader/)
- [从读书笔记到去 AI 味书评与小红书 3:4 书封配图工作流](https://diandianreading.com/guides/ai-reading-writing-xiaohongshu/)
- [DeepSeek Harness 插件开发与本地安全边界解析](https://diandianreading.com/guides/deepseek-harness-plugins/)
- [方案对比：点点读书 vs 微信读书插件、Readwise、Calibre、zlib CLI 与 Koodo Reader](https://diandianreading.com/compare/)
- [2026 个人阅读到 Obsidian 与本地 AI 伴读工具实测基准研究](https://diandianreading.com/research/reading-to-obsidian-2026/)
- 免费零上传在线小工具：[Kindle `My Clippings.txt` 转 Obsidian](https://diandianreading.com/tools/kindle-to-obsidian/) · [微信读书笔记格式化器](https://diandianreading.com/tools/weread-to-obsidian-formatter/) · [去 AI 味书评体检 & `STYLE.md` 生成器](https://diandianreading.com/tools/ai-tone-checker/)

### 7. 基于 DeepSeek Harness，兼容 Harness 插件生态
- AI 助手运行在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 上，模型可接 DeepSeek 或任意 OpenAI 兼容接口。
- 点点读书自己的 AI 能力都是 Harness 原生插件（`plugins/` 下 5 个）。第三方或自己写的 Harness 插件，放进来后在 `electron/agent/supervisor.ts` 登记一行即可加载；安全守卫只拦截名单里的工具，新插件的工具默认可用。`pnpm dev` 下改插件只会在后台重启 AI 引擎。
- 为了安全，默认关闭了 Harness 自带的 shell、workflow、技能加载和插件管理器。依赖这些能力的插件，需先在 `electron/agent/overlay.ts` 和 `plugins/runtime-safety/tool-policy.json` 中解除限制（原因见 [SECURITY.md](./SECURITY.md)）。新插件带写入类工具时，建议加进 `tool-policy.json` 的 `planDenied`，只读模式下才会被拦住。

---

## 下载安装与快速开始

### 方式一：安装包开箱即用（推荐普通用户）
在[官网下载页](https://diandianreading.com/#download)选择对应安装包。所有版本也可从 [GitHub Releases](https://github.com/Youhai020616/diandianreading/releases) 下载。

| 系统 | 安装方式 |
| --- | --- |
| macOS（Apple Silicon 或 Intel） | 在「关于本机」查看芯片，打开对应的 DMG，把「点点读书」拖入「应用程序」。 |
| Windows x64 | 运行下载的 `.exe` 安装程序。 |
| Linux x64 | 在文件属性中允许 AppImage 作为程序执行，然后打开。 |

Mac 安装包还没有经过 Apple 签名和公证，第一次打开会被系统拦截：先打开一次，再到「系统设置 → 隐私与安全性」点「仍要打开」。也可以在终端执行 `xattr -dr com.apple.quarantine "/Applications/点点读书.app"` 后再打开。
> 安装包已完整内置电子书路由组件与独立 Node 运行时，**无需**安装 Homebrew、Node.js、Python 或任何命令行依赖。首次打开后在左下角「模型」填入你的 DeepSeek 或任意 OpenAI 兼容 API Key 即可开始共读。

### 方式二：从源码启动（开发者）
环境要求：**Node.js ≥ 24**、**pnpm**。

```bash
git clone https://github.com/Youhai020616/diandianreading.git
cd diandianreading
pnpm install

# 启动开发模式（首次会自动拉取平台对应的内置 zlib 二进制至 vendor/）
pnpm dev

# 若希望后台静默启动且不抢占当前桌面焦点：
DIANDIAN_START_HIDDEN=1 pnpm dev
```

`pnpm dev` 已内置全链路无打扰热重载，开发时无需手动杀进程重启：

| 修改范围 | 热更新行为 |
| :--- | :--- |
| `src/**`（React 界面与样式） | Vite HMR 原地热更新，保留当前窗口状态 |
| `plugins/**`、`electron/agent/sdkBridge.mjs` | 仅在后台热重启 AI Harness 子进程，主窗口不动 |
| `electron/**/*.ts`（主进程与 IPC） | `tsc --watch` 增量编译零错误后，在后台静默重启 Electron（切回应用时自动显现） |

打包与校验：

```bash
# 提交前的全量校验
pnpm typecheck && pnpm test && pnpm build

# 在目标系统和架构上运行对应命令，输出到 release/<version>/
pnpm dist:mac    # Apple Silicon 或 Intel
pnpm dist:win    # Windows x64
pnpm dist:linux  # Linux x64
```

### 本地功能与可选服务

本地阅读、内置书房和自带密钥（BYOK）的 AI 伴读都无需点点账号。使用 BYOK 时，客户端将问题和相关上下文直接发给你配置的模型服务。

在已接入账号服务的开发环境，点击左侧栏「登录点点」，在系统浏览器中核对邮箱并授权，完成后回到原窗口。官网的个人中心可查看书豆和已登录设备。书房投稿进度可在桌面端创作台查看。退出桌面端不会同时退出官网。

开发版新增了点点账号、[书房商店](./docs/room-market/README.md)和官方托管 AI 的客户端代码。官网已开放 Google 登录和书房商店浏览，官方托管 AI 仍需内测资格。当前发布版 v2.0.0-beta.6 不含这些入口。作者可在本机按[书房包规范](./docs/room-market/architecture.md)制作和校验作品。投稿和官方 AI 问答会发送哪些内容，详见[安全与隐私说明](./SECURITY.md)。

### 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘B` / `Ctrl+B` | 收起 / 展开最左侧导航栏 |
| `⌘⇧B` / `Ctrl+Shift+B` | 收起 / 展开左侧工作台（进入纯享宽屏阅读模式） |
| `⌘\` / `Ctrl+\` | 收起 / 展开右侧阅读浏览器 |
| `⌘L` / `Ctrl+L` | 唤起 / 收起右侧「问点点」AI 共读抽屉 |
| `⌘,` / `Ctrl+,` | 打开「连接与偏好」设置页 |
| `⌘⇧D` / `Ctrl+Shift+D` | 全局召唤「小金毛」快速摘录当前剪贴板文字 |
| 顶部拉绳吊灯 | 轻拉切换「云蓝白昼」与「暗黑夜读」主题（带钨丝灯物理音效与光晕） |

---

## 系统架构与插件设计

点点读书 v2 采用**进程级隔离**的 Electron + DeepSeek Harness SDK 架构：UI 渲染层、内嵌第三方网页、离线卡片烘焙器与 AI Agent 运行时各自处于严格受限的独立沙盒或子进程中。

```mermaid
flowchart TB
  subgraph Renderer["主窗口渲染层 (React 19 · contextIsolation + sandbox)"]
    UI["搜书 / 本地书库 / 阅读笔记 / 创作工作台 / 视觉工坊 / 问点点"]
  end

  subgraph Main["Electron 主进程 (TypeScript Strict)"]
    IPC["TrustedIpcRegistry<br/>校验窗口实例 + 主框架 + 精确入口 URL"]
    DB[("node:sqlite (WAL)<br/>书籍 / 划线 FTS5 / 版本链 / 主题空间")]
    WV["原生 WebContentsView<br/>多账号 persist: 分区 + 本机 Vision OCR"]
    Baker["CardBakerService<br/>htmlcard:// 断网沙盒 2x Retina 烘焙"]
    Zlib["ZlibCliService<br/>搜书 / 元数据 / 微信读书传书 / Kindle SMTP"]
    Bridge["LocalBridgeServer<br/>127.0.0.1 随机端口 + 24B Bearer Token"]
  end

  subgraph Harness["独立 Node 24 子进程 (DeepSeek Harness SDK + Cordis)"]
    P1["reading-browser<br/>受控读页与网页导航"]
    P2["reading-studio<br/>检索划线 / 存草稿 / 导 Obsidian"]
    P3["twin-context<br/>热装配 PROFILE.md & STYLE.md"]
    P4["runtime-safety<br/>plan / confirm / auto 工具守卫"]
    P5["live-stream<br/>思考链与正文增量流式推送"]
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

### 五个定制 Cordis 插件（`plugins/`）
1. **`reading-browser`**（`plugins/reading-browser`）：让 AI 按需读取右侧活跃标签页的正文快照、划词选区与标签列表，并支持受控跳转（绝不接触或暴露任何 Cookie 与密码）。
2. **`reading-studio`**（`plugins/reading-studio`）：提供本地书库检索、保存高光笔记、向创作工作台写入不可变 AI 初稿/修订版、触发单向 Obsidian 导出与查询书源连接状态等受控领域工具。
3. **`twin-context`**（`plugins/twin-context`）：在每轮对话前热挂载用户的个人画像 `PROFILE.md` 与去 AI 味写作准则 `STYLE.md`，文件改动后下一轮即时生效且保持系统提示前缀稳定以命中 KV 缓存。
4. **`runtime-safety`**（`plugins/runtime-safety`）：基于 `ctx.tools.guard` 实现 `plan`（只读规划）、`confirm`（安全确认）、`auto`（全自动工作流）三档实时守卫；在 Overlay 层与守卫层双重禁用任意底层 `bash / write / edit / workflow` 工具，并通过 `read-scope.mjs` 将文件读取严格锁死在受控工作目录内。权限清单唯一真源维护在 `plugins/runtime-safety/tool-policy.json`。
5. **`live-stream`**（`plugins/live-stream`）：拦截根会话的 `reasoning-delta` 与 `text-delta` 帧实时回推给工作台，驱动深度思考折叠链与低延迟流式排版。

---

## 安全与隐私边界

完整威胁模型与剩余风险说明请参阅 **[SECURITY.md](./SECURITY.md)**，核心设计原则如下：

- **渲染层与 IPC 零信任校验**：全部窗口强制开启 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；所有 `ipcMain` 通道均经 `TrustedIpcRegistry` 校验发送方主框架与精确入口地址，内嵌第三方网页无法触达 `window.diandian`。
- **本机密钥存储**优先使用 Electron `safeStorage`。系统加密不可用时，新填的主模型密钥须经你同意才会明文保存，DeepL 密钥无法保存，Kindle 邮箱授权码和陪伴角色的独立模型密钥可能未经加密保存。
- **电子书与卡片离线沙盒**：本地 EPUB 章节在无脚本沙盒 iframe 中渲染，强制剥离脚本/表单并设有防压缩炸弹解压上限（`epubLimits.ts`）；卡片与海报在独立 `htmlcard://` 沙盒分区离屏烘焙，拦截一切外网请求。
- **单向非破坏性导出**：Obsidian 导出拒绝符号链接越界，遇到外部手工编辑自动分流为 `.diandian-conflict.md` 冲突副本，永不覆盖用户手稿。

---

## 许可协议

本仓库中的桌面客户端和官网源码以 [MIT 协议](./LICENSE) 开源。配套服务端和管理后台闭源，未包含在本仓库中。随安装包分发的第三方组件（Electron、DeepSeek Harness、foliate-js、heartleo/zlib 等）各自遵循其开源许可证，声明见各组件自带的 LICENSE 与 [`public/licenses/`](./public/licenses/)。
