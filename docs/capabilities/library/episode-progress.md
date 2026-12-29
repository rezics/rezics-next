# Canonical episode completion

Commerce owns personal completion facts. Semantic owns Episode Subjects, selected catalogue relationships,
released definitions, disclosure and source numbering. The native consumer adapter is
[`readEpisodeSource`](../../../services/kernel/src/library/episode-source.ts); a bounded Semantic producer interface
has been requested. It consumes the existing selected/disclosed `readSubject` authority, not an episode catalogue,
search result, caller assertion or new vocabulary release. No release is activated by this feature.

Decision: canonical episode completions are a separate per-session fact set, independent of scalar/manual
progress; exact canonical IDs and direct `schema:isPartOf` membership are required for additions, while
correction and clear survive catalogue removal.

Decision: the existing session `state: "retired"` is the checklist's retired presentation. Episode reads continue to
conceal retained IDs after retirement, and the profile presentation reports historical meaning and current recording
support independently from that lifecycle state. `recording.state:"supported"` describes profile compatibility;
consumers still gate mutations on the native session state.

## Start, record and inspect

Use the authenticated native `POST /v1/progressSessions` to create an independent session for the real parent
Subject, with its currently supported mode and `unit: "episode"` (the bundled series/season profile supports
`scalar_amount`). Its accepted profile pin, account, parent and existing session lifecycle remain authoritative.
The new fact set starts empty even on an old session. No prior scalar count, opaque completed-unit ID,
ordinal, source identifier or version Subject becomes a canonical Episode ID.

`POST /v1/progressSessions/{sessionId}:recordEpisodes`, action `progress_session:update`, takes exactly one of:

```json
{ "revision": 1, "add": ["canonical-episode-uuid"], "remove": ["another-canonical-episode-uuid"] }
```

```json
{ "revision": 2, "clear": true }
```

`add` and `remove` are optional individually; at least one ID is required. Together they admit at most 20 distinct
lowercase routed UUIDs, with no overlap or duplicate. Clear is exclusive. Each session retains at most 20,000
canonical completions. Additions require the exact current canonical `schema:Episode` Subject (or a released
subtype), a disclosed selected nondeprecated direct `schema:isPartOf` statement to the session's exact canonical
parent, and the original/current compatible profile mode/unit pair. There is no season-to-series transitive
inference. A session's optional version Subject does not replace this parent. Source ordinals never admit identity.

Every successful command advances the existing session revision once, including an already-present add or absent
remove. Its response is exactly `{"revision":3}`. It touches native Library activity, the subject head and existing
session-updated event. The scalar amount, cursor, manual unit set/count, session state and completion date stay
intact. Generic `:record`, its `clear`, `:complete` and `:abandon` keep their meanings and preserve canonical facts.
Canonical commands do not append IDs to the generic progress-change history or published log snapshots.

Native occurrence reopening preserves canonical facts. Retirement conceals both owner read modes and refuses
fresh canonical mutations, including clear; an admitted exact command receipt still replays its original revision.
Retired facts remain private audit data until terminal account erasure, following the existing session lifecycle.

`GET /v1/progressSessions/{sessionId}/episodes?ids={comma-separated-uuids}` inspects a current catalogue page of
at most 20 distinct IDs, in supplied order. Each result has exactly `episodeSubjectId`, `completed`, `membership`
and `ordinal`. Visible admitted Episodes return their exact UUID, a boolean completion, `member` or `detached`,
and the currently disclosed ordinal string or null. An unmarked episode returns false even between completed
neighbors. Specials with the same ordinal remain independent because their UUIDs differ. A concealed, missing,
redirected or no-longer-admitted Episode, or an unavailable parent, gives exactly
`{"episodeSubjectId":null,"completed":null,"membership":"unavailable","ordinal":null}`. Absence of numbering
is explicit null, never an invented contiguous number, episode kind or order.

Without `ids`, the same GET pages retained completion facts by canonical UUID, with `limit` from 1 to 20
(default 20), `cursor`, and `next`. It does not enumerate the catalogue. Concealed candidates consume a page slot
and appear only as the redacted row above. The encrypted cursor contains the private raw frontier and is bound to
account, session, partition epoch and session revision. Any intervening session mutation makes it stale. `ids` and
`cursor` cannot be combined. The complete response is `{"revision":3,"episodes":[...],"next":null}`. Inspect mode
always returns `next:null`. All owner reads use `Cache-Control: private, no-store`.

