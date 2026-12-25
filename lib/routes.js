import fsp from 'node:fs/promises'
import path from 'node:path'

import { contentHash, normalizeText, stripLegacyHeader } from './binding.js'
import { findProjectRoot, globalRoots, knownWorkspaces, listLocations, resolveTargets } from './locations.js'
import { readSnapshot, writeSnapshot } from './files.js'
import { CARD_FILE_NAMES, isDirectory, isInside } from './paths.js'
import { scanInstructionFiles } from './scan.js'

export const API_PREFIX = '/-/agents-cards'
const BUDGET_BYTES = 65536

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function sendSafe(res, status, payload) {
  try {
    if (res.headersSent) {
      res.end()
      return
    }
    sendJson(res, status, payload)
  } catch {
    /* client went away */
  }
}

function rejectionStatus(rejection) {
  if (typeof rejection === 'number' && rejection > 0) return rejection
  if (rejection === undefined || rejection === null || rejection === false) return null
  return 403
}

function readJsonBody(req, limit = 1 << 20) {
  return new Promise((resolve, reject) => {
    let size = 0
    let settled = false
    const chunks = []
    // Rejecting is not enough: destroying the socket would turn a clear 413 into
    // a network error on the client. Stop buffering, drain, and let the response
    // travel back over the same connection.
    const fail = (status, message) => {
      if (settled) return
      settled = true
      req.removeListener('data', onData)
      req.resume()
      reject(Object.assign(new Error(message), { status }))
    }
    const onData = (chunk) => {
      size += chunk.length
      if (size > limit) return fail(413, '请求内容过大（上限 1MB）')
      chunks.push(chunk)
    }
    req.on('data', onData)
    req.on('end', () => {
      if (settled) return
      settled = true
      if (chunks.length === 0) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(Object.assign(new Error('invalid JSON body'), { status: 400 }))
      }
    })
    req.on('error', (error) => {
      if (settled) return
      settled = true
      reject(error)
    })
  })
}

function createQueue() {
  let tail = Promise.resolve()
  return function enqueue(task) {
    const run = tail.then(task, task)
    tail = run.catch(() => {})
    return run
  }
}

function nameFromContent(content, file) {
  const heading = /^#\s+(.+?)\s*$/m.exec(content)
  if (heading) return heading[1].trim()
  return path.basename(path.dirname(file)) || path.basename(file, path.extname(file))
}

function fileTextFor(content) {
  const normalized = normalizeText(content)
  return normalized === '' ? '' : `${normalized}\n`
}

