# Copies, platforms and personal assets

A Copy records one owner’s holding of one Subject. Two paper copies of the same edition can have
different grades, locations and [loans](loans.md). A digital copy can sit alongside them. Every Copy
has its own revision, status and accepted kind. Removing one preserves the others and all independent
[Library records](records.md).

## How you got a copy

Only the owner can record an acquisition answer. Private Copy reads, including BASIC, return
`purchase` as `purchased`, `other` or `null` for unanswered. A new Copy defaults to unanswered.
A revisioned patch keeps an omitted answer and clears it on explicit null. A source, date, price,
gift description, order or refund never supplies or changes the answer. It grants no entitlement.

On the first owner page of `GET /v1/copies`, request `view=BASIC`, an exact `subjectId`,
`status=owned` and `purchaseSummary=true` with no other filters. The optional page field
`purchased` covers every live owned copy of that Subject, even beyond the page. One explicit
purchase gives true. Otherwise any missing answer gives null. All other cases give false,
including no owned copies. A different edition cannot supply the answer.

The answer follows its Copy through [export](export.md), [archive review](copy-archive-recovery.md),
deletion, restore and final erasure. Public pages never receive it.

## Platform holdings

In Library → Copies, select a work or edition, an admitted kind and a status. A digital or physical copy can
optionally name a Platform Subject. Record a platform item ID and a private account nickname only when useful.
Never enter credentials. A book and a game use the same Copy contract. An owner may record several copies of
one Subject, even on the same platform. Filtering by Steam and Owned selects only matching copies. An order,
a purchase link, a catalogue availability claim and a local installation are separate facts. None creates a
holding and no holding grants an entitlement. [Inventory](../economy/inventory.md) reads controlled assets independently.
Even a verified report from an outside platform cannot issue a copy for sale.

