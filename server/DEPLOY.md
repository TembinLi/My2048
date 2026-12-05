# So 2048! 服务端部署说明（Cloudflare，全程网页操作）

> Cloudflare 后台的按钮名称偶尔会调整，如果和下面写的不完全一样，找意思相近的即可。

## 第 1 步：创建数据库（D1）

1. 登录 dash.cloudflare.com
2. 左侧菜单 **Storage & databases → D1 SQL database → Create Database**
3. 名称填 `so2048`，点 **Create**

数据表不用自己建，服务端第一次运行时会自动创建。

## 第 2 步：创建 Worker

1. 左侧菜单 **Workers & Pages → Create application → Start with Hello World!**
2. 名称填 `so2048-api`，点 **Deploy**
3. 部署完成后点 **Edit code**
4. 把编辑器里的内容**全部删掉**，粘贴 `server/worker.js` 的全部内容
5. 点右上角 **Deploy**

## 第 3 步：绑定数据库

1. 回到 `so2048-api` 的页面 → **Bindings** → **Add binding**
2. 选 **D1 database**
3. Variable name 填 **`DB`**（必须是大写的 DB），数据库选 `so2048`
4. 保存

## 第 4 步：填写变量和密钥

`so2048-api` → **Settings → Variables and Secrets → Add**，逐个添加：

| 名称 | 类型 | 值 |
|---|---|---|
| `BOT_TOKEN` | **Secret** | 你的 Bot Token（@BotFather 给的那串） |
| `ADMIN_KEY` | **Secret** | 自己编一串长密码，用来看运营统计 |
| `ALLOWED_ORIGIN` | Text | `https://tembinli.github.io` |
| `PRODUCTS_URL` | Text | `https://tembinli.github.io/My2048/config/products.json` |
| `SHOP_TEST_MODE` | Text | `1` |

⚠️ BOT_TOKEN 和 ADMIN_KEY 一定要选 **Secret**，保存后就看不到明文了，这是正常的。

保存后 Cloudflare 会自动重新部署。

## 第 5 步：检查

浏览器打开（把 `xxx` 换成你的子域名，在 Worker 页面上能看到完整地址）：

```
https://so2048-api.tembinli888.workers.dev/api/health
```

看到下面这样就成功了：

```json
{"ok":true,"db":true,"token":true,"testMode":true}
```

- `db:false` → 第 3 步的绑定名不是 `DB`
- `token:false` → 第 4 步的 BOT_TOKEN 没填好

## 第 6 步：让游戏连上服务端

打开 GitHub 上的 `core/app.js`，找到：

```js
API_BASE: '',
```

改成你的地址（结尾不要带斜杠）：

```js
API_BASE: 'https://so2048-api.tembinli888.workers.dev',
```

提交后等一两分钟，重新打开 Mini App 即可。

## 运营统计

浏览器打开：

```
https://so2048-api.tembinli888.workers.dev/api/admin/stats?key=你的ADMIN_KEY
```

可以看到：总玩家数、今日新增、今日活跃（DAU）、7 日活跃（WAU）、今日开局数、订单统计、热门商品。

## 说明

- **价格只有一个来源**：服务端读取 GitHub Pages 上的 `config/products.json`（缓存 5 分钟）。改价只改这个文件
- **限定截止日期**：写在 `products.json` 对应商品的 `"until": "YYYY-MM-DD"`，服务端按服务器日期（UTC）判断，改手机时间没用
- **“每天”按 UTC 计算**：北京时间早上 8 点刷新每日免费撤销和购买上限
- **测试订单**：`SHOP_TEST_MODE=1` 时购买不扣 Stars，订单标记为 `test`；接入真实支付时会统一清理，不会变成正式资产
- **成就奖励表**：在 `worker.js` 顶部的 `REWARDS`，以后新增带奖励的成就时要同步加上
- **中国大陆网络**：`workers.dev` 域名在大陆访问不稳定。Telegram 用户一般不受影响；以后可以给 Worker 绑定自己的域名
- **离线兜底**：服务端连不上时，游戏会自动退回本地存档模式，不影响游玩

