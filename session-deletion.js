/**
 * Session deletion core for @local/dsh-session-deletion.
 *
 * DSH's session-persistence seam is append-only and exposes no delete API.
 * This module removes the durable session directory directly, then removes
 * the session's derived records. It accepts a Cordis Host context so the
 * HTTP entry point and tests can share one implementation.
 */

import { promises as fs } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { zstdDecompressSync } from 'node:zlib'
import path from 'node:path'

/** A deletion failure that the HTTP layer can map to a stable response. */
export class SessionDeletionError extends Error {
  /**
   * @param {string} code machine-readable error code.
   * @param {string} message text safe to show to the user.
   * @param {number} status HTTP status.
   */
  constructor(code, message, status = 500) {
    super(message)
    this.name = 'SessionDeletionError'
    this.code = code
    this.status = status
  }
}

/** Whether a value is one session id accepted by this plugin. */
export function isValidSessionId(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 200
    && !/[\u0000-\u001f\u007f/\\]/.test(value)
}

/**
 * Runtime feature probe for the Host APIs the destructive paths depend on.
 * A later DSH release that changes these seams fails before any mutation.
 */
export function checkHostCompatibility(ctx) {
  const issues = []
  const requireMethod = (service, name, method) => {
    if (service === undefined || service === null) issues.push(`${name} service is unavailable`)
    else if (typeof service[method] !== 'function') issues.push(`${name}.${method}() is unavailable`)
  }
  requireMethod(ctx.sessionPersistence, 'sessionPersistence', 'stat')
  requireMethod(ctx.sessions, 'sessions', 'get')
  requireMethod(ctx.sessions, 'sessions', 'list')
  if (typeof ctx.storageDomain?.get !== 'function') issues.push('storageDomain.get() is unavailable')
  if (sessionPersistenceRoot(ctx) === undefined) issues.push('JSONL session persistence root is unavailable')
  return { ok: issues.length === 0, issues }
}

const ATTACHMENT_ID = /^sha256:[0-9a-f]{64}$/u
const HASH_WITH_PREFIX = /^sha256:([0-9a-f]{64})$/u

/**
 * Recursively collect attachment ids from session event data.
 * @param {unknown} value event data (or any nested value).
 * @param {Set<string>} out accumulator.
 * @returns {Set<string>} the accumulator.
 */
export function collectAttachmentIds(value, out = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectAttachmentIds(item, out)
    return out
  }
  if (value === null || typeof value !== 'object') return out
  for (const [key, child] of Object.entries(value)) {
    if (key === 'attachmentId' && typeof child === 'string' && ATTACHMENT_ID.test(child)) {
      out.add(child)
    } else if (child !== null && typeof child === 'object') {
      collectAttachmentIds(child, out)
    }
  }
  return out
}

/**
 * Pick subagent descendants out of a session lineage tree. Ordinary forks,
 * side conversations, and rewind children are independent sessions and are
 * deliberately not cascaded.
 * @param {readonly any[]} nodes `SessionLineageTrace.descendants`.
 * @param {Set<string>} out accumulator.
 * @returns {Set<string>} descendant subagent session ids.
 */
export function collectSubagentIds(nodes, out = new Set()) {
  for (const node of nodes ?? []) {
    if (node?.session?.header?.origin === 'subagent') {
      const id = node.session.header.id
      if (typeof id === 'string') out.add(id)
      collectSubagentIds(node.descendants, out)
    }
  }
  return out
}

/**
 * Whether `child` is inside `root` (not equal to it and not outside it).
 * @param {string} root absolute root path.
 * @param {string} child absolute candidate path.
 * @returns {boolean} whether the candidate is contained.
 */
