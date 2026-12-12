# 书房包格式与客户端校验

本文描述尚未正式发布的桌面端 `diandian-room/1` 格式。生产服务尚未开通。作者可以按[使用指南](README.md)在创作台导入图片并试住。创作台在投稿时组包，当前没有手动导入或导出 ZIP 的入口。

## 文件与四种光照

一个书房是一个非空 ZIP，最多 24 MiB，解压后合计最多 48 MiB。根目录恰好包含六个非空普通文件。文件名区分大小写，不接受子目录、重名文件、加密条目、符号链接或额外文件。

| 文件 | 内容 |
| --- | --- |
| `room.json` | UTF-8 格式的书房描述，最多 64 KiB |
| `LICENSE.txt` | UTF-8 格式的许可说明，最多 64 KiB，不能全为空白或含 NUL |
| `day.png` | `day`，白昼 |
| `sunset.png` | `sunset`，落日 |
| `night-on.png` | `nightOn`，夜读，台灯开启 |
| `night-off.png` | `nightOff`，静夜，台灯关闭 |

每张图片都可单独改用 `.webp`，并同步修改 `layers` 中的文件名。图片须为单帧 PNG 或 WebP，实际格式与扩展名一致，尺寸与舞台完全相同。四张图共用坐标，窗景处应留透明区域。交互由客户端提供，包内不能附带脚本。

创作台会把原图合成为四张 PNG，按行将名称、署名、来源和许可标识写入 `LICENSE.txt`。投稿时四图合计和最终 ZIP 都不能超过 24 MiB，请为文本和 ZIP 结构留出空间。

## 完整的 room.json 示例

以下示例沿用[客户端测试](../../tests/roomMarket.test.ts)的作品信息和[创作台默认布局](../../src/components/roomMarket/draft.ts)。测试用纯色图片在运行时生成。实际制作时请替换作品信息，并按原画调整坐标。

```json
{
  "format": "diandian-room/1",
  "id": "studio.pine",
  "version": "1.0.0",
  "name": "松窗夜读",
  "author": "测试作者",
  "description": "窗外的松树",
  "source": "自绘",
  "license": "CC-BY-4.0",
  "renderer": "illustrated-v1",
  "stage": {
    "width": 1280,
    "height": 720,
    "scaling": "smooth",
    "essentialX": [0, 1280]
  },
  "layers": {
    "day": "day.png",
    "sunset": "sunset.png",
    "nightOn": "night-on.png",
    "nightOff": "night-off.png"
  },
  "sky": { "preset": "weather-v1", "rect": [337, 90, 330, 242] },
  "hotspots": {
    "window": [337, 90, 330, 242],
    "lamp": [70, 286, 95, 250],
    "mug": [181, 498, 58, 67],
    "laptop": [251, 432, 196, 143],
    "notebook": [458, 535, 162, 73],
    "bookcase": [879, 64, 270, 443]
  },
  "anchors": {
    "steam": [208, 478],
    "bulb": [120, 342],
    "screen": [270, 441, 153, 90],
    "ceilingLamp": [783, 0]
  },
  "pet": {
    "floor": [675, 564, 463, 113],
    "start": [895, 630],
    "desk": [710, 620]
  }
}
```

### 字段与许可

- 所有对象都必须包含示例中的全部字段，不能添加其他字段。`format` 和 `renderer` 使用示例中的固定值。
- `id` 由作者标识和作品标识组成，中间用一个英文句点分隔。每段长 2 至 40 个字符，以小写英文字母开头，仅含小写英文字母、数字和连字符。作者标识不能用 `con`、`prn`、`aux`、`nul`、`com0` 至 `com9` 或 `lpt0` 至 `lpt9`。
- `version` 是三段以英文句点分隔的十进制整数。每段范围为 0 至 999999，不含多余的前导零。发布不同内容时需更换版本号。
- `name` 和 `author` 各最多 60，`description` 和 `source` 各最多 500，`license` 最多 128，长度按 UTF-16 码元计。五项均为非空白字符串，不能含 ASCII 控制字符、DEL 或 U+202A–U+202E、U+2066–U+2069 范围内的字符。
- 本地格式校验拒绝 `NONE` 和 `NOASSERTION`（比对时忽略大小写和首尾空白）。投稿和商店目录只接受 `CC0-1.0`、`CC-BY-4.0` 或 `CC-BY-SA-4.0`。作者须核实素材来源，确认有权按所选许可分发。

### 舞台与交互

坐标以舞台左上角为原点，向右为 x 正方向，向下为 y 正方向，单位为整数像素。点写成 `[x, y]`，矩形写成 `[x, y, 宽, 高]`。宽高必须为正，所有标记都要在舞台内。判断点是否在矩形内时，包含左边和上边，不包含右边和下边。

| 字段 | 约束 |
| --- | --- |
| `stage` | 宽高为正整数，最大 2560 × 1440。`scaling` 为 `smooth` 或 `pixelated`。`essentialX` 是横向可视范围 `[左界, 右界]`，满足 `0 ≤ 左界 < 右界 ≤ width` |
| `sky` | `preset` 为 `weather-v1` 或 `pixel-v1`。`rect` 与 `hotspots.window` 必须完全一致 |
| `hotspots` | 窗户以外的五个交互框两两不能重叠，允许边缘相接 |
| `anchors` | `steam`、`bulb`、`ceilingLamp` 分别为蒸汽、灯泡和吊灯的定位点。`screen` 为屏幕矩形 |
| `pet` | `floor` 为活动范围矩形。起点 `start` 和桌边点 `desk` 都须在其中 |

## 客户端如何验证和恢复书房

1. **验证目录。** 客户端用受信任的 Ed25519 公钥和响应头 `X-Catalog-Signature` 中的 Base64 签名验证目录原始字节，再解析 `diandian-catalog/1`。已有可信目录时，拒绝更低的 `revision` 或同一 `revision` 下不同的签名。刷新失败时可展示已验签的缓存目录，不能据此安装。
2. **验证下载。** 安装前刷新目录并检查 `requires`。当前支持 `illustrated-v1`、`pixel-v1` 和 `weather-v1`。客户端用已验签目录中的字节数和 SHA-256 摘要核对整个 ZIP，再检查各文件的大小、CRC、描述和图片解码结果，并核对作品 ID、版本、许可、名称和作者。若本机已记录的同一版本对应不同摘要，则拒绝覆盖。
3. **离线加载。** 本机保留当前版本和至多一个上一版。加载时核对本机记录的摘要、包结构、作品 ID 和版本，无需联网。当前版本损坏或已停用时，客户端尝试加载通过校验的上一版。手动回退也要先校验目标版本。
4. **下架与紧急停用。** 作品从目录移除不会使本机副本失效。只有已验签目录的 `disabled` 记录同时匹配 `id`、`version` 和 `sha256` 时，才会阻止对应副本的预览、安装、加载和回退。离线重启时客户端会重新验签缓存目录，忽略无效缓存。

实现见[类型定义](../../src/types/desktop/roomMarket.d.ts)、[书房包校验](../../electron/roomMarket/package.ts)、[投稿组包](../../electron/roomMarket/ipc.ts)和[目录与本机版本管理](../../electron/roomMarket/store.ts)。
