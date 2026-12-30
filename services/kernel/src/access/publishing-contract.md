# Authorize publication and protected reading

Check who can publish with [publishing grants](publishing-grants.ts). For a buyer, independently establish the
current benefit, exact edition or Post and container access.

## Original Book authority

An author starts an original Book with `manuscript:create` on their verified account. The server derives
the catalogue ID on that account's route before authorization so that a retry addresses the same opening.
[Content](../content/manuscript-authority.ts) binds one creation manifest entry to that ID and proves that
the draft opening and its first revision were written by the current transaction. Access initializes
`content.manuscript.owner` once on the catalogue. Chapters share this authority. There is no standing role,
generic delegation or automatic Post grant. Reused Posts retain their own checks.

The HTTP action catalogue and standalone Content workers use [the same declarations](../content/actions.ts).
The website deployment takes its scopes from the action catalogue. Client consent still bounds each private
action. The owner role covers `manuscript:read`, `manuscript:revise`, `manuscript:delete` and
`manuscript:manage_editors`. Full document editing and inspection require both read and revise, a live
opening, and the original author. Viewer actions use the same private checks across at most 100 catalogue
IDs on the author's route. Generic grant management omits these resources, including after publication.
Media reservation also requires the media creation scope.

Only the original author can [assign or remove an editor](./manuscript-editor-access.ts). Each Book
can have one recipient per role. An author can choose the same recipient for both roles and revoke
either independently. A credit supplies no authority. A recipient is an active individual or the exact
`owner` or `member` role of an existing organization. Both author and editor act for themselves.
Operated accounts are excluded until the handoff can bind operator continuity.

| Catalogue role | Sole action | Private access |
| --- | --- | --- |
| `content.manuscript.title_editor` | `manuscript:edit_title` | Read and revise the opening title |
| `content.manuscript.order_editor` | `manuscript:reorder_chapters` | Inspect eligible outline labels and swap adjacent chapters under the same parent |

Neither role grants body access, publication or delegation. Access reads the original author and both
optional editor intervals with the resource frontier. Missing authority, unknown roles or duplicates
block the read. The writer locks the shared frontier and checks the reviewed version. An assignment
change requires a fresh management view for either role. Removal needs no active recipient.
For editing the native action check still decides access. The validator also binds the current revision,
actor, grant interval and, for an organization, the exact membership row. Leaving and rejoining or
removing and restoring a grant invalidates an old edit even on the same revision. Before receipt lookup
the writer holds the current accounts and membership on active homes on the same node.

Terminal Book cleanup removes both editor intervals. Native account erasure also covers the grant subject.
The [non-Context trigger](../../db/access/migrations/20261227023629_manuscript_order_editor.sql) skips
only these two roles on manuscripts. Otherwise a direct assignment or removal would permanently copy the
private account association into an inapplicable Context delivery record. Native command history remains
in force. Other roles and Context delivery are unchanged.

One catalogue operation may act on a Post or an original Book. Its public route can name the second
resource and its existing action in `x-alternate-resource-actions`. Viewer advice checks that the action
already admits that resource type and shares the primary route's authentication requirements. It then
evaluates only the action for the requested resource. The declaration adds no client scope or grant.
The command selects its authority from the stored opening. Creating a catalogue from a Post stays Post-only.

Before a write or receipt lookup the writer locks the admitted account,
compares the authentication floor and operator, checks the Content erasure fence and repeats current grant
checks. An existing opening permits creation receipt lookup only after the owner checks pass.

