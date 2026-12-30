# Save a discussion selection in a Realm

A reader wants **Bugs**, **Translation** and an opening reference to a particular model.
The [directory](realm-discussions-contract.md) owns that question. A saved view keeps the
reader's name, operands and ordering. It acquires no read permission and has no effect on
unread positions, Favorites, [watches](watches-contract.md) or notification preferences.

Open **Saved views** beside the list heading. Choose a private name and save. To revise it,
set the desired filters and order first, then update the named view. Every replacement starts
unsubscribed. Opening a view starts a fresh directory visit. Share the ordinary selection
link to invite another visitor to run it with their own access. The private name, view ID,
subscription, result cursor and reply search phrase stay out of that link.

## Private account operations

The [API](routes.ts) exposes `client.accounts({ accountId })['discussion-views']` from
`@rezics/client`. Keep the same viewer for the read and command. Use a fresh idempotency
key for each decision and reuse it with exactly the same command after an uncertain response.

- `GET /v1/accounts/{accountId}/discussion-views` requires current self `account:read`.
  It returns up to 20 private records, including the original user-entered selections.
  These are personal inputs. There are no current Realm titles, labels, results, internal
  Board IDs or other readers' names. A reader who leaves can still unsubscribe or delete a view
  through Settings. A live directory read decides what they can open now.
- `PUT` at the same path requires self `account:update`. The [closed command](discussion-view-schemas.ts)
  returns `viewId` and `revision`. Check current state after a successful receipt. A conflict
  needs a fresh observation. Neither operation admits an operator acting for another person.

| Action | Operands and effect |
| --- | --- |
| `save` | Supply `realmId`, `policyRevision`, `name`, `selection` and `expectedRevision: 0`. Use an NFC name of 1–80 characters unique across the account. Replacement supplies the existing `viewId` and its current revision in the same Realm. |
| `subscribe` | Supply `viewId` and `expectedRevision`. Recheck the stored selection, original Board and live access. A new enrollment begins at command time. |
| `unsubscribe` | Supply the same identity and current revision. Drop all enrollment keys. The view stays available for reading. |
| `remove` | Supply the same identity and current revision. Move the view to Trash and end its alert subscription. The receipt identifies the removed revision. |

[Saving, restoring and enabling](discussion-views.ts) require private classification admission,
`realm:read`, `realm:read_discussion_classifications` and access to the selected paths and
Subjects. Keep the stable managed-list operands. Opening text is a list filter. Reply search
is a separate private operation. Reject cursor, field directory, exact Thread and private
phrase inputs. A stale choice cannot resolve to a new choice with the same name.

Removal hides the view and frees both its slot and its name immediately. The active inventory
and notification fanout exclude retained views. A pending alert cannot reuse the previous enrollment.
Account Trash shows the owner's original name and opening search term without resolving private labels
or results. Within 30 days the owner can restore the same selection and ID at a new revision while the
original Board and chosen paths remain accessible. The operation prefers the original slot, then a free
one. A duplicate active name or 20 occupied slots returns 409 and keeps the recovery ticket available.
Restoring never subscribes. Start a new subscription explicitly to receive future notices.
Manual clear and expiry end ordinary preview and restore while keeping both the name and selection.

Only the account stores the private name and selection. The event names its owner and has
an empty payload. The command digest binds the request. Account erasure removes the private
rows, dependent keys and enrolled History artifacts.

## New publication alerts

A subscription covers the whole saved selection. The returned `subscribed` flag records
enrollment only. Delivery also requires the account's `discussion_view` notification
preference. The [dialog](../../../../apps/web/src/community/realm-community/discussion-views.tsx)
links to that switch and never changes it. If the switch is off, the subscription remains
active and the finalizer records a refusal. Turning the switch on cannot replay a refusal.

For an edition, select its explicit opening Subject, **Questions only** and **No visible
replies**. A reader who is waiting for an answer can instead select **No visible accepted
answer**. The latter includes questions with visible discussion and no visible decision.
The reader can add **Bugs**, include child sections, require **Translation**, and search
for “freeze” in the title or opening. All or any applies only to the selected options.
The other conditions always intersect with them. Order only affects the visit.

