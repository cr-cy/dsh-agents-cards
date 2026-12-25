import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'

const projectRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-v3-'))
const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-home-'))
process.env.DSH_HOME = home
process.env.DSH_AGENTS_HOME = path.join(home, 'agents')
await fsp.mkdir(path.join(projectRoot, '.git'))
await fsp.writeFile(path.join(projectRoot, 'AGENTS.md'), '# 手写规则\n\n- 简短直接\n')

const { apply } = await import('../index.js')

function mockResponse() {
  const chunks = []
  return {
    statusCode: 200,
    headersSent: false,
    writeHead(status) {
      this.statusCode = status
      this.headersSent = true
    },
    end(body) {
      if (body) chunks.push(Buffer.isBuffer(body) ? body : Buffer.from(String(body)))
      this.body = Buffer.concat(chunks).toString('utf8')
    },
  }
}

function mockRequest(method, url, body) {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body), 'utf8')])
  stream.method = method
  stream.url = url
  return stream
}

const registryEntity = {
  id: 'w-1',
  title: '测试工作区',
  path: projectRoot,
  sessionIds: ['s-1'],
}
const registry = {
  list: () => [registryEntity],
  get: (id) => (id === registryEntity.id ? registryEntity : undefined),
}

const handlers = []
const ctx = {
  effect(fn) {
    return fn()
  },
  logger: () => ({ warn: () => {} }),
  webServer: {
    register(spec) {
      handlers.push(spec)
      return () => {}
    },
  },
  connection: { requestRejection: () => undefined },
  sessions: {
    list: () => [{ header: { cwd: projectRoot } }],
    get: () => ({ header: { cwd: projectRoot } }),
  },
  get: (name) => (name === 'workspaceRegistry' ? registry : undefined),
}

await apply(ctx, {})

async function call(method, url, body) {
  const spec = handlers[0]
  const res = mockResponse()
  await spec.handler(mockRequest(method, url, body), res)
  return { status: res.statusCode, payload: JSON.parse(res.body || '{}') }
}

const AGENTS = path.join(projectRoot, 'AGENTS.md')
const q = encodeURIComponent(projectRoot)

async function makeCard(name, body) {
  const result = await call('POST', '/-/agents-cards/card', { card: { name, body } })
  assert.equal(result.payload.ok, true)
  return result.payload.card
}

test('state lists locations and an empty library', async () => {
  const { status, payload } = await call('GET', `/-/agents-cards/state?path=${q}`)
  assert.equal(status, 200)
  const projectFile = payload.locations.find((entry) => entry.file === AGENTS)
  assert.ok(projectFile)
  assert.equal(projectFile.foreign, true)
})

test('a card is one Markdown file and reads back verbatim', async () => {
  const card = await makeCard('提交规范', '- conventional commits')
  const stored = await fsp.readFile(path.join(home, 'agents-cards', 'library', card.id, 'AGENTS.md'), 'utf8')
  assert.equal(stored.trim(), '- conventional commits')
  const body = await call('GET', `/-/agents-cards/card/body?id=${card.id}`)
  assert.equal(body.payload.body, '- conventional commits')
})

test('binding writes the bare document: no marker, no hash header', async () => {
  const card = await makeCard('项目规范', '# 项目规范\n\n- 一条规则')
  const result = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  assert.equal(result.payload.ok, true)
  assert.ok(result.payload.adopted, 'hand-written content is adopted first')
  assert.equal(result.payload.adopted.body, '# 手写规则\n\n- 简短直接')
  const text = await fsp.readFile(AGENTS, 'utf8')
  assert.equal(text, '# 项目规范\n\n- 一条规则\n')
  assert.equal(text.includes('dsh-agents-cards'), false, 'no plugin marker in the document')
})

test('the binding is recorded in plugin state, not in the file', async () => {
  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  const entry = state.payload.locations.find((item) => item.file === AGENTS)
  assert.ok(entry.cardId)
  assert.equal(entry.diverged, false)
  const bindings = JSON.parse(await fsp.readFile(path.join(home, 'agents-cards', 'bindings.json'), 'utf8'))
  assert.ok(bindings[AGENTS]?.cardId)
  assert.match(bindings[AGENTS].hash, /^sha256:/)
})

test('one file holds one card: binding another card replaces the content', async () => {
  const first = await makeCard('第一张', '第一张正文')
  const second = await makeCard('第二张', '第二张正文')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: first.id })
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: second.id })
  assert.equal(await fsp.readFile(AGENTS, 'utf8'), '第二张正文\n')
  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  assert.ok(state.payload.cards.some((card) => card.id === first.id))
})

test('editing a card updates every bound file', async () => {
  const card = await makeCard('同步卡', '旧正文')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  await call('POST', '/-/agents-cards/card', { card: { id: card.id, name: '同步卡', body: '新正文' } })
  assert.equal(await fsp.readFile(AGENTS, 'utf8'), '新正文\n')
})

