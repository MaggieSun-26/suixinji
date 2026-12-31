// 网页、侧边栏和本机摘录库之间的中转。不联网。
const HOST = 'com.bkbj.host', SITES = ['https://chatgpt.com/*', 'https://claude.ai/*'];
let port = null, seq = 0; const wait = new Map();

function connect() {
  if (port) return port;
  const p = port = chrome.runtime.connectNative(HOST);
  p.onMessage.addListener(r => { const f = wait.get(r.id); if (f) { wait.delete(r.id); f(r); } });
  p.onDisconnect.addListener(() => {
    const why = (chrome.runtime.lastError || {}).message || ''; if (port === p) port = null;
    const msg = /not found|forbidden/i.test(why) ? '没找到本机程序。请先运行“安装.command”，再重开 Chrome。' : '本机程序断开了，请再点一次。';
    wait.forEach(f => f({ err: msg })); wait.clear();
  });
  return p;
}
const rpc = (m, p) => new Promise(done => {
  const id = ++seq; wait.set(id, done);
  try { connect().postMessage({ id, m, p }); } catch (e) { wait.delete(id); done({ err: '没有连上本机程序。' }); }
});
const WRITES = new Set(['add', 'remove', 'restore', 'regrow']);

async function tell(msg) { for (const t of await chrome.tabs.query({ url: SITES })) chrome.tabs.sendMessage(t.id, msg).catch(() => { }); }

async function jump({ url, key }) {
  const path = u => { try { return new URL(u).pathname; } catch { return ''; } };
  const t = (await chrome.tabs.query({ url: SITES })).find(t => path(t.url) === path(url));
  if (t) { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); chrome.tabs.sendMessage(t.id, { find: key }).catch(() => { }); }
  else await chrome.tabs.create({ url: url + '#bkbj=' + key });
}

// 面板开着的时候，网页右下角的入口就不用再显示
const panels = new Set(); let opened = 0;
chrome.runtime.onConnect.addListener(p => { if (p.name !== 'panel') return; panels.add(p); tell({ panel: true }); p.onDisconnect.addListener(() => { panels.delete(p); tell({ panel: panels.size > 0 }); }); });

chrome.runtime.onMessage.addListener((msg, from, reply) => {
  if (msg.open && from.tab) { opened = Date.now(); chrome.sidePanel.open({ windowId: from.tab.windowId }).catch(() => { }); return; }
  if (msg.start) { reply(Date.now() - opened < 5000 ? 'clips' : ''); opened = 0; return; }
  if (msg.panels) { reply(panels.size); return; }
  if (msg.rpc) { rpc(msg.rpc, msg.p).then(r => { reply(r); if (WRITES.has(msg.rpc) && !r.err && (from.url || '').startsWith(chrome.runtime.getURL(''))) tell({ changed: 1 }); }); return true; }
  if (msg.active) {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([t]) => t ? chrome.tabs.sendMessage(t.id, { who: 1 }) : null).then(c => reply(c || null), () => reply(null)); return true;
  }
  if (msg.jump) jump(msg.jump);
});
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
// 装好或更新后，已经打开着的对话页也立刻能用，不用逐个刷新
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({ url: SITES })) chrome.scripting && chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['panel/dom2md.js', 'content.js'] }).catch(() => { });
});
