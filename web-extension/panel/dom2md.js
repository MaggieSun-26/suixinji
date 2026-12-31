// 把网页里的一条回复拆成可以单独勾选的小块。网页插件和面板的“粘贴”共用。
(function (g) {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'BUTTON', 'SVG', 'NAV', 'TEXTAREA', 'INPUT', 'SELECT', 'FORM', 'BKBJ-RAIL', 'BKBJ-TIP', 'NOSCRIPT', 'IFRAME', 'VIDEO', 'AUDIO', 'CANVAS']);
  const BLOCK = 'p,h1,h2,h3,h4,h5,h6,li,pre,table,blockquote';
  const hidden = e => SKIP.has(e.tagName.toUpperCase()) || e.classList.contains('sr-only') || e.classList.contains('katex-html') || e.hidden;

  function plain(md) {
    return md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s*(#{1,6}|>|[-*+•]|\d{1,3}[.)、])\s+/gm, '').replace(/[*_`~|\s]/g, '');
  }
  function keyOf(md) {           // cyrb53
    let a = 0xdeadbeef, b = 0x41c6ce57; const s = plain(md);
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const wrap = (s, m) => { const t = s.trim(); return t ? s.match(/^\s*/)[0] + m + t + m + s.match(/\s*$/)[0] : s; };

  function inline(n, stop) {
    if (n.nodeType === 3) return n.data;
    if (n.nodeType !== 1 || hidden(n)) return '';
    if (n.classList.contains('katex')) { const t = n.querySelector('annotation'); return t ? '$' + t.textContent.trim() + '$' : n.textContent; }
    const tag = n.tagName;
    if (tag === 'BR') return '\n';
    if (tag === 'IMG') return '';
    if (stop && stop(n)) return '';
    const kids = [...n.childNodes].map(c => inline(c, stop)).join('');
    if (tag === 'STRONG' || tag === 'B') return wrap(kids, '**');
    if (tag === 'EM' || tag === 'I') return wrap(kids, '*');
    if (tag === 'DEL' || tag === 'S') return wrap(kids, '~~');
    if (tag === 'CODE') return kids.trim() ? '`' + kids + '`' : '';
    if (tag === 'A' && /^https?:/.test(n.href || '') && kids.trim()) return '[' + kids.trim().replace(/[\[\]\n]/g, ' ') + '](' + n.href + ')';
    return kids;
  }
  const flat = s => s.replace(/[ \t\u00a0]*\n[ \t]*/g, '\n').replace(/[ \t\u00a0]+/g, ' ').trim();
  const soft = s => flat(s.replace(/\n/g, ' '));      // 普通段落里的换行只是源码换行

  function toBlocks(root) {
    const out = [];
    const add = (kind, md, el, level) => { if (plain(md)) out.push({ kind, level: level || 0, md, el, key: keyOf(md) }); };
    const para = (raw, el, pre) => {
      const br = raw.replace(/\u0001/g, '\n'); const md = pre ? flat(br) : flat(br);
      if (/^\*\*[^*\n]{1,60}\*\*[:：]?$/.test(md)) add('h', md, el, 7); else add('p', md, el);
    };
    const text = (el, stop) => {
      const pre = /pre/.test(el.ownerDocument.defaultView ? getComputedStyle(el).whiteSpace : '');
      let s = inline(el, stop);
      if (!pre && !el.querySelector('br')) s = s.replace(/\s*\n\s*/g, ' ');
      return flat(s);
    };
    function table(t) {
      const rows = [...t.rows].map(r => [...r.cells].map(c => soft(inline(c)).replace(/\|/g, '／')));
      const w = Math.max(0, ...rows.map(r => r.length)); if (!w) return '';
      rows.forEach(r => { while (r.length < w) r.push(''); });
      const line = r => '| ' + r.join(' | ') + ' |';
      return [line(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(line)].join('\n');
    }
    function list(l, lv) {
      let n = l.tagName === 'OL' ? (l.start || 1) : 0;
      for (const li of l.children) {
        if (li.tagName !== 'LI') { if (/^(UL|OL)$/.test(li.tagName)) list(li, lv + 1); continue; }
        const own = text(li, e => /^(UL|OL|PRE|TABLE)$/.test(e.tagName));
        add('li', (l.tagName === 'OL' ? n++ + '. ' : '- ') + own.replace(/\n+/g, '\n  '), li, lv);
        li.querySelectorAll('ul,ol,pre,table').forEach(s => {
          const up = s.parentElement.closest('li,pre,table'); if (up !== li) return;
          if (/^(UL|OL)$/.test(s.tagName)) list(s, lv + 1); else walk(s);
        });
      }
    }
    function walk(n) {
      if (n.nodeType !== 1 || hidden(n)) return;
      const t = n.tagName;
      if (/^H[1-6]$/.test(t)) return add('h', '#'.repeat(+t[1]) + ' ' + soft(inline(n)), n, +t[1]);
      if (t === 'P') return para(text(n), n);
      if (t === 'PRE') {
        const c = n.querySelector('code') || n.querySelector('.cm-content') || n, lang = ((c.className || '').match(/language-([\w+-]+)/) || [])[1] || '';
        return add('code', '```' + lang + '\n' + (c.innerText || c.textContent).replace(/\n+$/, '') + '\n```', n);
      }
      if (t === 'TABLE') return add('table', table(n), n);
      if (t === 'BLOCKQUOTE') return add('quote', flat([...n.childNodes].map(c => inline(c)).join('\n')).split('\n').filter(x => x.trim()).map(x => '> ' + x).join('\n'), n);
      if (t === 'UL' || t === 'OL') return list(n, 0);
      if (n.classList.contains('katex-display') || n.classList.contains('katex')) return add('p', '$' + inline(n) + '$', n);
      if (!n.querySelector(BLOCK)) {
        // 用户自己发的话常常是一整块带换行的文字，按空行分开
        return para(text(n), n);
      }
      [...n.childNodes].forEach(walk);
    }
    walk(root);
    return out;
  }
  g.BKBJ_DOM = { toBlocks, keyOf, plain, BLOCK };
})(globalThis);
