# Inspect and manage account authority

Follow [the private account directory](account-management.ts) to the operation, operator or staff view. Keep the
authenticated person distinct from the account they operate.

## Private account management reads

`GET /v1/me/managedAccounts` (`account.list_managed`, `account:read`) reads the current human's own identity,
organization memberships and personal operator responsibility holds. It accepts `organizationsCursor` and
`operatorsCursor`. Incomplete native membership-inverse coverage returns an explicit `preparing` organization
section, while independently available identity and responsibility sections remain readable.

The inventory DTO adds a closed `viewer: {state: "current", account}` that repeats the current human, and a
closed `navigation` on each organization and responsibility row: `admitted`, `unavailable`, or `concealed`.
Admission reuses `createManagementRead`'s current membership role and one operator-self `account:manage` check
for the whole responsibility feed. A reservation or reconciling hold is coordination evidence, never authority.
A missing public identity is `concealed` and yields no destination or extra denial. A current reservation also
requires an active, unfenced subject still held by the admitted operator before its navigation is admitted.
`admitted` is not a URL; consumers construct the existing Settings destination from the identity.

Unavailable optional operator-management preparation leaves independently authorized inventory readable
with unavailable navigation.

[Account management](account-management.ts) exports the response schemas and types. [Routes](routes.ts)
supplies Access, pool, token and clock dependencies. Use the generated client. For each feed, keep one native
page of at most 20 rows. Next replaces that page and

return-to-first is a cursor-free read. Duplicates collapse to the first occurrence inside the current page
only. The sibling feed's current page is retained; the incidental sibling first page in a selected-feed read
is ignored.

Cost of the additive envelope: the existing finite membership inverse (`MEMBERSHIP_LIMIT` = 1000), both feeds
actually read (20 processed candidates and at most 20 returned rows each, plus the indexed responsibility
lookahead), public identity hydration, anchored current organization roles and subject relations/lifecycle,
operator-self authorization and preparation/currentness, cursor seal/open and JSON serialization, including
repeated work on retry. No runtime quotes, funding or metered invisible MVCC versions. These are whole-call
finite bounds. Check growth at three unrelated account and reservation populations.

`GET /v1/accounts/{accountId}/management` (`account.read_management`, `account:read`) accepts `membersCursor` and
`operatorsCursor`. Both routes require the installed formula's `account:read` on the human's own account, and
reject operated identities. Organization details require current native membership. Private holders and operator
responsibilities additionally require `account:manage` on that organization; an ordinary member receives a denied
holders section. An automated target requires current management of its native current operator, including current
organization membership where applicable. Attribution and coordination rows never confer management authority.

## Verify the current management scope

Reads use one authoritative read time, 20 scanned candidates per section and viewer/target/feed-bound signed
cursors. The inverse is bounded by its existing 1000-membership cap; every candidate is checked against current
organization membership. Member candidates seek the native live-membership slot index and each verifies its authoritative temporal role; responsibility seeks
reuse [`operator-page.sql`](operator-page.sql). Each scanned responsibility has one subject-anchor relation read; `current` means the
operator and exact reservation still match, while `reconciling` means the hold remains without that match. Neither
state asserts a workflow's completion or cancellation. Responses are allowlisted and `private, no-store`, with no
credentials, approval references, private profile or suspension reason. These read endpoints add no write capability.

[`organization-membership-page-source.ts`](organization-membership-page-source.ts) is a separate Auth page read. It admits the roster with native
`organization:membership`, seeks at most 21 full member UUID keys for a 20-row page, then verifies each displayed
role at one authoritative read time and batches only the public identity allowlist. Its opaque cursor binds the
organization and current viewer. After membership admission, project only the organization's public name and
handle and the viewer's handle from the existing active account reads. These stay available across pages, even
when the viewer has no row in the current window. Each row gets bounded read-only owner-cardinality evidence and distinct native
role-change/removal advice; a member's self-leave advice has its own native check. The whole call observes at most
20 current roles, 20 public identity lookups grouped by account route, 20 owner probes, and three separate action
checks, in addition to the single 21-key candidate seek and fixed viewer/organization and preparation reads.
[`lifecycle-owners.sql`](lifecycle-owners.sql) is a non-locking observation;
the command-time membership writer keeps the last-owner lock and is still authoritative. This DTO carries no
reservation or version. `/account-management/organizations/member` remains the exact selected-member metadata
source for the reservation operand; the operator management projection is not used for this roster.
One operational read time is prepared before source reads, shared by the checks and role/owner observations, and
released only after the full response is assembled; each pooled read or check returns its connection before the next.