## Retry, errors and lifecycle

Both operations use generic sessions' authenticated self-owner admission: current scopes, an active unfenced
account and current authentication epoch. Subject authority independently requires native Access. No new account
ACL or grant is installed. Unknown and foreign sessions return 404, including accounts on the same route. Commands use the existing
reading-progress gate, command runner, terminal barrier, owner/subject/session lock order, exact revision CAS,
transactional receipt and session-token fence. Supply the standard `Idempotency-Key` header; retry the identical
command with the same key. Authorized exact receipts return the original revision even after the catalogue is
concealed or the profile changes. Changed input with the same key is 422 `idempotency_conflict`. A new intent needs
a new key and the latest revision. Deferred source preparation errors never invalidate exact receipts.

Malformed IDs, batches, mixed clear and invalid limits are 400 `invalid_request`; stale revisions are 409 `conflict`.
An invalid or foreign cursor is 400 `invalid_cursor`; changed epoch/revision is 409 `stale_cursor`. Ineligible,
concealed or wrong-parent additions are 404 `not_found`, without revealing which submitted ID failed. Unsupported
or incompatible current/original profile is 422 `unsupported_library_profile`. Missing active semantic authority,
changed source evidence or unavailable infrastructure returns 503 (`semantic_not_ready` or the existing native
dependency/deadline/partition errors); retry after rereading. Unauthenticated callers get 401; scope/command
permission denials use the existing 403/404 owner transport convention. Failed commands persist no partial set.

Catalogue insertion, withdrawal, renumbering, reordering, type changes, merges, visibility changes and definition
rollback never update historical personal rows. Newly admitted members start unmarked. Removed but visible
Episodes remain completed and `detached`. Concealed identities and ordinals are redacted on every read; raw IDs
never enter generic history, counts or public snapshots. No automatic merge transfers an old completion to a new
identity. Known exact historical IDs can be removed without current catalogue/profile support; clear removes the
entire canonical set under the same owner/revision fences. Account terminal erasure removes canonical rows in the
existing shared 100-child session page before deleting the session. No background synchronizer is installed.

Source/type/relationship evidence is observed in Semantic's own snapshots, released before owner checkout. Reads
reobserve disclosed evidence and the owner revision/epoch before returning. This follows the native Library
foreign-source observation boundary; it does not introduce a cross-partition transaction or retain catalogue
snapshots as personal authority.

## Web checklist integration and focused scenarios

The signed-in progress-session page offers an on-demand checklist only for an active session whose primary
unit is exactly `episode`. A secondary scalar, a Subject type, a translated label or the number of measures
cannot establish this. Keep the checklist outside the amount editor. The session supplies its heading and
return routes. Preserve access to corrections when a recording profile changes. The independent owner
and catalogue checks still apply to every operation. Distinguish an unavailable catalogue from an empty
one, including when the disclosed parent contains seasons instead of direct episodes. In the checklist,
keep exact IDs and the shared revision under review details. Show the clear-all option when the visit
has evidence of marks, including redacted rows, and no edited choices are waiting for review. The
confirmation covers the whole session. An inspection can retain an admitted title only for the exact
same still-disclosed member. Use the new inspection's mark and ordinal. Never reattach a title by position.

Viewer association uses the same `{viewer,requested,locale,page}` envelope as
`readCurrentViewerProgressIndex`; the session host supplies that viewer from the page read that prepared it. Account
replacement, sign-out, unknown viewer or failed association immediately retires rows, cursors, selections, review
authority and late callbacks. A matching viewer cannot authorize a stale subject, cursor, locale or session revision.

Read direct inverse `schema:isPartOf` membership for a real session. A parent without that stream or with
only season children cannot supply direct episode marks. Use the supplied work-parts cursor and session
token on deliberate page moves. Never scan another stream, skip sparse pages, derive a position from an
ordinal or mix this cursor with retained completions. Keep the current page and up to eight prior positions
only in this visit. Previous reads the requested page and its marks again. First starts a fresh list.
If a page cannot load, name the requested page, keep the current page and marks visible and offer
Retry alongside the other valid directions. An expired continuation allows only a fresh start at
page one. If that read fails, retry it without reusing the expired navigation. A refused read retires
its private rows.

