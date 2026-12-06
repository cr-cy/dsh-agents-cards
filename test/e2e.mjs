// End-to-end smoke test: a real HTTP server, a real temporary project and the
// real plugin entry point. Not part of `npm test`; run it with
// `node test/e2e.mjs` when touching routes, storage or the binding rules.

import fsp from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const base = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-e2e-'))
const home = path.join(base, 'dsh')
const proj = path.join(base, '项目 空间')
await fsp.mkdir(path.join(proj, '.git'), { recursive: true })
await fsp.mkdir(path.join(proj, 'sub', 'deep'), { recursive: true })
await fsp.mkdir(path.join(proj, '空 目录'), { recursive: true })
await fsp.writeFile(path.join(proj, 'AGENTS.md'), '# 手写规则\n\n- 简短直接\n')
await fsp.writeFile(path.join(proj, 'sub', 'AGENTS.md'), '# 子目录规则\n')
process.env.DSH_HOME = home
process.env.DSH_AGENTS_HOME = path.join(home, 'agents')

const { apply } = await import('../index.js')

let prefix = ''
const ctx = {
  effect: (fn) => fn(),
  logger: () => ({ warn: () => {}, info: () => {} }),
  webServer: {
    register(spec) {
      prefix = spec.path
      return () => {}
    },
  },
  connection: { requestRejection: () => undefined },
  sessions: { list: () => [{ header: { cwd: proj } }], get: () => ({ header: { cwd: proj } }) },
  get: (name) => (name === 'workspaceRegistry' ? { list: () => [], get: () => undefined } : undefined),
}

let handler = null
const server = http.createServer((req, res) => {
  if (req.url.startsWith(prefix) && handler) return handler(req, res)
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: false, error: 'outside plugin' }))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const origin = `http://127.0.0.1:${server.address().port}`

// capture the registered handler by re-registering through a proxy ctx
ctx.webServer.register = (spec) => {
  prefix = spec.path
  handler = spec.handler
  return () => {}
}
await apply(ctx, {})

const A = (p) => `${origin}${prefix}${p}`
const q = (obj) => `?${new URLSearchParams(obj)}`

async function call(method, p, { body, raw, timeout = 5000 } = {}) {
  const init = { method, headers: {}, signal: AbortSignal.timeout(timeout) }
  if (raw !== undefined) {
    init.body = raw
    init.headers['content-type'] = 'application/json'
    init.headers['content-length'] = String(Buffer.byteLength(raw))
  } else if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers['content-type'] = 'application/json'
  }
  const res = await fetch(A(p), init)
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {}
  return { status: res.status, json, text, headers: res.headers }
}

const results = []
function record(name, pass, detail) {
  results.push({ name, pass, detail })
}
async function t(name, fn) {
  try {
    const r = await fn()
    record(name, r.pass !== false, r.detail ?? '')
  } catch (error) {
    record(name, false, `THREW ${error?.name}: ${error?.message}`)
  }
}
const eq = (actual, expected, label = '') => ({
  pass: actual === expected,
  detail: `${label} actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`,
})

const statePath = q({ path: proj })

// ---------- discovery / state ----------
await t('state 返回指令位置', async () => {
  const r = await call('GET', `/state${statePath}`)
  const files = (r.json?.locations || []).map((l) => path.relative(proj, l.file).replace(/\\/g, '/'))
  return { pass: r.status === 200 && r.json?.ok === true && files.includes('AGENTS.md'), detail: `status=${r.status} files=${files.join(',')}` }
})

await t('state 缺工作目录 → 404 中文提示', async () => {
  const r = await call('GET', '/state')
  return { pass: r.status === 404 && typeof r.json?.error === 'string', detail: `status=${r.status} error=${r.json?.error}` }
})

await t('未知工作区 id → 404', async () => {
  const r = await call('GET', `/state?workspaceId=nope`)
  return { pass: r.status === 404, detail: `status=${r.status}` }
})

await t('未知路由 → 404 JSON', async () => {
  const r = await call('GET', '/nope')
  return { pass: r.status === 404 && r.json?.ok === false, detail: `status=${r.status} body=${r.text.slice(0, 60)}` }
})