## Read available actions

The detail DTO adds optional `authActions`: `{state: "ready", operations: [...]}` or
`{state: "unavailable"}`. Each positive entry contains only `operationId`, `action` and
`resource: {route, id}`. Older DTOs may omit the field. The native producer emits its current observation;
missing or unavailable metadata supplies no entry. Known denial or inapplicability omits the operation from
`ready.operations`. Unavailable action dependencies do not block independently admitted read-only detail.

Each native entry identifies its operation and exact permission target.

| Operation ID | Domain restriction | Action and exact authority resource |
| --- | --- | --- |
| `auth.account.rename` | Selected self, active unfenced human without an operator | `account:update` on that human |
| `auth.organization.membership` | Selected active unfenced organization and current native membership | `organization:membership` on that organization |
| `auth.operator.transfer` | Active native operated actor with the genuine current slot, reservation and version | `account:manage` on its current source operator |
| `auth.organization.apps` | Direct human owner of an active unfenced organization with a public handle | `account:manage` on that organization |
| `auth.organization.delete` | Selected active unfenced organization, actual current human/principal and native membership | `account:delete` on that organization |

These restrictions only narrow candidates. Each positive runs the installed native action-general Access formula
on the genuine caller, client, consented scopes, current principal assignment, floors, grants and denials at the
read's authoritative time. Native account, operator, membership, relation and home observations are validated before
and after released foreign preparation. Missing native opaque action evidence yields `unavailable`; a raw callback,
role name, owner equality, profile `account.update` viewer action or cached observation cannot create an entry.
Transfer reads reuse the original source slot interpretation and never check an unrelated operated target as its
authority anchor. Destination admission and acceptance remain separate.

[`operator-transfer-page-source.ts`](operator-transfer-page-source.ts) owns one bounded review per selected side. Source review delegates to the
existing current-relation reader, whose two snapshots cover the subject and current operator, slot/version,
human floor and assignment; its released action preparation is followed by the reader's current tuple and action
check. Destination review validates the closed handoff, then reads only the acting human, proposed destination,
their home/lifecycle state and, when delegated, one principal and assignment in a repeatable-read snapshot. It
releases that connection before one action preparation and final action check, then repeats the same bounded
observations and compares actor, destination and homes before disclosing advice. Both sides authenticate one native
token and perform no list, unrelated relation lookup, command lock, receipt lookup or write.

This metadata observes workflow ENTRY only. It conveys no approval, result, pending workflow, private body, reference,
key, credential or URL, and does not assert that an Auth route is deployed. Consumers independently require the
explicit deployed Auth path. Auth retains exact-profile consent, fresh same-human step-up, second submission and
all original payload, execution and replay validation.

## Rename and transfer accounts

The Auth rename page composes its closed private `account:update` profile read with this action-general observation.
`createAccountProfileAccess.readRenameAccountPage` obtains the current self account with one full-key seek, then calls
`readManagedAuthActions` for that exact actor and account. The response contains only the actor account ID, the closed
`{id, kind, handle}` profile, and its native action readiness/entry observation. Auth admits the exact rename profile
before calling this seam. A positive `auth.account.rename` entry comes only from the existing selected-self,
active-unfenced-human formula and installed Access check; the profile permission, account ID, signed-in state, client
scope or browser selection cannot create it. Known denial remains an empty ready action set, and dependency loss remains
unavailable. The command still performs fresh native approval and execution checks.

