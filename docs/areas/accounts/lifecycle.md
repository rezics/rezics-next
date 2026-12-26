# Verify preference changes and account erasure

[Accounts acceptance](../accounts.capabilities.md) · [Notification policy](../../accounts/preferences.md) ·
[Deletion policy](../../deletion.md#account-erasure)

Use the actual recipient or deleting owner, another account with related data, an anonymous reader
and a credential that was valid before access changed. A saved preference proves only the stored
choice. A refused sign-in proves only the loss of that credential.

## Notification preferences

1. Read every optional kind. Each starts enabled, with no default persisted. Turn one off through
   the native PATCH, reopen with GET and check `notificationAllowed`. A different account can
   neither read nor set the preferences.
2. Produce real reply, mention and moderation events. Check the sender, recipient, stranger and a
   revoked or suspended participant. Turn off a kind, remove the recipient's source access or delete
   the recipient **between commit and delivery**. In each case there must be no delivery. Replay
   an eligible event and verify that no second notice appears.
3. Interrupt a Settings change. Offer original-command retry only while the outcome is uncertain
   and no matching receipt exists. A matching payload alone cannot establish success. With a
   receipt, never offer the original retry.
4. Verify the current Inbox destination and reopen Settings on phone and desktop. The
   [Web acceptance cases](../web.capabilities.md#community-and-content-surfaces) cover these
   separately from native delivery.

The [Content outcomes](../../../specs/content-notification-outcomes.test.ts) use the native
[notification driver](../../../services/kernel/test/content/notification-outcomes.test.ts).
It binds `CONTENT_NOTIFICATION_DRIVER` and exercises Kernel HTTP, committed source events,
production Content relays, Access and DBOS effects. Keep the suite's 180-second provisioning budget.
Some setup helpers write membership or active account state directly. They establish the state used
by the effect. Test membership transitions and terminal deletion in their own journeys.

```sh
bun run --cwd services/kernel check test/access/preferences.test.ts test/access/preferences-erasure.test.ts \
  test/access/notification-preference-page.test.ts test/access/notification-preferences.test.ts
bun run --cwd services/kernel check test/content/notification-outcomes.test.ts \
  test/content/notice-finalization.test.ts test/content/publication-driver.test.ts \
  test/content/account-erasure-notices.test.ts
```

### Establish a source the recipient can read

Use [native discussion setup](../../../services/kernel/test/content/support/native-board-host.ts) and
[notification fixtures](../../../services/kernel/test/content/support/notification-fixtures.ts).
Bootstrap supplies the governance role and `organization:create`. Actors creating Realms and
Subjects need ordinary `realm:create` and `subject:create` grants on Global Context. Reuse the
operator's existing receipts. Add the Realm owner's grants before moving the fixture clock.
Staff applying erasure and reply-notice fixtures need the corresponding ordinary authority.

- Send `POST /v1/grants` through the grantor client. Bind identical intents to the same
  `accounts.grant:<route>:<resource>:<account>:<action>` receipt key. A second insert can produce
  403 instead of replay. Use current public and protected Realms in order to avoid saturating
  one partition. Check both page and point preparation for the Global `semantic.context` parent.
- `thread:read` and `post:read` do not reach from Global. Use the fixture's explicit governance
  support where the Content role lacks `access:grant`. Request ordinary Global creation grants
  separately.
- Use the public History contract and application entries. The Semantic record source registers
  its own History set and seal guard. Declare it once and emit the outbox event. Run erasure
  notice effects on `post.published`.
- Install native History in the isolated effect host. Bind `KERNEL_RECEIPT_KEYS` from
  `workerTestEnv` on its actual pool before enqueue. Bind the same ring on the erasure work pool.
  Parent-process preloads and pool bindings cannot configure a separate child.

### Limits of earlier evidence

At `eddee3c801`, the preference erasure, general preference and notification page cases passed
4, 12 and 3 checks respectively. Ten notification preference cases passed. A client declaration
case stopped in Library typing. The 10 delivery cases stopped at the former Space creation route.
Notice finalization and the publication driver were also blocked, one of three erasure notice
cases passed, and Kernel typing reported 11 errors in nine files. On the revised fixture
`d1e939d9a4`, transport failures and a container timeout ended four attempts before a native result.
These observations cannot qualify the current Realm fixture or a mounted Settings visit.

## Terminal erasure

Exercise the [eight terminal outcomes](../../../specs/terminal-erasure-outcomes.test.ts) through
[their native binding](../../../services/kernel/test/access/terminal-erasure-outcomes.test.ts).
Use the `privacy` and `lifecycle/commerce` fixtures. Each participating owner provides its real
records. Keep deterministic retention values local to the fixture and follow the production
owner for legal retention. Check HTTP disclosure **and** stored payload removal.

1. Require fresh authentication and typed confirmation. Hold the erasure worker. At confirmation,
   the old bearer loses every private, unlisted and export read. Other readers cannot see the
   owner's protected data even while rows await cleanup.
2. Resume workers. Recheck as anonymous, an affected user and the old bearer. No profile, entry,
   label, session, log, follow, count, private or unlisted Collection, offer, ordinarily accessible
   order, entitlement, prepared export or Zone source may remain. Include personal sources behind
   Everything, catalogue readers and stores queried through a TypeList.
3. An eligible public Post and selected public Collection generation survive with **Deleted account**
   attribution and no account link. A live identity retains its kind. Only an authoritative, ID-free
   deletion label proves erasure. A pending, missing or unavailable identity, including during
   partial enrichment, cannot establish deletion.
4. Minimize copies in receipts, outbox events, provenance, Search documents and import records.
5. Keep only the permitted restricted financial subset and deny ordinary routes to it.
   [Commerce](../../../services/kernel/src/commerce/erasure-participant.md#remaining-producer-blockers-and-retained-records)
   owns physical expiry purge and the subsequent Access result.
6. Try ordinary restore, a replayed import and a late webhook. None can restore data or benefits.
7. The account ID is never reused. The old handle no longer resolves.
8. The other user's data survives. For a reply verify the revision, SHA, licence, references and
   body remain unchanged apart from de-identified attribution.

For [content erasure operations](../../../specs/erasure-operation-outcomes.test.ts), verify targeted
history and copies are purged without touching unrelated authors. Suspend during an erasure
operation and reinstate. That operation must remain stopped.

```sh
bun run --cwd services/kernel check test/access/terminal-erasure-readiness.test.ts
bun run --cwd services/kernel check test/content/erasure-operation-outcomes.test.ts \
  test/access/account-lifecycle-outcome.test.ts test/access/terminal-erasure-outcomes.test.ts
```

### Confirmation and worker behavior

- Send the current handle after NFC normalization and case folding. A localized phrase belongs
  to the page only. Carry the reviewed handle into execution and omit the field for a handleless
  account. In the Auth page flow, allow one retry after the first HTTP 503 `unavailable`. Malformed
  output, timeout and proven refusal, including 403 `platform_closed` with `not_applied`, do not
  authorize automatic retry. Keep uncertain operations bound to the original attempt.
- For an incomplete registration behind a deletion fence, `startAccountErasure` can proceed
  without Auth expiry markers. Schedule consumers from the list returned by `NATIVE_ERASURE_GROUPS()`.
  Include the pending-registration producer and two Zone grant drains. Cover empty resource grants
  with an owner role and interrupted pages with a barrier other than one and independent persisted
  readback.
- Bind live-copy sealing and minimization to actual Work and History pools. Refuse activation
  without native lineage reconciliation. Test reversal with default Work modules and the identity
  executor in a child. Author-erasure HTTP fixtures use their 30-second request deadline for
  History-backed Realm creation. Keep the production deadline unchanged.
- Require Content attribution and Library attribution, real authored-field and erasure receipt keys,
  isolated Auth growth and agent-verification reversal template setup. Record their results
  separately from the eight-scenario graph and mounted reader evidence.

### Prepare the graph

Follow the [fixture](../../../services/kernel/test/access/support/terminal-erasure-fixture.ts),
[readiness assertions](../../../services/kernel/test/access/terminal-erasure-readiness.test.ts) and
[driver](../../../services/kernel/test/access/terminal-erasure-outcomes-driver.ts). A failed prerequisite
describes the reached phase only. Availability failure cannot prove an authorization refusal.

1. **Activation.** Start the owned native worker and complete the deleting owner's account-agent
   effect before the other user follows that agent. The relay checkpoint proves enqueue only.
   Require the real Subject and follow within the 45-second drain budget. Deriving the ID is
   insufficient.
2. **Collection.** Reserve any additional real account during live registration. Sign in with
   its own password and ID. Reuse existing `subject:create` authority, add the missing
   `offer:create` grant and then constrain the one-connection owner path. Bind the real Library
   domain to its own Access instance and restore process bindings on close.
3. **Source preparation.** On the isolated pool, bind the native Work and History client and
   canonical Source context. Advance the actual worker after a saved rule, after private facts
   change and before publication or replay. Missing context leaves the Source unready. Use
   `source.kind`, a labelled member, routed labels and native UUID assignments. Require explicit
   empty capture, selected-member publication, exact replay and refusals with the initial response
   body available for diagnosis. Follow [generation replacement](../../../services/kernel/src/library/README.md#working-source-generation-replacement).
4. **Authority.** Owner-presence rules read Entry, progress session and holding populations.
   Include `library_entry:list`, `progress_session:list` and `copy:list` with the read scopes.
   The reduced credential must omit `library_entry:read`.
5. **Editions.** Use one publisher per seller. Keep the actor identical through authorship,
   publication and offer capture. Delegate `subject:create` and `realm:create` on Global to
   each publisher. Keep `offer:create` on the platform resource and use Content's current consent
   reader. Provision only the staff authority required for the shared setup. Publish both Editions
   and inspect [Content metadata](../../../services/kernel/src/content/README.md#fixed-authored-paid-editions)
   with the worker running after activation and selected publication.
6. **Order.** As buyer, read the other seller's offer and use that exact revision. Offer creation
   supplies no revision. Check 404 before the offer-specific `order:create` grant, then 201,
   exactly one loopback Stripe Checkout, order readback and persisted buyer, seller and revision.
   Keep both sellers and the native order for erasure. Close the adapter with the fixture.
   [Commerce admission](../../../services/kernel/src/commerce/README.md#native-order-admission-copy-and-recovery)
   owns the order and recovery path.

### Preserve the worker boundary

A finite Source preparation step and a native worker can touch the same scope through
`library.canonicalSource` and `semantic.identityScopes.repair`. The `account_agent` effect
also creates Subjects through the same single-attempt Semantic command. Record the earliest
boundary, actor, Subject type and active steps before holding the gate. A concurrent effect
alone does not establish database contention.

Drain active steps, perform one foreground operation and restore the caller's gate in `finally`,
including refusal. Cover open and caller-held gates for the member Book, pending member, unrelated
Book, discussion Concept and both Edition vocabularies. Check restoration after invalid admission.
Preserve single-attempt semantics, deadlines, grants and Source fences. Never substitute seeded
membership rows for completed preparation.

Finite Collection setup owns its executor. Start the isolated worker on demand before an import
deadline or a member-page request. Ordinary import fixtures keep eager startup. Mount the same
Work client on Kernel and close it before the database. This setup supplies no independent
evidence of the erasure barrier.
