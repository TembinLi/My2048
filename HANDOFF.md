# So 2048! · 开发交接文档

> 给接手的 Claude 会话：请先通读本文件，再开始工作。本文件记录了代码里看不出来的东西：工作方式、已做的决定、当前进度和约定。
> 最后更新：2026-12-05 · 当前版本 **v0.5.1**

---

## 0. 一句话

主题化 2048 的 Telegram Mini App：多个世界（经典、PCB…）、可换 UI 皮肤、会说话的看板娘/看板郎、成就、商店（Telegram Stars 支付）、6 种语言。理念：**More than numbers.**

| | 地址 |
|---|---|
| Mini App | https://t.me/So2048Bot/play（Bot：@So2048Bot，显示名 So 2048!） |
| 前端（GitHub Pages） | https://tembinli.github.io/My2048/ · 仓库 `tembinli/My2048` |
| 服务端（Cloudflare Worker） | https://so2048-api.tembinli888.workers.dev（D1 数据库 `so2048`，Asia Pacific） |
| 管理后台 | https://tembinli.github.io/My2048/admin.html（需 ADMIN_KEY） |
| 用户协议 | https://tembinli.github.io/My2048/terms.html |

---

## 1. 团队与工作方式（重要）

- **老板（用户）**：中文沟通，常用 iPhone 阅读，喜欢 emoji 和轻松的语气。**没有本地开发环境、不用命令行**：前端靠 GitHub 网页「Upload files」上传，服务端在 Cloudflare 网页后台粘贴代码、填变量。
- **Claude（CTO）**：写代码、测试、打包。交付方式：
  - **完整包** zip（解压后全部覆盖上传）或 **补丁** zip（只含改动文件，保持目录结构）
  - 服务端改动单独给 `worker.js`，并说明要在 Cloudflare 填哪些变量
  - 每次交付前**自己测过**（前端用 Playwright，服务端用 `server/test/`），汇报时说清楚测了什么
- **ChatGPT（美术总监 / 策划顾问）**：生成角色立绘、PCB 元件图，也会提策划建议。老板会把它的意见转贴过来，需要**评估后再执行**，不要照单全收。
- 老板经常问「你觉得呢？」——给出明确建议和理由，有不同意见要直说。
- 回复面向手机：先给结论，善用短列表；不要冗长复述。

---

## 2. 目录结构

```
index.html            外壳：界面骨架；所有脚本/样式带 ?v=版本号（防缓存）
core/
  engine.js           游戏规则（确定性：种子 + 操作日志，可重放），不碰界面
  app.js              界面主逻辑：渲染、输入、皮肤、存档、成就、商店、服务端通信、CONFIG
  i18n.js             多语言（语言列表、检测、t() 界面文字、L() 内容文字）
  assets.js           图片加载（自动尝试 .webp → .png，失败回退占位图；no-cache 防旧图）
  mascot.js           看板娘系统（弹簧物理、气泡、事件优先级/冷却、半身模式、外观加载）
  achievements.js     通用成就定义、奖杯 SVG、解锁庆祝动画
  pages.js            全屏页（成就页、商店页）、确认弹窗
  leaderboard.js      排行榜：对局上报（局票、分段同步、断线重传、换设备接管）+ 排行榜页面
  particles.js        Canvas 粒子引擎（合并特效）
  skins.css           全部样式与皮肤变量
themes/               世界：classic.js、pcb/theme.js（规则、图鉴、特效、成就）
assets/
  mascots/<角色>/      character.json（本体 + looks 外观）、dialogue.json、表情图 *.webp
  pcb/                PCB 元件图（尚未制作，目前用 SVG 占位）
locales/*.json        界面文字（en / zh-CN / zh-TW / ja / es / ru）
config/
  products.json       商品与价格（唯一价格来源，服务端也读它）
  catalog.json        商店目录：等级、系列、皮肤、套装
  leaderboard.json    排行榜参数：分段步数、宽限期、荣誉门槛、D1 额度保护线（服务端和前端都读）
server/
  worker.js           Cloudflare Worker（不在 Pages 上运行；需粘贴进 Cloudflare）
  DEPLOY.md           部署与升级步骤
  API.md              全部接口、错误码、数据库表说明
  test/               服务端本地测试（模拟 Telegram + 本地 D1）
terms.html            用户协议与隐私（中英）
admin.html            管理后台
IMAGE_GUIDE.md        美术规格（给 GPT 和老板看）
tools/align_portraits.py  半身立绘六表情自动对齐脚本
tools/make_face_frames.py 眨眼帧 + 口型帧生成
tools/sync_engine.py      把 core/engine.js 复制进 worker.js（排行榜重放用同一份规则）
tools/promo_shots.py      宣传截图（真实游戏画面，1170×2532，无文字）
tools/promo_lb_demo.py    排行榜演示截图（本地测试服务器造数据，自动打“演示数据”标记）
```

