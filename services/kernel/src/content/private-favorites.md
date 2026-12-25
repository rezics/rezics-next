# Content favorites

A person can save a Zone, Realm, Subject, Collection, published Conversation, ordinary discussion or exact post.
On another signed-in device they can reopen Favorites, edit a personal note, move the entry to the top,
switch date sort and remove it.
The account menu opens the same owner workspace on desktop and phone. Discussion links open the ordinary thread.
Post links open the same thread with the exact post selected.

## Returning to saved content

The Web address retains the sort and opaque continuation so Back can reopen the same page after a source
visit. The server rechecks the reader, order and each source on return. An expired continuation offers a
fresh first page. A saved discussion and a post in it remain separate destinations. Following the compact
topic rows in the [December 12 directory review](../../../../ref/web/reference-structure.md#outside-references),
lead with the destination and keep the private note underneath. Show the save date for a page or
discussion. Group date sorts by UTC save day within the page. Preserve manual rank even when neighboring dates differ.

Keep the saved link’s audience beside its source. On a public link, label the note as private.
More actions opens one row in place for visibility, notes, manual ordering and removal, subject to
each grant. Keep the identity visible during the choice. Escape closes the actions and returns focus
to the trigger. Close the note editor separately so a draft survives accidental dismissal.

Select enters a page-local mode for copying links and moving entries to the top. Keep audiences visible
and replace row actions with checkboxes. In this mode a normal press on a source also toggles selection.
Keep both operations in page order. Copy only readable source URLs and show the eligible count if
some selected rows have lost their sources. Never copy private notes or destinations. Cancel or change
the page, filters or order to clear selection. A pending move retains its separate recovery controls.

For an exact post, carry the current author, Post or Reply label, discussion title and original post time
from Save link through Favorites and the visibility editor. A position in a sorted discussion only applies
to that particular page. Use one optional Accounts batch for the disclosed posts. A missing or deleted
account leaves the post time and title in place without a name or portrait. Never substitute the opening
author or quote a body, including for a spoiler. A private note stays separate from the link and its label.

For different posts with an identical byline, topic and time to the second, use a short source reference.
For other same-named targets use a distinct save time or a short reference when the time is unavailable or
ambiguous. Multiple copies of one source keep the same identity and use their destinations to distinguish them.

Once Content has disclosed a page, Web may request its Subject previews in one bounded batch with the
same reader. Public records use an anonymous preview read. Show the shared cover and localized type only
on exact matches. Missing previews and redirects leave the disclosed link intact. A withheld target has
no preview. When returning from management, restore the selected source or destination after rereading
the owner page. Keep the management cursor in memory for that history entry and reader only.

Use the header to filter this page by disclosed title, visible post author or private note. Keep kind and order beside the list.
Match private notes even when the source is withheld. Disable the scoped field and switch while editing a
note or refreshing the list. Switching to global search opens an empty search and discards the draft.
Back restores the committed filter for the same live reader and exact entry. A standalone list without
a mounted header keeps its inline field.

Filter by saved page, discussion, exact post or unavailable source. Keep filters through order changes
and paging. Report matches against the current page only. An empty page or a page with no matches
keeps its available paging controls. After removing the last entry on the final page, return to the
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

In Favorites, the Collection’s saved links panel and the source picker, mark only the selected copy for removal and offer Undo before sending the command. Changing destinations cancels the pending removal. Confirmation
removes the saved entry and note. Undo cancels only the pending choice. Neither action changes the source.
Verify the unavailable row has no source link and retains only the owner's permitted controls on phone and desktop.

## Sharing individual links

Choose Private or Public when saving. Settings → Privacy → Save link applies to every destination,
including a link to a Collection itself. Choosing another audience in the dialog affects only this save.
Repeating a save preserves its existing audience. Reopen Save link to check all copies of this
exact source, select a destination and confirm a new audience there. Keep removal separate. A failed
lookup offers retry without showing a default. After a change, including an uncertain response,
confirm the same entry ID and audience against a fresh owner read.

In Favorites and the curator’s Saved links, show the audience beside each link. Edit the exact copy
in place. When Content withholds the source, allow a public link to become private and keep a private
link read-only for visibility until the source is available. Open Manage visibility in Favorites to
filter across destinations and change individual links. Sharing a link never shares
the destination Collection, its members, notes, rank, dates or save ID. Saving the same target in two
places creates independent records. Each must be made private to remove both links from the public view.

The owner sees the source and destination together on each row, in the visibility editor and in the
confirmation, including when a change removes the row from the current filter. Use the entry ID for
the edit and readback. Identical source names can refer to different entries across pages. A destination
link opens the exact Collection. Distinguish same-named Collections on the page by ID. If a destination
becomes unavailable, show the save time or the record ID when times coincide. The owner can still
hide a public link when the source or destination disappears.

`GET /v1/contentFavorites/records` lists the owner's entries in descending save time and ID order.
Only the owner sees the save time and destination. A null stored Collection ID means
Favorites. For each distinct Collection on the page, Library checks read access, active curated membership
and the current curator before returning its ID and title. Resolve at most 20 destinations, four at a time.
A deleted or inaccessible Collection returns a null destination. Temporary failure keeps the page retryable.
An optional `audience` selects private or public rows before pagination. `PATCH /v1/contentFavorites/:id`
accepts an audience change alone. It leaves personal notes and manual order intact. Owners can hide
a shared record even if its source is unavailable.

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

**Save link** opens a destination picker. Opening, cancelling or paging leaves the target unchanged.
The picker requests `GET /v1/contentFavorites/states?copies=first` with one page, discussion or exact
post. Each continuation binds the account, target and partition epoch. Read up to 21 rows from the
owner and target index, disclose up to 20 destinations using the records rules, and include the selected
copy even outside that window. Withhold the entire window if the exact source is unavailable. Batch
thread checks omit `copies`. A page is identified by `resourceKind`
and `resourceId` in both the state and save requests. Content asks the installed Library presentation
reader for current Subject, Collection, Realm and Zone summaries. A Zone uses its native target adapter.
Only the source owner supplies the displayed title. Save and Unsave leave following, membership and
shelf status unchanged. Each destination has one entry for a page across card and hero placements.

A [Conversation](../../../../docs/conversations.md) favorite stores only its public locator. The reader's Copy link
action cites the exact publication revision. Opening a saved page follows the current permitted publication
under the same locator. A hidden publication or an old locator after an identity change shows an unavailable
entry. A private draft ID never selects that public page. One page looks up at most 20 public locators in one
metadata query, then applies the same publication, owner and Subject checks as the reader for each selected
candidate. The title lookup selects no transcript bytes and never refills missing targets.

Favorites is the default destination. An admitted reader can also open New collection in another tab,
return to the picker and select the new destination. Creation never saves a link on its own. A nonempty `collectionId` selects the saved links of
an active curated Collection owned by this account. Library rechecks that destination on list, state
and save. Its current curator can read the links on the Collection detail page. Publication, membership,
search and exports of the curated works omit saved links, even if the owner shares them separately. The same source can be saved
independently to different destinations. A Collection link references its identity once. Self-links are
rejected. No members, nested links or permissions are copied, traversed or inherited.

Creating a favorite requires current disclosure of the exact source. The private record stores
the target keys, note and ordering data in the account's home. Each list rechecks current Content disclosure.
For an exact post the owner list and owner records also return the author ID, creation time and whether
it replies to another post. Take these only from the final retained observation of that exact post after
ancestry and Access checks, alongside the current opening title. Never load a body or a parent excerpt
for a saved link. Public records retain only the disclosed link and title. A withheld,
deleted or newly inaccessible source yields an unavailable entry with the owner's entry ID, audience, note and dates.
Its source keys, title and destination are omitted. The owner can still edit, reorder or remove it. Temporary
unavailability of the authority service keeps the read retryable. Direct navigation follows ordinary Content
disclosure again. Private reads use no-store responses.

## Ownership and bounds

Content owns `GET /v1/contentFavorites`, its bounded `/states` action-state read, `PUT /target` under the same
resource and `PATCH` and `DELETE` over an entry ID. Each owner has one entry per destination, resource kind, target and optional post.
Duplicate saves return the existing ID and preserve its note and rank. Removing an already absent entry has
the same response as removing an existing one. Mutations use the native command receipt scoped to the account.
Receipts and outbox events carry no source identity or note.

A note edit includes both `note` and `expectedNote`. Either can be null. A move alone omits both. For a new
command, Content compares the previously observed value under the owner's write lock before editing the note
or changing its position. A mismatch returns `409 conflict` without disclosing the stored value or applying
either change. The reader must reload the entry before deciding whether to replace the note. A retry of an
already confirmed command uses its original receipt even if another device has since changed the note.

Manual ordering starts with newest saves first.
Moving one entry updates only its rank, while date sorts continue to follow its save time. Cursor scope includes
the current owner and sort. Stable entry IDs break ties, and a page resolves only its bounded selected records.

The owner index is the entry key `(route, account_id, favorite_id)`. Target uniqueness and the manual and date
sorts use corresponding owner-prefixed indexes. A save or entry edit makes point index probes. Both date
directions use the same date index. List work grows with the selected page and its source disclosure probes.
It skips scanning other accounts and never refills withheld slots. Account erasure closes the Content fence and
deletes up to 50 favorites at a time using the same owner key. The purge and participant's positive finding
commit together. Final proof rejects a remaining entry. The native history participant handles enrolled
command records separately.

## Acceptance

Exercise save from a discussion and an exact post, same-account readback from a separate session, note and move
including retries, cursor scope, current source revocation with a preserved note, and cross-account concealment.
Save a Conversation alongside a Realm. Republish under the same public ID and read the new title, then withdraw
and verify the unavailable target retains its owner's private note and can be removed.
Then erase the saving account through its native lifecycle and verify that the other account's favorites remain.
[Mounted API journey](../../test/content/favorites-http.test.ts) ·
[Content account erasure](../../test/content/account-erasure.test.ts)