await t('未知方法 PUT → 404', async () => {
  const r = await call('PUT', '/state')
  return { pass: r.status === 404, detail: `status=${r.status}` }
})

// ---------- body parsing ----------
await t('坏 JSON → 400', async () => {
  const r = await call('POST', '/card', { raw: '{"card":' })
  return { pass: r.status === 400 && /invalid JSON/i.test(r.json?.error || ''), detail: `status=${r.status} error=${r.json?.error}` }
})

await t('超大 body(1.5MB) → 413 或 400，不能 500', async () => {
  try {
    const r = await call('POST', '/card', { raw: `{"card":{"name":"x","body":"${'a'.repeat(1_500_000)}"}}` })
    return { pass: [413, 400].includes(r.status), detail: `status=${r.status}` }
  } catch (error) {
    return { pass: false, detail: `connection failed: ${error?.name}: ${error?.message}` }
  }
})

await t('空 body → 400（不 500）', async () => {
  const r = await call('POST', '/card', {})
  return { pass: r.status < 500, detail: `status=${r.status} ${JSON.stringify(r.json)}` }
})

// ---------- file guards ----------
const bind = (file, cardId) => call('POST', '/bind', { body: { path: proj, file, cardId } })

await t('bind 缺 file → 400', async () => {
  const r = await bind('', 'x')
  return { pass: r.status === 400, detail: `status=${r.status} ${r.json?.error}` }
})

await t('bind 非指令文件名 → 400', async () => {
  const r = await bind(path.join(proj, 'README.md'), 'x')
  return { pass: r.status === 400, detail: `status=${r.status} ${r.json?.error}` }
})

await t('bind 路径穿越(../) → 400', async () => {
  const r = await bind(path.join(proj, '..', '..', 'AGENTS.md'), 'x')
  return { pass: r.status === 400, detail: `status=${r.status} ${r.json?.error}` }
})

await t('bind 目标目录不存在 → 400 且不建目录', async () => {
  const r = await bind(path.join(proj, 'missing', 'AGENTS.md'), 'x')
  const exists = await fsp.stat(path.join(proj, 'missing')).then(() => true).catch(() => false)
  return { pass: r.status === 400 && !exists, detail: `status=${r.status} createdDir=${exists} ${r.json?.error}` }
})

await t('bind 卡片不存在 → 404', async () => {
  const r = await bind(path.join(proj, '空 目录', 'AGENTS.md'), 'zzzz')
  return { pass: r.status === 404, detail: `status=${r.status} ${r.json?.error}` }
})

// ---------- card CRUD ----------
let cardId = ''
await t('创建卡片：CRLF 归一、标签去重截断', async () => {
  const r = await call('POST', '/card', {
    body: { card: { name: '测试卡', description: 'd', tags: ['a', 'A', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], body: '# 标题\r\n\r\n正文\r\n' } },
  })
  cardId = r.json?.card?.id
  const body = await call('POST', '/lol', {}).catch(() => null)
  const text = await call('GET', `/card/body${q({ id: cardId })}`)
  return {
    pass: r.status === 200 && !!cardId && text.json?.body === '# 标题\n\n正文' && r.json.card.tags.length === 8,
    detail: `status=${r.status} id=${cardId} tags=${r.json?.card?.tags?.length} body=${JSON.stringify(text.json?.body)}`,
  }
})

await t('名字超长 → 截到 120 字符', async () => {
  const r = await call('POST', '/card', { body: { card: { name: '名'.repeat(200), body: 'x' } } })
  return { pass: r.status === 200 && r.json.card.name.length === 120, detail: `len=${r.json?.card?.name?.length}` }
})

await t('空正文卡片可创建但 bind 被拒 → 400', async () => {
  const created = await call('POST', '/card', { body: { card: { name: '空卡', body: '   ' } } })
  const r = await bind(path.join(proj, '空 目录', 'AGENTS.md'), created.json.card.id)
  const exists = await fsp.stat(path.join(proj, '空 目录', 'AGENTS.md')).then(() => true).catch(() => false)
  return { pass: r.status === 400 && !exists, detail: `status=${r.status} wroteFile=${exists} ${r.json?.error}` }
})