export function createOperations(ctx, library, options = {}) {
  const enqueue = createQueue()
  const budget = Number.isFinite(options.budgetBytes) ? options.budgetBytes : BUDGET_BYTES
  const warn = options.warn || (() => {})

  async function targetsFor(body = {}) {
    return resolveTargets(ctx, body)
  }

  /** Files written by the previous build carry a header line; strip it once. */
  async function healLegacy(file, snapshot) {
    const legacy = stripLegacyHeader(snapshot.text)
    if (legacy.cardId === null) return false
    const content = normalizeText(legacy.content)
    await library.backupText(file, snapshot.text, library.binding(file)?.cardId ?? null)
    if (content === '') await fsp.rm(file, { force: true })
    else await writeSnapshot(file, fileTextFor(content), { hash: snapshot.hash })
    await library.setBinding(file, legacy.cardId, contentHash(content))
    return true
  }

  async function describe(file, location, cardById) {
    let snapshot = await readSnapshot(file)
    if (await healLegacy(file, snapshot)) snapshot = await readSnapshot(file)
    const content = normalizeText(snapshot.text)
    const binding = library.binding(file)
    const card = binding ? cardById.get(binding.cardId) : undefined
    const diverged = binding !== null && binding.hash !== '' && contentHash(content) !== binding.hash
    return {
      file,
      kind: location.kind,
      level: location.level,
      dir: location.dir,
      exists: snapshot.exists,
      bytes: snapshot.bytes,
      cardId: binding?.cardId ?? null,
      cardName: card?.name ?? null,
      unresolvedCard: Boolean(binding) && card === undefined,
      diverged,
      foreign: !binding && content !== '',
      preview: content.length > 400 ? `${content.slice(0, 400)}…` : content,
    }
  }

  async function state(body = {}) {
    const targets = await targetsFor(body)
    if (targets === null) {
      return { ok: false, status: 404, error: '找不到该会话的工作目录；请选择一个工作区或填写项目路径' }
    }
    const cards = library.list()
    const cardById = new Map(cards.map((card) => [card.id, card]))
    const described = []
    for (const location of await listLocations(targets.workspace, targets.projectRoot)) {
      const entry = await describe(location.file, location, cardById)
      const main = path.basename(location.file) === 'AGENTS.md'
      if (!entry.exists && !main) continue
      described.push(entry)
    }
    // Locations the user removed (or unbound) stay visible as empty rows unless
    // the file comes back; no physical empty file is involved.
    const listed = new Set(described.map((entry) => entry.file.toLowerCase()))
    const stale = []
    for (const pin of library.pins()) {
      if (!isInside(pin, targets.projectRoot)) continue
      if (listed.has(pin.toLowerCase())) {
        stale.push(pin)
        continue
      }
      const entry = await describe(pin, { file: pin, kind: 'project', level: 'pinned', dir: path.dirname(pin) }, cardById)
      if (entry.exists) {
        stale.push(pin)
        continue
      }
      described.push({ ...entry, pinned: true })
    }
    if (stale.length > 0) {
      await library.setPins(library.pins().filter((pin) => !stale.includes(pin)))
    }
    return {
      ok: true,
      status: 200,
      data: {
        workspace: targets.workspace,
        workspaceId: targets.workspaceId,
        workspaceTitle: targets.workspaceTitle,
        projectRoot: targets.projectRoot,
        budget,
        cards,
        locations: described,
        workspaces: knownWorkspaces(ctx.sessions),
      },
    }
  }

  /** The library itself, independent of any workspace: one binding count per card. */
  function exportName(card) {
    const safe = String(card.name || 'card').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'card'
    return `${safe}.md`
  }

  function cardToMarkdown(card, body) {
    const tags = Array.isArray(card.tags) ? card.tags.join(', ') : ''
    return [
      '---',
      `name: ${card.name}`,
      `description: ${String(card.description || '').replace(/\n/g, ' ')}`,
      `tags: ${tags}`,
      '---',
      '',
      body,
      '',
    ].join('\n')
  }

  /** One card as a portable Markdown file with a small front matter. */
  async function exportCard(body = {}) {
    const card = library.get(body.id)
    if (!card) return { ok: false, status: 404, error: '卡片不存在' }
    const content = (await library.body(card.id)) ?? ''
    return { ok: true, status: 200, data: { filename: exportName(card), text: cardToMarkdown(card, content) } }
  }

  /** The whole library as one JSON bundle. */
  async function exportBundle(body = {}) {
    const wanted = typeof body.ids === 'string' && body.ids !== ''
      ? new Set(body.ids.split(',').map((id) => id.trim()).filter(Boolean))
      : null
    const cards = []
    for (const card of library.list()) {
      if (wanted !== null && !wanted.has(card.id)) continue
      cards.push({
        name: card.name,
        description: card.description,
        tags: card.tags,
        body: (await library.body(card.id)) ?? '',
      })
    }
    const bundle = { version: 1, exportedAt: new Date().toISOString(), cards }
    return {
      ok: true,
      status: 200,
      data: { filename: `agents-cards-${new Date().toISOString().slice(0, 10)}.json`, json: JSON.stringify(bundle, null, 2) },
    }
  }

  function parseMarkdownCard(text, filename) {
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
    const meta = {}
    let body = text
    if (match) {
      body = text.slice(match[0].length)
      for (const line of match[1].split(/\r?\n/)) {
        const entry = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(line.trim())
        if (!entry) continue
        const key = entry[1].toLowerCase()
        const value = entry[2].trim().replace(/^["']|["']$/g, '')
        if (key === 'name') meta.name = value
        else if (key === 'description') meta.description = value
        else if (key === 'tags') meta.tags = value.split(',').map((tag) => tag.trim()).filter(Boolean)
      }
    }
    if (!meta.name) {
      const heading = /^#\s+(.+)$/m.exec(body)
      const fallback = path.basename(filename || 'imported.md', path.extname(filename || 'imported.md'))
      meta.name = heading ? heading[1].trim() : (fallback || 'Imported card')
    }
    return {
      name: meta.name,
      description: meta.description || '',
      tags: meta.tags || [],
      body: normalizeText(body),
    }
  }

  function normalizeIncoming(input, filename = '') {
    const parsed = typeof input === 'string' ? input : ''
    const trimmed = parsed.trim()
    if (trimmed === '') return { cards: [] }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const data = JSON.parse(trimmed)
        const list = Array.isArray(data) ? data : (Array.isArray(data.cards) ? data.cards : [data])
        return {
          cards: list
            .filter((item) => item && typeof item.body === 'string')
            .map((item) => ({
              name: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : 'Imported card',
              description: typeof item.description === 'string' ? item.description : '',
              tags: Array.isArray(item.tags) ? item.tags.filter((tag) => typeof tag === 'string') : [],
              body: normalizeText(item.body),
            })),
        }
      } catch {
        // A .json file that does not parse is a broken file, not markdown: do not
        // import its raw text as a card body.
        if (/\.json$/i.test(filename)) return { cards: [], error: 'JSON 文件解析失败，没有导入任何卡片' }
      }
    }
    return { cards: [parseMarkdownCard(parsed, filename)] }
  }

  /** Import Markdown or a JSON bundle; identical content is skipped or copied. */
  async function importCards(body = {}) {
    return enqueue(async () => {
      const mode = body.mode === 'copy' ? 'copy' : 'skip'
      const filename = typeof body.filename === 'string' ? body.filename : ''
      const incoming = normalizeIncoming(typeof body.text === 'string' ? body.text : '', filename)
      if (incoming.error) return { ok: false, status: 400, error: incoming.error }
      const cards = incoming.cards
      if (cards.length === 0) return { ok: false, status: 400, error: '没有可导入的卡片' }

      const byHash = new Map()
      for (const card of library.list()) {
        const content = (await library.body(card.id)) ?? ''
        byHash.set(contentHash(content), card)
      }
      let imported = 0
      let skipped = 0
      const names = []
      for (const card of cards) {
        if (card.body.trim() === '') {
          skipped += 1
          continue
        }
        const hash = contentHash(card.body)
        if (byHash.has(hash) && mode === 'skip') {
          skipped += 1
          continue
        }
        const existingNames = new Set(library.list().map((item) => item.name))
        let name = card.name
        if (existingNames.has(name) || (mode === 'copy' && byHash.has(hash))) {
          let index = 2
          while (existingNames.has(`${card.name} (${index})`)) index += 1
          name = `${card.name} (${index})`
        }
        const created = await library.create({ name, description: card.description, tags: card.tags, body: card.body })
        byHash.set(hash, created)
        names.push(created.name)
        imported += 1
      }
      return { ok: true, status: 200, data: { imported, skipped, names } }
    })
  }

  async function cards() {
    const bound = new Map()
    for (const binding of library.allBindings()) {
      const list = bound.get(binding.cardId) || []
      list.push(binding.file)
      bound.set(binding.cardId, list)
    }
    return {
      ok: true,
      status: 200,
      data: {
        cards: library.list().map((card) => {
          const files = (bound.get(card.id) || []).sort((left, right) => left.localeCompare(right))
          return { ...card, boundCount: files.length, boundFiles: files }
        }),
      },
    }
  }
  async function orphanBackups() {
    const orphans = await library.orphanBackups()
    return { ok: true, status: 200, data: { orphans, totalBytes: orphans.reduce((sum, entry) => sum + entry.size, 0) } }
  }

  async function purgeOrphanBackups() {
    return enqueue(async () => {
      const removed = await library.purgeOrphans()
      return { ok: true, status: 200, data: { removed } }
    })
  }

  async function deleteBackup(body = {}) {
    return enqueue(async () => {
      const removed = await library.removeBackup(body.id)
      if (!removed) return { ok: false, status: 404, error: '备份不存在' }
      return { ok: true, status: 200, data: { removed: body.id } }
    })
  }

  async function readBackup(body = {}) {
    const entry = library.findBackup(body.id)
    if (!entry) return { ok: false, status: 404, error: '备份不存在' }
    let text
    try {
      text = await fsp.readFile(entry.stored, 'utf8')
    } catch {
      return { ok: false, status: 404, error: '备份文件已丢失' }
    }
    const limit = 256 * 1024
    const truncated = text.length > limit
    return {
      ok: true,
      status: 200,
      data: { id: entry.id, file: entry.file, at: entry.at, size: entry.size, truncated, text: truncated ? text.slice(0, limit) : text },
    }
  }

  async function deleteBackups(body = {}) {
    return enqueue(async () => {
      const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === 'string') : []
      let removed = 0
      for (const id of ids) {
        if (await library.removeBackup(id)) removed += 1
      }
      return { ok: true, status: 200, data: { removed } }
    })
  }

  async function backups() {
    return { ok: true, status: 200, data: { backups: library.listBackups() } }
  }

  /** Restore one snapshot, taking a fresh backup of the current bytes first. */
  async function restore(body = {}) {
    return enqueue(async () => {
      const entry = library.findBackup(body.id)
      if (!entry) return { ok: false, status: 404, error: '备份不存在' }
      let stored
      try {
        stored = await fsp.readFile(entry.stored, 'utf8')
      } catch {
        return { ok: false, status: 404, error: '备份文件已丢失' }
      }
      if (!(await isDirectory(path.dirname(entry.file)))) {
        return { ok: false, status: 400, error: '目标目录不存在，无法还原' }
      }
      const snapshot = await readSnapshot(entry.file)
      if (snapshot.exists) await library.backupText(entry.file, snapshot.text, library.binding(entry.file)?.cardId ?? null)
      await fsp.mkdir(path.dirname(entry.file), { recursive: true })
      await writeSnapshot(entry.file, stored, { hash: snapshot.hash })
      if (Object.prototype.hasOwnProperty.call(entry, 'cardId')) {
        // The snapshot remembers which card the file held when it was taken.
        if (entry.cardId && library.get(entry.cardId)) {
          await library.setBinding(entry.file, entry.cardId, contentHash(normalizeText(stored)))
        } else {
          await library.setBinding(entry.file, null)
        }
      } else {
        // Legacy snapshot without binding information: keep the current binding
        // only when the restored bytes match that card exactly.
        const binding = library.binding(entry.file)
        if (binding) {
          const cardBody = await library.body(binding.cardId)
          if (cardBody !== null && contentHash(normalizeText(stored)) === contentHash(cardBody)) {
            await library.setBinding(entry.file, binding.cardId, contentHash(cardBody))
          }
        }
      }
      return { ok: true, status: 200, data: { restored: entry.id, file: entry.file } }
    })
  }

  /** The binding is plugin state, not the file: dropping it never edits the file. */
  async function removeBinding(body = {}) {
    return enqueue(async () => {
      const target = typeof body.file === 'string' ? path.resolve(body.file) : ''
      if (target === '' || library.binding(target) === null) return { ok: false, status: 404, error: '这个文件没有绑定记录' }
      await library.setBinding(target, null)
      return { ok: true, status: 200, data: { removed: target } }
    })
  }

  /** Rewrite the file from its bound card (the 覆盖 action of a diverged file). */
  async function overwriteBinding(body = {}) {
    return enqueue(async () => {
      const target = typeof body.file === 'string' ? path.resolve(body.file) : ''
      const binding = target === '' ? null : library.binding(target)
      if (!binding) return { ok: false, status: 404, error: '这个文件没有绑定记录' }
      const cardBody = await library.body(binding.cardId)
      if (cardBody === null) return { ok: false, status: 404, error: '卡片正文丢失' }
      if (!(await isDirectory(path.dirname(target)))) return { ok: false, status: 400, error: '目标目录不存在' }
      const snapshot = await readSnapshot(target)
      if (snapshot.exists) await library.backupText(target, snapshot.text, binding.cardId)
      await writeSnapshot(target, fileTextFor(cardBody), { hash: snapshot.hash })
      await library.setBinding(target, binding.cardId, contentHash(cardBody))
      return { ok: true, status: 200, data: { file: target, cardId: binding.cardId } }
    })
  }

  /** Keep the edited file as its own card (the 另存为卡 action). */
  async function adoptBinding(body = {}) {
    return enqueue(async () => {
      const target = typeof body.file === 'string' ? path.resolve(body.file) : ''
      const binding = target === '' ? null : library.binding(target)
      if (!binding) return { ok: false, status: 404, error: '这个文件没有绑定记录' }
      const snapshot = await readSnapshot(target)
      const content = normalizeText(snapshot.text)
      if (content === '') return { ok: false, status: 400, error: '文件里没有内容可保存' }
      const card = await library.create({
        name: nameFromContent(content, target),
        description: `Adopted from ${target}`,
        tags: ['adopted'],
        body: content,
      })
      await library.setBinding(target, card.id, contentHash(content))
      return { ok: true, status: 200, data: { card: { ...card, body: content }, file: target } }
    })
  }

  /** Bounded recursive scan, triggered explicitly from the UI. */
  async function discover(body = {}) {
    const targets = await targetsFor(body)
    if (targets === null) return { ok: false, status: 404, error: '找不到该会话的工作目录' }
    const cardById = new Map(library.list().map((card) => [card.id, card]))
    const result = await scanInstructionFiles(targets.projectRoot, {
      depth: body.depth === null || body.depth === undefined || body.depth === '' ? library.settings.depth : body.depth,
      maxDirs: body.maxDirs || library.settings.maxDirs || undefined,
      ignore: library.settings.ignore,
    })
    const entries = []
    for (const hit of result.entries) {
      const location = { kind: 'project', level: hit.depth === 0 ? 'project' : 'nested', dir: hit.dir }
      entries.push({ ...(await describe(hit.file, location, cardById)), depth: hit.depth })
    }
    return {
      ok: true,
      status: 200,
      data: {
        root: targets.projectRoot,
        entries,
        meta: {
          truncated: result.truncated,
          dirsScanned: result.dirsScanned,
          depth: result.depth,
          maxDirs: result.maxDirs,
        },
      },
    }
  }
  /**
   * A file is writable when its name is one of the four instruction names and
   * it lives under the project root or one of the global roots. A rule, not a
   * precomputed list: nested files do not have to appear in the chain first.
   */
  async function withFile(body, run) {
    const targets = await targetsFor(body)
    if (targets === null) return { ok: false, status: 404, error: '找不到该会话的工作目录' }
    const file = typeof body.file === 'string' ? path.resolve(body.file) : ''
    if (file === '' || !CARD_FILE_NAMES.includes(path.basename(file))) {
      return { ok: false, status: 400, error: '只能操作 AGENTS.md / CLAUDE.md / AGENTS.local.md / CLAUDE.local.md' }
    }
    const roots = [targets.projectRoot, ...globalRoots().map((root) => root.dir)]
    if (!roots.some((root) => isInside(file, root))) {
      return { ok: false, status: 400, error: '只能操作项目根或全局指令根内的文件' }
    }
    return run(file)
  }

  async function requireWritableDir(file) {
    if (await isDirectory(path.dirname(file))) return null
    return { ok: false, status: 400, error: '目标目录不存在，已跳过（不会为你重建目录）' }
  }

  async function bind(body = {}) {
    return enqueue(async () => {
      return withFile(body, async (file) => {
        const unwritable = await requireWritableDir(file)
        if (unwritable) return unwritable
        const card = library.get(body.cardId)
        if (!card) return { ok: false, status: 404, error: '卡片不存在' }
        const cardBody = await library.body(card.id)
        if (cardBody === null) return { ok: false, status: 404, error: '卡片正文丢失' }
        if (cardBody.trim() === '') {
          return { ok: false, status: 400, error: '卡片正文为空：启用它会留下一个空的指令文件，先写点内容' }
        }

        let snapshot = await readSnapshot(file)
        if (await healLegacy(file, snapshot)) snapshot = await readSnapshot(file)
        const content = normalizeText(snapshot.text)
        let binding = library.binding(file)
        const diverged = binding !== null && binding.hash !== '' && contentHash(content) !== binding.hash
        if (diverged && body.force !== true) {
          return {
            ok: false,
            status: 409,
            error: '文件在绑定后被改过；确认覆盖请重试并带上覆写标记',
            conflict: { cardId: binding.cardId, contentHash: contentHash(content) },
          }
        }

        let adopted = null
        if (binding === null && content !== '') {
          // Adopt-then-replace: never lose hand-written text.
          const adoptedCard = await library.create({
            name: nameFromContent(content, file),
            description: `Adopted from ${file}`,
            tags: ['adopted'],
            body: content,
          })
          adopted = { ...adoptedCard, body: content }
          await library.backupText(file, snapshot.text, binding?.cardId ?? null)
        } else if (binding !== null && (binding.cardId !== card.id || diverged)) {
          // A forced overwrite discards whatever was edited in the file: keep it.
          await library.backupText(file, snapshot.text, binding?.cardId ?? null)
        }

        await writeSnapshot(file, fileTextFor(cardBody), { hash: snapshot.hash })
        await library.setBinding(file, card.id, contentHash(cardBody))
        binding = library.binding(file)
        const next = await state(body)
        return adopted === null ? next : { ...next, data: { ...next.data, adopted } }
      })
    })
  }

  async function unbind(body = {}) {
    return enqueue(async () => {
      return withFile(body, async (file) => {
        const binding = library.binding(file)
        if (binding === null) return { ok: false, status: 400, error: '这个位置没有绑定卡片；外来内容请先收编' }
        const snapshot = await readSnapshot(file)
        if (snapshot.exists) {
          await library.backupText(file, snapshot.text, binding.cardId)
          // An empty instruction file still enters the context chain, so it must
          // not be left behind: disable removes the file (a backup keeps it).
          await fsp.rm(file, { force: true })
        }
        await library.setBinding(file, null)
        await library.pinLocation(file)
        return state(body)
      })
    })
  }

  /** Remove the file itself; the binding goes with it. */
  /** Remove a zero-byte instruction file; nothing to back up. */
  async function unpinLocation(body = {}) {
    const target = typeof body.file === 'string' ? path.resolve(body.file) : ''
    if (target === '') return { ok: false, status: 400, error: '缺少文件路径' }
    await library.unpinLocation(target)
    const refreshed = await state(body)
    if (refreshed.ok) return refreshed
    return { ok: true, status: 200, data: { unpinned: target } }
  }

  async function deleteEmptyFile(body = {}) {
    return enqueue(async () => {
      const target = typeof body.file === 'string' ? path.resolve(body.file) : ''
      if (target === '' || !CARD_FILE_NAMES.includes(path.basename(target))) {
        return { ok: false, status: 400, error: '只能删除指令文件' }
      }
      const roots = [...globalRoots().map((root) => root.dir)]
      const known = roots.some((root) => isInside(target, root)) || library.binding(target) !== null
      if (!known) return { ok: false, status: 400, error: '只能删除全局指令根或已绑定位置里的文件' }
      const snapshot = await readSnapshot(target)
      if (!snapshot.exists) return { ok: true, status: 200, data: { removed: target, alreadyGone: true } }
      if (snapshot.bytes !== 0) return { ok: false, status: 400, error: '这个文件不是空的' }
      await fsp.rm(target, { force: true })
      if (library.binding(target) !== null) await library.setBinding(target, null)
      return { ok: true, status: 200, data: { removed: target } }
    })
  }

  async function deleteLocation(body = {}) {
    return enqueue(async () => {
      return withFile(body, async (file) => {
        const binding = library.binding(file)
        const snapshot = await readSnapshot(file)
        if (snapshot.exists) {
          await library.backupText(file, snapshot.text, binding?.cardId ?? null)
          await fsp.rm(file, { force: true })
        }
        if (binding) await library.setBinding(file, null)
        await library.pinLocation(file)
        return state(body)
      })
    })
  }

  async function adopt(body = {}) {
    return enqueue(async () => {
      return withFile(body, async (file) => {
        const unwritable = await requireWritableDir(file)
        if (unwritable) return unwritable
        const snapshot = await readSnapshot(file)
        if (await healLegacy(file, snapshot)) return state(body)
        const content = normalizeText(snapshot.text)
        if (content === '') return { ok: false, status: 400, error: '这个文件没有可收编的内容' }
        const binding = library.binding(file)
        const diverged = binding !== null && binding.hash !== '' && contentHash(content) !== binding.hash
        if (binding !== null && !diverged) {
          return { ok: false, status: 400, error: '这个位置已经绑定卡片，且内容没有变化' }
        }
        const card = await library.create({
          name: nameFromContent(content, file),
          description: `Adopted from ${file}`,
          tags: ['adopted'],
          body: content,
        })
        await library.backupText(file, snapshot.text, binding?.cardId ?? null)
        await writeSnapshot(file, fileTextFor(content), { hash: snapshot.hash })
        await library.setBinding(file, card.id, contentHash(content))
        const next = await state(body)
        return { ...next, data: { ...next.data, adopted: { ...card, body: content } } }
      })
    })
  }

  async function saveCard(body = {}) {
    return enqueue(async () => {
      const input = body.card || {}
      const card = input.id ? await library.update(input.id, input) : await library.create(input)
      if (!card) return { ok: false, status: 404, error: '卡片不存在' }
      const cardBody = (await library.body(card.id)) ?? ''
      for (const file of library.boundFiles(card.id)) {
        const snapshot = await readSnapshot(file)
        await library.backupText(file, snapshot.text, card.id)
        await writeSnapshot(file, fileTextFor(cardBody), { hash: snapshot.hash })
        await library.setBinding(file, card.id, contentHash(cardBody))
      }
      return { ok: true, status: 200, data: { card } }
    })
  }

  /** Delete one card and every instruction file bound to it (bytes backed up). */
  async function purgeCard(card) {
    for (const file of library.boundFiles(card.id)) {
      const binding = library.binding(file)
      if (!binding || binding.cardId !== card.id) continue
      const snapshot = await readSnapshot(file)
      if (snapshot.exists) {
        await library.backupText(file, snapshot.text, binding?.cardId ?? null)
        await fsp.rm(file, { force: true })
      }
      await library.setBinding(file, null)
    }
    await library.remove(card.id)
  }

  async function deleteCard(body = {}) {
    return enqueue(async () => {
      const card = library.get(body.id)
      if (!card) return { ok: true, status: 200, data: { deleted: body.id, alreadyGone: true } }
      await purgeCard(card)
      return { ok: true, status: 200, data: { deleted: card.id } }
    })
  }

  /** Body-text search: returns the match in context, not whole documents. */
  async function searchCards(body = {}) {
    const raw = typeof body.q === 'string' ? body.q.trim() : ''
    if (raw === '') return { ok: true, status: 200, data: { hits: [] } }
    const needle = raw.toLowerCase()
    const hits = []
    for (const card of library.list()) {
      const text = (await library.body(card.id)) ?? ''
      const index = text.toLowerCase().indexOf(needle)
      if (index < 0) continue
      const start = Math.max(0, index - 30)
      const end = Math.min(text.length, index + raw.length + 60)
      hits.push({
        id: card.id,
        prefix: `${start > 0 ? '…' : ''}${text.slice(start, index).replace(/\s+/g, ' ')}`,
        match: text.slice(index, index + raw.length),
        suffix: `${text.slice(index + raw.length, end).replace(/\s+/g, ' ')}${end < text.length ? '…' : ''}`,
      })
      if (hits.length >= 100) break
    }
    return { ok: true, status: 200, data: { hits } }
  }

  /** One queue, one pass: tag / untag / delete a selection. */
  async function batchCards(body = {}) {
    return enqueue(async () => {
      const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === 'string') : []
      if (ids.length === 0) return { ok: false, status: 400, error: '没有选中卡片' }
      if (body.op === 'tag' || body.op === 'untag') {
        const tags = Array.isArray(body.tags)
          ? body.tags.filter((tag) => typeof tag === 'string' && tag.trim() !== '').map((tag) => tag.trim())
          : []
        if (tags.length === 0) return { ok: false, status: 400, error: '没有填写标签' }
        let affected = 0
        for (const id of ids) {
          const card = library.get(id)
          if (!card) continue
          const next = body.op === 'tag'
            ? [...card.tags, ...tags]
            : card.tags.filter((tag) => !tags.some((item) => item.toLowerCase() === tag.toLowerCase()))
          if (await library.update(id, { tags: next })) affected += 1
        }
        return { ok: true, status: 200, data: { affected, op: body.op } }
      }
      if (body.op === 'delete') {
        let deleted = 0
        for (const id of ids) {
          const card = library.get(id)
          if (!card) continue
          await purgeCard(card)
          deleted += 1
        }
        return { ok: true, status: 200, data: { deleted } }
      }
      return { ok: false, status: 400, error: '未知的批量操作' }
    })
  }

  /** Merge same-content duplicates into one card, moving every binding over. */
  async function mergeCards(body = {}) {
    return enqueue(async () => {
      const primary = library.get(body.primaryId)
      if (!primary) return { ok: false, status: 404, error: '主卡片不存在' }
      const ids = Array.isArray(body.others) ? body.others.filter((id) => typeof id === 'string' && id !== primary.id) : []
      const others = ids.map((id) => library.get(id)).filter(Boolean)
      if (others.length === 0) return { ok: false, status: 400, error: '没有可合并的卡片' }
      const primaryBody = (await library.body(primary.id)) ?? ''
      const primaryHash = contentHash(primaryBody)
      for (const other of others) {
        const otherBody = (await library.body(other.id)) ?? ''
        if (contentHash(otherBody) !== primaryHash) {
          return { ok: false, status: 409, error: `「${other.name}」的内容与主卡片不同，不能合并` }
        }
      }
      let rebound = 0
      for (const other of others) {
        for (const file of library.boundFiles(other.id)) {
          await library.setBinding(file, primary.id, primaryHash)
          rebound += 1
        }
      }
      for (const other of others) await library.remove(other.id)
      return { ok: true, status: 200, data: { merged: others.length, rebound, primary: library.get(primary.id) } }
    })
  }

  async function reorderCards(body = {}) {
    return enqueue(async () => {
      const ok = await library.reorder(body.ids)
      if (!ok) return { ok: false, status: 400, error: '没有可排序的卡片' }
      return { ok: true, status: 200, data: { cards: library.list() } }
    })
  }

  async function duplicateCard(body = {}) {
    return enqueue(async () => {
      const copy = await library.duplicate(body.id)
      if (!copy) return { ok: false, status: 404, error: '卡片不存在' }
      return { ok: true, status: 200, data: { card: copy } }
    })
  }

  async function cardBody(body = {}) {
    const id = typeof body.id === 'string' ? body.id : ''
    const text = await library.body(id)
    if (text === null) return { ok: false, status: 404, error: '卡片不存在' }
    return { ok: true, status: 200, data: { id, body: text } }
  }

  async function workspaces() {
    const list = knownWorkspaces(ctx)
    const resolved = await Promise.all(
      list.map(async (entry) => ({ ...entry, projectRoot: await findProjectRoot(entry.path) })),
    )
    return { ok: true, status: 200, data: { workspaces: resolved } }
  }

  /** Where the data lives and how much space it takes. */
  async function storage() {
    const cards = library.list()
    const backups = library.listBackups()
    const orphans = await library.orphanBackups()
    return {
      ok: true,
      status: 200,
      data: {
        rootDir: library.rootDir,
        libraryDir: library.libraryDir,
        backupDir: library.backupDir,
        cards: cards.length,
        libraryBytes: cards.reduce((sum, card) => sum + (card.size || 0), 0),
        backups: {
          count: backups.length,
          bytes: backups.reduce((sum, entry) => sum + (entry.size || 0), 0),
        },
        orphans: {
          count: orphans.length,
          bytes: orphans.reduce((sum, entry) => sum + (entry.size || 0), 0),
        },
      },
    }
  }

  async function getSettings() {
    return { ok: true, status: 200, data: { settings: library.settings } }
  }

  async function saveSettings(body = {}) {
    const settings = await library.saveSettings(body.settings || body)
    return { ok: true, status: 200, data: { settings } }
  }

  /** Read-only health check: bindings, card library, backups. */
  async function diagnose() {
    const cards = library.list()
    const byId = new Map(cards.map((card) => [card.id, card]))
    const issues = []
    const byHash = new Map()
    for (const card of cards) {
      if ((card.size ?? 0) === 0) {
        issues.push({ kind: 'empty-card', severity: 'warn', cardId: card.id, message: `卡片「${card.name}」正文为空` })
      }
      const group = byHash.get(card.hash) || []
      group.push(card)
      byHash.set(card.hash, group)
    }
    for (const group of byHash.values()) {
      if (group.length > 1) {
        issues.push({
          kind: 'duplicate-card',
          severity: 'info',
          cardId: group[0].id,
          cardIds: group.map((card) => card.id),
          names: group.map((card) => card.name),
          message: `${group.length} 张卡片内容相同：${group.map((card) => card.name).join(' / ')}`,
        })
      }
    }
    // An empty instruction file still enters the context chain; report the ones
    // we can see without a workspace (the two global roots) plus bound files.
    const emptyCandidates = new Set()
    for (const root of globalRoots()) {
      for (const name of ['AGENTS.md', 'CLAUDE.md']) emptyCandidates.add(path.join(root.dir, name))
    }
    const bindings = library.allBindings()
    for (const binding of bindings) emptyCandidates.add(binding.file)
    for (const candidate of emptyCandidates) {
      const snapshot = await readSnapshot(candidate)
      if (!snapshot.exists || snapshot.bytes !== 0) continue
      issues.push({
        kind: 'empty-file',
        severity: 'warn',
        file: candidate,
        message: '空的指令文件仍会进入上下文：删除它或写点内容',
      })
    }
    for (const binding of bindings) {
      if (!byId.has(binding.cardId)) {
        issues.push({ kind: 'unresolved-card', severity: 'warn', file: binding.file, cardId: binding.cardId, message: '绑定指向不存在的卡片' })
      }
      const snapshot = await readSnapshot(binding.file)
      if (!snapshot.exists) {
        issues.push({ kind: 'missing-file', severity: 'warn', file: binding.file, cardId: binding.cardId, message: '绑定文件已不存在' })
        continue
      }
      if (binding.hash && contentHash(normalizeText(snapshot.text)) !== binding.hash) {
        issues.push({ kind: 'diverged', severity: 'warn', file: binding.file, cardId: binding.cardId, message: '文件在绑定后被改过' })
      }
    }
    let backups = { count: 0, bytes: 0 }
    try {
      for (const name of await fsp.readdir(library.backupDir)) {
        const info = await fsp.stat(path.join(library.backupDir, name)).catch(() => null)
        if (info?.isFile()) {
          backups.count += 1
          backups.bytes += info.size
        }
      }
    } catch {
      /* backup directory may not exist yet */
    }
    return {
      ok: true,
      status: 200,
      data: { issues, stats: { cards: cards.length, bindings: bindings.length, backups } },
    }
  }
  return { state, cards, searchCards, batchCards, storage, exportCard, exportBundle, importCards, mergeCards, reorderCards, unpinLocation, deleteEmptyFile, deleteLocation, backup: backups, readBackup, deleteBackups, deleteBackup, orphanBackups, purgeOrphanBackups, restore, removeBinding, overwriteBinding, adoptBinding, discover, getSettings, saveSettings, diagnose, bind, unbind, adopt, saveCard, deleteCard, duplicateCard, cardBody, workspaces, warn }
}