test('an externally edited file reports diverged and needs force to overwrite', async () => {
  const card = await makeCard('冲突卡', '正文')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  await fsp.appendFile(AGENTS, '\n外部追加\n')
  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  assert.equal(state.payload.locations.find((entry) => entry.file === AGENTS).diverged, true)
  const blocked = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  assert.equal(blocked.status, 409)
  const forced = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id, force: true })
  assert.equal(forced.payload.ok, true)
  assert.equal(await fsp.readFile(AGENTS, 'utf8'), '正文\n')
  const backups = await call('GET', '/-/agents-cards/backups')
  const kept = backups.payload.backups.filter((entry) => entry.file === AGENTS)
  assert.ok(kept.length >= 1, 'the overwritten bytes are backed up')
  const texts = await Promise.all(
    kept.map(async (entry) => (await call('GET', `/-/agents-cards/backup/read?id=${encodeURIComponent(entry.id)}`)).payload.text),
  )
  assert.ok(texts.some((text) => text.includes('外部追加')), 'the edit survives in the backup')
})

test('saving a diverged file as a card keeps the edited text', async () => {
  const card = await makeCard('原卡', '原文')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  await fsp.writeFile(AGENTS, '# 我改过的\n\n新内容\n')
  const adopted = await call('POST', '/-/agents-cards/adopt', { path: projectRoot, file: AGENTS })
  assert.equal(adopted.payload.ok, true)
  assert.equal(adopted.payload.adopted.body, '# 我改过的\n\n新内容')
  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  assert.equal(state.payload.locations.find((entry) => entry.file === AGENTS).cardId, adopted.payload.adopted.id)
})

test('a legacy header line is healed away on read', async () => {
  const card = await makeCard('旧标记卡', '# 旧标记卡\n\n正文')
  await fsp.writeFile(
    AGENTS,
    `<!-- dsh-agents-cards:card id=${card.id} hash=sha256:${'0'.repeat(64)} -->\n# 旧标记卡\n\n正文\n`,
  )
  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  assert.equal(state.payload.locations.find((entry) => entry.file === AGENTS).cardId, card.id)
  const text = await fsp.readFile(AGENTS, 'utf8')
  assert.equal(text, '# 旧标记卡\n\n正文\n')
  assert.equal(text.includes('dsh-agents-cards'), false)
})

test('unbinding removes the file so nothing empty is injected', async () => {
  const card = await makeCard('临时卡', '临时正文')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  const result = await call('POST', '/-/agents-cards/unbind', { path: projectRoot, file: AGENTS })
  assert.equal(result.payload.ok, true)
  await assert.rejects(() => fsp.stat(AGENTS), 'an empty file must not be left behind')
  const gone = await call('POST', '/-/agents-cards/binding/overwrite', { file: AGENTS })
  assert.equal(gone.status, 404, 'no binding remains')
  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  const row = state.payload.locations.find((entry) => entry.file === AGENTS)
  assert.ok(row, 'the root location is still listed')
  assert.equal(row.exists, false)
  assert.ok(state.payload.cards.some((entry) => entry.id === card.id))
})

test('deleting a card clears the files bound to it', async () => {
  const card = await makeCard('待删卡', '正文')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  await call('POST', '/-/agents-cards/card/delete', { id: card.id })
  await assert.rejects(() => fsp.stat(AGENTS))
})

test('only files on the workspace chain can be touched', async () => {
  const card = await makeCard('越界卡', '正文')
  const outside = path.join(os.tmpdir(), 'not-a-location.md')
  const result = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: outside, cardId: card.id })
  assert.equal(result.status, 400)
})

test('duplicating a card produces an independent copy', async () => {
  const card = await makeCard('原卡', '正文')
  const copy = await call('POST', '/-/agents-cards/card/duplicate', { id: card.id })
  assert.equal(copy.payload.card.name, '原卡 copy')
  assert.notEqual(copy.payload.card.id, card.id)
})

test('workspaces come from the harness registry, not session cwds', async () => {
  const { payload } = await call('GET', '/-/agents-cards/workspaces')
  assert.equal(payload.workspaces.length, 1)
  assert.equal(payload.workspaces[0].id, 'w-1')
  assert.equal(payload.workspaces[0].title, '测试工作区')
  assert.equal(payload.workspaces[0].source, 'workspace')
})

test('state resolves a workspace by id and echoes its title', async () => {
  const { status, payload } = await call('GET', '/-/agents-cards/state?workspaceId=w-1')
  assert.equal(status, 200)
  assert.equal(payload.workspaceId, 'w-1')
  assert.equal(payload.workspaceTitle, '测试工作区')
  assert.equal(payload.workspace, projectRoot)
})

test('binding accepts a workspace id instead of a path', async () => {
  const card = await makeCard('注册表卡', '正文')
  const result = await call('POST', '/-/agents-cards/bind', {
    workspaceId: 'w-1',
    file: AGENTS,
    cardId: card.id,
  })
  assert.equal(result.payload.ok, true)
  assert.equal(await fsp.readFile(AGENTS, 'utf8'), '正文\n')
})

