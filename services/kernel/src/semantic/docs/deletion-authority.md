# Lifecycle state and command authority

[Kernel Semantic](../README.md) · [Deletion](../deletion-contract.md)

## Lifecycle state and attribution

Use the read-only export from [Semantic](../index.ts).

```ts
readSemanticLifecycle(
  client: Pick<PoolClient, 'query'>,
  input: { target: LifecycleTarget; accountId: string; nativeT: AuthoritativeTime },
): Promise<LifecycleEvidence | null>
```

The closed shapes are declared in `lifecycle-state.test.ts`: target is either
`{kind:'candidate',subject,candidate}` or `{kind:'context',context}`; a known result contains exactly
`{target,owner,state,deletedAt,purgeAfter,held}`. State is `active | deleted | purged`; timestamps are canonical
ISO strings or null. An active record with no lifecycle event has null timestamps and `held:false`.
The internal `purgeAfter` field describes the current self-service deadline and is null after a manual
clear. Reaching this instant cannot authorize a purge. The state reader never writes a transition. Owner is null unless the
queried account has exact current evidence, otherwise `{kind:'write_basis'|'owner_grant',accountId}`.
Unknown/mismatched locators return null. No body, provenance, role assignment or authorization boolean is returned.
This internal evidence includes tombstones and is never exposed without the caller's real Access check.

The caller supplies its existing RR snapshot (or native command transaction) and native authoritative T, minted
by `mintReadTime` for a read or the command executor. The reader opens no connection, transaction or writer,
uses no wall clock and evaluates current grant validity at that T. It must join proposal revision/compact fact
transaction to `editorial.write_basis` in the source partition, not use latest subject revision/adopter/creator.
A compact statement's fact transaction identifies its author even before expansion; candidate ID remains the
statement ID after expansion. Native personal proposals with null `revision.source` are a concrete reason not
to treat provenance as ownership. Provider provenance alone likewise never establishes personal ownership.
Missing or ambiguous account author evidence yields null owner, never a guessed author; report that exact
native locator before extending the contract. No indistinguishable author counterexample was found in the
native personal proposal/create paths audited here.

Access must export `resourceRoleHeld(client,{resource:{route,id},role,accountId,at})` from `access/index.ts`.
This read-only port is a production dependency of the state reader, not a prerequisite for loading the native
specification. It executes one temporal `SELECT EXISTS` on the exact same caller client: direct identity grants
only, `subject_role=''`, exact resource and role, and `valid @> at`. It adds no group or active-account
inheritance, account-state check or Access allow decision. The semantic reader validates `nativeT` with `authoritativeTimeValue` before any SQL, then supplies the
original branded `nativeT` as `at`. Access extracts the exact timestamp text itself, preserving microseconds;
neither port accepts a string, Date or forged time capability or opens a connection or transaction. The native tests
continue resolving the exact reader signature above after legal setup, without a stub or direct Access SQL
substitute for the production port.

Community owner evidence comes from the current `semantic.context.owner` resource-role grant for the queried
account at native T, through existing Access evidence semantics, not historical `resource_initialization.creator_id`
or an accept/adopt action grant. Global has active state and null owner. Author evidence itself grants no role:
lifecycle commands must still perform current Access authorization. Context lifecycle extends the existing
`semantic.context.owner` role with the two actions above. The Context command implementation owns that catalogue
edit and the sole frozen Context owner expectation update; all moderator and other role assertions remain unchanged.
This reader uses existing native records without new creation hooks, a lifecycle table or a migration.
The later owned-command slice adds a keyed mutable lifecycle overlay and extends this same reader for real
deleted/purged/held state. Do not create a second reader or a parallel permission or provenance engine.

`lifecycle-state.test.ts` owns three separately named native tests exercising proposal authors versus adopter/stranger and wrong subject,
compact contribution identity, and Context owner evidence after real role revocation. They require no missing
HTTP DELETE/restore/retention route and can pass independently when this first slice lands. `growth-lifecycle-state.test.ts` owns the separate locator
growth test, which captures only this reader after native setup across 64/512/4096 unrelated proposal history.
Later route tests prove actual transitions; fresh-state tests alone do not certify those transitions.

Structural input is closed: only the three input keys and the exact target variant keys are accepted.
Missing/extra keys (including symbols), arrays, unknown kinds and IDs that are not lowercase canonical routed
UUIDs throw `TypeError("Invalid semantic lifecycle read input")` before IO. Unminted times throw the command
port's `TypeError("Authoritative time is not from a live command attempt")` before IO, even for a route mismatch.
A structurally valid candidate whose route differs from its subject returns null after time validation without
SQL. Same-route unknown or wrong-subject candidates and unknown Contexts return null from exact keyed reads.
No visibility, source fence, redirect or body lookup suppresses this trusted identity evidence.