---

## 3. 核心约定

### 版本与缓存
- 每次发版：`core/app.js` 的 `VERSION` 与 `index.html` 里所有 `?v=` 一起改。Telegram 内置浏览器缓存很重，不改版本号老板会看到旧版。

### 五个独立维度（可自由组合）
**世界**（玩法规则）× **UI 皮肤**（配色/质感）× **角色本体**（名字/性格/台词）× **角色外观**（画风/立绘/价格）× **商品**（等级/价格/限定/所有权）。

### 多语言
- 6 种语言：`en`（默认、回退）、`zh-CN`、`zh-TW`、`ja`、`es`、`ru`。
- **默认英语**：`CONFIG.AUTO_DETECT_LANG = false`，玩家在设置里手动切换（老板的要求）。
- 界面文字放 `locales/`；内容文字（成就、图鉴、台词、系列名）写在各自文件里，格式 `{ "en": "...", "zh-CN": "...", ... }`。
- **繁中**：由简中用 OpenCC `s2twp` 转换（台湾用语），再把「計算機」统一替换为「電腦」。
- 新增任何文字都要补齐 6 种语言。

### 游戏引擎（engine.js）
- 每局一个随机种子；撤销会连随机状态一起回退（不能靠撤销刷方块）。
- 操作日志 `log`：`U R D L` 移动、`Z` 撤销。服务器可用 `So2048.replay()` 重放验证。
- 用过撤销/道具 → `assisted = true` → 只能进休闲排行榜。
- **改动影响重放结果的规则时，必须把 `ENGINE_VERSION` +1。**

### 主题（世界）接口
`So2048.registerTheme({ id, spawn, merge, level, tile, isWin, info, achievements, decor, sounds, texts, onMove, onMerge, onWin, onNewGame })`。不写的部分默认用数字规则。历史/语言世界将来用自定义 `merge(a,b)` 返回新 key。

### 角色与外观
- `character.json` = 本体（name/type/gender/台词）+ `looks` 外观数组。可选择的单位是外观，ID 为 `角色/外观`（如 `kurosawa/heisei`）。
- 外观字段：`series`、`style`（`jelly` 果冻占位 / `art` 立绘）、`frame`（`full` 全身 / `bust` 半身）、`motion`（`{style:'calm', fade:0}`）、`unlock`（`free` / `stars`+`product` / `achievement`）、`badges`（`limited` + `until`、`new`）、`listedAt`（14 天内自动 NEW）、`dialogue`（外观专属台词）。
- 看板娘与看板郎两个开关**互斥**，各自记住所选外观。
- `layers.talk`：说话口型帧。`true` = 所有表情；数组 = 只有这些表情会张嘴（v0.4.13 起 糯糯/墨墨/小雪/秋奈/莱昂 为 `["normal","happy"]`，文件 `<表情>_talk.webp`）。打字期间每 120–160ms 张合一次，按“当前表情”取图。黑泽暂缓（没有正脸张嘴图）。生成工具：`tools/make_talk_frames.py`（把张嘴表情的嘴部移植到闭嘴表情上，含局部对位、肤色校正、羽化）。
- `layers.blink`：眨眼帧，格式同 `layers.talk`，文件 `<表情>_blink.webp`。每 2.5–6 秒眨一次（约 120ms），20% 概率连眨两下；说话时不眨。
- 生成工具 `tools/make_face_frames.py`：GPT 在**原图上**只改眼睛/嘴（闭眼和张嘴可以画在同一张），工具自动比较差异、把眼睛和嘴分开 → 眨眼帧 + 口型帧，并写回 character.json。**重画的图不能用**（脸型会变）。同比例的大图（如 1086×1448）、黑底无透明都可以，工具会自动缩放并沿用原图透明度。
- 黑泽是女性（她）。
- `tapSound`（本体字段）：点角色时的合成音，名字对应 app.js `Sound` 里的 `tap.*`（harp/snap/type/chime/squeak/clink/boing/clank/ting/bloop）。不是配音。