test('a registered workspace whose directory is gone is not recreated', async () => {
  const missing = path.join(os.tmpdir(), `cards-missing-${Date.now()}`, 'ws')
  const previous = registryEntity.path
  registryEntity.path = missing
  const card = await makeCard('缺目录卡', '正文')
  const result = await call('POST', '/-/agents-cards/bind', {
    workspaceId: 'w-1',
    file: path.join(missing, 'AGENTS.md'),
    cardId: card.id,
  })
  assert.equal(result.status, 400)
  await assert.rejects(() => fsp.stat(missing))
  registryEntity.path = previous
})

test('nested instruction files are scanned and can be bound directly', async () => {
  const nestedDir = path.join(projectRoot, 'pkg', 'deep')
  await fsp.mkdir(nestedDir, { recursive: true })
  const nestedFile = path.join(nestedDir, 'AGENTS.md')
  await fsp.writeFile(nestedFile, '# 子目录规则\n')

  const scan = await call('GET', `/-/agents-cards/discover?path=${q}&depth=3`)
  assert.equal(scan.payload.ok, true)
  const listed = scan.payload.entries.map((entry) => entry.file)
  assert.ok(listed.includes(nestedFile), 'nested file appears in the scan')
  assert.ok(!listed.some((file) => file.includes('node_modules')))

  const card = await makeCard('子目录卡', '# 子目录卡片\n\n只在 pkg/deep 生效')
  const bound = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: nestedFile, cardId: card.id })
  assert.equal(bound.payload.ok, true)
  assert.equal(await fsp.readFile(nestedFile, 'utf8'), '# 子目录卡片\n\n只在 pkg/deep 生效\n')
})

test('a file with a non-instruction name is rejected', async () => {
  const card = await makeCard('命名卡', '正文')
  const wrongName = path.join(projectRoot, 'NOTES.md')
  await fsp.writeFile(wrongName, 'notes\n')
  const result = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: wrongName, cardId: card.id })
  assert.equal(result.status, 400)
})

test('settings persist and drive the default scan depth', async () => {
  const saved = await call('POST', '/-/agents-cards/settings', { settings: { depth: 0, ignore: ['tmp-ignore'] } })
  assert.equal(saved.payload.ok, true)
  assert.equal(saved.payload.settings.depth, 0)
  assert.deepEqual(saved.payload.settings.ignore, ['tmp-ignore'])

  const loaded = await call('GET', '/-/agents-cards/settings')
  assert.equal(loaded.payload.settings.depth, 0)

  const scan = await call('GET', `/-/agents-cards/discover?path=${q}`)
  assert.equal(scan.payload.meta.depth, 0, 'scan follows the saved depth when none is given')
  await call('POST', '/-/agents-cards/settings', { settings: { depth: 6, ignore: [] } })
})

test('diagnose reports duplicate cards', async () => {
  await makeCard('重复一', '同样的正文')
  await makeCard('重复二', '同样的正文')
  const report = await call('GET', '/-/agents-cards/diagnose')
  assert.equal(report.payload.ok, true)
  assert.ok(report.payload.issues.some((issue) => issue.kind === 'duplicate-card'))
})

test('diagnose reports an edited bound file and a missing one', async () => {
  const card = await makeCard('体检卡', '体检正文')
  const file = path.join(projectRoot, 'pkg', 'diag', 'AGENTS.md')
  await fsp.mkdir(path.dirname(file), { recursive: true })
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file, cardId: card.id })

  await fsp.appendFile(file, '\n外部改动\n')
  let report = await call('GET', '/-/agents-cards/diagnose')
  assert.ok(report.payload.issues.some((issue) => issue.kind === 'diverged' && issue.file === file))

  await fsp.rm(file, { force: true })
  report = await call('GET', '/-/agents-cards/diagnose')
  assert.ok(report.payload.issues.some((issue) => issue.kind === 'missing-file' && issue.file === file))
})


test('the card list is workspace independent and counts bindings', async () => {
  const card = await makeCard('全局列表卡', '全局列表正文')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  const list = await call('GET', '/-/agents-cards/cards')
  assert.equal(list.payload.ok, true)
  const entry = list.payload.cards.find((item) => item.id === card.id)
  assert.equal(entry.boundCount, 1)
  assert.equal(entry.name, '全局列表卡')
})


