import crypto from 'node:crypto'
import fsp from 'node:fs/promises'
import path from 'node:path'

import { resolveDshHome } from './paths.js'

export const LIBRARY_VERSION = 2
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const ID_RE = /^[a-z0-9]{4,32}$/

export function newId(length = 8) {
  let out = ''
  for (let i = 0; i < length; i += 1) out += ID_ALPHABET[Math.floor(Math.random() * ID_ALPHABET.length)]
  return out
}

function cleanName(value, fallback = 'Untitled card') {
  const text = typeof value === 'string' ? value.replace(/\r\n?/g, ' ').trim() : ''
  return (text.slice(0, 120) || fallback).trim()
}

function cleanDescription(value) {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, 2000) : ''
}

function cleanBody(value) {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/\s+$/, '') : ''
}

/** A UI switch: an explicit boolean wins, otherwise keep the stored value. */
function readFlag(source, key, current, fallback = true) {
  const raw = source && typeof source === 'object' ? source[key] : undefined
  if (typeof raw === 'boolean') return raw
  const previous = current && typeof current === 'object' ? current[key] : undefined
  return typeof previous === 'boolean' ? previous : fallback
}

function cleanTags(input) {
  const list = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[,，\s]+/) : []
  const seen = new Set()
  const out = []
  for (const raw of list) {
    if (typeof raw !== 'string') continue
    const tag = raw.trim().slice(0, 24)
    if (tag === '') continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= 8) break
  }
  return out
}

function hashOf(text) {
  return `sha256:${crypto.createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex')}`
}

/**
 * Card library: one directory per card.
 *
 *   library/<id>/AGENTS.md   the document itself
 *   library/<id>/meta.json   name / description / tags / timestamps / hash
 *
 * Files, not a blob, so a card can be opened, diffed and committed with any
 * editor. The metadata is derived-but-authoritative for display only.
 */
export class CardLibrary {
  constructor(options = {}) {
    this.rootDir = options.rootDir || path.join(resolveDshHome(), 'agents-cards')
    this.libraryDir = path.join(this.rootDir, 'library')
    this.backupDir = path.join(this.rootDir, 'backup')
    this.backupsPath = path.join(this.rootDir, 'backups.json')
    this.backups = []
    // Monotonic counter: lets a route tell whether *this* request wrote a snapshot.
    this.backupTick = 0
    this.legacyStatePath = path.join(this.rootDir, 'state.json')
    this.bindingsPath = path.join(this.rootDir, 'bindings.json')
    this.settingsPath = path.join(this.rootDir, 'settings.json')
    this.settings = {
      depth: 6,
      ignore: [],
      pins: [],
      keepBackups: 20,
      maxDirs: 2000,
      view: { showRemoved: true },
      confirm: { adopt: true, disable: true, overwrite: true, backups: true },
    }
    this.cards = new Map()
    this.bindings = {}
    this.healed = []
  }

