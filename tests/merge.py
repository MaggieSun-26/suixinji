# -*- coding: utf-8 -*-
"""读窗口时把每次看到的几条接在一起：不能越接越多，不能丢，也不能把别的对话接进来。内容是编的。"""
import sys, os, tempfile
os.environ['BKBJ_HOME'] = tempfile.mkdtemp(); sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plugin', 'server'))
import core
bad = 0


def ok(n, c, x=''):
    global bad
    print(('✓ ' if c else '✗ ') + n, '' if c else x); bad |= not c


def U(t): return {'role': 'user', 'blocks': [{'kind': 'p', 'level': 0, 'md': t, 'key': core.key_of(t)}]}
def A(*t): return dict(U(''), role='ai', blocks=[{'kind': 'p', 'level': 0, 'md': x, 'key': core.key_of(x)} for x in t])
def ans(n, k=3): return A(*['第 %d 次回答的第 %d 段，正文内容在这里' % (n, i) for i in range(k)])
def ask(n): return U('第 %d 次提问，写得长一点' % n)
def txt(ms): return [(m['role'][0], m['blocks'][0]['md'][:14]) for m in ms]
def feed(old, *views):
    for v in views: old = core.merge_msgs(old, v) if old else v
    return old


base = [x for n in range(1, 6) for x in (ask(n), ans(n))]
think = [base[-2:] + [U('重新做吧'), A(s)] for s in ['正在思考'] * 40 + ['我会', '我会先核对资料', '我会先核对资料，再整理成两份'] + ['正在思考'] * 20 + ['找到了几组新资料，可以直接检验判断']]
r = feed(base, *think); ok('AI 思考时读 64 次，只多出一问一答', len(r) == 12, (len(r), txt(r)[10:20]))
r = feed(r, base[-2:] + [U('重新做吧'), ans(6)]); ok('写完以后，思考时的过程话换成正式回答', len(r) == 12 and r[-1] == ans(6), txt(r)[10:])
r2 = feed(r, [U('重新做吧'), ans(6), U('继续'), A('正在思考')], [ans(6), U('继续'), ans(7)]); ok('接着问，前后都不重复', txt(r2) == txt(base + [U('重新做吧'), ans(6), U('继续'), ans(7)]), txt(r2)[9:])
ok('往上翻，再翻回来，一条不多一条不少', txt(feed(r2, r2[2:5], r2[0:3], r2[5:9], r2[10:14])) == txt(r2))
ok('画面里只有短句时不乱接', txt(feed(r2, [U('继续'), A('正在思考')])) == txt(r2))
same = [ask(1), ans(1), ask(2), ans(2), ask(1), ans(3), ask(4), ans(4)]; ok('同一句话问过两遍，中间的不丢', txt(feed(same, [ask(1), ans(3), ask(4)], [ask(1), ans(1)])) == txt(same), txt(feed(same, [ask(1), ans(3), ask(4)])))
ok('只看到长回答的开头，后面的提问还在', txt(feed(r2, [ask(5), ans(5)])) == txt(r2))
r = feed(base[6:], base[0:2]); r = feed(r, base[0:4], base[3:6]); ok('从结尾跳到开头再往下翻，中间没接上时不重复', len(r) == 10, txt(r))
r = feed(r, base[5:8]); ok('中间读到了，前后自动排对', txt(r) == txt(base) and not any(m.get('gap') for m in r), txt(r))
r = feed(base[6:], base[0:2], base[4:7], base[1:5]); ok('从两头往中间翻，也排得对', txt(r) == txt(base), txt(r))
junk = base + [U('重新做吧'), A('正在思考')] * 30 + [U('重新做吧')] * 20 + [A('正在思考')] * 60; r = feed(junk, base[-2:] + [U('重新做吧'), ans(6)]); ok('以前攒下的重复内容，读一次就清掉', len(r) == 12, (len(r), txt(r)[10:16]))
# 换对话：标题先换，正文还是上一个的
c = core.db(); other = [x for n in range(20, 24) for x in (ask(n), ans(n))]
core.save_window(c, 'chatgpt', '甲', base); core.save_window(c, 'chatgpt', '乙', other)
try: core.save_window(c, 'chatgpt', '甲', other, sure=True)
except RuntimeError: pass
import json
got = json.loads(c.execute('select snapshot from convs where title=?', ('甲',)).fetchone()['snapshot']); ok('标题换了、正文还没换时，不把乙的内容接到甲里', txt(got) == txt(base), txt(got))
core.save_window(c, 'chatgpt', '乙的分支', other + [ask(30)]); got = json.loads(c.execute('select snapshot from convs where title=?', ('乙的分支',)).fetchone()['snapshot']); ok('从乙分出来的新对话照样能读', len(got) == 9)
core.save_window(c, 'chatgpt', '丙', other); core.save_window(c, 'chatgpt', '丙', [ask(40), ans(40)]); got = json.loads(c.execute('select snapshot from convs where title=?', ('丙',)).fetchone()['snapshot']); ok('第一次读就读串了，等真的正文来了会换掉', txt(got) == txt([ask(40), ans(40)]), txt(got))
sys.exit(bad)