---

# v0.4.10 升级：接入真实 Stars 支付

## 第 1 步：更新服务端代码

Workers → `so2048-api` → **Edit code** → 全部删掉，粘贴新的 `worker.js` → **Deploy**。数据库会自动升级，原有数据不受影响。

## 第 2 步：新增 5 个变量

Settings → Variables and Secrets → Add：

| 名称 | 类型 | 值 |
|---|---|---|
| `WEBHOOK_SECRET` | **Secret** | 自己编一串，只能用字母、数字、`_`、`-`，例如 `So2048_hook_xxxx` |
| `PAY_TESTERS` | Text | 你的 Telegram 用户 ID（D1 里 orders 表 user_id 那一列） |
| `PAYMENTS_ENABLED` | Text | `0`（先别开！只有测试员走真实支付） |
| `SUPPORT_CONTACT` | Text | 客服联系方式，例如 `@你的用户名` |
| `WEBAPP_URL` | Text | `https://tembinli.github.io/My2048/` |

保存后打开 `/api/health`，应看到 `"webhookSecret":true, "paymentsEnabled":false, "testers":1`。

## 第 3 步：上传前端

照常解压覆盖上传 GitHub。这次多了两个页面：
- `terms.html`：用户协议与隐私说明（Telegram 要求购买前能看到条款）
- `admin.html`：管理后台

## 第 4 步：设置 Telegram 推送（一次性）

1. 打开 `https://tembinli.github.io/My2048/admin.html`
2. 输入 ADMIN_KEY，点「登录 / 刷新」
3. 点 **「设置 Telegram 推送（Webhook）+ 指令菜单」**，看到 `"ok": true` 即成功
4. 点「查看推送状态」，`url` 应该是 `https://so2048-api.tembinli888.workers.dev/tg/webhook`

现在给 @So2048Bot 发 `/start`，会收到带「开始游戏」按钮的欢迎消息；`/paysupport` 和 `/terms` 也可以用了。

## 第 5 步：自己真付一笔

1. 在 Telegram 里打开游戏 → 商店 → 道具，第一个是只有你能看到的 **「撤销 ×1 · 1⭐ · 支付测试」**
2. 点购买 → 确认 → 弹出 Telegram 的 Stars 付款窗口 → 付款
3. 几秒后提示「购买成功」，撤销 +1
4. 在管理后台的订单列表里能看到这笔 `stars · paid`
5. 点这笔订单右边的 **「退款」**，1⭐ 会退回你的账户，撤销 −1

## 正式上线清单（等内容准备好再做）

- [ ] 管理后台点 **「清理全部测试资产」**
- [ ] 把 `PAYMENTS_ENABLED` 改成 `1`
- [ ] 把 `SHOP_TEST_MODE` 改成 `0`
- [ ] 确认 `SUPPORT_CONTACT` 是你能及时回复的账号
- [ ] 再自己真付一笔小额，确认正常

## 安全说明

- **不会重复发货**：每笔付款按 Telegram 支付流水号只发一次货，重复推送会被忽略
- **伪造通知会被拒绝**：推送必须带 `WEBHOOK_SECRET`，否则直接 403
- **金额核对**：付款前和到账时都核对订单号、玩家、货币（XTR）和金额
- **管理接口只认请求头**：密码不会出现在网址里
- **Bot Token 不出 Cloudflare**：设置推送由服务器自己完成

---

# v0.5.0 升级：全球排行榜 + 支付加固

**不需要新增任何变量或密钥**，也不需要手动建表：数据库会在第一次请求时自动升级（新增 7 张表、给 `users` 加 2 列，原有数据不受影响）。

