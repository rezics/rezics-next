# Shared Book readers and rank grants

[Kernel Search](../README.md)

Anonymous peers can share a physical reader only while each visitor’s own authority, continuation and currentness checks remain valid.

## Anonymous opening and continuation

Identical anonymous first pages can share an ordinary complete Book rank. The group queues one native dispatch.
Followers waiting for that permit reserve positions under the normal and shared waiting limits. Dispatch releases
those reservations and funds a group of up to eight originals. During the leader's preparation the running group
can admit the same exact query within that bound. Admission after dispatch uses the active group's available
member slots. The Normal waiting queue retains its existing limits.
The group reads the current public Search gates once for requests present at dispatch. Later peers can share a fresh
observation after enrollment seals. An unavailable shared observation falls back to each late peer's opening.
Each member prepares and evaluates its own Access decision within its request lifetime.
The group seals enrollment before executing its rank. The opener commits its roster in the native work record
before dispatch. An enrolled reader proves its original roster entry and
exact retained execution before disclosing its first page. A borrower that finishes a stable native read can
lend its opening proof to already enrolled peers in that group. An exact memo hit keeps the remaining lifetime
of the original rank. Each reader still reads its own identity evidence and proves its roster entry, current
rank, Source, Access and disclosure at FINAL. It encodes its own cursor position. The original execution
owns expiry, and the close worker can release its physical PIT before those cursors finish. A request arriving
after the roster seal joins a fresh opening unless the [whole public result](book-publication.md#public-book-rank-publication)
has separately qualified. [HTTP admission](../http/stock-book-rank-openings.ts) ·
[Native rank custody](../stock-book-rank-window.ts)

At both page openings, [composition](../../composition/discovery-adapters.ts) can bind the
installed Realm and Review producers from one pool to [one statement](../book-owner-query.ts).
An empty Review prefix uses its current root cut. A candidate still requires the full
Review admission read, including its dependencies. At the closing check, when Realm
alone supplies a capability witness, compare it to the published generation in a
fresh statement. Each sample retains the Realm installation and tuple frontier checks,
including writers still active at the [previous snapshot](../../../test/community/realm-discovery-readiness-snapshot.test.ts).
Substitute producers retain their own reads. This change saves five SQL submissions per
page on the empty native path. It leaves the separate Source and Access checks in place.

The native Book PIT action checks the actual shard UUID during reader creation and reads the current UUID
through the cluster-manager settings action before returning a usable locator. A failed UUID proof deletes
that exact PIT. Only a confirmed deletion lets Kernel settle the original claim immediately. Lost responses
and uncertain deletion stay under the funded claim. Ranking and FINAL still check their own physical and
owner evidence. [Bound PIT action](../../../db/search/opensearch/book-rank-receiver/src/BoundBookPit.java) ·
[Search custody](../public-filter-custody.ts)

A listener gives a recently confirmed complete Book rank one preferred continuation for the same request
and cursor. The credit expires after one normal request deadline or on use. Preferred continuations share
the normal permit and queue limits. They can occupy up to one quarter of the waiting positions and can
displace the newest ordinary entry when the queue is full. When both queues have waiting requests, three
ordinary starts separate preferred starts. A missing credit follows ordinary admission. Both paths run
current native Source, Access and disclosure checks. [Admission scheduler](../../http/admission.ts) ·
[Continuation binding](../http/stock-book-rank-openings.ts)

When one opening serves several anonymous visitors, the listener tags their individual credits
with a local group ID. Up to eight returning visitors with unspent credits for that group and
the same request can share a new read. Enrollment ends before selecting the current Book
publication. There is no fill timer. Decrypt each cursor under the same anonymous request and
require identical complete PIT state, including release, registry, observation, execution and
consumed position. Require rank custody through the latest member deadline. Check each visitor's
opening and final Access under its own job. A failed shared disclosure cannot issue a reply to
a peer. Each accepted visitor gets its own next cursor when applicable and its own Detail credit
bound to that visitor's incoming cursor. Replays, arrivals after the seal and other listeners
need a new read. [Mounted case](../../../test/search/book-word-filter-http.test.ts) ·
[Cancellation and refusal](../../../test/search/stock-book-rank-openings.test.ts)

A confirmed anonymous Book continuation can return `X-Rezics-Book-Detail-Admission`.
Forward it on an ordinary anonymous Global Detail read of a Book from that page. The credit
can fund one read, uses the same listener's preferred continuation queue, and expires after
one normal request deadline. Detail performs its ordinary live authority, Source, and
disclosure checks after scheduling. [Credit binding](../../http/book-detail-admission.ts)

## Native rank receiver

The pinned Search image packages the [Book rank receiver](../../../db/search/opensearch/book-rank-receiver/src/BookRankReceiver.java).
It registers its native interfaces only when the engine process receives distinct 32-byte hex keys in
`REZICS_BOOK_RANK_REQUEST_KEY` and `REZICS_BOOK_RANK_RECEIPT_KEY`. A new engine process creates a new
receiver boot. Changing those keys requires a new process and grants bound to that boot.
The receiver qualifies one started local primary with no replicas and concurrent segment search disabled.
It binds each grant to an actual scoring reader and consumes one signed attempt UUID before dispatch.
Concurrent Search processes can use the same grant. The receiver remembers at most the grant's slot
count and refuses an already consumed UUID, including after a lost HTTP response. Ordinary
OpenSearch query parsing refuses both internal guard builders. The signed rank endpoint returns a receipt
over the exact admitted request and native response bytes. Authenticated fencing reports drain for the
original grant and its reader leases. Search still owns the current Source and disclosure proofs, durable
window adoption, and retirement of the published entitlement.
A fresh attempt rejected at the slot or concurrency limit receives a signed capacity receipt for that
exact request. It authorizes ordinary Search fallback before native dispatch. A replay of a consumed
attempt or an unverified error supplies no such authority.
A signed window refusal also permits fallback when the native guard detects a changed scoring reader
or cannot prove the window bound before releasing the scoring query. The receipt binds to the original
native lease and the attempt remains charged.
The guard can prove a sparse window from a required title posting and the union of the exact tag and
tag overflow postings on the admitted reader. It checks the combined posting frequency before scanning
document IDs. The released query keeps the original rank, word count predicate and matched evidence.

The Book rank grant ledger binds a reservation to the published Book copy, current writer revision,
scoring reader and receiver boot. Issuance is ordered with Access erasure and late-item writes. The
initial issuance path requires an empty erasure history. Search ACK checks the ledger independently
of worker progress, including reservations whose activation response was lost. The receiver's
original signed fence token and drained receipt settle custody. A verified process-termination receipt
can settle the same fence. Expiry prevents new admissions.
After ordinary Search erasure finishes, an acknowledgement refused for unsettled rank custody wakes
one stale grant for the configured prefix. A keyed worker can settle that grant even in drain mode.
The durable acknowledgement gate still waits for all stale grants before accepting Search completion.
The trusted Search receiver client verifies receipt signatures before handing them to the ledger.
After the first grant, schema changes preserve the ledger and issuer epoch through forward migrations.
Enabling shared grants requires affinity to the exact receiver, recovery of old-process custody and
an independently qualified scorer before issuing against a post-erasure Discovery copy.

The Search worker and HTTP server opt into shared rank using the receiver's exact lifetime domain and
signing keys. The worker activates a grant after qualifying and committing ordinary Book publication.
The worker reopens the current durable Book pointer when it starts and refreshes its grant independently
of ordinary publication. It reuses the prior certified checkpoint for a drained grant when the same live
rank cut, writer, engine history and physical checkpoint still qualify. A changed checkpoint can request
the original Search repair. Pause and shutdown close the timer and drain its admitted work.
After retiring a grant, contention on the same physical generation's writer lock triggers 100 ms retries
for up to one second, followed by the normal backoff. Each attempt rechecks current publication and grant
custody before it can reserve a successor.
The anonymous HTTP opener can use a current published grant for relevance-ordered Book title search
with one tag and a word-count range. The receiver proves a complete raw window of at most 32 hits.
The normal PIT path remains available when the grant is unavailable or the receiver confirms a
refusal before scoring. A fresh read-only disclosure snapshot rechecks the Source parent, erasure
revision, every raw candidate, current Access, and the presentation being published.

The [Book parent](../book-rank-window-reader.ts) reports the native position of
home zero. A projection command can advance that counter while leaving the
published Source untouched. The opening records home zero's privacy position,
owner epoch, enrollment generation, Discovery privacy revision, coverage
baseline and acknowledgement positions and revisions. Closing reads the full
active parent again. It may accept a strictly newer native position only with
the same Source evidence and an exact match on every other parent field.
Missing evidence cannot justify movement. The proof is four keyed rows in
the existing opening and closing statements and does not scan event history.
It leaves all candidate homes, release, rank, erasure and permission checks
in place. [Source changes and missing evidence](../../../test/search/discovery-book-withdrawal-scope.test.ts)
and [maintenance during a real Next](../../../test/search/book-word-filter-http.test.ts)
exercise this distinction.

During grant turnover the receiver signs a request-bound refusal for an unspent permit on the
sealed grant or its exact drained predecessor. It retains the charged attempts for that one
predecessor so a replay cannot acquire fallback authority. HTTP can use independent stock serving
on that refusal and skip repeat signed opens on the same grant for up to five seconds.

A complete window with a visible successor retains the original ordered raw hits in the existing
prepared segments. Search commits the exact original grant, attempt, request digest and expiry
locator before returning the authenticated cursor. Erasure admission and the physical publication
lock cover adoption through commit. The saved window has its own expiry and can outlive the original
grant. Native retained-copy erasure and the expiry worker scrub the same segments and observation.

## Rank receiver lifetime and replacement

Same-host termination requires a single-node Linux x86-64 receiver. Its supervisor keeps one
nonreplaceable host-local lock file mounted read-only at `/run/rezics-book-rank.lock` for the lifetime
of the installation. It supplies `REZICS_BOOK_RANK_LIFETIME_DOMAIN` as the host boot UUID, device
and inode in colon-delimited form. Keep that file outside index restores and VM cloning. A receiver
captures the domain only after it acquires the exclusive lock. When the original grant's receiver
has exited, the successor can acquire the same lock and sign a distinct receipt for the exact old
grant, boot and persisted fence. Both processes must use the same signing authority and pinned
domain. Host reboot, host replacement and earlier captures without lock evidence require independent
retirement authority. The image grants the plugin startup reads of the lock and the required procfs
identity files.
