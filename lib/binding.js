import crypto from 'node:crypto'

/**
 * A card is a pure Markdown document. Nothing this plugin owns is written into
 * the file: no marker, no hash header. The binding (which card a file holds)
 * lives in the plugin's own `bindings.json`, because it is a local
 * relationship between a library card and a path, not part of the document.
 */

const LEGACY_HEADER_RE = /^<!--\s*dsh-agents-cards:card\s+id=([a-z0-9]{4,32})\s+hash=sha256:[a-f0-9]{64}\s*-->[ \t]*\r?\n?/

export function contentHash(text) {
  return `sha256:${crypto.createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex')}`
}

/** Normalized text: LF endings, no trailing whitespace. Used for hashing and writing. */
export function normalizeText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\s+$/, '')
}

/**
 * Older builds wrote a header line with the card id and hash into the file.
 * Strip it when found so an already-bound file heals back to a clean document.
 */
export function stripLegacyHeader(text) {
  const source = String(text ?? '')
  const match = LEGACY_HEADER_RE.exec(source)
  if (!match) return { cardId: null, content: source }
  return { cardId: match[1], content: source.slice(match[0].length) }
}

export const __test = { LEGACY_HEADER_RE }