### UI 皮肤
- 登记在 `core/app.js` 的 `SKINS`；样式在 `core/skins.css` 的 `body[data-skin=xxx]`。
- 免费：classic / glass / neon。系列皮肤（付费，v0.4.13）：`littledays` 49⭐、`millennium` / `heisei` / `showa` / `romance` 各 79⭐。字段：`product`、`pal`（11 级方块色，文字深浅按亮度自动）、`dark`、`gloss`、`ambient`（常驻背景粒子：花瓣/雪花/星光/爱心，`core/particles.js` 的 `createAmbient`，低动效减半、关动效关闭）、`shapes`（合成粒子：3 花瓣/4 雪花/5 爱心）、`sound`（合成音 chime/fm/epiano/harp/squeak，五声音阶随等级升高；只替换默认的“啵”，主题世界的特色音效不变）。
- 未拥有的付费皮肤自动退回 classic；设置里只显示免费 + 已拥有 + 「更多皮肤」入口；商店可「试穿 6 秒」（不保存）。
- 套装（149⭐，小小日常 119⭐）= 角色 + 同系列皮肤。已拥有其中任何一件就不再卖（前端显示提示，服务端 `preBuyCheck` 也拦截）。

### 商品
- 价格只写在 `config/products.json`；服务端每 5 分钟读一次。
- `status`：`live` / `planned`（可在测试模式购买）/ `reserved`（预留，不可买）/ `tester`（只有测试员可见可买）。
- 限定截止写在商品的 `until`，**以服务器日期判断**。
- 等级：基础 Basic（免费）/ 标准 Standard（49⭐）/ 高级 Premium（99⭐）/ 典藏 Collector's（待定）。

### 成就奖励
- 前端成就定义里的 `reward` 与 `server/worker.js` 顶部 `REWARDS` 必须**同步**。每个成就每人只发一次；重置成就不会重复发奖。

---

## 4. 服务端（server/worker.js）

- 身份：Telegram `initData` HMAC 验证（24 小时有效），只信任服务器验证过的用户 ID。服务器是背包、所有权、成就奖励的唯一权威。
- 玩家接口（POST，请求头 `X-Init-Data`）：`/api/me`、`/api/shop/buy`、`/api/order`、`/api/undo/use`、`/api/achievements/claim`、`/api/stats/game`
- 排行榜接口（v0.5.0）：`/api/run/start`、`/api/run/sync`、`/api/lb/board`、`/api/lb/me`、`/api/lb/profile`。**完整说明见 `server/API.md`**
- Telegram 推送：`/tg/webhook`（请求头 `X-Telegram-Bot-Api-Secret-Token` 必须等于 `WEBHOOK_SECRET`）；处理 `pre_checkout_query`、`successful_payment`、`refunded_payment`、`/start` `/paysupport` `/terms`
- 管理接口（请求头 `X-Admin-Key`，**不接受网址参数**）：`stats`、`orders`、`webhook-info`、`set-webhook`、`refund`、`purge-test`、`quota`、`reconcile`、`lb-flagged`、`lb-hide`、`settle`
- **引擎嵌在 worker.js 里**：改 `core/engine.js` 后必须运行 `python3 tools/sync_engine.py`，否则服务器重放规则与游戏不一致。规则变化要 `ENGINE_VERSION + 1`。
- **D1 额度保护**：每个请求统计 rows_read/written 记入 `quota` 表；按比例分级降级：统计(50%) → 新排名局(70%) → 进行中排名局(85%) → 资产(95%)；支付永不拦截。免费版每日写 10 万，超过后 D1 直接报错（含支付！），所以这个保护很重要。
- **支付履约**：`fulfill` 表主键 = Telegram 流水号，与“标记已付 + 发货”在同一事务；发货失败 webhook 回 500 让 Telegram 重推；`reconcile` 用 `getStarTransactions` 对账补发。
- 购买方式 `payMode`：`PAYMENTS_ENABLED=1` 或玩家在 `PAY_TESTERS` → `stars`（真实支付）；否则 `SHOP_TEST_MODE=1` → `test`；否则 `off`
- 防护：发货按 `telegram_payment_charge_id` 唯一；付款前与到账时都核对订单号/玩家/XTR/金额；未付订单 1 小时过期
- 变量：`DB`（D1）、`BOT_TOKEN` `ADMIN_KEY` `WEBHOOK_SECRET`（Secret）、`ALLOWED_ORIGIN` `PRODUCTS_URL` `WEBAPP_URL` `SHOP_TEST_MODE` `PAYMENTS_ENABLED` `PAY_TESTERS` `SUPPORT_CONTACT`（Text）
- “每天”按 UTC（北京时间 8 点刷新）
- 前端在 Telegram 外打开、或服务端不可用时，自动退回本地存档模式

