# Interpret Auth costs

[Auth service](README.md)

Use the total work of one invocation, including nested native work and any bounded fanout. [Retention](retention.md#cost-derivation) and [restore](restore.md#receiving-producer-and-restore-costs) have distinct work budgets.

Use the [operation table](cost-contract.md) with the [workspace dependency pins](package.json).
Each bound applies to the stated native entry point. Helper checks alone cannot account
for extra handler or durable wrapper I/O. Schema setup, startup and session history
trimming are separate. The table covers implemented effects. No row supplies an Auth
participant acknowledgement or certifies terminal erasure.

Host startup adds one fixed operation-client registration under its existing
one-client lock. It performs exact-key reduction and registry reads; absence adds
the native registry and coverage inserts. A matching replay makes three selected-client
registry touches (lock, reduction read, client read) at 1/8/64 unrelated clients in
[`test/auth-page-operation-client.test.ts`](test/auth-page-operation-client.test.ts). Work is constant in total accounts,
clients and history, with logarithmic indexed access. It runs only at startup;
sign-in and operation paths follow the [cost table](cost-contract.md).

R counts examined relation rows, B shared-block accesses, and Q client SQL statements
including BEGIN/COMMIT and advisory locks; native FK/trigger work counts in R/B
without adding client statements. N is the relevant table/history population and
L is the sum of log(2 + cardinality) over touched tables. An indexed point probe
examines constant rows and logarithmic blocks; fixed index/constraint writes cost
O(L) blocks. Bounds assume ordinary vacuum maintenance, fixed row/crypto sizes and
no unbounded lock wait; they describe access paths, not timings or forced plans.
A, S, K, C and D count accounts, retained sessions, signing keys, clients and consents;
P, J, E, O, H, V and T count public credentials, assertion JTIs, effect receipts,
openings, recovery bindings, verifications and provisioning receipts. Lower-case s
is the selected owner's stored sessions, including expired ones, capped at 64.
Scope inputs use the service-creation known-scope bound (1,000 without a mounted
catalogue), ≤128 characters per scope and ≤16 KiB HTTP bodies; the standalone
current-consent reader validates at most 100 scopes per list.
Reserved [device registrations](device-authorization.md#personal-agents) use each client's exact
fixed ceiling. Security accounts for those lists separately on named sessions.

`proof` includes native session/user reads, current Access evidence and exact
client/reduction/consent checks (3–4 Auth statements). Native joins become separate
SELECTs with `advanced.database.joins` unset and cookie/secondary caching disabled.
Credential inserts also use `account_pkey`, `account_userId_idx`,
`credential_owner_unique` and user FK probes; session inserts use `session_pkey`,
`session_token_key`, `session_userId_idx` and user/client PK FK probes. Each indexed
write maintains its fixed schema indexes. Trusted Access backing-store costs are
additional unless the cited series explicitly captures native Kernel bindings;
workflow rows include their stated native persistence. Rejections stay anchored;
identifier-wide invalidation and actual cascade/consent fanout keep their explicit
linear bounds.

## Single-session revoke POST

- Touches: `/sessions/revoke` retains native human/session/Access and client/consent
  proof, then one exact `session_pkey` owner read for unknown/foreign concealment.
  The DELETE selects only `id=$1`; its scalar owner subquery separately reads that
  same primary key in the mutation's snapshot. Ownership is compared with the
  verified human, never request input or a cached owner. Native `(id,userId)`
  immutability preserves the guard through concurrent tuple rechecks; key reuse
  between statements is checked again. Concurrent disappearance remains a
  successful no-op after the initial owned lookup. Self-session cookie clearing
  stays local and returns the native clearing `Set-Cookie` alongside the exact
  empty success body. Unknown/foreign targets return the same fixed denial body
  without cookies or deletion. Neither key operation admits an owner-history
  index predicate.
- Bound: fixed examined rows/statements/connections/output and O(L) indexed blocks,
  including all native nested work. At most one target is deleted; the mutation
  and its owner guard each examine at most one session row. No owner history or
  token-family traversal, including expired history beyond the 64-session cap.
- Growth check: [`test/session-revoke-point.test.ts`](test/session-revoke-point.test.ts), “native session revoke examines
  a fixed exact session neighborhood as the same owner expired and unrelated
  sessions grow at the original scales”, uses real native signin/proof, fresh
  physical targets after harness preparation, explicit spare warmups and every
  occurrence-linked native plan at 1/8/64. It preserves the 32-row handler ceiling,
  charges bytes/control work and applies measured-layout access-path checks.
  Native authority, concealment, current-cookie/proof and deterministic identity,
  expiry, disappearance and foreign key-reuse outcomes are in that same suite;
  [`test/pages-consent-sessions.test.ts`](test/pages-consent-sessions.test.ts) retains the existing pages outcomes.

## Count consent fanout and delayed erasure

Keep personal consent until the original cutoff 310 seconds after Auth deletes the user. This
covers the 300-second access token lifetime plus margin. The service fences Kind consent before
[cleanup](src/consent-erasure.ts). A scheduled tick takes one page when due. An explicit
`eraseDueConsents(p)` admits 1–100 independent page transactions and returns pages completed.

1. Lock `auth-kind-consent-frontier`. Select the earliest due `(due_at,account_id)` before
   `FOR UPDATE SKIP LOCKED`. A locked first row ends this batch without scanning a locked prefix.
2. If the user exists, remove only the stale schedule. If an obligation exists, require its original
   user-deletion checkpoint and elapsed cutoff before proceeding.
3. Seek one `client_id` strictly beyond `after_client`. Reject a locator over 1 KiB. Lock
   `auth-client:<client_id>`, delete the exact consent pair and checkpoint that client.
4. Probe the owner for residue. If empty, record completion and remove the schedule. If the seek was
   empty but residue remains, clear the cursor so the next page can reach a row behind it.

The work is O(p) rows and statements, O(pL) blocks plus Kind fencing. A large owner's clients take
multiple pages. Client reduction separately visits affected consent owners.

## Account for retained evidence

Signing/JWKS recheck the durable generation and ≤3 live slots on every call. Cold
archived keys are never enumerated; imported material refreshes immediately after
a generation change. Native verification's consume lock is process-local; recovery
uses a PostgreSQL proof lock, exact DELETE RETURNING and a durable consumed binding
for cross-instance replay. Assertion JTIs, effect/provisioning receipts, openings and
unconsumed recovery bindings have no scheduled retention; anchored operations remain
logarithmic in their totals. Barrier-proof expiry/cleanup and Auth workflow/request
retention are separate purposes.

The default host routes personal workflow retention through the same native
result consumer and exact copy retirement as account erasure. An expired or
terminal workflow with unknown custody, a live native consumer or no committed
result stays pending; retention time never supplies that missing proof. Only the
fixed technical maintenance workflows use direct SDK retention.

[The table check](test/cost-table.test.ts) admits no operations with a missing growth citation.
