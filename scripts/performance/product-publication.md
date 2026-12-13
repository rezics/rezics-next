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

After verifying the receipt, the final command issues one anonymous Subject search, one generic Discovery search
and one suggestion request in parallel. It creates no additional subjects. Keep all files private. The report
uses digests for input files, Book, receipt, birth evidence and publisher targets. Do not publish request logs.

* **Save.** A complete outbox census between native cuts finds the Book even after a lost response. Match its
  original author, title derived from the block command, first revision, write basis, retained receipt, event,
  transaction and coordinates. Check the returned ID digest when acknowledged. A recovered receipt cannot
  restore a failed user visit. An unissued write, absent birth or unmatched receipt leaves publication unproved.
  The collector refuses incomplete ranges, competing Book births, more than 4,096 positions or 16,384 events.
* **Publishers.** Require the same single qualified native registration around the guest reads for each family.
  The closing snapshot reports Subject writer and Discovery copy settlement separately from each consumer's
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

Exit zero for the publication command requires a verified, acknowledged birth, both native publisher proofs,
and all three observations by the shared deadline. The separate visit score still owns author readback and
idempotent replay. One block cannot qualify sustained freshness, backlog stability or recovery.
