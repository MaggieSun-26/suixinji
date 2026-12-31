// 云端对话：本机没有记录时，插件面板要说清楚怎么办，不能拿不相干的对话顶上。后台助手用仿真的
import { createRequire } from 'module'; import { spawn } from 'child_process'; import http from 'http'; import fs from 'fs'; import path from 'path';
setTimeout(() => { console.log('✗ 超过 50 秒没跑完'); process.exit(1); }, 50000).unref();
const { chromium } = createRequire(process.env.PW + '/')('playwright-core'), SP = process.env.SP, PORT = +process.env.TPORT, wait = ms => new Promise(r => setTimeout(r, ms));
const SRV = path.resolve(import.meta.dirname, '../plugin/server'); let bad = 0; const ok = (n, c, x = '') => { console.log((c ? '✓ ' : '✗ ') + n, c ? '' : x); if (!c) bad = 1; };
fs.rmSync(SP, { recursive: true, force: true }); fs.mkdirSync(SP + '/cl/projects/p', { recursive: true });
fs.writeFileSync(SP + '/cl/projects/p/33333333-3333-4333-8333-333333333333.jsonl', JSON.stringify({ type: 'user', uuid: '1', message: { content: '不相干的本机对话' } }) + '\n');
const CLOUD = '6a5d1111-2222-4333-8444-555555555555'; let trusted = false, asked = [];
const aide = port => http.createServer(async (q, s) => { let b = ''; for await (const x of q) b += x; if (q.method !== 'POST') return s.end('<html>'); const { m, p } = JSON.parse(b); asked.push(m === 'native' ? p.op : m);
  const r = m === 'status' ? { native: true } : m === 'rev' ? { copied: 0 } : m === 'where' ? (await wait(300), { seq: 0, dirty: 0 }) : m === 'native' ? (p.op === 'axStatus' ? { trusted } : {}) : m === 'here' ? (trusted ? { id: 'win:chatgpt:甲', source: 'chatgpt', title: '云端的甲', ax: true, count: 2 } : { id: 'cc:33333333-3333-4333-8333-333333333333', source: 'claude-code', title: '不相干的本机对话', ax: false }) : null;
  s.end(JSON.stringify({ ok: r })); }).listen(port, '127.0.0.1');
function mcp(client, port) {
  const p = spawn('/bin/sh', [SRV + '/start.sh'], { env: { ...process.env, HOME: SP, BKBJ_HOME: SP + '/home' + port, BKBJ_PORT: port, BKBJ_CODEX: SP + '/codex', BKBJ_CLAUDE: SP + '/cl', BKBJ_WORKBUDDY: SP + '/wb' }, stdio: ['pipe', 'pipe', 'inherit'] }), w = new Map(); let n = 0, buf = '';
  p.stdout.setEncoding('utf8'); p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const r = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); w.get(r.id)(r); w.delete(r.id); } });
  const ask = (method, params) => new Promise(r => { w.set(++n, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
  return { ask, p, start: ask('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: client, version: '1' }, capabilities: { extensions: { 'io.modelcontextprotocol/ui': {} } } }) };
}
const cur = {}, HOST = `<!doctype html><body style="margin:0"><iframe id=f sandbox="allow-scripts allow-forms" style="border:0;width:100vw;height:calc(100vh - 100px)"></iframe><script>
const f=document.getElementById('f'),K='?k='+new URLSearchParams(location.search).get('k'); fetch('/html'+K).then(r=>r.text()).then(h=>f.srcdoc=h);
addEventListener('message',async e=>{ if(e.source!==f.contentWindow)return; const d=e.data, back=o=>f.contentWindow.postMessage({jsonrpc:'2.0',...o},'*');
 if(d.method==='ui/initialize') back({id:d.id,result:{hostInfo:{name:'x'},hostContext:{theme:'light',displayMode:'fullscreen'}}});
 else if(d.method==='tools/call') back({id:d.id,result:await (await fetch('/call'+K,{method:'POST',body:JSON.stringify(d.params)})).json()}); });</script>`;
const web = http.createServer(async (q, s) => { const u = new URL(q.url, 'http://x'), me = cur[u.searchParams.get('k')]; s.setHeader('Content-Type', 'text/html;charset=utf-8');
  if (u.pathname === '/html') return s.end((await me.m.ask('resources/read', { uri: 'ui://suixinji/panel.html' })).result.contents[0].text);
  if (u.pathname === '/call') { let b = ''; for await (const x of q) b += x; return s.end(JSON.stringify((await me.m.ask('tools/call', { ...JSON.parse(b), _meta: me.meta })).result)); } s.end(HOST); }).listen(PORT);
const b = await chromium.launch({ channel: 'chrome', headless: true }), H1 = aide(PORT + 2), errs = [];
const open = async (k, client, port, meta) => { cur[k] = { m: mcp(client, port), meta }; await cur[k].m.start; const pg = await b.newPage({ viewport: { width: 460, height: 800 } }); pg.on('pageerror', e => errs.push(k + e.message)); await pg.goto(`http://localhost:${PORT}/?k=${k}`); await wait(2200); return pg.frameLocator('#f'); };
try {
  const [none, locked, cl] = await Promise.all([open('none', 'codex-mcp-client', PORT + 1, { threadId: CLOUD }), open('locked', 'codex-mcp-client', PORT + 2, { threadId: CLOUD }), open('claude', 'claude-ai', PORT + 1, {})]);
  for (const [n, f, w] of [['没装助手', none, /装上后台助手/], ['装了助手、没开权限', locked, /打开权限/], ['Claude 聊天', cl, /装上后台助手/]]) { const t = await f.locator('#flow').innerText(); ok(n + '：说明对话在云端，不摆不相干的对话', /存在云端/.test(t) && w.test(t) && !/不相干/.test(await f.locator('body').innerText()), t); }
  await none.locator('body').evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '## 复制来的标题\n\n第一段正文\n\n- 要点一\n- 要点二'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await wait(900);
  ok('粘贴一条回复，拆成四段', await none.locator('#flow .blk').count() === 4, await none.locator('#flow').innerText()); await none.locator('#flow .blk input').first().click(); await wait(3500); ok('过几秒还在，勾也在', await none.locator('#flow .blk.on').count() === 1);
  await none.locator('#pick').click(); await wait(500); ok('没有助手时，不摆“读窗口”的按钮', !/读 ChatGPT 窗口/.test(await none.locator('#sheet').innerText())); await none.locator('#sheet .top button').click();
  await locked.locator('#cl1').click(); await locked.locator('#goax').click(); await wait(400); ok('点一下就叫出系统设置', asked.includes('askAX')); trusted = true; await wait(3000); ok('权限一开，自动接上左边的对话', /没找到这个对话|云端的甲/.test(await locked.locator('body').innerText()) && !(await locked.locator('#sheet').isVisible()), await locked.locator('body').innerText());
  ok('页面没报错', !errs.length, errs.join());
} finally { await Promise.race([b.close(), wait(3000)]); web.close(); H1.close(); H1.closeAllConnections?.(); for (const k in cur) cur[k].m.p.stdin.end(); }
process.exit(bad);
