# So 2048! 服务端接口文档（v0.5.1）

基址：`https://so2048-api.tembinli888.workers.dev`

- **玩家接口**：`POST`，请求头 `X-Init-Data: <Telegram initData>`，JSON 请求体。服务器验证签名（24 小时内有效），只信任验证过的用户 ID。
- **管理接口**：`POST`/`GET`，请求头 `X-Admin-Key`（**不接受网址参数**）。
- 所有返回都是 JSON：成功 `{ ok: true, ... }`，失败 `{ ok: false, error: "<代码>" }`。

---

## 一、背包与商店（v0.4）

| 路径 | 请求体 | 说明 |
|---|---|---|
| `/api/me` | — | 登录：建号、见面礼、每日免费撤销；返回 `inv`、`owned`、`rewarded`、`payMode`、`tester` |
| `/api/shop/buy` | `{ productId, title?, description? }` | 测试模式直接发货；真实支付返回 `link`（`tg.openInvoice` 打开） |
| `/api/order` | `{ orderId }` | 查询订单状态（真实支付后轮询） |
| `/api/order/cancel` | `{ orderId }` | v0.5.1：玩家在付款窗口点了取消 → 只把仍为 `pending` 的订单改为 `cancelled`。**不影响履约**：若付款其实已成功（通知延迟 / 同时发生），`successful_payment` 到达时照样发货并改为 `paid`；已取消的发票再拿去付款，会在付款前确认被拒绝（不扣钱） |
| `/api/undo/use` | — | 普通（非排行榜）局使用撤销：扣 1 |
| `/api/achievements/claim` | `{ id }` | 领取成就奖励（每人每个成就一次） |
| `/api/stats/game` | — | 统计开局数（额度紧张时跳过） |

## 二、排行榜（v0.5.0）

### 概念

| 模式 `mode` | 种子 | 道具 | 进入的榜 |
|---|---|---|---|
| `daily` 每日挑战 | 全球统一（服务器按日期派生） | 禁止 | 挑战榜：每日 / 每周 / 历史 |
| `ranked` 挑战局 | 每局独立 | 禁止 | 挑战榜：每周 / 历史 |
| `casual` 休闲局 | 每局独立 | 可撤销（服务器扣库存） | 休闲榜：每日 / 每周 / 历史 |

- 周期按**服务器记录的开局日期（UTC）**归属：每日 = UTC 0 点开始；每周 = 周一 UTC 0 点开始。截止后有 **2 小时宽限期**（`graceHours`）可以提交。
- 每日挑战：**第一次有效移动**才消耗资格；之后再开 = 练习（同一种子，不发局票、不计分）。关闭游戏、切后台、断线都不算结束，可以回到原局；主动结束或游戏结束才结算。
- 排名：分数高 → 最大方块大 → 有效步数少（撤销抵消一步）→ 提交早。
- 成绩只在检查点**超过本人在该周期的最好成绩**时写入（省额度）。

### `POST /api/run/start`
请求：`{ mode: "daily" | "ranked" | "casual" }`

返回（新局）：`{ ok, mode, world, runId, seed, token, cfg: { segmentMoves, idleSyncSec, maxUndos }, day?, closesAt? }`
- `token` = 签名局票（`v1.<内容>.<签名>`，内含用户、模式、种子、局 ID、签发时间）。**开局不写数据库**。

每日挑战的另外两种返回：
- `{ resume: true, runId, token, seq, log, state, device }`：今天的挑战还在进行（断线 / 关闭后回来 / 换设备）。
- `{ practice: true, seed, best: { score, max } }`：今天已经挑战过，只能练习。

错误：`lb_paused`（额度保护中）、`bad_mode`。

### `POST /api/run/sync`
请求：`{ token, from, moves, device, look?, end?, takeover? }`
- `from` = 这段操作在整局日志里的起始位置；`moves` = 操作串（`U R D L`，`Z` = 撤销），每次最多 3000 个。
- `device` = 设备 ID（客户端首次运行时随机生成，保存在本机）。
- `end: true` = 主动结束（以当前分数结算）。游戏无路可走时服务器自动结算。
- `takeover: true` = 在另一台设备上接管这一局；之后旧设备提交会得到 `taken_over`。

返回：`{ ok, seq, status: "active" | "done", score, maxTile, flagged, inv?, rank? }`
- `seq` = 服务器已确认的操作数（客户端据此丢弃已确认部分）。
- `inv` = 本段含撤销时返回最新库存；`rank` = 结算时返回主榜排名。

