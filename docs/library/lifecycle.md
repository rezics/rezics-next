# Library deletion, identity changes and acceptance

Deleting a single reading status can offer Undo. Erasing an account immediately bars access
to its private records and prevents delayed work from bringing them back. Removing a Zone mount,
withdrawing a publication and disposing of private storage are separate operations.

## Lifecycle and terminal erasure

| Event | Effect |
| --- | --- |
| Individual deletion | Hide immediately. The owner can restore with the exact native receipt only while Kernel time is strictly before the original 720-hour deadline. Recheck authority, revision and capacity. Retain accepted pins and identity. Replay never renews the deadline. |
| Moderation takedown | Withhold the least material covered. A takedown alone schedules no purge. |
| Account erasure at time T | Fence all private and unlisted reads, exports, counts, writes and producers immediately, including retries and delayed work. No account Undo or consumer wait postpones T. |

Entry removal needs the actual `library_entry.delete` operation. Undo independently requires
`library_entry.restore`. Group presence authorizes neither. [State history](entry-state-history.md)
can recover a prior live state under its own checks. It cannot extend deletion Undo.
[Visits and recovery](visits.md#commands-retry-and-undo) governs the captured command and receipt.

### What survives account erasure

[Accounts](../deletion.md#account-erasure) owns one coordinator with fixed, versioned participants.
Library and financial Commerce report separately. Each participant acknowledges completed cleanup
or proven absence of applicable data. Queued work, an empty local table or a dispatched request
cannot establish that result. Minimal completion evidence persists outside DBOS history and
prevents late resurrection.

Erase published personal logs, private, unlisted and already deleted graphs, old and building private
generations, and shared private payloads. Only eligible contributions active and public at T can
retain de-identified published material. Keep the last complete dynamic output A while discarding
pending B. Never rerun a private query to replace it. Eligible curated output preserves permitted
published occurrences. Unlisted output cannot survive.

The [native retention inventory](../../services/kernel/src/library/README.md#retention-inventory)
covers the whole graph. Include directories, support and change records, registrations, work frontiers,
preparations, intents, retained commands and receipts, first-apply records and acknowledgement
evidence. [Owner query dependencies](owner-observations.md#shared-operational-identity-and-disclosure-producers)
identify related identity and disclosure producers. Erasing entries, Copies and follows alone leaves
other stores unaccounted for.

Keep exact locators for each shared artifact under its actual store owner. Use that owner’s
minimization process and Accounts’ coordinator. Fence late inputs, remove dependent children before
parents and recover checkpoints after a crash. Drain the live and archived `owner_write_seq` fields
and original-keyed `entry_clear` registers with the facts that depend on them, before owner counters
and source heads. A later repair cannot recreate them. The [lifecycle review](../research/library-outcomes-quality.md)
distinguishes local cleanup from shared Source and DBOS evidence.

## Native identity expected effects

A catalogue merge can change which card represents a saved Subject. It cannot rewrite the original
fact, accepted meaning or Collection occurrence. Work on unrelated Subjects must not keep a finite,
unchanged owner query waiting.

### Decide whether a page is current

Key canonical indexes by canonical ID. Check the actual source and all query dependencies, including
excluded and order-determining originals. Relevant pending work yields preparation. A changed
relevant basis restarts the signed cursor. Avoid a global active flag, identity-home sweep per page
or whole-slot observation. A readable terminal never makes a hidden original public.
[State reduction](records.md#owner-state-write-order) compares live states and retained clears.
Identity maintenance only rekeys derived data.

The existing [fixed participant](../../services/kernel/src/semantic/identity-epoch-contract.md#complete-library-canonical-coverage-under-the-fixed-participant)
named `library-private-follow-counts` covers every Library canonical record, including the owner
candidate directory, support records and concurrent first-apply rekeys. Its acknowledgement must
cover prior removals, additions and fences, the exact native transaction, component, job, epoch,
version and scope, terminal, account and source checks, and rejection of stale destinations.
A completed follow alone leaves other effects outstanding. Do not create an independent participant
or acknowledgement.

### Plan and verify an exact Source

The [native planner](../../services/kernel/src/library/performance-contract.md#native-identity-scope-planning-and-current-seals)
owns the manifest for one admitted job, native Source identity and `collection-source` scope.
Ordinary Source readiness and receiving acknowledgement are independent of planning.

1. Traverse the saved input generation over bounded member, entry, label, session, Copy and selected
   output ranges. Withdraw OLD derived readiness separately. Build a distinct structural canonical
   generation while preserving occurrences, notes, order, duplicates, original facts, pins, conflicts
   and owner sequences.
2. Enroll OLD, NEW, first-apply and applicable handoff effects. Exhaust every applicable driver.
   Compare the locked native writer, input, job, prearm, claim, owner and capture fences. A late birth,
   changed writer or rekey invalidates earlier evidence before commit.
3. Retain a real commit receipt for the exact generation, version and frontier. A genuine zero needs
   the same complete traversal and current fences. Read sealed pages of up to 100 effects to explicit
   exhaustion and verify the current seal in the same Source-home Core transaction. A DTO, count,
   end marker or participant acknowledgement alone cannot certify it.

The supported path requires an admitted same-home job, account and Source. Public, frozen and foreign
physical execution have separate authority requirements. Scope verification grants no permission,
query publication, follow completion, Library-wide acknowledgement, storage release or erasure.
Retain plan-held captures and detached old metadata until a real control handoff. The
[identity dependency inventory](../../services/kernel/src/library/README.md#native-identity-participant-prerequisites)
records which receiving, account, follow and History obligations remain separate.

### Cost of identity planning

The [native scope contract](../../services/kernel/src/library/README.md#native-identity-scope-planning-and-current-seals)
limits a page to 1–100 raw keys with an independent aggregate input cap of 256. Charge route-leading
driver, effect and OLD ranges, retained plans, source, account, owner, capture, admission, generation,
claim, prearm, seal, receipt and command controls. Include indexed exhaustion, foreign-key and control
work. Bound bytes by schema or actual size admission in the same snapshot.

Use the [eight-axis declarations](../../services/kernel/src/library/performance-contract.md#native-identity-scope-planning-and-current-seals)
for successful, unavailable, failed, repeated and rolled-back work. Include receiving and foreign
Source and History producers in the parent allowance. Unknown child terms remain unknown.
[Scope scenarios](../../services/kernel/test/library/identity-scope-effects.test.ts) cover all six
drivers, positive pages, omitted effects, exhaustive zero, late first apply, changed fences, rekeys
and failure accounting. Integrated receiving and measured growth still require separate evidence.

## Native foreign listing copies

A public Collection listing replicated from the Collection home to a Subject home is separate from
a person’s [Copy](copies.md). The [listing contract](../../services/kernel/src/library/README.md#native-foreign-listing-copies)
uses a live-copy transition. Hold the original curator, writer and outbox roles under account lifecycle
checks. Release source clients before the Subject home atomically applies the monotone listing and
count update, role inventory and immutable receiver result.

Resolve cancel versus apply and bind consumption to that result to prevent a delayed first apply
after deletion. Refuse old prepared writers lacking an exact current-transaction gate. Negative
work creates no new personal payload, missing pair or version. Only an existing version’s zero cut
can advance. Terminal cleanup deletes retained identities without introducing a marker.
The Work queue recovers incomplete transitions and bounded historical pair and version coverage.
Local holdings keep their own account, profile and session checks.

Find actual copied row, transition and work locators under every retained role. Minimize them in
bounded native homes. Shared History, root completion and retained public-output qualification
remain independent. Restore needs admitted placement and Database-owner reconciliation of isolated
lineage and committed tails at both endpoints. The live-copy gate alone cannot seal expected
identity effects.

## Acceptance and cost evidence

[Library acceptance](../areas/library.md#dependencies-and-acceptance) owns the outcome specifications,
compiler and fixture requirements, native modules and default workers, mounted surfaces and promotion
evidence. Preserve the source revisions, original runner commands and scope of the
[capability inventory](../areas/library.capabilities.md) and its eight reviews.

| Question | Evidence inventory |
| --- | --- |
| Are personal facts, independent profile rules and labels retained? | [Library outcomes](../research/library-outcomes-quality.md) and [profiles and labels](../research/profiles-labels-quality.md) |
| Do curated and built-in pages return useful, authorized results? | [Collection outcomes](../research/collections-outcomes-quality.md) and [growth](../research/library-growth-quality.md) |
| Which routes and stories need rendered review? | [Library route inventory](../research/library-page-review-quality.md#routed-surface-inventory) and [story families](../research/library-page-review-quality.md#complete-owned-story-family-inventory) |
| Which costs and releases belong to Commerce? | [Commerce outcomes](../research/commerce-outcomes-quality.md), [pages](../research/commerce-page-review-quality.md) and [cost and lifecycle](../research/commerce-cost-lifecycle-quality.md) |

Source and recorded responses identify what needs verification. Keep native execution, reviewed
pages, growth measurements and release qualification distinct. A missing fixture or looser
assertion records an evidence gap. It cannot establish a runtime pass or failure.

### Cases that distinguish the behaviors

Use the same capability across curated, Everything, state, public, unlisted, private and mounted
Zone surfaces. Include membership, filtering, bulk, export, follows, mounts, deletion and actual
cost. Cover owner, another account, anonymous and suspended or terminal access. Use real APIs and
recorded responses with all supported locales, themes, desktop, phone, fine and coarse pointers,
keyboard and touch.

- Compare duplicate occurrence editing against unique canonical browsing. Removing a Zone mount
  leaves its Collection intact. Distinguish [Members responses](collections.md#complete-pages-and-preparation)
  from the separate Zone `202 {next}` response.
- Compare light novels tagged harem, books strictly over 1,000,000 words and their intersection.
  Equality and missing counts do not qualify. Include sparse matches and withheld tags under positive
  and NOT predicates. Catalogue owns concepts, properties, mappings and fixture configuration.
- [Platform holdings](copies.md#platform-holdings) filter an owner’s actual Copies across media.
  Catalogue `schema:gamePlatform` describes where a game runs. A matching runtime proves no holding.
- Exercise child-before-parent cleanup with crashes, retries, last complete public A, pending B,
  immediate concealment and no resurrection. Measure complete indexed child inventories, exact
  cross-store locators, checkpoints and finite workflow segments. Every required phase and store
  acknowledgement counts.

### Bounds and measurements

The [growth review](../research/library-growth-quality.md#three-scales-populations-and-physical-ceilings)
preserves the original relation populations, same- and other-partition histories and repetitions,
including filtering at 64, 512 and 4,096. Compare first and deep pages with duplicate history,
stale labels and sparse filters under [three-scale checks](../search/filtered-list-cost.md#three-scale-checks).
Include private indexes, native fact points, disclosure and catalogue checks, statements, rows,
buffers, bytes and bounded background and epoch maintenance. Charge discarded and repeated work.
An unavailable counter cannot be recorded as zero.

The [preparation allowance](../../services/kernel/src/library/members-preparation-contract.md#approved-c3-composition)
requires a complete finite sum before admission. Members (16 statements), History (464) and
receiving (429) already total 909 before executor, Source, Access, cleanup and retry costs.
This subtotal alone cannot authorize preparation.

Direct Source pages admit at most 100 candidates. [Filter budgets](../search/filtered-list-cost.md#budgets)
allow 32 leaves and 16 reads totaling 128 output slots per common page. Per read of size
`s <= 100`, bound candidates by `c <= min(600, 6s + 3)`. Two reads with two slots and 15 candidates
each allow 608 examined rows, 3,648 blocks, 161,792 request bytes and 155,648 response bytes in
total. Retain original assertions and measure the tighter owner bound. Performance owns cross-pool
attribution, original attempt and phase, physical measurements and remaining evidence.