Public reading requires a published, available opening, a live author and the actual viewer's Access decision.
A hard restriction blocks both paths. A public restriction blocks publication disclosure even to the author
through the public path. This opening check alone cannot disclose chapter bytes. The reader must also prove
[exact Book membership](../content/hosted-source-access.md#private-to-public-boundary).
[Manuscript authority tests](../../test/content/manuscript-authority.test.ts) cover bootstrap, consent,
current grants, account changes and receipt denial.

## Fixed-home Book publication authority

Content's native Book activation captures all installed home generations and epochs before checking exact target
eligibility. Access advances the owning home epoch in the same transaction as account state/authentication-floor
changes, the earliest erasure record and current resource grant, denial, role, initialization or principal-assignment
changes. Repeated invalidations of the same home reuse the first bump when the live tuple proves the same native
transaction wrote it. A rolled-back bump leaves the home eligible to advance again. A committed proof includes
only the homes reached by its exact source and container checks; the final
catalogue command locks those entries in numeric order through its publication commit. Account erasure is an early
invalidator before downstream cleanup. Partition log position is not a substitute for these authority epochs.
Access's existing decision remains authoritative; the epoch only tells Content when to repeat that decision.
Public resource eligibility continues through `createResourcePublicEligibility` and
`prepareAnonymousEligibility` in the existing Access formula. Book activation adds no parallel Access evaluator;
Content owns the exact source and container observations that bind the proof to dependency homes.

Authenticated Content command admission uses the series growth rule at populations 256, 1024 and 4096.
Its point-command admission test covers current Access, native effects, history and replay; it has no step-rule
baseline exception. The existing point series is the acceptance test for this choice.

## Publishing grants

[Shared publishing](../../../../docs/capabilities/accounts/access.md#shared-publishing) extends `access.principal_assignment`.
A non-null `publishing_place_id` identifies a scoped assignment. The assignment's immutable key, native
temporal range and revocation trigger remain authoritative. Generic assignment lookups, including
bearer issuance, permission preparation, durable initiators and organization speakers, exclude scoped rows.
Existing erasure locators cover both account operands. Claim records one timestamp on an unrevoked pending
grant. The raw pairing challenge never enters the assignment, receipt or event.

The owner lists, creates and revokes under `/v1/accounts/:accountId/publishing-grants`. Authenticated
recipients can inspect only an exact grant. A pairing claim requires a direct automated recipient, the
same recipient version and the private challenge within 15 minutes. All mutations require an idempotency
key. Readers check the active accounts on their own routes and compare operator relation versions.
Temporary recipient suspension blocks use while leaving an unexpired grant visible and revocable
by the owner. An operator version mismatch permanently ends the grant.
The owner page uses the partial publishing index, a descending UUID cursor, at most 50 results and
one lookahead row. Its recipient projection performs at most 51 full account key probes.
An organization invitation adds one exact native membership probe for an individual read or use.

[`publishing-principal.ts`](publishing-principal.ts) binds this evidence to one command attempt and a closed creation manifest.
Only the declared discussion action on its exact parent and the corresponding public Realm checks
may consume it. Both accounts contribute to the permission formula and the existing evidence deadline
bounds use. A successful authorization records the assignment with the original executor's private
write basis. [Content](../content/README.md) owns destination visibility, provenance on the public
projection, posting limits and author ownership. A Telegram deployment and a local agent use the
same [contract](../../../../packages/client/README.md#publish-for-a-shared-account).

## Authenticated Content benefits

The [benefit contract](content-benefit.ts) defines the closed `ContentPostBenefit | ContentEditionBenefit`
selector union. Content supplies `Resource.authenticatedBenefit` only for the selected Post and `post:read`,
or for one exact edition, revision, SHA256 and `edition:read`. Content chooses and checks each requested
Post revision independently. Neither selector carries evidence. Page preparation, other actions and
other targets reject them. No HTTP field, anonymous eligibility, Library entry or stored grant is introduced.

The [kernel resolver](../composition/kernel-access.ts) selects both Commerce factories.
The [Access adapter](adapters/content-purchases.ts) checks their exact identities with
[Commerce](../commerce/native-content-purchase.ts) before constructing either reader on the kernel pool.
A [single construction](content-purchases.ts) carries the pair across synchronous factory copies.
The opening expires on consumption, return or failure. A saved configuration cannot mount another reader.
The authenticating factory checks the original pool before supplying its deadline client.
A standalone permission factory checks the original pool directly.

Commerce validates the exact immutable entitlement, target, action and current positive safe-integer
`Entitlement.revision`. Entitlement and buyer keys are complete native routed UUIDs on the buyer's
home route. The edition and revision or Post key is complete and routed. After releasing its checkout,
Commerce delivers one observation directly to Access. Only an explicit `null` proves absence.
Missing configuration or failed observation raises `AccessUnavailableError`.

[Access](authenticated-benefit.ts) privately issues each fact and copies and freezes the exact bindings
in a private WeakMap. A Post fact binds only that Post, action, buyer, entitlement identity and revision,
authoritative time and deadline. A fixed edition also binds the exact revision and digest.
Cloned, serialized and structural copies carry no authority. Only [permission preparation](permission.ts)
can use the observation after successful owner accounting. The work producer receives the read input
and a void result. Content receives the ordinary Access check.

## Bind a benefit to the selected read

A native read caller mints `AuthoritativeTime` with `mintReadTime` on an independently
released bounded connection, supplies that same live object as `AccessContext.time`
and to final authorization, and calls `releaseOperationalTime` in `finally`.
This initial vertical requires that explicit read time; Access does not own a hidden
read-time lifetime. Commands always use `accessCommandAttempt(context).time` and
reject a conflicting supplied time. Actor/principal assignment, membership and the
formula use that same T. Every retry prepares fresh evidence with its own live T
and the original fixed request deadline.

After native actor, current principal and assignment resolution, preparation invokes
the reader sequentially for each distinct identity. At most two calls use the unchanged
request deadline before resource checkout. A fact
for the actor does not satisfy a different principal. Every final check rechecks
opaque identity, native revision and exact benefit/buyer/time/deadline bindings,
including after its SQL statement. Neither a mutated selector nor an expired or
released time can expand authority.

The existing [`permission-check.sql`](permission-check.sql) consumes at most two exact buyer keys only in
the local authenticated grant operand for the matching Post/action or edition/version.
Actor and principal each
need their own ordinary grant or fact. Consented client scope, current assignment,
account standing, membership evidence, denials/bans/fences and deadlines remain
mandatory. The operand supplies neither explicit native grant nor Global governance
reach, public/anonymous floor, page authority or another target's permission.
Ordinary public/free and explicit/Global rules retain their existing behavior.

Content independently checks the current selected revision, availability, rights,
source and full current parent/thread/board/Realm/Space authority before preparation
and immediately before every byte or conditional response. The Post buyer operand
does not override a per-version denial, draft, takedown, target readiness or native
container action. Sale capture separately requires current `post:sell`, `post:revise`,
the actual Post author and native source authority; fixed-edition capture retains its
`edition:sell` and source-author checks. Commerce stores no copied body, so source
erasure/purge cannot leave duplicate bytes. These checks belong to Content, outside
the Commerce reader and Access formula; the fact is not a substitute for them.

[`test/access/authenticated-benefit.test.ts`](../../test/access/authenticated-benefit.test.ts) covers the native formula boundary, opaque
bindings, independent operands, released read-time ownership and public factory wiring.
Commerce must independently verify benefit issuance against a current buyer and the exact Post read.

## Resource evidence failures

Every owning-module resource evidence callback runs through `accessEvidence` in [`evidence.ts`](evidence.ts).
A callback failure closes the whole request, including the independent grant branch. The shared
`throwAccessUnavailable` classifier turns deadline, pool capacity, connection and contention failures into
`AccessUnavailableError` (HTTP 503). An existing Access unavailability error retains its identity through command
rollback. The command retries Access contention inside its deadline with the normal fresh attempt and does not
reclassify the error; deadline and overloaded errors pass through immediately.
Command preparation preserves the shared `AuthenticationError` from current actor admission, including suspension,
before target-resource concealment. The module's own denial passes through unchanged. Any other failure uses the caller's
existing denial form:
boolean checks (`accessCheck`, `authorize`, and eligibility preparation/verification) answer `false` for the
whole check, including the independent grant branch. Commands throw their `denied()` error;
`GrantDeniedError` applies only to grant commands. The kernel's `console.error` logger records the original failure as
an error cause; response bodies contain only the denial. No callback failure authorizes an effect, receipt
or outbox event. Failed creation validation poisons its transaction even if the command catches the error.

The boundary covers eligibility `prepare` and `facts.verify`; shared resource/page/parent anchor `validate`;
creation-entry `validate` (individual and manifest) and the delegated parent `authorize`; durable-operation
`readOperation` and restored-step anchor `validate`; workflow-resolution anchor `validate`; Realm role
`realmRoleReader`; Realm membership `readTerminal`; and standing-parent setup `validate`.
Enclosing Access catches preserve unavailability and module denials. Unexpected callback failures in boolean
checks instead leave no usable permission evidence or return a denied decision.

Existing Content denial classes have no shared base type. The boundary retains their closed set of error
names (`ContentNotFoundError`, `ContentForbiddenError`, `RevisionPreconditionError`, `ReportUnavailableError`),
Access's `GrantDeniedError`, the caller's specific denial class, and HTTP `ProblemError` client errors.
Unrecognized error types fail closed as the caller's denial. This changes no module callback, evidence read,
row count or statement count; it adds only local exception handling to existing calls.

[`test/access/evidence-callback-failures.test.ts`](../../test/access/evidence-callback-failures.test.ts) injects failures through these callback paths, checks
unavailability and denial identity, cause logging and rollback, and exercises a real board read through
the HTTP application. [`test/access/unavailable-not-denied.test.ts`](../../test/access/unavailable-not-denied.test.ts) retains authentication and native
permission failure coverage.
