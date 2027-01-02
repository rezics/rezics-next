# Realm app links

Go to **Manage Realm → Settings → Realm apps**. Choose **Browse apps** to open the public
directory. Each name opens the app’s REZICS listing in a new tab without a referrer. Review the
publisher and website there before choosing the app. No publisher website loads during selection.

Add up to four distinct apps. **Move up** changes the display order. **Remove** also works for
unlisted apps, identified by their saved ID. Removing every link clears the list. **Review changes**
shows the proposed order and any removals. **Confirm and save** applies the whole selection.
The links grant no account, membership, or Realm permissions. Each reader decides whether to
visit an app and whether to authorize it separately.

## Request ownership

The management visit supplies the viewer, writable governance state, native management advice,
Realm head and ordered selection. Only opening Settings resolves existing IDs. Browsing requests
one directory page at a time. Skip up to three empty pages with advancing cursors per turn. Hidden panels
stop outstanding directory reads. The current visit retains its draft across sections and drops it
when the account or admission changes.

The Web POST uses the session CSRF header and matches the command subject against the prepared
session. A native Realm read establishes the stored IDs. Only additions must resolve in the live
public directory, so a missing listing or directory outage cannot block removal. The directory
receives public app IDs or a page cursor. Kernel receives only the ordered app IDs in the PATCH
body, rechecks management authority and writable governance, and compares the original revision.

After an uncertain save, retry repeats the original selection, revision and idempotency key.
Matching IDs on a newer Realm head alone cannot confirm the write. Kernel must return the matching
receipt.

## Compare an interrupted or conflicting edit

The app and reading schedule editors check the current Realm once after an interrupted or
conflicting save. The visible editor requests only its own selection. The Web read binds the
viewer, verifies the exact Realm and management grant on native Home and returns the current
revision and approved field only. An access denial hides the editor. A failed check leaves the
draft in place with a separate read retry. Matching values cannot settle an interrupted request.

After a conflict choose **Continue editing my draft** to work against the current version, or
**Discard draft** to use the displayed selection. Neither choice sends a command. The next
reviewed save uses a new key. A delayed comparison cannot consume or replace an uncertain retry.

## Accepted answers

Open **Manage Realm → Community** and choose **Off**, **Questions only** or **All discussions**.
Only a Realm manager can save this [setting](../realm-community/answer-settings.tsx). **Cancel**
restores the current choice. A stale or uncertain save checks that place's policy once. Keep the
manager's selection alongside the current mode until they choose what to save. A second deliberate
save of the same choice at the same revision after a lost response reuses the original key.
Changing the policy preserves earlier selections.

A Global moderator uses **Discussions → Accepted answers** in Global. The same editor requests
the explicit Global Context. The [server function](../realm-community/publication-controls-server.ts)
checks the signed-in session and forwards the original policy revision with an idempotency key.
The [native policy](../../../../../services/kernel/src/content/reviews-contract.md#accepted-answers)
checks current access on every read and command.
