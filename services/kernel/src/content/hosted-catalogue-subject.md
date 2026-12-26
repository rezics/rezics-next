# Subject catalogue discovery

A Subject lists a Book when its opening is public to the reader and its current release contains at least
one placement. An original Book uses the Subject references on its published opening revision. Its chapter drafts,
language alternatives and reused Posts cannot add it to a Subject. A Post catalogue keeps its Thread's
projected Subject associations and its own same-route Subject references.

The [Subject catalogue endpoint](./hosted-chapters.md#reading) returns `threadId: null` for originals.
A Post catalogue returns its actual Thread ID. Only `includeTitle=1` requests a title. The title comes from
the final retained observation of the public opening. A reply has no opening title.

Use `includeLatestChapter=1` to request the newest readable chapter of each selected catalogue.
This option defaults to two catalogues and accepts a limit of one or two. It is part of the cursor binding.
Content checks [chapter release eligibility](hosted-chapters.md#chapter-release-discovery) for the canonical
language in each exact publication. An eligible row carries `latestChapter` with the placement title,
first release time, occurrence, selected language and exact Post or manuscript revision and digest.
If the publication changes or the bounded chapter window has no eligible row, the chapter is omitted.
No chapter bytes or private working titles accompany discovery.

## Finding candidates

A private opening save leaves discovery unchanged. Each visibility event identifies the new revision and
the previous published revision, if any. The Content worker reads the references from both public revisions
by exact key. A withdrawal uses only the previous published revision, even when the author kept a pending
draft. The worker releases the Book connection and updates the affected Subject homes, one command per
partition. It marks the new public references active and the removed ones inactive. Each locator holds
only the Subject and catalogue identities, an active flag and a source watermark. An older delivery cannot
restore a removed reference, even when a switch or withdrawal arrives first.

Direct Post references freeze when the first publication pointer is installed. That transaction indexes
the same-route references by Subject and Thread. The existing Subject Thread projection covers other
homes. If both indexes name the same Thread, the page visits it once. A direct reference alone qualifies
only the exact referring Post.

Each Subject-home index seeks at most 21 keys. The page merges them by source ID and kind, then seeks
catalogues by ID inside each Thread on its own home. It visits at most 20 sources and checks at most 20
candidate catalogues, with one lookahead. A Thread may have no Books or several. A page can be empty
with a continuation. Follow the cursor until it is absent. The encrypted cursor retains the first page's
lifetime, Subject epoch, viewer, limit, title option and position within the current source. A concealed
candidate consumes its slot.

## Confirming access and resuming

Discovery verifies the current nonempty publication at the Book home. It checks the opening revision,
publication pointer and Book epoch again under retained manuscript or Post disclosure, without fetching
document bodies. Stale references, drafts, withdrawals, erasure, takedowns and changed authority withhold
the item. Dependency failures propagate.

A new Library selection checks the same current association. A known original Book can be checked directly
against its live public opening while a discovery locator is still in transit. The exact chapter read
must retain the opening revision that admitted the selection. Current chapter lookup confirms the Subject
and current publication together. Library owns the position.
Content receives the exact catalogue, publication, occurrence, optional body language, source ID, revision
and digest. The source is either a Post ID or a chapter document ID in this Book. Opening documents cannot
serve as chapters.

Historical resume follows the saved release under current opening and exact chapter access. A later draft or
empty table of contents cannot redirect the reader to new bytes. Withdrawing the opening stops public
resume. Metadata uses the same exact checks as full opening and selects no chapter bytes.