Every valid selection can be subscribed to. A subscription must predate the Thread's
first publication, including release from draft. Later matches use the same cutoff and
the [180-day notice horizon](notifications-contract.md#delivery-limits) measured from that
opening. Subscribing, editing, restoring and importing do not backfill older Threads.

The [effect](board-watch-notices.ts) binds the payload, subject, event identity, time
and source position to the original outbox record. It seeks only subscriptions to
[events that can complete a selection](discussion-view-selection.ts).

| Event | What can complete a match |
| --- | --- |
| Opening publication | The new question, assignment, opening text, reference, empty field or absence of a visible reply or accepted answer. |
| Reply publication | The actual published reply and its current head must be readable to the recipient. An unrelated visible reply cannot stand in for it. A visible accepted answer excludes the “with replies, no accepted answer” selection. |
| Accepted answer | The exact live selection, readable reply and selected revision under the current place policy. An answer clear or a replaced decision cannot supply this evidence. |
| Approved reference | A newly approved option needed by the filter, backed by the current opening and an original reference. An [uninterrupted approval](classification-update.sql) survives unrelated filing changes. Removal or editing the opening invalidates it. |

A [retained public reply](erasure-contract.md) still counts after its author's account
is erased. It can trigger delivery when the published revision is still readable.
An erased earlier revision cannot qualify through a different retained head.

An approval can come before or after a reply or answer. Check all conditions on either
relevant event. For a delayed approval, compare the surviving readable choices before
its revision and through that revision. Require a new match then and a current match now.
If A and B are approved in order and both survive, **Any** first matches at A and **All**
at B. Processing those events in reverse order has the same result.

Recheck absence even when a reply was published before the opening event was processed.
A [readable nested reply](reads.ts) still counts below a deleted public parent. Check
Access on every ancestor, including the placeholder, and require the reply itself to
remain available. With answers off, readers can still distinguish no visible replies
from visible replies. A view needing acceptance waits for a usable policy and a new
matching event. Losing access or clearing an answer does not itself trigger an alert.

- Keep [surviving direct choices](classification-update.sql) and require the same path
  through [original parent IDs](classification-publication.ts) and today's readable
  choices for a child match. Keep approval paths from the approving decision.
  Moving a child into Bugs cannot deliver an old publication.
  An empty field must be absent both then and now. A removed choice cannot prove
  original absence.
- An explicit Subject must appear in both the original and current opening references.
  A title or a reply mentioning the model cannot replace that reference.
- Match the [directory's text](classification-source.sql) against both the publication
  and current disclosure. Use the full bounded title and the spoiler-free opening text.
  A changed title no longer proves an original title hit. Preserve only an unchanged
  bit for that purpose. A search term added on edit cannot trigger an alert. The
  [source read](board-watch-source.sql) receives eligible terms as bound parameters
  and returns matching positions. No reply body participates.

[Delivery](discussion-view-notices.ts) groups overlapping views by account before the first
decision. Confirm the private directory grant, policy, current path and Subject eligibility,
Realm and Post access for the actual recipient. Recheck the source and prove at least one
unchanged matching enrollment inside the recipient transaction before recording either
a send or a refusal. When the last qualified enrollment has changed, release the
recipient transaction and reconsider the page at the same cursor. This preserves an
unfinished reply window or a later match through a different subscription. Skip the
opening author and the event actor. A pending view consumes no decision. All matching
views and events share the opening Post as the finalization key and destination.
The [optional notice finalizer](notifications-contract.md) applies preferences,
mute, account status, duplicate suppression and replay protection. The Inbox rechecks the
destination. No notice contains the search, view name, field labels, reply or approver.

## Cost and continuation

A ninth enrollment can fall outside one delivery page. A nonmatching earlier view of the
same reader cannot suppress that ninth match. Scanning all saved views at publication
would also touch every unrelated reader. Instead a subscription indexes one necessary
original Subject, one required choice, each direct alternative when needed, or the Board
for a selection without a positive choice or Subject. A save writes no subscription.

- Each of 20 account slots holds up to 4 KiB of selection JSON. Each selection uses
  at most 32 keys for each of two relevant events. Changing a view reads one bounded
  owner range and at most eight fields with 64 options, plus one explicit Subject.
  Active slot and name indexes exclude retained rows. Restoration examines at most 20 slots.
  Terminal account erasure pages over all view IDs using the recipient's remaining page budget.
  At most 20 active views can have enrollment keys, so cascades touch at most 1,280 keys.
- [Each page](discussion-view-recipients.sql) seeks up to eight entries from each of at most
  257 indexed ranges for a single event type (Board, 64 original edges, 64 approval edges,
  128 original Subject IDs). Group and sort at most 2,056 raw keys. Each of at most eight
  accounts contributes at most 20 enrolled selections, 84 distinct Subject checks and
  one recipient decision. Release the range checkout before Access.
- At most 20 distinct search terms use the two bounded revision texts per eligible
  reader. No document bytes leave the database for this match. The publication
  transaction pins the original revision and up to 64 original edges. Filing binds
  up to 64 approval edges and the revision for each of at most 32 active approvals.
  Neither command visits subscribers.
- A [recipient activity check](discussion-view-activity.ts) needs at most two Post chains
  each for the accepted answer and triggering reply, plus the opening. When a decision
  needs to prove absence or find an earlier visible reply, inspect eight ordered reply
  keys and one lookahead per step. Unknown is never absence. Persist the unfinished
  enrollment and exact reply continuation. Discard that prefix if the Thread home changed.
- Each event has its own [progress](discussion-view-progress.sql) under the original
  publication's retention. The opening shares its work row with the Board pass. An eligible
  later event starts work only after finding a candidate. A reply source checks one Post
  and at most two revisions by ID. A verified withdrawal [closes that event](discussion-view-start.sql)
  with one insert or conditional update, even before the first page. Restoring the
  opening or reply cannot revive it. The final [source read](board-watch-source.sql)
  for each matching reader checks the same event and open page step. A worker still
  holding an older page must reload progress before deciding another recipient.
  A different event can still qualify the reader.
  Unverified input and expired openings write no progress. [Advance](discussion-view-advance.sql)
  past the last completed enrollment by database timestamp and view ID, including
  refusals. A conditional step prevents a replay from skipping unfinished evidence.
  The [native journey](../../test/content/publication-place-controls.test.ts) covers
  overlapping subscriptions, a match beyond the first enrollment page, hidden replies
  across windows and a disabled account preference. Work grows with candidate
  enrollments on these ranges, including false positives for popular Subjects.
