"""六个程序同时猛写，看有没有丢。"""
import sys, os, subprocess, tempfile, json, struct, time
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plugin', 'server', 'core.py'); home = tempfile.mkdtemp(); N, K = 6, 80
def msg(w, k): b = json.dumps({'id': k, 'm': 'add', 'p': {'conv': {'id': 'web:t:%d' % (k % 3), 'source': 'chatgpt', 'channel': 'web', 'title': 't'}, 'blocks': [{'key': '%d-%d' % (w, k), 'kind': 'p', 'md': '第%d条' % k}]}}).encode(); return struct.pack('@I', len(b)) + b
t = time.time(); ps = [subprocess.Popen(['/usr/bin/python3', here, 'chrome-extension://x/'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=dict(os.environ, BKBJ_HOME=home)) for _ in range(N)]
import threading; outs = [None] * N
def go(i): outs[i] = ps[i].communicate(b''.join(msg(i, k) for k in range(K)))[0]
ts = [threading.Thread(target=go, args=(i,)) for i in range(N)]; [x.start() for x in ts]; [x.join() for x in ts]
import sqlite3; n = sqlite3.connect(home + '/摘录.sqlite').execute('select count(*) from clips').fetchone()[0]
print('✓' if n == N * K and not any(b'"err"' in o for o in outs) else '✗', '同时写 %d 条，存下 %d 条，%.1f 秒' % (N * K, n, time.time() - t))
for o in outs:
    for m in __import__('re').findall(rb'"err": "([^"]*)', o)[:2]: print('  ', m.decode('unicode_escape') if b'\\u' in m else m.decode())
