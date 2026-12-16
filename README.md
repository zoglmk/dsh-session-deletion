# Session deletion for DeepSeek Harness

Adds a **Delete session…** action to every session's sidebar `…` menu and the
session header menu. Selecting it opens a confirmation dialog; only
**Delete permanently** runs the deletion. The action is only reachable from
the user interface.

## Install

In DeepSeek Harness Web, open **Plugins → + Add plugin** and enter the Git
repository address:

```
https://github.com/zoglmk/dsh-session-deletion
```

Then enable **删除会话** from the Plugins page. DSH 0.3.0-rc.2 is the tested
version; see [COMPATIBILITY.md](COMPATIBILITY.md) for the upgrade checklist.

## What it removes

After confirmation, the plugin removes the selected session's:

- append-only session log directory (all stored generations and the lock),
- subagent sessions in its session-lineage subtree (forks, side conversations
  and rewind children stay independent),
- workspace membership, pin, and archive entry,
- persisted projection-cache checkpoint,
- spill files under the current and prior default spill roots,
- session-owned Office-kit outputs,
- session auto-resume marker and in-memory read-status record, and
- image/file attachments that no remaining session references.

When an attachment is removed, the shared derived request-image cache under
`<DSH_HOME>/cache/attachments/request-images` is cleared as well; it is
regenerated on demand. A running session is cancelled and its live Agent is
closed before its files are touched. The Host also emits the normal
`api-session/removed` notification so sidebars update without a page reload.

It does **not** delete project files in the workspace, scheduled tasks that
target the session, exported copies outside DSH's own storage, or content
already sent to an external service. A task that targets a deleted session
will fail to deliver in future.

## Where to find it

In the DeepSeek Harness Web sidebar, expand a workspace, open the `…` menu on
a session row, and choose **删除会话…** (or **Delete session…** in English).
The confirmation dialog describes exactly what will be removed. After success
the session disappears from the sidebar and a confirmation notice appears.
If the deleted session is the one currently open, the main view is cleared to
the workspace chooser instead of showing an unavailable conversation.

## Batch deletion

Open **批量删除会话…** from any session's `…` menu (this also works for sessions
under **未分组**) or from the sidebar's **更多** menu. The batch dialog:

- lists top-level sessions with their project (or **未分组**), running state,
  current/blank markers, and a title/project filter; the current session is
  marked but nothing is selected when the dialog opens;
- supports ticking arbitrary sessions, **全选当前** for the filtered list, and
  **只选未分组** for sessions that have no workspace directory; selecting
  ungrouped sessions also switches the filter to the ungrouped list so the
  selection can be reviewed before confirming;
- warns when any selected session is running, since deletion stops it first;
- requires a separate **永久删除 N 个会话** confirmation and shows per-session
  failures and unfinished cleanup steps if the batch partly fails.

The same cleanup rules apply to each selected session. Selecting both a parent
and its subagent child is safe: the duplicate selection is not deleted twice.

Both the single and batch deletion dialogs have an **Also clean attachments
referenced only by this session / these sessions** checkbox. It is checked by
default; unchecking it leaves attachment objects alone while still deleting the
session logs and other per-session data.

## Clean unused attachments

Open **更多 → 清理未引用附件…** to scan the session-persistence directory (not
only the validated session list), including live snapshots and legacy raw
logs, and find stored image/file attachments that no session references any
more. The dialog shows the count, size, and how many stored/referenced ids were
found, then asks for a separate permanent confirmation before deleting
anything. It only checks references in session logs; copies held elsewhere are
outside the scan. To protect uploads that are saved before they appear in a
log, unreferenced attachments are only eligible after a 24-hour safety window.
If a stored session log cannot be read or decoded, the scan fails closed and
deletes nothing.

Cleanup is best effort after the log itself is gone. If a secondary cleanup
(for example, an attachment shared-reference scan) cannot be completed, the
notice lists the unfinished cleanup steps. The session remains deleted.

Some old session generations may be rejected by DSH's normal migration reader
(for example, a legacy `permission/preset` payload with an extra `origin`
field). Attachment discovery for such sessions falls back to a raw text scan
of the stored log. If that scan cannot decode a compressed log, the plugin
keeps the candidate attachments instead of guessing.

## Safety

The browser half only calls the plugin's own Host routes
`POST /session-deletion/delete`, `/delete-batch`, and `/orphans`. The Host
explicitly requires an owner peer, accepts at most 16 KiB, validates the body,
serializes overlapping deletes, and refuses paths that are not real
directories inside the configured session-persistence root. There is no undo.

This build supports the JSONL directory persistence backend only. If a
different backend (for example SQLite) is active, or a target log cannot be
read/decoded or confirmed removed, the plugin refuses or aborts rather than
claiming the session is gone and removing attachments it might still use.

The plugin relies on the installed DSH 0.3 session services and on teardown
internals because the installed session-persistence seam has no delete API.
Re-test it after upgrading DSH; `engines.dsh` pins the tested minor range.
See [COMPATIBILITY.md](COMPATIBILITY.md) for the feature probe and the
post-upgrade checklist.

## Disabling

Disable or remove the plugin in **Plugins** to stop offering the button.
Previously deleted sessions stay deleted.