export function isInside(root, child) {
  const relative = path.relative(path.resolve(root), path.resolve(child))
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

function shortError(error) {
  const text = error instanceof Error ? error.message : String(error)
  return text.length > 300 ? `${text.slice(0, 297)}…` : text
}

async function warning(warnings, label, operation) {
  try {
    return await operation()
  } catch (error) {
    warnings.push(`${label}: ${shortError(error)}`)
    return undefined
  }
}

function sessionHash(id, length) {
  return createHash('sha256').update(id).digest('hex').slice(0, length)
}

/** Read a session's raw events through the query service, falling back to a persistence read handle. */
async function readEventsForDeletion(ctx, id) {
  const query = ctx.get('sessionQuery')
  if (query !== undefined && typeof query.readSession === 'function') {
    try {
      const snapshot = await query.readSession(id)
      return snapshot.events
    } catch {
      // Fall through to the persistence seam; both read the same log.
    }
  }
  const handle = await ctx.sessionPersistence.open(id, 'read')
  try {
    const result = await handle.read()
    return [...result.events]
  } finally {
    await handle.close()
  }
}

async function collectTargetIds(ctx, sessionId) {
  const ids = [sessionId]
  const query = ctx.get('sessionQuery')
  if (query === undefined || typeof query.traceSession !== 'function') return ids
  let trace
  try {
    trace = await query.traceSession(sessionId)
  } catch (error) {
    if (error instanceof Error && /not found/u.test(error.message)) return ids
    throw new SessionDeletionError(
      'lineage-failed',
      `无法读取会话的关联信息：${shortError(error)}`,
      500,
    )
  }
  for (const id of collectSubagentIds(trace.descendants)) {
    if (!ids.includes(id)) ids.push(id)
  }
  return ids
}

/** Find the session-persistence root through the active backend's public config or private field. */
function sessionPersistenceRoot(ctx) {
  const candidates = []
  try {
    const config = ctx.get('config')
    if (config !== undefined && typeof config.resolveConfigByPackage === 'function') {
      candidates.push(config.resolveConfigByPackage('@deepseek-ai/dsh-session-persistence-jsonl')?.root)
    }
  } catch {
    // Optional diagnostic: absence still leaves the snapshot location as authority.
  }
  try {
    candidates.push(ctx.sessionPersistence?.root)
    candidates.push(ctx.sessionPersistence?.config?.root)
  } catch {
    // Ignore unavailable backend internals.
  }
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && path.isAbsolute(candidate)) return path.resolve(candidate)
  }
  return undefined
}

async function assertSafeSessionDirectory(ctx, dir) {
  const root = sessionPersistenceRoot(ctx)
  if (root === undefined) {
    throw new SessionDeletionError(
      'unsupported-backend',
      '当前会话存储没有可验证的 JSONL 目录，拒绝删除。',
      500,
    )
  }
  const original = await fs.lstat(dir)
  if (original.isSymbolicLink() || !original.isDirectory()) {
    throw new SessionDeletionError('unsafe-path', '拒绝删除：会话路径不是安全的目录。', 500)
  }
  let realRoot
  let realDirectory
  try {
    realRoot = await fs.realpath(root)
    realDirectory = await fs.realpath(dir)
  } catch (error) {
    throw new SessionDeletionError('unsafe-path', `无法确认会话目录：${shortError(error)}`, 500)
  }
  if (!isInside(realRoot, realDirectory)) {
    throw new SessionDeletionError(
      'unsafe-path',
      '拒绝删除：会话目录不在会话存储根目录内。',
      500,
    )
  }
}

/** Find a session directory by its basename when a snapshot has no location. */
async function findStoredSessionDirectory(ctx, id) {
  const root = sessionPersistenceRoot(ctx)
  if (root === undefined) return undefined
  const pending = [{ directory: root, depth: 0 }]
  while (pending.length > 0) {
    const { directory, depth } = pending.pop()
    let entries
    try {
      entries = await fs.readdir(directory, { withFileTypes: true })
    } catch (error) {
      if (error?.code === 'ENOENT') continue
      throw error
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const candidate = path.join(directory, entry.name)
      if (entry.name === id) return candidate
      if (depth < 2) pending.push({ directory: candidate, depth: depth + 1 })
    }
  }
  return undefined
}

/**
 * Stop one live Agent, close its session data, and detach both registries.
 * This follows the same ordered teardown as the Agent loop's own lifecycle
 * effect; the loop-owned disposer is not exposed through the public Agent API.
 */
