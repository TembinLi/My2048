# 服务端本地测试

全部是假数据，不连真实的 Telegram 和 Cloudflare。

```bash
# 1) 仓库根目录：提供 products.json
python3 -m http.server 8765
# 2) 模拟 Telegram Bot API
python3 server/test/tg_mock.py
# 3) server/test 目录：启动本地 Worker + D1
cp wrangler.toml.example wrangler.toml && cp .dev.vars.example .dev.vars
npx wrangler dev --local --port 8787 --ip 127.0.0.1
# 4) 跑测试
node api_test.mjs    # 身份验证、背包、测试模式购买、成就奖励、运营统计
node pay_test.mjs    # Stars 发票、付款前确认、到账发货、防重复、伪造推送、退款、清理测试资产、Bot 指令
node pay2_test.mjs   # v0.5.0 支付加固：对账补发、同一流水号只发一次
node growth_test.mjs # v0.5.1：推广来源只记首次、取消订单、取消与付款同时发生仍发货、增长统计、Stars 余额（9 项）
node lb_test.mjs     # v0.5.0 排行榜：分段同步、幂等、断线恢复、换设备接管、并发、撤销扣费、挑战禁道具、每日首局、跨日宽限期、超长对局（44 项）
# 额度保护测试：另开一个“额度很小”的 Worker（端口和调试端口都要不同）
npx wrangler dev --local --port 8788 --ip 127.0.0.1 --inspector-port 9231 --persist-to /tmp/wq --var D1_WRITE_LIMIT:400
node quota_test.mjs  # 统计先停 → 70% 停新排名局 → 进行中的局仍可提交 → 支付永不拦截
```

每次重跑前清空本地数据库：删除 `server/test/.wrangler/state`（lb_test 每次自动用新的测试用户，可以不清）。
跑测试前先确认引擎已同步：在仓库根目录 `python3 tools/sync_engine.py --check`。
