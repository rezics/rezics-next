# Receiving and publishing Links

[Kernel Semantic](../README.md)

Use the original Subject and revision to check outbound and inverse assertions. Page publication keeps a separate checkpoint.

## Links projection write

- Touches: per changed statement, `1 + distinct values across both filter qualifiers + one for a Character inverse when present` rows and their counters in the target partition. The stable row identity includes the filter value; the partial present-row index orders `(route, subject_id, context_id, property, filter_value, order_key, source_subject_id, statement_id)`.
- Bound: O(changed statements × (1 + values of both qualifiers)) per event. Key changes enqueue [bounded re-emission](cost-reads.md#key-change-re-emission-page) over the matching degree. Tombstones retain source revision and security revision so replay cannot resurrect removed rows or double-count them. Merge pages carry all keys and resume through the filter value and Context. Global adoption reconciles the Contexts registered for that slot in the holder command. It pages native defaults and overlay intent by 64 keys, shares both disclosed Global views, and deduplicates replacement candidate reads within each page. Contexts inheriting both views without rejection produce no sparse diff. The command still emits and enrolls actual affected link and Source records.
- Growth check: `test/semantic/growth-inverse-projection.test.ts`: `links projection work grows with changed links and stays flat in in-degree`, three projection rows per changed statement (base, role and arc), a measured loop over 10, 100 and 500 changed links and an in-degree check at scales `[64, 512, 4096]`.

Each inverse page reads the [creation timestamps](../quotation-original-publication.sql) of all
distinct Quotation holders in one statement, using at most 100 exact route and Subject pairs.
It makes no such read for other holders. Group local writes once by route. Match erasure roles
by original page position before filtering redirected rows. A forwarded page resolves its own roles.

### Cast credits

The actor is the forward target. A released cast statement with a Character qualifier
also has an inverse at that Character. Keep the extra address only on the unfiltered
forward membership and in its repair input. This lets a later hide reach both inverses
even when the assertion payload is no longer readable. Role filters create no additional
Character work. One holder refresh page of 100 base credits can therefore name 200 inverse
updates, subject to the usual 100-change receiver limit. A key refresh never adds a membership.
Display still needs the original authorized selection and its current qualifiers.

### Outbound membership

The [holder writer](../upsert-outbound-links.sql) and [mapping writer](../identity-epoch-mapping-outbound.sql)
share one primary key across present and absent rows. It contains route, holder, Context, property,
filter and statement. A continuing assertion keeps its slot and erasure key. Display order and target
can move. Live reads still break order ties by target and statement.

[Fold the forward diff](../links.ts) before receiver paging and role assignment. Compare source revision,
security revision and envelope position. Keep the final occurrence for the same address. A replacement
can sort ahead of its removal in the same envelope. Install the new address once and deliver both inverse
addresses independently. Conflicting slots or simultaneous positive destinations for one membership
invalidate the batch.

Each serializable command gates the Source and updates an existing member or inserts a missing member,
including an initial absence. An insert collision on the membership key rolls back capture and the page
claim. [Retry the command](../outbound-membership.ts) within its existing deadline. Only applied Global
changes contribute the difference between the new and previous live relation flags. Holder and target
refreshes require the observed slot and membership, advance only their own key and cannot create a row.

### Editorial revision at an endpoint

Use the [committed revision](cost-model.md#editorial-revision-head) on the original Subject.
When the number is null or this transaction already has an assigned ID, read the latest history
at the same address. With no revision, omit the [endpoint](../link-endpoints.sql),
[date point](../link-date-points.sql), [scalar date head](../link-date-head.sql) or
[merge head](../merges-read-latest-revision.sql). A missing date point still gets the full read.
[Holder repair](../read-holder-facts.sql) keeps a Subject with missing history and returns a null
revision and release together. Derive each label's revision and release from its recording transaction.

### Date order and membership

For a date-ordered inverse such as a Work's editions, the earliest disclosed, nondeprecated Global publication date of each holder determines its position. A missing date sorts last. The forward order uses the target's corresponding key. The [native Page diff](../subject-page-publication-native.ts) advances the owning Subject's date clock with the public minimum. Whole-Subject visibility changes and the first delivery of a relevant imported Source withdrawal also advance that clock. Removal of an already fenced date covers a concurrent loss of the reverse dependency. Creation starts at zero.

For initial positive copies, each [receiving page](../link-date-points.sql) deduplicates exact routed endpoints. A visible original with no date slot uses its actual type, revision and clock with a missing key. A single compact birth assertion also needs one matching native recording revision, no retained imported owner or separate candidate, and current public disclosure in that snapshot. Every other address goes through the complete reader after the page snapshot closes, including expanded slots, redirected originals and missing owners. The new result supplies both the date and its clock. See [mixed-page costs](cost-reads.md#key-change-re-emission-page).

[Links](../links.ts) rereads the current public slot and retained Source fences with the [clock](../link-date.ts). A sort proposal must match the current positive endpoint, Context, property, statement, filter, suppression, order and membership revision/security pair. Only a newer endpoint key version can win. A key change leaves membership and counts alone, including on retry after supersession. A positive installation, move or restore owes an [exact check](../link-date-check.sql) of both addresses. Whichever copy arrives last can catch a walk that passed before its reverse path existed. An absent counterpart stays absent. The operation converges through Page delivery and Links continuations. A checkpoint for the first page alone cannot certify a later page.

### New Edition and author links

A new Edition can reach a Work without a Work revision. Likewise a Book can credit an author
without editing the author. An authenticated `subject.links` read can select these Global
arrivals in receiver order. The ordinary inverse page keeps its display order and cursor.

Start with `GET /v1/subjects/{id}/links?property=schema%3AexampleOfWork&arrivals=start&limit=4`
on an exact Book. For an exact Person or Organization use `schema:author`. Keep the same property,
language and limit (1–20). Use the Global Context only, without a type, filter, qualifier, display
position or ordinary cursor. Each request uses current `subject:read` and statement authority.
The baseline contains no historical matches. Supply the returned opaque `arrivalCheckpoint`
as `arrivals` on the next call. With a non-null `next` the checkpoint is that same pending position.
Advance even through a sparse empty page. After a terminal page, save the completed position.

For work inside one page, pass its `arrivalReplay` as `arrivals` to reread the same lower
bound and visit ceiling with current disclosure. This can return different links if some
were withdrawn. A nonempty receiver range supplies a fresh replay on each read, including
on the last page. Keep the newest replay while checking that page. Only its
`arrivalCheckpoint` advances the range. An incomplete page supplies neither position.

Both the [ordinary receiver](../upsert-inbound-links.sql) and the
[identity mapper](../identity-epoch-mapping-inbound.sql) assign the exact home epoch and
next commit position to a newly positive, unsuppressed, unfiltered Global membership.
Global uses the reserved Context UUID `00000000-0000-8000-8000-000000000000`.
The unfiltered key is the all-zero UUID. The [command fence](../../command/fence.sql)
serializes that position with the write. Conflicting commands retry. A late delivery enters at
its own installation. A newer positive on a continuing statement, a key refresh and an old
replay preserve the position. Absence or suppression clears it. A restore or a replacement
statement installs afresh. Physical deletion removes the sole locator along with the original
erasure-controlled row.

The [receiver reader](../link-arrivals.ts) starts beyond every tie at the enrollment head.
One visit fixes an upper home position. Seek strictly after the last examined position,
holder and statement. The extra row is reserved for the following page. Current disclosure
still checks the holder, exact original target, assertion, Source fences, redirects, pending
work and authorized summaries. Only current Edition-to-Work and Book-to-author links qualify.
Private overlays have no receiver position. A hidden or removed membership can disappear
before a page is read. A partial or lagging page has no usable checkpoint. The ten-second
freshness target describes session convergence. It cannot establish global publication time.

The [confidential positions](../../tokens/list-cursor.ts) bind audience, target and security
revision, property, release, language, limit and receiver epoch. Each pending or replay
position expires after 15 minutes. On expiry restart from the last completed position and
expect repeats. An idle completed position is stable across unrelated home traffic.
Recheck access on every request. If its key
retires, its binding changes or the target redirects, review the missing interval and take a
fresh baseline on the approved target. The private watch host separately enforces approval,
session and expiry and checks fresh page evidence before advancing.

#### Arrival cost and evidence

For a receiver statement of at most 100 inputs, one shared partition point supplies the
position. The existing accepted membership upsert maintains at most one extra partial index
entry per affected row. This adds no queue, historical log or new command. Enrollment reads
the authorized home head without enumerating existing links. Each subsequent page uses one
[keyset seek](../read-inbound-arrivals.sql) in `inbound_link_arrivals` by route, exact target,
property and epoch, then position, holder and statement. With index size N and page size k,
budget O(log N + k) index work and at most k + 1 raw candidates. At most k candidates enter
the existing inverse disclosure and summary budgets. Hidden or non-Book candidates spend a
slot. No refill occurs. Over a visit, charge all newly examined memberships for that exact
property, including those omitted after disclosure, plus a lookahead per page.

The personal reader uses at most 15 mounted calls for four Editions, 12 for four Books or
7 for one translation and a ten-credit page, before separate retries or owner review.
It rechecks the target and candidate holders. For authors it repeats one receiver range
between the Book reads, including credits beyond each Book's preview. For Editions it
verifies the sole Work through an unfiltered two-row forward read. Each additional
translator page repeats the same receiver range and renews its replay position. The personal
checkpoint carries at most one such nested continuation. This qualifies links
with current evidence. It cannot report intervening edits to an unchanged membership.
See [receiver transitions](../../../test/semantic/links-projection.test.ts),
[HTTP visits](../../../test/semantic/links.test.ts) and
[position isolation](../../../test/tokens/list-cursor.test.ts).

### Name and type installation

[Read the original endpoint](../link-endpoints.sql) with its visible type, current revision and,
only for name order, labels. Membership revision and security still belong to the holder.
A fresh positive must compete with the previous target clock even on an absent membership.
A hidden or redirected endpoint cannot supply a fresh key. Preserve the original address.
On a direct visibility restoration, the initial event starts one target type walk. A visibility
continuation only advances its holder range. The type walk can repair a missing target key with
unchanged editorial revision because the unavailable observation supplied no newer clock.
Date checks also compare the current type when the date generation is unchanged.

After both mirrors commit, [compare actual installed copies](../link-installed.sql) before
acknowledging the ordinary, sparse or visible page. This includes pages completed on a previous
attempt. Direct initial holders already matched inside the inverse command need no further
probe. A split publication, forwarded inverse or identity move carries an address-only check in
its own commit. A later positive can catch a rename that drained before its inverse existed.
A refresh requires a strictly newer clock and the exact live membership. A missing mirror stays
absent. The [ordinary two-keyword case](../../../test/semantic/links.test.ts) interrupts the first
installation and then changes the name again during withdrawal.

[Mapping undo](../identity-epoch-mapping.ts) takes the address and roles from the admitted
withdrawal. Read the current holder and target on their respective homes. A redirect changes
only the receiving address. Never assign the terminal revision to the original key. A retained
Character on the unfiltered cast row takes one more inverse step per withdrawal or restoration.
The original Character remains the filter. [Account reversal](../account-agent-reversal-page.sql)
retains the source key revision and date version with the first prepared value across retries.

Budget one endpoint read per ordinary positive forward page with local targets and one check
per 100 distinct non-date addresses. A check probes up to 100 members in each direction and
200 distinct revision heads. A newer head can cost one further batch of endpoint reads plus
label rows. Only mismatches need receiving writes, at most two holder updates and one target
update per pair. For D live inbound rows, hiding or restoring the target adds max(1, ceil(D/100))
target pages on a fixed cut, with up to 101 reads and 100 exact forward probes per page.
Each exact installation check can also probe the target's security revision.
For a visibility page or late installations after a security change, add one
maintenance command per distinct holder home, at most 100 per page.
A lost reply after enqueue can repeat that page and its remaining suffix. Membership counts
are unchanged throughout key repair.

### Receiver ownership

Semantic owns the [holder refresh](../events.ts) for [credited Search](../../search/docs/works-and-credits.md).
Route one bounded group of at most 100 distinct Global holders to each holder home.
Keep only their UUIDs in `data.subjects`. Leave the envelope subject absent so the
[technical writer](../../history/contract/technical-events.ts) records zero account roles.
This event has no locator or inverse delivery of its own. Subject and Discovery both
reject a malformed group or a foreign address before writing. They re-read current
Source independently. A replay may advance a position but cannot add a second
membership or a second search identity.

Each inbound receiving command [reads the latest redirect heads](../read-link-redirects.sql) once for
the distinct targets in its page of at most 100 changes. A null head restores the original target.
The observation stays inside the serializable command and is repeated on retries, later pages and
forwarding to another home. Each statement and filter retains its own source revision, suppression,
authorization and erasure roles. A replay must preserve the receiving transactions already recorded.

For ordinary delivery each connection may prepare the fixed lock and page
claim and the single-subject receiver check. A single target name and a
one-edge outbound page have their own statements. Wider name, receiver
and outbound inputs keep independent planning. Only the exact compiled
SQL receives each name. A query-only command forwards all current inputs
in the same config as the name, including through a deadline wrapper.
Every probe still runs in its own caller's snapshot. Preparation carries
no prior result, transaction, grant or page membership to another request.

The [initial Links receiver](../initial-link-page.ts) can combine 2–32 births
with one direct target. Each source has one new Global, named relation and no
other Links duty. Under the shared Links and Page lifecycle, an ordered discovery
grant can write the inverse set before the holders. Its [native claims](../links-claim-initial-inverse.sql)
require the immediate next position at each active home, all three original
event payloads, current compact assertions, direct identities, original commits
and every newly installed inverse with the target transaction ID. A missing
proof rolls back the set. Only the target commits. Each ordinary `in:` receipt
survives restart until its own Links checkpoint passes the original.

Discovery acknowledges zero such sources. Each still owes its holder transaction
and the check for a concurrent target rename. Ordered delivery recognizes the
inverse receipt even when the Page checkpoint has already advanced. A withdrawn
source or a newer version retains its existing copy gate and tombstone order.
No projection result substitutes for current read authorization or disclosure.

When holders run first, the first committed holder closes the set of started
copies. Each already owns a grant, has released its source read and has a
bounded deadline. No grant waits for a future arrival. A failed holder cannot
lend its proof. An isolated birth without a prepared holder still pays
separate holder and target commits.

The [signed Book opening](../subject-birth-opening.ts) can prepare one compact
named Global holder and its first count on the original writer. The existing
visible target probe reads at most nine labels, accepting one through eight
within 8 KiB from the sole foreign target. Only a receipt miss can allocate.
After the ordinary fence, History and deferred checks, the
[holder proof](../../../db/semantic/migrations/20261225185304_semantic_baseline.sql)
requires this transaction's authenticated terminal original, exact three
events, compact fact, direct identity and open copy gate. A missing proof or
busy gate leaves the ordinary receiver responsible.

The original keeps its actor, operator and write basis. A separate copy ID
and outbound receipt identify only this physical row. Commit checks its
coordinates, original, system seal and absence of personal roles, locator
and basis. A mismatched proof aborts the whole creation. This creates no
extra position and advances no consumer. After restart the ordinary receiver
must still verify the committed receipt, ordered cut, current target and
inverse. [Signed coverage](../../../test/semantic/book-create-home.test.ts)
includes replay, an unpaired restart, a forged original and a late role.

The [private initial holder](../../../db/semantic/migrations/20261225185304_semantic_baseline.sql)
can install one new named Global edge and its first counter under the closed
[reservation executor](../../command/projection.ts). The ordered grant must be
immediately before the three exact original events. Require the terminal
original's native transaction, current direct identity and visible first
revision, a matching compact assertion, no candidate and the usual copy gate.
Read target labels and type from their owner. The unchanged copy triggers,
system actor seal and deferred absence of a personal role, locator or basis
protect this separate receiving transaction. Other shapes and a definite
pre-commit refusal keep the ordinary command and its own provenance.

The private outbound receipt binds the original, observed active cut,
receiving transaction and copy key until the Links checkpoint advances.
Its receiver position is null. It creates no feed slot or author rights.
An uncertain commit stops the grant. Restart reopens the receipt against the
original native commit and active placement. A renamed or withdrawn copy
cannot lend a prior key to a new inverse group. See the [lost reply,
late role and grouped recovery tests](../../../test/semantic/links.test.ts).

The receiver [reopens each holder](../links-initial-holders.sql) at its active source
epoch and ordered checkpoint, with the exact outbound transaction, native commit
and present source events. Discovery may still invite four or more ready homes to
record their outbound pages independently. An interrupted or unpaired invitation
keeps that receipt behind the unadvanced checkpoint for the next scan. Priority,
minimized, deferred and multiple-change work keeps ordinary delivery.

One target command checks current direct identity, type and order before applying
the per-statement copy gates, erasure roles, revisions and counts. Ordered recovery
checks for renames that missed the inverse, refreshing only a newer target key on a
still-present holder. Each Links checkpoint retires only its own pages.
When earlier work is parked, the [sparse scan](../relation-publication-scan.ts)
also checks the current name after both physical pages and before recording
completion. A correction requires a live scan and direct receiver in its
writer. On interruption the two physical receipts survive independently.
See [sparse restart](../../../test/semantic/context-default-current-reading.test.ts)
and [signed rename and operator erasure](../../../test/semantic/book-create-erasure.test.ts).

When both relays share lifecycle, the same target command can install the
[matching Page dependency](page-delivery.md).
For N eligible origins this costs one target commit plus a separate holder
commit per origin that did not already prepare its copy at creation.
A lone private holder without an invitation can use that same target command
when the Page checkpoint immediately precedes its sole dependency. Reopen
the copy against the committed private transaction and compare its exact
type and order in the inverse writer. On a changed target roll back the
direct attempt, use ordinary receiving and reconcile the current key. A
missing Page cut retains the ordinary path. This adds one holder lookup on
an eligible solo grant. An unchanged, paired installation avoids the later
key reconciliation and a separate Page write.
Target-first delivery also pays one bounded claim statement with point reads per
source, one receipt per inverse, and ordinary holder recovery and key checks.
Independent Page confirmation still runs. [Native coverage](../../../test/semantic/links.test.ts)
includes an altered payload, a lost result before eight holders, a rename
after a private holder check, separate Page cuts and partial acknowledgement.

### Cost of preparing a named holder on the original home

Charge one extra local statement for each opening attempt, including rolled-back attempts.
Measure the cost of creation and downstream Links work together. Compare the actual number of inverse
commands and scalar grants for the same authorized Books, English labels, word counts and foreign keyword.
Check both directions and the original source heads and Links checkpoints. Verify behavior with and without
the independent Page checkpoint. An isolated batch cannot establish mixed throughput or latency.