async function shutdownLiveSession(ctx, id, warnings) {
  const agents = ctx.get('agents')
  const sessions = ctx.sessions
  const agent = agents?.get?.(id)
  if (agent !== undefined) {
    try {
      agent.cancel({ kind: 'disposed' }, { keepInbox: true })
    } catch (error) {
      warnings.push(`cancel ${id}: ${shortError(error)}`)
    }
    await withTimeout(agent.whenIdle(), 30_000, `等待会话 ${id} 停止超时。请稍后重试。`)
    if (agent.scope !== undefined && typeof agent.scope.dispose === 'function') {
      try {
        await agent.scope.dispose()
      } catch (error) {
        warnings.push(`scope ${id}: ${shortError(error)}`)
      }
    }
    const data = agent.session?.data
    if (data !== undefined && typeof data.close === 'function') {
      try {
        await data.close()
      } catch (error) {
        throw new SessionDeletionError(
          'close-failed',
          `无法安全关闭会话 ${id}：${shortError(error)}`,
          500,
        )
      }
    }
    try {
      const entry = agents.store?.get?.(id)
      if (entry !== undefined && entry.agent === agent) {
        if (typeof agents.detachEntered === 'function') agents.detachEntered(entry)
        else agents.store.delete(id)
      }
    } catch (error) {
      warnings.push(`detach agent ${id}: ${shortError(error)}`)
    }
  }

  try {
    const entry = sessions.store?.get?.(id)
    if (entry !== undefined) {
      if (typeof entry.detach === 'function') entry.detach()
      else sessions.store.delete(id)
    }
  } catch (error) {
    warnings.push(`detach session ${id}: ${shortError(error)}`)
  }
}

/** Reject after `ms` when the supplied promise has not settled. */
async function withTimeout(promise, ms, message) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new SessionDeletionError('shutdown-timeout', message, 409))
        }, ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** Remove a session from its workspace's durable membership, archive/pin sets, and in-memory index. */
async function cleanupWorkspace(ctx, id, warnings) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return
  await warning(warnings, `workspace unarchive ${id}`, () => registry.unarchiveSession(id))
  await warning(warnings, `workspace unpin ${id}`, () => registry.unpinSession(id))
  let entities = []
  try {
    entities = [...registry.list()]
  } catch (error) {
    warnings.push(`workspace list: ${shortError(error)}`)
  }
  for (const entity of entities) {
    try {
      if (entity.sessionIds.includes(id) && typeof entity.detachSession === 'function') {
        await entity.detachSession(id)
      }
    } catch (error) {
      warnings.push(`workspace detach ${id}: ${shortError(error)}`)
    }
  }
  // The registry's private header index is also an in-memory cache. After a
  // restart it is rebuilt from the remaining store; clearing it now avoids a
  // deleted id surviving in this process as an "known" session.
  for (const key of ['headers', 'sessionPaths', 'missingSessionPaths', 'invalidSessionPaths']) {
    try {
      registry[key]?.delete?.(id)
    } catch {
      // Best effort: the durable membership is the authority.
    }
  }
  try {
    const state = registry.state
    if (state !== undefined) {
      const archived = state.archivedSessionIds?.includes(id)
      const pinned = state.pinnedSessionIds?.includes(id)
      if (archived || pinned) {
        await registry.setState({
          ...state,
          archivedSessionIds: state.archivedSessionIds.filter(value => value !== id),
          pinnedSessionIds: state.pinnedSessionIds.filter(value => value !== id),
        })
      }
    }
  } catch (error) {
    warnings.push(`workspace state ${id}: ${shortError(error)}`)
  }
}

async function cleanupProjectionCache(ctx, id, warnings) {
  let domain
  try {
    domain = ctx.storageDomain.get('session_projcache')
  } catch (error) {
    warnings.push(`projection domain: ${shortError(error)}`)
    return
  }
  if (domain === undefined) return
  try {
    await domain.table('sessions').delete(id)
  } catch (error) {
    warnings.push(`projection cache ${id}: ${shortError(error)}`)
  }
}