Editable profile, rename entry and managed action observations use the original request deadline for each
connection; late checkouts run no SQL and unresolved transaction I/O is discarded.

Managed operator-transfer and deletion-handle reads carry the original request deadline through pool
checkout and native queries. Transfer keeps its two read-only repeatable-read snapshots around released authority
preparation. Late checkouts issue no SQL; uncertain `BEGIN`, query or `COMMIT` I/O discards its client, and cleanup
never queues rollback behind expired I/O.

The complete page read has a documented finite sum: one existing bounded profile read, one full-key actor seek, and
one existing bounded action observation. For this self-only selection the before and final snapshots each use one
deduplicated partition seek and two full-key actor seeks; they admit at most one rename candidate and one installed
Access check. The action observation retains its existing `O((1 + K) log N)` Access preparation/formula cost and the
request deadline. No account listing, handle lookup, workflow inventory, approval or new policy table is introduced.

## Connect apps and preview reading access

The [Connect reading preview](connect-reading.ts) makes one in-process request to the installed
`GET /v1/libraryEntries/:subjectId?view=FULL` handler after verifying an interactive preview profile.
The signed first-party proof remains inside the native host. The ordinary personal Library gate,
own-account permission, Subject visibility and request deadline apply. Return only the exact Book or
edition identity, title and stored state. Missing labels and redirected or mismatched IDs are unavailable.
The point read incurs the existing single-entry and embedded Subject cost once per preview or decision.
No shelf, history, other account, or follow-up reader is involved.

