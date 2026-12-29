# Moving saved work to a second device

[Current contract](../../capabilities/accounts/device-sync.md)

A reader arranged two shortcuts yesterday. Today they want both shortcuts and
their study schedule on a new phone, with larger text on the phone. The old
browser can also contain another person's boards and reading questions.
The new phone should pick up saved work at sign-in, keep the phone’s chosen
exceptions and say which copy survived a disagreement.

## Decisions from other products

- [Firefox category choices](https://support.mozilla.org/en-US/kb/how-do-i-choose-what-information-sync-firefox)
  let people review which types of data to include. Put the choice in one account
  section and also beside the work. Preserve the local menu, layout or shelf
  when a reader opts out. A count of selections cannot confirm delivery.
- [Anki's sync guide](https://docs.ankiweb.net/syncing.html) describes automatic
  checks when opening or closing a collection and situations that require
  choosing a direction. Save locally and signal a change immediately. A tab
  may disappear before a final network request. Keep the deck, schedule, sets
  and pause consistent through one choice when a conflict cannot merge.
- [Joplin's synchronizer](https://joplinapp.org/help/dev/spec/sync/) tracks
  individual items and targets. Use the exact account, feature and saved item
  for continuity. Catch up on return and reconnect. Never decode a failed
  read as an instruction to remove all items.
- [Joplin's conflict notebook](https://joplinapp.org/help/apps/conflict/)
  keeps a local copy available after competing edits. In Web, keep both versions
  visible for review before replacing either. When an editor is dirty, leave
  the in-progress work available for a separate save or copy. For competing
  versions of a saved item, choose explicitly instead of comparing device clocks.

## Default behavior and architecture

- [Chrome account storage](https://support.google.com/chrome/answer/165139?hl=en)
  offers a separate action for items saved while signed out. Keep that ownership
  boundary. Default new private work to the signed-in library and leave a shared
  device collection intact until someone selects the exact text or sites.
- [Chrome host permission and cookies](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies)
  allow an extension page to send a site request with the site's existing
  session under supported cookie settings. [Extension identity](https://developer.chrome.com/docs/extensions/reference/manifest/key)
  gives each installed build a stable origin. Use the current Website session
  with a narrowly scoped [companion endpoint](../../../apps/web/src/account-sync/companion.server.ts).
  Follow [OWASP's origin, request header and token guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
  Recheck the owner on every request. An origin alone cannot identify a person.
- [Google Drive change tracking](https://developers.google.com/workspace/drive/api/guides/manage-changes)
  advances a continuation after changes are consumed. [CouchDB replication](https://docs.couchdb.org/en/stable/replication/protocol.html)
  records checkpoints for resuming interrupted work. Use one lightweight version
  summary per visible Website session and a journal for each product, account and
  site. A device should not download sixteen libraries to learn that one shortcut
  changed. Retry one exact batch after an interruption. Preserve explicit deletes
  and the generation of a clear. Sharing a last-write timestamp would lose the
  independent edit made while the second device was offline.
- Browser tabs can [try a Web Lock without waiting](https://developer.mozilla.org/en-US/docs/Web/API/LockManager/request).
  That request cannot take an abort signal. Check cancellation inside the callback
  and pass the signal to the actual data requests. Keep the individual area locks
  abortable while queued. A hidden or closed tab may not run. Local saves need a
  durable next-open reminder even when a connection was available at edit time.

A visible-minute interval bounds requests on idle foreground pages but has a
delay for a change made elsewhere. Reconsider server notifications when actual
delivery latency and active-session costs warrant maintaining a connection.
A per-document CRDT would need each product to define structural merge rules,
including ordered lists and deleted highlights. Use independent item revisions
where possible and a human choice at the smallest safe boundary elsewhere.

## Author walkthrough

In the [Settings story](../../../apps/web/src/stories/account/settings/settings-page.stories.tsx),
open a new account. All sixteen choices start checked. Pause all, reload, enable
all and pause just Shortcuts. The two counts distinguish choices from delivery.
Use the same synthetic viewer for the [Products story](../../../apps/web/src/stories/discover/directories/products.stories.tsx)
and Settings. Give each browser independent local state with one shared
[in-memory account](../../../apps/web/src/kernel/fake/account-sync.ts).

Save Journal on desktop. On the new phone leave Products closed. The first
summary should cause one Shortcuts read. Returning without edits should request
just the summary. Pause all, return, then open Products. The local menu should
survive without a further request. Another viewer must not inherit it.

Add Studio offline in one browser and Dialogue online in the other. Reconnect,
review both ordered menus and choose the account version. Clear the account copy
from the other browser. The next read must pause with both local menus intact.
A browser observation with a simulated account cannot establish deployed grants
or the durability of a live storage partition.