Review or undo a page's edits before moving. A confirmed change updates the marks on the same page.
Catalogue membership is bounded by the installed 20-row work-parts page (`MEMBERSHIP_PAGE_CAP`).
The [screen reader](../catalogue/screen.md#screen-episode-reader-cost) caps retained data at 1 MiB.
The native association response has no separate byte ceiling.

Decision: call the installed progress client methods directly and admit each HTTP 200 body as one closed native
response before projection: revision is bounded, rows preserve exact supplied order and admitted redactions keep
their positions, each page stays within 20, and a retained cursor stays opaque and replayable within the 4096-character
native query bound; malformed responses are unavailable. Stories for retained detached completion, sparse
continuation and exact uncertain replay are illustrative until recorded.
Missing generated `progressSessions({sessionId}).episodes.get` or `.$recordEpisodes.post` methods stay unavailable;
Web does not add a second progress-index writer or use scalar-counter identity for the checklist.

For each requested Semantic page, preserve catalogue order, pass at most 20 exact Episode IDs to
`progressSessions({sessionId}).episodes.get({query:{ids}})`, and record with
`.$recordEpisodes.post` using `Idempotency-Key: JSON.stringify(key)`. Preserve unmarked holes and separate special
IDs. Use current ordinal labels only; show missing authority explicitly. Completeness is shown only when the native
body defines it; omission is unavailable, never zero. Retained-fact paging (`limit`/`cursor`, no `ids`) provides
corrections for detached visible episodes. Clear is exclusive and remains useful without source identity. Reread after
a stale revision, retain the exact key/body for transport retries, and never infer a checked prefix from a scalar
value. Reopening keeps canonical facts; a retired occurrence conceals current rows and refuses fresh mutations,
including clear, while an authorized exact receipt may replay its original revision.

Decision: a retained-fact continuation replaces the displayed checklist page and its selections rather than accumulating
history. Each displayed page therefore remains within the native 20-ID inspection bound; Refresh returns to current
catalogue membership. A changed revision retires the continuation before any page is replaced.

The installed `@rezics/client` methods are `subjects({id}).get()`,
`subjects({id}).links.get({query:{property:"schema:isPartOf",context,language,limit:20,cursor}})`,
`progressSessions({sessionId}).episodes.get({query:{ids}})`, and
`progressSessions({sessionId}).$recordEpisodes.post(body,{headers:{"idempotency-key":JSON.stringify(key)}})`.
The inverse links page supplies exact holder IDs; Episode inspection supplies `episodeSubjectId`, `completed`,
`membership` and `ordinal`. A representative response shape is
`{"revision":4,"episodes":[{"episodeSubjectId":"<canonical-id>","completed":false,"membership":"member","ordinal":"2"}],"next":null}`.
Visible Episodes without current direct-parent membership are `detached` and keep their completion boolean. A missing,
redirected or concealed Subject/parent is the redacted `unavailable` row with `completed:null`; a temporary Semantic
dependency failure is HTTP 503 `semantic_not_ready`. A missing original profile pin/descriptor has
`presentation.meaning:"unknown"`; a failed pinned-release read has `meaning:"unavailable"`. Current incompatible
profile support is `presentation.recording.state:"unsupported"` while original meaning stays known. The existing
session GET returns `progressSession.state:"retired"`; episode reads and fresh writes then return HTTP 404
`not_found`, while an admitted exact receipt returns its original revision. These fields remain distinct, so consumers
gate mutations on session state and never map an unavailable completion to false.

[`episode-progress.test.ts`](../../../services/kernel/test/library/episode-progress.test.ts) exercises mounted production
Access and persisted Subjects: actual inverse `schema:isPartOf` first/deep/end pages, exact inspection with an off-page
ID, episodes 1 and 3 with 2 unmarked, duplicate and missing ordinals, separate reread, scalar independence, wrong
parent/type, owner isolation, CAS, lost acknowledgement replay, clear, retained-fact first/deep/end pages, cursor
invalidation, membership withdrawal after inspection, Episode and parent concealment, unsupported-profile correction,
reopening and retirement. Intent checks reject old tokens and ambiguous batches. This attempt derives costs but does not run the
controller-owned frozen acceptance, 64/512/4096 native growth, full-Kernel or browser checks.

## Return to an unmarked episode

Open the active episode session for the parent that lists the episodes directly.
In **Episode checklist**, open the first unmarked entry on the page or choose another
row. The [episode link](../../../apps/web/src/library/episode-checklist/episode-return.tsx)
opens the localized Subject in a separate tab without a private return address or
referrer. **Show in list** focuses the checkbox. Only a reviewed change and a
fresh inspection move the suggestion after an edit. A new visit reads the marks again.

Keep native catalogue order. Use an exact current member with a false mark, including
a special with its own identity. Missing evidence, scalar progress and bookmarks say
nothing about viewing. A title's language describes the selected label. Use the
inspection's literal position, never a row number. Carry distinguishing references
for identical displayed choices through confirmation. The
[tracker comparison](../../research/product-visits/episodeplan.md) explains why a gap
can be useful even when the viewer wants to open a later entry.

On a fully marked page, **Find an unmarked episode** advances up to four native
windows. Stop at an unmarked entry, uncertainty, an empty page, a changed revision,
a failed read or the end. Keep ordinary Next and Previous available under their
existing rules. An all-marked page makes no claim about earlier or hidden episodes.

## Select unmarked episodes on one page

Open **Episode checklist** in the active Web session. **Select unmarked on this page**
shows how many more episodes you can stage. It includes only inspected members
with an explicit unmarked result on this page, including separately identified
specials. Existing edits stay in the draft. Untick any exceptions and choose
**Review episode changes** to check each mark and removal. Use **Progress details**
for full IDs when similar episodes are hard to distinguish.

**Cancel** returns to the draft. **Undo page selection** drops only the remaining
additions from that action. If you untick and recheck one yourself, it stays as
an individual edit. **Undo all edits** discards the whole draft. Finish or undo
the changes before switching pages. Confirming sends one revision-bound change
of up to 20 IDs and inspects the current page again. If another edit changes
the revision, restart the checklist and choose again from the new inspection.

The [page selection study](../../research/product-visits/pageepisodes.md) compares
this scope with marking everything through a particular episode.

## Save several episode pages

In an active Web episode checklist, open **Compare episode marks**.
**Save this page as JSON** still saves the current page immediately.
When there is a continuation, **Review this page and the next** opens
a [private file preview](../../../apps/web/src/library/episode-checklist/file-export.tsx)
without moving the checklist. Expand each page to see its episodes and
marks. Use **Include next page** for each additional page you need.
Check the page range and the counts of included and marked episodes.
Return to the checklist to cancel or start on a different page.

**Save one JSON file** reads the range again before requesting a download.
A changed disclosure, order, mark or continuation boundary requires
another review. If a read fails, retry to rebuild the preview. A stale
session or expired cursor requires restarting the checklist. Losing
access discards the preview. The second pass can detect differences
between reads but cannot guarantee a simultaneous catalogue snapshot.

Only direct members with a known mark qualify. Repeated IDs with the
same facts appear once. The preview counts skipped duplicates and
ineligible inspected entries. Conflicting facts for one ID stop the
export. Earlier pages, undisclosed catalogue records and pages beyond
the chosen range are outside the file. Keep the private file safe.
The [export comparison](../../research/product-visits/episodefile.md)
explains why the range is independent of the current checklist page
and why equal titles on separate pages can need distinct references.

The [range reader](../../../apps/web/src/library/episode-checklist/file-pages.ts)
follows up to 25 consecutive pages per file. An empty page can have a
successor. A repeated cursor stops the read. Start a new file at the
next page if needed. No episode mutation, generic history change,
remote file upload or automatic browser storage is involved.

## Compare episode marks

In Web, open an active episode session and expand **Episode checklist**.
Choose **Compare episode marks** after saving or undoing any edits.
Choose a file on this device.
The [comparison](../../../apps/web/src/library/episode-checklist/file-review.tsx)
uses the current inspected catalogue page. It never looks up an ID supplied
by a file. Keep the file private. It identifies the parent and episodes
and can reveal personal viewing choices.

- **REZICS** matches the same parent and exact Episode IDs. The download
  contains only direct members with known marks in the selected range. Edit
  `marked` to `true` to propose a mark or `false` to propose clearing one.
  The comparison counts matching IDs and shows differences in current
  catalogue order. Select the changes to make. A missing episode makes
  no proposal. Identical titles and ordinals do not join different IDs.
- **Bangumi** accepts a saved JSON page from the v0
  `getUserSubjectEpisodeCollection` response. Check which season it came
  from. **Select possible matches** stages ordinary watched entries on this page.
  Check each proposal, unticking any exceptions. For specials or remaining differences,
  choose a watched entry by source ID, type, sort and titles. Then
  tick the corresponding unmarked episode here. Open its catalogue link
  if the number or title is ambiguous. Skip uncertain pairs. Only the
  viewer can make the association. A watched entry and its target can
  each belong to one pair. Other states never remove marks. See the
  [source comparison](../../research/product-visits/episodetransfer.md).

**Review episode changes** lists the selected targets and file labels.
Cancel to adjust the selection or undo edits to clear it. Confirm to send
one ordinary checklist patch. Inspect the saved page, then change pages
to continue comparing or return to the checklist to find the next gap.
If the session changes, refresh it and compare the file again. A
different account, session, locale or unexpected revision discards the
comparison. Exact retries and readback use the rules above. A file
contains proposals for the open session, never a record of viewing dates
or evidence that a rewatch has finished. The comparison stays in memory
until closed. Download progress explicitly to keep pairs. The command
contains the native revision and selected REZICS IDs grouped by action.
No labels or provider IDs go to the server.

### Resume Bangumi pairing

After confirming a batch, expand **Paired** to check the watched entry,
the exact REZICS episode ID and its mark on this page. **Still to pair**
lists the remaining watched entries. Choose **Save pairing progress**
after each batch you want to keep. Keep both files private. Progress
contains episode IDs that can reveal what you watch. It excludes drafts,
labels, dates, account names and credentials.

Return to the same account and viewing session. Under **Compare episode
marks**, open the unchanged original Bangumi file first. Before choosing
any matches, select **Resume from progress** and choose the latest progress
JSON. Even whitespace changes make a different file.
An older progress file only knows about its own pairs. There is no automatic
save, merge or recovery of missing pairings.

The checklist reads the current catalogue page again. Both ends of every
restored pair stay reserved. A mark counts as checked only on the page that
shows that exact current member marked. **On hold** includes unmarked,
absent and undisclosed targets. Check other pages using Next or Previous.
A cleared mark stays clear. To correct it, return to the ordinary checklist
and review the episode manually. A private file cannot establish which
episode was watched. Resuming never proposes or sends a change.

### File limits

The [reader](../../../apps/web/src/library/episode-checklist/episode-file.ts)
accepts up to 1 MiB of UTF-8 JSON. Duplicate keys or repeated episode IDs
reject the file. REZICS files have `format: "rezics-episode-marks"`,
`version: 1`, the current `parent` UUID and 1–500 `episodes`. Each row
has a canonical `id`, boolean `marked` and nullable strings `ordinal`,
`title` and `language`. A single page holds at most 20 rows. The combined
file uses the same format and size limits. Importing it still requires
reviewing and confirming changes on each current page separately.

A Bangumi page has `offset`, `limit`, `total` and up to 100 entries in
`data`. Read the collection `type` and nested `episode` fields `id`,
`type` (0–3), `sort`, optional `ep`, `name` and `name_cn`. Only outer
type 2 supplies a watched entry. Each display string in either input is
limited to 1,024 UTF-16 code units. The local comparison retains a map
bounded by the file limits plus the current inspection and choices. It
makes no extra service requests when opening either source. Each additional
catalogue page and confirmed change has the same bounds as a manual edit.

The [private progress file](../../../apps/web/src/library/episode-checklist/bangumi-progress.ts)
is strict JSON up to 32 KiB. Its format is `rezics-bangumi-progress-v1`.
The `owner` fingerprint binds viewer, parent and session. The `source`
fingerprint binds the exact original bytes. Both use SHA-256 for comparison.
The file is editable and unencrypted. The `pairs` array contains 1–100
unique watched `entry` ID strings and unique canonical `target` UUIDs.
Unknown fields, duplicate keys, repeated identities or mismatched files stop
the entire resume. Keep the source comparison available to retry. Losing
access withdraws it. See the [pause and resume study](../../research/product-visits/bangumicopy.md).

## Cost

[Possible pairs](../../../apps/web/src/library/episode-checklist/episode-file.ts) index up to
100 source rows and 20 inspected members in memory. Require a unique positive integer sort
on the file page, the same unique ordinal here, no conflicting episode number and a matching
title with a letter in either source language after NFC normalization and trimming. Only
ordinary watched entries and free unmarked targets qualify. No page scan or writes occur.
A namesake on a different page or in another season still needs the viewer's judgment.

Reconstructing even one pair after closing the comparison would require
the viewer to identify both episodes again. Opening Bangumi fingerprints
at most 1 MiB once. Resuming validates the progress file and indexes
both sides of up to 100 pairs locally.
A valid resume adds one ordinary page read with up to 20 inspected IDs,
regardless of saved pair count. Only current labels are joined. Never
fetch an ID from progress or scan other pages in the background.

For a file of P pages, preparation takes P ordinary page reads, two to
start and one per extension while a continuation exists. Saving repeats
up to P reads. With P ≤ 25, the two passes use at most 50 sequential page
reads and inspect at most 1,000 candidate slots in total. Retry rebuilds
the requested range. The temporary preview and verification each retain
at most 500 known rows and 25 page addresses plus the next continuation.
Each pass checks the file size before use. As with a single page, the
serialized file limit does not bound the size of upstream responses.

The first gap beyond twenty marked rows previously required manual paging and a
visual comparison. A deliberate search uses up to four successive page reads as
bounded below (at most 80 inspected IDs), retaining the same current page and eight
addresses. Repeat from the last page if needed. No background reads or new index.

- Each requested page uses one subject read, one work-parts inverse page (`L≤20`) and at most one exact
  inspection (`I≤20`). Pages without candidates skip the inspection. A deliberate retained continuation
  adds one page (`R≤20`). Its SQL uses `R+1` lookahead, at most 21 rows. A patch has `B≤20` distinct
  add/remove IDs. Clear has no source IDs. A mutation
  is one command plus one deliberate readback. No other stream is scanned and no catalogue or all-facts cache is built.
- Pool/source derivation: all reads use the existing Kernel pool and Access path; no pool or cross-partition transaction
  is added. For `K≤20` inspected/retained IDs, the first source pass observes the parent and active release around
  `K` individual `subject:read` checks and canonical `readSubject` calls. Final disclosure repeats those checks for
  `V≤K` disclosed IDs, so Episode source observations are `K+V≤40`; each nonempty pass also brackets its rows with
  parent and release rechecks. Additions perform one current profile observation plus at most `B` Episode authority
  reads. These reads finish before the owner write transaction.
- Episode SQL derivation: exact inspection returns at most 20 rows; retained paging uses the
  `(route,session_id,episode_subject_id)` frontier and returns at most 21 rows; reads issue no retained-count scan.
  A write performs one exact existing-ID probe (≤20 rows), one counter-row read, one set write and one session
  revision update inside the existing lock/receipt transaction. Add/remove touches at most 20 fact rows. Clear deletes
  `N≤20,000` retained rows in one statement, so row work is `O(N)` despite its constant caller payload. Physical
  database blocks and helper-owned SQL are not measured here; the controller's native growth checks own them.
- Retained work and serialization: membership, inspection and one retained page hold at most `L+I+R≤60` rows and
  their encoded current-page bytes. The subject-page contract has no association byte cap, so none is claimed. Stable
  owner/partition snapshots, repeated source authority, session lock, revision CAS, one command dispatch and its
  receipt are fixed per operation; an exact retry is a receipt replay, never a second completion.
- Cleanup/background: terminal account cleanup uses the existing shared 100-child session page; Episode rows share
  those slots, so episode-only cleanup is at most `ceil(N/100)≤200` pages at the session cap. No Episode synchronizer
  or new background worker is installed; Semantic's existing link projection remains its owner's work.
- Evidence boundary: these are source-derived bounds, not executed SQL/block or growth results. The existing Web test
  covers fixed 20/200/2,000-history cost; the controller owns this attempt's frozen integration, native 64/512/4096,
  full-Kernel and browser acceptance.
