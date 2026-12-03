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
https://so2048-api.xxx.workers.dev/api/health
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
API_BASE: 'https://so2048-api.xxx.workers.dev',
```

提交后等一两分钟，重新打开 Mini App 即可。

## 运营统计

浏览器打开：

```
https://so2048-api.xxx.workers.dev/api/admin/stats?key=你的ADMIN_KEY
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
