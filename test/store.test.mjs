import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { CardLibrary } from '../lib/store.js'

test('v1 state.json migrates to one file per card and is retired', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-migrate-'))
  await fsp.writeFile(
    path.join(root, 'state.json'),
    JSON.stringify(
      {
        version: 1,
        cards: [
          { id: 'aaaa1111', title: '环境事实', body: '- 规则一', labels: ['env'], createdAt: 1, updatedAt: 1 },
          { id: 'bbbb2222', title: '行为准则', body: '- 规则二', labels: [], createdAt: 2, updatedAt: 2 },
        ],
        files: {},
      },
      null,
      2,
    ),
  )

  const library = new CardLibrary({ rootDir: root })
  await library.init()

  assert.equal(library.list().length, 2)
  const first = library.get('aaaa1111')
  assert.equal(first.name, '环境事实')
  assert.ok(first.tags.includes('env'))
  assert.ok(first.tags.includes('from-v1'))
  assert.equal(await library.body('aaaa1111'), '- 规则一')

  const cardFile = path.join(root, 'library', 'aaaa1111', 'AGENTS.md')
  assert.equal((await fsp.readFile(cardFile, 'utf8')).trim(), '- 规则一')
  const meta = JSON.parse(await fsp.readFile(path.join(root, 'library', 'aaaa1111', 'meta.json'), 'utf8'))
  assert.equal(meta.name, '环境事实')

  const remaining = await fsp.readdir(root)
  assert.equal(remaining.includes('state.json'), false, 'legacy state is renamed away')
  assert.ok(remaining.some((name) => name.startsWith('state.json.migrated-')))

  await fsp.rm(root, { recursive: true, force: true })
})

test('a second init does not migrate twice and keeps library order', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-migrate2-'))
  await fsp.writeFile(
    path.join(root, 'state.json'),
    JSON.stringify({ version: 1, cards: [{ id: 'cccc3333', title: 'A', body: 'a', labels: [] }], files: {} }),
  )
  const first = new CardLibrary({ rootDir: root })
  await first.init()
  const second = new CardLibrary({ rootDir: root })
  await second.init()
  assert.equal(second.list().length, 1)
  assert.equal(second.list()[0].name, 'A')
  await fsp.rm(root, { recursive: true, force: true })
})

test('display order written by reorder survives a reload', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-order-'))
  const library = new CardLibrary({ rootDir: root })
  await library.init()
  const first = await library.create({ name: 'A', body: 'a' })
  const second = await library.create({ name: 'B', body: 'b' })
  const third = await library.create({ name: 'C', body: 'c' })

  await library.reorder([third.id, first.id, second.id])

  const reloaded = new CardLibrary({ rootDir: root })
  await reloaded.init()
  assert.deepEqual(reloaded.list().map((card) => card.id), [third.id, first.id, second.id])

  await fsp.rm(root, { recursive: true, force: true })
})

test('binding cache round trips and is keyed by file', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-bind-'))
  const library = new CardLibrary({ rootDir: root })
  await library.init()
  await library.setBinding('D:/a/AGENTS.md', 'aaaa1111')
  await library.setBinding('D:/b/AGENTS.md', 'bbbb2222')
  assert.deepEqual(library.boundFiles('aaaa1111'), ['D:/a/AGENTS.md'])
  await library.setBinding('D:/a/AGENTS.md', null)
  assert.deepEqual(library.boundFiles('aaaa1111'), [])
  await fsp.rm(root, { recursive: true, force: true })
})
