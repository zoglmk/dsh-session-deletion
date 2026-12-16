/**
 * Host half of @local/dsh-session-deletion.
 *
 * The Host owns the only state-changing entry point. The browser half posts
 * the confirmed session id to this owner-only route; the route uses the live
 * session services and then reports a small JSON result the dialog can show.
 */

import {
  SessionDeletionError,
  cleanupOrphanAttachments,
  deleteSession,
  isValidSessionId,
  scanOrphanAttachments,
} from './session-deletion.js'

/** Owner-only route used by the Browser half. */
export const SESSION_DELETE_ROUTE = '/session-deletion/delete'
/** Owner-only route for deleting several confirmed sessions in one request. */
export const SESSION_DELETE_BATCH_ROUTE = '/session-deletion/delete-batch'
/** Owner-only route for scanning or cleaning attachments left without a session reference. */
export const SESSION_ORPHAN_ROUTE = '/session-deletion/orphans'

/** The Host services required to remove a session safely. */
export const inject = ['webServer', 'sessionPersistence', 'sessions', 'storageDomain']

const MAX_BODY_BYTES = 16 * 1024

function sendJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

function messageOf(error) {
  if (error instanceof Error) return error.message
  return String(error)
}

/** Read at most MAX_BODY_BYTES of UTF-8 body text; null means "too large". */
async function readRequestBody(req) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > MAX_BODY_BYTES) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, bytes).toString('utf8')
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx Host plugin context.
 */
