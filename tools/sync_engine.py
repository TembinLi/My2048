# 把 core/engine.js 原样复制进 server/worker.js 的引擎区块（排行榜重放必须与游戏用同一份规则）
# 用法（仓库根目录）：python3 tools/sync_engine.py          → 写入
#                    python3 tools/sync_engine.py --check  → 只检查是否一致（测试用），不一致时退出码 1
import sys, re
BEGIN, END = '/* @engine-begin（由 tools/sync_engine.py 从 core/engine.js 复制，请勿手改） */', '/* @engine-end */'
eng = open('core/engine.js', encoding='utf-8').read().rstrip() + '\n'
w = open('server/worker.js', encoding='utf-8').read()
i, j = w.index(BEGIN) + len(BEGIN), w.index(END)
if '--check' in sys.argv:
    ok = w[i:j].strip() == eng.strip()
    print('engine in sync' if ok else 'ENGINE OUT OF SYNC: run python3 tools/sync_engine.py')
    sys.exit(0 if ok else 1)
open('server/worker.js', 'w', encoding='utf-8').write(w[:i] + '\n' + eng + w[j:])
print('synced', len(eng), 'bytes')