Proposal attribution uses its candidate revision's transaction. Virtual and expanded compact attribution uses
only the original assertion fact, never a later retraction or expansion transaction. The exact indexed assertion
probe reads at most two rows: more than one assertion is ambiguous evidence and produces null owner; a persisted
compact identity remains known even if its author fact is missing. Only an exact account principal matching the
queried account establishes owner evidence; provider/null provenance neither establishes nor negates it.

## Independent lifecycle command authority

Both fresh commands and receipt replays authorize with real Access at the genuine command T before reading a
receipt. JWT scope, creation metadata and attribution are insufficient. A stranger with scope and no current
role gets 403. Revoking the actual author or Context owner role denies fresh delete/restore and their replays.
Transferring the existing Context owner role permits the current owner to restore within the original window;
creator equality never substitutes for authority. Global DELETE is 403 even with its context:create parent grant.
The Context implementation adds only context:delete and context:restore to semantic.context.owner; it introduces
no creator-only role and leaves semantic.context.moderator unchanged.

Contribution authority is one resource per WRITE REVISION, using
`derivedId(REVISION_NS, subject + '\n' + originalRevision, route)` and the `semantic.revision.author` template
with statement:delete and statement:restore. It grants no candidate/fact ownership and no private whole-Subject
ownership. The original compact assertion's revision remains its anchor after another editor expands its slot;
the expansion editor receives no role on that original anchor. Candidate IDs and the read-only candidate locator
remain unchanged. The command anchor in the route table above is deliberately the revision, not the locator.
Delete checks that revision anchor. Restore checks it AND current statement:propose on Global, so losing proposal
authority prevents republishing while removal remains possible. There is no Access hierarchy or implicit Subject denial.

Native subject creation declares subject plus revision 1 (two manifest entries); proposal declares only its exact
next revision (one entry). Keep MAX_CREATION_RESOURCES at 16. Pre-read the actual indexed latest revision,
declare the exact expected next one before entering the command, and recheck in the body. Concurrent stale
revision retries re-run the whole command within the original deadline. The revision row must be newly recorded
THIS transaction and its actual editorial.write_basis creator must be the same account actor. Use existing
parentCreationAuthorization, the bounded creation manifest and initializeResourceGrants; no Access SQL writer,
row premint, fake creator, candidate/fact grant or backfill. Unsupported/provider principals receive no author
role; old ungranted rows stay ungranted. Core Global anchoring remains unchanged: subject:create creates and
statement:propose proposes.

The native producer additionally depends on compatible custody binding. Accounts provides
`creationDeclares(tx, resource)` as the declaration proof; CommandAuthorization.target is not custody evidence.
Content imported/cover installation accepts the real Global action plus the same-partition binding. Authored
installation on the subject route accepts `input.anchor?: UUID`, requires creationDeclares and stores that anchor.
Only after these Content changes may the producer retire authored.ts/bulk.ts authorization-resource overwrites.
The compatible custody ports are implemented in `access/parent-creation.ts`, `content/authored-fields.ts`,
`content/imported-fields.ts` and `content/cover-reference.ts`. Their presence does not initialize Semantic
revision grants: the native producer must still declare and initialize the exact resources described above.

[Contribution deletion and restore](../contribution-lifecycle.ts) compare the selected slot through
`recordSubjectPageDiff` in [the native writer](../subject-page-publication-native.ts). The
[publication store](../subject-page-publication-store.ts) owns `recordSubjectPageTransition`.
Preserve the original command time through [publication](../subject-pages-slices.md#shared-internal-contract).
A worker timestamp cannot date a public component change.

Context deletion withholds its settings/defaults point, active extension and every Context-sensitive subject,
candidate, relation and link read, including already warmed extension/composed-release caches. Authorized points
return 404, never a current-release fallback. Extension publish and activation also return 404 while deleted.
Restoration preserves the same Context identity, snapshotted defaults, extension head and prior editorial decisions;
current adoption, subject visibility and candidate moderation remain authoritative. At exactly thirty days restore
returns 409 and all those reads/writes remain withheld. Context availability is checked at the current point;
commands never enumerate dependent subjects or run a relay to hide overlays.

The new compact limit fixture uses one label, one URL statement and 510 aliases across sixteen legal language
slots: 512 native compact facts without exceeding the existing 32 selections per slot or 32 aliases per language.
Its native create must initialize exactly two resources and only one author role. Evidence queries inspect the
real initialization/grant rows; they never install author grants. The two lifecycle growth files use native legal
64/512/4096 history and unrelated-population fixtures, one warmup and one repetition, shared rows/statements/blocks
capture, constant row/statement and logarithmic block bounds. Context population grows other independent
Contexts; history grows unrelated proposals on the same subject. Captures include raw lifecycle commands and
current authorized read/disclosure checks without an affected-subject scan.
