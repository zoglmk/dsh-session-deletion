import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { scanOrphanAttachments } from '../session-deletion.js'

const OLD = new Date(Date.now() - 48 * 60 * 60 * 1000)

function fakeContext(sessionRoot, attachmentRoot) {
  return {
    get(name) {
      if (name === 'config') {
        return { resolveConfigByPackage: () => ({ root: sessionRoot }) }
      }
      if (name === 'attachments') return { root: attachmentRoot }
      return undefined
    },
    sessions: { list: () => [] },
  }
}

async function putObject(root, hex, bytes, mtime) {
  const directory = path.join(root, 'objects', hex.slice(0, 2))
  await mkdir(directory, { recursive: true })
  const file = path.join(directory, hex)
  await writeFile(file, bytes)
  if (mtime !== undefined) await utimes(file, mtime, mtime)
  return `sha256:${hex}`
}

test('orphan scan reads raw session storage and protects recent objects', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-session-deletion-test-'))
  try {
    const sessionRoot = path.join(dir, 'sessions')
    const attachmentRoot = path.join(dir, 'attachments')
    const referenced = 'a'.repeat(64)
    const orphan = 'b'.repeat(64)
    const recent = 'c'.repeat(64)
    const session = path.join(sessionRoot, 'work', 'session-one')
    await mkdir(session, { recursive: true })
    await writeFile(
      path.join(session, 'session.v4.jsonl.zstd'),
      zstdCompressSync(Buffer.from(`${JSON.stringify({ attachmentId: `sha256:${referenced}` })}\n`)),
    )
    await putObject(attachmentRoot, referenced, 'referenced', OLD)
    await putObject(attachmentRoot, orphan, 'orphan', OLD)
    await putObject(attachmentRoot, recent, 'recent')

    const result = await scanOrphanAttachments(fakeContext(sessionRoot, attachmentRoot))
    assert.deepEqual(result.ids, [`sha256:${orphan}`])
    assert.equal(result.storedCount, 3)
    assert.equal(result.referencedCount, 1)
    assert.equal(result.skippedRecent, 1)
    assert.equal(result.bytes, 6)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('orphan scan fails closed when a compressed log cannot be decoded', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dsh-session-deletion-test-'))
  try {
    const sessionRoot = path.join(dir, 'sessions')
    const attachmentRoot = path.join(dir, 'attachments')
    const session = path.join(sessionRoot, 'work', 'broken-session')
    await mkdir(session, { recursive: true })
    await writeFile(path.join(session, 'session.v4.jsonl.zstd'), Buffer.from('not a zstd frame'))
    await putObject(attachmentRoot, 'd'.repeat(64), 'object', OLD)
    await assert.rejects(
      scanOrphanAttachments(fakeContext(sessionRoot, attachmentRoot)),
      /cannot decode compressed session log/,
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('orphan scan refuses a backend with no JSONL root', async () => {
  await assert.rejects(
    scanOrphanAttachments({
      get: name => (name === 'attachments' ? { root: path.join(tmpdir(), 'unused-attachments') } : undefined),
      sessions: { list: () => [] },
    }),
    /没有可扫描的 JSONL 目录/,
  )
})
