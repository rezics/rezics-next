# Library imports, exports and recovery

A private Library archive can contain a Copy, a completion and a journal entry about that completion.
Reading the file grants no ownership or permission. The holder can inspect the Copy, choose whether to
create a fresh progress session and separately review which journal facts to apply.

## Personal portability

Choose the artifact according to the record that needs to move.

| Artifact | Contents and authority |
| --- | --- |
| [One Book’s status](../../../apps/web/src/library/records.md#export-one-books-reading-status) | An editable statement of displayed title, Subject ID and Type, state ID and localized label. It omits account identity, personal notes, history, progress and profile pin. No live access or authority to import, rate, follow or edit travels with it. |
| [Selected shelf inventory](../../../apps/web/src/library/shelf/README.md#download-a-shelf-inventory) | A local UTF-8 CSV of up to 100 selected entries with exact subject IDs and optional type, edition details, status and dates. For personal spreadsheets. It carries no recovery or provider import contract. |
| [Personal Library export](export.md) | The authenticated canonical v1 archive with accepted pins, supported native facts and explicit omissions. It covers neither a whole account nor financial entitlements. |
| [Journal export](journal-export.md) | Private annotations, accepted source observations and occurrence journals within the same archive. |
| [Passage notebook](passage-notebook.md) | A separate v1 bookmark file for selected recovery, up to 128 bookmarks within 512 KiB. It carries no reading entitlement. |
| [Collection exports](#collection-exports) | An admitted list as an ItemList or a public Markdown checklist. Neither carries private predicates or private Library facts. |

`/v1/libraryExports` owns authenticated capture, status, bounded pages and cancellation.
Assemble the artifact only after the final manifest and section totals. A changed native source
requires a fresh request. Terminal deletion denies delivery immediately. Provider IDs and retained
evidence have their own lifetimes, including expiry while capturing Bangumi or MyAnimeList rows.
The [export format](../../../services/kernel/src/library/library-export-format.ts) fixes the section
order and limits. Recovery has its own file and request limits.

## Native personal archive recovery

[Review and merge](archive-merge.md) validates a completed file, preserves unsupported sections as
private evidence and requires explicit mapping to current targets. Confirm each selected ordinal
and native `reviewRevision`. Refuse a mixed or replaced review before effects. Replay the original
key and operands after a lost acknowledgement. A new review is a new decision.

| Selected facts | Recovery contract |
| --- | --- |
| Entry state, labels and assignments | [Archive merge](archive-merge.md) handles current mappings and individual outcomes. |
| Notes, priority, provider observations, journal dates, reflection and assessment | [Personal fact recovery](archive-personal-fact-recovery.md) preserves unselected values. A clear must be explicit. |
| Holdings | [Copy archive inspection](copy-archive-recovery.md) keeps evidence private. It creates no Entry, Copy, entitlement or financial fact. |
| Sessions and units | [Progress recovery](archive-progress-recovery.md) creates one fresh Session per explicitly reviewed occurrence using current profile meaning. It preserves existing sessions and never imports historical audit times or change history. |
| Curated list and occurrences | [Collection recovery](archive-collection-recovery.md) reviews one Collection and up to 1,000 occurrences. Each apply admits at most 25 steps. Pin recovery has its own current-revision checks. |

Record exact native operands and expected revisions before applying progress. Native commands may
advance activity and finish times on an existing Entry. Archived timestamps cannot set those values.
If a checkpoint is missing, reconcile the original receipt before disclosing the effect. Preserve
unresolved outcomes for recovery. Journal changes require their own review.
[Lifecycle and acceptance](lifecycle.md) covers erasure and outstanding whole-caller measurements.

## Collection exports

The [Web export reader](../../../apps/web/src/library/collections/reader/collection-export-request.ts) captures the
reader, provenance, address, revision and ordered population. Reject malformed or noncanonical
addresses before native reads. Start on the first page. Large or filtered curated lists remain
unavailable. Expired work needs new admission.

For immediate exports, validate the same complete window at admission and delivery. Each FULL
read is capped at 100 members. Together they read at most 200 members, two headers and four
viewer actions or follow states. A changed, withheld or incomplete population produces no file.

- Curated ItemList keeps the disclosed occurrence IDs, order, duplicates and permitted curator
  notes. For an anonymous public list, check eligibility on both reads and include each
  terminal label as `name` next to its `url`. Names can repeat or change. Only the occurrence
  ID identifies that entry in the list. A session export adds no name.
  [Public search metadata](../search/seo.md#metadata) describes the public occurrences.
- The signed-in owner can download or copy ItemList from Everything, Liked and state
  Collections. Dynamic ItemList emits unique Subject URLs in native order without titles,
  occurrence IDs or notes. Clipboard copy is limited to one complete page. Larger built-in lists
  use the paged download below.
  This action does not change publication, search metadata or Markdown eligibility.
  Revision zero requires native read provenance for the current owner’s matching logical built-in.
- **Download Markdown** and **Copy Markdown checklist** use the complete anonymous public
  projection at both reads, including for signed-in visitors. If clipboard access fails,
  download the prepared checklist on the same page as `collection-<id>.md`.
  Create one unchecked item per occurrence in order, with escaped literal title and
  linked target. Omit notes. Public ItemList and Markdown use the active locale and exact Edition
  ID for Edition links. The ID-only route rechecks visibility and opens the localized overview
  even after a title change.

Copy and Download require an explicit action. On a local clipboard or download failure keep the
same admitted bytes for retry only during this mounted capture. Cancel or visit retirement clears
them. Focused Web coverage includes title escaping, repeated Edition links, session-capture refusal
and loss of public disclosure before delivery. Preparation, native growth and browser acceptance
remain separate from these cases.

### Paged built-in ItemList download

[Preparation](../../../apps/web/src/library/collections/reader/collection-export-pages.ts) is
visit-local. Keep the page open. The user can pause and resume or cancel. Each request re-admits
the signed-in owner, exact Collection, filter and cursor and selects only ordered Subject links.
The first window must match the displayed selection. A second pass from the beginning compares
each ordered page of IDs and links, including page boundaries. Recheck the first window once more
before delivery. Opaque cursor values may change between scans. A restarted or repeated cursor,
duplicate Subject, lost visibility, changed revision or observed population drift discards the
preparation. A transient read failure pauses work. Resuming verification starts its scan over.
Leaving or cancelling drops all prepared data. No partial file is available.

For P native windows with no interruption, budget 2P + 1 sequential owner requests with up to
100 members per window. A stale cursor may cause one additional first-window read before refusal.
The browser retains bounded link chunks, IDs and scan cursors, up to 100,000 Subjects, 32 MiB
of final JSON-LD, 10,000 windows and 4,096 characters per cursor. A limit refusal produces no
file. These repeated live reads detect observed changes. They do not create a transaction
snapshot across all windows or a durable server-side export.

## Provider uploads

The [Web import visit](../../../apps/web/src/library/personal-list-import/README.md) takes a file the
person supplies. It neither signs in to a provider nor starts synchronization or catalogue creation.
VNDB, AniList, Bangumi and MyAnimeList share the picker and drop area. A valid drop selects one
matching file. A rejected drop explains the problem and preserves the previous selection. Read the
chosen file on submission under the provider’s limits.

Preview and review keep evidence private. A provider identifier can help find a Subject. It cannot
authorize a state, session or score. Use current identity, profile, account and revision checks.
Only uniquely admitted state roles enter the ordinary entry writer. An unresolved or stale match
requires a fresh choice. Cancelling or deleting an upload stops new effects and leaves acknowledged
native facts intact. Retained uploads and reviews participate in account erasure.

### StoryGraph, Goodreads and AniList

[StoryGraph and Goodreads CSV](import-goodreads.md) match up to eight rows and eight exact
Edition candidates per row. Review reliable ISBN matches together or choose individual editions.
Whole-file transfer requires separate consent for dated readings, journal scores, private
reflections and label memberships. Only confirmed details leave the device after matching.
The page-by-page Goodreads option accepts saved choices. Neither option publishes a review.

[AniList JSON](import-anilist.md) supports private preview, paged review, confirmed apply and
cancellation. The supplied slice may be incomplete. Repeated group entries remain separate.
[Custom-list adoption](import-anilist-labels.md) requires its own private-label review. Default
groups and unsupported tags create no assignments.

### Uploaded Bangumi collections

[Bangumi JSON](import-bangumi.md) resolves admitted provider identifiers, allows explicit choices
for unmatched rows and reviews conflicts before state admission. The wrapper has its own supported
format. Unsupported fields stay private with their reasons. [Tag review](import-bangumi-labels.md)
has separate confirmation and assignment readback.

### Personal MAL list portability

[MyAnimeList XML](import-mal.md) handles preview, review, apply, cancellation and evidence removal
at `/v1/libraryImports/mal`. Use existing external claims or an explicit unmatched choice. Preserve
distinct simultaneous measures, source score, notes, privacy and date precision for separate review.
[MAL tag adoption](import-mal-labels.md) selects existing or new private labels explicitly.

### Reviewed VNDB private labels

[VNDB XML](import-vndb.md) keeps the supplied records, identifier matching and explicit state
decisions together. [Private label adoption](import-label-adoption.md) requires selected mappings
and canonical Subject review. Create only explicitly named private labels and assignments.
Removing or expiring the source clears consent and results without removing admitted assignments.
Ordinary state import creates no labels.

### Apply additional fields separately

- [Entry metadata](import-entry-metadata.md) compares one retained row with current annotations and
  provider observations. A proposal preserves local values until explicit selection. A source’s
  privacy flag grants no REZICS publication rights.
- [Consumption dates](import-consumption-dates.md) allows supported MAL, AniList and VNDB fields to
  update the journal of one selected existing session. Upload time and provider update time never
  supply a consumption date. Bangumi timestamps stay outside that adoption.
- [MAL and AniList measures](import-progress-adoption.md) require exact profile-admitted units and
  an explicit occurrence choice. [VNDB play time](import-vndb.md#progress) admits only exported
  minutes into the `minute` unit. Counts cannot identify Episodes, establish completion or infer dates.
- Scores require separate guarded consent through Content. Keep the original scale visible and let
  the owner choose native units or an explicit clear. The source score alone cannot change a vote.
  Each provider contract owns the available choices, matching evidence and recovery.