test('binding actions: overwrite, save as card, remove binding', async () => {
  const card = await makeCard('动作卡', '卡片正文')
  const target = path.join(projectRoot, 'pkg', 'actions', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '手写内容\n')
  const bound = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })
  assert.equal(bound.payload.ok, true)

  await fsp.writeFile(target, '外部改动\n')
  const overwritten = await call('POST', '/-/agents-cards/binding/overwrite', { file: target })
  assert.equal(overwritten.payload.ok, true)
  assert.equal(await fsp.readFile(target, 'utf8'), '卡片正文\n')

  await fsp.writeFile(target, '又一个改动\n')
  const adopted = await call('POST', '/-/agents-cards/binding/adopt', { file: target })
  assert.equal(adopted.payload.ok, true)
  assert.equal(adopted.payload.card.body, '又一个改动')

  const removed = await call('POST', '/-/agents-cards/binding/remove', { file: target })
  assert.equal(removed.payload.ok, true)
  const gone = await call('POST', '/-/agents-cards/binding/overwrite', { file: target })
  assert.equal(gone.status, 404, 'no binding remains after removal')
})

test('backups are listed with their original file and can be restored', async () => {
  const card = await makeCard('备份卡', '第一版')
  const target = path.join(projectRoot, 'pkg', 'backup', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '原始手写\n')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })

  const list = await call('GET', '/-/agents-cards/backups')
  assert.equal(list.payload.ok, true)
  const entry = list.payload.backups.find((item) => item.file === target)
  assert.ok(entry, 'the pre-bind content was backed up')
  assert.match(entry.stored, /backup/)

  const restored = await call('POST', '/-/agents-cards/restore', { id: entry.id })
  assert.equal(restored.payload.ok, true)
  assert.equal(await fsp.readFile(target, 'utf8'), '原始手写\n')

  const after = await call('GET', '/-/agents-cards/backups')
  assert.ok(after.payload.backups.filter((item) => item.file === target).length >= 2, 'restore snapshots the current bytes first')
})


test('backups can be deleted and legacy orphans purged', async () => {
  const card = await makeCard('清理卡', '清理正文')
  const target = path.join(projectRoot, 'pkg', 'cleanup', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '待备份\n')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })

  const before = await call('GET', '/-/agents-cards/backups')
  const entry = before.payload.backups.find((item) => item.file === target)
  assert.ok(entry)

  const deleted = await call('POST', '/-/agents-cards/backup/delete', { id: entry.id })
  assert.equal(deleted.payload.ok, true)
  const after = await call('GET', '/-/agents-cards/backups')
  assert.equal(after.payload.backups.some((item) => item.id === entry.id), false)

  const stray = path.join(home, 'agents-cards', 'backup', '1999-01-01T00-00-00-000Z-AGENTS.md')
  await fsp.writeFile(stray, 'legacy')
  const orphans = await call('GET', '/-/agents-cards/backup/orphans')
  assert.ok(orphans.payload.orphans.some((item) => item.name.includes('1999-01-01')))

  const purged = await call('POST', '/-/agents-cards/backup/orphans/purge', {})
  assert.equal(purged.payload.ok, true)
  const left = await call('GET', '/-/agents-cards/backup/orphans')
  assert.equal(left.payload.orphans.length, 0)
})


test('deleting a card that is already gone is a no-op success', async () => {
  const card = await makeCard('短命卡', '正文')
  const first = await call('POST', '/-/agents-cards/card/delete', { id: card.id })
  assert.equal(first.payload.ok, true)
  const second = await call('POST', '/-/agents-cards/card/delete', { id: card.id })
  assert.equal(second.payload.ok, true)
  assert.equal(second.payload.alreadyGone, true)
})


test('the card list reports every bound file, not just the current workspace', async () => {
  const card = await makeCard('跨区卡', '跨区正文')
  const a = path.join(projectRoot, 'pkg', 'cross', 'a', 'AGENTS.md')
  const b = path.join(projectRoot, 'pkg', 'cross', 'b', 'AGENTS.md')
  await fsp.mkdir(path.dirname(a), { recursive: true })
  await fsp.mkdir(path.dirname(b), { recursive: true })
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: a, cardId: card.id })
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: b, cardId: card.id })

  const list = await call('GET', '/-/agents-cards/cards')
  const entry = list.payload.cards.find((item) => item.id === card.id)
  assert.equal(entry.boundCount, 2)
  assert.deepEqual(entry.boundFiles, [a, b].sort((left, right) => left.localeCompare(right)))
})

test('a backup can be previewed and deleted in a batch', async () => {
  const card = await makeCard('批量备份卡', '批量正文')
  const target = path.join(projectRoot, 'pkg', 'batch', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '批量原始内容\n')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })

  const list = await call('GET', '/-/agents-cards/backups')
  const entry = list.payload.backups.find((item) => item.file === target)
  assert.ok(entry)

  const preview = await call('GET', `/-/agents-cards/backup/read?id=${encodeURIComponent(entry.id)}`)
  assert.equal(preview.payload.ok, true)
  assert.equal(preview.payload.text.trim(), '批量原始内容')

  const removed = await call('POST', '/-/agents-cards/backup/delete-many', { ids: [entry.id] })
  assert.equal(removed.payload.ok, true)
  assert.equal(removed.payload.removed, 1)
  const after = await call('GET', '/-/agents-cards/backups')
  assert.equal(after.payload.backups.some((item) => item.id === entry.id), false)
})


