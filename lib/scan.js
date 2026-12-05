import fsp from 'node:fs/promises'
import path from 'node:path'

import { CARD_FILE_NAMES } from './paths.js'

export const DEFAULT_IGNORES = [
  '.git',
  'node_modules',
  '.venv',
  'venv',
  'dist',
  'build',
  'out',
  'target',
  'vendor',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'coverage',
  'Pods',
  'obj',
  '.dsh',
]

export const DEFAULT_DEPTH = 6
export const MAX_DEPTH = 12
export const DEFAULT_MAX_DIRS = 2000

function clamp(value, min, max, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.floor(number)))
}

/**
 * Breadth-first scan for instruction files under a workspace.
 *
 * Bounded on purpose: instruction files are managed by hand, but the tree they
 * live in is arbitrary, so a monorepo needs a depth limit, a directory budget
 * and an ignore list before it is safe to walk from a settings page.
 */
export async function scanInstructionFiles(root, options = {}) {
  const depthLimit = clamp(options.depth, 0, MAX_DEPTH, DEFAULT_DEPTH)
  const maxDirs = clamp(options.maxDirs, 1, 20000, DEFAULT_MAX_DIRS)
  const ignore = new Set(DEFAULT_IGNORES.map((name) => name.toLowerCase()))
  for (const extra of Array.isArray(options.ignore) ? options.ignore : []) {
    if (typeof extra === 'string' && extra.trim() !== '') ignore.add(extra.trim().toLowerCase())
  }

  const found = []
  let scanned = 0
  let truncated = false
  const queue = [{ dir: root, depth: 0 }]

  while (queue.length > 0) {
    if (scanned >= maxDirs) {
      truncated = true
      break
    }
    const { dir, depth } = queue.shift()
    scanned += 1
    let entries
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue
      if (!CARD_FILE_NAMES.includes(entry.name)) continue
      found.push({ file: path.join(dir, entry.name), depth, dir })
    }
    if (depth >= depthLimit) continue
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (ignore.has(entry.name.toLowerCase())) continue
      queue.push({ dir: path.join(dir, entry.name), depth: depth + 1 })
    }
  }

  found.sort((left, right) => left.file.toLowerCase().localeCompare(right.file.toLowerCase()))
  return { entries: found, truncated, dirsScanned: scanned, depth: depthLimit, maxDirs, ignore: [...ignore] }
}

