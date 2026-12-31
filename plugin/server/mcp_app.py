# -*- coding: utf-8 -*-
"""随心记的插件入口（MCP App）。

ChatGPT、WorkBuddy、Claude 按同一套公开规范启动它：一行一条 JSON，从标准输入读、往标准输出写。
面板就是 panel/ 里那一份，打包成一个自带样式和脚本的网页交给软件显示。
不监听端口，不需要任何系统权限；摘录仍存在本机的同一个库里。
"""
import sys, os, json, re, base64, threading, subprocess, time, urllib.request

import core

URI = 'ui://suixinji/panel.html'
MIME = 'text/html;profile=mcp-app'
PROTOCOLS = ('2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25')
UUID = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', re.I)
PREFIX = {'chatgpt': 'codex', 'claude': 'cc', 'workbuddy': 'wb'}
LOCAL = {'chatgpt': 'codex', 'claude': 'claude-code', 'workbuddy': 'workbuddy'}
ME = {'app': os.environ.get('BKBJ_HOST') or '', 'client': '', 'ui': False}
BG = {'at': 0, 'on': False}


def app_of(name):
    n = (name or '').lower()
    if 'codex' in n or 'chatgpt' in n or 'openai' in n:
        return 'chatgpt'
    if 'workbuddy' in n or 'codebuddy' in n or 'genie' in n:
        return 'workbuddy'
    return 'claude' if 'claude' in n else ''


# ───────────────────────── 面板网页 ─────────────────────────

def read(name, mode='r'):
    with open(os.path.join(core.PANEL, name), mode, **({} if 'b' in mode else {'encoding': 'utf-8'})) as f:
        return f.read()


def icon():
    return 'data:image/png;base64,' + base64.b64encode(read('icon.png', 'rb')).decode()


def page():
    """样式和脚本都写进一个文件，软件里显示时不用再去别处取东西。"""
    h = read('index.html')
    h = h.replace('<link rel="icon" href="icon.png">', '<link rel="icon" href="%s">' % icon())
    h = h.replace('<link rel="stylesheet" href="panel.css">', '<style>' + read('panel.css') + '</style>')
    head = '<script>window.BKBJ_APP=%s</script>' % json.dumps({'app': ME['app'], 'v': core.VERSION})
    return re.sub(r'<script src="([\w.]+)"></script>', lambda m: (head if m.group(1) == 'dom2md.js' else '') + '<script>' + read(m.group(1)).replace('</script', '<\\/script') + '</script>', h)


# ───────────────────────── 当前是哪个对话 ─────────────────────────

def thread_of(o, depth=0):
    """软件调用时会附带说明是哪个对话发起的，各家写法不同，只认名字里带 thread / session / conversation 的编号。"""
    if depth > 4:
        return None
    if isinstance(o, str) and o[:1] == '{':
        try:
            o = json.loads(o)
        except ValueError:
            return None
    if not isinstance(o, dict):
        return None
    for k, v in o.items():
        if isinstance(v, str) and UUID.match(v) and re.search(r'(thread|session|conversation)_?-?id$', k, re.I):
            return v
    for v in o.values():
        t = thread_of(v, depth + 1)
        if t:
            return t
    return None


def background():
    """装过后台助手的电脑，读普通聊天、跟随滚动都交给它。"""
    if time.time() - BG['at'] > 5:
        BG['at'] = time.time()
        try:
            BG['on'] = bool(ask_bg('status', {}, 2).get('native'))
        except Exception:
            BG['on'] = False
    return BG['on']


def ask_bg(m, p, timeout=130):
    r = urllib.request.Request('http://127.0.0.1:%d/' % core.PORT, json.dumps({'m': m, 'p': p}).encode(),
                               {'X-Bkbj': '1', 'Content-Type': 'application/json', 'Host': '127.0.0.1:%d' % core.PORT})
    op = urllib.request.build_opener(urllib.request.ProxyHandler({}))      # 本机地址不走代理
    d = json.loads(op.open(r, timeout=timeout).read())
    if d.get('err'):
        raise RuntimeError(d['err'])
    return d.get('ok')