---

## 5. 已定的产品决定

**社区与推广（v0.5.1）**
- 官方频道：https://t.me/So2048Game（@So2048Game）；游戏：https://t.me/So2048Bot/play
- 不做邀请返利、不强制订阅频道、暂不开放公开支付。
- startapp 来源只用于营销归因，不作为奖励凭证（任何人都能构造链接）。
- 宣传素材必须来自真实游戏画面；测试/演示数据必须标注“演示数据”，不得冒充真实玩家成绩。
- 抢先体验提示文案：模拟购买不扣 Stars；正式商业化时清理模拟购买内容；分数、成就、排行榜保留。
- 第一轮运营目标（ChatGPT 拟定）：100 名真实玩家、频道 30 订阅、次日留存 30%+、广告预算 $0。

**排行榜规则（v0.5.0，老板与 ChatGPT 共同确认）**
- 两个入口：🏆 挑战榜（禁止撤销和任何道具）、☕ 休闲榜（可用道具，显示道具种类与次数，不区分免费/付费来源）。各有 每日 / 每周 / 历史最高。
- 每日挑战全球同一种子，**第一次有效移动后**消耗资格，之后只能练习；关闭游戏、切后台、断线**不算结束**，可回到原局；主动结束按当前分数结算。周榜/历史挑战榜用独立种子（挑战局）。
- UTC 0 点开放新的每日挑战，旧的保留 2 小时宽限期（UTC 2:00 封榜）；每周一 UTC 0 点开新周，同样 2 小时宽限期。按服务器记录的开局日期归属。
- 默认匿名（Player #1234），玩家主动开启才显示 Telegram 名字；国旗默认关闭、玩家自选，不按 IP 判断。
- 同分：最大方块 → 有效步数少 → 提交早。不以用时排序（对残障玩家更友好）。
- 首发只开经典世界，数据库与接口预留 world / ruleset。
- 周榜荣誉只发徽章：冠军需 ≥20 人、前 10 需 ≥100 人、前 100 需 ≥1000 人（独立有效玩家数，门槛在配置文件）；挑战榜、休闲榜分开。不发 Stars。
- 种子预测、机器人代玩：承认技术局限，只做速度风控标记 + 后台人工隐藏，不为绝对防作弊牺牲流畅度。
- 准实时（结束即提交、榜单缓存 30 秒），不用 WebSocket。

- **永久免费**：所有基础世界、经典/晶透/霓虹皮肤、4 个果冻角色（啵啵、辣辣、凛、螺丝）、每日 1 次撤销、成就、图鉴、排行榜。
- **付费**：立绘角色外观（糯糯 49、墨墨 49、黑泽 99）、系列皮肤、PCB 特殊皮肤包、额外撤销、支持者徽章（50/200/500/1000）。
- **撤销规则**：新玩家送 3 次；每日免费 1 次；每天最多买 20 次；每局最多用 3 次（免费付费共用）。
- **公平**：付费内容只装饰/便利；纯净榜禁止撤销与道具。宣传语方向：Free to play. Fair to compete. Fun to collect.
- **「支持开发」**用 Stars 商品（感谢徽章）实现；人民币捐赠页只能放在 Telegram 外，不能作为绕过 Stars 的支付入口。
- **商店分类**：地区 → 系列（四字名 · 年代）→ 角色。排序：先按等级（基础 → 标准 → 高级 → 典藏，`tierOrder`），同等级内**年代新的在上**（`eraOrder: desc`）。因此「原创」在前、「日本动画」在后，最后是「即将推出」大类（`catalog.json` 的 `upcoming`：中国、美国、法国、韩国、世界名画占位）。
- **设置里的角色列表只显示已拥有的**，末尾是「去商店看更多」。
  - 🇯🇵 日本动画：昭和浪漫 · 1970年代（少女漫画：莱昂 Leon）/ 昭和之夜 · 1980年代（城市流行：秋奈 Akina）/ 平成旧梦 · 1990年代（赛璐珞：黑泽 Kurosawa）/ 千禧恋曲 · 2000年代（美少女游戏：小雪 Koyuki），均为高级 99⭐、成年半身像
  - ✨ 原创：果冻伙伴（基础，免费）、小小日常（标准 49⭐：糯糯、墨墨）
  - 系列字段：`region`、`era`、`style`（画风副标题）、`desc`、`tier`、`status`
