import test from 'node:test'
import assert from 'node:assert/strict'
import { collectAttachmentIds, collectSubagentIds, isInside, isValidSessionId } from '../session-deletion.js'

test('session id validation rejects separators and control characters', () => {
  assert.equal(isValidSessionId('session-610d8c33-022c-49ad-9430-d30c5567a836'), true)
  assert.equal(isValidSessionId('153947bd-aa63-4afb-bc2f-fcd26c8c49c9'), true)
  assert.equal(isValidSessionId(''), false)
  assert.equal(isValidSessionId('../x'), false)
  assert.equal(isValidSessionId('a\u0000b'), false)
  assert.equal(isValidSessionId(42), false)
})

test('attachments are found at any depth', () => {
  const id = 'sha256:' + 'a'.repeat(64)
  const result = collectAttachmentIds({ a: [{ b: null }, { attachment: { attachmentId: id } }] })
  assert.deepEqual([...result], [id])
})

test('unrelated hashes are ignored', () => {
  const result = collectAttachmentIds({ variantId: 'sha256:' + 'b'.repeat(64), text: 'sha256:' + 'c'.repeat(64) })
  assert.equal(result.size, 0)
})

test('only subagent descendants cascade', () => {
  const node = (id, origin, descendants = []) => ({ session: { header: { id, origin } }, descendants })
  const out = collectSubagentIds([
    node('fork', undefined, [node('fork-subagent', 'subagent')]),
    node('subagent', 'subagent', [node('nested', 'subagent')]),
  ])
  assert.deepEqual([...out].sort(), ['nested', 'subagent'])
})

test('path containment rejects the root itself and sibling prefixes', () => {
  assert.equal(isInside('/a/sessions', '/a/sessions/cwd/id'), true)
  assert.equal(isInside('/a/sessions', '/a/sessions2/cwd/id'), false)
  assert.equal(isInside('/a/sessions', '/a/sessions'), false)
  assert.equal(isInside('/a/sessions', '/etc/passwd'), false)
})