错误码与客户端处理：

| 错误 | 含义 | 客户端 |
|---|---|---|
| `gap` (+`seq`) | 服务器进度落后于 `from` | 从 `seq` 重发 |
| `conflict` (+`seq`) | 与已保存的日志不一致 / 并发写入 | 转为本地局 |
| `taken_over` | 已在别的设备接管 | 转为本地局，提示 |
| `bad_move` / `no_items` / `no_undo` (+`void`) | 非法操作 / 挑战局用道具 / 撤销库存不足 → 本局作废 | 转为本地局 |
| `expired` | 超过提交期限（每日挑战：次日 UTC 2:00；其他：领票后 6 小时内必须首次提交） | 转为本地局 |
| `finished` | 本局已结算，不能再加操作 | 转为本地局 |
| `lb_paused` | 额度保护中 | 保留未确认操作，稍后重试（**不作废**） |
| `bad_token` / `forbidden` / `bad_moves` / `too_long` | 局票无效 / 不是自己的局 / 格式错误 / 超长 | 转为本地局 |

**幂等**：同一段重复提交、或与已确认部分重叠，服务器会核对重叠内容后跳过，不会重复计分或重复扣撤销。
**撤销扣费**：在同一个数据库事务里，只有本次检查点真正写入成功才扣；扣过的不会退，`assisted` 标记也不会撤销。
**风控**：一段 ≥100 步且平均超过 10 步/秒 → `flags + 1`（只标记，不直接判作弊；有标记的成绩不发周榜荣誉）。

### `POST /api/lb/board`
请求：`{ board: "challenge" | "casual", period: "daily" | "weekly" | "all", prev?: true }`

返回：`{ ok, key, closesAt, players, top: [{ rank, name, flag, look, score, max, moves, items, me }], me: { rank, score, max, moves } | null, honors }`
- 前 100 名（`boardSize`），每个服务器节点缓存 30 秒（自己的成绩变化会立即刷新本节点缓存）。
- `name`：玩家开启公开时为 Telegram 名字，否则为匿名的 `Player #1234`（服务器密钥派生，无法反推用户 ID）。
- `items`：休闲榜使用的道具次数，如 `{ "Z": 2 }`。

### `POST /api/lb/me`
返回：`{ profile: { public, flag, firstName, anon }, honors: [...], daily: { day, status: "none" | "active" | "done", score, closesAt }, paused }`

### `POST /api/lb/profile`
请求：`{ public: boolean, flag: "JP" | null }`（国旗由玩家自选，两位大写字母；服务器不按 IP 判断）

### 周榜荣誉
上周截止（含宽限期）后，第一个查看周榜的请求会自动结算（幂等，`settled` 表防重复）。门槛按**该榜独立有效玩家数**（不含被标记 / 隐藏的成绩）：

| 荣誉 | 名次 | 最少参赛人数 |
|---|---|---|
| `top1` 世界之巅 | 第 1 名 | 20 |
| `top10` 荣耀殿堂 | 前 10 名 | 100 |
| `top100` 百强精英 | 前 100 名 | 1000 |

挑战榜、休闲榜分别结算、分别记录。门槛写在 `config/leaderboard.json`。

## 二点五、推广来源与订单状态（v0.5.1）

- **来源**：玩家通过 `https://t.me/So2048Bot/play?startapp=<来源>` 打开时，`start_param` 包含在 Telegram 签名的 initData 里，服务器在**新玩家注册时**记入 `users.src`（之后不覆盖；无参数或格式不对 = `direct`）。格式：字母、数字、`_`、`-`，最长 64。
  - ⚠️ 签名只能证明参数没被中途篡改，但任何人都可以自己构造带参数的链接 → **只用于营销归因，不能作为邀请奖励的凭证**。
  - 游戏内分享自动使用：`sh_game` 分享游戏、`sh_score` 普通局成绩、`sh_daily` 每日挑战、`sh_ranked` 挑战局、`sh_rank` 排行榜名次、`sh_ach` 成就。推广时自己约定，例如 `reddit`、`x`、`yt`、`bili`、`ch_post1`（频道第 1 篇）。
- **订单状态**：`pending` 等待付款 → `paid` / `cancelled`（玩家取消）/ `expired`（超过 1 小时未付；后台查看订单或统计时自动标记）/ `failed`（发票创建失败）/ `refunded` / `purged`（测试订单清理）。

