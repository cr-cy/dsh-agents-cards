import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** $DSH_HOME, falling back to ~/.dsh. */
export function resolveDshHome() {
  const configured = process.env.DSH_HOME
  if (typeof configured === 'string' && configured.trim() !== '') return path.resolve(configured.trim())
  return path.join(os.homedir(), '.dsh')
}

/** The second global instruction root: $DSH_AGENTS_HOME or ~/.agents. */
export function resolveAgentsHome() {
  const configured = process.env.DSH_AGENTS_HOME
  if (typeof configured === 'string' && configured.trim() !== '') return path.resolve(configured.trim())
  return path.join(os.homedir(), '.agents')
}

/**
 * Project root: the first ancestor holding `.git` (file or directory);
 * the working directory itself when there is none. Same rule as the harness.
 */
export async function findProjectRoot(workspaceDir) {
  const start = path.resolve(workspaceDir)
  let current = start
  for (;;) {
    try {
      await fsp.stat(path.join(current, '.git'))
      return current
    } catch {
      /* keep walking */
    }
    const parent = path.dirname(current)
    if (parent === current) return start
    current = parent
  }
}

export async function statSafe(target) {
  try {
    return await fsp.stat(target)
  } catch {
    return null
  }
}

export async function isDirectory(target) {
  const info = await statSafe(target)
  return info !== null && info.isDirectory()
}

/** Refuse writes outside the two roots we own: DSH home and the workspace chain. */
export function isInside(child, parent) {
  const relative = path.relative(path.resolve(parent), path.resolve(child))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

export const CARD_FILE_NAMES = ['AGENTS.md', 'CLAUDE.md', 'AGENTS.local.md', 'CLAUDE.local.md']