async function cleanupSpill(ctx, id, warnings) {
  const roots = new Set()
  const configured = ctx.get('spillStore')?.root
  if (typeof configured === 'string') roots.add(path.resolve(configured))
  try {
    for (const entry of await fs.readdir(tmpdir(), { withFileTypes: true })) {
      if (entry.isDirectory() && /^dsh-spill-[A-Za-z0-9]{6}$/u.test(entry.name)) {
        roots.add(path.join(tmpdir(), entry.name))
      }
    }
  } catch {
    // The configured root is still cleaned when tmpdir enumeration is unavailable.
  }
  for (const root of roots) {
    const dir = path.join(root, `session-${sessionHash(id, 12)}`)
    try {
      const stat = await fs.lstat(dir)
      if (stat.isSymbolicLink() || !stat.isDirectory()) continue
      await fs.rm(dir, { recursive: true, force: true })
    } catch (error) {
      if (error?.code !== 'ENOENT') warnings.push(`spill ${id}: ${shortError(error)}`)
    }
  }
}

function officeOutputRoot(ctx) {
  const candidates = []
  try {
    const config = ctx.get('config')
    if (config !== undefined && typeof config.resolveConfigByPackage === 'function') {
      candidates.push(config.resolveConfigByPackage('@deepseek-ai/dsh-office-kit')?.outputDirectory)
    }
  } catch {
    // Optional service: fall back to the store instance below.
  }
  try {
    candidates.push(ctx.get('officeKit')?.outputs?.options?.root)
  } catch {
    // Ignore unavailable internals.
  }
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && path.isAbsolute(candidate)) return path.resolve(candidate)
  }
  return undefined
}

async function cleanupOfficeOutputs(ctx, id, warnings) {
  try {
    const store = ctx.get('officeKit')?.outputs
    if (store !== undefined) {
      if (typeof store.releaseNow === 'function') await store.releaseNow(id)
      else if (typeof store.release === 'function') await store.release(id)
    }
  } catch (error) {
    warnings.push(`office release ${id}: ${shortError(error)}`)
  }
  const root = officeOutputRoot(ctx)
  if (root === undefined) return
  const dir = path.join(root, `session-${sessionHash(id, 24)}`)
  try {
    await fs.rm(dir, { recursive: true, force: true })
  } catch (error) {
    warnings.push(`office outputs ${id}: ${shortError(error)}`)
  }
}

async function cleanupAutoResumeMarker(ctx, id, warnings) {
  try {
    const domain = ctx.storageDomain.get('session_auto_resume')
    if (domain !== undefined) await domain.table('running').delete(id)
  } catch (error) {
    warnings.push(`auto-resume marker ${id}: ${shortError(error)}`)
  }
}

async function cleanupStatusRecord(ctx, id) {
  try {
    const records = ctx.get('sessionStatus')?.records
    if (records !== undefined && typeof records.delete === 'function') records.delete(id)
  } catch {
    // In-memory only; losing this cleanup costs nothing durable.
  }
}

/** Return candidate attachments that no remaining session references. */
async function unreferencedAttachments(ctx, candidates, warnings) {
  if (candidates.size === 0) return []
  let referenced
  try {
    referenced = await collectAllSessionAttachmentIds(ctx)
  } catch (error) {
    warnings.push(`attachments kept: ${shortError(error)}`)
    return []
  }
  return [...candidates].filter(candidate => !referenced.has(candidate))
}

function decodeStoredSessionLog(filePath, buffer) {
  const looksCompressed = buffer.length >= 4
    && buffer[0] === 0x28 && buffer[1] === 0xB5 && buffer[2] === 0x2F && buffer[3] === 0xFD
  if (filePath.toLowerCase().endsWith('.zstd') || looksCompressed) {
    try {
      return zstdDecompressSync(buffer).toString('utf8')
    } catch (error) {
      // Never search compressed bytes as plaintext: that silently produces
      // zero references and makes the caller treat used attachments as orphans.
      throw new Error(`cannot decode compressed session log ${filePath}: ${shortError(error)}`)
    }
  }
  return buffer.toString('utf8')
}

