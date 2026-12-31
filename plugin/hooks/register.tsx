import type { Register } from 'claude-code'

const PANEL = 'http://localhost:7777/'
const SERVER = 'plugin:suixinji:suixinji'
const NOT_RUNNING = '随心记没能启动。请重新运行一次安装命令。'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'ji', description: '随心记：在侧边栏打开这个对话，边看边勾' })
    return next(e)
  })

  // /ji：在侧边栏打开面板，直接对准这个对话。不经过模型，不耗用量。
  on('command.run', { command: 'ji' }, async $ => {
    const url = `${PANEL}?cc=${await $.session.id()}`
    const up = () => $.http.fetch(PANEL, { timeoutMs: 3000 }).then(r => r.ok, () => false)
    if (!(await up())) {
      // 没装后台助手也行：插件自己的服务会临时开一个
      await $.mcp.call(SERVER, 'open_panel').catch(() => undefined)
      if (!(await up())) return { text: NOT_RUNNING }
    }
    const opened = await $.mcp.call('Claude_Browser', 'preview_start', { url }).then(r => !r.isError, () => false)
    return { text: opened ? '已在侧边栏打开。勾你想留的段落，会自动存下。' : `点这里打开：${url}` }
  })

  // 选中一段文字，右键就能摘
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    const text = e.props.selection?.text
    if (text === undefined || text.trim() === '') return next(e)
    const { Button } = $.ui.resolve(e)
    const keep = async () => {
      const body = JSON.stringify({ m: 'add_text', p: { conv: `cc:${await $.session.id()}`, text } })
      const said = await $.http
        .fetch(PANEL, { method: 'POST', headers: { 'X-Bkbj': '1', 'Content-Type': 'application/json' }, body, timeoutMs: 15000 })
        .then(r => JSON.parse(r.text) as { ok?: { count: number }; err?: string }, () => ({ ok: undefined, err: NOT_RUNNING }))
      await $.ui.toast(said.ok ? `已摘下 ${said.ok.count} 段` : `没摘上：${said.err}`)
    }
    return <Button key="keep" onPress={keep}>摘到随心记</Button>
  })
}
