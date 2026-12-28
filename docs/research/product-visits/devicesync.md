# Moving saved work to a second device

[Current contract](../../accounts/device-sync.md)

A reader arranged two shortcuts yesterday. Today they want both shortcuts and
their study schedule on a new phone, with larger text on the phone. The old
browser can also contain another person's boards and reading questions.
The reader should be able to finish the transfer from Settings and tell which
copy survived a disagreement.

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

## Author walkthrough

In the [Settings story](../../../apps/web/src/stories/account/settings/settings-page.stories.tsx),
select all categories. Save, inspect each result, clear the selection and cancel.
On a narrow screen keep the feature name, status and opener together. In the
[Products story](../../../apps/web/src/stories/discover/directories/products.stories.tsx),
save Journal followed by Dialogue before enabling sync. Use the same synthetic
reader for both stories. Give each browser independent local storage and a
shared [in-memory account](../../../apps/web/src/kernel/fake/account-sync.ts).
Choose Shortcuts, Study deck, Saved boards and Reader display in Settings on
each device. The second browser should have the ordered menu before opening
Products. A different viewer should see neither item.

In a separate visit start with Journal. Add Studio offline on one browser
and Dialogue online on the other. Reconnect, review both ordered menus, choose
the account version and clear it from the other browser. A stale continuation
must cause an account reread. Both local menus should survive and sync should
stop. This exercise covers browser behavior with a synthetic account. Deployment,
live grants and storage durability are separate from the browser observation.
