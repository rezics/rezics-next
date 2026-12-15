# J5 and J6 · Verify a product Book after the save

Use the [100-action diagnostic](README.md#product-journeys) once on an isolated restored database. Keep the
same private `PRODUCT_FIXTURE`, loopback `KERNEL_URL`, `KERNEL_SEARCH_PREFIX`, and PostgreSQL `PG*` environment.
The read-only audit needs database access to the Kernel and Search tables and `pg_control_system()`. Use the same
host clock for the client, Kernel and database. Keep the publishers running, with no concurrent Book creators,
generation switches or resets. Capture the original report even if a visit fails.

```sh
(
  umask 077
  dir=$(mktemp -d .temp/publication.XXXXXXXX) || exit 1
  node scripts/performance/mixed-create-receipts.mjs before product > "$dir/before.json" || exit 1
  visit=0
  bun scripts/performance/product-journeys.mjs > "$dir/report.json" || visit=$?
  bun scripts/performance/product-publication.mjs "$dir/before.json" "$dir/report.json" > "$dir/publication.json" || exit 1
  exit "$visit"
)
```

## Hold a filtered page across a new Book

On a separate restored population, use this variant **instead of** the commands above. It writes one full
product block. The explicit mode adds a reader before the first arrival and resumes that reader after
the same guest probes and native observations. It can change warmup and resource occupancy. Compare
like runs and keep this reader out of the 100-action score.

```sh
(
  umask 077
  dir=$(mktemp -d .temp/search-window.XXXXXXXX) || exit 1
  node scripts/performance/mixed-create-receipts.mjs before product > "$dir/before.json" || exit 1
  bun scripts/performance/product-journeys.mjs --search-window "$dir/before.json" "$dir/report.json" > "$dir/window.json"
)
```

Use the first frozen Book case. Check the original ordered first page and keep its opaque cursor in
memory. Write the ordinary report to a new file before auditing. A failed first page leaves every
original scheduled. After the audit use that cursor exactly once, check the full second page and
match evidence, then open its first Detail with the offered admission credit. Never reopen on a 409.
A completed window adds three reader calls and three publication probes to the ordinary 144 calls.
There is no extra create or background polling.

`searchWindow` reports time through the first verified page, the hold, and time from resumption to
Next and through Detail. Keep HTTP errors on their own stage. The new Book lacks both filter facts.
Count a demonstrated crossing only with a verified birth, confirmed Discovery consumer and copy,
a fresh positive guest Discovery result before Next, and the correct continuation and Detail. Without
that evidence report the visits but leave the crossing unproved. An unavailable audit can abort the
window after the ordinary report has been written. The exit code also requires the independent block
and publication criteria. A single crossing gives no evidence about a new matching winner, many
simultaneous births, changed access, expiry or a stable backlog.

## Reading publication evidence

After verifying the receipt, the final command issues one anonymous Subject search, one generic Discovery search
and one suggestion request in parallel. It creates no additional subjects. Keep all files private. The report
uses digests for input files, Book, receipt, birth evidence and publisher targets. Do not publish request logs.

* **Save.** A complete outbox census between native cuts finds the Book even after a lost response. Match its
  original author, title derived from the block command, first revision, write basis, retained receipt, event,
  transaction and coordinates. Check the returned ID digest when acknowledged. A recovered receipt cannot
  restore a failed user visit. An unissued write, absent birth or unmatched receipt leaves publication unproved.
  The collector refuses incomplete ranges, competing Book births, more than 4,096 positions or 16,384 events.
* **Publishers.** Require the same single qualified native registration around the guest reads for each family.
  For Subject, pin the active unfenced publication job, pass, physical index and native incarnation.
  Require the registration's target and incarnation to agree, then derive the checkpoint name with the
  worker's consumer function. The default publisher does not issue legacy index coverage certificates.
  For Discovery, pin the active generation, index UUID and allocation. The closing snapshot reports
  Subject writer and Discovery copy settlement separately from each consumer's
  coverage of the birth. `oldestPendingMs` is the age of the first retained event after that consumer's
  checkpoint on this one home. It may concern another item. Null supplies no pending age. The time brackets
  measure observation age from the receipt statement and the client acknowledgement, when available.
  They cannot date settlement or prove the physical alias, engine document version or continuous readiness.
* **Guests.** Check the original ID, exact title, current Search match evidence and an `as_of` from the attempt
  through observation. The [15-second window](../../docs/goals/search.capabilities.md#freshness-and-recovery)
  starts at original dispatch and includes any time spent waiting for the audit.
  A late positive observation cannot establish when the Book first appeared. Missing results and HTTP failures
  describe that one read. The new Book has no filter facts, so this check
  covers generic Discovery and leaves the two-page filtered visit independent.

### Subject acknowledgement evidence

Both Subject outcomes require the exact current active home, epoch, writer
and index incarnation. A settled writer must have no token or identity
close and must name the same visible transaction and cut as its settlement.
The source version must cover the original birth. A positioned settlement
must be strictly later than that version.

An observed confirmation can share the source position. Require the exact
slot-zero creation ID, position, home, route, payload and owner epoch from
the independent census. Check the durable reservation and its admission
cut, current checkpoint reset revision and the open gate for the same native
allocation and consumer. Reject a reused enrollment transaction, unresolved
intent, outstanding receipt, repair or deletion. Every receipt still needs
independent consumer coverage. The observed cut supplies no new event.

For the separate capacity sampler, [physical verification](book-publication-observer.mjs)
checks both active registrations and physical UUIDs around complete shard
responses. A Subject hit must match the settled external version as well
as the original ID, type, home and physical target. A newer or older valid
hit remains pending until a later sample proves a matching receipt and
physical version within the original deadline. Discovery independently
checks the semantic owner, Book key, home, physical target and exact
document source position. Neither diagnostic can award one publisher
credit from the other's receipt.

Exit zero for the publication command requires a verified, acknowledged birth, both native publisher proofs,
and all three observations by the shared deadline. The separate visit score still owns author readback and
idempotent replay. One block cannot qualify sustained freshness, backlog stability or recovery.
