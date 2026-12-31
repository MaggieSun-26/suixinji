// 照桌面版的样子排一页，用 Chrome 真实生成的无障碍结构（被忽略的容器不出现），交给 core.py 解析
import { createRequire } from 'module'; import { execFileSync } from 'child_process'; const { chromium } = createRequire(process.env.PW + '/')('playwright-core');
const page = W => `<title>做苹果派的步骤</title><style>body{margin:0;font:14px/1.6 sans-serif}main{width:${W}px;margin-left:300px;padding:0 20px;box-sizing:border-box}.u{display:flex;flex-direction:column;align-items:flex-end;margin:12px 0}.bg-user-message{max-width:77%;padding:8px 16px;background:#eee;border-radius:16px;box-sizing:border-box}.q{padding-left:12px;border-left:3px solid}.chip{margin:6px 0 0 26px;font-size:12px}</style>
<nav>旧对话甲</nav><main><button>做苹果派的步骤</button>
<div class=u><div class="bg-user-message"><div class="whitespace-pre-wrap">短问</div></div></div>
<div class=g><button>已处理 3 分钟</button><div class="MarkdownRoot-x"><p>先说<strong>结论</strong>，全球不只日本。<a href="https://r.com"><span>reportdocs.static...</span></a> <a href="https://i.cn"><span>inkbank.com.cn +1</span></a></p><h2>发现二：对手走得更远</h2><ul><li>已在深圳验证。<ul><li>第二层</li></ul></li><li><p>产品过检测。</p></li></ul><ol><li>甲</li><li>乙</li></ol><blockquote class=q><p>引用的一句</p></blockquote><table><tr><th>国家</th><th>企业</th></tr><tr><td>中国</td><td>汉印科技</td></tr></table><pre><code>a = 1
b = 2</code></pre><p>短句。</p></div><button>复制</button></div>
<div class=u><div class="bg-user-message"><div class="MarkdownRoot-x"><p>这是一条很长的提问，会把气泡撑到最宽，因为它写了很多很多字，还不止一行，要看看会不会被认成回复。再补几句凑够长度，再补几句凑够长度。</p><ul><li>带一条列表</li></ul></div></div></div>
<div class=g><div class="MarkdownRoot-x"><p>第二条回复。</p><p>最后一段。</p></div></div>
<div class=chip><div>也可以包括一些展会新闻或者...</div><div>“包括上市公司公告、交易所问询...”</div></div><textarea placeholder="使用 ChatGPT 工作">没发出去的草稿</textarea></main>`;
const ROLE = { RootWebArea: 'AXWebArea', main: ['AXGroup', 'AXLandmarkMain'], navigation: ['AXGroup', 'AXLandmarkNavigation'], paragraph: 'AXGroup', generic: 'AXGroup', blockquote: 'AXGroup', list: 'AXList', listitem: 'AXGroup', ListMarker: 'AXListMarker', StaticText: 'AXStaticText', heading: 'AXHeading', link: 'AXLink', button: 'AXButton', textbox: 'AXTextArea', strong: ['AXGroup', 'AXStrongStyleGroup'], code: ['AXGroup', 'AXCodeStyleGroup'], table: 'AXTable', row: 'AXRow', cell: 'AXCell', columnheader: 'AXCell', gridcell: 'AXCell' };
const b = await chromium.launch({ channel: 'chrome', headless: true });
for (const W of [760, 420]) {
  const p = await b.newPage(); await p.setContent(page(W)); const c = await p.context().newCDPSession(p); await c.send('Accessibility.enable'); await c.send('DOM.enable'); await c.send('DOM.getDocument', { depth: -1 });
  const { nodes } = await c.send('Accessibility.getFullAXTree'), by = new Map(nodes.map(n => [n.nodeId, n]));
  const box = async n => { try { const { model } = await c.send('DOM.getBoxModel', { backendNodeId: n.backendDOMNodeId }); const q = model.border; return { x: Math.round(q[0]), y: Math.round(q[1]), w: Math.round(q[2] - q[0]) }; } catch { return {}; } };
  async function conv(n) {
    const kids = []; for (const id of n.childIds || []) { const k = by.get(id); if (k && k.role?.value !== 'InlineTextBox') kids.push(...await conv(k)); }
    if (n.ignored || !ROLE[n.role?.value]) return kids; const [r, s] = [].concat(ROLE[n.role.value]); const o = { r, ...await box(n) }; if (s) o.s = s; if (kids.length) o.c = kids;
    if (r === 'AXStaticText' || r === 'AXListMarker') o.v = n.name?.value || ''; else if (r === 'AXHeading') o.v = n.properties.find(x => x.name === 'level')?.value.value; else if (n.name?.value) o.t = n.name.value; return [o];
  }
  const tree = { r: 'AXWindow', t: 'ChatGPT', c: await conv(nodes[0]) };
  const out = JSON.parse(execFileSync('/usr/bin/python3', ['-c', 'import sys,json; sys.path.insert(0,sys.argv[1]); sys.dont_write_bytecode=True; import core; print(json.dumps(core.parse_ax(json.load(sys.stdin))))', process.cwd()], { input: JSON.stringify(tree), env: { ...process.env, BKBJ_HOME: process.env.SP + '/axdb' } }).toString());
  const got = out.map(m => m.role + '：' + m.blocks.map(x => x.md).join(' ¦ ')).join('\n');
  const ok = out.map(m => m.role).join() === 'user,ai,user,ai' && out[1].blocks.length === 11 && out[2].blocks.length === 2 && out[3].blocks.length === 2 && !/草稿|展会|inkbank|reportdocs|旧对话|复制|已处理/.test(got);
  console.log(ok ? '✓' : '✗', `正文栏宽 ${W}`); if (!ok || process.env.V) console.log(got); await p.close();
}
await b.close();
