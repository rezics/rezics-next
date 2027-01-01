# Edit a Profile and preview public activity

[Settings](README.md)

Start with the signed-in account’s own Profile. Managed Profiles have a separate
[account destination](account-safety.md). A preview cannot grant write access or
confirm that another person can already see an edit.

## Profile changes and readback

Profile and public-view commands share one response-time admission deadline, separate from the current-read
deadline; section changes, remounts and local edits cannot shorten it, and expiry only enables deliberate
recovery.

After a conflict or lost response, the active self or managed editor checks the same account once.
Use the existing private GET and independent read deadline. Adopt unrelated changes and keep the
chosen edits. An explicit service failure, revoked access or active delay keeps manual recovery.
Neither a current read nor a retry timer can send a profile change.

After a Profile command is acknowledged, a failed current read retains that fact and offers deliberate read
recovery only; a successful read adopts newer native values and preserves only edits outside the command or
made after it for review.

A current Profile projection matching an unacknowledged command changes displayed values only; it is neither
acknowledgement, denial nor commitment. Only the exact command response acknowledges the original. An
independent current read, later draft, remount, original retry and viewer retirement remain distinct.
Leaving ends local recovery without claiming cancellation or nonapplication.

Private Profile reads consume the installed `{ profile, editing }` GET and PATCH `{ accountId }`
acknowledgement; setup, serialization and unknown native bodies stay in the existing success/failure
envelope. The original intent keeps its immutable credential, key, version and body for exact retry. Local
preview stays local until the original acknowledgement; only later edits remain for review.

Keep projection, advice and recovery in [the Profile model](profile-model.ts),
I/O in [the data adapter](profile-data.ts) and Worker requests and session handling
behind the ordinary server functions. Use the same native advice in controls and
both write paths. Keep action results serializable.

Profile controls and whole-patch admission consume each field's `applicable` value and each admitted public-view
flag. Null advice closes changes while preserving the local draft. Before every self or delegated dispatch, including
an original retry, the server rereads the selected immutable account's private native advice without replacing the
captured body or key. Advice preflight and PATCH share one ten-second deadline. Failed current reads after receipt
remain read-only recovery; current values never manufacture command acknowledgement. The local preview labels a
clean, confirmed current profile as saved and retains its draft label while command readback is unresolved.
Show the publishing guidance on draft previews only. During recovery put Reload with the affected panel's
alert, keeping the other panel independently usable when Settings shows one section at a time.

## Order public links