test('deleting a location removes the file but keeps the card', async () => {
  const card = await makeCard('位置删除卡', '位置正文')
  const target = path.join(projectRoot, 'pkg', 'locdel', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '待删内容\n')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })
  const removed = await call('POST', '/-/agents-cards/location/delete', { path: projectRoot, file: target })
  assert.equal(removed.payload.ok, true)
  await assert.rejects(() => fsp.stat(target))
  const list = await call('GET', '/-/agents-cards/cards')
  assert.ok(list.payload.cards.some((entry) => entry.id === card.id))
})

test('an enable/disable loop does not pile up identical backups', async () => {
  const card = await makeCard('循环卡', '循环正文')
  const target = path.join(projectRoot, 'pkg', 'loop', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '手写内容\n')

  for (let round = 0; round < 5; round += 1) {
    await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })
    await call('POST', '/-/agents-cards/unbind', { path: projectRoot, file: target })
  }
  const list = await call('GET', '/-/agents-cards/backups')
  const forFile = list.payload.backups.filter((entry) => entry.file === target)
  assert.ok(forFile.length <= 3, `distinct snapshots only, got ${forFile.length}`)
  const hashes = new Set(forFile.map((entry) => entry.hash))
  assert.equal(hashes.size, forFile.length, 'no duplicate content in the backup list')
})

test('restoring a snapshot brings the binding back with the bytes', async () => {
  const card = await makeCard('还原绑定卡', '还原正文')
  const target = path.join(projectRoot, 'pkg', 'restorebind', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '绑定前内容\n')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })
  await call('POST', '/-/agents-cards/unbind', { path: projectRoot, file: target })

  const list = await call('GET', '/-/agents-cards/backups')
  const snapshot = list.payload.backups.find(
    (entry) => entry.file === target && entry.cardId === card.id,
  )
  assert.ok(snapshot, 'the unbind snapshot remembers the card')

  const restored = await call('POST', '/-/agents-cards/restore', { id: snapshot.id })
  assert.equal(restored.payload.ok, true)
  const rebound = await call('POST', '/-/agents-cards/binding/overwrite', { file: target })
  assert.equal(rebound.payload.ok, true, 'the binding came back with the bytes')
})


test('duplicate cards merge into one and keep their bindings', async () => {
  const first = await makeCard('合并主卡', '同一段正文')
  const second = await makeCard('合并副卡', '同一段正文')
  const target = path.join(projectRoot, 'pkg', 'merge', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '手写内容\n')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: second.id })

  const diag = await call('GET', '/-/agents-cards/diagnose')
  const dup = diag.payload.issues.find((issue) => issue.kind === 'duplicate-card' && issue.cardIds.includes(second.id))
  assert.ok(dup, 'the duplicate pair is reported')
  assert.deepEqual(dup.names.slice().sort(), ['合并主卡', '合并副卡'].sort(), 'the issue carries the names for the picker')

  const merged = await call('POST', '/-/agents-cards/card/merge', { primaryId: first.id, others: [second.id] })
  assert.equal(merged.payload.ok, true)
  assert.equal(merged.payload.merged, 1)
  assert.equal(merged.payload.rebound, 1)

  const list = await call('GET', '/-/agents-cards/cards')
  assert.equal(list.payload.cards.some((card) => card.id === second.id), false, 'the duplicate is gone')
  const primary = list.payload.cards.find((card) => card.id === first.id)
  assert.deepEqual(primary.boundFiles, [target], 'the binding moved to the primary')

  const overwrite = await call('POST', '/-/agents-cards/binding/overwrite', { file: target })
  assert.equal(overwrite.payload.ok, true, 'the file still resolves to a card')
})

test('merging cards with different content is refused', async () => {
  const a = await makeCard('不同甲', '内容甲')
  const b = await makeCard('不同乙', '内容乙')
  const merged = await call('POST', '/-/agents-cards/card/merge', { primaryId: a.id, others: [b.id] })
  assert.equal(merged.status, 409)
  const list = await call('GET', '/-/agents-cards/cards')
  assert.ok(list.payload.cards.some((card) => card.id === b.id), 'nothing was deleted')
})


test('cards keep an explicit display order', async () => {
  const first = await makeCard('顺序甲', '甲')
  const second = await makeCard('顺序乙', '乙')
  const third = await makeCard('顺序丙', '丙')
  const reordered = await call('POST', '/-/agents-cards/cards/order', { ids: [third.id, first.id, second.id] })
  assert.equal(reordered.payload.ok, true)
  const list = await call('GET', '/-/agents-cards/cards')
  const order = list.payload.cards.map((card) => card.id).filter((id) => id === first.id || id === second.id || id === third.id)
  assert.deepEqual(order, [third.id, first.id, second.id])

  const again = await call('POST', '/-/agents-cards/cards/order', { ids: [second.id, third.id, first.id] })
  assert.equal(again.payload.ok, true)
  const after = await call('GET', '/-/agents-cards/cards')
  const order2 = after.payload.cards.map((card) => card.id).filter((id) => id === first.id || id === second.id || id === third.id)
  assert.deepEqual(order2, [second.id, third.id, first.id])
})