## 三、D1 额度保护

每个请求累计 D1 返回的 `rows_read` / `rows_written`，结束时记入 `quota` 表（按 UTC 日）。按占当日额度的比例分级降级（`config/leaderboard.json` → `quota`）：

| 超过 | 停止 |
|---|---|
| 50% `stats` | 非必要统计（开局数、活跃记录） |
| 70% `newRuns` | 开新的排名局（游戏照常，变本地局） |
| 85% `runs` | 进行中排名局的同步（客户端保留操作，稍后重试） |
| 95% `assets` | 成就奖励、普通撤销等资产写入 |
| 永不 | 支付、退款、订单履约、登录 |

额度默认按免费版（每日写 10 万、读 500 万）。升级付费版后在 Worker 变量里设置 `D1_WRITE_LIMIT` / `D1_READ_LIMIT`。

## 四、支付可靠性（v0.5.0 加固）

- **付款前确认**出现任何异常（如数据库不可用）→ 明确回复拒绝（不扣钱），不会让 Telegram 超时。
- **履约**：标记已付 + 记录流水号（`fulfill` 表主键）+ 发货在**同一个事务**里；同一流水号重复推送会整体回滚 → 不会重复发货。
- 发货失败时 webhook 返回 500，Telegram 会稍后重推。
- **对账**：`/api/admin/reconcile` 用 Telegram 的 `getStarTransactions` 核对每一笔玩家付款是否已发货；`{ fix: true }` 时补发。

## 五、管理接口（请求头 `X-Admin-Key`）

| 路径 | 说明 |
|---|---|
| `/api/admin/stats` | 用户数、日活、周活、开局数、订单统计 |
| `/api/admin/orders` | 最近 50 笔订单 |
| `/api/admin/webhook-info`、`/api/admin/set-webhook` | Telegram 推送设置 |
| `/api/admin/refund` `{ orderId }` | 退款（Stars 订单会调用 Telegram 退款） |
| `/api/admin/purge-test` | 清理测试资产 |
| `/api/admin/quota` | 最近 14 天 D1 用量与额度设置 |
| `/api/admin/growth` | v0.5.1：获客来源（全部 / 最近 30 天）+ 按注册日的次日、7 日留存；`incomplete: true` = 涉及的某天因额度保护停过活跃统计，留存偏低 |
| `/api/admin/star-balance` | v0.5.1：Bot 当前真实 Stars 余额（Telegram `getMyStarBalance`） |
| `/api/admin/reconcile` `{ fix?, offset?, limit? }` | Stars 流水对账 / 补发 |
| `/api/admin/lb-flagged` | 最近被风控标记的排名局 |
| `/api/admin/lb-hide` `{ board, period, userId, hidden? }` | 隐藏 / 恢复某条成绩（`board` 如 `classic:challenge`，`period` 如 `d:2026-12-05`、`w:2026-11-30`、`all`） |
| `/api/admin/settle` `{ board, period }` | 手动结算某周荣誉（一般不需要） |

## 六、数据库表（第一次请求时自动创建 / 升级）

| 表 | 用途 |
|---|---|
| `users` | 玩家（v0.5.0 新增列 `lb_public`、`lb_flag`；v0.5.1 新增 `src` 首次来源） |
| `inventory` `owned` `orders` `daily` `rewards` `activity` | 背包、所有权、订单、每日限额、成就奖励、活跃统计 |
| `fulfill` | 支付履约幂等（流水号主键） |
| `runs` | 排名局：检查点状态、完整操作日志、设备、道具、风控标记 |
| `scores` | 各榜各周期每人最好成绩（索引按排名顺序） |
| `honors` `settled` | 周榜荣誉与结算记录 |
| `quota` | 每日 D1 读写计数（v0.5.1 新增 `stats_off`：当天停过活跃统计） |

## 七、引擎同步

排行榜重放用的引擎**嵌在 worker.js 里**（因为部署方式是整份粘贴）。改了 `core/engine.js` 之后：

```bash
python3 tools/sync_engine.py          # 复制进 worker.js
python3 tools/sync_engine.py --check  # 检查是否一致（测试前跑）
```

规则一旦变化（影响重放结果），`ENGINE_VERSION` 必须 +1；不同版本的成绩不能混排（`runs.ruleset` 已记录）。
