# So 2048! 美术资源指南

所有图片都放在 `assets/` 文件夹里。**上传即生效，不用改代码**。缺哪张，游戏就自动用占位图代替那张。

## 通用规则

| 项目 | 要求 |
|---|---|
| 格式 | PNG（透明背景）或 WebP，两种都能自动识别 |
| 背景 | 必须透明 |
| 文字 | 图里不要有任何文字、数字、Logo、水印 |
| 文件大小 | 每张尽量小于 150 KB（太大可以先发给 Claude 压缩） |
| 命名 | 全小写英文或数字，和下表完全一致 |

---

## 一、PCB 世界 · `assets/pcb/`

| 文件名 | 内容 | 尺寸 |
|---|---|---|
| `2.png` | 电阻 Resistor | 512×512，1:1 |
| `4.png` | 电容 Capacitor（电解电容） | 512×512 |
| `8.png` | 电感 Inductor（磁环电感） | 512×512 |
| `16.png` | 发光二极管 LED | 512×512 |
| `32.png` | 晶体管 Transistor（TO-92） | 512×512 |
| `64.png` | 集成电路 IC（DIP 封装） | 512×512 |
| `128.png` | 微控制器 MCU（QFP 封装） | 512×512 |
| `256.png` | 嵌入式开发板 | 512×512 |
| `512.png` | 中央处理器 CPU | 512×512 |
| `1024.png` | 主板 Motherboard | 512×512 |
| `2048.png` | 计算机 Computer | 512×512 |
| `4096.png` | 图形处理器 GPU（隐藏） | 512×512 |
| `8192.png` | 服务器 Server（隐藏） | 512×512 |
| `16384.png` | 超级计算机 Supercomputer（隐藏） | 512×512 |
| `32768.png` | 量子计算机 Quantum Computer（隐藏） | 512×512 |

**构图**：元件居中，四周留 10–15% 空白。等距 3D 视角，柔和棚拍光，无品牌。
**提示词模板**（每张只换元件名，先做电阻当样品，其余参考它）：

> A single [resistor], isometric 3D icon, glossy, soft studio lighting, centered with padding, transparent background, no text, no logo, game asset style

---

## 二、看板娘 · `assets/mascots/<角色ID>/`

每个角色一个文件夹，例如 `assets/mascots/nono/`。

### 表情图（必需）

| 文件名 | 表情 | 什么时候出现 |
|---|---|---|
| `normal.png` | 普通 | 平时 |
| `happy.png` | 开心 | 大合并、新纪录、成就、胜利 |
| `thinking.png` | 思考 | 发呆、发现新元件 |
| `surprised.png` | 惊讶 | 连击、格子快满、被戳 |
| `sad.png` | 失落 | 游戏失败 |
| `smug.png` | 得意 / 坏笑 | 玩家用撤销 |

- **尺寸**：768×1024，3:4 竖图
- **Q 版全身**，脚底贴近画面底部（留 3–5% 空白）
- ⚠️ **最重要**：6 张图的人物位置、大小、身体姿势必须完全一致，只改脸部表情和手势。否则切换时人物会“跳”。建议先做 `normal.png`，再让 GPT「保持完全相同的构图，只改表情为……」
- 原创角色，不要模仿任何现有动漫人物

### 可选图

| 文件名 | 用途 | 尺寸 |
|---|---|---|
| `preview.png` | 设置/商店里的角色卡片 | 768×1024 |
| `avatar.png` | 头像（以后用） | 512×512 |

### 分层动画（可选，以后再做）

在 `character.json` 里加 `"layers": { "blink": true, "talk": true }`，然后提供：

| 文件名 | 用途 |
|---|---|
| `normal_blink.png`、`happy_blink.png` … | 同一张图但眼睛闭上 → 自动眨眼 |
| `normal_talk.png`、`happy_talk.png` … | 同一张图但嘴巴张开 → 说话时口型开合 |

### 配置文件

- `character.json`：名字、性格类型、占位颜色、解锁方式、动画强度
- `dialogue.json`：台词。`default` 是通用台词，`pcb` 等是对应世界的专属台词（没写的就用通用的）
- 所有文字都按语言分开写：`en`、`zh-CN`、`zh-TW`、`ja`、`es`、`ru`。缺少的语言自动用英语（繁中缺少时先用简中）

新增角色后，记得把角色 ID 加进 `assets/mascots/index.json`。

**台词事件**：`enter` 进入 · `newGame` 新局 · `bigMerge` 大合并 · `combo` 连击 · `newBest` 新纪录 · `danger` 快满了 · `undo` 撤销 · `achievement` 成就 · `discover` 发现新元件 · `win` 胜利 · `over` 失败 · `idle` 发呆 · `tap` 被戳

台词里可以用 `{name}`（成就名/元件名）和 `{score}`（分数）。

---

## 三、预留目录（以后用）

| 目录 | 用途 |
|---|---|
| `assets/backgrounds/` | 背景图 |
| `assets/achievements/` | 成就图标 |
| `assets/items/` | 商店道具图标 |


---

## 四、角色与外观（v0.4.8 起）

角色本体（名字、性格、台词）和外观（画风、立绘、价格）是分开的。一个角色可以有多套外观，**商店卖的是外观**。

```
assets/mascots/kurosawa/
├─ character.json      ← 角色本体 + looks 外观列表
├─ dialogue.json       ← 角色台词（所有外观共用）
├─ normal.webp …       ← 第一套外观的图（dir 为空 = 放在角色根目录）
└─ showa/              ← 新外观：放在子文件夹
   ├─ normal.webp …
   └─ dialogue.json    ← 可选：这套外观的专属台词（覆盖同名事件）
```

`character.json` 里的 looks 示例：

```json
"looks": [
  { "id": "heisei", "dir": "", "series": "heisei", "frame": "bust", "style": "art",
    "unlock": { "type": "stars", "product": "mascot.kurosawa" }, "badges": [] },
  { "id": "showa", "dir": "showa", "series": "showa", "frame": "bust", "style": "art",
    "name": { "en": "Showa Detective", "zh-CN": "昭和便衣" },
    "unlock": { "type": "stars", "product": "mascot.kurosawa.showa" },
    "badges": ["limited"], "until": "2027-02-28", "dialogue": "dialogue.json" }
]
```

- `badges`：`"limited"` 显示「限定」角标，配合 `until` 自动显示剩余天数；`"new"` 显示 NEW
- 新外观要在 `config/products.json` 加一个商品 ID，并确认 `config/catalog.json` 里有对应的系列