test('an empty card cannot be enabled because it would leave an empty instruction file', async () => {
  await fsp.rm(AGENTS, { force: true })
  const card = await makeCard('空卡', '')
  const result = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: AGENTS, cardId: card.id })
  assert.equal(result.status, 400)
  await assert.rejects(() => fsp.stat(AGENTS), 'no empty file was created')
})

test('an empty instruction file is reported and can be deleted', async () => {
  const empty = path.join(home, 'AGENTS.md')
  await fsp.writeFile(empty, '')
  const diagnosed = await call('GET', '/-/agents-cards/diagnose')
  assert.ok(diagnosed.payload.issues.some((issue) => issue.kind === 'empty-file' && issue.file === empty))

  const removed = await call('POST', '/-/agents-cards/empty-file/delete', { file: empty })
  assert.equal(removed.payload.ok, true)
  await assert.rejects(() => fsp.stat(empty))
})


test('a removed location stays visible as a pinned row, then can be unpinned', async () => {
  const card = await makeCard('固定卡', '固定正文')
  const target = path.join(projectRoot, 'pkg', 'pin', 'AGENTS.md')
  await fsp.mkdir(path.dirname(target), { recursive: true })
  await fsp.writeFile(target, '外来内容\n')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file: target, cardId: card.id })
  await call('POST', '/-/agents-cards/unbind', { path: projectRoot, file: target })
  await assert.rejects(() => fsp.stat(target), 'no empty file is written')

  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  const row = state.payload.locations.find((entry) => entry.file === target)
  assert.ok(row, 'the path is still listed after removal')
  assert.equal(row.exists, false)
  assert.equal(row.pinned, true)

  const unpinned = await call('POST', '/-/agents-cards/location/unpin', { path: projectRoot, file: target })
  assert.equal(unpinned.payload.ok, true)
  assert.ok(Array.isArray(unpinned.payload.locations), 'unpin returns the refreshed state')
  const after = await call('GET', `/-/agents-cards/state?path=${q}`)
  assert.equal(after.payload.locations.some((entry) => entry.file === target), false)
})


test('a card exports as Markdown and imports back', async () => {
  const card = await makeCard('导出测试', '导出正文')
  const exported = await call('GET', `/-/agents-cards/export/card?id=${encodeURIComponent(card.id)}`)
  assert.equal(exported.payload.ok, true)
  assert.match(exported.payload.filename, /\.md$/)
  assert.match(exported.payload.text, /name: 导出测试/)
  assert.match(exported.payload.text, /导出正文/)

  await call('POST', '/-/agents-cards/card/delete', { id: card.id })
  const imported = await call('POST', '/-/agents-cards/import', { text: exported.payload.text, filename: 'x.md' })
  assert.equal(imported.payload.ok, true)
  assert.equal(imported.payload.imported, 1)

  const list = await call('GET', '/-/agents-cards/cards')
  const restored = list.payload.cards.find((item) => item.name === '导出测试')
  assert.ok(restored, 'the card came back with its name')
  const body = await call('GET', `/-/agents-cards/card/body?id=${encodeURIComponent(restored.id)}`)
  assert.equal(body.payload.body.trim(), '导出正文')
})

test('importing identical content is skipped, and a bundle imports every card', async () => {
  const card = await makeCard('去重测试', '去重正文')
  const duplicate = await call('POST', '/-/agents-cards/import', { text: '去重正文' })
  assert.equal(duplicate.payload.imported, 0)
  assert.equal(duplicate.payload.skipped, 1)
  const list = await call('GET', '/-/agents-cards/cards')
  assert.ok(list.payload.cards.some((item) => item.id === card.id), 'the original stayed')
})

test('a JSON bundle exports the whole library and imports it back', async () => {
  const bundle = await call('GET', '/-/agents-cards/export/bundle')
  assert.equal(bundle.payload.ok, true)
  const parsed = JSON.parse(bundle.payload.json)
  assert.ok(Array.isArray(parsed.cards) && parsed.cards.length >= 1)

  const before = (await call('GET', '/-/agents-cards/cards')).payload.cards.length
  const one = parsed.cards[0]
  one.name = '导入副本'
  one.body = '全新的导入正文'
  const imported = await call('POST', '/-/agents-cards/import', { text: JSON.stringify({ cards: [one] }) })
  assert.equal(imported.payload.imported, 1)
  const after = (await call('GET', '/-/agents-cards/cards')).payload.cards.length
  assert.equal(after, before + 1)
})

