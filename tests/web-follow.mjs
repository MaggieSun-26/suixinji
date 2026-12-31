// Chrome 里的侧边栏跟着网页走：滚动、换对话、AI 正在写、只留画面附近几条的长对话。网页是仿的，插件和本机程序是真的
// 要在“文稿”文件夹以外跑：测试用的 Chrome 没权限读那里的程序
import { createRequire } from 'module'; import fs from 'fs'; const { chromium } = createRequire(process.env.PW + '/')('playwright-core');
setTimeout(() => { console.log('✗ 超过 55 秒没跑完'); process.exit(1); }, 55000).unref();
const PKG = process.env.PKG, SP = process.env.SP, prof = fs.mkdtempSync(SP + '/prof-'), id = fs.readFileSync(PKG + '/plugin/server/extension.id', 'utf8').trim(), wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x = '') => { console.log((c ? '✓ ' : '✗ ') + n, c ? '' : x); if (!c) bad = 1; };
fs.mkdirSync(prof + '/NativeMessagingHosts', { recursive: true }); const host = SP + '/host.sh'; fs.rmSync(SP + '/webdb', { recursive: true, force: true });
fs.writeFileSync(host, `#!/bin/sh\nexport BKBJ_HOME='${SP}/webdb'\nexec /usr/bin/python3 -B '${PKG}/plugin/server/core.py' "$@"\n`, { mode: 0o755 });
fs.writeFileSync(prof + '/NativeMessagingHosts/com.bkbj.host.json', JSON.stringify({ name: 'com.bkbj.host', description: '随心记', path: host, type: 'stdio', allowed_origins: [`chrome-extension://${id}/`] }));
// lazy：只把画面附近的几条留在网页里，别的换成空白占位，跟长对话的真网页一样
const html = `<!doctype html><title>甲 - ChatGPT</title><style>body{margin:0;font:16px/28px sans-serif}#s{height:100vh;overflow-y:auto}header{position:sticky;top:0;height:52px;background:#fff;z-index:9}article{max-width:700px;margin:0 auto;padding:20px 40px}form{position:fixed;bottom:0;left:0;right:0;height:80px;background:#fff}</style><div id="s"><header>标题栏</header><main></main></div><form></form><script>
const M=document.querySelector('main'),S=document.querySelector('#s'); let T=[],lazy=false;
const turn=(n,i,k)=>{const a=document.createElement('article');a.dataset.i=i;a.fill=()=>{if(a.firstChild)return;a.style.height='';a.innerHTML=i%2?'<div data-message-author-role="assistant"><div class="markdown">'+Array.from({length:k},(_,j)=>'<p>'+n+'第 '+(i+1)/2+' 次回答的第 '+(j+1)+' 段，'+'这里是正文内容，写得长一点。'.repeat(4)+'</p>').join('')+'</div></div>':'<div data-message-author-role="user"><div style="white-space:pre-wrap">'+n+'第 '+(i/2+1)+' 次提问，写得长一点</div></div>'};a.empty=()=>{if(a.firstChild){a.style.height=a.offsetHeight-40+'px';a.innerHTML=''}};a.fill();return a};
function show(n,turns){T=Array.from({length:turns*2},(_,i)=>turn(n,i,5));M.replaceChildren(...T);S.scrollTop=S.scrollHeight;trim()}
function trim(){if(lazy)for(const a of T){const r=a.getBoundingClientRect();r.bottom>-900&&r.top<innerHeight+900?a.fill():a.empty()}}
S.addEventListener('scroll',trim); window.go=(p,n,t,late,z)=>{history.pushState({},'',p);document.title=n+' - ChatGPT';setTimeout(()=>{lazy=!!z;show(n,t)},late||0)};
window.at=(i,j)=>{for(let k=0;k<4;k++){const a=T[i],e=(a.fill(),a.querySelectorAll('p')[j]||a);S.scrollTop+=e.getBoundingClientRect().top-60;trim()}}; show('甲',20);</script>`;
const ctx = await chromium.launchPersistentContext(prof, { channel: 'chrome', headless: true, viewport: { width: 1100, height: 900 }, args: ['--enable-unsafe-extension-debugging'], ignoreDefaultArgs: ['--disable-extensions'] });
try {
  const cdp = await ctx.browser().newBrowserCDPSession(); await cdp.send('Extensions.loadUnpacked', { path: PKG + '/web-extension' }); await ctx.route('https://chatgpt.com/**', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  const pg = await ctx.newPage(), errs = []; pg.setDefaultTimeout(5000); pg.on('pageerror', e => errs.push('网页 ' + e.message)); await pg.goto('https://chatgpt.com/c/11111111-aaaa'); await pg.waitForSelector('bkbj-rail', { state: 'attached' });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker'), tab = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'https://chatgpt.com/*' }))[0].id);
  const side = await ctx.newPage(); side.setDefaultTimeout(5000); side.on('pageerror', e => errs.push('面板 ' + e.message)); await side.setViewportSize({ width: 400, height: 860 }); await side.goto(`chrome-extension://${id}/panel/index.html?tab=${tab}`);
  const until = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f().catch(() => 0)) return Date.now() - t || 1; await wait(15); } return 0; };
  const head = () => side.locator('#pick b').innerText(), flow = () => side.locator('#flow').innerText(), topOf = () => side.evaluate(() => { const f = document.querySelector('#flow'), y = f.getBoundingClientRect().top; return ([...f.querySelectorAll('.blk')].find(d => d.getBoundingClientRect().top > y - 3) || {}).innerText || ''; });
  const at = (i, j) => pg.evaluate(([i, j]) => window.at(i, j), [i, j]), go = (...a) => pg.evaluate(a => window.go(...a), a);
  ok('打开侧边栏就是当前这个对话，按钮是“跟着左边”', await until(async () => await head() === '甲' && /甲第 20 次回答/.test(await flow())) && await side.locator('#follow').getAttribute('aria-pressed') === 'true', await flow());
  await at(31, 2); let ms = await until(async () => /第 16 次回答的第 3 段/.test(await topOf())); ok('网页滚到第 16 次回答，侧边栏跟过去', ms, await topOf()); console.log('  用了', ms, '毫秒');
  await at(3, 1); ms = await until(async () => /第 2 次回答的第 2 段/.test(await topOf())); ok('滚到很前面，没载入的也能跟过去', ms, await topOf()); console.log('  用了', ms, '毫秒'); await side.screenshot({ path: SP + '/follow.png' });
  // 两边的勾是同一份
  await side.locator('#flow .blk', { hasText: '甲第 2 次回答的第 2 段' }).locator('input').click(); ok('侧边栏里勾，网页也变色', await until(async () => await pg.locator('[data-bkbj-on]').count() === 1));
  await pg.locator('bkbj-rail .t[aria-label*="甲第 2 次回答的第 3 段"]').click(); ms = await until(async () => await side.locator('#flow .blk.on').count() === 2); ok('网页里勾，侧边栏也变色', ms); console.log('  用了', ms, '毫秒');
  // AI 正在写
  await pg.evaluate(() => { const s = document.querySelector('#s'); s.scrollTop = s.scrollHeight; const p = document.createElement('p'); p.id = 'live'; p.textContent = '正在写的一段'; T.at(-1).querySelector('.markdown').append(p); }); for (let i = 0; i < 6; i++) { await pg.evaluate(() => { document.querySelector('#live').textContent += '，又多了几个字'; }); await wait(150); }
  ok('AI 正在写，侧边栏跟着长，不重复', await until(async () => ((await flow()).match(/又多了几个字/g) || []).length === 6) && ((await flow()).match(/正在写的一段/g) || []).length === 1);
  // 换对话：网址先换，正文晚 1.2 秒才换
  await go('/c/22222222-bbbb', '乙', 8, 1200); await wait(900); ok('正文还没换过来时，不把甲的内容当成乙的', !(await head() === '乙' && /甲第/.test(await flow())), await head()); ms = await until(async () => await head() === '乙' && /乙第 8 次回答/.test(await flow())); ok('换到别的对话，侧边栏跟过去', ms && !/甲第/.test(await flow()), await head());
  await side.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));      // 鼠标离开面板
  await at(5, 0); ok('换完接着跟', await until(async () => /乙第 3 次回答的第 1 段/.test(await topOf())), await topOf());
  // 网页只留画面附近几条
  await go('/c/33333333-cccc', '丙', 40, 0, true); await until(async () => await head() === '丙'); const left = await pg.locator('[data-message-author-role]').count(); await at(60, 0); await until(async () => /丙第 31 次提问/.test(await topOf())); await at(41, 3); ms = await until(async () => /丙第 21 次回答的第 4 段/.test(await topOf())); ok(`网页里只留了 ${left} 条的长对话，也跟得上`, left < 40 && ms, await topOf());
  for (let i = 41; i < 79; i += 2) { await at(i, 0); await wait(60); } await wait(900); const seen = await side.evaluate(async () => (await chrome.runtime.sendMessage({ rpc: 'conv', p: { id: 'web:chatgpt:33333333-cccc', limit: 200 } })).ok.msgs.map(m => m.blocks[0].md.slice(0, 10))); ok('一路翻下来，一条不重复', new Set(seen).size === seen.length && seen.length > 36, seen.join(' '));
  // 不跟的时候
  await side.click('#follow'); await wait(900); await at(45, 0); const t1 = await topOf(); await wait(700); ok('关掉“跟着左边”就不动', await topOf() === t1); await side.click('#follow'); ok('再打开，马上跟上', await until(async () => /丙第 23 次回答的第 1 段/.test(await topOf())), await topOf());
  await pg.goto('https://chatgpt.com/'); ok('左边是新聊天，不摆着上一个对话', await until(async () => /还没有打开对话/.test(await flow())), (await flow()).slice(0, 60)); await pg.goto('https://chatgpt.com/c/11111111-aaaa'); ok('刷新或重新进入后，自己接上', await until(async () => await head() === '甲'), await head());
  // 真的侧边栏：从网页右下角点进来
  await side.close(); await pg.bringToFront(); await pg.waitForTimeout(500); await pg.locator('bkbj-tip .go').click(); await wait(1500);
  const { targetInfos } = await cdp.send('Target.getTargets'), t = targetInfos.find(t => t.url.includes(id + '/panel/index.html')); const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: false }); let n = 0; const back = new Map(); cdp.on('Target.receivedMessageFromTarget', e => { const m = JSON.parse(e.message); if (back.has(m.id)) back.get(m.id)(m.result.result.value); });
  const real = x => new Promise(r => { back.set(++n, r); cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: x, returnByValue: true } }) }); });
  ok('从“已摘 N 段”点开，先看到摘录', await real(`document.querySelector('#clips').classList.contains('on') && document.querySelectorAll('.clip').length`) === 2); await real(`document.querySelector('[data-tab=talk]').click()`); await wait(900); await at(21, 1); ms = await until(async () => /甲第 11 次回答的第 2 段/.test(await real(`(() => { const f = document.querySelector('#flow'), y = f.getBoundingClientRect().top; return ([...f.querySelectorAll('.blk')].find(d => d.getBoundingClientRect().top > y - 3) || {}).innerText || ''; })()`))); ok('真的 Chrome 侧边栏里，也跟着走', ms);
  ok('没有报错', !errs.length, errs.join(' | '));
} catch (e) { ok('跑完全程', false, e.message.slice(0, 500)); } finally { await Promise.race([ctx.close(), wait(3000)]); fs.rmSync(prof, { recursive: true, force: true }); }
process.exit(bad);
