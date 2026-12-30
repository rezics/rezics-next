# Favorites

Each account has one private Favorites Collection with a stable ID even when empty. **Save link** adds a
Zone, Realm, Subject, Collection, published Conversation, discussion, review or exact Post. A second save
keeps the same member, note, order and audience. **Link saved** means this target is in the current reader’s
Favorites. Name Favorites in the receipt. A new link starts private, but another device may already have
shared the link. Show its audience only after the current reader’s refreshed state for this target confirms
the same save ID as the write. Include the current disclosed title or Post byline in the receipt when
available. Never fetch a title for the receipt or substitute a passage. An uncertain write gets no success receipt.

If the saved state is unknown, offer **Check saved status**. Keep the menu open while checking the
current reader's original request. Retry a failed discussion batch together. Show the bookmark and
its pressed state once known. Only confirmed absence enables **Save link** on a separate press.

**Add to collection** places the target in a separate [curated list](../../../../docs/capabilities/library/collections.md#one-collection-abstraction).
For example, an editor can introduce a reply near the beginning of the list and return to it with a different
caption at the end. Review the selected title and audience before confirming, and repeat both in the
receipt. Browse one owner page at a time or search by title prefix. Changing the page or prefix clears the choice.
A page with only ineligible rows still offers the returned continuation. Distinguish same-named destinations. For Subjects, reuse up to three disclosed previews per
collection to mark an exact match. Keep only the positive hint. A missing preview proves nothing about
other entries. Separately identify a successful addition on this visit for the same reader and target.
Either hint can offer another entry. Return focus to the original trigger after confirmation or dismissal.

**Remove saved link** moves the reader's Favorite and attached note to [Trash](../../../../docs/capabilities/accounts/deletion.md).
Both curated occurrences survive. Removing either occurrence leaves the other and the reader's Favorite alone. Collection editors
have no access to another person's private notes.

The saver can reopen Favorites on another signed-in device, edit a personal note, move the entry to the
top, switch date sort and remove it.
The account menu opens the same owner workspace on desktop and phone. Discussion links open the ordinary thread.
Post links open the same thread with the exact post selected.

## Returning to saved content

The Web address retains the sort and opaque continuation so Back can reopen the same page after a source
visit. Next and Previous replace the active page of 20 saves in place. A miss leaves the reader in
control of the next read. Back reopens only the addressed page, even after a long visit. The server rechecks the reader, order and each source on return. An expired continuation offers a
fresh first page. A saved discussion and a post in it remain separate destinations. Following the compact
topic rows in the [December 12 directory review](../../../../ref/web/reference-structure.md#outside-references),
lead with the destination and keep the private note underneath. Show the save date for a page or
discussion. Group date sorts by UTC save day within the page. Preserve manual rank even when neighboring dates differ.

Keep the save’s audience beside its source. On a public save, label the note as private.
More actions opens one row in place for visibility, notes, manual ordering and removal, subject to
each grant. Keep the identity visible during the choice. Escape closes the actions and returns focus
to the trigger. Close the note editor separately so a draft survives accidental dismissal.

Select enters a page-local mode for copying links and moving entries to the top. Keep audiences visible
and replace row actions with checkboxes. In this mode a normal press on a source also toggles selection.
Keep both operations in page order. Copy only readable source URLs and show the eligible count if
some selected rows have lost their sources. Never copy private notes. Cancel or change
the page, filters or order to clear selection. A pending move retains its separate recovery controls.

For an exact post, carry the current author, Post or Reply label, discussion title and original post time
from Save through Favorites and the visibility editor. A position in a sorted discussion only applies
to that particular page. Use one optional Accounts batch for the disclosed posts. A missing or deleted
account leaves the post time and title in place without a name or portrait. Never substitute the opening
author or quote a body, including for a spoiler. A private note stays separate from the link and its label.

For different posts with an identical byline, topic and time to the second, use a short source reference.
In Web Favorites, mark the last link saved in this tab when the current reader’s list contains the
confirmed save ID. Keep only that ID in memory for the live reader. A change in manual order must not
transfer the mark. A withdrawn source keeps the mark on the unavailable row without its old title or link.
For other same-named targets that still look alike, use a distinct save time or a short reference when
the time is unavailable or ambiguous.

Once Content has disclosed a page, Web may request its Subject previews in one bounded batch with the
same reader. Public records use an anonymous preview read. Show the shared cover and localized type only
on exact matches. Missing previews and redirects leave the disclosed link intact. A withheld target has
no preview. When returning from management, restore the selected source after rereading
the owner page. Keep the management cursor in memory for that history entry and reader only.

Use the header to filter loaded favorites by disclosed title, visible post author or private note.
Keep kind and order beside the list.
Match private notes even when the source is withheld. Disable the scoped field and switch while editing a
note or refreshing the list. Switching to global search opens an empty search and discards the draft.
Back restores the committed filter for the same live reader and exact entry. A standalone list without
a mounted header keeps its inline field.

Filter by saved page, discussion, exact post or unavailable source. Keep filters through order changes
and paging. A miss keeps the query and reports the number of loaded favorites checked. Apply the
same filters to newly loaded entries and keep continuation controls available even after a miss. After removing the last entry on the final page, return to the
previous known page or restart when its cursor is unknown.

On same-tab Back from a source, restore the filters and up to 20 previous page addresses only for the same
live reader and history entry. Focus the saved row after disclosure is rechecked, or the heading if the row
has gone or no longer matches. Respect focus changes while loading. Keep filter text in memory only, outside
URLs, history state, query keys, requests and persistent storage. A fresh load reads only the addressed page.

Keep one note editor open at a time. Save or cancel before changing the list or following a source in the
same tab. Show only the draft while its saved basis is unchanged. If a later read finds a different note,
keep the draft and show the new authorized note alongside it, including when the note was cleared. Replacing
that value takes a separate, explicit choice. Normal submission cannot overwrite a detected conflict.
On save or cancel, close the editor and return focus to its edit control if the reader has not moved elsewhere.
A failed save keeps the draft available for another attempt while the reader retains permission to edit.

Keep the source visible during removal. **Remove** marks the displayed entry and note, including
the absence of a note. A new observation cancels the mark. After a conflict, **Reload saved note**
refreshes Favorites. Review the row and start removal again. An unavailable row has no source
link but retains the owner's permitted controls. See [removal across devices](../../../../docs/research/product-visits/safenote.md).

On a source, first try removing the exact save with no note. On conflict, offer private review
only to a reader admitted to the list. Open the latest note on request and require a separate
confirmation. Keep the note in the open dialog only. If the save disappears or the source is
withheld, stop and use Favorites. Never copy a note into a menu, toast, URL or diagnostic.

## Sharing individual saves

New saves always start private. To share one, explicitly change its audience in Favorites or the
visibility editor. A public record shows the accessible target and title. The Collection itself, member
ID, note, order, save date and Post attribution remain private. When a source disappears the owner can
hide a public save. Making a save public requires current disclosure.

`GET /v1/contentFavorites/records` lists the owner's entries in descending save time and ID order. An
optional `audience` selects private or public records before pagination. `PATCH /v1/contentFavorites/:id`
accepts an audience change alone. It preserves notes and manual order.

`GET /v1/publicFavoriteRecords?accountId=…` serves guests, other readers and the owner visiting their
public profile under the same disclosure rules. The account must remain active, unfenced and open to
Collections in public views. A page seeks at most 21 records using the owner and audience index,
resolves up to 20 targets under the visitor's current permissions, then rechecks the bounded public
range, Content erasure fence, account and partition. Only still-visible target links appear. Continue
through sparse pages with the sealed cursor. This projection never grants source access. Passage
bookmarks and reading positions have no role here.

## Authority and disclosure

The owner API and management pages use the person's current account and the direct account grant
`gate:content_favorites` on the Global Context. It remains grant-only during delivery on `dev`. Read and
management actions require their respective current client scopes. Only the saving account can manage an entry.
The supplied entry ID authorizes nothing. Lookups and changes constrain the full owner key before reading an
entry. An unknown entry and another person's entry have the same outcomes.

`GET /v1/contentFavorites` returns the owner's stable `collectionId` and ordered entries. Every entry
uses the shared Collection membership fields. Its ID addresses the occurrence. Its `target` is the exact
[owner locator](../../../../docs/capabilities/catalogue/relationship-model.md#preserve-identity-and-access) and `resource` is the current
presentation. Only a disclosed catalogue Subject sets `subjectId`.
The public resource projection excludes private Post metadata.

`PUT /v1/contentFavorites/target` takes `{target}`. A Post needs its own ID only. Content finds its
current parent and checks the opening, ancestry and Post for the reader. A thread and one of its Posts
are distinct targets. A Collection reference names the Collection itself. Reject self-reference and
never copy, traverse or inherit nested members or permissions. Save and Unsave leave follows,
curated membership, reactions and shelf status unchanged.

`GET /v1/contentFavorites/states?family=post&id=…` checks a single target. For a managed list use
`family=subject&subjectOwner=library&id=…` on this same route. A thread request can also
carry up to 40 distinct comma-separated `postIds`. Return only disclosed saved Posts whose current
parent is the requested thread. A missing or withheld primary target returns `available: false`
without any save identity. State and page reads recheck owner admission and partition epoch after
obtaining current source summaries.

A [Conversation](../../../../docs/capabilities/knowledge/conversations.md) favorite stores only its public locator. The reader's Copy link
action cites the exact publication revision. Opening a saved page follows the current permitted publication
under the same locator. A hidden publication or an old locator after an identity change shows an unavailable
entry. A private draft ID never selects that public page. One page looks up at most 20 public locators in one
metadata query, then applies the same publication, owner and Subject checks as the reader for each selected
candidate. The title lookup selects no transcript bytes and never refills missing targets.

Creating a favorite requires current disclosure of the exact source. The private record stores
the target keys, note and ordering data in the account's home. Each list rechecks current Content disclosure.
For an exact post the owner list and owner records also return the author ID, creation time and whether
it replies to another post. Take these only from the final retained observation of that exact post after
ancestry and Access checks, alongside the current opening title. Never load a body or a parent excerpt
for a saved Post. Public records retain only the disclosed target and title. A withheld,
deleted or newly inaccessible source yields an unavailable entry with the owner's entry ID, audience, note and dates.
Its target, Subject ID and resource are null. The owner can still edit, reorder or remove it. Temporary
unavailability of the authority service keeps the read retryable. Direct navigation follows ordinary Content
disclosure again. Private reads use no-store responses.

## Ownership and bounds

Content owns `GET /v1/contentFavorites`, its bounded `/states` action-state read, `PUT /target` under the same
resource, `PATCH /:id` and `POST /:id/remove`. One active row per owner and exact target is both
the Favorite and its Collection membership. Duplicate saves preserve its ID, note and rank.

For review, supply only `favoriteId` to the owner list. Read one owner primary key with the usual
source disclosure and partition recheck. Return at most one entry and no continuation. Foreign and
absent IDs both yield an empty list. Never include notes in the bookmark state probe.

Removal requires a JSON body with exactly `expectedNote`, either the observed string or explicit
`null`. Under the same owner fence as annotation, compare the current note exactly, including
whitespace. A different value returns `409 conflict` without the stored text or any change.
Rank and visibility alone do not invalidate the note. An absent row gives the same empty success
as an actual removal. The command receipt binds the reviewed value through the existing keyed
digest. Reuse its key only for an identical retry. Receipts and events contain no note or source.

Withdrawal makes the row private and marks it deleted under the owner fence. The same transaction
registers the Favorite in Trash and emits the ordinary change event. Owner lists, direct review,
membership, sharing, state checks and editing all exclude withdrawn rows. Only the owner with
current Favorites read access can preview the private note in Trash. The preview omits source details,
including when the target is no longer available.

A fresh save starts a new private Favorite without inheriting the old note. Restore checks current
Favorites management and source access, then consumes the exact withdrawal under the owner fence.
If another active save exists, return `409 conflict` and leave both intact. Otherwise restore the
original ID, note, save time and rank privately. Sharing again requires a separate action. Clearing
Trash or reaching the deadline ends self-service access and leaves the row intact.

A note edit includes both `note` and `expectedNote`. Either can be null. A move alone omits both. For a new
command, Content compares the previously observed value under the owner's write lock before editing the note
or changing its position. A mismatch returns `409 conflict` without disclosing the stored value or applying
either change. The reader must reload the entry before deciding whether to replace the note. A retry of an
already confirmed command uses its original receipt even if another device has since changed the note.

Manual ordering starts with newest saves first.
Moving one entry updates only its rank, while date sorts continue to follow its save time. Cursor scope includes
the current owner and sort. Stable entry IDs break ties, and a page resolves only its bounded selected records.

The primary key is `(route, account_id, favorite_id)`. A unique active-row index on
`(route, account_id, target_family, target_id)` serves Save and state probes. Manual order, save date
and audience-filtered date order use corresponding active owner indexes. A save or entry edit makes point
index probes. Both date directions use the same date index. List work grows with the selected page and its
source disclosure probes.
It skips scanning other accounts and never refills withheld slots. Account erasure closes the Content fence and
deletes up to 50 active or withdrawn favorites at a time using the full primary key. The purge and participant's positive finding
commit together. Final proof rejects a remaining entry. The native history participant handles enrolled
command records separately.

## Acceptance

Exercise independent Favorites and repeated curated placements, saving a discussion and an exact Post,
same-account readback from a separate session, note and move
including retries, cursor scope, current source revocation with a preserved note, and cross-account concealment.
Save a Conversation alongside a Realm. Republish under the same public ID and read the new title, then withdraw
and verify the unavailable target retains its owner's private note and can be removed.
Restore a previously shared link privately, block restoration over a fresh save, and clear a withdrawn
link with an unavailable source. Verify that the hidden row retains the note.
Then erase the saving account through its native lifecycle and verify that the other account's favorites remain.
[Mounted API journey](../../test/content/favorites-http.test.ts) ·
[Content account erasure](../../test/content/account-erasure.test.ts)