test('responses report how many snapshots the request wrote', async () => {
  const card = await makeCard('备份提示卡', '备份提示正文')
  const dir = path.join(projectRoot, 'notice')
  await fsp.mkdir(dir, { recursive: true })
  const file = path.join(dir, 'AGENTS.md')
  await fsp.writeFile(file, '手写一\n')
  const adopted = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file, cardId: card.id })
  assert.equal(adopted.payload.backedUp, 1, 'adopting keeps the hand-written bytes')

  await fsp.writeFile(file, '外部改过\n')
  const forced = await call('POST', '/-/agents-cards/bind', { path: projectRoot, file, cardId: card.id, force: true })
  assert.equal(forced.payload.backedUp, 1, 'a forced overwrite keeps the edited bytes')

  const state = await call('GET', `/-/agents-cards/state?path=${q}`)
  assert.equal(state.payload.backedUp, undefined, 'reads report no snapshots')

  const unbound = await call('POST', '/-/agents-cards/unbind', { path: projectRoot, file })
  assert.equal(unbound.payload.backedUp, 1, 'disabling keeps the file bytes')
})

test('a broken .json import is refused instead of becoming a card', async () => {  const before = (await call('GET', '/-/agents-cards/cards')).payload.cards.length
  const res = await call('POST', '/-/agents-cards/import', { text: '{ not json', filename: 'broken.json' })
  assert.equal(res.payload.ok, false)
  assert.equal(res.status, 400)
  const after = (await call('GET', '/-/agents-cards/cards')).payload.cards.length
  assert.equal(after, before, 'no card was created from the broken file')
})

test('a single-card JSON bundle keeps its own body when a filename is given', async () => {
  const text = JSON.stringify({ version: 1, cards: [{ name: '单卡 JSON', body: '# 正文标题\n\n这是正文。' }] })
  const res = await call('POST', '/-/agents-cards/import', { text, filename: 'bundle.json', mode: 'copy' })
  assert.equal(res.payload.ok, true)
  const made = (await call('GET', '/-/agents-cards/cards')).payload.cards.find((card) => card.name === res.payload.names[0])
  assert.ok(made)
  const body = await call('GET', `/-/agents-cards/card/body?id=${encodeURIComponent(made.id)}`)
  assert.equal(body.payload.body, '# 正文标题\n\n这是正文。')
})

test('export honours the selected card ids', async () => {
  const first = await makeCard('导出甲', '甲正文')
  const second = await makeCard('导出乙', '乙正文')
  const res = await call('GET', `/-/agents-cards/export/bundle?ids=${first.id},${second.id}`)
  assert.equal(res.payload.ok, true)
  const parsed = JSON.parse(res.payload.json)
  assert.deepEqual(parsed.cards.map((card) => card.name).sort(), ['导出乙', '导出甲'].sort())
})


test('body search returns the match in context', async () => {
  const card = await makeCard('检索卡', '# 检索\n\n这里有一句 pnpm install 的说明。\n\n尾巴')
  const hit = await call('GET', `/-/agents-cards/search?q=${encodeURIComponent('pnpm')}`)
  const entry = hit.payload.hits.find((item) => item.id === card.id)
  assert.ok(entry, 'the card is reported')
  assert.equal(entry.match, 'pnpm')
  assert.match(entry.prefix + entry.match + entry.suffix, /pnpm install/)
  const blank = await call('GET', '/-/agents-cards/search?q=')
  assert.deepEqual(blank.payload.hits, [])
  const miss = await call('GET', `/-/agents-cards/search?q=${encodeURIComponent('绝对不存在的词')}`)
  assert.deepEqual(miss.payload.hits, [])
})

test('batch tagging, untagging and deleting a selection', async () => {
  const first = await makeCard('批量甲', '甲正文')
  const second = await makeCard('批量乙', '乙正文')
  const tagged = await call('POST', '/-/agents-cards/cards/batch', {
    ids: [first.id, second.id],
    op: 'tag',
    tags: ['bulk', 'x'],
  })
  assert.equal(tagged.payload.affected, 2)
  let list = await call('GET', '/-/agents-cards/cards')
  assert.deepEqual(list.payload.cards.find((card) => card.id === first.id).tags.sort(), ['bulk', 'x'])

  const untagged = await call('POST', '/-/agents-cards/cards/batch', { ids: [first.id], op: 'untag', tags: ['BULK'] })
  assert.equal(untagged.payload.affected, 1)
  list = await call('GET', '/-/agents-cards/cards')
  assert.deepEqual(list.payload.cards.find((card) => card.id === first.id).tags, ['x'])

  const dir = path.join(projectRoot, 'batch')
  await fsp.mkdir(dir, { recursive: true })
  const file = path.join(dir, 'AGENTS.md')
  await call('POST', '/-/agents-cards/bind', { path: projectRoot, file, cardId: second.id })
  const removed = await call('POST', '/-/agents-cards/cards/batch', { ids: [first.id, second.id], op: 'delete' })
  assert.equal(removed.payload.deleted, 2)
  assert.equal(await fsp.stat(file).then(() => true).catch(() => false), false, 'bound file went with the card')
  assert.ok((await call('GET', '/-/agents-cards/backups')).payload.backups.some((entry) => entry.file === file))

  const empty = await call('POST', '/-/agents-cards/cards/batch', { ids: [], op: 'delete' })
  assert.equal(empty.status, 400)
  const unknown = await call('POST', '/-/agents-cards/cards/batch', { ids: [first.id], op: 'nope' })
  assert.equal(unknown.status, 400)
})