def local_conv(tid):
    """编号对得上本机的哪个对话。先认当前软件自己的，再认别家的。"""
    order = sorted(('codex', 'cc', 'wb'), key=lambda x: x != PREFIX.get(ME['app']))
    c = core.db()
    try:
        for pre in order:
            try:
                lc = core.open_local(c, pre + ':' + tid)
            except Exception:
                continue
            return {'id': lc.id, 'source': lc.source, 'title': core.local_title(c, lc.id, lc.path) or '这个对话'}
    finally:
        c.close()
    return None


def here(p, meta):
    tid = thread_of(meta) or p.get('mine')
    hit = local_conv(tid) if tid and UUID.match(tid) else None
    if hit:
        if ME['app'] == 'chatgpt' and background():     # 有后台助手，就顺便拿到左边滚到了哪
            try:
                r = ask_bg('here', {'host': 'chatgpt', 'local': True}, 8)
                if r.get('id') == hit['id']:
                    return dict(r, ax=True)
            except Exception:
                pass
        return dict(hit, ax=True)
    if ME['app'] == 'chatgpt' and background():
        r = ask_bg('here', {'host': 'chatgpt', 'again': p.get('again')})
        if r.get('ax'):
            return r
        if tid:
            return {'ax': True, 'cloud': 'locked'}
    if tid or ME['client'].startswith('claude-ai'):      # 知道是哪个对话，本机却没有：它只存在云端。别拿不相干的对话顶上
        return {'ax': True, 'cloud': ('ready' if ask_bg('native', {'op': 'axStatus'}).get('trusted') else 'locked') if background() else 'none'}
    c = core.db()
    try:
        r = core.r_latest(c, {'source': LOCAL.get(ME['app'], '')})
    finally:
        c.close()
    return dict(r or {}, ax=True, **({} if r else {'blank': True}))


# ───────────────────────── 网页做不到、要电脑来做的几件事 ─────────────────────────