/** Conservative attachment-id scan used when the validated session read fails. */
async function scanSessionForAttachmentReferences(ctx, id) {
  const found = new Set()
  try {
    const live = ctx.sessions.get(id)
    if (live !== undefined && typeof live.snapshotEvents === 'function') {
      collectAttachmentIds(live.snapshotEvents(), found)
    }
  } catch {
    // The stored copy below is the fallback authority.
  }
  const snapshot = await ctx.sessionPersistence.stat(id)
  if (snapshot?.location?.path === undefined) {
    if (found.size > 0) return found
    throw new Error('no readable session location')
  }
  const buffer = await fs.readFile(snapshot.location.path)
  const text = decodeStoredSessionLog(snapshot.location.path, buffer)
  for (const match of text.matchAll(/sha256:[0-9a-f]{64}/gu)) found.add(match[0])
  return found
}

/** Add attachment ids from target logs, using a raw fallback for legacy logs. */
async function collectCandidateAttachments(ctx, ids, candidates, warnings) {
  let incomplete = false
  for (const id of ids) {
    try {
      collectAttachmentIds(await readEventsForDeletion(ctx, id), candidates)
    } catch (error) {
      // Old format generations may be refused by the normal validated reader.
      // A raw scan keeps their attachment ids participating in cleanup; any
      // failure keeps all candidate attachments rather than risking a false delete.
      try {
        for (const attachmentId of await scanSessionForAttachmentReferences(ctx, id)) {
          candidates.add(attachmentId)
        }
      } catch {
        incomplete = true
        warnings.push(`attachment scan ${id}: ${shortError(error)}`)
      }
    }
  }
  return incomplete
}

async function removeAttachments(ctx, ids, warnings) {
  if (ids.length === 0) return 0
  const attachments = ctx.get('attachments')
  const root = attachments?.root
  if (typeof root !== 'string' || !path.isAbsolute(root)) {
    warnings.push('attachments kept: attachment store root is unavailable')
    return 0
  }
  let removed = 0
  for (const id of ids) {
    const match = HASH_WITH_PREFIX.exec(id)
    if (match === null) continue
    const hex = match[1]
    const targets = [
      path.join(root, 'objects', hex.slice(0, 2), hex),
      path.join(root, 'file-objects', hex.slice(0, 2), hex),
      path.join(root, 'files', hex.slice(0, 2), hex),
    ]
    let any = false
    for (const target of targets) {
      try {
        const exists = await fs.lstat(target).then(() => true, error => {
          if (error?.code === 'ENOENT') return false
          throw error
        })
        if (!exists) continue
        await fs.rm(target, { recursive: true, force: true })
        any = true
      } catch (error) {
        warnings.push(`attachment ${id}: ${shortError(error)}`)
      }
    }
    if (any) removed += 1
  }
  if (removed > 0) {
    const dshHome = path.dirname(path.dirname(root))
    // Request-image bytes are a deterministic derived cache keyed by a hash
    // over several inputs. Dropping the cache is safe; it is regenerated.
    const cache = path.join(dshHome, 'cache', 'attachments', 'request-images')
    await warning(warnings, 'attachment request cache', () => fs.rm(cache, { recursive: true, force: true }))
  }
  return removed
}

async function listStoredAttachments(ctx) {
  const root = ctx.get('attachments')?.root
  if (typeof root !== 'string' || !path.isAbsolute(root)) {
    throw new SessionDeletionError('attachments-unavailable', '无法定位本地附件存储。', 500)
  }
  const stored = new Map()
  for (const subdirectory of ['objects', 'file-objects']) {
    const directory = path.join(root, subdirectory)
    let prefixes
    try {
      prefixes = await fs.readdir(directory, { withFileTypes: true })
    } catch (error) {
      if (error?.code === 'ENOENT') continue
      throw error
    }
    for (const prefix of prefixes) {
      if (!prefix.isDirectory() || !/^[0-9a-f]{2}$/u.test(prefix.name)) continue
      const entries = await fs.readdir(path.join(directory, prefix.name), { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isFile() || !/^[0-9a-f]{64}$/u.test(entry.name)) continue
        const id = `sha256:${entry.name}`
        if (stored.has(id)) continue
        const stat = await fs.stat(path.join(directory, prefix.name, entry.name))
        stored.set(id, { bytes: stat.size, mtimeMs: stat.mtimeMs })
      }
    }
  }
  return stored
}