test('settings keep depth, scan budget and backup retention', async () => {
  const saved = await call('POST', '/-/agents-cards/settings', {
    settings: { depth: 4, maxDirs: 900, keepBackups: 7, ignore: ['dist'] },
  })
  assert.equal(saved.payload.ok, true)
  assert.equal(saved.payload.settings.maxDirs, 900)
  assert.equal(saved.payload.settings.keepBackups, 7)

  const clamped = await call('POST', '/-/agents-cards/settings', {
    settings: { maxDirs: 999999, keepBackups: 1 },
  })
  assert.equal(clamped.payload.settings.maxDirs, 10000)
  assert.equal(clamped.payload.settings.keepBackups, 5)

  const read = await call('GET', '/-/agents-cards/settings')
  assert.equal(read.payload.settings.depth, 4)
  assert.equal(read.payload.settings.maxDirs, 10000)

  await call('POST', '/-/agents-cards/settings', { settings: { depth: 6, maxDirs: 2000, keepBackups: 20 } })
})


test('storage summary reports directories and footprint', async () => {
  const storage = await call('GET', '/-/agents-cards/storage')
  assert.equal(storage.payload.ok, true)
  assert.ok(typeof storage.payload.rootDir === 'string' && storage.payload.rootDir !== '')
  assert.ok(typeof storage.payload.backupDir === 'string' && storage.payload.backupDir !== '')
  assert.ok(Number.isFinite(storage.payload.cards))
  assert.ok(Number.isFinite(storage.payload.libraryBytes))
  assert.ok(Number.isFinite(storage.payload.backups.count))
  assert.ok(Number.isFinite(storage.payload.orphans.bytes))
})

test('the view preference is stored on the host', async () => {
  const saved = await call('POST', '/-/agents-cards/settings', { settings: { view: { showRemoved: false } } })
  assert.equal(saved.payload.settings.view.showRemoved, false)
  const read = await call('GET', '/-/agents-cards/settings')
  assert.equal(read.payload.settings.view.showRemoved, false)
  await call('POST', '/-/agents-cards/settings', { settings: { view: { showRemoved: true } } })
})

test('confirmation switches default to on and persist per kind', async () => {
  const initial = await call('GET', '/-/agents-cards/settings')
  assert.deepEqual(initial.payload.settings.confirm, { adopt: true, disable: true, overwrite: true, backups: true })

  const saved = await call('POST', '/-/agents-cards/settings', { settings: { confirm: { disable: false } } })
  assert.equal(saved.payload.settings.confirm.disable, false)
  assert.equal(saved.payload.settings.confirm.adopt, true, 'untouched kinds keep their value')
  assert.equal(saved.payload.settings.confirm.backups, true)

  const read = await call('GET', '/-/agents-cards/settings')
  assert.equal(read.payload.settings.confirm.disable, false)

  const junk = await call('POST', '/-/agents-cards/settings', { settings: { confirm: { adopt: 'yes', disable: false } } })
  assert.equal(junk.payload.settings.confirm.adopt, true, 'non-boolean input is ignored')
  assert.equal(junk.payload.settings.confirm.disable, false, 'the valid switch still applies')

  await call('POST', '/-/agents-cards/settings', { settings: { confirm: { adopt: true, disable: true, overwrite: true, backups: true } } })
})

test('the registered route requires host authentication', () => {
  assert.equal(handlers[0].auth, 'required')
})

test('a host without connection.requestRejection (DSH 0.3) still serves the route', async () => {
  const original = ctx.connection
  ctx.connection = {}
  try {
    const { status, payload } = await call('GET', '/-/agents-cards/workspaces')
    assert.equal(status, 200)
    assert.equal(payload.ok, true)
  } finally {
    ctx.connection = original
  }
})

test('a rejecting connection fence blocks the route before the handler (DSH 0.2)', async () => {
  const original = ctx.connection
  ctx.connection = { requestRejection: () => 403 }
  try {
    const res = mockResponse()
    await handlers[0].handler(mockRequest('GET', '/-/agents-cards/workspaces'), res)
    assert.equal(res.statusCode, 403)
    assert.equal(res.body, '')
  } finally {
    ctx.connection = original
  }
})

test.after(async () => {
  await fsp.rm(projectRoot, { recursive: true, force: true })
  await fsp.rm(home, { recursive: true, force: true })
})










