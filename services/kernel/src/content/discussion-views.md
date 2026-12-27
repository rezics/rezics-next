# Save a discussion selection in a Realm

A reader wants **Bugs**, **Translation** and an opening reference to a particular model.
The [directory](realm-discussions-contract.md) owns that question. A saved view keeps the
reader's name, operands and ordering. It acquires no read permission and has no effect on
unread positions, Favorites, [watches](watches-contract.md) or notification preferences.

Open **Saved views** beside the list heading. Choose a private name and save. To revise it,
set the desired filters and order first, then update the named view. Every replacement starts
with alerts off. Opening a view starts a fresh directory visit. Share the ordinary selection
link to invite another visitor to run it with their own access. The private name, view ID,
subscription, result cursor and reply search phrase stay out of that link.

## Private account operations

The [API](routes.ts) exposes `client.accounts({ accountId })['discussion-views']` from
`@rezics/client`. Keep the same viewer for the read and command. Use a fresh idempotency
key for each decision and reuse it with exactly the same command after an uncertain response.

- `GET /v1/accounts/{accountId}/discussion-views` requires current self `account:read`.
  It returns up to 20 private records, including the original user-entered selections.
  These are personal inputs. There are no current Realm titles, labels, results, internal
  Board IDs or other readers' names. A reader who leaves can still stop or delete a view
  through Settings. A live directory read decides what they can open now.
- `PUT` at the same path requires self `account:update`. The [closed command](discussion-view-schemas.ts)
  returns `viewId` and `revision`. Check current state after a successful receipt. A conflict
  needs a fresh observation. Neither operation admits an operator acting for another person.

| Action | Operands and effect |
| --- | --- |
| `save` | Supply `realmId`, `policyRevision`, `name`, `selection` and `expectedRevision: 0`. Use an NFC name of 1–80 characters unique across the account. Replacement supplies the existing `viewId` and its current revision in the same Realm. |
| `subscribe` | Supply `viewId` and `expectedRevision`. Recheck the stored selection, original Board and live access. A new enrollment begins at command time. |
| `unsubscribe` | Supply the same identity and current revision. Drop all enrollment keys. The view stays available for reading. |
| `remove` | Supply the same identity and current revision. Delete the view and all its keys. The receipt identifies the removed revision. |

[Saving and enabling](discussion-views.ts) require private classification admission,
`realm:read`, `realm:read_discussion_classifications` and access to the selected paths and
Subjects. Keep the stable managed-list operands. Opening text is a list filter. Reply search
is a separate private operation. Reject cursor, field directory, exact Thread and private
phrase inputs. A stale choice cannot resolve to a new choice with the same name.

Only the account stores the private name and selection. The event names its owner and has
an empty payload. The command digest binds the request. Account erasure removes the private
rows, dependent keys and enrolled History artifacts.

## New publication alerts

A reader can separately enable Inbox alerts for all or any direct assignment choices,
an explicit opening Subject and the question flag. The Subject and question flag always
intersect with the choice test. Sorting does not affect the event. Text, descendants,
approval, missing-field and status predicates can be saved for reading. They have no
first-publication subscription here. Keep the whole predicate intact when an alert is
unavailable.

The [publication effect](board-watch-notices.ts) validates the exact outbox identity and
first published revision. The same rule applies to a draft's first publication. A reply,
later edit, refiling or restore cannot start delivery. Check [surviving direct choices](classification-update.sql)
and references present on both the original and current opening. A title or a reply mentioning
a model cannot substitute for an explicit reference.

[Delivery](discussion-view-notices.ts) groups overlapping views by account before the first
decision. Confirm the private directory grant, policy, current path and Subject eligibility,
Realm and Post access for the actual recipient. Recheck the source and prove at least one
unchanged matching enrollment inside the recipient transaction. A reader cannot notify
themselves. The [optional notice finalizer](notifications-contract.md) applies preferences,
mute, account status, duplicate suppression and replay protection. The Inbox rechecks the
destination. No notice contains the search, view name or field labels.

## Cost and continuation

A ninth enrollment can fall outside one delivery page. A nonmatching earlier view of the
same reader cannot suppress that ninth match. Scanning all saved views at publication
would also touch every unrelated reader. Instead a subscription indexes one necessary
original Subject, one required choice, each direct alternative when needed, or the Board
for unfiltered and question-only views. A save writes no subscription.

- At most 20 account slots, 4 KiB of selection JSON per slot and 32 alert keys per view.
  Changing a view reads one bounded owner range and at most eight fields with 64 options,
  plus one explicit Subject. Status selections also use one bounded current listing read.
  Erasure deletes at most 20 views and cascades to at most 640 dependent keys.
- [Each page](discussion-view-recipients.sql) seeks up to eight entries from each of at most
  161 indexed ranges (Board, 32 publication choices and 128 original Subject IDs). Group and
  sort at most 1,288 raw keys. Advance by the last examined database timestamp and view ID,
  including a page of refusals. Each of at most eight accounts contributes a maximum of 20
  enrolled selections, 84 distinct Subject checks and one recipient decision. Release the
  range checkout before Access. No revision body is needed.
- Progress shares the original publication's retention and stores a separate cursor from
  Board watches. A failed page can resume under the same event. Committed sends and refusals
  survive retries. In steady state the work grows with candidate enrollments on these
  ranges, including false positives for popular Subjects. The synchronous publish command
  never waits for those readers. The [native journey](../../test/content/publication-place-controls.test.ts)
  covers a qualifying selection beyond the first page. This bound is independent of
  unrelated history and makes no throughput guarantee for a hot publication.