## 第 1 步：更新服务端代码
Cloudflare 后台 → Workers → **so2048-api** → **Edit code** → 用新的 `server/worker.js` **整份替换** → **Deploy**。

> 新的 worker.js 比以前长很多（里面嵌了一份游戏引擎，用来重放验证排行榜成绩），这是正常的。

## 第 2 步：上传前端
把补丁包里的文件按原路径上传到 GitHub（注意新增的 `config/leaderboard.json` 和 `core/leaderboard.js`）。

## 第 3 步：检查
浏览器打开 `https://so2048-api.tembinli888.workers.dev/api/health`，应看到 `"version":"0.5.0"`、`"engine":1`，以及当天的额度用量 `quota`。

## 第 4 步：在 Telegram 里试一下
1. 打开游戏 → 顶部出现「☕ 休闲榜」小标签 = 普通局已经在计入休闲榜
2. 点工具栏新增的 🏆 → 排行榜 → 「开始今日挑战」→ 走几步 → 点顶部「每日挑战 · 结束」→ 结束并提交
3. 回到排行榜，能看到自己的成绩；再点「开始今日挑战」应提示「今日挑战已完成，可以练习」

## 可选设置

| 变量 | 什么时候设置 |
|---|---|
| `D1_WRITE_LIMIT` / `D1_READ_LIMIT` | 升级 Workers 付费版后，把额度改成付费版的数值，排行榜就不会在 70% 时暂停 |
| `RUN_SECRET`（Secret） | 想让排行榜局票用独立密钥时（不设置则由 Bot Token 派生，也是安全的）。**更换后正在进行的局会失效** |

排行榜参数（分段步数、宽限期、荣誉门槛、额度保护线）都在 `config/leaderboard.json`，改完上传 GitHub，5 分钟内生效，不用重新部署 Worker。

## 新的管理工具（请求头 `X-Admin-Key`）
- `/api/admin/quota`：最近 14 天数据库用量
- `/api/admin/reconcile`：用 Telegram 的 Stars 流水对账，找出“付了钱但没发货”的订单；带 `{"fix":true}` 自动补发
- `/api/admin/lb-flagged`、`/api/admin/lb-hide`：查看可疑成绩、隐藏成绩

详细接口见 `server/API.md`。

## v0.5.0 支付加固说明
- **数据库出问题时不会收钱**：付款前确认出现任何异常都会明确拒绝，玩家不会被扣 Stars
- **付了钱一定能拿到**：标记已付和发货在同一个事务里；发货失败会让 Telegram 自动重推；还可以用对账工具补发
- **不会重复发货**：同一笔支付流水号只能发货一次（新增 `fulfill` 表做保证）

---

# v0.5.1 升级：社区更新（官方频道、分享、来源追踪、留存统计）

同样**不需要新增变量**，数据库自动升级（`users` 加 `src` 列，`quota` 加 `stats_off` 列）。

1. Cloudflare：`server/worker.js` 整份替换 → Deploy。`/api/health` 应显示 `"version":"0.5.1"`。
2. GitHub：按原路径上传其余文件。
3. 管理后台新增两个按钮：「增长统计（来源 / 留存）」「Bot 真实 Stars 余额」。

## 推广链接怎么用
每个渠道用不同的来源参数，后台「增长统计」就能看到每个渠道带来多少新玩家：

| 渠道 | 链接 |
|---|---|
| 官方频道第 1 篇 | `https://t.me/So2048Bot/play?startapp=ch_post1` |
| Reddit | `https://t.me/So2048Bot/play?startapp=reddit` |
| X（推特） | `https://t.me/So2048Bot/play?startapp=x` |
| YouTube | `https://t.me/So2048Bot/play?startapp=yt` |
| B 站 | `https://t.me/So2048Bot/play?startapp=bili` |

参数只能用字母、数字、`_`、`-`（最长 64）。只记录玩家**第一次**进来的来源。玩家在游戏里分享时会自动带上 `sh_…` 来源。
