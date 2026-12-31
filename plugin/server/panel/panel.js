// 随心记的面板。Mac 小窗口和 Chrome 侧边栏用的是同一份。
(() => {
  'use strict';
  const plug = window.BKBJ_APP || null;                                  // 作为插件，直接显示在 ChatGPT、WorkBuddy、Claude 里
  const ext = location.protocol === 'chrome-extension:', mac = !ext;     // mac：能读本机对话的那一份
  const q = new URLSearchParams(location.search), host = plug && plug.app || (/\bClaude\//.test(navigator.userAgent) ? 'claude' : 'chatgpt');     // 面板开在哪个 App 里
  const APP = { chatgpt: 'ChatGPT', claude: 'Claude', codex: 'Codex', 'claude-code': 'Claude Code', workbuddy: 'WorkBuddy' };
  const $ = s => document.querySelector(s), esc = BKBJ_MD.esc;
  const mem = {};        // 有的软件不让面板存东西，就只记到这次关掉为止
  const store = { get: k => { try { return JSON.parse(localStorage.getItem('bkbj.' + k)); } catch { return k in mem ? mem[k] : null; } }, set: (k, v) => { mem[k] = v; try { localStorage.setItem('bkbj.' + k, JSON.stringify(v)); } catch { } } };

  // ── 作为插件时，和软件说话 ──
  const link = plug && (() => {
    let n = 0; const wait = new Map(), mine = {}; let ctx = {};
    const post = o => parent.postMessage(Object.assign({ jsonrpc: '2.0' }, o), '*');
    const ask = (method, params, ms) => new Promise((ok, no) => {
      const id = ++n, t = setTimeout(() => { wait.delete(id); no(new Error('等太久没有回应，请再点一次。')); }, ms || 60000);
      wait.set(id, { ok: v => { clearTimeout(t); ok(v); }, no: e => { clearTimeout(t); no(e); } }); post({ id, method, params });
    });
    const dress = c => {
      Object.assign(ctx, c || {}); const r = document.documentElement; if (ctx.theme) r.dataset.theme = ctx.theme;
      const inline = ctx.displayMode === 'inline'; r.classList.toggle('inline', inline); if (inline) post({ method: 'ui/notifications/size-changed', params: { height: 620 } });
    };
    addEventListener('message', e => {
      if (e.source !== parent) return; const d = e.data; if (!d || d.jsonrpc !== '2.0') return;
      if (d.id != null && !d.method) { const w = wait.get(d.id); if (!w) return; wait.delete(d.id); return d.error ? w.no(new Error(d.error.message || '软件没有接受这次请求。')) : w.ok(d.result); }
      if (d.method === 'ui/notifications/host-context-changed') dress(d.params);
      if (d.method === 'ui/notifications/tool-result') { const s = d.params && d.params.structuredContent; if (s && s.mine) mine.id = s.mine; }
      if (d.id != null && d.method) post(d.method === 'ping' || d.method === 'ui/resource-teardown' ? { id: d.id, result: {} } : { id: d.id, error: { code: -32601, message: 'Method not found' } });
    });
    const ready = ask('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'suixinji', title: '随心记', version: plug.v }, appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] } }, 15000)
      .then(r => { mine.host = r && r.hostInfo; dress(r && r.hostContext); post({ method: 'ui/notifications/initialized', params: {} }); });
    ready.catch(() => { });
    return { ask, ready, mine, open: url => ask('ui/open-link', { url }, 15000), async call(m, p) {
      await ready; if (m === 'here' && mine.id) p = Object.assign({}, p, { mine: mine.id });
      const r = await ask('tools/call', { name: 'panel_call', arguments: { m, p: p || {} } }, m === 'native' ? 600000 : 60000);
      if (r && r.structuredContent) return r.structuredContent;
      throw new Error(r && r.content && r.content[0] && r.content[0].text || '没有连上本机程序。');
    } };
  })();
  const aide = () => S.st && (plug ? S.st.helper : S.st.native);          // 后台助手在不在。没有它也能用，只是读不了云端的普通聊天、不会跟着滚动
  const goto = url => plug ? link.open(url) : window.open(url);

  async function rpc(m, p) {
    let r;
    if (ext) r = await chrome.runtime.sendMessage({ rpc: m, p: p || {} });
    else if (plug) r = await link.call(m, p);
    else {
      let x; try { x = await fetch('/', { method: 'POST', headers: { 'X-Bkbj': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ m, p: p || {} }) }); } catch { throw new Error('后台服务没有回应。它会自己重新启动，稍等几秒。'); }
      if (x.ok) r = await x.json();
    }
    if (!r) throw new Error('没有连上本机程序。');
    if (r.err) throw new Error(r.err);
    return r.ok;
  }
  const native = (op, p) => rpc('native', { op, p: p || {} });

  const can = mac || +chrome.runtime.getManifest().version.split('.').slice(0, 2).join('.') >= 1.1;      // 能不能跟着左边走。网页插件换了新文件、还没点更新时不能
  const S = { tab: can ? 'talk' : 'clips', conv: null, msgs: [], start: 0, total: 0, ticked: {}, size: 0, scope: 'conv', q: '', clips: [], off: new Set(), draft: null, st: null, rev: '', jobs: [], copied: null, web: null, front: null };

  if (ext) (function hello() { chrome.runtime.connect({ name: 'panel' }).onDisconnect.addListener(() => setTimeout(hello, 1000)); })();

  // ── 小工具 ──
  let tt;
  function toast(msg, act, fn, keep) {
    const t = $('#toast'); t.innerHTML = '<span></span>'; t.firstChild.textContent = msg;
    if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { t.hidden = true; fn(); }; t.append(b); }
    t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, keep || (act ? 7000 : 3200));
  }
  const fail = e => toast(e.message || String(e), '知道了', () => { }, 15000);
  const run = f => (...a) => Promise.resolve().then(() => f(...a)).catch(fail);
  function ago(t) {
    const d = Date.now() / 1000 - t; if (d < 60) return '刚刚'; if (d < 3600) return Math.floor(d / 60) + ' 分钟前';
    const x = new Date(t * 1000), n = new Date(); const hm = String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0');
    if (x.toDateString() === n.toDateString()) return hm;
    return (x.getFullYear() === n.getFullYear() ? '' : x.getFullYear() + '/') + (x.getMonth() + 1) + '/' + x.getDate();
  }
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };

  // ── 对话 ──
  const convInfo = () => ({ id: S.conv.id, source: S.conv.source, channel: S.conv.id.startsWith('web:') ? 'web' : S.conv.id.startsWith('win:') ? 'window' : S.conv.id.startsWith('copy:') ? 'copy' : 'local', title: S.conv.title });

  function drawTalk() {
    const m = $('#talk');
    m.innerHTML = `<div class="bar"><button class="picker" id="pick"><span class="app">${S.conv ? APP[S.conv.source] : ''}</span><b>${S.conv ? esc(S.conv.title || '未命名对话') : '选一个对话'}</b></button>
      ${can ? `<button class="btn" id="follow" aria-pressed="${!!S.follow}" title="${host === 'claude' ? '哪个对话有新回复，就切到哪个' : '左边换到哪个对话，这里就跟到哪个'}">${host === 'claude' ? '跟着新回复' : '跟着左边'}</button>` : ''}</div>
      <div class="notice" id="axn" hidden></div><div class="notice soft" id="cov" hidden></div><div class="notice" id="copied" hidden></div><div class="scroll" id="flow"></div>`;
    $('#pick').onclick = run(openPicker); if (can) $('#follow').onclick = run(async () => { S.follow = !S.follow; store.set('follow', S.follow); inside = false; drawTalk(); if (ext) await hook(); if (S.follow) await follow(); });
    drawAx(); drawCover(); drawCopied(); drawFlow('end');
  }
  // 窗口窄，面板盖住了对话：安静地说明一句，给个“再读一次”
  function drawCover() {
    const n = $('#cov'), late = lost(); if (!n) return; n.hidden = !((S.cover || late) && S.conv && S.follow); if (n.hidden) return;
    n.innerHTML = `<span>${late ? '暂时读不到左边，这里可能不是最新的。' : '对话被面板盖住了，这里是上次读到的内容。'}</span><button class="link">再读一次</button>`; n.querySelector('button').onclick = run(reread);
  }
  async function reread() { document.querySelectorAll('#cov button,#rr').forEach(b => { b.disabled = true; b.textContent = '正在读…'; }); try { await follow(true); } finally { drawCover(); if (!S.conv) drawFlow(); } }

  function drawAx() {
    const n = $('#axn'); if (!n) return;
    n.hidden = !(S.ax === false && host === 'chatgpt' && !store.get('noax2')); if (n.hidden) return;
    n.innerHTML = '<span>左边如果是普通聊天，要开一次权限才能读到。</span><button class="link">打开权限设置</button><button class="link">不用</button>';
    const [a, b] = n.querySelectorAll('button'); a.onclick = askAX; b.onclick = () => { store.set('noax2', true); drawAx(); };
  }

  function drawCopied() {
    const n = $('#copied'); if (!n) return;
    n.hidden = !S.copied; if (!S.copied) return;
    n.innerHTML = `<span>刚从 ${APP[S.copied.app] || 'AI'} 复制了 ${S.copied.count} 段</span><button class="link">打开来勾</button><button class="link">不用</button>`;
    const [a, b] = n.querySelectorAll('button');
    a.onclick = run(async () => { const id = S.copied.id; S.copied = null; S.follow = false; await openConv({ id }); }); b.onclick = () => { S.copied = null; drawCopied(); };
  }

  function blockHtml(b, i, mi) {
    const on = S.ticked[b.key]; const t = b.kind === 'li' ? BKBJ_MD.html(b.md) : b.kind === 'h' ? '<h4>' + BKBJ_MD.inline(b.md.replace(/^#+\s*/, '')) + '</h4>' : BKBJ_MD.html(b.md);
    return `<div class="blk${on ? ' on' : ''}" data-m="${mi}" data-b="${i}" data-k="${b.key}" style="margin-left:${(b.level && b.kind === 'li' ? b.level : 0) * 16}px">
      <input type="checkbox" ${on ? 'checked' : ''} aria-label="摘录这一段"><div class="md">${t}</div>${b.kind === 'h' ? '<button class="sec">勾整节</button>' : ''}</div>`;
  }

  function drawFlow(where) {
    const f = $('#flow'); if (!f) return;
    if (!S.conv && S.cover) {
      f.innerHTML = `<div class="empty"><h3>${esc(S.cover)}</h3><p>面板盖住了对话，还没读到内容。点一下，会切回对话读一次，再切回来。</p><p><button class="btn main" id="rr" style="margin:0">读这个对话</button></p></div>`; $('#rr').onclick = run(reread); return;
    }
    if (!S.conv && S.follow && S.cloud) {
      const [t, b] = { none: ['也可以让它自动读，不用每次复制：装一个后台助手，再开一次系统权限。', '装上后台助手'], locked: ['也可以让它自动读，不用每次复制：开一次系统权限就行。', '打开权限'], ready: ['也可以把窗口里显示的内容一次读过来。', '读这个窗口'] }[S.cloud];
      f.innerHTML = `<div class="empty"><h3>这个对话存在云端</h3><p>点回复下面的“复制”，再点一下这里，按 ⌘V，就会拆成一段一段让你勾。</p><p>${t}</p><p><button class="btn" id="cl1" style="margin:0">${b}</button></p></div>`;
      $('#cl1').onclick = run(async () => { const x = $('#cl1'); if (S.cloud === 'ready') return readWindow(host); if (S.cloud === 'none') { x.disabled = true; x.textContent = '正在装…'; try { await native('installHelper'); } finally { x.disabled = false; x.textContent = b; } S.st = await rpc('status', {}); S.cloud = 'locked'; } askAX(); }); return;
    }
    if (!S.conv && S.follow && (S.blank || S.wait)) {
      f.innerHTML = S.blank ? '<div class="empty"><h3>左边还没有打开对话</h3><p>点开一个对话，这里会自动跟过去。新聊天要等它有了标题才能跟上。</p></div>'
        : lost() ? '<div class="empty"><h3>暂时读不到左边的对话</h3><p><button class="btn main" id="rr" style="margin:0">再读一次</button></p></div>' : '<div class="empty"><p>正在读左边的对话…</p></div>';
      if ($('#rr')) $('#rr').onclick = run(reread); return;
    }
    if (!S.conv) {
      f.innerHTML = `<div class="empty"><h3>先选一个对话</h3><p>Codex 和 Claude Code 的对话，点上面就能选，以前的也在。</p>${mac ? '<p>ChatGPT 普通聊天存在云端：在选对话的地方点“读 ChatGPT 窗口”，或者点回复下面的“复制”，这里会自动拆好段落让你勾。</p>' : `<p>ChatGPT 和 Claude 网页：${can ? '点上面的“跟着左边”，这里会跟着网页走。网页里也能直接勾。' : '直接在网页里勾，每段话左边都有勾选框。想让这里跟着网页走，请到 chrome://extensions，点“随心记”卡片上的圆圈箭头。'}</p>`}</div>`; return;
    }
    const was = f.scrollTop, keep = f.scrollHeight - was, bottom = keep - f.clientHeight < 60;
    f.innerHTML = (S.start > 0 ? `<button class="btn" id="older">往前看（还有 ${S.start} 条）</button>` : '') +
      (S.msgs.map((m, mi) => `<section class="msg ${m.role === 'user' ? 'me' : ''}"><div class="who"><span>${m.role === 'user' ? '我' : APP[S.conv.source]}</span><button class="link" data-all="${mi}">整条都勾</button></div>${m.blocks.map((b, i) => blockHtml(b, i, mi)).join('')}</section>`).join('') || '<div class="empty"><p>这个对话里还没有可以摘的文字。</p></div>');
    if (where === 'end') f.scrollTop = f.scrollHeight; else if (where === 'older') f.scrollTop = f.scrollHeight - keep; else if (where === 'keep') f.scrollTop = was; else if (bottom) f.scrollTop = f.scrollHeight; 
    const o = $('#older'); if (o) o.onclick = run(async () => { const r = await rpc('conv', { id: S.conv.id, title: S.conv.title, end: S.start }); S.msgs = r.msgs.concat(S.msgs); S.start = r.start; drawFlow('older'); });
  }

  async function toggle(list, on) {
    if (!list.length) return;
    list.forEach(x => { if (on) S.ticked[x.b.key] = S.ticked[x.b.key] || 1; else delete S.ticked[x.b.key]; }); paint(); S.saving = (S.saving || 0) + 1;      // 先变色，再存
    try { await store2(list, on); } catch (e) { S.ticked = await rpc('ticked', { conv: S.conv.id }); throw e; } finally { S.saving--; paint(); count(); }
  }
  async function store2(list, on) {
    if (on) Object.assign(S.ticked, await rpc('add', { conv: convInfo(), blocks: list.map(x => ({ key: x.b.key, kind: x.b.kind, level: x.b.level, md: x.b.md, role: x.m.role, pos: (x.m.n || 0) * 1000 + x.i })) }));
    else { await rpc('remove', { conv: S.conv.id, keys: list.map(x => x.b.key) }); }
  }
  function paint() { document.querySelectorAll('#flow .blk').forEach(d => { const on = !!S.ticked[d.dataset.k]; d.classList.toggle('on', on); d.querySelector('input').checked = on; }); }
  const at = d => { const m = S.msgs[+d.dataset.m]; return { m, i: +d.dataset.b, b: m.blocks[+d.dataset.b] }; };
  function section(x) { const out = [x]; for (let i = x.i + 1; i < x.m.blocks.length; i++) { const b = x.m.blocks[i]; if (b.kind === 'h' && b.level <= x.b.level) break; out.push({ m: x.m, i, b }); } return out; }

  let lastTick = null;
  document.addEventListener('click', run(async e => {
    const a = e.target.closest('a[href]'); if (a) { if (plug) { e.preventDefault(); if (/^https?:/.test(a.href)) await link.open(a.href); } return; }
    const all = e.target.closest('[data-all]');
    if (all) { const m = S.msgs[+all.dataset.all], l = m.blocks.map((b, i) => ({ m, i, b })); return toggle(l, !l.every(x => S.ticked[x.b.key])); }
    const d = e.target.closest('#flow .blk'); if (!d) return;
    if (e.target.closest('.sec')) { const l = section(at(d)); return toggle(l, !l.every(x => S.ticked[x.b.key])); }
    if (String(getSelection()).trim() && !e.target.matches('input')) return;
    const on = !S.ticked[d.dataset.k]; let l = [at(d)];
    if (e.shiftKey && lastTick && lastTick.isConnected) {     // 按住 Shift：从上一次勾的地方连着勾到这里
      const ds = [...document.querySelectorAll('#flow .blk')]; const [p, q] = [ds.indexOf(lastTick), ds.indexOf(d)].sort((x, y) => x - y); l = ds.slice(p, q + 1).map(at); getSelection().removeAllRanges();
    }
    lastTick = d; await toggle(l, on);
  }));

  // 选中半句，只摘这半句
  document.addEventListener('mouseup', () => setTimeout(() => {
    document.querySelectorAll('.pick').forEach(x => x.remove());
    const s = getSelection(), t = String(s).trim(); if (!t || t.length < 2 || !s.rangeCount) return;
    const n = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement), d = n && n.closest('#flow .blk'); if (!d) return;
    const r = s.getRangeAt(0).getBoundingClientRect(), b = el('<button class="pick">只摘选中的</button>');
    b.style.left = Math.min(Math.max(8, r.left), innerWidth - 110) + 'px'; b.style.top = Math.min(r.bottom + 6, innerHeight - 40) + 'px'; document.body.append(b);
    b.onmousedown = e => e.preventDefault();
    b.onclick = run(async () => { const x = at(d); const md = t.replace(/\n{2,}/g, '\n'); await rpc('add', { conv: convInfo(), blocks: [{ key: BKBJ_DOM.keyOf(md), kind: 'p', level: 0, md, role: x.m.role, pos: x.m.n * 1000 + x.i + .5 }] }); b.remove(); s.removeAllRanges(); count(); toast('已摘下选中的这段'); });
  }));

  async function openConv(c, find) {
    const r = await rpc('conv', { id: c.id, title: c.title, find });
    S.conv = { id: r.id, source: r.source, title: r.title }; Object.assign(S, { msgs: r.msgs, start: r.start, total: r.total, ticked: r.ticked, size: r.size }); store.set('conv', S.conv);
    if (S.tab !== 'talk') setTab('talk', true); drawTalk();
    if (find) { const d = document.querySelector(`#flow .blk[data-k="${CSS.escape(find)}"]`); if (d) { d.scrollIntoView({ block: 'center' }); d.classList.add('flash'); } else toast('原文里没找到这一段，可能是只摘了半句，或对话已经改过。'); }
  }

  async function readWindow(app) {
    const ax = await native('axStatus');
    if (!ax.trusted) return askAX();
    if (app === 'chatgpt' && host === 'chatgpt') { S.follow = true; store.set('follow', true); closeSheet(); drawTalk(); return follow(true); }
    toast('正在读窗口里的对话…', '', null, 40000);
    const r = await native('readWindow', { app }); S.follow = false; closeSheet(); await openConv({ id: r.id }); toast(`读到 ${r.count} 段`);
  }
  async function follow(again) {
    if (ext && again === true && line) line.port.postMessage({ again: 1 });
    const c = ext ? S.left || { wait: true } : await rpc('here', { host, again: again === true }), same = S.conv && c.id === S.conv.id, more = c.sig !== S.winSig;
    if (S.ax !== c.ax) { S.ax = c.ax; drawAx(); }
    S.cloud = c.cloud || ''; S.cover = c.covered ? c.title : ''; S.wait = c.wait ? S.wait || Date.now() : 0; S.blank = !!c.blank;
    // 左边已经不是这个对话了，就别再摆着它
    const gone = !c.id && S.conv && (c.blank || c.cloud && !/^(win|copy):/.test(S.conv.id) || c.title && c.title !== S.conv.title); if (gone) { S.conv = null; S.msgs = []; }
    const drew = S.mood; S.mood = [S.cover, lost(), S.blank, S.cloud].join();
    if (gone || drew !== S.mood || !S.conv && !c.id && !$('#flow .empty')) S.conv ? drawCover() : S.tab === 'talk' && drawTalk();
    if (!c.id) return;
    S.winSig = c.sig; S.fast = !same || more;
    if (!same) await openConv(c); else if (more && c.count) await refreshConv(true);
    if (!spot && c.top) aim({ key: c.top, dy: 8 }); else if (spot && (!same || more) && !handsOn()) { spot.done = false; glide(); }
  }
  const lost = () => S.wait && Date.now() - S.wait > 7000;        // 连着 7 秒没读到，才说读不到
  // 左边滚到哪，右边就翻到哪。手正在面板上操作时不动，免得抢
  let hands = 0, inside = false, spot = null, run1 = 0; const handsOn = () => inside && Date.now() - hands < 4000;
  if (can) {
    for (const t of ['pointermove', 'pointerdown', 'wheel', 'keydown']) document.addEventListener(t, () => { hands = Date.now(); inside = true; }, { passive: true, capture: true });
    document.documentElement.addEventListener('pointerleave', () => { inside = false; glide(); });       // 鼠标一离开面板，马上接着跟
  }
  function aim(p) { spot = p; glide(); }
  // 左边翻到的那一段右边还没载入：从那里开始载入，再翻过去
  let reaching = false, missed = '';
  async function reach(key) {
    if (reaching || !S.conv || missed === S.conv.id + key + S.total) return; reaching = true; const id = S.conv.id;
    try {
      const r = await rpc('conv', { id, title: S.conv.title, find: key, tail: true }); if (!S.conv || S.conv.id !== id) return;
      if (!r.msgs.some(m => m.blocks.some(b => b.key === key))) { missed = id + key + r.total; return; }
      Object.assign(S, { msgs: r.msgs, start: r.start, total: r.total }); if (!S.saving) S.ticked = r.ticked; if (S.tab === 'talk') drawFlow('keep');
    } catch { } finally { reaching = false; }
    if (spot && missed !== id + spot.key + S.total) glide();
  }
  // 把左边最上面那一段，放到右边同样的高度。一帧一帧靠过去，不跳
  function glide() {
    if (run1 || !spot || spot.done) return; let last = -1;
    const step = () => {
      run1 = 0; const f = $('#flow'); if (!f || !spot || !S.follow || handsOn()) return;
      const l = f.querySelectorAll(`.blk[data-k="${CSS.escape(spot.key)}"]`); if (!l.length) return void reach(spot.key); let d = l[l.length - 1]; if (spot.row != null) d = d.querySelectorAll('tr')[spot.row] || d;
      const gap = d.getBoundingClientRect().top - f.getBoundingClientRect().top - Math.min(spot.dy, f.clientHeight * .9), was = f.scrollTop;
      if (Math.abs(gap) < 1.5) { spot.done = true; return; } f.scrollTop = was + (Math.abs(gap) > f.clientHeight * 1.5 || Math.abs(gap) < 4 ? gap : gap * .45);
      if (f.scrollTop !== was && f.scrollTop !== last) { last = was; run1 = requestAnimationFrame(step); } else spot.done = true;      // 到头了
    };
    run1 = requestAnimationFrame(step);
  }
  // 一直挂着等左边的动静：滚动了就翻；换对话、有新内容就马上重读一次
  const nap = ms => new Promise(r => setTimeout(r, ms));
  async function chase() {
    let seq = 0, seen = 0;
    for (; ;) {
      if (document.hidden || !S.follow || S.tab !== 'talk' || !aide()) { await nap(200); continue; }
      try {
        const p = await rpc('where', { seq }); if (p.seq !== seq && p.key) aim(p); seq = p.seq;
        if (p.dirty !== seen) { seen = p.dirty; pull(); }
      } catch { await nap(1500); }
    }
  }
  // 网页插件：跟当前这个网页连一条线。它滚动、换对话、有新内容，都从这条线过来。不跟的时候线就断开，不读网页
  let line = null, hooking = false;
  async function hook() {
    if (hooking) return; hooking = true;
    try {
      const want = S.follow && S.tab === 'talk' && !document.hidden, id = !want ? 0 : +q.get('tab') || ((await chrome.tabs.query({ active: true, currentWindow: true }))[0] || {}).id || 0;
      if (line && line.id === id) return; if (line) { const p = line.port; line = null; p.disconnect(); } if (!id) return;
      const port = chrome.tabs.connect(id, { name: 'follow' }), me = line = { id, port }; S.left = null; spot = null;
      port.onMessage.addListener(m => {
        if (line !== me) return;
        if (m.at) aim(m.at); if (m.left) { S.left = m.left; pull(); } if (m.ticked) tick();
      });
      port.onDisconnect.addListener(() => { void chrome.runtime.lastError; if (line === me) { line = null; S.left = { blank: true }; pull(); } });      // 这个网页不是 ChatGPT 或 Claude 的对话
    } catch { line = null; } finally { hooking = false; }
  }
  if (ext && can) { setInterval(hook, 700); chrome.tabs.onActivated.addListener(() => hook()); }
  let pulling = false, again2 = false;
  async function pull() {
    if (pulling) { again2 = true; return; } pulling = true;
    try { do { again2 = false; await pullOnce(); } while (again2); } finally { pulling = false; }
  }
  async function pullOnce() {
    for (let i = 0; i < 12; i++) {
      if (!busy && $('#sheet').hidden && !(inside && String(getSelection()).trim())) { busy = true; try { await follow(); } catch { } finally { busy = false; } if (!S.wait) return nap(200); }
      await nap(200);
    }
  }
  function askAX() {
    sheet('打开权限', `<p>开了“辅助功能”权限，随心记才能跟着左边的聊天走，下次打开侧边栏也会自己出现。macOS 要求你亲手开一次。</p>
      <p>1. 点下面的按钮，会弹出系统设置。</p><p>2. 在名单里找到“${esc(S.st && S.st.aide || '随心记')}”，把右边的开关打开。</p><p>打开后不用回来点什么，这里会自动换成左边的聊天。</p><p class="hint">它只认 ChatGPT 和 Claude 的窗口，只在这个面板开着“跟着左边”、或你点“读窗口”时才读。读到的内容只存在这台电脑上。</p>
      <p><button class="btn main" id="goax" style="margin:0">打开系统设置</button></p><p class="hint">不想开也行：点回复下面的“复制”，这里会自动拆成段落。</p>`);
    $('#goax').onclick = run(async () => { await native('askAX'); waitAX(); });
  }
  let axw;
  function waitAX() {      // 等你在系统设置里打开开关，一打开就自动跟上左边
    clearInterval(axw); let n = 0;
    axw = setInterval(async () => {
      if (++n > 300) return clearInterval(axw);
      try { if (!(await native('axStatus')).trusted) return; } catch { return; }
      clearInterval(axw); S.ax = true; S.follow = true; store.set('follow', true); closeSheet(); if (S.tab !== 'talk') setTab('talk', true); drawTalk(); toast('权限开好了'); if (host === 'claude' && S.cloud) run(readWindow)('claude'); else run(follow)();
    }, 2000);
  }

  async function openPicker() {
    sheet('选一个对话', `<input type="search" id="sq" placeholder="搜对话标题"><div class="chips" id="sf" style="margin:8px 0;flex-wrap:wrap">${[['', '全部'], ['codex', 'Codex'], ['claude-code', 'Claude Code'], ['workbuddy', 'WorkBuddy'], ['chatgpt', 'ChatGPT'], ['claude', 'Claude']].map(([k, n]) => `<button data-f="${k}" aria-pressed="${!k}">${n}</button>`).join('')}</div>${aide() ? '<div class="notice" style="margin:0 0 8px"><span>普通聊天存在云端，列表里没有。先在窗口里打开它，再读过来：<br><button class="link" data-rw="chatgpt">读 ChatGPT 窗口</button>　<button class="link" data-rw="claude">读 Claude 窗口</button></span></div>' : mac ? '<p class="hint" style="margin:0 0 8px">普通聊天存在云端，列表里没有。点回复下面的“复制”，再回到这里按 ⌘V。</p>' : ''}<div id="sl"><p class="hint">正在找…</p></div>`);
    document.querySelectorAll('[data-rw]').forEach(b => b.onclick = run(() => readWindow(b.dataset.rw)));
    let f = '', seq = 0;
    const load = run(async () => {
      const my = ++seq, l = await rpc('sessions', { q: $('#sq').value, source: f }); if (my !== seq || !$('#sl')) return;
      $('#sl').innerHTML = l.map((s, i) => `<button class="sess${S.conv && s.id === S.conv.id ? ' sel' : ''}" data-i="${i}"><b>${esc(s.title)}</b><small>${s.clips ? '已摘 ' + s.clips + ' · ' : ''}${APP[s.source]} · ${ago(s.updated)}</small></button>`).join('') ||
        `<p class="hint">${f === 'chatgpt' || f === 'claude' ? '普通聊天要先读一次窗口，或者从那边复制一段，之后就会出现在这里。' : '没找到。换个词试试。'}</p>`;
      $('#sl').onclick = run(async e => { const b = e.target.closest('.sess'); if (b) { closeSheet(); S.follow = false; await openConv(l[+b.dataset.i]); } });
    });
    let d; $('#sq').oninput = () => { clearTimeout(d); d = setTimeout(load, 180); }; $('#sq').focus();
    $('#sf').onclick = e => { const b = e.target.closest('button'); if (!b) return; f = b.dataset.f; $('#sf').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); load(); };
    load();
  }

  // ── 摘录 ──
  const curConv = () => ext ? S.web : S.conv;
  async function loadClips() {
    const c = curConv(); const one = S.scope === 'conv';
    S.clips = one ? (c ? await rpc('clips', { conv: c.id }) : []) : await rpc('clips', { q: S.q });
    if (S.tab === 'clips') drawClips();
  }
  const chosen = () => S.clips.filter(c => S.scope === 'conv' || !S.off.has(c.conv_id));

  function drawClips() {
    const m = $('#clips'); const a = document.activeElement;
    if (a && m.contains(a) && a.matches('textarea')) return;       // 正在写批注，不打断
    const top = $('#cl') ? $('#cl').scrollTop : 0, one = S.scope === 'conv';
    if (!$('#cbar')) {
      m.innerHTML = `<div class="bar" id="cbar"><div class="chips"><button data-s="conv">这个对话</button><button data-s="all">全部</button></div><input type="search" id="cq" placeholder="搜摘录和批注"></div><div class="scroll" id="cl"></div>
        <div class="bar foot"><button class="btn" id="copy">复制</button><button class="btn" id="save"></button><button class="btn main" id="org">整理成稿</button></div>`;
      m.querySelector('.chips').onclick = run(async e => { const b = e.target.closest('button'); if (b) { S.scope = b.dataset.s; await loadClips(); } });
      let d; $('#cq').oninput = e => { S.q = e.target.value; clearTimeout(d); d = setTimeout(run(loadClips), 180); };
      $('#copy').onclick = run(async () => { const r = await rpc('text', { ids: chosen().map(c => c.id) }); await copy(r.md); toast(`已复制 ${chosen().length} 条，可以直接粘到飞书或文档里`); });
      $('#save').onclick = run(async () => saved(await rpc('export', { ids: chosen().map(c => c.id) }))); $('#org').onclick = run(openOrganize);
      $('#cl').addEventListener('click', run(clipClick));
      $('#cl').addEventListener('input', e => { if (e.target.matches('textarea')) grow(e.target); });
      $('#cl').addEventListener('change', run(async e => {
        if (e.target.matches('[data-g]')) { e.target.checked ? S.off.delete(e.target.dataset.g) : S.off.add(e.target.dataset.g); return foot(); }
        const id = e.target.closest('.clip').dataset.id, c = S.clips.find(x => x.id === id);
        if (e.target.matches('.note')) { c.note = e.target.value.trim(); await rpc('update', { id, note: c.note }); }
        if (e.target.matches('.ed')) { c.edited = e.target.value.trim() === c.md.trim() ? null : e.target.value.trim() || null; await rpc('update', { id, edited: c.edited }); e.target.blur(); S.rev = ''; }
      }));
    }
    $('#save').textContent = S.st && S.st.in_vault ? '存进 Obsidian' : '存成文件';
    m.querySelectorAll('.chips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === S.scope)); $('#cq').hidden = one;
    let conv = null, h = '';
    for (const c of S.clips) {
      if (!one && c.conv_id !== conv) { conv = c.conv_id; h += `<label class="grp"><input type="checkbox" data-g="${esc(c.conv_id)}" ${S.off.has(c.conv_id) ? '' : 'checked'}><b>${esc(c.conv_title)}</b><span class="app">${APP[c.source]}</span></label>`; }
      h += `<article class="clip" data-id="${c.id}"><div class="txt md">${BKBJ_MD.html(c.edited || c.md)}</div><textarea class="note" rows="1" placeholder="写下我的想法">${esc(c.note || '')}</textarea>
        <div class="ops"><button data-o="src">看原文</button><button data-o="ed">${c.edited ? '改过，再改' : '改文字'}</button>${c.edited ? '<button data-o="undo">恢复原话</button>' : ''}<button data-o="del">不要了</button><span class="time">${c.role === 'user' ? '我说的 · ' : ''}${ago(c.created)}</span></div></article>`;
    }
    $('#cl').innerHTML = h || `<div class="empty"><h3>${one && !curConv() ? (ext ? '这个网页不是 ChatGPT 或 Claude 的对话' : '还没选对话') : S.q ? '没搜到' : '还没有摘录'}</h3><p>${one && !curConv() && ext ? '打开一个对话就能勾。以前摘的在“全部”里。' : S.q ? '换个词试试。' : ext ? '在左边网页里，点每段话左侧的勾选框。' : '到“对话”里勾几段，会出现在这里。'}</p></div>`;
    $('#cl').querySelectorAll('textarea').forEach(grow); $('#cl').scrollTop = top; foot();
  }
  function foot() { const n = chosen().length; ['copy', 'save', 'org'].forEach(i => $('#' + i).disabled = !n); $('#org').textContent = S.scope === 'all' && n ? `整理选中的 ${n} 条` : '整理成稿'; }

  async function clipClick(e) {
    const b = e.target.closest('[data-o]'); if (!b) return; const a = b.closest('.clip'), c = S.clips.find(x => x.id === a.dataset.id), o = b.dataset.o;
    if (o === 'del') { await rpc('remove', { ids: [c.id] }); delete S.ticked[c.key]; paint(); await loadClips(); count(); toast('已拿掉这一条', '放回去', run(async () => { await rpc('restore', { ids: [c.id] }); S.ticked[c.key] = c.id; paint(); await loadClips(); count(); })); }
    if (o === 'undo') { await rpc('update', { id: c.id, edited: null }); await loadClips(); }
    if (o === 'ed') { const t = el('<textarea class="ed"></textarea>'); t.value = c.edited || c.md; a.querySelector('.txt').replaceChildren(t); grow(t); t.focus(); t.addEventListener('blur', () => setTimeout(run(loadClips), 60), { once: true }); }
    if (o === 'src') {
      if (c.channel === 'web') return ext ? chrome.runtime.sendMessage({ jump: { url: c.url, key: c.key } }) : goto(c.url + '#bkbj=' + c.key);
      await openConv({ id: c.conv_id, title: c.conv_title }, c.key);
    }
  }

  async function copy(md) {
    const html = BKBJ_MD.html(md);
    if (mac && S.st && S.st.native) return native('copy', { md, html });
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([md], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
  }
  function saved(r) { if (mac) toast('已存：' + r.name, '打开', run(() => native('openFile', { path: r.path }))); else toast('已存：' + r.name, '打开', () => window.open('obsidian://open?path=' + encodeURIComponent(r.path))); }

  // ── 整理 ──
  async function openOrganize() {
    const cs = chosen(), n = new Set(cs.map(c => c.conv_id)).size, s = S.st.settings, en = S.en = await rpc('engines');
    const use = en[s.engine] && en[s.engine].state === 'ok' ? s.engine : ['codex', 'claude'].find(k => en[k].state === 'ok') || s.engine;      // 上次选的用不了，就换成能用的
    const eng = (k, n2, cmd) => { const x = en[k].state; return `<label class="opt"><input type="radio" name="en" value="${k}" ${use === k ? 'checked' : ''} ${x === 'missing' ? 'disabled' : ''}><span>${n2}<small>${x === 'ok' ? '用你现在登录的账号，不另外收费，会占一点用量' : x === 'login' ? '还没登录。在“终端”里运行一次 ' + cmd + ' 就能用' : '这台电脑上没装'}</small></span></label>`; };
    sheet('整理成稿', `<p>${cs.length} 条摘录${n > 1 ? `，来自 ${n} 个对话，会连成一条线` : ''}。</p>
      <fieldset><legend>怎么整理</legend>
        <label class="opt"><input type="radio" name="mo" value="keep" ${s.mode === 'keep' ? 'checked' : ''}><span>保留原话<small>只排顺序、起小标题、补几句衔接。你勾的原文和批注一个字都不动。</small></span></label>
        <label class="opt"><input type="radio" name="mo" value="tight" ${s.mode === 'tight' ? 'checked' : ''}><span>精简成稿<small>合并重复、压缩啰嗦，写成能直接发给别人的稿子。没写进去的摘录会列出来。</small></span></label></fieldset>
      <fieldset><legend>交给谁整理</legend>${eng('codex', 'Codex', 'codex login')}${eng('claude', 'Claude', 'claude auth login')}</fieldset>
      <fieldset><legend>另外交代一句（可不填）</legend><textarea id="ex" rows="2" placeholder="比如：给没听过这个项目的人看"></textarea></fieldset>
      <p style="display:flex;gap:8px"><button class="btn" id="oc">复制，自己贴给 AI</button><button class="btn main" id="go">开始整理</button></p>`);
    const ids = cs.map(c => c.id);
    $('#oc').onclick = run(async () => { const r = await rpc('prompt', { ids, extra: $('#ex').value }); await copy(r.text); closeSheet(); toast('已复制摘录和整理要求，贴到任何一个 AI 里都行'); });
    $('#go').onclick = run(async () => {
      const engine = $('[name=en]:checked').value, mode = $('[name=mo]:checked').value; const go = $('#go'); go.disabled = true;
      try {
        if (S.en[engine].state !== 'ok') { S.en = await rpc('engines', { fresh: true }); if (S.en[engine].state !== 'ok') throw new Error(engine === 'claude' ? 'Claude 还没登录。请在“终端”里运行一次 claude auth login，再回来点。' : 'Codex 还没登录。请在“终端”里运行一次 codex login，再回来点。'); }
        S.st.settings = await rpc('set', { engine, mode }); await rpc('organize', { ids, engine, mode, extra: $('#ex').value }); S.watch = true;
        closeSheet(); S.draft = null; setTab('drafts');
      } finally { go.disabled = false; }
    });
  }

  let doneJobs = new Set(store.get('done') || []);
  async function loadDrafts() {
    S.jobs = await rpc('jobs'); S.drafts = await rpc('drafts');
    const fresh = S.jobs.find(j => j.status === 'done' && !doneJobs.has(j.id));
    S.jobs.filter(j => j.status !== 'run').forEach(j => { if (j.status === 'done') doneJobs.add(j.id); }); store.set('done', [...doneJobs].slice(-30));
    if (fresh && S.watch) { S.watch = false; if (S.tab === 'drafts' && !S.draft) return openDraft(fresh.draft_id); toast('稿子整理好了', '打开', run(() => openDraft(fresh.draft_id))); }
    if (S.tab === 'drafts' && !S.draft) drawDrafts();
  }
  function drawDrafts() {
    const js = S.jobs.filter(j => j.status === 'run' || (j.status === 'fail' && !doneJobs.has(j.id)));
    $('#drafts').innerHTML = `<div class="scroll">${js.map(j => `<div class="notice" style="margin:8px 0"><span>${j.status === 'run' ? `${j.engine === 'claude' ? 'Claude' : 'Codex'} 正在整理 ${j.count} 条，已经 ${j.secs} 秒。可以先去看别的。` : esc(j.error || '没整理成')}</span>${j.status === 'fail' ? `<button class="link" data-x="${j.id}">知道了</button>` : ''}</div>`).join('')}
      ${(S.drafts || []).map(d => `<button class="row" data-d="${d.id}"><b>${esc(d.title)}</b><small>${d.mode === 'keep' ? '保留原话' : '精简成稿'} · ${d.engine === 'claude' ? 'Claude' : 'Codex'} · ${d.n} 字 · ${ago(d.created)}</small></button>`).join('') || (js.length ? '' : '<div class="empty"><h3>还没有整理稿</h3><p>在“摘录”里点“整理成稿”。选“全部”可以把几个对话的摘录连成一篇。</p></div>')}</div>`;
    $('#drafts').onclick = run(async e => { const x = e.target.closest('[data-x]'), d = e.target.closest('[data-d]'); if (x) { doneJobs.add(x.dataset.x); store.set('done', [...doneJobs]); drawDrafts(); } if (d) await openDraft(d.dataset.d); });
  }
  async function openDraft(id) {
    const d = S.draft = await rpc('draft', { id }); if (S.tab !== 'drafts') setTab('drafts', true); $('#drafts').onclick = null;
    let h;
    if (d.segs) {
      const run2 = []; h = '<h1>' + esc(d.title) + '</h1>'; const flush = () => { if (run2.length) { h += BKBJ_MD.html(run2.join('\n')); run2.length = 0; } };
      d.segs.forEach((s, i) => {
        if (s.t !== 'clip') { flush(); h += s.t === 'h' ? BKBJ_MD.html(s.md) : `<div class="ai">${BKBJ_MD.html(s.md)}<button data-drop="${i}">删这句</button></div>`; return; }
        const c = d.clips[s.id], t = c.edited || c.md; if (c.kind === 'li' && !c.note) run2.push(t); else { if (c.kind !== 'li') flush(); run2.push(t); flush(); }
        if (c.note) { flush(); h += '<blockquote><strong>我的批注：</strong>' + BKBJ_MD.inline(c.note) + '</blockquote>'; }
      }); flush();
    } else h = BKBJ_MD.html(d.md);
    const miss = d.missing.length ? `<div class="notice" style="margin:0 0 12px;display:block"><b>有 ${d.missing.length} 条没写进去</b>${d.missing.map(i => '<div>· ' + BKBJ_MD.inline((d.clips[i].edited || d.clips[i].md).slice(0, 120)) + '</div>').join('')}<button class="link" id="app">原样补到末尾</button></div>` : '';
    $('#drafts').innerHTML = `<div class="bar"><button class="ghost" id="back">‹ 全部稿子</button><span style="flex:1"></span><button class="ghost" id="ded">改</button><button class="ghost" id="ddel">删除</button></div>
      <div class="scroll">${miss}${d.segs && d.segs.some(s => s.t === 'ai') ? '<p class="hint">灰底的句子是整理时加的，其余都是你勾的原话。</p>' : ''}<article class="md draft">${h}</article></div>
      <div class="bar foot"><button class="btn" id="dcopy">复制</button><button class="btn main" id="dsave">${S.st.in_vault ? '存进 Obsidian' : '存成文件'}</button></div>`;
    $('#back').onclick = run(() => { S.draft = null; return loadDrafts(); });
    $('#dcopy').onclick = run(async () => { await copy(d.md); toast('已复制，可以直接粘到飞书或文档里'); });
    $('#dsave').onclick = run(async () => saved(await rpc('export', { draft: id })));
    $('#ddel').onclick = run(async () => { await rpc('draft_del', { id }); S.draft = null; await loadDrafts(); toast('已删除这份稿子，摘录还在', '放回去', run(async () => { await rpc('draft_del', { id, undo: true }); await loadDrafts(); })); });
    if ($('#app')) $('#app').onclick = run(async () => { await rpc('draft_append', { id }); await openDraft(id); });
    $('#drafts').querySelectorAll('[data-drop]').forEach(b => b.onclick = run(async () => { const y = $('#drafts .scroll').scrollTop; await rpc('draft_drop', { id, i: +b.dataset.drop }); await openDraft(id); $('#drafts .scroll').scrollTop = y; }));
    $('#ded').onclick = () => {
      const s = $('#drafts .scroll'), t = el('<textarea id="edit"></textarea>'); t.value = d.md; s.replaceWith(t); t.focus(); t.setSelectionRange(0, 0); t.scrollTop = 0;
      const b = $('#ded'); b.textContent = '改好了'; b.classList.add('on'); $('#ddel').hidden = true; $('#drafts .foot').hidden = true; $('#back').hidden = true;
      b.onclick = run(async () => { if (t.value !== d.md) await rpc('draft_save', { id, md: t.value }); await openDraft(id); });
    };
  }

  // ── 设置 ──
  async function openSettings() {
    S.st = await rpc('status', {}); const s = S.st.settings, ax = mac ? (aide() ? await native('axStatus') : { trusted: false }) : null;
    sheet('设置', `<fieldset><legend>存到哪个文件夹</legend><div style="display:flex;gap:8px"><input type="text" id="fo" value="${esc(s.folder)}">${mac ? '<button class="btn" id="fp">选…</button>' : ''}</div><p class="hint" style="margin:4px 0 0">${S.st.in_vault ? '在你的 Obsidian 库里，存完就能在 Obsidian 看到。' : '这个文件夹不在 Obsidian 库里。'}同名的另存一份，不覆盖。</p></fieldset>
      ${mac && !plug && host === 'chatgpt' ? `<fieldset><legend>打开方式</legend><label class="opt"><input type="checkbox" id="ao" ${s.auto_open ? 'checked' : ''}><span>打开 ChatGPT 侧边栏时，自动显示随心记<small>随心记没开着时，新开的空白标签页会换成它。已经开着，新标签页就不动，留给你看别的。</small></span></label></fieldset>` : ''}
      <fieldset><legend>看对话时</legend><label class="opt"><input type="checkbox" id="sp" ${s.show_process ? 'checked' : ''}><span>也显示 AI 干活过程中的话<small>Codex 和 Claude Code 边做边说的那些短句，平时收起来。</small></span></label>
      ${mac && aide() ? `<label class="opt"><input type="checkbox" id="wc" ${s.watch_copy ? 'checked' : ''}><span>在 ChatGPT、Claude 里复制时，自动拆好段落<small>只提示，你勾了才算摘录。在别的软件里复制不会管。</small></span></label>` : ''}</fieldset>
      ${mac && aide() ? `<fieldset><legend>读 ChatGPT 普通聊天</legend><p style="margin:0">${ax.trusted ? '权限已打开。' : '还没开“辅助功能”权限。<button class="link" id="sax">去打开</button>'}</p></fieldset>` : ''}
      <p class="hint">你现在有 ${S.st.clips} 条摘录，都存在这台电脑上：${esc(S.st.root)}</p>`);
    const set = p => run(async () => { S.st.settings = await rpc('set', p()); S.st = await rpc('status', {}); });
    $('#fo').onchange = set(() => ({ folder: $('#fo').value })); $('#sp').onchange = run(async () => { await rpc('set', { show_process: $('#sp').checked }); if (S.conv) await refreshConv(true); });
    if ($('#ao')) $('#ao').onchange = run(() => rpc('set', { auto_open: $('#ao').checked }));
    if (mac) { if ($('#wc')) $('#wc').onchange = run(async () => { await rpc('set', { watch_copy: $('#wc').checked }); await native('watch', { on: $('#wc').checked }); }); $('#fp').onclick = run(async () => { const r = await native('pickFolder'); if (r.path) { await rpc('set', { folder: r.path }); await openSettings(); } }); if ($('#sax')) $('#sax').onclick = askAX; }
  }

  // ── 框架 ──
  function sheet(title, html) { const s = $('#sheet'); s.innerHTML = `<div class="top"><span>${title}</span><button class="ghost">关闭</button></div><div class="scroll" style="padding-top:12px">${html}</div>`; s.hidden = false; s.querySelector('.top button').onclick = closeSheet; }
  function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; }
  function setTab(t, quiet) {
    S.tab = t; document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t)); document.querySelectorAll('main').forEach(m => m.classList.toggle('on', m.id === t));
    if (quiet) return; if (t === 'talk') drawTalk(); if (t === 'clips') run(loadClips)(); if (t === 'drafts') { S.draft = null; run(loadDrafts)(); }
  }
  async function count() { const c = curConv(); const k = c ? Object.keys(await rpc('ticked', { conv: c.id })).length : 0; $('#n').textContent = k || ''; }
  async function refreshConv(force) {
    const near = $('#flow') && $('#flow').scrollHeight - $('#flow').scrollTop - $('#flow').clientHeight < 60;
    const r = await rpc('conv', { id: S.conv.id, title: S.conv.title, limit: Math.max(24, S.msgs.length) }); if (r.id !== S.conv.id) return;
    const grew = r.total !== S.total; S.size = r.size; if (!S.saving) S.ticked = r.ticked;
    if (force || grew) { if (S.start < r.start && !force) { r.msgs = S.msgs.filter(m => m.n < r.start).concat(r.msgs); r.start = S.start; } Object.assign(S, { msgs: r.msgs, start: r.start, total: r.total }); if (S.tab === 'talk') drawFlow(near && !handsOn() && !(S.follow && spot) ? 'end' : 'keep'); } else paint();
  }
  async function webConv() { const c = await chrome.runtime.sendMessage({ active: 1 }); if ((c && c.id) !== (S.web && S.web.id)) { S.web = c || null; return true; } return false; }

  let busy = false, dead = false, beat = 0;
  async function tick() {
    if (busy || document.hidden || S.saving) return; busy = true;
    try {
      const moved = ext && await webConv(); const r = await rpc('rev', { conv: S.tab === 'talk' && S.conv ? S.conv.id : '' });
      if (dead) { dead = false; $('#toast').hidden = true; }
      if (r.copied) await gotCopy(r.copied);
      if (S.follow && S.tab === 'talk' && $('#sheet').hidden && !(inside && String(getSelection()).trim()) && (++beat % 2 === 0 || S.fast)) await follow().catch(() => { });      // 读不到就等下一次，不弹提示
      if (r.size !== undefined && S.conv && r.size !== S.size) await refreshConv();
      if (r.rev !== S.rev || moved) { S.rev = r.rev; await count(); if (S.tab === 'clips') await loadClips(); if (S.tab === 'talk' && S.conv) { const t = await rpc('ticked', { conv: S.conv.id }); if (!S.saving) { S.ticked = t; paint(); } } await loadDrafts(); }
      else if (S.jobs.some(j => j.status === 'run')) await loadDrafts();
    } catch (e) { if (!dead) { dead = true; fail(e); } } finally { busy = false; }
  }

  // 在 ChatGPT、Claude 里复制了一段
  async function gotCopy(seq) {
    if (seq <= (store.get('copied') || 0)) return; store.set('copied', seq); if (Date.now() / 1000 - seq > 90) return;
    const d = await rpc('copied'), r = await ingest(d.text, d.html, d.app); if (!r.count) return;
    S.copied = Object.assign(r, { app: d.app }); drawCopied();
    if (S.tab !== 'talk') toast(`刚从 ${APP[d.app]} 复制了 ${r.count} 段`, '打开来勾', run(() => { S.copied = null; S.follow = false; return openConv({ id: r.id }); }));
  }
  async function ingest(text, html, app) {
    let blocks; const md = /^\s{0,3}(#{1,6}\s|[-*]\s|\d+[.)]\s|```|\|)|\*\*[^*]+\*\*/m.test(text || '');
    if (html && !md) blocks = BKBJ_DOM.toBlocks(new DOMParser().parseFromString(html, 'text/html').body).map(({ kind, level, md }) => ({ kind, level, md }));
    return rpc('ingest_copy', { text: text || '', blocks: blocks && blocks.length ? blocks : null, app });
  }
  document.addEventListener('paste', e => {
    if (e.target.closest && e.target.closest('input,textarea')) return; const d = e.clipboardData; if (!d || !(d.getData('text/plain') || '').trim()) return; e.preventDefault();
    run(async () => { const r = await ingest(d.getData('text/plain'), d.getData('text/html'), S.front || 'chatgpt'); if (r.id) await openConv({ id: r.id }); })();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.follow && S.tab === 'talk') { beat = 1; tick(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

  document.querySelector('nav').onclick = e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); };
  $('#gear').onclick = run(openSettings);
  run(async () => {
    setTab(S.tab, true); if (S.tab === 'talk') drawTalk();
    S.st = await rpc('status', {}); if (mac && aide()) native('watch', { on: S.st.settings.watch_copy }).catch(() => { });
    if (mac && host === 'chatgpt' && aide()) { S.ax = (await native('axStatus')).trusted; if (!S.ax) { waitAX(); if (!plug && !store.get('axsaw')) { store.set('axsaw', true); askAX(); } } }      // 第一次打开就把开权限的步骤摆出来
    if (ext) { await webConv(); if (!S.web) S.scope = 'all'; }
    if (ext && can) { S.follow = store.get('follow') !== false; if (await chrome.runtime.sendMessage({ start: 1 }).catch(() => '') === 'clips') setTab('clips', true); else { S.wait = Date.now(); drawTalk(); await hook(); } }      // 从网页右下角“已摘 N 段”点进来的，先给看摘录
    if (q.has('no')) toast(q.get('no') === 'app' ? '没找到能用的 ChatGPT 桌面版，先在浏览器里打开。' : 'ChatGPT 右边没能打开，先在浏览器里用，功能一样。', '知道了', () => { }, 20000);
    if (mac) {
      const want = ['cc', 'codex', 'wb'].filter(k => q.get(k)).map(k => k + ':' + q.get(k))[0] || '';     // 从 Claude Code 或 Codex 里打开时，直接对准那个对话
      S.follow = !want && store.get('follow') !== false; const last = store.get('conv');
      try { if (want) await openConv({ id: want }); else if (S.follow) await follow(); else if (last) await openConv(last); } catch (e) { S.conv = null; drawTalk(); if (want) fail(e); }
    }
    if (S.tab === 'clips') await loadClips(); await count(); S.rev = (await rpc('rev', {})).rev; setInterval(tick, 1500); tick(); if (mac && host === 'chatgpt') chase(); rpc('engines').catch(() => { });
  })();
})();
