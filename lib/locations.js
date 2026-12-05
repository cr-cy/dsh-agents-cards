import path from 'node:path'

import { CARD_FILE_NAMES, findProjectRoot, isDirectory, resolveAgentsHome, resolveDshHome } from './paths.js'

export function globalRoots() {
  const dsh = resolveDshHome()
  const roots = [{ id: 'dsh', label: 'DSH home', dir: dsh }]
  const agents = resolveAgentsHome()
  if (path.resolve(agents) !== path.resolve(dsh)) roots.push({ id: 'agents', label: 'Agents home', dir: agents })
  return roots
}

/** Directories the official loader walks: project root → working directory. */
export function projectChain(projectRoot, workspace) {
  const root = path.resolve(projectRoot)
  const cwd = path.resolve(workspace)
  const chain = [root]
  if (cwd !== root) {
    const relative = path.relative(root, cwd)
    if (relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)) {
      let current = root
      for (const part of relative.split(path.sep)) {
        if (part === '') continue
        current = path.join(current, part)
        chain.push(current)
      }
    } else {
      chain.push(cwd)
    }
  }
  return chain
}

/**
 * Every file this plugin may bind a card to. One entry per (directory, file
 * name); the same directory can carry AGENTS.md and CLAUDE.md independently.
 */
export async function listLocations(workspace, projectRoot) {
  const out = []
  for (const root of globalRoots()) {
    for (const name of ['AGENTS.md', 'CLAUDE.md']) {
      out.push({ file: path.join(root.dir, name), kind: 'global', level: root.id, dir: root.dir })
    }
  }
  const chain = projectChain(projectRoot, workspace)
  for (let index = 0; index < chain.length; index += 1) {
    const dir = chain[index]
    for (const name of CARD_FILE_NAMES) {
      out.push({ file: path.join(dir, name), kind: 'project', level: index === 0 ? 'project' : 'dir', dir })
    }
  }
  return out
}

/** The durable workspace service, when this profile has it mounted. */
export function workspaceRegistry(ctx) {
  try {
    const registry = typeof ctx?.get === 'function' ? ctx.get('workspaceRegistry') : ctx?.workspaceRegistry
    return registry && typeof registry.list === 'function' ? registry : null
  } catch {
    return null
  }
}

function samePath(left, right) {
  return path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
}

/**
 * Known workspaces, best source first:
 *  1. `ctx.workspaceRegistry` — the harness's own project list (name, canonical
 *     path, session count, durable order), the same source the session manager
 *     and the project sidebar use;
 *  2. session headers — working directories that have no workspace record yet.
 */
export function knownWorkspaces(ctx) {
  const out = []
  const seen = new Set()
  const registry = workspaceRegistry(ctx)
  if (registry !== null) {
    for (const entity of registry.list()) {
      const dir = typeof entity?.path === 'string' ? entity.path : ''
      if (dir === '') continue
      const key = dir.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        id: typeof entity.id === 'string' ? entity.id : null,
        title: typeof entity.title === 'string' && entity.title !== '' ? entity.title : path.basename(dir) || dir,
        path: dir,
        sessionCount: Array.isArray(entity.sessionIds) ? entity.sessionIds.length : 0,
        source: 'workspace',
      })
    }
  }
  try {
    const list = typeof ctx?.sessions?.list === 'function' ? ctx.sessions.list() : []
    for (const session of Array.isArray(list) ? list : []) {
      const cwd = session?.header?.cwd
      if (typeof cwd !== 'string' || cwd === '') continue
      const key = cwd.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        id: null,
        title: path.basename(cwd) || cwd,
        path: cwd,
        sessionCount: 0,
        source: 'session',
      })
    }
  } catch {
    /* the sessions service is optional */
  }
  return out
}

/**
 * Resolve the directory to work on. Order: an explicit workspace id (registry),
 * an explicit path, a `workspace` field that may be either, then the session's
 * own working directory.
 */
export async function resolveTargets(ctx, body = {}) {
  const registry = workspaceRegistry(ctx)
  let workspace = null
  let workspaceId = null
  let workspaceTitle = null

  if (typeof body.workspaceId === 'string' && body.workspaceId !== '' && registry !== null) {
    const entity = typeof registry.get === 'function' ? registry.get(body.workspaceId) : undefined
    if (entity && typeof entity.path === 'string') {
      workspace = path.resolve(entity.path)
      workspaceId = entity.id
      workspaceTitle = entity.title
    }
  }

  if (workspace === null && typeof body.workspace === 'string' && body.workspace !== '') {
    if (registry !== null && typeof registry.get === 'function') {
      const entity = registry.get(body.workspace)
      if (entity && typeof entity.path === 'string') {
        workspace = path.resolve(entity.path)
        workspaceId = entity.id
        workspaceTitle = entity.title
      }
    }
    if (workspace === null && path.isAbsolute(body.workspace) && (await isDirectory(body.workspace))) {
      workspace = path.resolve(body.workspace)
    }
  }

  if (workspace === null && typeof body.path === 'string' && body.path.trim() !== '' && path.isAbsolute(body.path)) {
    const resolved = path.resolve(body.path)
    if (await isDirectory(resolved)) workspace = resolved
  }

  if (workspace === null && typeof body.sessionId === 'string' && body.sessionId !== '') {
    const session = typeof ctx?.sessions?.get === 'function' ? ctx.sessions.get(body.sessionId) : undefined
    const cwd = session?.header?.cwd
    if (typeof cwd === 'string' && cwd !== '') workspace = path.resolve(cwd)
  }

  if (workspace === null) return null

  if (workspaceId === null && registry !== null) {
    for (const entity of registry.list()) {
      if (typeof entity?.path === 'string' && samePath(entity.path, workspace)) {
        workspaceId = entity.id
        workspaceTitle = entity.title
        break
      }
    }
  }

  const projectRoot = await findProjectRoot(workspace)
  return { workspace, projectRoot, workspaceId, workspaceTitle }
}

export { findProjectRoot }