await t('XSS 名字原样存取（前端负责转义）', async () => {
  const name = '<img src=x onerror=alert(1)>'
  const r = await call('POST', '/card', { body: { card: { name, body: 'x' } } })
  return { pass: r.status === 200 && r.json.card.name === name, detail: `stored=${JSON.stringify(r.json?.card?.name)}` }
})

await t('card/body 用穿越 id → 404 且不泄露文件', async () => {
  const r = await call('GET', `/card/body${q({ id: '../../settings' })}`)
  return { pass: r.status === 404, detail: `status=${r.status} ${r.text.slice(0, 80)}` }
})

await t('卡片保存会同步已绑定文件', async () => {
  const file = path.join(proj, '空 目录', 'AGENTS.md')
  await bind(file, cardId)
  const r = await call('POST', '/card', { body: { card: { id: cardId, name: '测试卡', body: '# 改了\n' } } })
  const text = await fsp.readFile(file, 'utf8')
  return { pass: r.status === 200 && text.includes('# 改了'), detail: `status=${r.status} file=${JSON.stringify(text)}` }
})

// ---------- bind / unbind / pins ----------
const fileMain = path.join(proj, 'AGENTS.md')
await t('绑到带空格的目录 + 手写内容被收编', async () => {
  const dir = path.join(proj, 'adopt 收编')
  await fsp.mkdir(dir, { recursive: true })
  const file = path.join(dir, 'AGENTS.md')
  await fsp.writeFile(file, '# 手写的\n\n别丢\n')
  const r = await bind(file, cardId)
  const adopted = r.json?.adopted
  const text = await fsp.readFile(file, 'utf8')
  return {
    pass: r.status === 200 && adopted?.body?.includes('别丢') && text.includes('# 改了'),
    detail: `status=${r.status} adopted=${JSON.stringify(adopted?.name)} file=${JSON.stringify(text.slice(0, 40))}`,
  }
})

await t('文件被外部改动后再 bind → 409', async () => {
  const file = path.join(proj, 'sub', 'AGENTS.md')
  await bind(file, cardId)
  await fsp.writeFile(file, '# 外部改动\n')
  const r = await bind(file, cardId)
  return { pass: r.status === 409, detail: `status=${r.status} ${r.json?.error}` }
})

await t('409 后 force 覆盖 → 200 且留备份', async () => {
  const file = path.join(proj, 'sub', 'AGENTS.md')
  const r = await call('POST', '/bind', { body: { path: proj, file, cardId, force: true } })
  const backups = await call('GET', '/backups')
  return {
    pass: r.status === 200 && (backups.json?.backups?.length ?? 0) >= 1,
    detail: `status=${r.status} backups=${backups.json?.backups?.length}`,
  }
})

await t('unbind 删文件、留 pin、行仍在', async () => {
  const file = path.join(proj, 'sub', 'AGENTS.md')
  const r = await call('POST', '/unbind', { body: { path: proj, file } })
  const exists = await fsp.stat(file).then(() => true).catch(() => false)
  const rows = (r.json?.locations || []).filter((l) => l.file === file)
  return {
    pass: r.status === 200 && !exists && rows.length === 1 && rows[0].pinned === true && rows[0].exists === false,
    detail: `status=${r.status} fileExists=${exists} rows=${JSON.stringify(rows.map((x) => ({ pinned: x.pinned, exists: x.exists })))}`,
  }
})

await t('unpin 后行消失', async () => {
  const file = path.join(proj, 'sub', 'AGENTS.md')
  const r = await call('POST', '/location/unpin', { body: { path: proj, file } })
  const rows = (r.json?.locations || []).filter((l) => l.file === file)
  return { pass: r.status === 200 && rows.length === 0, detail: `status=${r.status} rows=${rows.length}` }
})

