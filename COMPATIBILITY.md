# DSH compatibility

Tested against DeepSeek Harness **0.3.0-rc.2**. The `engines.dsh` range
`^0.3.0-rc.2` admits later 0.3.x releases. DSH refuses to load the bundle when
the range no longer matches, instead of loading an adapter whose assumptions
may have changed.

DSH 0.3.0-rc.2 has no public delete-session API. This plugin therefore:

- uses the public session persistence, session store, session query, storage
  and web-server services for discovery and cleanup;
- follows the Agent loop's shutdown sequence for live sessions
  (`cancel` → `whenIdle` → `scope.dispose` → `session.data.close` → detach);
- checks the Host methods it needs before mutating anything
  (`checkHostCompatibility`) and returns `incompatible-runtime` when they are
  missing;
- fails closed for unknown persistence backends, unreadable logs and partial
  snapshot information.

## Checklist after a DSH update

1. Install/enable the bundle on the new DSH version. If DSH reports
   `incompatible-version`, do not just widen the range: run the checklist
   first, then publish a new plugin version with that range.
2. Run `node --check client.js index.js session-deletion.js` and
   `node --test test/*.test.mjs`.
3. Open **Plugins → 删除会话** and confirm the plugin is enabled and menu
   entries/icons render. Reload the page after client builds.
4. Create a disposable blank session, delete it from the session menu, confirm
   the toast/list update, then run **更多 → 清理未引用附件…** and confirm its
   scan succeeds without deleting referenced files.
5. After upgrading Agent/session packages, re-check the live teardown order
   listed above and re-test deleting a running disposable session.

If an internal API changes, the plugin should stop before deletion and report
which capability is missing. Fix the adapter and add a regression test before
widening `engines.dsh`.