export function apply(ctx) {
  /** Deletion is exclusive across connections; cascade targets are not known up front. */
  let deleteBusy = false
  let orphanBusy = false
  const rejectNonOwner = (peer, res) => {
    if (peer?.principal?.kind === 'owner') return false
    sendJson(res, 403, { ok: false, code: 'owner-required', message: '仅限本机所有者调用此删除接口。' })
    return true
  }

  const handler = async (req, res, peer) => {
    try {
      if (rejectNonOwner(peer, res)) return
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
        sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: 'Content-Type must be application/json.' })
        return
      }
      const text = await readRequestBody(req)
      if (text === null) {
        sendJson(res, 413, { ok: false, code: 'payload-too-large', message: 'Request body is too large.' })
        return
      }
      let input
      try {
        input = JSON.parse(text)
      } catch {
        sendJson(res, 400, { ok: false, code: 'invalid-json', message: 'Request body is not valid JSON.' })
        return
      }
      if (input === null || typeof input !== 'object' || !isValidSessionId(input.sessionId)) {
        sendJson(res, 400, { ok: false, code: 'invalid-session-id', message: 'A valid sessionId is required.' })
        return
      }
      const sessionId = input.sessionId
      if (deleteBusy || orphanBusy) {
        sendJson(res, 409, { ok: false, code: 'deletion-in-progress', message: '有删除或附件清理操作正在进行，请稍候。' })
        return
      }
      deleteBusy = true
      try {
        const result = await deleteSession(ctx, sessionId, {
          cleanupAttachments: input.cleanupAttachments !== false,
        })
        ctx.logger.info(
          `session-deletion: deleted ${sessionId} (${result.removedSessionIds.length} session(s), `
          + `${result.attachmentsDeleted} attachment(s), ${result.warnings.length} warning(s))`,
        )
        sendJson(res, 200, { ok: true, ...result })
      } catch (error) {
        if (error instanceof SessionDeletionError) {
          if (error.status >= 500) {
            ctx.logger.warn(`session-deletion: ${sessionId}: ${error.code}: ${messageOf(error)}`)
          }
          sendJson(res, error.status, { ok: false, code: error.code, message: error.message })
        } else {
          ctx.logger.warn(`session-deletion: ${sessionId}: ${messageOf(error)}`)
          sendJson(res, 500, { ok: false, code: 'delete-failed', message: messageOf(error) })
        }
      } finally {
        deleteBusy = false
      }
    } catch (error) {
      ctx.logger.warn(`session-deletion route: ${messageOf(error)}`)
      sendJson(res, 500, { ok: false, code: 'internal-error', message: '删除请求处理失败。' })
    }
  }

  const batchHandler = async (req, res, peer) => {
    try {
      if (rejectNonOwner(peer, res)) return
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
        sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: 'Content-Type must be application/json.' })
        return
      }
      const text = await readRequestBody(req)
      if (text === null) {
        sendJson(res, 413, { ok: false, code: 'payload-too-large', message: 'Request body is too large.' })
        return
      }
      let input
      try {
        input = JSON.parse(text)
      } catch {
        sendJson(res, 400, { ok: false, code: 'invalid-json', message: 'Request body is not valid JSON.' })
        return
      }
      if (input === null || typeof input !== 'object' || !Array.isArray(input.sessionIds)
        || input.sessionIds.length === 0 || input.sessionIds.length > 500
        || !input.sessionIds.every(isValidSessionId)) {
        sendJson(res, 400, {
          ok: false,
          code: 'invalid-session-ids',
          message: 'sessionIds must contain between 1 and 500 valid session ids.',
        })
        return
      }
      const ids = [...new Set(input.sessionIds)]
      if (deleteBusy || orphanBusy) {
        sendJson(res, 409, { ok: false, code: 'deletion-in-progress', message: '有删除或附件清理操作正在进行，请稍候再试。' })
        return
      }
      deleteBusy = true
      try {
        const results = []
        const alreadyRemoved = new Set()
        let succeeded = 0
        let failed = 0
        let attachmentsDeleted = 0
        const warnings = []
        for (const id of ids) {
          if (alreadyRemoved.has(id)) {
            results.push({ sessionId: id, ok: true, coveredByCascade: true })
            succeeded += 1
            continue
          }
          try {
            const result = await deleteSession(ctx, id, {
              cleanupAttachments: input.cleanupAttachments !== false,
            })
            results.push({
              sessionId: id,
              ok: true,
              removedSessionIds: result.removedSessionIds,
              attachmentsDeleted: result.attachmentsDeleted,
              warnings: result.warnings,
            })
            for (const removed of result.removedSessionIds) alreadyRemoved.add(removed)
            succeeded += 1
            attachmentsDeleted += result.attachmentsDeleted
            warnings.push(...result.warnings)
          } catch (error) {
            if (error instanceof SessionDeletionError && error.code === 'not-found') {
              results.push({ sessionId: id, ok: true, alreadyGone: true })
              succeeded += 1
              continue
            }
            failed += 1
            const code = error instanceof SessionDeletionError ? error.code : 'delete-failed'
            const message = messageOf(error)
            results.push({ sessionId: id, ok: false, code, message })
            ctx.logger.warn(`session-deletion batch: ${id}: ${code}: ${message}`)
          }
        }
        ctx.logger.info(
          `session-deletion: batch finished (${succeeded} succeeded, ${failed} failed, `
          + `${attachmentsDeleted} attachment(s), ${warnings.length} warning(s))`,
        )
        sendJson(res, 200, {
          ok: failed === 0,
          results,
          succeeded,
          failed,
          attachmentsDeleted,
          warnings,
        })
      } finally {
        deleteBusy = false
      }
    } catch (error) {
      ctx.logger.warn(`session-deletion batch route: ${messageOf(error)}`)
      sendJson(res, 500, { ok: false, code: 'internal-error', message: '批量删除请求处理失败。' })
    }
  }

  const orphanHandler = async (req, res, peer) => {
    try {
      if (rejectNonOwner(peer, res)) return
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'POST')
        res.end()
        return
      }
      if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
        sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: 'Content-Type must be application/json.' })
        return
      }
      const text = await readRequestBody(req)
      if (text === null) {
        sendJson(res, 413, { ok: false, code: 'payload-too-large', message: 'Request body is too large.' })
        return
      }
      let input
      try {
        input = JSON.parse(text)
      } catch {
        sendJson(res, 400, { ok: false, code: 'invalid-json', message: 'Request body is not valid JSON.' })
        return
      }
      if (input === null || typeof input !== 'object' || (input.action !== 'scan' && input.action !== 'clean')) {
        sendJson(res, 400, { ok: false, code: 'invalid-action', message: 'action must be scan or clean.' })
        return
      }
      if (orphanBusy || deleteBusy) {
        sendJson(res, 409, { ok: false, code: 'scan-in-progress', message: '附件扫描正在进行，请稍候。' })
        return
      }
      orphanBusy = true
      try {
        if (input.action === 'scan') {
          const result = await scanOrphanAttachments(ctx)
          sendJson(res, 200, {
            ok: true,
            action: 'scan',
            count: result.ids.length,
            bytes: result.bytes,
            storedCount: result.storedCount,
            referencedCount: result.referencedCount,
            skippedRecent: result.skippedRecent,
          })
        } else {
          const result = await cleanupOrphanAttachments(ctx)
          ctx.logger.info(
            `session-deletion: orphan attachment cleanup removed ${result.removed}/${result.ids.length} `
            + `(candidate bytes ${result.bytes}, ${result.warnings.length} warning(s))`,
          )
          sendJson(res, 200, {
            ok: result.warnings.length === 0,
            action: 'clean',
            count: result.removed,
            candidateCount: result.ids.length,
            bytes: result.bytes,
            storedCount: result.storedCount,
            referencedCount: result.referencedCount,
            skippedRecent: result.skippedRecent,
            warnings: result.warnings,
          })
        }
      } finally {
        orphanBusy = false
      }
    } catch (error) {
      ctx.logger.warn(`session-deletion orphan route: ${messageOf(error)}`)
      sendJson(res, error instanceof SessionDeletionError ? error.status : 500, {
        ok: false,
        code: error instanceof SessionDeletionError ? error.code : 'orphan-cleanup-failed',
        message: messageOf(error),
      })
    }
  }

  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: SESSION_DELETE_ROUTE,
      auth: 'required',
      handler,
    }),
    'session-deletion: POST route',
  )
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: SESSION_DELETE_BATCH_ROUTE,
      auth: 'required',
      handler: batchHandler,
    }),
    'session-deletion: POST batch route',
  )
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: SESSION_ORPHAN_ROUTE,
      auth: 'required',
      handler: orphanHandler,
    }),
    'session-deletion: POST orphan attachment route',
  )
}