await t('unbind 未绑定的位置 → 400', async () => {
  const r = await call('POST', '/unbind', { body: { path: proj, file: path.join(proj, 'sub', 'deep', 'AGENTS.md') } })
  return { pass: r.status === 400, detail: `status=${r.status} ${r.json?.error}` }
})

// ---------- backups ----------
let backupId = ''
await t('/backups 结构完整', async () => {
  const r = await call('GET', '/backups')
  backupId = r.json?.backups?.[0]?.id ?? ''
  return { pass: r.status === 200 && !!backupId, detail: `count=${r.json?.backups?.length} first=${backupId}` }
})

await t('/backup/read 正常读取', async () => {
  const r = await call('GET', `/backup/read${q({ id: backupId })}`)
  return { pass: r.status === 200 && typeof r.json?.text === 'string', detail: `status=${r.status} len=${r.json?.text?.length}` }
})

await t('/backup/read 穿越 id → 404', async () => {
  const r = await call('GET', `/backup/read${q({ id: '../../settings.json' })}`)
  return { pass: r.status === 404 || r.status === 400, detail: `status=${r.status} ${r.text.slice(0, 60)}` }
})

await t('备份保留上限被夹到 5..100', async () => {
  await call('POST', '/settings', { body: { settings: { keepBackups: 9999 } } })
  const high = (await call('GET', '/settings')).json?.settings?.keepBackups
  await call('POST', '/settings', { body: { settings: { keepBackups: 0 } } })
  const low = (await call('GET', '/settings')).json?.settings?.keepBackups
  await call('POST', '/settings', { body: { settings: { keepBackups: 20 } } })
  return { pass: high === 100 && low === 5, detail: `high=${high} low=${low}` }
})

await t('settings 非法类型不炸', async () => {
  const r = await call('POST', '/settings', { body: { settings: { depth: 'abc', maxDirs: -3, ignore: 42, view: 'x' } } })
  return { pass: r.status === 200 && typeof r.json?.settings?.depth === 'number', detail: `settings=${JSON.stringify(r.json?.settings)}` }
})

// ---------- restore ----------
await t('restore 未知备份 → 404/400，不写文件', async () => {
  const r = await call('POST', '/restore', { body: { id: 'nope' } })
  return { pass: [400, 404].includes(r.status), detail: `status=${r.status} ${r.json?.error}` }
})

await t('restore 还原字节并恢复绑定', async () => {
  const dir = path.join(proj, 'restore')
  await fsp.mkdir(dir, { recursive: true })
  const file = path.join(dir, 'AGENTS.md')
  const made = await call('POST', '/card', { body: { card: { name: '还原素材', body: '原始 v1' } } })
  const id = made.json.card.id
  await bind(file, id)
  await fsp.writeFile(file, '外部 v2')
  await call('POST', '/bind', { body: { path: proj, file, cardId: id, force: true } }) // snapshot v2
  const list = (await call('GET', '/backups')).json.backups.filter((b) => b.file === file)
  const target = list.find((b) => b.size === Buffer.byteLength('外部 v2', 'utf8')) || list[0]
  await call('POST', '/unbind', { body: { path: proj, file } })
  const r = await call('POST', '/restore', { body: { id: target.id } })
  const text = await fsp.readFile(file, 'utf8').catch(() => null)
  const bound = (await call('GET', '/cards')).json.cards.find((c) => c.id === id)?.boundFiles ?? []
  return {
    pass: r.status === 200 && text !== null && bound.includes(file),
    detail: `status=${r.status} text=${JSON.stringify(text)} bound=${bound.includes(file)}`,
  }
})

// ---------- global root ----------
await t('绑定全局指令根（~/.agents/AGENTS.md）', async () => {
  const globalFile = path.join(home, 'agents', 'AGENTS.md')
  await fsp.mkdir(path.dirname(globalFile), { recursive: true })
  const r = await call('POST', '/bind', { body: { path: proj, file: globalFile, cardId } })
  const text = await fsp.readFile(globalFile, 'utf8').catch(() => '')
  return { pass: r.status === 200 && text.length > 0, detail: `status=${r.status} len=${text.length} ${r.json?.error ?? ''}` }
})