def script(js, *a, timeout=120):
    r = subprocess.run(['/usr/bin/osascript', '-l', 'JavaScript', '-e', js] + list(a), stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    if r.returncode:
        raise RuntimeError(r.stderr.decode('utf-8', 'replace').strip()[-200:])
    return r.stdout.decode('utf-8', 'replace').strip()


COPY = '''function run(a){ObjC.import("AppKit");const r=f=>$.NSString.stringWithContentsOfFileEncodingError(f,4,null);const p=$.NSPasteboard.generalPasteboard;p.clearContents;
p.setStringForType(r(a[0]),"public.utf8-plain-text");p.setStringForType(r(a[1]),"public.html");}'''
PICK = '''function run(){const a=Application.currentApplication();a.includeStandardAdditions=true;a.activate();try{return a.chooseFolder({withPrompt:"摘录存到哪个文件夹"}).toString()}catch(e){return ""}}'''


def native(op, p):
    if op == 'copy':
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            fs = [os.path.join(d, x) for x in ('t', 'h')]
            for f, t in zip(fs, (p.get('md') or '', '<meta charset="utf-8">' + (p.get('html') or ''))):
                with open(f, 'w', encoding='utf-8') as o:
                    o.write(t)
            script(COPY, *fs, timeout=15)
        return {}
    if op == 'openFile':
        f = os.path.realpath(p.get('path') or ''); c = core.db()
        try:
            root = os.path.realpath(core.settings(c)['folder']); vault = core.in_vault(root)
        finally:
            c.close()
        if not f.startswith(root + os.sep) or not f.endswith('.md') or not os.path.isfile(f):
            raise RuntimeError('没找到这个文件，可能已经移走了。')
        from urllib.parse import quote
        if not vault or subprocess.call(['/usr/bin/open', 'obsidian://open?path=' + quote(f, safe='')]):
            subprocess.call(['/usr/bin/open', '-R', f])
        return {}
    if op == 'pickFolder':
        return {'path': script(PICK, timeout=600)}
    if op == 'installHelper':
        r = subprocess.run(['/bin/sh', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'helper.sh'), 'install'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        BG['at'] = 0
        if r.returncode:
            raise RuntimeError(r.stderr.decode('utf-8', 'replace').strip()[-200:] or '后台助手没装上。')
        core.note('从面板装好了后台助手'); return {}
    if background():
        return ask_bg('native', {'op': op, 'p': p})
    if op == 'axStatus':
        return {'trusted': False}
    raise RuntimeError('这台电脑还没装后台助手。')


def panel(m, p, meta):
    if m == 'here':
        return here(p, meta)
    if m == 'native':
        return native(p.get('op'), p.get('p') or {})
    if m in ('where', 'copied'):
        if not background():
            raise RuntimeError('没有后台助手。')
        return ask_bg(m, p)
    r = core.handle({'m': m, 'p': p})
    if r.get('err'):
        raise RuntimeError(r['err'])
    ok = r['ok']
    if m == 'status':
        ok['native'], ok['helper'] = True, background()
    if m == 'rev':
        ok['copied'] = 0
        if BG['on']:
            try:
                ok['copied'] = (ask_bg('rev', {}, 3) or {}).get('copied', 0)
            except Exception:
                pass
    return ok


# ───────────────────────── 和软件对话 ─────────────────────────

def tools():
    ui = {'resourceUri': URI, 'visibility': ['model', 'app']}
    l = [{
        'name': 'open_panel', 'title': '随心记',
        'description': '在对话旁边打开“随心记”面板：把当前对话拆成一段一段，用户勾选、批注、整理、导出。用户说“打开随心记”“我要摘录这个对话”时调用。',
        'inputSchema': {'type': 'object', 'properties': {}},
        'annotations': {'readOnlyHint': True, 'destructiveHint': False, 'idempotentHint': True, 'openWorldHint': False},
        'icons': [{'src': icon(), 'mimeType': 'image/png', 'sizes': ['32x32']}],
        '_meta': {'ui': ui, 'ui/resourceUri': URI, 'openai/outputTemplate': URI,
                  'openai/ui': {'entrypoints': [{'type': 'thread'}, {'type': 'global'}]}},
    }]
    if ME['ui'] or ME['app'] != 'claude':       # 只给面板自己用。不认面板的软件里就不摆出来，免得 AI 误用
        l.append({
            'name': 'panel_call', 'title': '随心记面板', 'description': '只供随心记的面板内部使用，AI 不要调用。',
            'inputSchema': {'type': 'object', 'properties': {'m': {'type': 'string'}, 'p': {'type': 'object'}}, 'required': ['m']},
            'annotations': {'readOnlyHint': True, 'destructiveHint': False, 'openWorldHint': False},
            '_meta': {'ui': {'visibility': ['app']}, 'openai/widgetAccessible': True, 'openai/visibility': 'private'},
        })
    return l


def resource():
    return {'uri': URI, 'name': 'panel', 'title': '随心记', 'mimeType': MIME,
            '_meta': {'ui': {'prefersBorder': False, 'csp': {'connectDomains': [], 'resourceDomains': []}, 'permissions': {'clipboardWrite': {}}}}}


def web_url(tid):
    """软件不能显示面板时，用浏览器打开同一个面板。没有后台服务就临时开一个。"""
    base = 'http://localhost:%d/' % core.PORT

    def up():
        try:
            urllib.request.build_opener(urllib.request.ProxyHandler({})).open(base, timeout=1).close(); return True
        except Exception:
            return False
    if not up():
        subprocess.Popen([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'core.py'), 'http'], stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        for _ in range(30):
            if up():
                break
            time.sleep(.2)
    hit = local_conv(tid) if tid else None
    k = {'codex': 'codex', 'cc': 'cc', 'wb': 'wb'}.get(hit['id'].split(':')[0]) if hit else None
    return base + ('?%s=%s' % (k, tid) if k else '')


def call(name, a, meta):
    if name == 'open_panel':
        tid = thread_of(meta)
        if not ME['ui'] and ME['app'] == 'claude':
            u = web_url(tid)
            return {'content': [{'type': 'text', 'text': '随心记的地址：%s 。如果有内置浏览器工具，用它在侧边栏打开这个地址；没有就把地址发给用户点开。' % u}]}
        return {'content': [{'type': 'text', 'text': '随心记已打开。用户会自己在面板里勾选，不需要再做别的。'}], 'structuredContent': {'mine': tid}}
    if name == 'panel_call':
        try:
            r = {'ok': panel(str(a.get('m')), a.get('p') or {}, meta)}
        except Exception as e:
            r = {'err': str(e) or e.__class__.__name__}
        return {'content': [{'type': 'text', 'text': ''}], 'structuredContent': r}
    raise KeyError(name)


def shape(o, d=0):
    """排查用：只记字段名，不记内容。"""
    return {k: shape(v, d + 1) if isinstance(v, dict) and d < 3 else type(v).__name__ for k, v in o.items()} if isinstance(o, dict) else type(o).__name__


SEEN = set()


def answer(m, p):
    if m == 'initialize':
        ci, cap = p.get('clientInfo') or {}, p.get('capabilities') or {}
        ME['client'] = ci.get('name') or ''
        ME['app'] = ME['app'] or app_of(ME['client'])
        ME['ui'] = 'io.modelcontextprotocol/ui' in json.dumps(cap)
        core.note('插件启动：%s %s，能显示面板=%s' % (ME['client'], ci.get('version') or '', ME['ui']))
        v = p.get('protocolVersion')
        return {'protocolVersion': v if v in PROTOCOLS else PROTOCOLS[-1], 'capabilities': {'tools': {}, 'resources': {}},
                'serverInfo': {'name': 'suixinji', 'title': '随心记', 'version': core.VERSION, 'icons': [{'src': icon(), 'mimeType': 'image/png'}]}}
    if m == 'ping':
        return {}
    if m == 'tools/list':
        return {'tools': tools()}
    if m == 'resources/list':
        return {'resources': [resource()]}
    if m == 'resources/templates/list':
        return {'resourceTemplates': []}
    if m == 'resources/read':
        if p.get('uri') != URI:
            raise KeyError(p.get('uri'))
        core.note('面板网页已取走：' + (ME['app'] or '未知软件'))
        return {'contents': [dict(resource(), text=page())]}
    if m == 'tools/call':
        meta = p.get('_meta') or {}
        k = p.get('name'), json.dumps(shape(meta), sort_keys=True)
        if k not in SEEN and len(SEEN) < 20:
            SEEN.add(k); core.note('调用 %s，附带字段 %s' % k)
        return call(p.get('name'), p.get('arguments') or {}, meta)
    raise NotImplementedError(m)


def main():
    inp, out, lock = sys.stdin.buffer, sys.stdout.buffer, threading.Lock()
    os.makedirs(core.ROOT, mode=0o700, exist_ok=True)

    def send(o):
        with lock:
            try:
                out.write(json.dumps(o, ensure_ascii=False).encode('utf-8', 'replace') + b'\n'); out.flush()
            except (BrokenPipeError, ValueError):
                pass

    def work(d):
        try:
            send({'jsonrpc': '2.0', 'id': d['id'], 'result': answer(d.get('method'), d.get('params') or {})})
        except (NotImplementedError, KeyError) as e:
            send({'jsonrpc': '2.0', 'id': d['id'], 'error': {'code': -32601 if isinstance(e, NotImplementedError) else -32602, 'message': '没有这一项：%s' % e}})
        except Exception as e:
            core.note('出错：%s %s' % (d.get('method'), e.__class__.__name__))
            send({'jsonrpc': '2.0', 'id': d['id'], 'error': {'code': -32603, 'message': str(e) or e.__class__.__name__}})
    ts = []
    for line in inp:
        try:
            d = json.loads(line)
        except ValueError:
            continue
        for x in d if isinstance(d, list) else [d]:
            if not isinstance(x, dict) or 'id' not in x or 'method' not in x:
                continue
            if x['method'] == 'initialize':
                work(x); continue
            t = threading.Thread(target=work, args=(x,), daemon=True); t.start()
            ts = [y for y in ts if y.is_alive()] + [t]
    for t in ts:        # 软件关掉了连接：把手头正在存的做完再走
        t.join(15)


if __name__ == '__main__':
    main()
