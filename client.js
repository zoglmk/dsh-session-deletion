/**
 * Browser half of @local/dsh-session-deletion.
 *
 * Adds a destructive item to each sidebar session context menu, asks for an
 * explicit confirmation in a theme-aware dialog, then calls the owner-only
 * Host route. The Host route is the only code that deletes durable state.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-session-deletion',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const createPortal = ReactDOM.createPortal || (ReactDOM.default && ReactDOM.default.createPortal)
    const NS = 'sessionDeletion'
    const ROUTE = '/session-deletion/delete'
    const BATCH_ROUTE = '/session-deletion/delete-batch'

    function TrashActionIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', style: { display: 'block' },
      },
        h('path', { d: 'M4.5 7.5h15' }),
        h('path', { d: 'M9.5 7.5V5.8c0-.9.7-1.6 1.6-1.6h1.8c.9 0 1.6.7 1.6 1.6v1.7' }),
        h('path', { d: 'M6.7 7.5 7.6 19c.08.9.83 1.6 1.74 1.6h5.32c.91 0 1.66-.7 1.74-1.6l.9-11.5' }),
        h('path', { d: 'M10 11.4v5.4M14 11.4v5.4' }),
      )
    }

    function BatchDeleteActionIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', style: { display: 'block' },
      },
        h('path', { d: 'M3.75 6.3l1.25 1.25 2.25-2.5M10.25 6.3h10' }),
        h('path', { d: 'M3.75 12l1.25 1.25 2.25-2.5M10.25 12h10' }),
        h('path', { d: 'M3.75 17.7l1.25 1.25 2.25-2.5M10.25 17.7h10' }),
      )
    }

    function CleanupActionIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', style: { display: 'block' },
      },
        h('path', { d: 'M11 4l1.6 4.4L17 10l-4.4 1.6L11 16l-1.6-4.4L5 10l4.4-1.6L11 4Z' }),
        h('path', { d: 'M18 14v4M16 16h4M5 17v3M3.5 18.5h3' }),
      )
    }

    const dictionaries = {
      en: {
        'menu.delete': 'Delete session…',
        'dialog.title': 'Delete this session?',
        'dialog.description': '“{title}” will be permanently deleted. This cannot be undone. Project files in the workspace are not deleted.',
        'dialog.details': 'This removes the session log, tool results, workspace entry, caches, spill files and session-owned Office outputs. If attachment cleanup is checked below, it also removes attachments used only by this session. Subagent sessions it created are included. A running session is stopped first. Scheduled tasks that target this session are not deleted.',
        'dialog.running': 'This session is running. Deleting it stops the current task immediately.',
        'dialog.idLabel': 'Session ID: {id}',
        'dialog.cancel': 'Cancel',
        'dialog.confirm': 'Delete permanently',
        'dialog.close': 'Close',
        'dialog.deleting': 'Deleting…',
        'dialog.untitled': 'Untitled session',
        'dialog.cleanupAttachments': 'Also clean attachments referenced only by this session (images and files uploaded in the chat)',
        'dialog.cleanupAttachmentsHint': 'Checked by default. If unchecked, use the sidebar’s More menu → Clean unused attachments… later.',
        'dialog.warningsTitle': 'Deleted “{title}”, but some cleanup did not finish',
        'dialog.warningsIntro': 'The session itself is gone. These cleanup steps did not finish:',
        'dialog.warningsHint': 'You can close this dialog and refresh the page. The deleted session will not come back.',
        'toast.deleted': 'Deleted “{title}”',
        'toast.deletedWithWarnings': 'Deleted “{title}”, but {n} cleanup step(s) did not finish',
        'error.generic': 'The session could not be deleted. Please try again.',
        'error.timeout': 'The request timed out. Deletion may still be in progress; refresh the page to check.',
        'batch.menu': 'Batch delete sessions…',
        'batch.title': 'Batch delete sessions',
        'batch.description': 'Select the sessions to delete permanently. This cannot be undone. Project files in the workspace are not deleted. A running session is stopped first; scheduled tasks that target it are not deleted.',
        'batch.filterPlaceholder': 'Filter by title or project',
        'batch.selected': '{n} selected of {m}',
        'batch.selectAll': 'Select results ({n})',
        'batch.clear': 'Clear',
        'batch.ungroupedOnly': 'Select ungrouped ({n})',
        'batch.ungrouped': 'Ungrouped',
        'batch.loadingGroups': 'Loading groups…',
        'batch.running': 'Running',
        'batch.runningWarning': '{n} selected session(s) are running. Deleting stops their current tasks.',
        'batch.filterSummary': '{v} of {m} shown',
        'batch.filterEmpty': 'No sessions match this filter.',
        'batch.current': 'Current session',
        'batch.blank': 'Blank session',
        'batch.cleanupAttachments': 'Also clean attachments referenced only by these sessions (images and files uploaded in the chat)',
        'batch.cleanupAttachmentsHint': 'Checked by default. If unchecked, use the sidebar’s More menu → Clean unused attachments… later.',
        'batch.confirm': 'Delete {n} sessions permanently',
        'batch.deleting': 'Deleting…',
        'batch.empty': 'No sessions to delete.',
        'batch.toast': 'Deleted {n} sessions',
        'batch.resultTitle': 'Batch deletion finished',
        'batch.resultSummary': '{ok} succeeded, {failed} failed, {warnings} cleanup step(s) did not finish.',
        'batch.failures': 'Sessions that could not be deleted',
        'batch.warnings': 'Cleanup steps that did not finish',
        'batch.idPrefix': 'Session {id}',
        'orphan.menu': 'Clean unused attachments…',
        'orphan.title': 'Clean unused attachments',
        'orphan.description': 'Scans all session logs for stored attachments that no session references. Files still referenced by any session are kept. This cannot be undone.',
        'orphan.scanning': 'Scanning session references…',
        'orphan.found': 'Found {n} unused attachment(s), about {size}.',
        'orphan.usage': '{stored} stored attachment(s); {referenced} referenced id(s) found in session logs.',
        'orphan.none': 'No unused attachments were found.',
        'orphan.scopeNote': 'Only references in session logs are checked. Copies held elsewhere or by other tools are outside this scan.',
        'orphan.graceNote': 'Only unused attachments older than 24 hours are included, so recent uploads not yet recorded in a log are protected.',
        'orphan.recentSkipped': '{n} recent unused attachment(s) were skipped by the 24-hour safety window.',
        'orphan.confirm': 'Clean {n} permanently',
        'orphan.cleaning': 'Cleaning…',
        'orphan.cleaned': 'Cleaned {n} attachment(s).',
        'orphan.cleanedWarnings': 'Cleaned {n} attachment(s), but {w} step(s) had warnings.',
        'orphan.toast': 'Cleaned {n} unused attachment(s)',
        'orphan.again': 'Scan again',
      },
      zh: {
        'menu.delete': '删除会话…',
        'dialog.title': '删除这个会话？',
        'dialog.description': '“{title}”将被永久删除，此操作无法撤销。工作区里的项目文件不会被删除。',
        'dialog.details': '会删除此会话的对话记录、工具结果、工作区归属、缓存、溢出文件和会话专属 Office 输出；如勾选下方选项，还会清理仅被此会话引用的附件。它创建的子代理会话也会一并删除。若会话正在运行，会先停止它。指向此会话的定时任务不会被删除。',
        'dialog.running': '此会话正在运行。删除会立即停止当前任务。',
        'dialog.idLabel': '会话 ID：{id}',
        'dialog.cancel': '取消',
        'dialog.confirm': '永久删除',
        'dialog.close': '关闭',
        'dialog.deleting': '正在删除…',
        'dialog.untitled': '未命名会话',
        'dialog.cleanupAttachments': '同时清理仅被此会话引用的附件（对话中上传的图片和文件）',
        'dialog.cleanupAttachmentsHint': '默认勾选；取消后可在左侧栏「更多」→「清理未引用附件…」中统一清理。',
        'dialog.warningsTitle': '已删除“{title}”，但部分清理未完成',
        'dialog.warningsIntro': '会话本身已删除。以下清理步骤未完成：',
        'dialog.warningsHint': '可关闭此窗口后刷新页面。已删除的会话不会恢复。',
        'toast.deleted': '已永久删除“{title}”',
        'toast.deletedWithWarnings': '已删除“{title}”，但有 {n} 项清理未完成',
        'error.generic': '删除失败，请重试。',
        'error.timeout': '请求超时。删除可能仍在进行，请刷新页面确认。',
        'batch.menu': '批量删除会话…',
        'batch.title': '批量删除会话',
        'batch.description': '勾选要永久删除的会话。此操作无法撤销；工作区里的项目文件不会被删除。正在运行的会话会先被停止，指向这些会话的定时任务不会被删除。',
        'batch.filterPlaceholder': '按标题或项目筛选',
        'batch.selected': '已选 {n} 个，共 {m} 个',
        'batch.filterSummary': '筛选出 {v} / {m} 个',
        'batch.selectAll': '全选筛选结果 ({n})',
        'batch.clear': '清除',
        'batch.ungroupedOnly': '只选未分组 ({n})',
        'batch.ungrouped': '未分组',
        'batch.loadingGroups': '正在加载分组…',
        'batch.running': '运行中',
        'batch.runningWarning': '所选会话中有 {n} 个正在运行，删除会立即停止当前任务。',
        'batch.filterEmpty': '没有符合筛选条件的会话。',
        'batch.current': '当前会话',
        'batch.blank': '空白会话',
        'batch.cleanupAttachments': '同时清理仅被这些会话引用的附件（对话中上传的图片和文件）',
        'batch.cleanupAttachmentsHint': '默认勾选；取消后可在左侧栏「更多」→「清理未引用附件…」中统一清理。',
        'batch.confirm': '永久删除 {n} 个会话',
        'batch.deleting': '正在删除…',
        'batch.empty': '没有可删除的会话。',
        'batch.toast': '已永久删除 {n} 个会话',
        'batch.resultTitle': '批量删除完成',
        'batch.resultSummary': '成功 {ok} 个，失败 {failed} 个，{warnings} 项清理未完成。',
        'batch.failures': '未能删除的会话',
        'batch.warnings': '未完成的清理',
        'batch.idPrefix': '会话 {id}',
        'orphan.menu': '清理未引用附件…',
        'orphan.title': '清理未引用附件',
        'orphan.description': '扫描所有会话日志，找出已存储在本地、但没有任何会话引用的附件。仍被任何会话引用的文件会保留。此操作无法撤销。',
        'orphan.scanning': '正在扫描会话引用…',
        'orphan.found': '发现 {n} 个未引用附件，约 {size}。',
        'orphan.usage': '本地共 {stored} 个附件；会话日志中找到 {referenced} 个被引用的 ID。',
        'orphan.none': '没有发现未引用附件。',
        'orphan.scopeNote': '只检查会话日志中的引用；其他工具单独保存的副本不在扫描范围内。',
        'orphan.graceNote': '只清理修改时间超过 24 小时的未引用附件，避免误删刚上传、尚未记入会话的图片或文件。',
        'orphan.recentSkipped': '已因 24 小时保护窗口跳过 {n} 个最近创建的未引用附件。',
        'orphan.confirm': '永久清理 {n} 个',
        'orphan.cleaning': '正在清理…',
        'orphan.cleaned': '已清理 {n} 个附件。',
        'orphan.cleanedWarnings': '已清理 {n} 个附件，但有 {w} 项警告。',
        'orphan.toast': '已清理 {n} 个未引用附件',
        'orphan.again': '重新扫描',
      },
    }

    const style = `
.sd-root { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box; }
.sd-mask { position: absolute; inset: 0; background: var(--dsw-alias-bg-mask-1, color-mix(in srgb, var(--dsw-alias-label-primary) 32%, transparent)); backdrop-filter: var(--dsw-mask-blur, blur(6px)); }
.sd-dialog { position: relative; z-index: 1; box-sizing: border-box; display: flex; flex-direction: column; width: min(380px, 100%); max-height: 100%; overflow: auto; padding: 24px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-panel, 16px); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-elevation-prominent, 0 12px 48px color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent)); outline: none; font-size: 14px; line-height: 22px; }
.sd-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.sd-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.sd-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin: -3px -4px 0 0; padding: 0; border: none; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 20px; line-height: 1; cursor: pointer; }
.sd-close:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.sd-description { margin: 16px 0 0; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.sd-details { margin: 10px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.sd-running { margin: 12px 0 0; color: var(--dsw-alias-state-warn-primary); font-size: 13px; line-height: 20px; }
.sd-id { margin: 10px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; font-family: ui-monospace, monospace; overflow-wrap: anywhere; }
.sd-warning-list { margin: 10px 0 0; padding-left: 20px; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.sd-error { margin: 14px 0 0; padding: 8px 10px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 8px; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.sd-status { margin: 14px 0 0; color: var(--dsw-alias-label-secondary); }
.sd-footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; }
.sd-button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; cursor: pointer; }
.sd-button:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.sd-button:disabled, .sd-close:disabled { cursor: not-allowed; opacity: 0.4; }
.sd-button:focus-visible, .sd-close:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sd-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.sd-danger:hover:not(:disabled) { background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-bg-layer-2); }
.sd-batch-dialog { width: min(520px, 100%); }
.sd-batch-controls { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.sd-batch-controls .sd-button { height: 30px; padding: 0 10px; font-size: 12px; line-height: 18px; }
.sd-input { box-sizing: border-box; width: 100%; height: 34px; margin-top: 14px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; }
.sd-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sd-batch-summary { margin: 10px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.sd-batch-list { display: flex; flex-direction: column; gap: 2px; max-height: 300px; margin-top: 10px; padding: 4px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; }
.sd-option { display: flex; align-items: flex-start; gap: 9px; padding: 8px; border-radius: 6px; cursor: pointer; }
.sd-option:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); }
.sd-option input { flex: none; margin: 3px 0 0; accent-color: var(--dsw-alias-brand-primary); }
.sd-option-body { min-width: 0; }
.sd-option-title { color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.sd-option-meta { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.sd-option-running { color: var(--dsw-alias-state-warn-primary); }
.sd-batch-empty { padding: 16px 8px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.sd-check { display: flex; align-items: flex-start; gap: 10px; margin: 14px 0 0; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 2.5%, transparent); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; cursor: pointer; }
.sd-check:hover { border-color: var(--dsw-alias-border-l2); }
.sd-check:has(input:checked) { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); }
.sd-check input[type="checkbox"] { -webkit-appearance: none; appearance: none; flex: none; box-sizing: border-box; display: grid; place-content: center; width: 18px; height: 18px; margin: 1px 0 0; border: 1.5px solid var(--dsw-alias-border-l2); border-radius: 5px; background: var(--dsw-alias-bg-base); cursor: pointer; }
.sd-check input[type="checkbox"]::before { content: ""; width: 9px; height: 5px; border-left: 2px solid var(--dsw-alias-label-primary-foreground); border-bottom: 2px solid var(--dsw-alias-label-primary-foreground); transform: rotate(-45deg) scale(0); margin-top: -2px; }
.sd-check input[type="checkbox"]:checked { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); }
.sd-check input[type="checkbox"]:checked::before { transform: rotate(-45deg) scale(1); }
.sd-check input[type="checkbox"]:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sd-check input[type="checkbox"]:disabled { opacity: 0.4; cursor: not-allowed; }
.sd-check-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.sd-check-title { color: var(--dsw-alias-label-primary); }
.sd-check-hint { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
`

    return {
      inject: ['contextMenus', 'slots', 'locale'],

      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'en', dictionaries.en), 'session-deletion: en dictionary')
        ctx.effect(() => ctx.locale.register(NS, 'zh', dictionaries.zh), 'session-deletion: zh dictionary')
        const t = ctx.locale.bind(NS)

        let pending = null
        let batch = null
        let orphan = null
        let sequence = 0
        const listeners = new Set()
        const notifyListeners = () => {
          for (const listener of [...listeners]) listener()
        }
        const setPending = (next) => {
          pending = next
          notifyListeners()
        }
        const setBatch = (next) => {
          batch = next
          notifyListeners()
        }
        const setOrphan = (next) => {
          orphan = next
          notifyListeners()
        }
        const subscribe = (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        }
        const openConfirm = (sessionId, displayTitle) => {
          let resolvedTitle = String(displayTitle || '')
          let running = false
          try {
            const summary = ctx.get('sessions')?.list?.getSnapshot?.()?.byId?.[sessionId]
            if (summary !== undefined) {
              if (resolvedTitle === '') resolvedTitle = summary.displayTitle || ''
              running = summary.running === true
            }
          } catch {
            // Optional preview detail: confirmation and deletion still work without it.
          }
          setPending({ sessionId, displayTitle: resolvedTitle, running, key: ++sequence })
        }
        const openBatch = (anchorId) => {
          setBatch({ anchorId: anchorId || null, key: ++sequence })
        }
        const openOrphanCleanup = () => {
          setOrphan({ key: ++sequence })
        }

        function SessionDeleteDialogHost() {
          const [, setVersion] = React.useState(0)
          React.useEffect(() => subscribe(() => setVersion(value => value + 1)), [])
          if (pending !== null) return h(SessionDeleteDialog, { key: pending.key, request: pending })
          if (batch !== null) return h(BatchDeleteDialog, { key: batch.key, anchorId: batch.anchorId })
          if (orphan !== null) return h(OrphanCleanupDialog, { key: orphan.key })
          return null
        }

        function SessionDeleteDialog({ request }) {
          const [busy, setBusy] = React.useState(false)
          const [error, setError] = React.useState(null)
          const [cleanupAttachments, setCleanupAttachments] = React.useState(true)
          const dialogRef = React.useRef(null)
          const busyRef = React.useRef(false)
          busyRef.current = busy

          const title = request.displayTitle || t('dialog.untitled')
          const warningList = Array.isArray(request.warnings) ? request.warnings : []
          const finishedWithWarnings = warningList.length > 0
          const close = () => {
            if (!busyRef.current) setPending(null)
          }

          React.useEffect(() => {
            const previous = document.activeElement
            const dialog = dialogRef.current
            const focusables = () => dialog === null
              ? []
              : [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
            try {
              const initial = dialog === null
                ? null
                : (dialog.querySelector('[data-sd-autofocus]') || dialog)
              initial?.focus()
            } catch {
              // Focus is an enhancement; never block the confirmation.
            }
            const onKeyDown = (event) => {
              if (event.defaultPrevented) return
              if (event.key === 'Escape' && !event.shiftKey) {
                event.preventDefault()
                if (!busyRef.current) setPending(null)
                return
              }
              if (event.key !== 'Tab') return
              const items = focusables()
              if (items.length === 0) {
                event.preventDefault()
                dialog?.focus()
                return
              }
              const first = items[0]
              const last = items[items.length - 1]
              if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
              }
            }
            document.addEventListener('keydown', onKeyDown, true)
            return () => {
              document.removeEventListener('keydown', onKeyDown, true)
              if (previous instanceof HTMLElement && previous.isConnected) {
                try { previous.focus() } catch { /* focus restoration is best effort */ }
              }
            }
          }, [])

          React.useEffect(() => {
            if (!finishedWithWarnings) return
            try {
              dialogRef.current?.querySelector('[data-sd-autofocus]')?.focus()
            } catch {
              // Focus is an enhancement.
            }
          }, [finishedWithWarnings])

          const confirm = async () => {
            if (busyRef.current) return
            busyRef.current = true
            setBusy(true)
            setError(null)
            let wasCurrent = false
            try {
              const currentList = ctx.get('sessions')?.list?.getSnapshot?.()
              wasCurrent = (currentList?.byId?.[request.sessionId]?.retainedBy?.mainView ?? 0) > 0
            } catch {
              // If current-view detection is unavailable, only the list refresh runs below.
            }
            const refreshAfterDelete = () => {
              if (wasCurrent) {
                try {
                  // The Workspace navigation owner clears the main view and releases its
                  // mainView retention. Its public remote surface has no delete operation,
                  // so the navigation service's existing local clear path is reused here.
                  const navigation = ctx.get('uiWorkspace')
                  if (navigation !== undefined && typeof navigation.clearMain === 'function') {
                    navigation.clearMain()
                  }
                } catch {
                  // The row is gone either way; the view can still be left by clicking another session.
                }
              }
              try {
                const sessions = ctx.get('sessions')
                if (sessions !== undefined && typeof sessions.refresh === 'function') {
                  void Promise.resolve(sessions.refresh()).catch(() => {})
                }
              } catch {
                // The Host also forwards api-session/removed; a failed refresh is only a UI fallback.
              }
            }
            const controller = new AbortController()
            const timeout = setTimeout(() => controller.abort(), 120_000)
            try {
              const response = await fetch(ROUTE, {
                method: 'POST',
                signal: controller.signal,
                credentials: 'same-origin',
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify({ sessionId: request.sessionId, cleanupAttachments }),
              })
              let payload = null
              try { payload = await response.json() } catch { /* error text falls back below */ }
              if (!response.ok || payload === null || payload.ok !== true) {
                throw new Error(payload?.message || t('error.generic'))
              }
              const warnings = Array.isArray(payload.warnings) ? payload.warnings.length : 0
              if (warnings > 0) {
                console.warn('[session-deletion] cleanup warnings:', payload.warnings)
                busyRef.current = false
                setBusy(false)
                setPending({ ...request, warnings: payload.warnings })
                refreshAfterDelete()
                return
              }
              setPending(null)
              ctx.contextMenus.notify(
                t('toast.deleted', { title }),
                true,
              )
              refreshAfterDelete()
            } catch (failure) {
              busyRef.current = false
              setBusy(false)
              if (failure !== null && typeof failure === 'object' && failure.name === 'AbortError') {
                setError(t('error.timeout'))
              } else {
                const detail = failure instanceof Error ? failure.message : ''
                setError(detail === '' || detail === 'Failed to fetch'
                  ? t('error.generic')
                  : `${t('error.generic')} ${detail}`)
              }
            } finally {
              clearTimeout(timeout)
            }
          }

          const heading = finishedWithWarnings
            ? t('dialog.warningsTitle', { title })
            : t('dialog.title')
          const describedBy = finishedWithWarnings
            ? 'sd-session-delete-warning'
            : 'sd-session-delete-description sd-session-delete-details'

          return createPortal(
            h('div', { className: 'sd-root' },
              h('style', null, style),
              h('div', {
                className: 'sd-mask',
                'aria-hidden': 'true',
                onClick: () => { if (!busyRef.current) setPending(null) },
              }),
              h('div', {
                ref: dialogRef,
                className: 'sd-dialog',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'sd-session-delete-title',
                'aria-describedby': describedBy,
                tabIndex: -1,
              },
                h('div', { className: 'sd-header' },
                  h('h2', { id: 'sd-session-delete-title', className: 'sd-title' }, heading),
                  h('button', {
                    type: 'button',
                    className: 'sd-close',
                    'aria-label': t('dialog.close'),
                    disabled: busy,
                    onClick: close,
                  }, '×'),
                ),
                finishedWithWarnings
                  ? h('p', { id: 'sd-session-delete-warning', className: 'sd-description' }, t('dialog.warningsIntro'))
                  : h('p', { id: 'sd-session-delete-description', className: 'sd-description' },
                    t('dialog.description', { title }),
                  ),
                finishedWithWarnings
                  ? h('ul', { className: 'sd-warning-list' },
                    warningList.map((warning, index) => h('li', { key: index }, String(warning))),
                  )
                  : h('p', { id: 'sd-session-delete-details', className: 'sd-details' }, t('dialog.details')),
                finishedWithWarnings
                  ? null
                  : h('label', { className: 'sd-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: cleanupAttachments,
                      disabled: busy,
                      onChange: event => setCleanupAttachments(event.target.checked),
                    }),
                    h('span', { className: 'sd-check-body' },
                      h('span', { className: 'sd-check-title' }, t('dialog.cleanupAttachments')),
                      h('span', { className: 'sd-check-hint' }, t('dialog.cleanupAttachmentsHint')),
                    ),
                  ),
                finishedWithWarnings
                  ? h('p', { className: 'sd-details' }, t('dialog.warningsHint'))
                  : (request.running === true
                    ? h('p', { className: 'sd-running', role: 'note' }, t('dialog.running'))
                    : null),
                finishedWithWarnings
                  ? null
                  : h('p', { className: 'sd-id' }, t('dialog.idLabel', { id: request.sessionId })),
                !finishedWithWarnings && busy
                  ? h('div', { className: 'sd-status', role: 'status' }, t('dialog.deleting'))
                  : null,
                !finishedWithWarnings && error !== null
                  ? h('div', { className: 'sd-error', role: 'alert' }, error)
                  : null,
                h('div', { className: 'sd-footer' },
                  finishedWithWarnings
                    ? h('button', {
                      type: 'button',
                      className: 'sd-button',
                      'data-sd-autofocus': '',
                      onClick: close,
                    }, t('dialog.close'))
                    : [
                      h('button', {
                        type: 'button',
                        key: 'cancel',
                        className: 'sd-button',
                        'data-sd-autofocus': '',
                        disabled: busy,
                        onClick: close,
                      }, t('dialog.cancel')),
                      h('button', {
                        type: 'button',
                        key: 'confirm',
                        className: 'sd-button sd-danger',
                        disabled: busy,
                        onClick: () => { void confirm() },
                      }, busy ? t('dialog.deleting') : t('dialog.confirm')),
                    ],
                ),
              ),
            ),
            document.body,
          )
        }

        function BatchDeleteDialog({ anchorId }) {
          const sessionsService = ctx.get('sessions')
          const list = sessionsService?.list?.getSnapshot?.() ?? { ids: [], byId: {} }
          const workspaceSnapshot = ctx.get('workspaces')?.list?.getSnapshot?.() ?? { items: [], archivedSessionIds: [] }
          const workspaceReady = workspaceSnapshot.phase === 'ready'
          const groupBy = new Map()
          const groupRank = new Map()
          for (const [index, workspace] of (workspaceSnapshot.items ?? []).entries()) {
            for (const id of workspace.sessionIds ?? []) {
              groupBy.set(id, workspace.title || workspace.path || '')
              groupRank.set(id, index)
            }
          }
          const rows = []
          for (const id of list.ids ?? []) {
            const summary = list.byId?.[id]
            if (summary === undefined || summary.origin === 'subagent' || summary.origin === 'side') continue
            rows.push({
              id,
              title: summary.title || summary.displayTitle || id,
              group: groupBy.get(id) ?? (workspaceReady ? '' : t('batch.loadingGroups')),
              ungrouped: workspaceReady && !groupBy.has(id),
              running: summary.running === true,
              current: (summary.retainedBy?.mainView ?? 0) > 0,
              blank: summary.blank === true,
              updatedAt: summary.updatedAt ?? 0,
            })
          }
          rows.sort((left, right) => {
            const leftRank = groupRank.get(left.id) ?? Number.MAX_SAFE_INTEGER
            const rightRank = groupRank.get(right.id) ?? Number.MAX_SAFE_INTEGER
            return leftRank - rightRank
              || right.updatedAt - left.updatedAt
              || left.id.localeCompare(right.id)
          })

          const [selected, setSelected] = React.useState(() => new Set())
          const [query, setQuery] = React.useState('')
          const [busy, setBusy] = React.useState(false)
          const [error, setError] = React.useState(null)
          const [result, setResult] = React.useState(null)
          const [cleanupAttachments, setCleanupAttachments] = React.useState(true)
          const dialogRef = React.useRef(null)
          const busyRef = React.useRef(false)
          busyRef.current = busy

          const [, setListVersion] = React.useState(0)
          React.useEffect(() => {
            const refresh = () => setListVersion(value => value + 1)
            const stops = []
            for (const service of ['sessions', 'workspaces']) {
              try {
                const stop = ctx.get(service)?.list?.subscribe?.(refresh)
                if (typeof stop === 'function') stops.push(stop)
              } catch {
                // The initial snapshot is still usable if a list is unavailable.
              }
            }
            return () => { for (const stop of stops) stop() }
          }, [])

          const needle = query.trim().toLocaleLowerCase()
          const visibleRows = needle === ''
            ? rows
            : rows.filter(row => `${row.title}\n${row.group || t('batch.ungrouped')}`.toLocaleLowerCase().includes(needle))
          const ungroupedCount = rows.filter(row => row.ungrouped).length
          const selectedRunningCount = rows.filter(row => row.running && selected.has(row.id)).length
          const close = () => {
            if (!busyRef.current) setBatch(null)
          }

          React.useEffect(() => {
            const previous = document.activeElement
            const dialog = dialogRef.current
            const focusables = () => dialog === null
              ? []
              : [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
            try {
              (dialog?.querySelector('[data-sd-autofocus]') || dialog)?.focus()
            } catch {
              // Focus is an enhancement.
            }
            const onKeyDown = (event) => {
              if (event.defaultPrevented) return
              if (event.key === 'Escape' && !event.shiftKey) {
                event.preventDefault()
                if (!busyRef.current) setBatch(null)
                return
              }
              if (event.key !== 'Tab') return
              const items = focusables()
              if (items.length === 0) {
                event.preventDefault()
                dialog?.focus()
                return
              }
              const first = items[0]
              const last = items[items.length - 1]
              if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
              }
            }
            document.addEventListener('keydown', onKeyDown, true)
            return () => {
              document.removeEventListener('keydown', onKeyDown, true)
              if (previous instanceof HTMLElement && previous.isConnected) {
                try { previous.focus() } catch { /* focus restoration is best effort */ }
              }
            }
          }, [])

          React.useEffect(() => {
            if (result === null) return
            try {
              dialogRef.current?.querySelector('[data-sd-autofocus]')?.focus()
            } catch {
              // Focus is an enhancement.
            }
          }, [result])

          const toggle = (id) => {
            const next = new Set(selected)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            setSelected(next)
          }
          const selectVisible = () => {
            const next = new Set(selected)
            for (const row of visibleRows) next.add(row.id)
            setSelected(next)
          }
          const selectUngrouped = () => {
            if (!workspaceReady) return
            setSelected(new Set(rows.filter(row => row.ungrouped).map(row => row.id)))
            // Show exactly what will be reviewed/deleted: ungrouped rows now
            // sort last and could otherwise be below the scroll fold.
            setQuery(t('batch.ungrouped'))
          }

          const confirm = async () => {
            if (busyRef.current || selected.size === 0) return
            busyRef.current = true
            setBusy(true)
            setError(null)
            const ids = [...selected]
            const currentMain = Object.entries(list.byId ?? {})
              .find(([, summary]) => (summary.retainedBy?.mainView ?? 0) > 0)?.[0]
            const includesCurrent = currentMain !== undefined && selected.has(currentMain)
            const controller = new AbortController()
            const timeout = setTimeout(() => controller.abort(), 900_000)
            try {
              const response = await fetch(BATCH_ROUTE, {
                method: 'POST',
                signal: controller.signal,
                credentials: 'same-origin',
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify({ sessionIds: ids, cleanupAttachments }),
              })
              let payload = null
              try { payload = await response.json() } catch { /* error text falls back below */ }
              if (!response.ok || payload === null || typeof payload !== 'object') {
                throw new Error(payload?.message || t('error.generic'))
              }
              const results = Array.isArray(payload.results) ? payload.results : []
              const currentResult = includesCurrent
                ? results.find(item => item.sessionId === currentMain)
                : undefined
              if (currentResult?.ok === true) {
                try {
                  const navigation = ctx.get('uiWorkspace')
                  if (navigation !== undefined && typeof navigation.clearMain === 'function') {
                    navigation.clearMain()
                  }
                } catch {
                  // The session is gone; the user can still select another row.
                }
              }
              try {
                if (sessionsService !== undefined && typeof sessionsService.refresh === 'function') {
                  void Promise.resolve(sessionsService.refresh()).catch(() => {})
                }
              } catch {
                // The Host also forwards api-session/removed; refresh is only a fallback.
              }
              const warnings = Array.isArray(payload.warnings) ? payload.warnings : []
              const failures = results.filter(item => item.ok !== true)
              if (failures.length === 0 && warnings.length === 0) {
                setBatch(null)
                const count = typeof payload.succeeded === 'number' ? payload.succeeded : ids.length
                ctx.contextMenus.notify(t('batch.toast', { n: count }), true)
              } else {
                setResult({ payload })
                busyRef.current = false
                setBusy(false)
              }
            } catch (failure) {
              busyRef.current = false
              setBusy(false)
              if (failure !== null && typeof failure === 'object' && failure.name === 'AbortError') {
                setError(t('error.timeout'))
              } else {
                const detail = failure instanceof Error ? failure.message : ''
                setError(detail === '' || detail === 'Failed to fetch'
                  ? t('error.generic')
                  : `${t('error.generic')} ${detail}`)
              }
            } finally {
              clearTimeout(timeout)
            }
          }

          if (result !== null) {
            const results = Array.isArray(result.payload.results) ? result.payload.results : []
            const failures = results.filter(item => item.ok !== true)
            const warnings = Array.isArray(result.payload.warnings) ? result.payload.warnings : []
            const succeeded = typeof result.payload.succeeded === 'number'
              ? result.payload.succeeded
              : results.filter(item => item.ok === true).length
            const resultTitle = t('batch.resultTitle')
            return createPortal(
              h('div', { className: 'sd-root' },
                h('style', null, style),
                h('div', { className: 'sd-mask', 'aria-hidden': 'true', onClick: close }),
                h('div', {
                  ref: dialogRef,
                  className: 'sd-dialog sd-batch-dialog',
                  role: 'dialog',
                  'aria-modal': 'true',
                  'aria-labelledby': 'sd-batch-result-title',
                  'aria-describedby': 'sd-batch-result-summary',
                  tabIndex: -1,
                },
                  h('div', { className: 'sd-header' },
                    h('h2', { id: 'sd-batch-result-title', className: 'sd-title' }, resultTitle),
                    h('button', {
                      type: 'button',
                      className: 'sd-close',
                      'aria-label': t('dialog.close'),
                      onClick: close,
                    }, '×'),
                  ),
                  h('p', { id: 'sd-batch-result-summary', className: 'sd-description' },
                    t('batch.resultSummary', { ok: succeeded, failed: failures.length, warnings: warnings.length }),
                  ),
                  failures.length > 0
                    ? h('div', null,
                      h('p', { className: 'sd-details' }, t('batch.failures')),
                      h('ul', { className: 'sd-warning-list' },
                        failures.map((item, index) => h('li', { key: index },
                          `${t('batch.idPrefix', { id: item.sessionId.slice(0, 12) })}: ${item.message || t('error.generic')}`,
                        )),
                      ),
                    )
                    : null,
                  warnings.length > 0
                    ? h('div', null,
                      h('p', { className: 'sd-details' }, t('batch.warnings')),
                      h('ul', { className: 'sd-warning-list' },
                        warnings.map((warning, index) => h('li', { key: index }, String(warning))),
                      ),
                    )
                    : null,
                  h('div', { className: 'sd-footer' },
                    h('button', {
                      type: 'button',
                      className: 'sd-button',
                      'data-sd-autofocus': '',
                      onClick: close,
                    }, t('dialog.close')),
                  ),
                ),
              ),
              document.body,
            )
          }

          return createPortal(
            h('div', { className: 'sd-root' },
              h('style', null, style),
              h('div', {
                className: 'sd-mask',
                'aria-hidden': 'true',
                onClick: () => { if (!busyRef.current) setBatch(null) },
              }),
              h('div', {
                ref: dialogRef,
                className: 'sd-dialog sd-batch-dialog',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'sd-batch-title',
                'aria-describedby': 'sd-batch-description',
                tabIndex: -1,
              },
                h('div', { className: 'sd-header' },
                  h('h2', { id: 'sd-batch-title', className: 'sd-title' }, t('batch.title')),
                  h('button', {
                    type: 'button',
                    className: 'sd-close',
                    'aria-label': t('dialog.close'),
                    disabled: busy,
                    onClick: close,
                  }, '×'),
                ),
                h('p', { id: 'sd-batch-description', className: 'sd-description' }, t('batch.description')),
                h('label', { className: 'sd-check' },
                  h('input', {
                    type: 'checkbox',
                    checked: cleanupAttachments,
                    disabled: busy,
                    onChange: event => setCleanupAttachments(event.target.checked),
                  }),
                  h('span', { className: 'sd-check-body' },
                    h('span', { className: 'sd-check-title' }, t('batch.cleanupAttachments')),
                    h('span', { className: 'sd-check-hint' }, t('batch.cleanupAttachmentsHint')),
                  ),
                ),
                h('input', {
                  className: 'sd-input',
                  type: 'search',
                  value: query,
                  placeholder: t('batch.filterPlaceholder'),
                  'aria-label': t('batch.filterPlaceholder'),
                  'data-sd-autofocus': '',
                  disabled: busy,
                  onChange: event => setQuery(event.target.value),
                }),
                h('div', { className: 'sd-batch-controls' },
                  h('button', {
                    type: 'button',
                    className: 'sd-button',
                    disabled: busy,
                    onClick: selectVisible,
                  }, t('batch.selectAll', { n: visibleRows.length })),
                  h('button', {
                    type: 'button',
                    className: 'sd-button',
                    disabled: busy || !workspaceReady,
                    onClick: selectUngrouped,
                  }, t('batch.ungroupedOnly', { n: ungroupedCount })),
                  h('button', {
                    type: 'button',
                    className: 'sd-button',
                    disabled: busy || selected.size === 0,
                    onClick: () => setSelected(new Set()),
                  }, t('batch.clear')),
                ),
                h('p', { className: 'sd-batch-summary', role: 'status' },
                  t('batch.selected', { n: selected.size, m: rows.length }),
                  needle === ''
                    ? ''
                    : ` · ${t('batch.filterSummary', { v: visibleRows.length, m: rows.length })}`,
                ),
                selectedRunningCount > 0
                  ? h('p', { className: 'sd-running', role: 'note' },
                    t('batch.runningWarning', { n: selectedRunningCount }),
                  )
                  : null,
                h('div', { className: 'sd-batch-list' },
                  visibleRows.length === 0
                    ? h('div', { className: 'sd-batch-empty' }, needle === '' ? t('batch.empty') : t('batch.filterEmpty'))
                    : visibleRows.map(row => h('label', { key: row.id, className: 'sd-option' },
                      h('input', {
                        type: 'checkbox',
                        checked: selected.has(row.id),
                        disabled: busy,
                        onChange: () => toggle(row.id),
                      }),
                      h('span', { className: 'sd-option-body' },
                        h('span', { className: 'sd-option-title', style: { display: 'block' } }, row.title),
                        h('span', {
                          className: row.running ? 'sd-option-meta sd-option-running' : 'sd-option-meta',
                          style: { display: 'block' },
                        },
                          [
                            row.group || t('batch.ungrouped'),
                            row.current ? t('batch.current') : null,
                            row.blank ? t('batch.blank') : null,
                            row.running ? t('batch.running') : null,
                          ].filter(Boolean).join(' · '),
                        ),
                      ),
                    )),
                ),
                error !== null
                  ? h('div', { className: 'sd-error', role: 'alert' }, error)
                  : null,
                busy
                  ? h('div', { className: 'sd-status', role: 'status' }, t('batch.deleting'))
                  : null,
                h('div', { className: 'sd-footer' },
                  h('button', {
                    type: 'button',
                    className: 'sd-button',
                    disabled: busy,
                    onClick: close,
                  }, t('dialog.cancel')),
                  h('button', {
                    type: 'button',
                    className: 'sd-button sd-danger',
                    disabled: busy || selected.size === 0,
                    onClick: () => { void confirm() },
                  }, busy ? t('batch.deleting') : t('batch.confirm', { n: selected.size })),
                ),
              ),
            ),
            document.body,
          )
        }

        const formatSize = (bytes) => {
          const n = Number(bytes) || 0
          if (n < 1024) return `${n} B`
          if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
          if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
          return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`
        }

        function OrphanCleanupDialog() {
          const [phase, setPhase] = React.useState('scanning')
          const [stats, setStats] = React.useState(null)
          const [error, setError] = React.useState(null)
          const [warnings, setWarnings] = React.useState([])
          const dialogRef = React.useRef(null)
          const phaseRef = React.useRef(phase)
          const startedRef = React.useRef(false)
          phaseRef.current = phase

          const close = () => {
            if (phaseRef.current !== 'cleaning') setOrphan(null)
          }
          const asError = (failure, timeoutMessage) => {
            if (failure !== null && typeof failure === 'object' && failure.name === 'AbortError') {
              return timeoutMessage || t('error.timeout')
            }
            const detail = failure instanceof Error ? failure.message : ''
            return detail === '' || detail === 'Failed to fetch'
              ? t('error.generic')
              : `${t('error.generic')} ${detail}`
          }
          const scanNow = async () => {
            setPhase('scanning')
            setError(null)
            setWarnings([])
            const controller = new AbortController()
            const timeout = setTimeout(() => controller.abort(), 300_000)
            try {
              const response = await fetch('/session-deletion/orphans', {
                method: 'POST',
                signal: controller.signal,
                credentials: 'same-origin',
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify({ action: 'scan' }),
              })
              let payload = null
              try { payload = await response.json() } catch { /* fall through */ }
              if (!response.ok || payload === null || payload.ok !== true) {
                throw new Error(payload?.message || t('error.generic'))
              }
              setStats(payload)
              setPhase(payload.count > 0 ? 'ready' : 'none')
            } catch (failure) {
              setError(asError(failure))
              setPhase('error')
            } finally {
              clearTimeout(timeout)
            }
          }
          const cleanNow = async () => {
            if (phaseRef.current !== 'ready' || stats === null || stats.count === 0) return
            setPhase('cleaning')
            setError(null)
            const controller = new AbortController()
            const timeout = setTimeout(() => controller.abort(), 300_000)
            try {
              const response = await fetch('/session-deletion/orphans', {
                method: 'POST',
                signal: controller.signal,
                credentials: 'same-origin',
                headers: { 'content-type': 'application/json', accept: 'application/json' },
                body: JSON.stringify({ action: 'clean' }),
              })
              let payload = null
              try { payload = await response.json() } catch { /* fall through */ }
              if (!response.ok || payload === null) {
                throw new Error(payload?.message || t('error.generic'))
              }
              const cleaned = Number(payload.count) || 0
              const warningList = Array.isArray(payload.warnings) ? payload.warnings : []
              if (warningList.length === 0) {
                setOrphan(null)
                ctx.contextMenus.notify(t('orphan.toast', { n: cleaned }), true)
                return
              }
              setStats(prev => ({ ...prev, ...payload, count: cleaned }))
              setWarnings(warningList)
              setPhase('done')
            } catch (failure) {
              setError(asError(failure))
              setPhase('error')
            } finally {
              clearTimeout(timeout)
            }
          }

          React.useEffect(() => {
            if (startedRef.current) return
            startedRef.current = true
            void scanNow()
          }, [])

          React.useEffect(() => {
            const previous = document.activeElement
            const dialog = dialogRef.current
            const focusables = () => dialog === null
              ? []
              : [...dialog.querySelectorAll('button:not(:disabled)')]
            const onKeyDown = (event) => {
              if (event.defaultPrevented) return
              if (event.key === 'Escape' && !event.shiftKey) {
                event.preventDefault()
                close()
                return
              }
              if (event.key !== 'Tab') return
              const items = focusables()
              if (items.length === 0) {
                event.preventDefault()
                dialog?.focus()
                return
              }
              const first = items[0]
              const last = items[items.length - 1]
              if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
              }
            }
            document.addEventListener('keydown', onKeyDown, true)
            return () => {
              document.removeEventListener('keydown', onKeyDown, true)
              if (previous instanceof HTMLElement && previous.isConnected) {
                try { previous.focus() } catch { /* focus restoration is best effort */ }
              }
            }
          }, [])

          React.useEffect(() => {
            try {
              dialogRef.current?.querySelector('[data-sd-autofocus]')?.focus()
            } catch {
              // Focus is an enhancement.
            }
          }, [phase])

          const busy = phase === 'cleaning'
          const count = stats?.count ?? 0
          const size = formatSize(stats?.bytes ?? 0)
          const heading = phase === 'none' ? t('orphan.title') : t('orphan.title')

          return createPortal(
            h('div', { className: 'sd-root' },
              h('style', null, style),
              h('div', {
                className: 'sd-mask',
                'aria-hidden': 'true',
                onClick: () => { if (!busy) close() },
              }),
              h('div', {
                ref: dialogRef,
                className: 'sd-dialog',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'sd-orphan-title',
                'aria-busy': phase === 'scanning' || busy,
                tabIndex: -1,
              },
                h('div', { className: 'sd-header' },
                  h('h2', { id: 'sd-orphan-title', className: 'sd-title' }, heading),
                  h('button', {
                    type: 'button',
                    className: 'sd-close',
                    'aria-label': t('dialog.close'),
                    disabled: busy,
                    onClick: close,
                  }, '×'),
                ),
                phase === 'scanning'
                  ? h('div', { className: 'sd-status', role: 'status' }, t('orphan.scanning'))
                  : null,
                phase === 'error'
                  ? h('div', { className: 'sd-error', role: 'alert' }, error || t('error.generic'))
                  : null,
                (phase === 'ready' || phase === 'done')
                  ? h(React.Fragment, null,
                    phase === 'ready'
                      ? h('p', { className: 'sd-description' }, t('orphan.found', { n: count, size }))
                      : h('p', { className: 'sd-description' },
                        warnings.length > 0
                          ? t('orphan.cleanedWarnings', { n: count, w: warnings.length })
                          : t('orphan.cleaned', { n: count }),
                      ),
                    phase === 'ready'
                      ? h('p', { className: 'sd-details' }, t('orphan.usage', {
                        stored: stats?.storedCount ?? 0,
                        referenced: stats?.referencedCount ?? 0,
                      }))
                      : null,
                    phase === 'ready' && (stats?.skippedRecent ?? 0) > 0
                      ? h('p', { className: 'sd-details' }, t('orphan.recentSkipped', { n: stats.skippedRecent }))
                      : null,
                    h('p', { className: 'sd-details' }, t('orphan.graceNote')),
                    h('p', { className: 'sd-details' }, t('orphan.description')),
                    h('p', { className: 'sd-details' }, t('orphan.scopeNote')),
                    warnings.length > 0
                      ? h('ul', { className: 'sd-warning-list' },
                        warnings.map((item, index) => h('li', { key: index }, String(item))),
                      )
                      : null,
                  )
                  : null,
                phase === 'none'
                  ? h(React.Fragment, null,
                    h('p', { className: 'sd-description' }, t('orphan.none')),
                    h('p', { className: 'sd-details' }, t('orphan.usage', {
                      stored: stats?.storedCount ?? 0,
                      referenced: stats?.referencedCount ?? 0,
                    })),
                    h('p', { className: 'sd-details' }, t('orphan.scopeNote')),
                  )
                  : null,
                h('div', { className: 'sd-footer' },
                  phase === 'ready'
                    ? [
                      h('button', {
                        type: 'button',
                        key: 'cancel',
                        className: 'sd-button',
                        'data-sd-autofocus': '',
                        disabled: busy,
                        onClick: close,
                      }, t('dialog.cancel')),
                      h('button', {
                        type: 'button',
                        key: 'clean',
                        className: 'sd-button sd-danger',
                        disabled: busy,
                        onClick: () => { void cleanNow() },
                      }, t('orphan.confirm', { n: count })),
                    ]
                    : [
                      phase === 'error' || phase === 'done'
                        ? h('button', {
                          type: 'button',
                          key: 'again',
                          className: 'sd-button',
                          disabled: busy,
                          onClick: () => { void scanNow() },
                        }, t('orphan.again'))
                        : null,
                      h('button', {
                        type: 'button',
                        key: 'close',
                        className: 'sd-button',
                        'data-sd-autofocus': '',
                        disabled: busy,
                        onClick: close,
                      }, phase === 'scanning' || busy ? t('dialog.close') : t('dialog.close')),
                    ],
                ),
              ),
            ),
            document.body,
          )
        }

        const batchMenuStyle = `
.sd-more-action { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 8px 10px; border: none; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; text-align: left; cursor: pointer; }
.sd-more-action:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.sd-more-action:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
`

        function SidebarBatchAction({ onDismiss }) {
          return h(React.Fragment, null,
            h('style', null, batchMenuStyle),
            h('button', {
              type: 'button',
              role: 'menuitem',
              className: 'sd-more-action',
              onClick: () => {
                if (typeof onDismiss === 'function') onDismiss()
                openBatch(null)
              },
            }, h(BatchDeleteActionIcon), h('span', null, t('batch.menu'))),
          )
        }

        function SidebarOrphanAction({ onDismiss }) {
          return h(React.Fragment, null,
            h('style', null, batchMenuStyle),
            h('button', {
              type: 'button',
              role: 'menuitem',
              className: 'sd-more-action',
              onClick: () => {
                if (typeof onDismiss === 'function') onDismiss()
                openOrphanCleanup()
              },
            }, h(CleanupActionIcon), h('span', null, t('orphan.menu'))),
          )
        }

        ctx.effect(() => ctx.slots.inject('contextMenu.icon', function* () {
          yield ctx.slots.register({ name: 'contextMenu.icon', key: 'session-deletion.delete' }, TrashActionIcon)
          yield ctx.slots.register({ name: 'contextMenu.icon', key: 'session-deletion.batch' }, BatchDeleteActionIcon)
        }), 'session-deletion: context menu icons')

        ctx.effect(() => ctx.contextMenus.register({
          id: 'session.deletion.delete',
          target: 'session',
          order: 700,
          observe: () => [ctx.locale],
          resolve: (target) => [
            {
              id: 'delete',
              label: t('menu.delete'),
              icon: { key: 'session-deletion.delete' },
              danger: true,
              separatorBefore: true,
              afterContent: true,
              run: () => { openConfirm(target.sessionId, target.displayTitle) },
            },
            {
              id: 'batch',
              label: t('batch.menu'),
              icon: { key: 'session-deletion.batch' },
              danger: true,
              afterContent: true,
              run: () => { openBatch(target.sessionId) },
            },
          ],
        }), 'session-deletion: session menu item')

        ctx.effect(() => ctx.contextMenus.register({
          id: 'session.deletion.delete.header',
          target: 'sessionHeader',
          order: 900,
          observe: () => [ctx.locale],
          resolve: (target) => [
            {
              id: 'delete',
              label: t('menu.delete'),
              icon: { key: 'session-deletion.delete' },
              danger: true,
              separatorBefore: true,
              afterContent: true,
              run: () => {
                const summary = ctx.get('sessions')?.list?.getSnapshot?.()?.byId?.[target.sessionId]
                openConfirm(target.sessionId, summary?.displayTitle || '')
              },
            },
            {
              id: 'batch',
              label: t('batch.menu'),
              icon: { key: 'session-deletion.batch' },
              danger: true,
              afterContent: true,
              run: () => { openBatch(target.sessionId) },
            },
          ],
        }), 'session-deletion: session header menu item')

        ctx.effect(
          () => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
            name: 'shell.overlay',
            id: 'session-deletion-dialog',
            order: 50,
          }, SessionDeleteDialogHost)),
          'session-deletion: confirmation overlay',
        )

        ctx.effect(
          () => ctx.slots.inject('sidebar.panellist.actions', () => ctx.slots.register({
            name: 'sidebar.panellist.actions',
            id: 'session-deletion.batch',
            order: 800,
          }, SidebarBatchAction)),
          'session-deletion: sidebar batch action',
        )

        ctx.effect(
          () => ctx.slots.inject('sidebar.panellist.actions', () => ctx.slots.register({
            name: 'sidebar.panellist.actions',
            id: 'session-deletion.orphans',
            order: 801,
          }, SidebarOrphanAction)),
          'session-deletion: sidebar orphan cleanup action',
        )
      },
    }
  },
})
