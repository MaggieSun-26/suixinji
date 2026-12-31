// 测试浏览器里，沙箱页面最底下约 90 像素点不到（空白页也一样），所以外面留 100 像素的空
// 面板作为插件显示在 ChatGPT、WorkBuddy 里：仿真的软件 + 沙箱里的面板 + 真的 mcp_app.py
import { createRequire } from 'module'; import { spawn } from 'child_process'; import http from 'http'; import fs from 'fs'; import path from 'path';
setTimeout(() => { console.log('✗ 超过 50 秒没跑完'); process.exit(1); }, 50000).unref();
const { chromium } = createRequire(process.env.PW + '/')('playwright-core'), SP = process.env.SP, PORT = +process.env.TPORT, wait = ms => new Promise(r => setTimeout(r, ms));
const SRV = path.resolve(import.meta.dirname, '../plugin/server'); let bad = 0; const ok = (n, c, x = '') => { console.log((c ? '✓ ' : '✗ ') + n, c ? '' : x); if (!c) bad = 1; };
fs.rmSync(SP, { recursive: true, force: true }); fs.mkdirSync(SP, { recursive: true });
// 三家各放一个本机对话
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333', long = n => Array.from({ length: 6 }, (_, i) => `${n}的第 ${i + 1} 段，这里是正文。`).join('\n\n');
fs.mkdirSync(SP + '/codex'); const roll = SP + '/codex/r.jsonl', cx = (role, text) => JSON.stringify({ timestamp: '2026-12-29T10:00:00Z', type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } }) + '\n';
fs.writeFileSync(roll, cx('user', 'Codex 里的提问') + cx('assistant', '# 小标题\n\n' + long('Codex 回复') + '\n\n[链接](https://example.com)'));
const mk = spawn('/usr/bin/python3', ['-c', `import sqlite3,sys;c=sqlite3.connect(sys.argv[1]);c.execute("create table threads(id text,rollout_path text,title text,updated_at integer,source text,thread_source text)");c.execute("insert into threads values(?,?,?,?,?,?)",(sys.argv[2],sys.argv[3],"Codex 的对话",1,"cli","user"));c.commit()`, SP + '/codex/state_5.sqlite', A, roll]); await new Promise(r => mk.on('exit', r));
fs.mkdirSync(SP + '/wb/projects/p', { recursive: true }); fs.writeFileSync(SP + `/wb/projects/p/${B}.jsonl`, [{ type: 'ai-title', aiTitle: 'WorkBuddy 的对话' }, { type: 'message', role: 'user', id: 'u', timestamp: 1767000000000, content: [{ type: 'input_text', text: '<system-reminder data-role="additional-data">\n<current_time>\n别显示\n</current_time>\n</system-reminder>\n<user_query><query_source>别显示</query_source>WorkBuddy 里的提问</user_query>' }, { type: 'input_text', text: '<image_local_path>别显示</image_local_path>' }] }, { type: 'reasoning', rawContent: [{ text: '想法别显示' }] }, { type: 'message', role: 'assistant', id: 'a', timestamp: 1767000001000, content: [{ type: 'output_text', text: long('WorkBuddy 回复') }] }].map(x => JSON.stringify(x)).join('\n') + '\n');
fs.mkdirSync(SP + '/cl/projects/p', { recursive: true }); fs.writeFileSync(SP + `/cl/projects/p/${C}.jsonl`, [{ type: 'user', uuid: '1', message: { content: 'Claude Code 里的提问' } }, { type: 'assistant', uuid: '2', message: { content: [{ type: 'text', text: long('Claude 回复') }] } }].map(x => JSON.stringify(x)).join('\n') + '\n');
const env = { ...process.env, HOME: SP, BKBJ_HOME: SP + '/home', BKBJ_PORT: PORT + 1, BKBJ_CODEX: SP + '/codex', BKBJ_CLAUDE: SP + '/cl', BKBJ_WORKBUDDY: SP + '/wb' };
function mcp(name, caps = {}) {
  const p = spawn('/bin/sh', [SRV + '/start.sh'], { env, stdio: ['pipe', 'pipe', 'inherit'] }), w = new Map(); let n = 0, buf = '';
  p.stdout.setEncoding('utf8'); p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const r = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); w.get(r.id)(r); w.delete(r.id); } });
  const ask = (method, params) => new Promise(r => { w.set(++n, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
  return { ask, p, start: ask('initialize', { protocolVersion: '2025-06-18', clientInfo: { name, version: '1' }, capabilities: caps }) };
}
const UI = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }; const cur = {};      // 三家同时跑，各用各的一份服务
const HOST = `<!doctype html><body style="margin:0"><iframe id=f sandbox="allow-scripts allow-forms" style="border:0;width:100vw;height:calc(100vh - 100px)"></iframe><script>
const f=document.getElementById('f'); window.got=[]; const q=new URLSearchParams(location.search);
const K='?k='+q.get('k'); fetch('/html'+K).then(r=>r.text()).then(h=>f.srcdoc=h);
addEventListener('message',async e=>{ if(e.source!==f.contentWindow)return; const d=e.data; got.push(d.method); const back=o=>f.contentWindow.postMessage({jsonrpc:'2.0',...o},'*');
 if(d.method==='ui/initialize') back({id:d.id,result:{protocolVersion:'2026-01-26',hostInfo:{name:'x',version:'1'},hostCapabilities:{},hostContext:{theme:q.get('theme'),displayMode:q.get('mode')||'fullscreen'}}});
 else if(d.method==='ui/notifications/initialized'){ const r=await (await fetch('/open'+K)).json(); back({method:'ui/notifications/tool-input',params:{arguments:{}}}); back({method:'ui/notifications/tool-result',params:r}); }
 else if(d.method==='tools/call') back({id:d.id,result:await (await fetch('/call'+K,{method:'POST',body:JSON.stringify(d.params)})).json()});
 else if(d.method==='ui/open-link'){ window.link=d.params.url; back({id:d.id,result:{}}); }
 else if(d.method==='ui/notifications/size-changed') window.size=d.params;
});</script>`;
const web = http.createServer(async (q, s) => {
  const end = (b, t = 'application/json') => { s.setHeader('Content-Type', t + ';charset=utf-8'); s.end(b); };
  const u = new URL(q.url, 'http://x'), me = cur[u.searchParams.get('k')];
  if (u.pathname === '/html') return end((await me.m.ask('resources/read', { uri: 'ui://suixinji/panel.html' })).result.contents[0].text, 'text/html');
  if (u.pathname === '/open') return end(JSON.stringify((await me.m.ask('tools/call', { name: 'open_panel', arguments: {}, _meta: me.meta })).result));
  if (u.pathname === '/call') { let b = ''; for await (const x of q) b += x; const d = JSON.parse(b); return end(JSON.stringify((await me.m.ask('tools/call', { ...d, _meta: me.meta })).result)); }
  end(HOST, 'text/html');
}).listen(PORT);
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  await Promise.all([
    ['ChatGPT', 'codex-mcp-client', {}, { threadId: A }, 'Codex 的对话', 'Codex 回复的第 6 段', 'Codex'],
    ['WorkBuddy', 'workbuddy', UI, { 'codebuddy.ai/sessionId': B }, 'WorkBuddy 的对话', 'WorkBuddy 回复的第 6 段', 'WorkBuddy'],
    ['Claude', 'claude-code', UI, { sessionId: C }, 'Claude Code 里的提问', 'Claude 回复的第 6 段', 'Claude Code']].map(async ([name, client, caps, meta, title, says, app]) => {
    const m = mcp(client, caps); cur[name] = { m, meta }; await m.start; const l = (await m.ask('tools/list')).result.tools; ok(name + '：两个工具都在', l.length === 2);
    const pg = await b.newPage({ viewport: { width: 460, height: 800 } }), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.goto(`http://localhost:${PORT}/?k=${name}&theme=${name === 'ChatGPT' ? 'dark' : 'light'}`);
    const f = pg.frameLocator('#f'); await f.locator('#flow .blk').first().waitFor({ timeout: 9000 }).catch(() => { }); await wait(400);
    ok(name + '：直接对准当前对话', (await f.locator('#pick b').innerText()) === title && (await f.locator('#pick .app').innerText()) === app, await f.locator('#pick').innerText()); const flow = await f.locator('#flow').innerText();
    ok(name + '：内容完整，没有内部文字', flow.includes(says) && !/别显示|user_query|system-reminder/.test(flow), flow.slice(0, 200));
    await f.locator('#flow .blk input').nth(1).click(); await f.locator('#flow .blk input').nth(2).click(); await wait(500); ok(name + '：能勾，计数对', (await f.locator('#n').innerText()) === '2', await f.locator('#n').innerText());
    await f.locator('nav button').nth(1).click(); await wait(500); await f.locator('.note').first().fill('我的想法'); await f.locator('.note').first().blur(); await wait(400); ok(name + '：摘录里有两条', await f.locator('.clip').count() === 2);
    await f.locator('#save').click(); await wait(900); const said = await f.locator('#toast').textContent(); ok(name + '：能存成文件', /已存/.test(said), said);
    await f.locator('#gear').click(); await wait(500); ok(name + '：设置里没有用不上的开关', !/权限|自动显示随心记|复制时/.test(await f.locator('#sheet').innerText()) && /存到哪个文件夹/.test(await f.locator('#sheet').innerText())); await f.locator('#sheet .top button').click();
    if (name === 'ChatGPT') {
      ok('深色跟着软件走', await f.locator('body').evaluate(d => getComputedStyle(d).backgroundColor) === 'rgb(28, 30, 33)'); await f.locator('nav button').first().click(); await wait(300);
      await f.locator('a[href^=https]').click(); await wait(300); ok('链接交给软件打开', await pg.evaluate(() => window.link) === 'https://example.com/');
      fs.appendFileSync(roll, cx('assistant', '后来又写的一段新回复')); await wait(4500); ok('对话有新内容，面板自己更新', /后来又写的一段新回复/.test(await f.locator('#flow').innerText()));
      await f.locator('#pick').click(); await wait(600); ok('三家的对话都能选到', await f.locator('.sess').count() === 3, await f.locator('#sl').innerText()); await pg.screenshot({ path: SP + '/dark.png' });
      await f.locator('#sheet .top button').click();
    } else await pg.screenshot({ path: SP + '/' + name + '.png' });
    ok(name + '：页面没报错', !errs.length, errs.join(' / ')); await pg.close(); m.p.stdin.end();
  }));
  let m = mcp('claude-code'); await m.start; ok('不认面板的软件里，不摆内部工具', (await m.ask('tools/list')).result.tools.length === 1);
  const t = (await m.ask('tools/call', { name: 'open_panel', arguments: {}, _meta: { sessionId: C } })).result.content[0].text; ok('改给一个地址，对准这个对话', t.includes(`:${PORT + 1}/?cc=${C}`), t);
  const pg = await b.newPage(); await pg.goto(`http://localhost:${PORT + 1}/?cc=${C}`); await wait(1200); ok('那个地址能打开', /Claude 回复的第 6 段/.test(await pg.locator('#flow').innerText())); m.p.stdin.end();
  m = mcp('claude-ai', UI); await m.start; cur.in = { m, meta: {} }; const p2 = await b.newPage({ viewport: { width: 700, height: 900 } }); await p2.goto(`http://localhost:${PORT}/?k=in&theme=light&mode=inline`); await wait(1500); ok('显示在对话中间时，报了高度', (await p2.evaluate(() => window.size))?.height === 620); m.p.stdin.end();
} finally { await Promise.race([b.close(), wait(3000)]); web.close(); spawn('/usr/bin/pkill', ['-f', SRV + '/core.py http']); }
process.exit(bad);