Move a link up or down to change its position in the [public profile](../accounts/public-profile/README.md#find-an-authors-work).
The shared [link editor](profile-links.tsx) keeps the label, URL and focus with that row, even when two labels
or addresses match. The numbered row announces its new position. Preview the local order, then save the profile.
The managed account review reads the same ordered draft. Removing a link changes its listing only.
A signed-out visitor preview still reads the published account.

For a [showcase](../accounts/public-profile/README.md#share-a-reading-list-and-a-piece-of-work),
paste the address of a public collection or the whole thread. Confirm the guest title and identifier.
Keep the editor’s label independent of the native title. Leave off reply selections, filters and
fragments. External HTTPS addresses remain the curator’s responsibility. Removing the underlying
work cannot erase a label or URL published on this profile.

Both save paths check newly supplied native pairs anonymously under the existing command deadline
before dispatch. Collection and thread links need at most five direct reads and one shared collection
exposure lookup. Already saved pairs can move or be removed after withdrawal. Changes to other
fields require no destination lookup.

The second link is the first case where placement matters. Retyping two fields risks mismatching them.
A move now rearranges at most five rows in memory, with no extra reads or writes. The existing links
patch carries the ordered pairs through advice, acknowledgement and readback.

## Recommend a guide page or section

On a listed public Zone, use [Find in guide](../../../../docs/capabilities/zones/reading.md#find-a-passage-in-a-guide).
Expand the result and choose **Copy link**. For a whole page use the page’s own
copy action. In Profile, add a label under **Links** and paste the full address.
Check **Guide page** or **Guide section**, the title and the branch path. Open
the destination in a new tab to verify it. Choose **Save profile** and confirm
the personal profile review. Each link occupies one of the five places.

Paste a localized HTTPS link from Main. The [address parser](../paths/guide-address.ts)
accepts a Zone ID, a page path and at most one section ID. It rejects list
selections, cursors, fragments and duplicate parameters. The anonymous
[destination check](../paths/guide-destination.server.ts) requires a primary path
in public navigation and a readable prose page. Aliases are ineligible.
Only a nonempty level-two heading or childless Section in the reader’s index
can supply the requested section. An unlisted Zone can be readable by link and still be
ineligible for a public recommendation.

If the choice disappears, paste a fresh link or remove the row. An unchanged saved
pair can still move or be removed. The saved label and URL remain public account
data until removed. [How to distinguish two ferry landings](../../../../docs/research/product-visits/guidelinks.md)

## Feature one public note

In the public reader, open the whole note and choose **Copy exact citation**.
A reader opened at a passage can still copy that passage from the footer.
Return to the whole note and check the version before copying again.

Under **Links**, add a label and paste the citation. Check the returned title
and publication code. **Open this exact version** lets you inspect the note.
Move the row if it should appear first. Preview it, then choose **Save profile**.
On your personal profile, compare the saved and proposed lists, expand the full
address if needed and confirm **Publish profile**. Cancelling preserves the draft.
One note takes one of the five spaces. No notebook or second publication is needed.

Only a complete localized HTTPS [publication citation](../knowledge/public-reference.ts)
can select a note. Copy from the reader to get the Main address. A dedicated
site’s document or notebook address with a native ID cannot bypass review as an
external website. The document, revision, source digest and publication ID must
match a fresh [anonymous read](../knowledge/public-read.ts). Live links, passages,
access keys, return links and extra fields cannot select that work. A new pair
is checked again before dispatch. Checks for individual notes and notebook
selections share the bounded batch below. Each distinct publication is checked
once per batch. No later edition replaces a selection automatically.

If the exact version is no longer public, remove the row or paste a fresh citation
and review the replacement. Saving a label or address makes it public until
removed, even if the [guest view](../accounts/public-profile/README.md#share-a-reading-list-and-a-piece-of-work)
later hides the row. [Why keep the selected publication?](../../../../docs/research/product-visits/onepublication.md)

## Recommend a public notebook

Under **Links**, choose **Start a public notebook**. In the new tab
[choose and review two to four published notes](../../../../docs/capabilities/knowledge/public-notebooks.md#choose-the-reading-order).
Copy the reviewed link and paste it into a labeled row. Check the order, titles and
publication codes. Save and confirm the public pairs. A visitor sees the label and
number of positions. Opening the notebook checks each exact selection. Only the
publisher can publish or withdraw a note.

Give returning readers a unique label. Open the recommendation on the public
profile to [copy the latest link or this version](../../../../docs/capabilities/knowledge/public-notebooks.md#share-a-notebook-that-can-change).
Keep the label when replacing the order so the latest link still works.
Only a reviewed fixed order belongs in the profile editor.

For a correction, use **Open notebook**, **Make a new version** and
[check the affected position](../../../../docs/capabilities/knowledge/public-notebooks.md#check-a-correction).
Paste the newly reviewed link over that row. Expand a notebook in a file or the
confirmation to inspect the full address. Compare the publication codes in order.
A lost selection can be removed directly when at least two other slots remain.
At two, replace a note or remove the link. Retry an interrupted check. An unchanged
saved pair can still move or leave the profile. A fixed bookmark keeps asking for its
original publications. [Which link to give returning readers](../../../../docs/research/product-visits/seriesprofile.md)

The first reviewed pair previously failed URL admission. Accept only the exact
localized HTTPS review output within the 2,048-character profile limit. A start
address, passage, fragment, duplicate document or extra query field fails.
Each edit of the selection, tab return, review or retry checks at most five links.
Dispatch checks new pairs again. A rejected link preflight refreshes the editor
checks. Within a pass, read at most twenty distinct
[exact publications](profile-series-read.ts) in sequence, one body of up to
2 MiB at a time, sharing four seconds and any shorter remaining command deadline.
Only titles and status return. A timeout can require a retry. A late withdrawal
can still occur after preflight. No listing holds a copy of a note.

## Keep a private alternative

On a personal profile, open **Link drafts** to download the editor’s ordered links and
the last saved links. Keep the unencrypted file private. It includes the account ID.
A blank label or address can travel in the file. Finish it before publishing.
An interruption before download can still lose edits. The profile stores no hidden
list. [Why keep alternatives in a file?](../../../../docs/research/product-visits/showdraft.md)

Open the file in the same account. Compare any changed saved links and pending edits.
Choose the whole file, add one choice or replace a specific row. Apply changes to the
editor, then reorder there. To return to the saved links, discard the link edits and apply.
Other profile fields stay in the editor. Delete unwanted files on the device separately.

**Preview profile** shows a local, inactive guest simulation. **Preview as signed out**
reads the published overview. Save profile with changed links opens a review of the last
saved list, all proposed public pairs and any other changed profile fields. Confirm to send.
To withdraw every link, remove all rows and confirm the empty list. A destination that has
gone private can disappear from the guest simulation while its saved address remains public.

The first interrupted visit previously required retyping each pair. Read one strict JSON
file up to 128 KiB and compare two lists of at most five pairs each in memory. Opening it
does no lookup. Applying uses the usual anonymous checks. Review refreshes at most five
distinct link targets under the bounds above. The existing Web advice read rejects a changed link list before
dispatch unless the exact proposal is already current, so an original retry can still obtain
its receipt. A matching read alone never acknowledges a save. A later concurrent change
can race the write. Reload and compare before submitting a new choice.

## Return from Watches

Encode the original command key as a Structured Field. A Save Retry-After applies
to the command retry. Reload has its own deadline. Check a visit from Profile to
[Watches](notifications.md#watches) and back with a retained draft.

Same-tab Watch visits carry the current Profile draft and last keyboard field. Return restores that draft onto the
current native profile. Keyboard section return focuses only that exact current field; pointer return leaves focus
alone. A missing Watch row focuses the admitted watches region without scanning neighbours.

**Cost:** One Profile dispatch examines only the signed-in account: one private advice GET, one PATCH of the captured body
and key, and one GET readback. There is no directory, watch or profile-history scan. Public-view admission examines at
most four flags. One editor keeps one bounded profile, one draft and one original command. Nested native GET work stays
with Accounts `accountEditProfileReadWork` and Content avatar growth. Browser sequential Profile and Watch visits
release the previous page, requests and callbacks; retained Watch windows stay twenty rows and eight predecessor
addresses while unrelated accounts and history grow independently.

The profile reader accepts additive top-level response fields while keeping the consumed profile and editing advice
closed, bounded and identity-bound. Editing advice stays in the private reader result; the command retains its strict
profile projection and frozen idempotency key.

## Profile avatar

The [Media adapter](../media/kernel.ts) reads `GET /v1/media/avatar-upload-advice`
for `media:create`. Keep upload admission separate from `account:update` advice
for the profile reference. Validate the response at the HTTP boundary. Missing,
malformed or wrong-viewer advice leaves upload unavailable while other admitted
edits remain usable.

Keep the original File, avatar purpose, self container, request body, CSRF
credential and idempotency key together in memory. Retry that exact reservation
after a lost first reply or resume it by its known media ID. A new file, crop
or target needs a new intent. An uncertain reservation cannot authorize cleanup
or confirm the account change.

The routed Storybook profile checks `GET /media/avatar-upload-advice` through the site session and Media handler.
The recorded kernel fixture binds its response to the signed-in example viewer and the personal Settings scene.
The ordinary self profile can choose an image. The `avatar-denied` and `avatar-unavailable` profile scenes keep
that control disabled while other admitted fields remain editable. This preview exercises the read only.
The isolated avatar stories own simulated file transfers. The native reservation still requires current authorization.

An exact reservation replay may already return uploaded or available media; transfer bytes only for a
reserved result, retain rejected media as rejected, and continue processing with the original File and
credential. The 256 KiB bound applies to PNG/JPEG crop headers; native upload admission retains five image
types and 20 MiB.

Web advice decoding binds the current viewer, self target and native constraints without a second UUID grammar; Content schemas remain the identifier authority.

During an unresolved avatar upload, a separate availability check may reread current `media:create` advice
without changing the retained file, reservation identity or upload retry deadline; only the existing upload
retry resumes it.

Avatar reservation, transfer and processing waits keep the longest Retry-After deadline captured at the
failing response, including 503 and HTTP dates; expiry enables deliberate retry only, and local replacement
cannot bypass it.

Avatar crop reads at most 256 KiB of PNG/JPEG header. Advice, preparation, crop export and upload
observation use the existing ten-second Profile deadline; timeout ends local busy presentation while
retaining the exact upload identity and native waits, and late results cannot alter a successor.
