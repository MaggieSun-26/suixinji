// 把 Markdown 显示成排好版的样子。先转义再处理，摘录里的内容不会被当成网页代码执行。
(function (g) {
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function inline(s) {
    const code = [];
    s = esc(s).replace(/`([^`\n]+)`/g, (_, c) => '\u0002' + (code.push('<code>' + c + '</code>') - 1) + '\u0002');
    s = s.replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
      .replace(/\[([^\]\n]+)\]\((?:&lt;.*?&gt;|[^)\n]*)\)/g, '$1')
      .replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>').replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    return s.replace(/\u0002(\d+)\u0002/g, (_, i) => code[i]).replace(/\n/g, '<br>');
  }
  const LI = /^(\s*)([-*+•]|\d{1,3}[.)、])\s+(.*)$/;
  function html(md) {
    const L = md.split('\n'), out = []; let i = 0;
    const list = base => {
      const ol = /\d/.test(L[i].match(LI)[2]); let h = ol ? '<ol start="' + parseInt(L[i].match(LI)[2]) + '">' : '<ul>';
      while (i < L.length) {
        const m = L[i].match(LI); if (!m || m[1].length < base) break;
        if (m[1].length > base + 1) { h = h.replace(/<\/li>$/, '') + list(m[1].length) + '</li>'; continue; }
        if (/\d/.test(m[2]) !== ol) break;
        let t = m[3]; i++;
        while (i < L.length && L[i].trim() && !LI.test(L[i]) && /^\s/.test(L[i])) t += '\n' + L[i++].trim();
        h += '<li' + (ol ? ' value="' + parseInt(m[2]) + '"' : '') + '>' + inline(t) + '</li>';
      }
      return h + (ol ? '</ol>' : '</ul>');
    };
    while (i < L.length) {
      const l = L[i]; let m;
      if (!l.trim()) { i++; continue; }
      if (/^\s*```/.test(l)) { const b = []; i++; while (i < L.length && !/^\s*```/.test(L[i])) b.push(L[i++]); i++; out.push('<pre><code>' + esc(b.join('\n')) + '</code></pre>'); continue; }
      if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { out.push('<h' + m[1].length + '>' + inline(m[2]) + '</h' + m[1].length + '>'); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (l.includes('|') && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] || '')) {
        const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
        let t = '<table><thead><tr>' + cells(l).map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>'; i += 2;
        while (i < L.length && L[i].includes('|')) t += '<tr>' + cells(L[i++]).map(c => '<td>' + c + '</td>').join('') + '</tr>';
        out.push(t + '</tbody></table>'); continue;
      }
      if (/^\s*>/.test(l)) { const b = []; while (i < L.length && /^\s*>/.test(L[i])) b.push(L[i++].replace(/^\s*>\s?/, '')); out.push('<blockquote>' + inline(b.join('\n')) + '</blockquote>'); continue; }
      if ((m = l.match(LI))) { out.push(list(m[1].length)); continue; }
      const b = [l]; i++; while (i < L.length && L[i].trim() && !LI.test(L[i]) && !/^\s*(#{1,6}\s|>|```)/.test(L[i])) b.push(L[i++]);
      out.push('<p>' + inline(b.join('\n')) + '</p>');
    }
    return out.join('');
  }
  g.BKBJ_MD = { html, inline, esc };
})(globalThis);
