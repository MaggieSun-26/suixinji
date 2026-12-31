// 要在“文稿”文件夹以外跑：测试用的 Chrome 没权限读那里的程序
// 用真的 Chrome 装上插件，在仿真网页里从头走一遍。用独立的临时资料夹，不碰平时的 Chrome。
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { chatgpt, claude, changed } from './pages.mjs';
const { chromium } = createRequire(process.env.PW + '/')('playwright-core');
const PKG = process.env.PKG, SP = process.env.SP, prof = fs.mkdtempSync(SP + '/prof-'), id = fs.readFileSync(PKG + '/plugin/server/extension.id', 'utf8');
const ok = (n, c, x = '') => { console.log((c ? '✓ ' : '✗ ') + n, c ? '' : x); if (!c) process.exitCode = 1; };
fs.mkdirSync(prof + '/NativeMessagingHosts', { recursive: true }); const host = SP + '/host.sh';
fs.writeFileSync(host, `#!/bin/sh\nexport BKBJ_HOME='${SP}/webdb'\nexec /usr/bin/python3 '${PKG}/plugin/server/core.py' "$@"\n`, { mode: 0o755 });
fs.writeFileSync(prof + '/NativeMessagingHosts/com.bkbj.host.json', JSON.stringify({ name: 'com.bkbj.host', description: '随心记', path: host, type: 'stdio', allowed_origins: [`chrome-extension://${id}/`] }));
const ctx = await chromium.launchPersistentContext(prof, { channel: 'chrome', headless: true, viewport: { width: 1100, height: 1000 }, args: ['--enable-unsafe-extension-debugging'], ignoreDefaultArgs: ['--disable-extensions'] });
try {
  const cdp = await ctx.browser().newBrowserCDPSession(); const r = await cdp.send('Extensions.loadUnpacked', { path: PKG + '/web-extension' }); ok('插件能装上，编号对得上', r.id === id, r.id);
  await ctx.route('https://chatgpt.com/**', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: chatgpt })); 
  await ctx.route('https://claude.ai/**', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: r.request().url().includes('changed') ? changed : claude }));
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('https://chatgpt.com/c/11111111-aaaa'); pg.setDefaultTimeout(4000); await pg.waitForSelector('bkbj-rail', { state: 'attached' }); await pg.waitForTimeout(600);
  const boxes = () => pg.locator('bkbj-rail .t'); const n = await boxes().count(); ok('每段都有勾选框（2 段提问 + 12 段回复）', n === 13 || n === 14, n);
  ok('侧栏旧对话没有勾选框', await pg.locator('aside bkbj-rail').count() === 0);
  const by = t => pg.locator(`bkbj-rail .t[aria-label*="${t}"]`).first();
  await by('低负担').click(); await by('不确定').click(); await by('可分享').click(); await by('重要的循环').click(); await pg.waitForTimeout(700);
  console.log('  提示：', await pg.locator('bkbj-tip div').innerText().catch(() => '无'));
  ok('勾了 4 段并变色', await pg.locator('[data-bkbj-on]').count() === 4, await pg.locator('[data-bkbj-on]').count());
  const go = pg.locator('bkbj-tip .go'); ok('勾完右下角有下一步', await go.isVisible() && /已摘 4 段/.test(await go.innerText()), await go.innerText().catch(() => '')); await pg.screenshot({ path: SP + '/web-chatgpt.png' });
  await go.click(); await pg.waitForTimeout(1500); const sw = ctx.serviceWorkers()[0]; const open = await sw.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length); ok('点一下就打开面板，入口收起', open === 1 && !(await go.isVisible()), open);
  await pg.reload(); { const t0 = Date.now(); await pg.waitForFunction(() => document.querySelectorAll('[data-bkbj-on]').length === 4, null, { timeout: 8000 }).catch(() => { }); console.log('  刷新后', Date.now() - t0, 'ms 取回勾选'); } ok('刷新后勾选还在', await pg.locator('[data-bkbj-on]').count() === 4, await pg.locator('[data-bkbj-on]').count());
  // 正在往外吐字时勾
  await pg.evaluate(() => { const p = document.createElement('p'); p.id = 'live'; p.textContent = '还在写的一段'; document.querySelector('.markdown').append(p); }); await pg.waitForTimeout(500); await by('还在写的一段').click();
  for (let i = 0; i < 5; i++) { await pg.evaluate(() => document.getElementById('live').textContent += '，又多了几个字'); await pg.waitForTimeout(260); } await pg.waitForTimeout(1500);
  // 侧边栏
  const side = await ctx.newPage(); side.setDefaultTimeout(4000); side.on('pageerror', e => errs.push('面板 ' + e.message)); await side.setViewportSize({ width: 400, height: 900 }); await side.goto(`chrome-extension://${id}/panel/index.html`); await side.waitForTimeout(900);
  await side.click('[data-tab=clips]'); await side.click('[data-s=all]'); await side.waitForTimeout(500); const txt = await side.locator('#cl').innerText();
  ok('面板里有 5 条', await side.locator('.clip').count() === 5, await side.locator('.clip').count()); ok('写到一半勾的，最后是完整的一段', (txt.match(/又多了几个字/g) || []).length === 5, txt.slice(-200));
  ok('只摘了标题那行，没带下面的细碎内容', !txt.includes('打开几秒就能关'));
  await side.locator('.note').first().fill('这条可以用在社区里'); await side.locator('.note').first().blur(); await side.waitForTimeout(300); await side.screenshot({ path: SP + '/web-side.png' });
  await side.locator('.clip [data-o=del]').nth(1).click(); await side.waitForTimeout(500); ok('面板拿掉一条，网页的勾也没了', await pg.locator('[data-bkbj-on]').count() === 4, await pg.locator('[data-bkbj-on]').count());
  // Claude，以及改版后认不出外框的情况
  await pg.goto('https://claude.ai/chat/22222222-bbbb'); await pg.waitForTimeout(1000); ok('Claude 网页有勾选框', await boxes().count() >= 12, await boxes().count()); await by('等待本身').click(); await pg.waitForTimeout(500); await pg.screenshot({ path: SP + '/web-claude.png' });
  await pg.goto('https://claude.ai/chat/changed-33333333'); await pg.waitForTimeout(1000); ok('网页改版后仍有勾选框', await boxes().count() >= 12, await boxes().count()); await by('低负担').click(); await pg.waitForTimeout(500); ok('改版后仍能勾', await pg.locator('[data-bkbj-on]').count() === 1); await pg.screenshot({ path: SP + '/web-changed.png' });
  ok('没有报错', !errs.length, errs.join(' | '));
} finally { await ctx.close(); }
