import { CardLibrary } from './lib/store.js'
import { registerRoutes } from './lib/routes.js'

// v2 row: per-file binding, one card per instruction file
export const name = 'dsh-agents-cards'

/** webServer: same-origin routes; connection: the harness trust fence; sessions: workspace lookup. */
export const inject = ['webServer', 'connection', 'sessions']

export async function apply(ctx, config = {}) {
  const logger = typeof ctx.logger === 'function' ? ctx.logger(name) : null
  const warn = (message) => {
    if (logger && typeof logger.warn === 'function') logger.warn(message)
    else console.warn(`[dsh-agents-cards] ${message}`)
  }
  const library = new CardLibrary({ rootDir: config?.rootDir })
  try {
    await library.init()
    if (library.healed.length > 0) warn(`已清理 ${library.healed.length} 张卡片正文里的多余空白`)
  } catch (error) {
    warn(`卡片库初始化失败：${error?.message || error}`)
  }
  registerRoutes(ctx, library, { warn, budgetBytes: config?.budgetBytes })
}

