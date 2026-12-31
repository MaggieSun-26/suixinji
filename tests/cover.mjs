// 面板开在 ChatGPT 侧边栏里：对话被盖住、并排显示、换对话。后台程序和侧边栏助手都用仿真的，走真实的 core.py 和面板
import { createRequire } from 'module'; import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path';
const { chromium } = createRequire(process.env.PW + '/')('playwright-core'), SP = process.env.SP, PORT = +process.env.TPORT, wait = ms => new Promise(r => setTimeout(r, ms));
const D = SP + '/prog'; fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true }); fs.copyFileSync('core.py', D + '/core.py'); fs.cpSync('panel', D + '/panel', { recursive: true });
let bad = 0; const ok = (n, c, x = '') => { console.log((c ? '✓ ' : '✗ ') + n, c ? '' : x); if (!c) bad = 1; };
const st = SP + '/state.json', T = v => ({ r: 'AXStaticText', v }), says = s => ({ r: 'AXHeading', v: 5, k: ['sr-only'], c: [T(s)] }), P = (y, t) => ({ r: 'AXGroup', x: 320, y, w: 640, h: 20, c: [T(t)] });
const win = (title, kids, main = true) => ({ r: 'AXWebArea', t: title, c: [{ r: 'AXGroup', s: main ? 'AXLandmarkMain' : 'AXLandmarkRegion', x: 300, y: 100, w: 700, h: 600, c: [{ r: 'AXGroup', k: ['thread-scroll-container'], x: 300, y: 100, w: 700, h: 600, c: kids }] }] });
// ys：每段在左边画面里的高度。滚出去的贴在 100（上沿）或 700（下沿），跟真窗口一样
const talk = (name, paras, ys = []) => [says('你说：'), P(100, name + '的提问，写得长一点'), says('ChatGPT 说：'), ...paras.map((x, i) => P(ys[i] ?? 700, x)), { r: 'AXHeading', v: 4, k: ['sr-only', 'm-0'], c: [T('最新一条回复')] }];
const some = (name, n = 90) => Array.from({ length: n }, (_, i) => `${name}的第 ${i + 1} 段回复，这里是正文内容`), chat = (t, paras = some(t), ys) => win(t, talk(t, paras, ys)), covered = t => win(t, []);
const put = s => { fs.writeFileSync(st + '.tmp', JSON.stringify(s)); fs.renameSync(st + '.tmp', st); };
// 仿真助手：read 交出现在看得见的，flip 交出被盖住的那个对话；track 之后盯着位置，变了就报，跟真助手一样
fs.writeFileSync(D + '/side', `#!/usr/bin/python3
import sys,json,threading,time
S=${JSON.stringify(st)}; L=threading.Lock(); T={}
def out(o):
 with L: print(json.dumps(o),flush=True)
def number(n,l):
 n['e']=len(l); l.append(n)
 for k in n.get('c',[]): number(k,l)
 return l
def words(l): return [n.get('v') for n in l]
def stare():
 while True:
  time.sleep(.03)
  if not T.get('els'): continue
  s=json.load(open(S)); v=s['vis']; l=number(v,[])
  if s.get('asleep') or v['t']!=T['t'] or len(l)!=len(T['w']): T['els']=[]; out({'event':'dirty','gen':T['gen']}); continue
  if words(l)!=T['w']: T['w']=words(l); out({'event':'dirty','gen':T['gen']})
  ys=[l[e].get('y') for e in T['els']]; i=next((i for i,y in enumerate(ys) if y>102),len(ys)-1); p=(i,max(0,min(ys[i],700)-100))
  if p!=T['p']: T['p']=p; out({'event':'pos','gen':T['gen'],'i':i,'dy':p[1],'h':600})
threading.Thread(target=stare,daemon=True).start(); gen=0
out({'event':'ready','trusted':True})
for x in sys.stdin:
 d=json.loads(x); s=json.load(open(S)); op=d['op']
 if op in ('auto','flip'): open(${JSON.stringify(SP + '/ops')},'a').write(op+'\\n')
 if op=='track': T.update(els=[],t=last['t'],w=words(ll),gen=d['gen'],p=None); T['els']=d['els']; continue
 if op=='watch': continue
 if op=='read' and s.get('asleep'): out({'id':d['id'],'err':'ChatGPT 窗口还没准备好。'}); continue
 w=s.get('under') if op=='flip' else s['vis']
 if op in ('read','flip') and w: last=w; ll=number(w,[]); gen+=1
 out({'id':d['id'],'ok':{'auto':True,'state':{'front':True,'quiet':9,'trusted':True}}.get(op) or {'app':'chatgpt','title':(w or {}).get('t',''),'tree':w,'gen':gen,'woke':0}})
`, { mode: 0o755 });
fs.rmSync(SP + '/ops', { force: true }); fs.rmSync(SP + '/home', { recursive: true, force: true }); fs.mkdirSync(SP + '/home');
const set = (vis, under, asleep) => put({ vis, under, asleep }); set(covered('对话甲'), chat('对话甲', some('对话甲', 2)));
const p = spawn('/usr/bin/python3', [D + '/core.py', 'http', '--native'], { env: { ...process.env, BKBJ_HOME: SP + '/home', BKBJ_PORT: PORT }, stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '', old = 0; p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const r = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (r.op === 'readWindow') old++; p.stdin.write(JSON.stringify({ id: r.id, ok: r.op === 'axStatus' ? { trusted: true } : true }) + '\n'); } });
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  await wait(1200); const pg = await b.newPage({ viewport: { width: 660, height: 860 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { window.__toasts = 0; addEventListener('DOMContentLoaded', () => new MutationObserver(() => { if (!document.querySelector('#toast').hidden) window.__toasts++; }).observe(document.querySelector('#toast'), { attributes: true, attributeFilter: ['hidden'] })); });
  await pg.goto('http://localhost:' + PORT); await wait(2000); const flow = () => pg.locator('#flow').innerText(), head = () => pg.locator('#pick b').innerText(), ops = () => fs.readFileSync(SP + '/ops', 'utf8').split('\n').filter(x => x === 'flip').length;
  const until = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t || 1; await wait(15); } return 0; };
  const topOf = () => pg.evaluate(() => { const f = document.querySelector('#flow'), y = f.getBoundingClientRect().top; return ([...f.querySelectorAll('.blk')].find(d => d.getBoundingClientRect().bottom > y + 12) || {}).innerText || ''; });
  ok('盖住时，第一次打开自动读到对话', (await head()) === '对话甲' && /第 2 段/.test(await flow()), await head() + (await flow()).slice(0, 80)); ok('只切换了一次', ops() === 1, ops());
  ok('提问和回复分得对，没有“最新一条回复”', await pg.locator('.msg.me').count() === 1 && !/最新一条回复/.test(await flow()));
  await pg.locator('#flow .blk input').nth(1).click(); await wait(300); ok('能勾', await pg.locator('#flow .blk.on').count() === 1);
  set(covered('对话甲'), chat('对话甲', [...some('对话甲', 2), '后来新写的一段，也读到了'])); await pg.locator('#cov button').click(); ok('点“再读一次”有新内容，勾还在', await until(async () => /后来新写/.test(await flow())) && await pg.locator('#flow .blk.on').count() === 1 && ops() === 2, ops());
  // 左右并排
  const ys = n => some('', 90).map((_, i) => i < n ? 100 : Math.min(700, 112 + (i - n) * 40)); await pg.mouse.move(5, 5); await pg.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));
  set(chat('对话乙', some('对话乙'), ys(0))); let t1 = await until(async () => (await head()) === '对话乙' && /第 90 段/.test(await flow())); ok('左边换对话，右边跟过去', t1 && await pg.locator('#cov').isHidden(), await head()); console.log('  用了', t1, '毫秒');
  set(chat('对话乙', some('对话乙'), ys(20))); t1 = await until(async () => /第 21 段/.test(await topOf())); ok('左边滚到第 21 段，右边也翻到第 21 段', t1, await topOf()); console.log('  用了', t1, '毫秒');
  const more = [...some('对话乙'), '正在写的新一段']; set(chat('对话乙', more, ys(20))); t1 = await until(async () => /正在写的新一段/.test(await flow())); ok('左边冒出新段落，右边跟着有', t1); console.log('  用了', t1, '毫秒'); ok('有新内容时，位置没乱跳', await until(async () => /第 21 段/.test(await topOf()), 2500), await topOf());
  more[90] += '，又接着写长了'; set(chat('对话乙', more, ys(20))); ok('同一段变长，右边也更新', await until(async () => /又接着写长了/.test(await flow())) && !/正在写的新一段\n/.test(await flow()));
  // 左边连着滚 1.6 秒：量右边落后多少，停下后多久对齐
  { const at = px => some('', 90).map((_, i) => Math.max(100, Math.min(700, 112 + i * 40 - px))), rows = [], t0 = Date.now(); let px = 800;
    const gap = () => pg.evaluate(() => { const f = document.querySelector('#flow'), y = f.getBoundingClientRect().top; const d = [...f.querySelectorAll('.blk')].find(d => d.getBoundingClientRect().top > y + 1); return d ? +(/第 (\d+) 段/.exec(d.innerText) || [])[1] : 0; });
    while (Date.now() - t0 < 1600) { px = 800 + (Date.now() - t0) * .9; set(chat('对话乙', more, at(px))); await wait(12); rows.push(Math.ceil((px - 12 + 2) / 40) + 1 - await gap()); }
    const want = Math.ceil((px - 12 + 2) / 40) + 1, s1 = Date.now(); const ok1 = await until(async () => await gap() === want, 3000); console.log('  连着滚时最多落后', Math.max(...rows), '段，停下后', Date.now() - s1, '毫秒对齐'); ok('连着滚，右边一直贴着走', ok1 && Math.max(...rows) <= 6, JSON.stringify(rows.slice(-20)) + ' 要 ' + want + ' 实 ' + await gap());
    set(chat('对话乙', more, ys(20))); await until(async () => /第 21 段/.test(await topOf())); }
  // 比一屏还高的表格，要能跟到行
  { const row = i => ({ r: 'AXRow', y: 100, c: [{ r: 'AXCell', c: [T('第 ' + i + ' 行')] }, { r: 'AXCell', c: [T('这一行的说明文字')] }] }), tab = n => ({ r: 'AXTable', x: 320, y: 100, w: 640, h: 600, c: Array.from({ length: 60 }, (_, i) => ({ ...row(i + 1), y: i < n ? 100 : Math.min(700, 112 + (i - n) * 40) })) });
    const tv = n => win('对话表', [says('你说：'), P(100, '做一张很长的表格出来'), says('ChatGPT 说：'), tab(n), P(700, '表格后面的一段话，在屏幕下面')]); set(tv(0)); await until(async () => (await head()) === '对话表'); set(tv(30));
    const rowTop = () => pg.evaluate(() => { const y = document.querySelector('#flow').getBoundingClientRect().top; return ([...document.querySelectorAll('#flow tr')].find(r => r.getBoundingClientRect().top > y + 1) || {}).innerText || ''; }); const ms = await until(async () => /第 31 行/.test(await rowTop())); ok('长表格能跟到第 31 行', ms, await rowTop()); console.log('  用了', ms, '毫秒');
    set(chat('对话乙', more, ys(20))); await until(async () => (await head()) === '对话乙' && /第 21 段/.test(await topOf())); }
  // 对话很长、左边停在很前面：右边一开始只载入最后一截，也要能翻过去。AI 正在思考时反复读，不能越攒越多
  { const long = (at, more = []) => win('对话长', [...Array.from({ length: 45 }, (_, n) => [says('你说：'), P(n * 2 < at ? 100 : n * 2 === at ? 130 : 700, `第 ${n + 1} 次提问，写得长一点`), says('ChatGPT 说：'), P(n * 2 + 1 < at ? 100 : n * 2 + 1 === at ? 130 : 700, `第 ${n + 1} 次回答，这里是正文内容`)]).flat(), ...more]);
    set(long(88)); await until(async () => (await head()) === '对话长' && /第 45 次回答/.test(await flow())); set(long(6)); let ms = await until(async () => /第 4 次提问/.test(await topOf())); ok('左边翻到很前面，右边没载入的也能翻过去', ms, await topOf()); console.log('  用了', ms, '毫秒');
    set(long(40)); ok('再翻到中间，也跟得上', await until(async () => /第 21 次提问/.test(await topOf())), await topOf());
    for (let i = 0; i < 12; i++) { set(long(89, [says('你说：'), P(700, '重新做吧'), says('ChatGPT 说：'), P(700, i % 3 ? '正在思考' : `正在核对第 ${i} 份资料，马上就好了`)])); await wait(260); }
    const n = await pg.locator('#flow .msg').evaluateAll(l => l.filter(x => /重新做吧|正在思考|正在核对/.test(x.innerText)).length); ok('AI 思考时反复读，只有一问一答', n > 0 && n <= 2, n);
    set(chat('对话乙', more, ys(20))); await until(async () => (await head()) === '对话乙' && /第 21 段/.test(await topOf())); }
  const mv = setInterval(() => pg.mouse.move(200 + Math.random() * 50, 400).catch(() => { }), 500); await wait(600); set(chat('对话乙', more, ys(5))); await wait(3600); ok('手正在面板上时，不抢着滚', /第 21 段/.test(await topOf()), await topOf()); clearInterval(mv); await pg.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave'))); t1 = await until(async () => /第 6 段/.test(await topOf()), 8000); ok('鼠标一离开面板，马上跟过去', t1 && t1 < 700, t1 + await topOf()); console.log('  用了', t1, '毫秒');
  await wait(700); await pg.evaluate(() => { document.querySelector('#flow').scrollTop += 600; }); await wait(3600); ok('左边没动时，右边自己翻到别处不会被拽回来', !/第 6 段/.test(await topOf()), await topOf());
  set(win('对话丙', talk('对话乙', more))); await wait(2500); ok('标题换了、正文还没换时，不把旧正文收进新对话', !/对话乙的/.test(await flow()) || (await head()) === '对话乙', await head()); await pg.screenshot({ path: SP + '/switching.png' });
  set(chat('对话丙')); ok('正文到了就跟上', await until(async () => (await head()) === '对话丙' && /对话丙的第 90 段/.test(await flow())) && !/对话乙的/.test(await flow()));
  set(win('对话丙', [P(100, '别的页面盖在上面的文字，跟对话没有关系')])); await wait(3500); ok('别的页面盖住时，不混进对话', !/别的页面/.test(await flow()));
  set(chat('对话丙'), null, true); ok('读不到时会说出来，不闷着', await until(async () => await pg.locator('#cov').isVisible() && /可能不是最新/.test(await pg.locator('#cov').innerText()), 16000)); await pg.screenshot({ path: SP + '/late.png' });
  set(win('ChatGPT', [])); ok('左边是新聊天，不再摆着上一个对话', await until(async () => /还没有打开对话/.test(await flow())), (await flow()).slice(0, 60));
  set(covered('对话丁'), covered('对话丁')); ok('实在读不到，也不显示上一个对话', await until(async () => /对话丁/.test(await flow())) && !/对话丙的/.test(await flow()), (await flow()).slice(0, 80));
  await pg.click('#gear'); await wait(300); await pg.click('#ao'); await wait(300); ok('设置里能关掉自动显示', fs.readFileSync(SP + '/ops', 'utf8').trim().split('\n').filter(x => x === 'auto').length === 2);
  ok('全程没弹黑框、没报错，也没用老的读法', await pg.evaluate(() => __toasts) === 0 && !errs.length && !old, errs.join() + old); console.log(fs.readFileSync(SP + '/home/侧边栏.log', 'utf8').trim().split('\n').slice(-14).join('\n'));
} catch (e) { console.log('✗', e.message.slice(0, 500)); } finally { p.kill(); await Promise.race([b.close(), wait(4000)]); process.exit(bad); }