- **品牌**：不使用真实人物肖像/名字，不在付费商品里用 Linux/NVIDIA 等商标。老板想要的「F*ck you! NVIDIA!」只作为**免费**成就的文字（保持打码），尚未制作。
- 作品名（阿童木、蜘蛛侠等）只作内部参考，不出现在商品文案里；不模仿任何现有角色造型。

---

## 6. 美术流程

1. GPT 生成 → 老板**用下载按钮拿原图**（iPhone 选「存储到文件」，不要存相册，否则会变成无透明的 JPEG）
2. 发给 Claude 检查：RGBA 透明、尺寸、对齐（头顶/脚底像素位置一致）、6 张服饰道具是否一致、是否过于接近现有知名角色（只提示风险，最终由老板决定）
3. Claude 转 WebP（`quality=90, alpha_quality=100`）并放进对应目录，打补丁包
- Q 版全身：768×1024，6 张表情人物位置必须一致
- 半身（bust）：**保留原图完整宽度**（不裁两侧，头发宽的角色不会被切），显示时等比缩放、底部对齐；底部渐隐 12%。对齐用 SIFT 特征点 + RANSAC 求缩放与位移（只缩放平移，不旋转，保留歪头）；吻合点不足 15 个时改用头部轮廓对齐；底部空隙不超过 3%。先清理六宫格裁切残留的格线（顶部横贯全宽的行）和碎屑。顶部留白约 4.5%，左右各 6% 渐隐。复古角色保持低分辨率（约 360–384×480–512），2000 年代角色可用 600×800
- 看板娘站在左下，棋盘在其右上：normal 应**直视玩家**，思考/惊讶可看向右上
- 详细规格见 `IMAGE_GUIDE.md`

---

## 7. 当前状态与待办（按优先级）

**v0.5.1 已完成（社区更新）**：官方频道 @So2048Game 入口（首页底部、设置“社区”）；分享游戏 / 成绩 / 每日挑战 / 名次 / 成就（各带 `sh_…` 来源参数，成绩只用服务器验证过的数据，名次注明“分享时”）；推广来源追踪（注册时记录 `users.src`）；后台增长统计（来源、次日/7 日留存、数据不完整标记）与 Bot Stars 余额；可关闭的抢先体验提示（测试员不显示）；付款窗口取消 → `cancelled`、超时 → `expired`（不影响真实付款履约）。宣传截图脚本 `tools/promo_shots.py`（真实画面）与 `tools/promo_lb_demo.py`（排行榜演示数据，自动打“演示数据”标记）。

**v0.5.0 已完成**：全球排行榜（挑战榜/休闲榜 × 日/周/历史、领奖台、角色头像、匿名/公开昵称、自选国旗、周榜荣誉）；服务器重放验证 + 分段同步 + 断线恢复 + 换设备接管；D1 额度分级保护；支付加固（事务履约、重推、对账）。需要重新部署 Worker（见 DEPLOY.md 末尾）。

**v0.4.14 已完成**：眨眼（秋奈 6 个表情、小雪/莱昂/黑泽各 4）；口型（秋奈、莱昂、黑泽 6 个表情全部，小雪 4）。头歪的角色（黑泽）自动分组会把眼睛和嘴混在一起，JOBS 里可手动给眼睛框/嘴框。

**v0.4.13 已完成**：5 个角色说话口型（normal/happy）· 5 套系列皮肤 · 5 个套装 · 角色点击音 · 皮肤试穿。服务端 worker.js 有小改动（套装重复购买拦截），需要在 Cloudflare 重新粘贴部署。

**进行中**
- ⚠️ 老板在 `PAY_TESTERS` 里：他本人购买会**真实扣 Stars**（商店不显示测试横幅）；其他玩家是测试模式
- [ ] 真实支付验证：老板已测到弹出 Stars 付款窗口；还需完成付款 1⭐（测试商品 `item.undo.test`）→ 确认到账 → 在管理后台退款