For [developer registrations](../../../../docs/capabilities/accounts/clients.md#sign-in-with-rezics), Auth establishes the
interactive human before checking out its writer. [`management-membership-source.ts`](management-membership-source.ts) authenticates the exact
management client and scope and observes the owner twice with the current account floor, membership
reservation, inverse and native management check. Each recheck compares the same reservation and public
label. Public publisher attribution uses one exact active organization read. A private test additionally
reads one current role on the organization at the native read time. Neither path enumerates holders.

Cost: a fixed set of at most three native entry action checks on known exact targets (one self, up to
three organization or one transfer entry), plus bounded before/final account, assignment, operator slot,
membership and home point reads. Each action retains the existing O((1 + K) log N) permission preparation/formula
cost and membership cap. Foreign preparation holds no source connection, and final validation uses one bounded
snapshot with no second checkout. No holder, account or private-list scan or per-row HTTP is added. Existing
20-row candidate limits, signed viewer keyset cursors, raw work limits and request deadlines remain unchanged;
there is no new numerical allowance or ledger.

## Operator responsibility pages

`createOperatorCommands` remains an internal privileged application port; it has no public list route.
Production composition must supply `OperatorConfig.cursorKeys: KeyRing` to use `responsibilityPage` (the field remains optional when constructing commands for other operations):
`current` is the active key ID (integer 0–255), and `keys` maps trusted IDs to token keys of at least 32 bytes.
Keep this ring stable across requests, workers and restarts, and retain decryption keys during rotation for the shared 15-minute cursor lifetime.
Construction without this field still supports existing commands; every page call fails closed without a valid active key.
There is no environment lookup, generated key or unsigned fallback in this factory.
The existing pool must reach the operator anchor's `core.partition` row; its epoch is read through `readPartition` in the same repeatable-read snapshot as the page, so callers supply no epoch override.
A missing anchor partition also denies the page call before reading responsibilities.

The list port accepts `{ operatorAccountId, cursor?: string, limit?: number }` and an optional authenticated `Actor`, returning `{ operators, next: string | null }`.
Trusted composition supplies the acting account from authentication; omitting the actor denotes an anonymous viewer.
An anonymous cursor cannot resume as an account viewer, and an account cursor cannot resume anonymously or as another account.
The default limit is 20; explicit limits must be integers from 1 to 100.
Rows retain exactly `{ reservationId, subjectAccountId }`, including pending responsibilities conservatively; they do not establish current relation authority.
`cursor` and `next` use the opaque `encodeListCursor`/`decodeListCursor` format.
Because this internal port has no HTTP route, its fixed feed name is `access.operator.responsibility.list`; the binding includes the acting account ID (or `null` for anonymous), operator identity, purpose `operator`, ascending reservation order and the effective limit.
The encrypted position retains the partition epoch and reservation after-key. A cursor cannot cross viewers or page sizes.
Issuance and expiry use `OperatorConfig.clock`, defaulting to the kernel clock installed on Access.
Each page samples that clock once for both cursor validation and issuance; a cursor remains valid at exactly 15 minutes old.
The scan touches the same rows and statements; cursor encryption adds constant CPU for HKDF and AES-GCM per token.
The separate internal `responsibilityWorkPage` port retains sealed work cursors for durable fence fanout; these never reach list readers.
Malformed, expired, wrong-key, differently bound and stale-epoch cursors fail before the responsibility query.
A token conveys no permission: only trusted composition may call this internal port, and Auth still authorizes its operation before its bounded 64-row fanout steps.

## Platform administration

The [Account page](../../../../apps/auth/home.md#platform-administration) calls the
[Auth transport](../../../auth/src/platform-admin.ts) with same-origin JSON and the native session cookie.
Auth registers the exact first-party [management profile](../../../../packages/auth-contract/src/platform-admin.ts)
when the native binding is installed. A verified passkey and any configured second factor establish the
session. Auth rejects password-only sign-in, caller-supplied bearers, foreign origins and token export for
that client. Auth rechecks the current session before responding. The request body is capped at 8 KiB.

The [Access binding](platform-admin.ts) requires the exact fresh profile, a live human proof, active
unfenced account, current authentication epoch, current direct Global `platform.governance` role and native
`staff:read_audit` permission. The bounded deadline is capped at five minutes from authentication. Auth
supplies the bearer only inside its live proof callback. Account Home may ask whether its own interactive
human holds the role. This private navigation hint opens no privileged operation. The
[bootstrap command](../../scripts/bootstrap-governance.ts) remains deployment-only.

Lookup checks authority before and after one optional exact handle claim, one account and eleven direct
temporal grant predecessors. Every home must be active. Review revisions bind the account and current
grant transactions. Native commands independently revalidate the role and their action on the Global
anchor before receipt lookup, including retries. Suspension rejects a governor target. Suspension and
reinstatement recheck the reviewed account transaction on the subject transaction. Revoke compares the
current grant transaction and removes only its exact interval. Each command keeps its ordinary receipt,
private reason semantics, event, authentication floor and any operator continuation.

Grant or revoke direct Global access to Vault, device authorization, Realm discussion classification,
Realm book labels, Economy, Platform Agent or any of the four
[Interactive Post grants](gates/README.md#interactive-posts). The two Realm grants are independent. Neither grants a
Realm role, changes who can view discussions or opens the public directory. Authenticator access can
only be granted here. New grants require active, unfenced individuals and use `(,)`. There is no
arbitrary scope selector, role administration or platform opening here.

The [operator procedure](../../../../apps/auth/home.md#platform-administration) reviews Economy and
Platform Agent separately. The existing governor profile uses `access:grant` and the Global
`gate:any` delegation rule for these commands. Each recipient still needs both exact grants for
[hosted tasks](../ai/README.md). Ordinary grant commands also reject automated recipients, group
subjects and non-Global targets for `gate:platform_agent`. Keep both controls available without the
provider so a governor can revoke access before a later reinstall. Revocation removes the reviewed
interval alone. The command does not alter previously authorized charges.

The activity view narrows [staff activity](#staff-activity) to the operator, target, command, disposition,
time and bounded permission summary. It requires complete `core.partition_coverage` and the native staff
receipt indexes. Missing dependencies fail closed. [Native passkey journey](../../test/access/platform-admin.test.ts)

## Staff activity

`GET /v1/platform/staff/audit` requires the exact `staff:read_audit` scope and current Global authority for
the acting account and any delegated principal. The [reader](staff-audit/read.ts) checks authority before
reading and before disclosure at one authoritative time. The response is private and uncached. Verification
decision text additionally requires current `account:verify_agent` authority, client scope and admission to
`agent_verification`. The staff overview removes decision text and change details.

The [projection](staff-audit/source.ts) uses committed account command receipts for exposure changes,
suspension, reinstatement, rate tiers, Global grants and roles, verification decisions and claim revocations, moderation, report
triage, Global proposal decisions and catalogue publication. It omits private sharing, minimized payloads,
withdrawals and failed attempts. It never copies bodies, statements, credentials, evidence or report notes.
Suspension reasons do not appear in command receipts. The reader never infers them from current state. Recorded
decisions identify the acting account and target. Handles reflect current public identity. Accepted means
processing may still be pending. Unchanged reflects an explicit no-change result in the source.

Each page uses a bounded keyset seek by target, actor, action or time over partial receipt indexes on the
complete co-located partition source. Exact filters combine with inclusive `from` and exclusive `until`.
The page holds up to 20 items. Combined filters may inspect up to 100 candidates plus one lookahead and
return an empty page with a continuation. Ordering uses UTC microseconds, transaction ID and partition.
The sealed 15-minute cursor binds the viewer, credential, filters, page size and partition generation.
Missing or changed coverage fails the read. No secondary copy survives source minimization.

## Rating counting key

Trusted kernel composition constructs `const ratingCounter = createRatingCounter({ secret })` (exported from
Access), supplying a private `Uint8Array` of at least 32 random bytes. Use the same stable secret across kernel
processes and restarts; changing it requires re-keying stored rating populations. There is no default secret.

The internal port has signature `ratingCounter(client, accountId, at): Promise<string>`. `client` is the caller's
PostgreSQL query client; `at` is a `Date` or PostgreSQL timestamp string on the authoritative T timeline. Keep event
T strings intact to preserve microseconds. A missing account rejects. The result is the lowercase hexadecimal
HMAC-SHA256 of `access.rating-counter.v1` followed by a NUL and the canonical controller UUID. An automated account's
controller is its operator at T; every other account controls itself. The separate private `controller_id` account
field is not this rating relation. Only key equality has meaning to rating. The key is never an account ID and must
never be returned by a route, put in an event or log, or interpreted as authority. Rating may store it privately in
its vote population; choosing the latest vote per key belongs to rating.

[`rating-counter.sql`](rating-counter.sql) reads one controller version through
`rating_counter_controller_pkey(route, account_id, effective_at)`, seeking the latest version at or before T with
`LIMIT 1`. This private account relation projection retains prior controllers so delayed vote events and paged
recounts remain correct after later transfers. Account insertion establishes the baseline relation.
Record changes and native account deletion at the exact command T,

inclusive at the boundary. Removing the operator relation records the account's own controller; direct removals use
database transaction time.

Each successful `recordOperatorRelation`, including initial automation, appends exactly one
`com.rezics.access.rating-counter.changed.v1` event alongside its existing relation event in the same native command
transaction and outbox envelope. Failed commands publish none; command receipt replay publishes no additional row.
The event's `subject` is the affected account's UUID string. Its data has exactly these fields:

- `accountId: string`: the affected automated account's canonical UUID, whose votes need re-keying.
- `at: string`: the transfer transaction's authoritative T as PostgreSQL ISO `timestamptz::text`, preserving up to
  six fractional digits and the time zone offset (for example `2026-10-26 12:00:00.123456+00`). This is the inclusive
  instant from which `ratingCounter(client, accountId, at)` returns the new controller's key.

The guarantee is one durable counter-change row per committed relation transfer, atomically with that transfer.
Outbox consumers may retry delivery and must deduplicate by the event ID or their existing checkpoint; delivery is
not an exactly-once invocation guarantee. Rating handles it with its paged recount. Neither the controller nor either
counting key appears in this event. Account erasure continues to use its existing lifecycle events.