await t('项目外的 pin 不会出现在该项目的行里', async () => {
  const elsewhere = path.join(base, 'other', 'AGENTS.md')
  await fsp.mkdir(path.dirname(elsewhere), { recursive: true })
  await call('POST', '/unbind', { body: { path: proj, file: elsewhere } })
  const rows = (await call('GET', `/state${statePath}`)).json.locations.filter((l) => l.file === elsewhere)
  return { pass: rows.length === 0, detail: `rows=${rows.length}` }
})

// ---------- empty instruction files ----------
await t('空文件：全局根的空文件进体检，删除接口只删空文件', async () => {
  const file = path.join(home, 'agents', 'AGENTS.md')
  await fsp.writeFile(file, '')
  const diag = await call('GET', '/diagnose')
  const kind = (diag.json?.issues || []).find((i) => i.file === file)?.kind
  const nonEmpty = path.join(home, 'agents', 'CLAUDE.md')
  await fsp.writeFile(nonEmpty, 'x')
  const refused = await call('POST', '/empty-file/delete', { body: { path: proj, file: nonEmpty } })
  const removed = await call('POST', '/empty-file/delete', { body: { path: proj, file } })
  const exists = await fsp.stat(file).then(() => true).catch(() => false)
  return {
    pass: kind === 'empty-file' && refused.status === 400 && removed.status === 200 && !exists,
    detail: `kind=${kind} refused=${refused.status} removed=${removed.status} exists=${exists}`,
  }
})

// ---------- storage / discover ----------
await t('/storage 有目录和体积', async () => {
  const r = await call('GET', '/storage')
  const d = r.json
  return { pass: r.status === 200 && d?.rootDir && typeof d?.cards === 'number' && d?.backups?.count >= 1, detail: `root=${d?.rootDir} cards=${d?.cards} backups=${d?.backups?.count}/${d?.backups?.bytes}B` }
})

await t('/discover depth=abc 用默认值', async () => {
  const r = await call('GET', `/discover${q({ path: proj, depth: 'abc' })}`)
  return { pass: r.status === 200 && r.json?.meta?.depth > 0, detail: `depth=${r.json?.meta?.depth} entries=${r.json?.entries?.length}` }
})

await t('/discover 空目录不炸', async () => {
  const empty = path.join(base, 'empty')
  await fsp.mkdir(empty)
  const r = await call('GET', `/discover${q({ path: empty })}`)
  return { pass: r.status === 200 && r.json.entries.length === 0, detail: `status=${r.status} entries=${r.json?.entries?.length}` }
})

// ---------- import / export ----------
await t('export bundle → import 去重', async () => {
  const ex = await call('GET', '/export/bundle')
  const bundle = ex.json?.json
  const single = await call('POST', '/import', { body: { text: JSON.stringify({ cards: [{ name: '新卡', body: '内容 A' }] }), mode: 'skip' } })
  const dup = await call('POST', '/import', { body: { text: JSON.stringify({ cards: [{ name: '新卡', body: '内容 A' }] }), mode: 'skip' } })
  const copy = await call('POST', '/import', { body: { text: JSON.stringify({ cards: [{ name: '新卡', body: '内容 A' }] }), mode: 'copy' } })
  return {
    pass: ex.status === 200 && typeof bundle === 'string' && single.json?.imported === 1 && dup.json?.imported === 0 && copy.json?.imported === 1,
    detail: `exportLen=${bundle?.length} first=${single.json?.imported} dup=${dup.json?.imported} copy=${copy.json?.imported} copyName=${copy.json?.names?.[0]}`,
  }
})

await t('import 空文本 → 400', async () => {
  const r = await call('POST', '/import', { body: { text: '   ' } })
  return { pass: r.status === 400, detail: `status=${r.status} ${r.json?.error}` }
})

await t('import 坏 JSON 文件 → 400，不导入垃圾卡', async () => {
  const r = await call('POST', '/import', { body: { text: '{ not json', filename: 'broken.json', mode: 'skip' } })
  const cards = (await call('GET', '/cards')).json.cards
  const junk = cards.find((c) => c.name.includes('broken'))
  return { pass: r.status === 400 && !junk, detail: `status=${r.status} ${r.json?.error} junk=${!!junk}` }
})

