# Snapshot and pin budgets

[Library](README.md) · [Cost index](README.md#cost)

Retain exact cleanup locators when publishing. Charge owner-private pins separately from public snapshot reads.

## Published snapshot reads and exact retention locators

Compose Published Log commands and reads at the existing owner. Reserve one immutable
nine-axis envelope, suppress duplicate nested SQL leaves and keep Access authorization
in its accounting owner. Access and Command retain
policy and SQL ownership through public owner leaves (`account-public-read.sql`, `account-command-state.sql`,
`work.ts`, `read-receipt.sql` and `command/work-context.ts`; `command/index.ts` re-exports the work frame).
`published-log-native.ts` executes those SQL leaves and binds the interceptor; `published-log-bounds.ts` is the
pure envelope producer and does not import `command-support.ts`. Command-support binds that native producer.
Library files import `command/work-context.ts` directly so `command/index.ts` does not join their value cycle.
Fewest tests: keep `published-log-operation-bounds.test.ts` for envelope and reservation, including consume-skip
on the reserved frame without Reylo `.run()` (schema rebuild stays with native Log acceptance); no second
lifecycle file.

`published-log-bounds.ts` retains exact SQL leaves and now composes them into publish, retract, restore, public point,
and public page operations. Every operation is a sum of named bounds;
retry, replay, no-effect and successful mutation paths use branch maxima where they are exclusive. The command owner
binds `executionPlan` through `runLibraryCommand`; public reads bind through
`runLibraryBoundedOperation`. `command/work-context.ts` carries a nested-operation frame, so a composed envelope
reserves once and the enclosed SQL/session adapters do not reserve the same work again. Its translation drops only
the ninth axis when passing declared native SQL/Semantic work to the existing eight-axis `CommandWorkAssociation`;
those paths issue no Search request. Access checks and their `AccessWorkAccounting`
remain separately charged by Access.

The command envelope includes current account-share and minimal account-state authorization before receipt replay,
versioned receipt candidates, transaction controls, the existing deadline retry/recovery window, the response body,
and the existing event fence. Publish includes preparation's session read and original/terminal Semantic disclosure,
the fresh session comparison, snapshot insert, and its native-source/fact-source triggers. Retract includes the
original request identity, locked row and exact revision CAS; receipt replay includes every versioned key plus the
transitional raw key at its 255-character / 765-byte UTF-8 maximum. Restore includes its prepared row and Semantic
disclosure, locked deletion tuple, current Trash eligibility deadline and restore CAS. The success fence charges the
existing write-basis, outbox, partition and receipt work. Snapshots remain independent
of later source-session changes. Undo reads no private session values.

The command envelope prices the existing deadline as one initial attempt plus one retry slot per 25 ms, and at most
one writable-recovery read per 25 ms. A 5,000 ms command therefore reserves 201 attempt slots and 200 recovery
reads. Runtime contention backoff and command deadlines are unchanged.

The detail read charges its point transaction and row plus the current owner-state/floor read. Tombstones and
inactive owners serialize the tombstone response without Semantic disclosure. A live snapshot is independently
readable without a command-layer Source gate; FULL `present`/`fullView` owns original and terminal disclosure and
withholds `subject: null` when the Source changed, keeping the public snapshot. The public list charges its
repeatable-read transaction, partition epoch and account-state/floor reads, the cursor input, page streams and
serialized result. Retract omits the snapshot from that page immediately; replaying the original create receipt
does not restore it. The first page has one ordered stream; a next page charges both independently limited streams
before sorting, including discarded candidates and the `limit + 1` sentinel. FULL disclosure examines at most the
shown page and never refills filtered rows.
The cursor bound follows the existing 4096-byte sealed-token ceiling. Public reads use
`readAccountCommandState`, which returns only the account state, fence and authentication floor used by these
owners.

Retraction retains the complete private snapshot and registers an exact ticket.
Undo checks and consumes it in the same command as the restore CAS. The deadline
requires no scheduled scan, purge command or DBOS continuation. Terminal account
cleanup uses its existing indexed owner pages.

Serialized SQL operands and results follow the current owners: UUID, route, revision and timestamp widths come from
the Library/Core/Access schemas; note bytes include JSON escaping at the 1000-character limit; cursor bytes follow
the existing seal ceiling. Mutation row/index terms include the published-log heap and index changes plus the
native-source/fact-source trigger chain. `published-log-operation-bounds.test.ts` pins plan composition, the public
next-page two-stream sentinel, exact locator metadata and the single enclosing
reservation behavior. The existing HTTP/native/growth causal suites retain their public detail/list, receipt replay,
Undo deadline, stale deletion and scale assertions. None of these declarations or tests claims native receiving.

Nested original and terminal Source gates reuse the reached `sessionSourceWork` producer with a routable
subject UUID; FULL presentation adds a second currentness gate, Follow subject-summary observation and the public
account read. Commands size retry slots from remaining original deadline milliseconds; aborted and successful
attempts share that envelope. HTTP `present`/`fullView` and `resolveSubject` keep the same absolute cutoff and pass
Access work. A changed Source on FULL published-log is withheld (`subject: null`) so later private session edits
leave the snapshot readable. The native interceptor catalogues reached SQL and skips consume while the enclosing
operation reservation is open; an empty subject list is the zero operand. Growth suites use 64/512/4096 with `scale`
rows per owner, same-route and other-partition population and a fixed selected neighbourhood.
Publish growth resolves one real subject so original/terminal Source is charged; retract uses the stored CAS
revision. Expiry fixtures advance the shared ticket deadline. Retiring the private
session leaves the independent public snapshot intact.

## Private Collection pin operations

Pin bounds retain the full 100-ID owner projection, charge the real insert arbitration/CAS schedule and its
native source-fence trigger, and visit only selected current headers with the existing Collection reader.

The preference contract remains in [docs/capabilities/library/pins.md](../../../../docs/capabilities/library/pins.md). `pin-operation-bounds.ts`
uses immutable nine-axis declarations and the installed Library work translation; every native pin declaration carries
`engineRequests: 0`, checked before it reaches the eight-axis bridge. The exact SQL and original scalar/UUID-array binds
come from `pin-store.ts`, and the shared Collection point declaration is executed by `collection-reads.ts` through
`collectionDirectoryRowPlan`.

`readPins` is one `(route, account_id)` point with the maximum stored 100-ID array projection even when the returned
page is short. Its absent-row negative seek is retained. `writePins` always attempts the original INSERT ... SELECT
... WHERE-before-is-zero first; an absent-row insert can return immediately, while existing-row mutation still reaches
the conditional revision UPDATE. The statement declarations retain original UUID arrays and revision binds, the
negative insert probe, CAS arbitration and the `RETURNING` projection. The `collection_pins` trigger performs one
`native_source_fence` upsert after INSERT and old/new upserts after UPDATE; these are included in the corresponding
statement costs. It does not advance `fact_source_head` or create a Collection header, grant or materialization.

The owner read declaration includes its repeatable-read controls, current Account and authoritative-time points,
cursor input, and connection rollback path; the exact stored-list projection is a separate store leaf. The shared
collection gate is charged once for a nonempty page. Each returned ID reaches the existing current curated/dynamic or
built-in resolver under the same T and absolute deadline. Its per-ID bound composes the existing Collection row
derivation with current Access, identity and presentation terms, then the mounted response bound uses the selected
header union. No off-page target contributes work. The target connections remain downstream of the committed and
released owner snapshot.

Core/History retains current command authorization before receipt lookup, command identity, receipt replay/write,
partition/floor/epoch custody, event and outbox serialization, transaction/retry policy, rollback and terminal cleanup.
The pin runner keeps `ownAccountPrepared`; its deferred admission error and business body stay at their existing roots.
This section declares only pin-owned observations, statements and response projections and does not replace command
custody.

`pins-growth.test.ts` runs the released fixture's native HTTP producer and instrumented Kernel pool at 64, 512 and
4096 same-home and unrelated-owner Collections. The stored and returned neighbourhood stays fixed while SQL plans,
request/response bytes and real curated plus Everything/Liked headers are observed. It also captures first INSERT,
existing-row CAS, concealed-target reorder/remove and exact lost-ack receipt replay. The independent frozen built-in
acceptance remains unchanged.