export function registerRoutes(ctx, library, options = {}) {
  const warn = options.warn || (() => {})
  const webServer = ctx.webServer
  if (!webServer || typeof webServer.register !== 'function') {
    warn('webServer 不可用，指令卡接口未注册')
    return
  }
  const operations = createOperations(ctx, library, { ...options, warn })

  // Backups happen quietly; a response says how many this request wrote so the
  // UI can tell the user ("原文已备份") instead of leaving it invisible.
  let reportedTick = library.backupTick
  const reply = (res, result) => {
    const tick = library.backupTick
    const written = tick - reportedTick
    reportedTick = tick
    return respond(res, result, written > 0 ? { backedUp: written } : null)
  }

  ctx.effect(
    () =>
      webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        // DSH 0.2.2-rc.2+ authorizes routes in WebServer (webserver/authorize
        // requires a live Peer). DSH 0.3 removed connection.requestRejection,
        // so the feature-detected legacy fence below only runs on older 0.2.x.
        auth: 'required',
        handler: async (req, res) => {
          let rejection
          try {
            if (ctx.connection && typeof ctx.connection.requestRejection === 'function') {
              rejection = ctx.connection.requestRejection(req)
            }
          } catch (error) {
            warn(`信任栅栏不可用：${error?.message || error}`)
            return sendSafe(res, 503, { ok: false, error: '宿主连接服务不可用，请刷新页面后重试' })
          }
          const blocked = rejectionStatus(rejection)
          if (blocked !== null) {
            try {
              res.statusCode = blocked
              res.end()
            } catch {
              /* client went away */
            }
            return
          }

          try {
            const url = new URL(req.url || '/', 'http://dsh.local')
            const rest = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : null
            if (rest === null) return sendSafe(res, 404, { ok: false, error: 'not found' })
            const method = req.method || 'GET'
            const query = url.searchParams

            if (method === 'GET' && (rest === '' || rest === '/' || rest === '/state')) {
              return reply(res, await operations.state({
                sessionId: query.get('sessionId'),
                path: query.get('path'),
                workspaceId: query.get('workspaceId'),
                workspace: query.get('workspace'),
              }))
            }
            if (method === 'GET' && rest === '/workspaces') return reply(res, await operations.workspaces())
            if (method === 'GET' && rest === '/search') {
              return reply(res, await operations.searchCards({ q: query.get('q') }))
            }
            if (method === 'POST' && rest === '/cards/batch') {
              return reply(res, await operations.batchCards(await readJsonBody(req)))
            }
            if (method === 'GET' && rest === '/discover') {
              return reply(res, await operations.discover({
                sessionId: query.get('sessionId'),
                path: query.get('path'),
                workspaceId: query.get('workspaceId'),
                workspace: query.get('workspace'),
                depth: query.get('depth'),
                maxDirs: query.get('maxDirs'),
              }))
            }
            if (method === 'GET' && rest === '/export/card') return reply(res, await operations.exportCard({ id: query.get('id') }))
            if (method === 'GET' && rest === '/export/bundle') return reply(res, await operations.exportBundle({ ids: query.get('ids') }))
            if (method === 'POST' && rest === '/import') return reply(res, await operations.importCards(await readJsonBody(req)))
            if (method === 'GET' && rest === '/cards') return reply(res, await operations.cards())
            if (method === 'GET' && rest === '/backups') return reply(res, await operations.backup())
            if (method === 'GET' && rest === '/backup/read') return reply(res, await operations.readBackup({ id: query.get('id') }))
            if (method === 'POST' && rest === '/backup/delete-many') return reply(res, await operations.deleteBackups(await readJsonBody(req)))
            if (method === 'POST' && rest === '/backup/delete') return reply(res, await operations.deleteBackup(await readJsonBody(req)))
            if (method === 'GET' && rest === '/backup/orphans') return reply(res, await operations.orphanBackups())
            if (method === 'POST' && rest === '/backup/orphans/purge') return reply(res, await operations.purgeOrphanBackups())
            if (method === 'POST' && rest === '/restore') return reply(res, await operations.restore(await readJsonBody(req)))
            if (method === 'POST' && rest === '/location/unpin') return reply(res, await operations.unpinLocation(await readJsonBody(req)))
            if (method === 'POST' && rest === '/empty-file/delete') return reply(res, await operations.deleteEmptyFile(await readJsonBody(req)))
            if (method === 'POST' && rest === '/location/delete') return reply(res, await operations.deleteLocation(await readJsonBody(req)))
            if (method === 'POST' && rest === '/binding/remove') return reply(res, await operations.removeBinding(await readJsonBody(req)))
            if (method === 'POST' && rest === '/binding/overwrite') return reply(res, await operations.overwriteBinding(await readJsonBody(req)))
            if (method === 'POST' && rest === '/binding/adopt') return reply(res, await operations.adoptBinding(await readJsonBody(req)))
            if (method === 'GET' && rest === '/storage') return reply(res, await operations.storage())
            if (method === 'GET' && rest === '/settings') return reply(res, await operations.getSettings())
            if (method === 'POST' && rest === '/settings') return reply(res, await operations.saveSettings(await readJsonBody(req)))
            if (method === 'GET' && rest === '/diagnose') return reply(res, await operations.diagnose())
            if (method === 'GET' && rest === '/card/body') return reply(res, await operations.cardBody({ id: query.get('id') }))
            if (method === 'POST' && rest === '/bind') return reply(res, await operations.bind(await readJsonBody(req)))
            if (method === 'POST' && rest === '/unbind') return reply(res, await operations.unbind(await readJsonBody(req)))
            if (method === 'POST' && rest === '/adopt') return reply(res, await operations.adopt(await readJsonBody(req)))
            if (method === 'POST' && rest === '/card') return reply(res, await operations.saveCard(await readJsonBody(req)))
            if (method === 'POST' && rest === '/card/delete') return reply(res, await operations.deleteCard(await readJsonBody(req)))
            if (method === 'POST' && rest === '/cards/order') return reply(res, await operations.reorderCards(await readJsonBody(req)))
            if (method === 'POST' && rest === '/card/merge') return reply(res, await operations.mergeCards(await readJsonBody(req)))
            if (method === 'POST' && rest === '/card/duplicate') return reply(res, await operations.duplicateCard(await readJsonBody(req)))
            return sendSafe(res, 404, { ok: false, error: 'not found' })
          } catch (error) {
            const status = error?.status || 500
            if (status >= 500) warn(`请求失败：${error?.stack || error}`)
            return sendSafe(res, status, { ok: false, error: error?.message || '内部错误' })
          }
        },
      }),
    'dsh-agents-cards: routes',
  )
}

function respond(res, result, extra = null) {
  if (!result) return sendSafe(res, 500, { ok: false, error: '内部错误' })
  if (!result.ok) return sendSafe(res, result.status || 500, { ok: false, error: result.error })
  return sendSafe(res, result.status || 200, { ok: true, ...result.data, ...(extra || {}) })
}