**下一步候选**
- [ ] PCB 正式美术（15 张元件图，`assets/pcb/2.webp`…；电阻从 v0.2 等到现在 💀）
- [ ] 眨眼（每角色补 1 张闭眼图，用差分贴片）、视线变化、3 关键帧小剧场动画
- [ ] 表情帧补图（必须在原图上改）：小雪 smug 张嘴；糯糯、墨墨 全部（normal 闭眼 + thinking/sad/smug 张嘴）
- [ ] 各年代系列继续扩充角色（预留商品位 `mascot.retro90.2–4` 可改用）
- [ ] 名画之境系列（商品位 `mascot.masterpiece.1–4`）
- [ ] 排行榜第二步：“只看本国”筛选、上一期（昨天/上周）榜单查看、其他世界独立榜单
- [ ] 新道具（锤子/交换/洗牌等）：引擎加新操作字母，服务器按库存扣费；只能进休闲榜
- [ ] 新世界：世界历史、语言（自定义合并规则）、美食、保护动物、名画、二次元
- [ ] 支持者徽章在游戏内的展示位置
- [ ] Telegram 外的人民币支持页（GitHub Pages 独立页面）
- [ ] 啵啵的独立台词（目前与糯糯共用）

**正式上线清单**（内容准备好后）：见 `server/DEPLOY.md` 末尾。

---

## 8. 测试

- **前端**：本地 `python3 -m http.server 8765` + Playwright 截图。注入假的 `window.Telegram.WebApp` 可模拟 Telegram 环境（含 `initData`、`HapticFeedback`、`openInvoice`）。看板娘一直在呼吸动画，Playwright 点击要加 `force=True`。
- **立绘对齐**：`python3 tools/align_portraits.py <角色ID> <PNG文件夹> <输出高度>`，会输出预览图到 /tmp，务必看一眼
- **服务端**：见 `server/test/README.md`（wrangler 本地 D1 + 模拟 Telegram API）。应全部通过：`api_test.mjs`、`pay_test.mjs`（26）、`pay2_test.mjs`（8）、`lb_test.mjs`（44）、`growth_test.mjs`（9）、`quota_test.mjs`（5，需第二个低额度 Worker）。先跑 `python3 tools/sync_engine.py --check`。
- **排行榜前端**：Playwright 注入假 Telegram（签名用假 Token），并把生产 API 地址代理到本地 wrangler（8787）。
- 测试时用假 Token；**绝不**在任何地方使用或索要真实的 Bot Token。

---

## 9. 已知坑

- Telegram iOS 内置浏览器缓存重：改版本号；图片已用 no-cache 请求。
- `workers.dev` 在中国大陆访问不稳定（Telegram 用户一般有代理）；以后可绑自定义域名。
- 粒子必须用 Canvas（DOM 粒子在 iPhone 上卡）。
- 滑动在 `pointermove` 超过 28px 就触发（不等抬手），否则不跟手。
- 果冻角色（`style: jelly`）不加载图片；立绘缺表情时回退到 normal，不要回退到果冻。
- 浏览器 `no-cors` 请求会丢掉自定义请求头；模拟 Webhook 要从浏览器外发送。
- `workers.dev` 上 Cache API 不生效，榜单缓存用的是每个节点的内存（30 秒）；不同节点可能短暂看到不同的榜单，属正常。
- 两个本地 wrangler 同时运行要用不同的 `--inspector-port`，否则第二个起不来。
- `.score span` 用的 `--muted` 是“棕色分数框上的浅色字”，页面上的灰字要用 `--hint`。
- 休闲局的局票是提前领好的（领票后 6 小时内必须首次同步），所以开新局不用等网络。

---

## 10. 安全规则

- `BOT_TOKEN`、`ADMIN_KEY`、`WEBHOOK_SECRET` 只存在于 Cloudflare 的 Secret 中。不要写进代码、文档、截图或聊天；不要向老板索要。若泄露：@BotFather `/revoke` 重新生成并更新 Cloudflare。
- `server/` 公开在 GitHub 上是安全的（无密钥），但不要往里加任何密钥或真实用户数据。
- `.dev.vars` 只放假值，已加入 `.gitignore`。

---

## 给新会话的开场白（老板复制使用）

> 这是我的 Telegram Mini App 项目 So 2048!，仓库是 tembinli/My2048（附上最新压缩包）。请先完整阅读根目录的 HANDOFF.md，它记录了工作方式、约定、已定决策和待办。读完后用几句话告诉我你理解的当前状态，然后我们继续开发。
