import assert from 'node:assert/strict'
import test from 'node:test'

import { contentHash, normalizeText, stripLegacyHeader } from '../lib/binding.js'

test('content is a pure document: no header, preserved verbatim', () => {
  const body = '# 手写规则\n\n- 简短直接'
  assert.equal(normalizeText(body), body)
  assert.match(contentHash(body), /^sha256:[a-f0-9]{64}$/)
})

test('normalization uses LF and drops trailing whitespace', () => {
  assert.equal(normalizeText('# a\r\n\r\n## b\r\n\r\n'), '# a\n\n## b')
  assert.equal(contentHash(normalizeText('a\n')), contentHash(normalizeText('a')))
})

test('the legacy header line is stripped and its card id recovered', () => {
  const header = `<!-- dsh-agents-cards:card id=ab12cd34 hash=${contentHash('# a')} -->\n`
  const parsed = stripLegacyHeader(`${header}# a\n`)
  assert.equal(parsed.cardId, 'ab12cd34')
  assert.equal(parsed.content, '# a\n')
})

test('plain documents have no legacy header', () => {
  const parsed = stripLegacyHeader('# a\n')
  assert.equal(parsed.cardId, null)
  assert.equal(parsed.content, '# a\n')
})

test('a fake or foreign comment is not treated as a legacy header', () => {
  const parsed = stripLegacyHeader('<!-- other-plugin:begin -->\n# a\n')
  assert.equal(parsed.cardId, null)
  assert.ok(parsed.content.startsWith('<!-- other-plugin'))
})

