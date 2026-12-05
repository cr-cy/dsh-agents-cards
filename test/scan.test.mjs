import assert from 'node:assert/strict'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { scanInstructionFiles } from '../lib/scan.js'

async function fixture() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'cards-scan-'))
  await fsp.mkdir(path.join(root, '.git'))
  await fsp.writeFile(path.join(root, 'AGENTS.md'), '# root\n')
  await fsp.mkdir(path.join(root, 'pkg', 'deep'), { recursive: true })
  await fsp.writeFile(path.join(root, 'pkg', 'AGENTS.md'), '# pkg\n')
  await fsp.writeFile(path.join(root, 'pkg', 'deep', 'CLAUDE.md'), '# deep\n')
  await fsp.mkdir(path.join(root, 'node_modules', 'x'), { recursive: true })
  await fsp.writeFile(path.join(root, 'node_modules', 'x', 'AGENTS.md'), '# dep\n')
  await fsp.mkdir(path.join(root, 'dist'), { recursive: true })
  await fsp.writeFile(path.join(root, 'dist', 'AGENTS.md'), '# build\n')
  await fsp.mkdir(path.join(root, 'other'), { recursive: true })
  await fsp.writeFile(path.join(root, 'other', 'notes.md'), '# not instructions\n')
  return root
}

test('scan finds instruction files at every depth and skips ignored directories', async () => {
  const root = await fixture()
  const result = await scanInstructionFiles(root, { depth: 6 })
  const names = result.entries.map((entry) => path.relative(root, entry.file).replace(/\\/g, '/'))
  assert.deepEqual(names, ['AGENTS.md', 'pkg/AGENTS.md', 'pkg/deep/CLAUDE.md'])
  assert.equal(result.truncated, false)
  assert.equal(result.depth, 6)
  await fsp.rm(root, { recursive: true, force: true })
})

test('depth limits the walk', async () => {
  const root = await fixture()
  const result = await scanInstructionFiles(root, { depth: 1 })
  const names = result.entries.map((entry) => path.relative(root, entry.file).replace(/\\/g, '/'))
  assert.deepEqual(names, ['AGENTS.md', 'pkg/AGENTS.md'])
  await fsp.rm(root, { recursive: true, force: true })
})

test('a directory budget reports truncation instead of walking forever', async () => {
  const root = await fixture()
  const result = await scanInstructionFiles(root, { depth: 6, maxDirs: 1 })
  assert.equal(result.truncated, true)
  assert.equal(result.dirsScanned, 1)
  await fsp.rm(root, { recursive: true, force: true })
})

test('only the four instruction names are collected', async () => {
  const root = await fixture()
  const result = await scanInstructionFiles(root, { depth: 6 })
  assert.equal(result.entries.some((entry) => entry.file.endsWith('notes.md')), false)
  await fsp.rm(root, { recursive: true, force: true })
})

test('depth is clamped to a safe range', async () => {
  const root = await fixture()
  const negative = await scanInstructionFiles(root, { depth: -5, maxDirs: 10 })
  assert.equal(negative.depth, 0)
  const huge = await scanInstructionFiles(root, { depth: 999, maxDirs: 10 })
  assert.equal(huge.depth, 12)
  await fsp.rm(root, { recursive: true, force: true })
})