The [native Copy contract](../../../services/kernel/src/library/imports.md#platform-references-on-copies) owns admission,
retention and list windows. [Owner filters](owner-queries.md) define matching in saved rules.

## Check a book by ISBN

In **Copies → Check ISBN**, type or paste an ISBN, use a keyboard scanner or choose
**Scan barcode**. Only that button requests [camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).
The [Web app policy](../../../apps/web/src/security/headers.ts) allows a same-origin request on a secure page.
Line up one barcode with the guide. Frames stay on the device. The
[scanner](../../../apps/web/src/library/shelf-scan/barcode.ts) prefers a browser
[EAN-13 detector](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector/getSupportedFormats_static).
Where unavailable it reads seven horizontal lines of up to 1,280 pixels using the
[GS1 pattern](https://ref.gs1.org/standards/genspecs/#page=325). Both paths check the
ISBN prefix and check digit before filling the editable field. Stop, Escape, returning
to the field, leaving the page, a successful read or a one-minute timeout releases
the camera. Missing permission or a failed scan leaves manual entry and retry available.

**Look up** or Enter sends the checked number through the existing
[Books lookup](../../../apps/web/src/books/catalogue/README.md#discovery-and-reading).
Personal agents can submit a reader-supplied ISBN-13 with `client.subjects.isbn.get({ query: { isbn } })`.
Check `complete` and confirm the Edition before requesting the owner’s physical holdings with
`client.copies.get` filtered by `subjectId` and `kind: 'physical'`. Follow the returned cursor.
A complete single match opens in place. Compare multiple matches two at a time
by binding, date and distinct ID. Check each visible Edition’s current global ISBN
and show the selected Edition’s publication facts before reading
the owner’s physical Copies. A failed or incomplete lookup offers retry. Editing the
field retires the previous choice and reads.

Only a complete lookup with zero Editions offers **Add edition or release**.
Open the [publication editor](../catalogue/releases.md#independently-identified-publications)
in a new tab with only the normalized ISBN-13. Choose a readable Book and check existing
publications by title first. The editor owns creation eligibility and submission.
Opening it leaves the current check and recent numbers in the scanner tab. Repeat
the lookup to see a later change. The handoff creates neither an Edition nor a Copy.

The [Web visit](../../../apps/web/src/library/shelf-scan/page.tsx) uses the current viewer
and the exact Edition and physical kind, independent of the inventory page’s filters.
Only an exhausted empty first page establishes no recorded physical Copies for that
Edition. Keep the stored status and location per Copy. Only a successful open-loan
batch establishes absence of a loan on a row. A private failure leaves the inventory
unknown. Checking a book never returns a loan.

Offer creation for the current Edition’s admitted physical, owned pair after the page
and its loan summaries resolve. The usual editor owns the new Copy and uncertain retry.
A save returns to the field. **Next book** skips without writing. The latest twelve
decisions stay in this visit only. Selecting an ISBN again repeats the reads. Return
to Copies to leave the visit and refresh the original inventory after a save.
[Comparison and counterexample](../../research/product-visits/shelfscan.md)

## Check a shelf

In **Copies → Check shelf**, choose a named location from the current page or type
its exact saved text, including case and spaces. This opens a separate check of
owned physical Copies at that location across Subjects and platforms. Match a
binding note and Copy ID before choosing **Seen here**, **Not seen** or **Skipped**.
Choose the same mark again to clear it. An unmarked copy with no open loan remains unchecked.
A lent copy stays separate. Finding it calls for a loan review. Until a successful
loan read, even a marked copy has unknown loan status and stays out of the count
seen at home. Refresh loans to retry.

**Review and pause** and **Resume check** each read the current page again. The
review offers the next page and previously visited positions. An empty page can
still lead to more physical copies. **Count so far** includes distinct Copies
observed across the linked pages, each with its last observed loan outcome.
The page line gives the size of the current result. Earlier pages can change.
Revisit one to refresh it. A mark survives only for the same ID, revision and Subject identity.
A changed or departed row offers an explicit location read when permitted.

A failed request leaves the count intact. Retry the requested page or return to
the previous position. If a cursor expires the reader can restart on the first
page. After a restart or a changed continuation, later pages stay out of the
count until reached again. Matching observations can then be reused.
The [walk](../../../apps/web/src/library/shelf-walk/walk.ts) keeps at most 20 pages
per count. If more remain, record the result before choosing to continue with a
new count. The new count starts when the next read succeeds.

The [Web check](../../../apps/web/src/library/shelf-walk/page.tsx) requests one
[location window](../../../services/kernel/src/library/cost-copies.md) of up to 100 raw
rows and one loan batch for the visible IDs when nonempty. Only the current page
needs full Copy details. Ending, reloading or leaving clears these private marks.
Return to **Copies** to refresh the original inventory. Counting and pausing
leave Copies and loans unchanged. [Two bookcases](../../research/product-visits/inventorywalk.md) ·
[Large shelf and interruption](../../research/product-visits/shelfcontinuity.md)

### Resume from a shelf file

Choose **Review and pause**. The number beside **Save observations to a file**
counts the marks eligible for download. Choose **Download observations** and
verify the file before leaving.
Keep the JSON private. The exact location and marks are readable. The file
includes **Seen here** and **Not seen** for identifiable copies in the linked
count with no open loan at their last successful check. Skips, move selections,
notes, loans and page positions stay out. A download leaves the check open.

In **Check shelf → Resume from a file**, open the file with the same account.
Review the location, including spaces, before choosing **Recheck from page one**.
Cancel to discard the preview. Each page reads the current shelf and open loans.
**Earlier observation** appears beside an unchanged, visible Copy with no open
loan. Check the book and mark it again to count it. Choose a different mark if the shelf has changed.
**Stop using file** removes the suggestions and keeps this visit’s decisions.
**End check** clears those decisions too. You can end a resumed check while a
page is loading.
An unconfirmed suggestion never enters a new download.

The [file reader](../../../apps/web/src/library/shelf-walk/observation-file.ts)
accepts one strict UTF-8 JSON document up to 256 KiB with 1–2,000 distinct
observations. Keep the file private and delete it when finished. It carries
matching codes scoped to the account and exact location, one for the Copy ID
and visible Subject together and another that also checks the revision.
These codes cannot authenticate or encrypt the file. Only the reviewed location
goes into the ordinary shelf query. No file data supplies a cursor or a Copy
lookup. [A shelf after lunch](../../research/product-visits/shelffile.md)

### Find changes since the last shelf check

An updated Copy on the same shelf shows **Record changed since the file was saved**.
Check its current description before deciding how to mark it. A file saved
with revision codes alone still offers exact suggestions. Save a fresh count
to compare locations on your next visit.

1. After reopening the file, choose **Review and pause → Compare all locations**.
   On an empty page, choose **Compare all locations** directly.
2. **File matches** counts saved copies found in the current owned physical
   inventory, including records that changed. This count says nothing about
   physical presence. The list shows changed records and current locations
   that differ from the original shelf. Check the binding, Copy ID and loan.
3. Choose **Continue comparing** to review the next group. Retry a failed read.
   If the inventory order breaks, start the comparison again. An unresolved
   entry can be unavailable or outside this inventory. It proves no loss.
4. **Return to shelf** stops the comparison and rereads the paused page.
   Resume the check and mark what you observe. Comparing never selects
   anything for a move, edits a loan or adds to the shelf count.

Each [comparison](../../../apps/web/src/library/shelf-walk/compare-locations.tsx)
starts with a fresh inventory request across locations. It stops at the first
page of exceptions, all matches, the end of the list or 20 pages of up to 100
records each. It retains only matched codes, recent page positions and the
current exceptions, with one loan batch for those rows. Returning drops that
comparison. [Three copies with the same title](../../research/product-visits/shelfresume.md)

## Move checked copies

1. Pause the shelf check. Choose **Select for move** beside each **Seen here**
   copy to relocate. Match its binding note and Copy ID, even for identical
   titles. Selection requires a visible Subject and a successful check showing
   no open loan. Check the next page and pause again to add more. A selection
   holds up to 12 copies in the current count.
2. Choose **Move selected copies**. Enter the exact new location, including
   case and spaces. Choose **Review move**. Check each ID, original revision,
   location change and outcome. **Cancel** returns to the paused check with
   the selection intact. Choose the same copy again to remove it from the
   selection, or clear the selection. Neither selection nor review saves changes.
3. Choose **Move ready copies** to update just the eligible locations. The
   number on the button excludes blocked copies and those already there.
   Each copy saves independently. A failed save leaves earlier successes in place.
4. **Recheck remaining copies** reads the outstanding records without saving.
   A copy already at the destination needs no retry. A changed record needs a
   new shelf check and selection. Recheck a withheld copy or an unavailable
   loan after access recovers. For an unconfirmed save still at the original
   revision, confirm again to retry the same request. See [leaving the review](#leaving-a-copy-review)
   if a result is still uncertain.
5. **Return to shelf** after a save attempt clears the selection and reads the
   first page again. Revisit later pages for current counts. Check the destination
   separately to see what is there now.

The [review](../../../apps/web/src/library/shelf-walk/move-review.tsx) keeps the
selected identities, revisions and identifying details only during this check.
It reads one loan batch and at most 12 individual records per review. The
[move](../../../apps/web/src/library/shelf-walk/move.ts) uses the current viewer's
existing Copy permissions and at most 12 sequential, revision-checked updates
per confirmation. Each request sends just the revision and location for its Copy ID.
A loan read describes that moment. An independent loan can open later. Moving a
copy never edits a loan. [Worked example](../../research/product-visits/relocate.md)

## Leaving a Copy review

When a move result is unconfirmed, **Return to shelf** or navigating away
opens a choice. **Stay** receives focus first. Choose it or press Escape to
return to **Recheck remaining copies** with the same destination, results and
retry details. Rechecking reads the current records. Only a separate confirmation
sends any eligible moves.

**Leave and clear retry details** drops the information needed to repeat an
unconfirmed request. Saved moves remain in effect. Leaving neither retries nor
undoes them. Check the original shelf and destination before starting again.
Reloading or closing the tab can also lose those details.

For an ordinary Copy draft, **Discard** drops the unsaved edits. Any separately
saved loan stands. During a request, stay until it finishes. If an individual
Copy or loan command remains unconfirmed, stay in that editor and retry the
original command. [Why these choices differ](../../research/product-visits/leavecopies.md)

## Open and compare the right Copies

The [Work or edition picker](../../products/personal/library.md#record-something-you-have) selects one
exact Subject. An empty or omitted selector includes all Subjects matching the other filters.
Catalogue suggestions can include items without a Copy. The opaque page cursor is at most 2,048
characters. A malformed Subject UUID or page position keeps the URL and performs no Copy or Subject
read. Correct or clear it with an explicit GET. A new selector starts on page one. Correcting
or restarting a page position preserves the valid Subject. A native invalid-cursor response permits
one first-page retry using the same Subject and credentials, with a visible restart notice.

The inventory uses the client’s `filterOptions` when available and shows applied filters beside the results.
Detail, editing and recovery preserve the selected Subject. A list denial on the
current address retires the displayed inventory and inspection. Preserve any unresolved command.
An unavailable detail has its own refusal and recovery. [Visit rules](visits.md#destinations-and-actions)
apply to read permissions, identity changes and retries.

Each FULL row retains the Copy and its `subject` summary. The
[context reader](../../../services/kernel/src/library/copy-list-context.ts) batches Semantic details
for up to 100 raw rows. It limits the added context to 65,536 bytes. Overflow yields unavailable
context without truncating identities. Hidden, missing or unsupported public data leaves the holding
intact. Preserve the calendar precision of dates. Only a disclosed, complete `schema:exampleOfWork`
association can link a Work to an Edition. The current reader excludes partial relationships and
reports that association as `unsupported`. Context grants no Copy action.

Compare up to four exact IDs and observed revisions from the current private page in native order.
Use the same title, date, historical labels and multiline fields as the rows, and mark unrecorded
observations. A missing or changed selection needs deliberate reselection. Replacing the private
visit clears the comparison. Edit opens the existing point reader, or leads back to the current
editor if it is already open. [Web comparison](../../../apps/web/src/library/copies.md#comparing-copies)
owns the inline controls.

## Save, review a conflict or delete

An empty Edition inventory carries its admitted Subject summary into the fixed Copy draft. A successful
creation keeps that summary only when its receipt names the selected Edition. A different canonical
Edition on the receipt still confirms the save. A withdrawn Edition supplies no title or create choices.

Location and source each allow 200 Unicode scalar values. Notes allow 1,000. Validate before capturing
a new command. Preserve the entered text and show localized limits and accessible field errors.
The locale Calendar grid keeps Copy and Loan days as Gregorian dates. Closing or leaving a changed draft
requires a choice. Pending or uncertain commands keep the editor open and retain the original retry.

A definitive update or delete conflict blocks new commands until the owner explicitly reviews the
current detail. Unavailable or concealed detail cannot be accepted. On acceptance the incoming record
becomes the list row and clean baseline. Merge local edits, including clears, into the draft only.
Untouched fields take the new values. Review itself sends no command and needs no discard prompt.
The next save uses the incoming revision and a fresh key. The
[Copy editor](../../../apps/web/src/library/copies.md#copy-editor) owns draft and focus continuity.

An open loan blocks deletion and disposal. [Loan lifecycle](loans.md#calendar-and-lifecycle) governs
closure and retained history. Undo requires a matching native deletion receipt. A personal archive
preserves [holding evidence](copy-archive-recovery.md) separately.

## Physical copy condition

Library owns the `physical-v1` vocabulary. The exact accepted Copy kind must explicitly declare
`condition: 'physical-v1'` for either media or packaging to accept a value or a clear.
Kind names, labels, notes, import mappings and current profiles cannot establish historical support.

In the [catalogue](../../../packages/definitions/catalogue/works.yaml), `schema:MusicRelease`
uses `music.release` to admit grading on its physical kind alone. The digital kind and
the shared `catalogue.copies` profile have no grading controls. A new definition release
does not rewrite an earlier acceptance. [Compare records](../../products/personal/library.md#compare-two-copies-of-a-record)
by opening each exact copy on the current page.

| Value | English label | Observation |
| --- | --- | --- |
| `unknown` | Unknown | The owner explicitly recorded that the condition is unknown. |
| `mint` | Mint | No visible wear or defects. |
| `near_mint` | Near mint | Almost no wear. |
| `very_good_plus` | Very good plus | Minor wear. |
| `very_good` | Very good | Noticeable wear, fully usable. |
| `good` | Good | Substantial wear, still usable. |
| `fair` | Fair | Damage limits ordinary use. |
| `poor` | Poor | Severe damage prevents ordinary use. |

The two optional fields `mediaCondition` and `packagingCondition` are personal observations.
They carry no catalogue, seller, pricing or valuation authority. Use the Copy note for explanations.

- Omission on create leaves a field unrecorded. Omission on edit preserves the value and its meaning.
- `unknown` records an assessment. `null` intentionally clears it. Existing unrecorded rows stay that way.
- Include field presence and values in the command intent with the expected revision and original key.
  Filling an omitted field before hashing would break replay.
- Each supplied field retains its own exact accepting kind and profile pin. If that release cannot be
  resolved, report historical display as unavailable. The current profile only advises new edits.

The [native helpers](../../../services/kernel/src/library/copy-condition.ts) handle parsing, merging and
historical labels. Each observation has a nullable JSONB column. SQL NULL represents an unrecorded
field and JSON null an intentional clear. The [client Copy contract](../../../packages/client/src/copy-contracts.ts)
uses the published inventory and detail types. Media and packaging controls remain independent.

The [Discogs audit](../../research/index/recordings-and-copies.md#discogs) motivates grading media and
packaging separately. An earlier loan-card layout identified editions by format and identity.
It supplied no grading system or rendered comparison. Native, growth and browser evidence belongs
with [area acceptance](../../areas/library.md#dependencies-and-acceptance).

## Personal asset library

The [asset library](../../../apps/web/src/library/asset-library.tsx) opens from Library at
`/{locale}/library?assets=1`. It reads the current owner's built-in Everything Collection with the native
Type filter for CreativeAsset, AssetVersion, Package and PackageRelease. An optional `type` narrows that set.
Each page retains native disclosure, cursor and preparation boundaries. A sparse visible page can still have a
continuation. The view links to the exact Subject and its Copies. This includes a label-only wish or a Copy
without requiring a tracking state. The separate digital Copies link spans all Types.

With all four Types selected, **Browse** opens `/{locale}/assets`. With one Type selected it opens Search for that Type.
A Zone can show **My assets** with an ordinary paged Members node. Use the self source
`{"kind":"everything"}` and the same four-Type filter as the
[asset shelf](../../../packages/client/src/distribution.ts). The Kernel reads the current owner's
[Everything membership](collections.md) inside the Zone's configured population on each page. There is
no list of owners in the Zone definition. The reader can return from a Subject to the issuing page
and cursor, or open **Asset library** for the full personal view across Zones. A guest can sign in
from this page. A denied or unavailable read keeps its access result and offers a route retry.

The [wish list](labels.md#private-wish-list) works across Subject Types. On a private label page the
owner can inspect test-shop offers for the disclosed assets on that page. Only an exact product or target
Subject ID matches. The asset library also offers a separate view of current Wallet licenses, including those
with no personal Library facts. The shop supplies both ownership and active listings. Any scheduled sale amount
shown alongside a label is an estimate at the displayed time. Review the Wallet quote for promotions, codes,
membership and final cost. A purchase or refund leaves personal wishes and Copies unchanged.

Use [private workspaces](asset-library.md) for personal drafts, team assets, internal
files and project seats. Keep the [local index](../../../packages/distribution/LOCAL.md) on the device
that holds the files. Neither action publishes a Catalogue Subject.