  async init() {
    await fsp.mkdir(this.libraryDir, { recursive: true })
    await fsp.mkdir(this.backupDir, { recursive: true })
    await this.migrateLegacy()
    try {
      const parsed = JSON.parse(await fsp.readFile(this.bindingsPath, 'utf8'))
      this.bindings = {}
      for (const [file, entry] of Object.entries(parsed || {})) {
        if (typeof entry === 'string') this.bindings[file] = { cardId: entry, hash: '', updatedAt: 0 }
        else if (entry && typeof entry.cardId === 'string') this.bindings[file] = entry
      }
    } catch {
      this.bindings = {}
    }
    try {
      this.backups = JSON.parse(await fsp.readFile(this.backupsPath, 'utf8'))
      if (!Array.isArray(this.backups)) this.backups = []
    } catch {
      this.backups = []
    }
    try {
      const stored = JSON.parse(await fsp.readFile(this.settingsPath, 'utf8'))
      this.settings = {
        depth: Number.isFinite(stored?.depth) ? stored.depth : 6,
        ignore: Array.isArray(stored?.ignore) ? stored.ignore.filter((item) => typeof item === 'string') : [],
        pins: Array.isArray(stored?.pins) ? stored.pins : [],
        keepBackups: Number.isFinite(stored?.keepBackups) ? stored.keepBackups : 20,
        maxDirs: Number.isFinite(stored?.maxDirs) ? stored.maxDirs : 2000,
        view: {
          showRemoved: typeof stored?.view?.showRemoved === 'boolean' ? stored.view.showRemoved : true,
        },
        confirm: {
          adopt: readFlag(stored?.confirm, 'adopt', null),
          disable: readFlag(stored?.confirm, 'disable', null),
          overwrite: readFlag(stored?.confirm, 'overwrite', null),
          backups: readFlag(stored?.confirm, 'backups', null),
        },
      }
    } catch {
      this.settings = {
        depth: 6,
        ignore: [],
        pins: [],
        keepBackups: 20,
        maxDirs: 2000,
        view: { showRemoved: true },
        confirm: { adopt: true, disable: true, overwrite: true, backups: true },
      }
    }
    const entries = await fsp.readdir(this.libraryDir, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory() || !ID_RE.test(entry.name)) continue
      const card = await this.loadCard(entry.name)
      if (card) this.cards.set(card.id, card)
    }
    return this
  }

  /** v1 stored every card in state.json; v2 keeps one file per card. */
  async migrateLegacy() {
    let raw = null
    try {
      raw = await fsp.readFile(this.legacyStatePath, 'utf8')
    } catch {
      return
    }
    let parsed = null
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cards)) return
    for (const legacy of parsed.cards) {
      const id = typeof legacy.id === 'string' && ID_RE.test(legacy.id) ? legacy.id : newId()
      if (this.cards.has(id)) continue
      const body = cleanBody(legacy.body)
      const meta = {
        version: LIBRARY_VERSION,
        id,
        name: cleanName(legacy.title),
        description: '',
        tags: cleanTags([...(Array.isArray(legacy.labels) ? legacy.labels : []), 'from-v1']),
        hash: hashOf(body),
        size: Buffer.byteLength(body, 'utf8'),
        createdAt: Number.isFinite(legacy.createdAt) ? legacy.createdAt : Date.now(),
        updatedAt: Date.now(),
      }
      await this.writeCardFiles(meta, body)
      this.cards.set(id, meta)
    }
    const done = `${this.legacyStatePath}.migrated-${Date.now()}`
    await fsp.rename(this.legacyStatePath, done).catch(() => {})
  }

  async writeCardFiles(meta, body) {
    const dir = path.join(this.libraryDir, meta.id)
    await fsp.mkdir(dir, { recursive: true })
    const bodyPath = path.join(dir, 'AGENTS.md')
    const tmp = `${bodyPath}.tmp-${process.pid}-${Date.now()}`
    await fsp.writeFile(tmp, body, 'utf8')
    await fsp.rename(tmp, bodyPath)
    const metaPath = path.join(dir, 'meta.json')
    const metaTmp = `${metaPath}.tmp-${process.pid}-${Date.now()}`
    await fsp.writeFile(metaTmp, `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
    await fsp.rename(metaTmp, metaPath)
  }

  async loadCard(id) {
    const dir = path.join(this.libraryDir, id)
    let body = ''
    let meta = null
    try {
      body = await fsp.readFile(path.join(dir, 'AGENTS.md'), 'utf8')
    } catch {
      return null
    }
    try {
      meta = JSON.parse(await fsp.readFile(path.join(dir, 'meta.json'), 'utf8'))
    } catch {
      meta = null
    }
    const normalizedBody = cleanBody(body)
    if (normalizedBody !== body) this.healed.push(id)
    return {
      version: LIBRARY_VERSION,
      id,
      name: cleanName(meta?.name, id),
      description: cleanDescription(meta?.description),
      tags: cleanTags(meta?.tags),
      hash: hashOf(normalizedBody),
      size: Buffer.byteLength(normalizedBody, 'utf8'),
      // Persisted by reorder(); without it every reload fell back to createdAt
      // and the user's drag order was lost.
      order: Number.isFinite(meta?.order) ? meta.order : (Number.isFinite(meta?.createdAt) ? meta.createdAt : Date.now()),
      createdAt: Number.isFinite(meta?.createdAt) ? meta.createdAt : Date.now(),
      updatedAt: Number.isFinite(meta?.updatedAt) ? meta.updatedAt : Date.now(),
    }
  }

  async body(id) {
    if (!this.cards.has(id)) return null
    try {
      return cleanBody(await fsp.readFile(path.join(this.libraryDir, id, 'AGENTS.md'), 'utf8'))
    } catch {
      return null
    }
  }

  list() {
    return [...this.cards.values()].sort((a, b) => (a.order - b.order) || (a.createdAt - b.createdAt))
  }

  get(id) {
    return this.cards.get(id)
  }

  async create(input = {}) {
    const now = Date.now()
    const body = cleanBody(input.body)
    const maxOrder = Math.max(0, ...[...this.cards.values()].map((card) => (Number.isFinite(card.order) ? card.order : 0)))
    const meta = {
      version: LIBRARY_VERSION,
      id: newId(),
      order: maxOrder + 10,
      name: cleanName(input.name),
      description: cleanDescription(input.description),
      tags: cleanTags(input.tags),
      hash: hashOf(body),
      size: Buffer.byteLength(body, 'utf8'),
      createdAt: now,
      updatedAt: now,
    }
    await this.writeCardFiles(meta, body)
    this.cards.set(meta.id, meta)
    return meta
  }

  async update(id, patch = {}) {
    const existing = this.cards.get(id)
    if (!existing) return null
    const body = patch.body !== undefined ? cleanBody(patch.body) : await this.body(id)
    const next = {
      ...existing,
      name: patch.name !== undefined ? cleanName(patch.name, existing.name) : existing.name,
      description: patch.description !== undefined ? cleanDescription(patch.description) : existing.description,
      tags: patch.tags !== undefined ? cleanTags(patch.tags) : existing.tags,
      order: Number.isFinite(existing.order) ? existing.order : Date.now(),
      hash: hashOf(body ?? ''),
      size: Buffer.byteLength(body ?? '', 'utf8'),
      updatedAt: Date.now(),
    }
    await this.writeCardFiles(next, body ?? '')
    this.cards.set(id, next)
    return next
  }

  /** Persist an explicit display order; bodies are untouched. */
  async reorder(ids) {
    const ordered = (Array.isArray(ids) ? ids : []).filter((id) => this.cards.has(id))
    if (ordered.length === 0) return false
    for (let index = 0; index < ordered.length; index += 1) {
      const id = ordered[index]
      const card = this.cards.get(id)
      const body = (await this.body(id)) ?? ''
      const next = { ...card, order: index * 10, updatedAt: Date.now() }
      await this.writeCardFiles(next, body)
      this.cards.set(id, next)
    }
    return true
  }

  async duplicate(id) {
    const source = this.cards.get(id)
    if (!source) return null
    const body = (await this.body(id)) ?? ''
    return this.create({
      name: `${source.name} copy`,
      description: source.description,
      tags: source.tags,
      body,
    })
  }

  async remove(id) {
    if (!this.cards.has(id)) return false
    this.cards.delete(id)
    await fsp.rm(path.join(this.libraryDir, id), { recursive: true, force: true })
    return true
  }

  /** file → { cardId, hash, updatedAt }. The only record of which card a file holds. */
  async setBinding(file, cardId, hash = '') {
    if (cardId === null || cardId === undefined) delete this.bindings[file]
    else this.bindings[file] = { cardId, hash, updatedAt: Date.now() }
    await fsp.writeFile(this.bindingsPath, `${JSON.stringify(this.bindings, null, 2)}\n`, 'utf8')
  }

  allBindings() {
    return Object.entries(this.bindings).map(([file, entry]) => ({ file, ...entry }))
  }

  async saveSettings(patch = {}) {
    const next = {
      depth: Number.isFinite(patch.depth) ? patch.depth : this.settings.depth,
      ignore: Array.isArray(patch.ignore)
        ? patch.ignore.filter((item) => typeof item === 'string' && item.trim() !== '').map((item) => item.trim())
        : this.settings.ignore,
      pins: Array.isArray(patch.pins)
        ? patch.pins.filter((item) => typeof item === 'string' && item.trim() !== '').map((item) => path.resolve(item.trim()))
        : (Array.isArray(this.settings.pins) ? this.settings.pins : []),
      keepBackups: Number.isFinite(patch.keepBackups)
        ? Math.max(5, Math.min(100, patch.keepBackups))
        : (Number.isFinite(this.settings.keepBackups) ? this.settings.keepBackups : 20),
      maxDirs: Number.isFinite(patch.maxDirs)
        ? Math.max(200, Math.min(10000, patch.maxDirs))
        : (Number.isFinite(this.settings.maxDirs) ? this.settings.maxDirs : 2000),
      view: {
        showRemoved: patch?.view && typeof patch.view.showRemoved === 'boolean'
          ? patch.view.showRemoved
          : (this.settings.view && typeof this.settings.view.showRemoved === 'boolean' ? this.settings.view.showRemoved : true),
      },
      confirm: {
        adopt: readFlag(patch?.confirm, 'adopt', this.settings.confirm),
        disable: readFlag(patch?.confirm, 'disable', this.settings.confirm),
        overwrite: readFlag(patch?.confirm, 'overwrite', this.settings.confirm),
        backups: readFlag(patch?.confirm, 'backups', this.settings.confirm),
      },
    }
    this.settings = next
    await fsp.writeFile(this.settingsPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    return next
  }

  binding(file) {
    return this.bindings[file] || null
  }

  boundFiles(cardId) {
    return Object.entries(this.bindings)
      .filter(([, entry]) => entry.cardId === cardId)
      .map(([file]) => file)
  }

  /**
   * Snapshot one file before a write. The manifest is what makes a backup
   * restorable: the stored name alone loses the original directory.
   */
  async backupText(file, text, cardId = null) {
    if (typeof text !== 'string' || text === '') return null
    const normalized = text.replace(/\r\n?/g, '\n').replace(/\s+$/, '')
    const hash = `sha256:${crypto.createHash('sha256').update(normalized, 'utf8').digest('hex')}`
    // Content-addressed: an identical snapshot already recorded for this file
    // is the same bytes, so record nothing. This is what stops a toggle loop
    // from filling the backup list.
    if (this.backups.some((entry) => entry.file === file && entry.hash === hash)) return null

    await fsp.mkdir(this.backupDir, { recursive: true })
    const at = Date.now()
    const stamp = new Date(at).toISOString().replace(/[:.]/g, '-')
    const safe = path.basename(file).replace(/[^A-Za-z0-9._-]/g, '_')
    const stored = path.join(this.backupDir, `${stamp}-${safe}-${hash.slice(7, 15)}`)
    await fsp.writeFile(stored, text, 'utf8')
    const size = Buffer.byteLength(text, 'utf8')
    const id = `${at}-${Math.random().toString(36).slice(2, 8)}`
    this.backups.unshift({
      id,
      file,
      stored,
      at,
      size,
      hash,
      cardId: typeof cardId === 'string' ? cardId : null,
    })
    const forFile = this.backups.filter((entry) => entry.file === file)
    for (const stale of forFile.slice(Number.isFinite(this.settings.keepBackups) ? this.settings.keepBackups : 20)) {
      this.backups = this.backups.filter((entry) => entry.id !== stale.id)
      await fsp.rm(stale.stored, { force: true }).catch(() => {})
    }
    await this.saveBackups()
    this.backupTick += 1
    return stored
  }

  pins() {
    return Array.isArray(this.settings.pins) ? this.settings.pins : []
  }

  async setPins(list) {
    await this.saveSettings({ pins: Array.isArray(list) ? list : [] })
  }

  /** Keep a location visible after its file is gone; no empty file needed. */
  async pinLocation(file) {
    const target = path.resolve(file)
    const pins = this.pins()
    if (pins.some((item) => item.toLowerCase() === target.toLowerCase())) return
    await this.saveSettings({ pins: [...pins, target] })
  }

  async unpinLocation(file) {
    const target = path.resolve(file).toLowerCase()
    const pins = this.pins()
    if (!pins.some((item) => item.toLowerCase() === target)) return
    await this.saveSettings({ pins: pins.filter((item) => item.toLowerCase() !== target) })
  }

  async saveBackups() {
    await fsp.writeFile(this.backupsPath, `${JSON.stringify(this.backups, null, 2)}\n`, 'utf8')
  }

  async removeBackup(id) {
    const entry = this.findBackup(id)
    if (!entry) return false
    this.backups = this.backups.filter((item) => item.id !== id)
    await this.saveBackups()
    await fsp.rm(entry.stored, { force: true }).catch(() => {})
    return true
  }

  /** Files on disk that the manifest does not know: pre-manifest backups. */
  async orphanBackups() {
    let names = []
    try {
      names = await fsp.readdir(this.backupDir)
    } catch {
      return []
    }
    const known = new Set(this.backups.map((entry) => path.basename(entry.stored).toLowerCase()))
    const orphans = []
    for (const name of names) {
      if (known.has(name.toLowerCase())) continue
      const info = await fsp.stat(path.join(this.backupDir, name)).catch(() => null)
      if (!info || !info.isFile()) continue
      orphans.push({ name, size: info.size, at: info.mtimeMs })
    }
    return orphans.sort((left, right) => right.at - left.at)
  }

  async purgeOrphans() {
    const orphans = await this.orphanBackups()
    for (const orphan of orphans) {
      await fsp.rm(path.join(this.backupDir, orphan.name), { force: true }).catch(() => {})
    }
    return orphans.length
  }

  listBackups() {
    return this.backups.slice().sort((left, right) => right.at - left.at)
  }

  findBackup(id) {
    return this.backups.find((entry) => entry.id === id)
  }
}




