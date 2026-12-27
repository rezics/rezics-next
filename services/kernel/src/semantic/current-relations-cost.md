# Current relation visit cost

`currentRelationFacts` accepts at most 500 distinct requested keys. The mounted inverse and forward relation pages pass
at most their 100-row page window. Let `U` be those keys, `H` the current slot, adoption and acceptance heads read for
expanded slots, and `C` the selected live candidates. The work is `O(U + H + C)`: each key is probed directly, a
compact slot has at most 33 fact-log rows, and each expanded selection admits at most 32 candidates. The selected
candidate and history budgets are the native limits; unrelated Subjects and obsolete revisions add no term.

The retained native stack run `67948204-8af7-455b-89d2-6952bf2460a6` used source
`9a019391f3e547a236d78f78fc2b953c62f6445d` and command `services/auth/scripts/dev-stack.ts start`. Its six anonymous VN
`/relations` and `/links` reads returned HTTP 503 `deadline_exceeded` at 1,165–1,174 ms in `before_command`; access
preparation and transaction phases were zero. This establishes a pre-command request deadline, not its precise startup
or scheduling cause. SQL candidate counts are separate readbacks and do not establish successful native page responses.

The live-candidate statement batches `U` JSON keys and point-reads candidate primary keys. When the caller supplies a
slot, its compact fallback reads the latest `(route, subject, slot, statement)` fact through
`fact_current_relation_key_seek`; an inverse caller without a slot uses the existing
`fact_statement_identity` key. The [second statement](current-relations-compact.sql)
batches visible holders and their exact current slots. Compact bodies resolve the recording revision.
For an expanded Global slot it reads the latest adoption first. Only a replacement explicitly naming
the requested candidate can supply its rank. At most 32 entries are inspected and one selected body
is read per key. A version change, a missing adoption or a suppression cannot expose an older head.

Keep `slotView` for other expanded reads, including Context inheritance, display of deprecated
alternatives and collection of full source evidence. This fallback adds the existing per-slot head,
adoption, selection and disclosure queries, including up to 32 acceptance points per inherited slot.

For direct matches, count two SQL statements for location and lookup, one shared disclosure of
matched keyed facts, and up to `ceil(U / 256)` provenance statements. A mismatch between a stored
target and the supplied target adds one batched redirect lookup for all such originals. A null head
cannot certify an older redirect. External sources still require fences in groups of at most 100.
Include audience preparation and record-source collection where applicable. The resolver adds no
transaction controls.

To complete the page, `currentRelationStatements` checks every holder home in one metadata
read and selects all candidates in one keyed statement. Each locator retains its exact home range.
After releasing the fact snapshot, [group distinct imported tuples](fences.ts) by physical
database in batches of at most 100. Each batch gets a fresh read transaction, one metadata
statement for the actual tuple homes and one [exact fence read](../content/read-source-fence-keys.sql).
At 100 tuples on 100 logical homes of one database, that reduces 100 checkouts and 200 data
statements to one checkout and two data statements. Charge transaction controls, release
resolution and the 100 primary-key probes separately. A missing or moved home still fails the read.

Decision: HTTP relation and link reads carry the original request deadline through release resolution and page reads.
Read snapshot and source-fence checkout and SQL obey that deadline. Freshness polling uses at most half the remaining
request time; if it expires, the response reports `caught_up: false` and leaves the remaining budget for the current
page read.

Decision: a relation page verifies all selected source homes in one batch and hydrates current statements in one
same-snapshot keyed read. Each key retains its route and home range; disclosure and source-fence checks remain current.

Input bytes are linear in `U`: route integers, UUID keys, property/context IDs and bounded defaults. Provenance batches
carry at most 256 route/Subject/candidate/slot UUID tuples. Expanded output carries at most 32 selected statement
payloads per slot, under the existing statement and qualifier limits. No helper performs an uncharged catalogue scan.

`test/semantic/growth-current-relation-visit.test.ts` captures keyed plans and examined rows at 64, 512 and 4,096
unrelated Subjects while current keys stay fixed and obsolete revisions on the selected Subject grow. [Graph growth](../../test/semantic/graph-read.test.ts) also keeps a page of independently
adopted edges off the per-slot reader. Source inspection alone establishes no measured result.
