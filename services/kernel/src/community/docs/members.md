# Inspect members and maintain a count

[Kernel Community](../README.md)

[Roster reads](../member-page.ts) require management permission. The [count reader](../member-count-read.ts) has separate coverage and hides roster identities.

## Realm member page

Use the [admissions queue](admissions.md#manager) to review applications and revoke invitations.
The named account must accept an invitation. A direct add starts the membership workflow immediately.
Pending decisions occupy no roster row and do not increase the member count.

Realm member pages use a public Accounts name or the fixed `Member` fallback, and keep the route discoverable like native ban routes while `realm:manage` gates every roster read. The `public` exposure label is route metadata; it does not make the response public data.

Protected-role advice reads at most 100 current Access grants per role; when a target may lie beyond that prefix, ban advice is uncertain and the native ban command remains authoritative.

Each disclosed row and exact selected result carries a stable viewer-scoped HMAC episode token bound to the Realm, Account, partition epoch, and original reservation/publication transaction. A selected absence has its own token; native transaction identifiers stay private.

A ready page includes the current Realm title, its 20-row page bound, and the authenticated viewer's Account ID with a
stable HMAC authority binding scoped to the Realm, viewer and partition epoch. The authority binding is emitted only
after the final `realm:manage` check; it identifies the page observation and does not authorize commands. Preparing
pages return no viewer binding.

`GET /v1/realms/{realmId}/members` takes a raw frontier of at most 20 open membership keys in Realm-local account-ID order, then applies effective time to those bounded keys. Future-start rows are omitted but advance the raw cursor. The signed cursor binds Realm, viewer, page size and partition epoch; sparse or concealed identities remain rows and never move the continuation. `accountId` optionally inspects one exact Account independently of that page. It is deduplicated with current page IDs for bounded Accounts identity hydration and does not affect the cursor.

Publication transaction IDs are opaque command UUIDs. The Realm route is bound by the membership, proof and receipt owner fields; reservation IDs remain anchored to the Account route.

The exact selected Account identity is observed before Realm source selection. Page identities are read after source selection and again after action hydration. The Realm source confirms every current open interval against its immutable published transition proof and exact committed command receipt, then checks terminal evidence. A missing, provisional or inconsistent selected member produces `preparing` with the same cursor. The source and complete public identity observations are checked again after identity, ban and role hydration. The final Realm and management authority are rechecked before private roster data is returned. Current ban facts use exact Realm ban keys. Ban advice requires a separate current `realm:ban` check and the bounded Access role projection; a target beyond an incomplete role prefix receives uncertain advice. Identities contain only the public ID, kind, state, handle and display name; deleted identities retain the native tombstone shape. A private or missing display name uses `Member`. Add-member advice targets the existing accepted-202 command. A manager selecting their own account follows [self-join policy](my-realms.md#realm-participation-and-following). Without current ban authority, add advice stays uncertain regardless of the target’s ban state. Ban and unban advice name their native outcomes. Removal advice authorizes a manager to review another current ordinary member’s exact episode. Missing identity or incomplete role observations withhold the control. Direct role revision still has no mounted roster method.

`DELETE /v1/realms/{realmId}/members/{accountId}` requires the manager’s current `realm:manage` and the reviewed roster authority and episode. The acceptance checks the exact, committed and nonterminal reservation at command time and records a durable operation. A stale episode returns 412. The accepted 202 claims only the resulting workflow receipt. Current authority gates an exact-key replay. The workflow rechecks direct owner/moderator protection and ends only its stored reservation, without adding a ban or changing the Realm follow. A later episode can join under ordinary rules and cannot be removed by this receipt.

### Cost

- **Touches:** The mounted read performs two Realm reads, two current `realm:manage` checks, one partition epoch read, one raw open-key page with one lookahead, and at most 21 exact membership/proof/receipt/terminal checks. The final membership observation repeats at most 21 exact checks. Accounts reads the selected ID once before source selection when requested, then two deduplicated batches of at most 21 IDs, at most 43 identity-home queries total. The separate `realm:ban` authority is checked at most twice. The action projection uses one exact ban statement covering at most 21 targets and two Access current-role page statements of at most 101 rows each. Only the current ban authority admits ban facts. Serialization is capped at 600,000 UTF-8 bytes. Retry repeats these bounds at the same cursor.
- **Bound:** Raw output is at most 20 current members plus one selected Account; the cursor advances by the last raw open key, including a future-start key omitted from output. `realm_member_open` bounds the raw page and lookahead, with effective-time membership checked against each bounded open key; `realm_membership_proof_published_current` seeks the exact route, Realm, Account and publication transaction before receipt residuals, and terminal/current-ban checks use exact Community keys. Protected-role advice includes two role pages of at most 101 rows each, so it can observe 202 directory rows and perform 202 grant probes; an absent target beyond an incomplete prefix yields uncertain advice. Each page identity batch has at most 21 IDs routed to at most 21 homes; the selected pre-read has at most one ID, for 43 identity-home queries total. Names retain the owner limit of 4,096 UTF-16 units. The HMAC episode token binds only the observation and returns no native reservation or transaction identifier. Nested Access checks use their existing bounded actor, session, membership and grant prefixes; the whole serialized page remains capped at 600,000 UTF-8 bytes.
- **Growth check:** `test/community/growth-member-page.test.ts` fixes the selected member, page size, and represented identity homes while the native growth fixture scales unrelated Realms and Accounts and the test grows that member's closed interval, proof, terminal, ban, role, and grant history through 256, 1,024, and 4,096. It captures the real request and checks for the Realm open-key, published-proof, exact ban/role/grant, and Account primary-key plans. Integration acceptance still owns empty, denied, provisional, stale, and retry episodes across every participating pool; skipped fixture or host setup is not a growth pass.

## Current native Realm member count

`readRealmMemberCount(client, { realmId, at })` returns only
`{ count, version }` from the supplied current Realm-home snapshot at live authoritative T. It does not authorize
reading a Realm or disclose account identities, coverage reasons or an endpoint. The header consumer performs its
ordinary current Realm/privacy checks before and at final disclosure and enriches its existing DTO.
The count is actual `realm_member` rows with `role = 'member'`, independent of explicit owners, grants, follows and
visitors. An initialized fresh Realm has zero at version `0`. Missing controls, partial initialization, missing removal
coverage and unsupported/not-yet-reached temporal frontiers return null (unknown). Home, SQL and deadline failures
propagate; they are never unknown or a fabricated zero. Keys must be full native routed Realm identifiers; counts
must be safe nonnegative integers and versions canonical nonnegative native bigint strings.

Row triggers cover every actual insert/update/delete, including physical account erasure, historical cleanup and
reconciliation. They lock the same source control before changes and update its version, count and temporal horizon
in the original source transaction. A replay/no-op/refusal changes nothing. A real close removes one contribution;
a same-T deletion follows the actual row deletion; a later rejoin adds one. Account tombstones, inverse/terminal
facts, Access role loss and pending erasure statuses never decrement. The existing membership engine remains the sole
transition, reservation and causal-proof owner, with its original receipts, grants and outbox atomicity. There is no
new erasure participant or account-bearing journal. Uncovered TRUNCATE is refused. Source positions are numeric
metadata on existing membership rows; Realm progress stores only numeric positions and resource keys. Deleting a
source row erases its position too, with no new account locator/custody inventory.

The forward migration adds a nullable source position without rewriting old membership history. Default community
work [resumes native commands](composition.md#background-work) for outstanding controls every ten minutes.
A finite deployment Realm frontier is enumerated fifty raw Realm keys per segment. New Realm creation
and the first actual source write install their own controls. Legacy open rows receive positions fifty raw current
keys per segment through the indexed unkeyed source path; closed histories remain untouched. Only after that
installation completes under the source lock is a finite numeric cut captured. Seeding reads fifty raw open source
keys per segment before deriving contributions. It never counts a Realm on request or mistakes filtered EOF for
completion. During installation writers advance the source version but coverage stays unknown. During seeding,
changes to visited or post-cut keys apply once; unvisited cut keys are read in their actual current state later.
No seed can overwrite a live delta, clear pending work or reset the source version. Each turn advances one segment
and releases the home connection. The worker saves only the next home in the recurring task. It seeks the
next incomplete installation or uninitialized Realm, continuing immediately until both indexes reach the end.
New work behind that cursor joins the next ten-minute pass. A crash before acknowledgement repeats the seek
against committed source progress, including any concurrent join or leave.

Native open SQL creates an immediate open-ended interval at its injected command T. Close SQL writes the actual
end at its command T (or deletes the same-T row); it does not schedule a future transition. The read horizon is at
least the maximum start of seeded/opened rows and the end of any actual close. Legacy finite intervals contribute
no open count, and an exact indexed maximum end establishes the earliest valid horizon. Until T reaches that
horizon the result stays unknown, even if elapsed worker readiness says otherwise. Explicit infinite unsupported
endpoints stay unknown. Thus future domain times cannot expose a stale aggregate; no historical request scan or
timer-based inferred membership change is needed. Only committed membership removal affects the aggregate.
A pending ownership decision preserves its membership rows.

### Cost

| Operation                             | Touches                                                                                                               | Bound                                                                                                                                                                                                     | Growth check                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Read native Realm member count        | The native partition ownership key and exact `(route, realm_id)` source control in the caller's home snapshot.        | Two point rows/statements; logarithmic indexed blocks, independent of members and history.                                                                                                                | Require native growth evidence in addition to the focused outcomes in `test/community/member-count.test.ts`.            |
| Maintain count with native membership | The exact source control and actual changed source row; first installation probes indexed open/unkeyed/end endpoints. | Constant work per actual row change; logarithmic indexed blocks. No account journal or separate command.                                                                                                  | Measure in the membership and transition harness within its current bounds.                                             |
| Initialize existing counts            | Fifty raw Realm inventory keys, or fifty raw unkeyed/open source keys from one control and its finite cut.            | Fixed fifty inputs per segment; indexed keysets, finite native progress and one home per command. Closed history is never paged. Total work follows installed current keys and subsequent source changes. | Require native growth evidence in addition to the restart/live-change outcome in `test/community/member-count.test.ts`. |
