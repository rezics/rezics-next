# Sync a saved item

[User choices and product owners](../../../../docs/capabilities/accounts/device-sync.md) ·
[Application Data operations](../../../../services/kernel/src/application-data/README.md#selected-website-data)

Use an existing account operation when one owns the record. For example, Tables
uses the table revision in Kernel. Adding a second version history here would
make an edit on one device compete with two different heads.

## One saved item

The [feature adapter](types.ts) defines a unit the person can recognize and
choose between. An ordered menu is one decision. Two observations about
unrelated passages can be accepted independently. An adapter needs no mounted
editor. Both the [Settings loader](registry.ts) and the feature call the same
factory. A signed-in product uses its private store by default. A guest shelf,
an unscoped backup and an unfinished editor require a separate decision.

- Read the complete account-specific selection. Use stable keys and canonical
  JSON. Reject invalid or partial snapshots. A missing item after a successful
  complete read can propagate a removal. A failed read must never do so.
- Apply an incoming item under the local store's transaction or write lock.
  Compare its exact expected prior value, check the abort signal and refuse
  a stale write. Preserve local limits without evicting a different entry.
- Signal `syncChanged` after a local commit. For a received change, refresh
  idle views and keep the earlier baseline of an open unsaved editor. Never
  turn receipt of an item into a content fetch, publication or purchase.
- Describe both versions with the smallest useful difference. Avoid copying
  private source bodies into a label or fetching them to display it.
  Merge only changes the product can prove independent. Return undefined
  when the reader needs to choose. A null result represents a removal.

## Open and resume

The [signed-in root](../routes/__root.tsx) starts a [dispatcher](dispatcher.ts)
for the current reader. Check once after sign-in, on foreground and reconnect,
and every minute while visible. Coalesce concurrent tabs with a non-blocking
Web Lock. A browser with every category paused skips this work. A single
summary returns generation and sequence for existing Website areas. Compare
that hint with the last completed pass and the marker from local saves.
Only a local change marker or a changed remote version schedules an idle pass.
Mark each committed private edit against its original account, even if the
product has closed, the area is paused or the session has since changed.
Only a current session for that account may send it. Sign-in never enumerates
product databases. Resuming removes the saved pause.

The summary owns no user data. Never use a missing head to delete local rows.
A visible pass reads one small IndexedDB row for that account. If Web Storage
cannot mark an edit, the same row retains a separate marker for its category.
A completed pass acknowledges only the remote and local versions it saw, in
one transaction for all completed categories. It never clears a writer's marker.
A racing edit, new server write or conflict still needs another pass.
Only a conflict-free read without writes or queued changes can show **Synced** and count in Settings.
When reviewing delivery, hold the reply for a saved route step, mark and save the next step, then
release only the first reply. Both the category and the total must wait for the second write and
its verifying read. Open the same route on another device and compare the next step. Opening a feature
and **Sync now** both use the journal regardless of hints. A stable conflict
still needs a user choice in that product or in Settings.

## A reconciliation pass

The [controller](controller.ts) shares one operation per active account and area
in a tab and runs up to three areas at once. It checks the live browser session
and local enrollment. Web Locks serialize same-area passes between tabs where
available. The [server request](request.server.ts) rechecks the subject using
the current session. [Transport](remote.ts) validates the page and requires
write access before merging. A private response cannot be reused across viewers.

The [journal](../../../../packages/account-sync/src/journal.ts) stores the last common value, remote value, revision,
generation, continuation and outstanding batch together. Its stamp prevents a
second tab from overwriting a newer journal. The [reconciler](../../../../packages/account-sync/src/reconcile.ts)
reads through the last remote page before interpreting local absence. Compare
each side with the common value. On a first pairing, an account tombstone
opposite a surviving local edit requires review. Apply removals before
additions so a full shelf can rotate entries.

Record the exact pending batch before sending. Reuse its request identity only
for identical changes at the same revisions. If a reply was lost, a matching
next revision proves that the pending value is the ancestor of subsequent
local edits. A competing revision triggers a reread. A decision binds both
values and the remote revision shown to the user.

A full device may be unable to persist a new journal. A fully read account
cursor can still support an explicit clear, subject to Kernel's latest-state
check. Pause before forgetting a cleared generation. Without that ordering a
returning device could silently populate an empty account.
