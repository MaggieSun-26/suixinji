import { expect, test } from 'claude-code/testing'

const page = (text = '') => ({ status: 200, ok: true, headers: {}, text })

test('/ji 在侧边栏打开，并对准当前对话', async ($, on) => {
  const calls: unknown[] = []
  on('session.id', () => ({ value: 'abc-123' }))
  on('http.fetch', () => ({ value: page('<html>') }))
  on('mcp.call', (_, e) => {
    calls.push([e.server, e.tool, e.args])
    return { value: { content: [], isError: false } }
  })
  const r = await $.command.run({ command: 'ji', args: '' })
  expect(calls).toEqual([['Claude_Browser', 'preview_start', { url: 'http://localhost:7777/?cc=abc-123' }]])
  expect(JSON.stringify(r)).toContain('已在侧边栏打开')
})

test('后台没运行，插件自己开一个', async ($, on) => {
  const calls: string[] = []
  on('session.id', () => ({ value: 'abc-123' }))
  on('http.fetch', () => (calls.includes('open_panel') ? { value: page('<html>') } : { deny: 'refused' }))
  on('mcp.call', (_, e) => { calls.push(e.tool); return { value: { content: [], isError: false } } })
  const r = await $.command.run({ command: 'ji', args: '' })
  expect(calls).toEqual(['open_panel', 'preview_start'])
  expect(JSON.stringify(r)).toContain('已在侧边栏打开')
})

test('怎么都起不来时，说清楚怎么办', async ($, on) => {
  on('session.id', () => ({ value: 'abc-123' }))
  on('http.fetch', () => ({ deny: 'refused' }))
  on('mcp.call', () => ({ value: { content: [], isError: true } }))
  const r = await $.command.run({ command: 'ji', args: '' })
  expect(JSON.stringify(r)).toContain('重新运行一次安装命令')
})

test('选中文字右键就能摘', async ($, on) => {
  const sent: string[] = [], said: string[] = []
  on('session.id', () => ({ value: 'abc-123' }))
  on('http.fetch', (_, e) => { sent.push(String(e.init?.body)); return { value: page('{"id":null,"ok":{"count":2}}') } })
  on('ui.toast', (_, e) => { said.push(String(e.text)); return { value: undefined } })
  const ui = await $.ui.mount({ plugin: 'suixinji', surface: 'desktop', component: 'ContextMenu', props: { selection: { text: '甲\n乙' } } })
  await ui.press({ key: 'keep' })
  expect(JSON.parse(sent[0] ?? '{}')).toEqual({ m: 'add_text', p: { conv: 'cc:abc-123', text: '甲\n乙' } })
  expect(said).toEqual(['已摘下 2 段'])
  await ui.unmount()
})
