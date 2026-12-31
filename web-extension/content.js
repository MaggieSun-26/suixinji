// 在 ChatGPT 和 Claude 网页的每段话前面放一个勾选框。
// 勾选框放在单独一层里，不改动网页自己的内容。
(() => {
  'use strict';
  document.dispatchEvent(new Event('bkbj-bye')); window.dispatchEvent(new Event('focus')); document.querySelectorAll('bkbj-rail,bkbj-tip').forEach(e => e.remove()); document.addEventListener('bkbj-bye', () => bye(), { once: true });      // 插件更新后重新进来：先请旧的那份收拾干净
  const life = new AbortController(), alive = { signal: life.signal };
  const site = location.hostname === 'claude.ai' ? 'claude' : 'chatgpt';
  const SEL = {
    chatgpt: { ai: '[data-message-author-role="assistant"]', user: '[data-message-author-role="user"]' },
    claude: { ai: '.font-claude-response,.font-claude-message,[data-testid="assistant-message"]', user: '[data-testid="user-message"]' }
  }[site];
  const OFF = 'nav,aside,header,footer,form,dialog,[role=dialog],[role=navigation],[contenteditable=true],button,bkbj-rail';
  const { toBlocks, keyOf, BLOCK } = BKBJ_DOM;
  let ticked = {}, conv = '', rails = new Map(), last = null, stopped = false, gen = 0, saving = 0;

  const convId = () => { const m = location.pathname.match(/\/(?:c|chat|share|session)\/([\w-]{8,})/) || location.pathname.match(/\/code\/([\w-]{8,})/); return 'web:' + site + ':' + (m ? m[1] : 'new'); };
  const info = () => ({ id: convId(), source: site, channel: 'web', title: document.title.replace(/\s*[-–|]\s*(ChatGPT|Claude)\s*$/i, '').trim() || '未命名对话', url: location.origin + location.pathname });

  async function rpc(m, p) {
    let r; try { r = await chrome.runtime.sendMessage({ rpc: m, p }); } catch (e) { stop(); throw new Error('插件刚更新过，请刷新这个网页。'); }
    if (!r || r.err) throw new Error((r && r.err) || '没有连上本机程序。'); return r.ok;
  }
  function stop() { stopped = true; mo.disconnect(); bar(); }
  function bye() {
    stopped = true; mo.disconnect(); life.abort(); lines.forEach(p => p.disconnect()); lines.clear(); rails.forEach(R => { R.ro.disconnect(); R.host.remove(); }); rails.clear(); tip.remove(); css.remove();
    for (const a of ['data-bkbj-on', 'data-bkbj-root', 'data-bkbj-flash']) document.querySelectorAll('[' + a + ']').forEach(e => e.removeAttribute(a));
  }

  // ── 样式 ──
  const css = document.createElement('style');
  css.textContent = '[data-bkbj-root]{position:relative}[data-bkbj-on]{background:rgba(255,223,99,.36)!important;border-radius:4px;box-shadow:0 0 0 3px rgba(255,223,99,.36)}@media(prefers-color-scheme:dark){[data-bkbj-on]{background:rgba(232,197,71,.2)!important;box-shadow:0 0 0 3px rgba(232,197,71,.2)}}[data-bkbj-flash]{outline:3px solid #ffd21f;outline-offset:5px;border-radius:4px}';
  document.head.append(css);
  const RAILCSS = `:host{all:initial;position:absolute;left:0;top:0;width:0;height:0;overflow:visible;z-index:3;font:12px/1 -apple-system,"PingFang SC",sans-serif}
    button{all:unset;box-sizing:border-box;cursor:pointer}
    .t{position:absolute;width:24px;height:24px;display:grid;place-items:center;color:#7b8791}
    .t::before{content:"";box-sizing:border-box;width:15px;height:15px;border:1.5px solid currentColor;border-radius:4px;opacity:.5;transition:opacity .1s}
    .t:hover::before,.t:focus-visible::before{opacity:1}.t:focus-visible{outline:2px solid #ffd21f;border-radius:6px}
    .t.on::before{opacity:1;background:#ffd84a;border-color:#ffd84a}
    .t.on::after{content:"";position:absolute;width:4px;height:8px;border:solid #17202a;border-width:0 2px 2px 0;transform:translateY(-1px) rotate(45deg)}
    .m{position:absolute;display:flex;background:#17202a;color:#fff;border-radius:6px;white-space:nowrap;z-index:2}.m[hidden]{display:none}.m button{padding:7px 10px}.m button:hover{text-decoration:underline;text-underline-offset:3px}`;

  // ── 找出每条消息和里面的段落 ──
  function roots() {
    const out = [];
    for (const role of ['user', 'ai']) document.querySelectorAll(SEL[role]).forEach(e => { if (!e.closest(OFF) && !(e.parentElement && e.parentElement.closest(SEL.ai + ',' + SEL.user))) out.push([e, role]); });
    if (!out.some(x => x[1] === 'ai')) {      // 网页改版、认不出消息外框时：直接按段落找，勾选框照样有
      const main = document.querySelector('main') || document.body, seen = new Set(out.map(x => x[0]));
      const bs = [...main.querySelectorAll(BLOCK)].filter(b => !b.closest(OFF) && !out.some(x => x[0].contains(b)) && b.textContent.trim().length > 1);
      for (const b of bs) { let r = b.closest('ul,ol,table,blockquote') || b; while (r.parentElement && r.parentElement.closest('ul,ol,table,blockquote')) r = r.parentElement.closest('ul,ol,table,blockquote'); r = r.parentElement; if (r && !seen.has(r) && ![...seen].some(s => s.contains(r))) { seen.add(r); out.push([r, 'ai']); } }
    }
    return out.sort((a, b) => a[0].compareDocumentPosition(b[0]) & 4 ? -1 : 1);
  }

  function make(root, role) {
    const host = document.createElement('bkbj-rail'), sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = '<style>' + RAILCSS + '</style><div class="m" hidden></div>';
    if (getComputedStyle(root).position === 'static') root.dataset.bkbjRoot = '';
    root.append(host);
    const R = { root, role, host, sh, blocks: [], sig: '', menu: sh.querySelector('.m') };
    const ro = new ResizeObserver(() => place(R)); ro.observe(root); R.ro = ro;
    host.addEventListener('mouseleave', () => R.menu.hidden = true);
    return R;
  }
  const sigOf = r => { let n = 0; const w = r.textContent; return w.length + ':' + r.querySelectorAll(BLOCK).length + ':' + w.slice(-24) + n; };

  function build(R, idx) {
    const old = R.blocks; R.idx = idx;
    R.blocks = toBlocks(R.root).filter(b => b.el.isConnected);
    // 勾的时候这段还没吐完字：现在长了，把已摘的那条补全
    old.forEach(o => { if (!ticked[o.key]) return; const n = R.blocks.find(b => b.el === o.el); if (n && n.key !== o.key && !R.blocks.some(b => b.key === o.key)) { ticked[n.key] = ticked[o.key]; delete ticked[o.key]; grow(o.key, n); } });
    R.sh.querySelectorAll('.t').forEach(b => b.remove());
    R.blocks.forEach((b, i) => {
      const t = b.btn = document.createElement('button'); t.className = 't'; t.setAttribute('role', 'checkbox'); t.title = '摘录这一段（按住 Shift 可连着勾）';
      t.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); click(R, i, e.shiftKey); });
      t.addEventListener('mouseenter', () => { clearTimeout(R.mt); R.mt = setTimeout(() => menu(R, i), 350); }); t.addEventListener('mouseleave', () => clearTimeout(R.mt));
      R.sh.append(t);
    });
    place(R); paint(R); cut();
  }
  const pend = new Map();
  function grow(oldKey, n) {        // 等它停下来再写一次，不跟着每个字写
    const first = pend.get(n.el) || { old: oldKey }; clearTimeout(first.t); pend.set(n.el, first);
    first.t = setTimeout(() => { pend.delete(n.el); rpc('regrow', { conv: convId(), old: first.old, block: { key: n.key, md: n.md } }).catch(() => { }); }, 900);
  }

  function place(R) {
    if (!R.root.isConnected || !R.blocks.length) return;
    const o = R.host.getBoundingClientRect(), xs = R.blocks.map(b => b.el.getBoundingClientRect());
    const min = Math.min(...xs.filter(r => r.width).map(r => r.left)); if (!isFinite(min)) return;
    const li = R.blocks.some(b => b.kind === 'li' && b.el.getBoundingClientRect().left - min < 8) ? 18 : 0;
    const x = Math.max(min - 30 - li, -4);
    R.blocks.forEach((b, i) => {
      const r = xs[i]; if (!r.width) { b.btn.style.display = 'none'; return; }
      const cs = getComputedStyle(b.el), lh = Math.min(parseFloat(cs.lineHeight) || 24, r.height || 24), pt = parseFloat(cs.paddingTop) || 0;
      b.btn.style.display = ''; b.btn.style.left = x - o.left + 'px'; b.btn.style.top = r.top - o.top + pt + (lh - 24) / 2 + 'px';
    });
  }
  function paint(R) { R.blocks.forEach(b => { const on = !!ticked[b.key]; b.btn.classList.toggle('on', on); b.btn.setAttribute('aria-checked', on); b.btn.setAttribute('aria-label', '摘录：' + b.md.slice(0, 30)); on ? b.el.setAttribute('data-bkbj-on', '') : b.el.removeAttribute('data-bkbj-on'); }); }
  const paintAll = () => { rails.forEach(paint); bar(); };

  // 勾了以后的下一步：右下角一直有个入口，点开就是面板
  let panelOn = false;
  const composer = () => { const l = [...document.querySelectorAll('form,[data-testid="chat-input"],fieldset')].map(e => e.getBoundingClientRect()).filter(r => r.height && r.top > innerHeight * .3 && r.top < innerHeight - 20); return l.length ? Math.min(...l.map(r => r.top)) : 0; };
  function bar() {
    const n = Object.keys(ticked).length; goB.hidden = !n || panelOn || stopped; if (goB.hidden) return;
    goB.querySelector('span').textContent = `已摘 ${n} 段`; const top = composer(); goB.style.bottom = (top ? innerHeight - top + 12 : 90) + 'px';
  }
  // 滚到输入框后面的段落看不见，它们的勾选框也跟着藏起来
  let cq = 0;
  function cut() {
    cq = 0; const top = composer(); if (!top || stopped) return;
    rails.forEach(R => { const r = R.root.getBoundingClientRect(); if (r.bottom < top - 40 && !R.cut || r.top > innerHeight + 400) return; R.cut = r.bottom >= top - 40; const o = R.host.getBoundingClientRect().top; R.blocks.forEach(b => { b.btn.style.visibility = o + parseFloat(b.btn.style.top) > top - 14 ? 'hidden' : ''; }); });
  }
  addEventListener('scroll', () => { if (!cq) cq = requestAnimationFrame(cut); if (!bq && lines.size) bq = requestAnimationFrame(beam); }, { capture: true, passive: true, signal: life.signal });

  function menu(R, i) {
    const b = R.blocks[i], m = R.menu; m.innerHTML = '';
    const add = (n, l) => { const x = document.createElement('button'); x.textContent = n; x.onclick = e => { e.stopPropagation(); m.hidden = true; set(R, l, !l.every(k => ticked[k.key])); }; m.append(x); };
    if (b.kind === 'h') { const l = [b]; for (let k = i + 1; k < R.blocks.length; k++) { const c = R.blocks[k]; if (c.kind === 'h' && c.level <= b.level) break; l.push(c); } add('勾整节', l); }
    if (R.blocks.length > 1) add('整条都勾', R.blocks);
    if (!m.children.length) return;
    m.hidden = false; m.style.left = b.btn.style.left; m.style.top = parseFloat(b.btn.style.top) - 28 + 'px';
  }
  function click(R, i, shift) {
    const b = R.blocks[i], on = !ticked[b.key]; let l = [[R, b]];
    if (shift && last) {
      const all = [...rails.values()].sort((p, q) => p.idx - q.idx).flatMap(r => r.blocks.map(x => [r, x])), p = all.findIndex(x => x[1].key === last), q = all.findIndex(x => x[1] === b);
      if (p >= 0) l = all.slice(Math.min(p, q), Math.max(p, q) + 1);
    }
    last = b.key; const by = new Map(); l.forEach(([r, x]) => by.set(r, (by.get(r) || []).concat(x))); by.forEach((x, r) => set(r, x, on));
  }
  async function set(R, list, on) {
    gen++; saving++; const was = list.map(b => ticked[b.key]); list.forEach(b => { if (on) ticked[b.key] = ticked[b.key] || 1; else delete ticked[b.key]; }); paintAll();   // 先变色，再存
    try {
      if (on) await rpc('add', { conv: info(), blocks: list.map(b => ({ key: b.key, kind: b.kind, level: b.level, md: b.md, role: R.role, pos: R.idx * 1000 + R.blocks.indexOf(b) })) });
      else await rpc('remove', { conv: convId(), keys: list.map(b => b.key) });
    } catch (e) { list.forEach((b, i) => { if (was[i]) ticked[b.key] = was[i]; else delete ticked[b.key]; }); paintAll(); say('没存上。' + e.message); }
    finally { gen++; if (!--saving) sync(); lines.forEach(p => p.postMessage({ ticked: 1 })); }
  }

  // ── 选中半句只摘半句，以及提示 ──
  const tip = document.createElement('bkbj-tip'), ts = tip.attachShadow({ mode: 'open' });
  ts.innerHTML = '<style>:host{all:initial}button,div{all:unset;position:fixed;z-index:2147483000;background:#17202a;color:#fff;border-radius:7px;font:13px/1.5 -apple-system,"PingFang SC",sans-serif;padding:6px 12px;box-sizing:border-box}button{cursor:pointer}div{left:50%;bottom:110px;transform:translateX(-50%);max-width:420px}.go{right:16px;bottom:90px;padding:9px 14px;box-shadow:0 2px 10px rgba(0,0,0,.18)}.go b{font-weight:600;color:#ffd84a;margin-left:10px}.go:hover b{text-decoration:underline;text-underline-offset:3px}.go:focus-visible{outline:2px solid #ffd21f;outline-offset:2px}[hidden]{display:none}</style><button hidden>只摘选中的</button><button class="go" hidden><span></span><b>写想法、整理</b></button><div role="status" hidden></div>';
  document.documentElement.append(tip); const pickB = ts.querySelector('button'), sayB = ts.querySelector('div'), goB = ts.querySelector('.go'); let st;
  goB.addEventListener('click', () => { chrome.runtime.sendMessage({ open: 1 }).catch(() => say('插件刚更新过，请刷新这个网页。')); });
  function say(t) { sayB.style.bottom = goB.hidden ? '110px' : parseFloat(goB.style.bottom) + 52 + 'px'; sayB.textContent = t; sayB.hidden = false; clearTimeout(st); st = setTimeout(() => sayB.hidden = true, 6000); }
  document.addEventListener('mouseup', e => { if (stopped || e.composedPath().includes(tip)) return; setTimeout(() => {
    const s = getSelection(), t = String(s).trim(); pickB.hidden = true; if (t.length < 2 || !s.rangeCount) return;
    const n = s.getRangeAt(0).startContainer, p = n.nodeType === 1 ? n : n.parentElement, R = [...rails.values()].find(r => r.root.contains(p)); if (!R || p.closest(OFF)) return;
    const box = s.getRangeAt(0).getBoundingClientRect(); pickB.hidden = false; pickB.style.left = Math.max(8, Math.min(box.left, innerWidth - 120)) + 'px'; pickB.style.top = Math.min(box.bottom + 34, innerHeight - 44) + 'px';
    pickB.onclick = async () => {
      pickB.hidden = true; const i = R.blocks.findIndex(b => b.el.contains(p)), md = t.replace(/\n{2,}/g, '\n');
      try { await rpc('add', { conv: info(), blocks: [{ key: keyOf(md), kind: 'p', level: 0, md, role: R.role, pos: R.idx * 1000 + Math.max(i, 0) + .5 }] }); s.removeAllRanges(); say('已摘下选中的这段'); sync(); } catch (e) { say('没存上。' + e.message); }
    };
  }, 0); }, alive);
  document.addEventListener('mousedown', e => { if (!e.composedPath().includes(tip)) pickB.hidden = true; }, alive);

  // ── 侧边栏跟着网页走 ──
  // 侧边栏开着“跟着左边”时才有线连着；没有线，下面这些都不做
  const lines = new Set(); let bq = 0, spot = '', swap = null, giving = false, more = false, scroller = null;
  const order = () => [...rails.values()].sort((a, b) => a.idx - b.idx);
  // 看得见的正文从哪里开始：滚动区的上沿，再让开贴在顶上的标题栏
  function edge() {
    if (!scroller || !scroller.isConnected) { const r = order()[0]; scroller = r && r.root.parentElement; while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight + 4)) scroller = scroller.parentElement; }
    let y = scroller ? Math.max(0, scroller.getBoundingClientRect().top) : 0;
    for (const h of document.querySelectorAll('header,[class*="sticky"][class*="top-0"]')) { const r = h.getBoundingClientRect(); if (r.height && r.height < 120 && r.width > innerWidth * .3 && r.top <= y + 4 && r.bottom > y) { y = r.bottom; break; } }
    return y;
  }
  // 画面最上面是哪一段，离上沿多远。很高的表格要认到行
  function top() {
    const y0 = edge(), low = Math.min(innerHeight, composer() || innerHeight); let was = null;
    for (const R of order()) {
      if (!R.blocks.length) continue; const box = R.root.getBoundingClientRect();
      if (box.bottom <= y0 + 2) { was = { key: R.blocks[R.blocks.length - 1].key, dy: 0 }; continue; }
      for (const b of R.blocks) {
        const rows = b.kind === 'table' ? [...b.el.querySelectorAll('tr')] : [];
        for (const [row, e] of rows.length ? rows.entries() : [[null, b.el]]) {
          const r = e.getBoundingClientRect(); if (!r.height) continue;
          if (r.top > y0 + 2) return r.top < low - 4 || !was ? { key: b.key, row, dy: r.top - y0 } : was; was = { key: b.key, row, dy: 0 };
        }
      }
    }
    return was;
  }
  function beam() { bq = 0; if (!lines.size || stopped || swap) return; const p = top(); if (!p) return; const s = [p.key, p.row, Math.round(p.dy)].join(); if (s === spot) return; spot = s; lines.forEach(l => l.postMessage({ at: p })); }
  // 把网页里的内容交给本机摘录库。第一次全交，以后只交变了的那几条和它们的邻居
  async function give() {
    if (giving) { more = true; return; } if (!lines.size || stopped) return; const c = info();
    if (c.id.endsWith(':new')) return lines.forEach(l => l.postMessage({ left: { blank: true } }));
    if (swap) { if (Date.now() - swap.t < 6000 && (!rails.size || [...rails.keys()].some(r => swap.old.has(r)))) { lines.forEach(l => l.postMessage({ left: { wait: true, title: c.title } })); setTimeout(give, 250); return; } swap = null; spot = ''; }
    const l = order().filter(R => R.blocks.length), fresh = l.map((R, i) => R.given === R.sig + c.title ? -1 : i).filter(i => i >= 0); if (!fresh.length) return; giving = true; more = false;
    const part = l.slice(Math.max(0, fresh[0] - 1), fresh[fresh.length - 1] + 2), sigs = part.map(R => R.sig + c.title);
    try {
      const r = await rpc('page', { conv: c, msgs: part.map(R => ({ role: R.role, blocks: R.blocks.map(b => ({ kind: b.kind, level: b.level, md: b.md, key: b.key })) })) });
      if (c.id !== convId()) more = true; else if (r.id) { part.forEach((R, i) => R.given = sigs[i]); const p = top(); lines.forEach(x => x.postMessage({ left: Object.assign(r, { top: p && p.key }) })); spot = ''; beam(); } else setTimeout(give, 400);
    } catch (e) { if (!stopped) setTimeout(give, 1500); } finally { giving = false; }
    if (more) setTimeout(give, 60);
  }
  chrome.runtime.onConnect.addListener(p => {
    if (p.name !== 'follow' || stopped) return; lines.add(p); spot = ''; rails.forEach(R => R.given = ''); p.onDisconnect.addListener(() => lines.delete(p)); p.onMessage.addListener(m => { if (m.again) { rails.forEach(R => R.given = ''); give(); } }); give();
  });

  // ── 跟着网页变化更新 ──
  let again = 0;
  async function sync() {      // 以最后一次点击为准：取回来之前又勾了，这次的结果就作废
    const id = convId(), g = gen; if (saving) return;
    try { const t = await rpc('ticked', { conv: id }); if (id === convId() && g === gen && !saving) { ticked = t; again = 0; paintAll(); } }
    catch (e) { if (!stopped && again < 5) setTimeout(() => { if (!stopped && id === convId()) sync(); }, 600 * ++again); else again = 0; }      // 刚装好、刚更新时本机程序可能还没起来，隔一会儿再取
  }
  function scan() {
    if (stopped) return;
    const id = convId(); if (id !== conv) { const fresh = conv.endsWith(':new'); if (conv && !fresh) { swap = { old: new Set(rails.keys()), t: Date.now() }; scroller = null; } conv = id; if (!fresh) ticked = {}; sync(); }
    const now = roots(), keep = new Set(now.map(x => x[0]));
    rails.forEach((R, r) => { if (!keep.has(r) || !R.host.isConnected) { R.ro.disconnect(); R.host.remove(); rails.delete(r); } });
    now.forEach(([r, role], i) => { let R = rails.get(r); if (!R) { R = make(r, role); rails.set(r, R); } R.idx = i; const s = sigOf(r); if (s !== R.sig) { R.sig = s; build(R, i); } });
    if (goal) seek(); bar(); cut(); if (lines.size) { give(); beam(); }
  }
  let q = 0; const later = () => { if (!q) q = setTimeout(() => { q = 0; scan(); }, 220); };
  const mo = new MutationObserver(ms => { if (ms.some(m => !(m.target.nodeName === 'BKBJ-RAIL') && ![...m.addedNodes].every(n => n.nodeName === 'BKBJ-RAIL') || m.type === 'characterData' || m.removedNodes.length)) later(); });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  addEventListener('resize', () => { rails.forEach(place); bar(); cut(); }, alive); addEventListener('focus', () => stopped || sync(), alive); setInterval(() => { if (!stopped && convId() !== conv) later(); }, 800);

  // 从摘录跳回原文
  let goal = (location.hash.match(/bkbj=([\w]+)/) || [])[1], tries = 0;
  function seek() {
    for (const R of rails.values()) { const b = R.blocks.find(x => x.key === goal); if (b) { goal = null; b.el.scrollIntoView({ block: 'center' }); b.el.setAttribute('data-bkbj-flash', ''); setTimeout(() => b.el.removeAttribute('data-bkbj-flash'), 2200); return; } }
    if (++tries > 20) { goal = null; say('原文里没找到这一段，可能是只摘了半句，或对话已经改过。'); }
  }
  chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (stopped) return; if (m.who) reply(info()); if (m.changed) sync(); if (m.panel !== undefined) { panelOn = m.panel; bar(); }
    if (m.find) { goal = m.find; tries = 0; seek(); const t = setInterval(() => goal ? seek() : clearInterval(t), 300); }
  });
  scan(); chrome.runtime.sendMessage({ panels: 1 }).then(n => { panelOn = n > 0; bar(); }).catch(() => { });
})();
