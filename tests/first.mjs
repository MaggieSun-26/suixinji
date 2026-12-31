// 第一次打开、还没开权限：直接出现开权限的步骤；关掉后不再烦；一打开权限就自己接上左边
import { createRequire } from 'module'; import { spawn } from 'child_process'; import fs from 'fs';
const { chromium } = createRequire(process.env.PW + '/')('playwright-core'), SP = process.env.SP, PORT = +process.env.TPORT, wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x = '') => { console.log((c ? '✓ ' : '✗ ') + n, c ? '' : x); if (!c) bad = 1; };
fs.rmSync(SP + '/home', { recursive: true, force: true }); fs.mkdirSync(SP + '/home', { recursive: true }); fs.rmSync(SP + '/prog', { recursive: true, force: true }); fs.mkdirSync(SP + '/prog'); fs.copyFileSync('core.py', SP + '/prog/core.py'); fs.cpSync('panel', SP + '/prog/panel', { recursive: true });
if (!fs.existsSync(SP + '/prog/panel/icon.png')) fs.writeFileSync(SP + '/prog/panel/icon.png', '');
let trusted = false, asked = 0; const p = spawn('/usr/bin/python3', [SP + '/prog/core.py', 'http', '--native'], { env: { ...process.env, HOME: SP + '/home', BKBJ_HOME: SP + '/home', BKBJ_PORT: PORT }, stdio: ['pipe', 'pipe', 'inherit'] });
let buf = ''; p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const r = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (r.op === 'askAX') asked++; p.stdin.write(JSON.stringify({ id: r.id, ok: r.op === 'axStatus' ? { trusted } : true }) + '\n'); } });
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  await wait(1200); const c = await b.newContext({ viewport: { width: 460, height: 860 } }), pg = await c.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  const open = async () => { await pg.goto('http://localhost:' + PORT); await wait(1500); }, sheet = () => pg.locator('#sheet').isVisible();
  await open(); ok('第一次打开，直接出现开权限的步骤', await sheet() && /打开系统设置/.test(await pg.locator('#sheet').innerText())); await pg.screenshot({ path: SP + '/first.png' });
  await pg.locator('#sheet .top button').click(); ok('能关掉', !(await sheet())); ok('关掉后还有一行小提示能再打开', /权限/.test(await pg.locator('#axn').innerText()));
  await open(); ok('第二次打开不再弹', !(await sheet())); await pg.locator('#axn button').first().click(); await pg.locator('#goax').click(); await wait(400); ok('点按钮会叫出系统设置', asked === 1, asked);
  trusted = true; await wait(3200); ok('开关一打开，步骤自己收起', !(await sheet())); ok('页面没报错', !errs.length, errs.join());
} finally { await Promise.race([b.close(), wait(3000)]); p.kill(); }
process.exit(bad);