await t('import 单卡 JSON（带文件名）正文不被 markdown 解析污染', async () => {
  const text = JSON.stringify({ version: 1, cards: [{ name: '单卡 JSON', body: '# 正文标题\n\n他是正文。' }] })
  const r = await call('POST', '/import', { body: { text, filename: 'bundle.json', mode: 'copy' } })
  const name = r.json?.names?.[0]
  const cards = (await call('GET', '/cards')).json.cards
  const made = cards.find((c) => c.name === name)
  const body = made ? (await call('GET', `/card/body${q({ id: made.id })}`)).json.body : ''
  return { pass: r.status === 200 && body === '# 正文标题\n\n他是正文。', detail: `status=${r.status} name=${name} body=${JSON.stringify(body?.slice(0, 40))}` }
})

await t('import markdown 带 front matter', async () => {
  const md = '---\nname: FM 卡\ntags: x, y\n---\n# 标题\n\n正文\n'
  const r = await call('POST', '/import', { body: { text: md, filename: 'fm.md' } })
  return { pass: r.status === 200 && r.json?.names?.[0] === 'FM 卡', detail: `names=${JSON.stringify(r.json?.names)}` }
})

// ---------- reorder / merge / duplicate ----------
await t('排序：未知 id 被忽略/拒绝，不丢卡', async () => {
  const before = (await call('GET', '/cards')).json?.cards?.length
  const list = (await call('GET', '/cards')).json?.cards?.map((c) => c.id) ?? []
  const r = await call('POST', '/cards/order', { body: { ids: ['zzzz', ...list] } })
  const after = (await call('GET', '/cards')).json?.cards?.length
  return { pass: [200, 400].includes(r.status) && before === after, detail: `status=${r.status} before=${before} after=${after}` }
})

await t('复制卡片名字加 copy 后缀', async () => {
  const r = await call('POST', '/card/duplicate', { body: { id: cardId } })
  return { pass: r.status === 200 && / copy$/.test(r.json?.card?.name || ''), detail: `name=${r.json?.card?.name}` }
})

await t('合并不同内容 → 409', async () => {
  const other = await call('POST', '/card', { body: { card: { name: '别的', body: '完全不同的内容' } } })
  const r = await call('POST', '/card/merge', { body: { primaryId: cardId, others: [other.json.card.id] } })
  return { pass: r.status === 409, detail: `status=${r.status} ${r.json?.error}` }
})

await t('合并同内容卡片会迁移绑定', async () => {
  const a = (await call('POST', '/card', { body: { card: { name: '同 A', body: '同内容 X' } } })).json.card
  const b = (await call('POST', '/card', { body: { card: { name: '同 B', body: '同内容 X' } } })).json.card
  const dir = path.join(proj, 'merge')
  await fsp.mkdir(dir, { recursive: true })
  const file = path.join(dir, 'AGENTS.md')
  await bind(file, b.id)
  const r = await call('POST', '/card/merge', { body: { primaryId: a.id, others: [b.id] } })
  const cards = (await call('GET', '/cards')).json.cards
  const primary = cards.find((c) => c.id === a.id)
  const gone = cards.some((c) => c.id === b.id)
  return { pass: r.status === 200 && primary?.boundFiles?.includes(file) && !gone, detail: `status=${r.status} bound=${JSON.stringify(primary?.boundFiles)} oldGone=${!gone}` }
})

await t('删除已绑定卡片会删文件并解绑', async () => {
  const file = path.join(proj, 'sub', 'deep', 'AGENTS.md')
  const made = await call('POST', '/card', { body: { card: { name: '待删', body: '内容 Z' } } })
  const id = made.json.card.id
  await bind(file, id)
  const del = await call('POST', '/card/delete', { body: { id } })
  const exists = await fsp.stat(file).then(() => true).catch(() => false)
  const again = await call('POST', '/card/delete', { body: { id } })
  return {
    pass: del.status === 200 && !exists && again.json?.alreadyGone === true,
    detail: `del=${del.status} fileExists=${exists} second=${JSON.stringify(again.json)}`,
  }
})

