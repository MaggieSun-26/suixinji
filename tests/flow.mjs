// 网页面板的完整流程，窄栏宽度：勾选 → 批注 → 改文字 → 看原文 → 整理 → 存文件。对话是编的，整理用假的引擎，全部放在临时目录里
import { createRequire } from 'module'; import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path';
setTimeout(() => { console.log('✗ 超过 50 秒没跑完'); process.exit(1); }, 50000).unref();
const { chromium } = createRequire(process.env.PW + '/')('playwright-core'), SP = process.env.SP, PORT = +process.env.TPORT, U = `http://localhost:${PORT}/`, wait = ms => new Promise(r => setTimeout(r, ms));
const SRV = path.resolve(import.meta.dirname, '../plugin/server'); let bad = 0; const ok = (n, c, x = '') => { console.log((c ? '✓ ' : '✗ ') + n, c ? '' : x); if (!c) bad = 1; };
fs.rmSync(SP, { recursive: true, force: true }); fs.mkdirSync(SP + '/cl/projects/p', { recursive: true }); fs.mkdirSync(SP + '/.local/bin', { recursive: true }); fs.mkdirSync(SP + '/out');
const CC = '33333333-3333-4333-8333-333333333333', want = ['苹果要先洗干净', '面团要醒半小时', '烤到表面金黄'];
const turn = i => [{ type: 'user', uuid: 'u' + i, message: { content: `第 ${i} 次提问` } }, { type: 'assistant', uuid: 'a' + i, message: { content: [{ type: 'text', text: Array.from({ length: 8 }, (_, k) => `第 ${i} 次回答的第 ${k + 1} 段。`).join('\n\n') }] } }];
fs.writeFileSync(SP + `/cl/projects/p/${CC}.jsonl`, [...Array.from({ length: 12 }, (_, i) => turn(i + 1)).flat(), { type: 'user', uuid: 's', isCompactSummary: true, message: { content: 'This session is being continued from a previous conversation' } },
  { type: 'user', uuid: 'q', message: { content: '苹果派怎么做' } }, { type: 'assistant', uuid: 'z', message: { content: [{ type: 'text', text: '## 做法\n\n' + want.map(t => t + '，这一步别省。').join('\n\n') }] } }].map(x => JSON.stringify(x)).join('\n') + '\n');
fs.writeFileSync(SP + '/.local/bin/claude', `#!/bin/sh\nif [ "$1" = auth ]; then echo '{"loggedIn": true}'; exit; fi\ncat >/dev/null\nprintf '# 苹果派\\n\\n{{3}}\\n\\n{{1}}\\n\\n{{2}}\\n'\n`, { mode: 0o755 });
const srv = spawn('/usr/bin/python3', ['-B', SRV + '/core.py', 'http'], { env: { ...process.env, HOME: SP, BKBJ_HOME: SP + '/home', BKBJ_PORT: PORT, BKBJ_CODEX: SP + '/codex', BKBJ_CLAUDE: SP + '/cl', BKBJ_WORKBUDDY: SP + '/wb' }, stdio: 'ignore' });
const b = await chromium.launch({ channel: 'chrome', headless: true }), p = await b.newPage({ viewport: { width: 383, height: 800 } }), errs = []; p.setDefaultTimeout(8000);
p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { navigator.clipboard.write = navigator.clipboard.writeText = async () => { }; });      // 不碰真的剪贴板
const tip = () => p.locator('#toast').innerText(), blk = t => p.locator('#flow .blk', { hasText: t }).first(), tab = t => p.click(`[data-tab=${t}]`);
try {
  for (let i = 0; i < 40 && !await fetch(U).then(r => r.ok, () => false); i++) await wait(100);
  await p.goto(U + '?cc=' + CC); await p.waitForSelector('#flow .blk'); await wait(400);
  await p.evaluate(folder => fetch('/', { method: 'POST', headers: { 'X-Bkbj': '1' }, body: JSON.stringify({ m: 'set', p: { folder } }) }).then(r => r.text()), SP + '/out'); await p.reload(); await p.waitForSelector('#flow .blk');
  while (await p.locator('#older').count()) { await p.locator('#older').click(); await wait(250); }
  const all = await p.locator('#flow').innerText(); ok('能一直翻到最早的一段', all.includes('第 1 次回答的第 1 段')); ok('压缩摘要没混进来', !/being continued/.test(all));
  for (const t of want) await blk(t).locator('input').click(); await wait(500); ok('连着勾 3 段，马上变色', await p.locator('#flow .blk.on').count() === 3);
  await tab('clips'); await p.waitForSelector('.clip'); ok('摘录里有 3 条', await p.locator('.clip').count() === 3);
  await p.locator('.clip .note').first().fill('这条最重要'); await p.locator('.clip .note').first().blur(); await wait(600);
  await p.locator('.clip').nth(1).locator('[data-o=ed]').click(); await p.locator('.ed').fill('面团醒一会儿。'); await p.locator('.ed').blur(); await wait(700); ok('改了文字，还能恢复原话', await p.locator('[data-o=undo]').count() === 1);
  await p.locator('[data-o=undo]').click(); await wait(600); ok('恢复原话', await p.locator('[data-o=undo]').count() === 0);
  await p.reload(); await wait(900); await tab('clips'); await p.waitForSelector('.clip'); ok('批注刷新后还在', (await p.locator('.clip .note').evaluateAll(x => x.map(y => y.value))).includes('这条最重要'));
  await p.locator('.clip [data-o=src]').first().click(); ok('看原文能跳回那一段', await p.waitForSelector('.blk.flash').then(() => true, () => false)); await tab('clips'); await p.waitForSelector('#org');
  await p.click('#save'); await wait(900); const f = fs.readdirSync(SP + '/out'); ok('摘录存成文件', f.some(x => x.endsWith('.md')), f + (await tip())); await p.click('#copy'); await wait(500); ok('复制', /已复制/.test(await tip()), await tip());
  await p.click('#org'); await p.waitForSelector('#sheet fieldset'); await p.screenshot({ path: SP + '/org.png' }); await p.locator('#sheet .btn.main').click();      // 会自己转到“整理稿”，好了自动打开
  await p.waitForSelector('.draft', { timeout: 15000 }); const d = await p.locator('.draft').innerText(); ok('稿子里 3 条原话和批注都在，顺序照整理的来', want.every(t => d.includes(t)) && d.includes('这条最重要') && d.indexOf(want[2]) < d.indexOf(want[0]), d.slice(0, 300));
  await p.click('#dsave'); await wait(900); ok('稿子存成文件', fs.readdirSync(SP + '/out').length > f.length); ok('页面没报错', !errs.length, errs.join('\n'));
} catch (e) { ok('跑完全程', false, e.message.slice(0, 400)); } finally { await Promise.race([b.close(), wait(3000)]); srv.kill(); }
process.exit(bad);