/**
 * Union every attachment id referenced by a currently stored or live session.
 *
 * This deliberately walks the persistence root instead of trusting
 * sessionQuery.listSessions(): the JSONL list silently skips session headers
 * that the current validator cannot read, and such a session would otherwise
 * contribute zero references and make its attachments look like orphans.
 * A corrupt compressed log aborts the scan instead of being read as text.
 */
async function collectAllSessionAttachmentIds(ctx) {
  const root = sessionPersistenceRoot(ctx)
  if (root === undefined) {
    throw new SessionDeletionError(
      'unsupported-backend',
      '当前会话存储没有可扫描的 JSONL 目录，无法确认附件引用；未删除任何附件。',
      500,
    )
  }
  const referenced = new Set()
  const visit = async (directory) => {
    const entries = await fs.readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        await visit(entryPath)
        continue
      }
      if (!entry.isFile()) continue
      if (!entry.name.endsWith('.jsonl') && !entry.name.endsWith('.jsonl.zstd')) continue
      const buffer = await fs.readFile(entryPath)
      const text = decodeStoredSessionLog(entryPath, buffer)
      for (const match of text.matchAll(/sha256:[0-9a-f]{64}/gu)) referenced.add(match[0])
    }
  }
  await visit(root)
  // Live snapshots cover events that have not been flushed to a log yet.
  for (const session of ctx.sessions.list()) {
    try {
      if (typeof session.snapshotEvents === 'function') {
        collectAttachmentIds(session.snapshotEvents(), referenced)
      }
    } catch {
      // The list-based read above remains authoritative.
    }
  }
  return referenced
}

const ORPHAN_ATTACHMENT_GRACE_MS = 24 * 60 * 60 * 1000

/**
 * Find stored attachments that no current session log references.
 * @param {any} ctx Host context.
 * @returns {Promise<{ids: string[], bytes: number, storedCount: number, referencedCount: number}>}
 */
export async function scanOrphanAttachments(ctx) {
  const stored = await listStoredAttachments(ctx)
  const referenced = await collectAllSessionAttachmentIds(ctx)
  const ids = []
  let bytes = 0
  let skippedRecent = 0
  const now = Date.now()
  for (const [id, metadata] of stored) {
    if (referenced.has(id)) continue
    if (now - metadata.mtimeMs < ORPHAN_ATTACHMENT_GRACE_MS) {
      skippedRecent += 1
      continue
    }
    ids.push(id)
    bytes += metadata.bytes
  }
  ids.sort()
  return { ids, bytes, storedCount: stored.size, referencedCount: referenced.size, skippedRecent }
}

/**
 * Delete every stored attachment that no current session log references.
 * @param {any} ctx Host context.
 * @returns {Promise<{ids: string[], bytes: number, storedCount: number, referencedCount: number, removed: number, warnings: string[]}>}
 */
export async function cleanupOrphanAttachments(ctx) {
  const scan = await scanOrphanAttachments(ctx)
  const warnings = []
  const removed = await removeAttachments(ctx, scan.ids, warnings)
  return { ...scan, removed, warnings }
}

/**
 * Permanently remove a session and everything that belongs to it.
 * @param {any} ctx Cordis Host context hosting the relevant services.
 * @param {string} sessionId target session id.
 * @param {{ cleanupAttachments?: boolean }} [options] whether to clean unreferenced attachments.
 * @returns {Promise<{sessionId: string, removedSessionIds: string[], attachmentsDeleted: number, warnings: string[]}>}
 */
