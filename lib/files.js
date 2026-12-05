import crypto from 'node:crypto'
import fsp from 'node:fs/promises'
import path from 'node:path'

import { statSafe } from './paths.js'

export const BUDGET_BYTES = 65536

/**
 * Read a text file together with the facts a writer needs to detect a
 * concurrent edit: existence, byte length, mtime and a content hash.
 */
export async function readSnapshot(file) {
  let text = null
  let info = null
  try {
    text = await fsp.readFile(file, 'utf8')
    info = await fsp.stat(file)
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return { file, exists: false, text: '', bytes: 0, mtimeMs: 0, hash: '', mode: undefined }
    }
    throw error
  }
  return {
    file,
    exists: true,
    text,
    bytes: Buffer.byteLength(text, 'utf8'),
    mtimeMs: info.mtimeMs,
    hash: crypto.createHash('sha256').update(text, 'utf8').digest('hex'),
    mode: info.mode,
  }
}

export class StaleFileError extends Error {
  constructor(file, expected, actual) {
    super(`文件已被外部修改：${path.basename(file)}（预期 ${describeVersion(expected)}，实际 ${describeVersion(actual)}）`)
    this.name = 'StaleFileError'
    this.status = 409
    this.file = file
    this.expected = expected
    this.actual = actual
  }
}

function describeVersion(value) {
  if (value === null || value === undefined) return '未提供'
  if (typeof value === 'string') return value.slice(0, 12)
  return String(value)
}

/**
 * Atomic write: exclusive-create a sibling temp file, then rename over the
 * target. Refuses when the file changed since `expected` was read.
 */
export async function writeSnapshot(file, text, expected) {
  const current = await readSnapshot(file)
  if (expected) {
    const staleByHash = typeof expected.hash === 'string' && expected.hash !== '' && expected.hash !== current.hash
    const staleByMtime =
      typeof expected.mtimeMs === 'number' && expected.exists && current.exists && expected.mtimeMs !== current.mtimeMs
    if (staleByHash || staleByMtime) throw new StaleFileError(file, expected.hash || expected.mtimeMs, current.hash || current.mtimeMs)
  }
  await fsp.mkdir(path.dirname(file), { recursive: true })
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.agents-cards-${process.pid}-${Date.now()}.tmp`)
  const handle = await fsp.open(tmp, 'wx')
  try {
    await handle.writeFile(text, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  try {
    await fsp.rename(tmp, file)
  } catch (error) {
    await fsp.rm(tmp, { force: true }).catch(() => {})
    throw error
  }
  const after = await readSnapshot(file)
  if (current.mode !== undefined) await fsp.chmod(file, current.mode).catch(() => {})
  return after
}

/** Keep the most recent `keep` copies of a file under backupRoot. */
export async function backupFile(backupRoot, file, text) {
  if (typeof text !== 'string' || text === '') return null
  await fsp.mkdir(backupRoot, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const safe = path.basename(file).replace(/[^A-Za-z0-9._-]/g, '_')
  const target = path.join(backupRoot, `${stamp}-${safe}`)
  await fsp.writeFile(target, text, 'utf8')
  const entries = (await fsp.readdir(backupRoot)).filter((name) => name.endsWith(`-${safe}`)).sort()
  for (const stale of entries.slice(0, Math.max(0, entries.length - 20))) {
    await fsp.rm(path.join(backupRoot, stale), { force: true }).catch(() => {})
  }
  return target
}

export { statSafe }