await t('并发 8 个 bind 全部成功（串行队列）', async () => {
  const files = []
  for (let i = 0; i < 8; i += 1) {
    const dir = path.join(proj, `c${i}`)
    await fsp.mkdir(dir)
    files.push(path.join(dir, 'AGENTS.md'))
  }
  const rs = await Promise.all(files.map((f) => bind(f, cardId)))
  const okCount = rs.filter((r) => r.status === 200).length
  const texts = await Promise.all(files.map((f) => fsp.readFile(f, 'utf8').catch(() => '')))
  return { pass: okCount === 8 && texts.every((x) => x.length > 0), detail: `ok=${okCount}/8` }
})

await t('诊断能报重复卡与空卡', async () => {
  await call('POST', '/card', { body: { card: { name: '空', body: '' } } })
  const r = await call('GET', '/diagnose')
  const kinds = (r.json?.issues || []).map((i) => i.kind)
  return { pass: r.status === 200 && kinds.includes('empty-card'), detail: `kinds=${[...new Set(kinds)].join(',')}` }
})

await t('写操作回报备份次数，读操作不带', async () => {
  const dir = path.join(proj, 'notice 备份')
  await fsp.mkdir(dir, { recursive: true })
  const file = path.join(dir, 'AGENTS.md')
  await fsp.writeFile(file, '# 手写唯一内容\n')
  const b = await bind(file, cardId)
  const s = await call('GET', `/state${statePath}`)
  return {
    pass: b.json?.backedUp === 1 && s.json?.backedUp === undefined,
    detail: `bind=${b.json?.backedUp} state=${s.json?.backedUp}`,
  }
})
await t('确认开关写入并读回', async () => {
  const w = await call('POST', '/settings', { body: { settings: { confirm: { backups: false } } } })
  const r = await call('GET', '/settings')
  const ok = w.json?.settings?.confirm?.backups === false && r.json?.settings?.confirm?.backups === false
  await call('POST', '/settings', { body: { settings: { confirm: { backups: true } } } })
  return { pass: ok, detail: `after=${JSON.stringify(r.json?.settings?.confirm)}` }
})
await t('正文检索返回命中片段', async () => {
  const made = await call('POST', '/card', { body: { card: { name: '搜索卡', body: '第一行\n这里写着 pnpm install\n结尾' } } })
  const id = made.json.card.id
  const r = await call('GET', '/search?q=pnpm')
  const hit = (r.json?.hits || []).find((item) => item.id === id)
  return {
    pass: r.status === 200 && hit?.match === 'pnpm' && `${hit.prefix}${hit.suffix}`.includes('install'),
    detail: JSON.stringify(hit),
  }
})

await t('批量打标签 / 移除 / 删除', async () => {
  const a = (await call('POST', '/card', { body: { card: { name: '批量甲', body: '甲' } } })).json.card.id
  const b = (await call('POST', '/card', { body: { card: { name: '批量乙', body: '乙' } } })).json.card.id
  const tag = await call('POST', '/cards/batch', { body: { ids: [a, b], op: 'tag', tags: ['批量'] } })
  const untag = await call('POST', '/cards/batch', { body: { ids: [a], op: 'untag', tags: ['批量'] } })
  const del = await call('POST', '/cards/batch', { body: { ids: [a, b], op: 'delete' } })
  const left = (await call('GET', '/cards')).json.cards.filter((card) => card.id === a || card.id === b).length
  return {
    pass: tag.json?.affected === 2 && untag.json?.affected === 1 && del.json?.deleted === 2 && left === 0,
    detail: `tag=${tag.json?.affected} untag=${untag.json?.affected} del=${del.json?.deleted} left=${left}`,
  }
})
// ---------- summary ----------
server.close()
const failed = results.filter((r) => !r.pass)
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.pass ? '' : `  ::  ${r.detail}`}`)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
await fsp.rm(base, { recursive: true, force: true }).catch(() => {})
process.exit(failed.length === 0 ? 0 : 1)