export async function deleteSession(ctx, sessionId, options = {}) {
  if (!isValidSessionId(sessionId)) {
    throw new SessionDeletionError('invalid-session-id', '会话标识无效。', 400)
  }
  const compatibility = checkHostCompatibility(ctx)
  if (!compatibility.ok) {
    throw new SessionDeletionError(
      'incompatible-runtime',
      `当前 DSH 版本与删除插件不兼容：${compatibility.issues.join('; ')}`,
      501,
    )
  }
  const exists = await ctx.sessionPersistence.stat(sessionId)
  const live = ctx.get('agents')?.get?.(sessionId) !== undefined || ctx.sessions.get(sessionId) !== undefined
  if (exists === undefined && !live) {
    throw new SessionDeletionError('not-found', '找不到这个会话，可能已经被删除。', 404)
  }
  if (sessionPersistenceRoot(ctx) === undefined) {
    throw new SessionDeletionError(
      'unsupported-backend',
      '当前会话存储不是可验证的 JSONL 目录后端，本插件不会删除它。',
      501,
    )
  }

  const ids = await collectTargetIds(ctx, sessionId)
  const warnings = []
  const cleanupAttachments = options.cleanupAttachments !== false

  // Read candidate attachment ids from every target log before any teardown.
  const candidates = new Set()
  let attachmentScanIncomplete = cleanupAttachments
    ? await collectCandidateAttachments(ctx, ids, candidates, warnings)
    : false

  for (const id of ids) await shutdownLiveSession(ctx, id, warnings)

  // A parent may have spawned another subagent between the lineage trace and
  // the cancellation. Re-trace after the first shutdown until it is stable.
  for (let round = 0; round < 3; round += 1) {
    let traced
    try {
      traced = await collectTargetIds(ctx, sessionId)
    } catch (error) {
      warnings.push(`lineage re-check: ${shortError(error)}`)
      break
    }
    const added = traced.filter(id => !ids.includes(id))
    if (added.length === 0) break
    ids.push(...added)
    if (cleanupAttachments) {
      if (await collectCandidateAttachments(ctx, added, candidates, warnings)) {
        attachmentScanIncomplete = true
      }
    }
    for (const id of added) await shutdownLiveSession(ctx, id, warnings)
  }

  // Re-read the snapshots after shutdown. A closed write handle has flushed
  // every durable event, and its snapshot names the physical generation(s).
  const directories = new Set()
  for (const id of ids) {
    let snapshot
    try {
      snapshot = await ctx.sessionPersistence.stat(id)
    } catch (error) {
      throw new SessionDeletionError(
        'delete-unverified',
        `无法确认会话 ${id} 的存储状态，未继续清理：${shortError(error)}`,
        500,
      )
    }
    let dir
    if (snapshot?.location?.path !== undefined) {
      dir = path.dirname(snapshot.location.path)
    } else {
      // A legacy persistence snapshot may omit location. Only accept that
      // case after an independent directory walk confirms no durable log.
      dir = await findStoredSessionDirectory(ctx, id)
    }
    if (dir === undefined) continue
    try {
      await assertSafeSessionDirectory(ctx, dir)
      directories.add(dir)
    } catch (error) {
      throw error instanceof SessionDeletionError
        ? error
        : new SessionDeletionError('unsafe-path', `无法确认会话目录：${shortError(error)}`, 500)
    }
  }

  for (const dir of directories) {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 2, retryDelay: 30 })
    try {
      await fs.lstat(dir)
      throw new SessionDeletionError('delete-failed', '会话文件仍然存在，删除未完成。', 500)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }

  for (const id of ids) {
    await cleanupWorkspace(ctx, id, warnings)
    await cleanupProjectionCache(ctx, id, warnings)
    await cleanupSpill(ctx, id, warnings)
    await cleanupOfficeOutputs(ctx, id, warnings)
    await cleanupAutoResumeMarker(ctx, id, warnings)
    await cleanupStatusRecord(ctx, id)
  }

  let attachmentsDeleted = 0
  if (cleanupAttachments && !attachmentScanIncomplete) {
    try {
      const unreferenced = await unreferencedAttachments(ctx, candidates, warnings)
      attachmentsDeleted = await removeAttachments(ctx, unreferenced, warnings)
    } catch (error) {
      warnings.push(`attachments: ${shortError(error)}`)
    }
  }

  // Cold sessions never emitted session/disposed, so publish the same
  // session-list notification the controller forwards to Clients.
  for (const id of ids) {
    try {
      ctx.emit('api-session/removed', id)
    } catch (error) {
      warnings.push(`removal notification ${id}: ${shortError(error)}`)
    }
  }

  return {
    sessionId,
    removedSessionIds: ids,
    attachmentsDeleted,
    warnings,
  }
}
