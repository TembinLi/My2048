# 模拟 api.telegram.org（本地测试用）：记录所有调用到 /tmp/tgmock/calls.jsonl，按方法返回合理结果
# 用法：python3 tg_mock.py   （监听 127.0.0.1:8799）
import json, sys, os
os.makedirs('/tmp/tgmock', exist_ok=True)
from http.server import BaseHTTPRequestHandler, HTTPServer
LOG = '/tmp/tgmock/calls.jsonl'
class H(BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0); body = json.loads(self.rfile.read(n) or b'{}')
        method = self.path.rsplit('/', 1)[-1]; token = self.path.split('/')[1]
        open(LOG, 'a').write(json.dumps({'method': method, 'token': token, 'body': body}) + '\n')
        result = True
        if method == 'createInvoiceLink': result = 'https://t.me/$mockinvoice_' + body['payload']
        if method == 'getWebhookInfo': result = {'url': 'mock', 'pending_update_count': 0}
        if method == 'getMyStarBalance': result = {'amount': 1, 'nanostar_amount': 0}
        if method == 'getStarTransactions':   # 对账测试：从 star_tx.json 读模拟流水
            f = '/tmp/tgmock/star_tx.json'
            result = {'transactions': json.load(open(f)) if os.path.exists(f) else []}
        out = json.dumps({'ok': True, 'result': result}).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(out)
    def log_message(self, *a): pass
HTTPServer(('127.0.0.1', 8799), H).serve_forever()
