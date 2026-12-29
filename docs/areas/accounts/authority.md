# Verify permissions and public identity

[Accounts acceptance](../accounts.capabilities.md) · [Access rules](../../capabilities/accounts/access.md) ·
[Account journeys](walk-evidence.md)

Start with one operation that succeeds. Keep the same resource, action and bearer while withdrawing
one source of authority. Compare the next read, advertised action and attempted write. Keep the
[authentication controls](../accounts.capabilities.md#authentication) in every fixture.

## Permission formula

Exercise the [permission outcomes](../../../specs/permission-outcomes.test.ts) with a human, automated
actor, organization, delegate and principal, anonymous visitor, suspended account and revoked caller.
Use real Auth consent, grants and ban fixtures. Compare each product request against isolated worker
composition on the same native authority.

- Require an actor grant, consented client scope and a principal grant for the same action and
  resource. Remove each independently. Without a principal, the actor's grant and consent suffice.
  Recheck the anonymous floor and active explicit denials. A suspended or deleted actor fails closed.
- Use the same formula for a catalogue, curated Collection, Everything without state, own state,
  mounted Zone and TypeList. Check [Collection advice](#advertised-actions) separately.
- Include actual publication roles, strict sale restoration under the appropriate grant, ordinary
  grant and revoke, Realm join and leave, current bans, session revocation and native membership
  receipts. The Commerce customer journey requires its own evidence.

```sh
bun run --cwd services/kernel check test/access/permission-outcome.test.ts \
  test/access/current-authority-permission.test.ts
```

## Platform gates

Use the [Kernel exposure catalogue](../../../services/kernel/src/access/gates/README.md)
and [gate outcomes](../../../specs/platform-gates-outcomes.test.ts). A gate decides whether the
operation is available across all six surfaces. The resource owner still controls list membership.

1. Omit or invalidate `x-exposure`. Kernel construction must refuse the route. On a valid closed
   operation an anonymous and an ordinary caller both get HTTP 403 `platform_closed`.
2. Grant `gate:<group>` on Global Context. Compare the direct and delegated recipients with a caller
   holding `gate:any`. This covers ordinary closed groups. For a grant-only product, require
   the exact direct account grant. Revoke it and check discovery and actual access again.
3. Open a group through the exposure catalogue without changing code. Close it and verify refusal.
   Keep the operator review bound to the session and immutable across retry. Withheld advice must
   disable mutation. Use a scoped grantor for the Global grant screen. For the
   [Realm pilot](../content/classification.md#pilot-public-feedback-in-one-realm), follow
   Account Home to Platform administration. Verify each direct grant changes independently.
4. Review the prepared Context owner, authoritative time and mounted delegation advice. Check fixed
   Global approval metadata, source refusal mapping, opaque source custody, rollback, HTTP replay
   and grant readback. Use Community's eligibility decision during live authorization.

[Native claim composition](../../../services/kernel/test/access/realm-claim.test.ts) and
[operator navigation fixtures](../../../apps/web/tests/platform-exposure.test.ts) cover different
boundaries. Mount a seeded persona, cycle exposure and inspect the resulting actions on desktop
and phone before reporting integrated behavior.

```sh
bun run --cwd services/kernel check test/access/gates/platform-gates-outcome.test.ts \
  test/access/realm-claim.test.ts
```

## Advertised actions

[Viewer actions](../../capabilities/catalogue/viewer-actions.md) · [Collection cases](../../../specs/viewer-actions-outcomes.test.ts)
· [Subject and TypeList cases](../../../specs/viewer-actions-surfaces-outcomes.test.ts)

- Give a delegated editor the curator's rights. Compare Collection detail and list rows. Remove
  the grant and use the same bearer. The next read must offer no edit and the edit must fail.
- Independently remove the principal's action, suspend the principal, revoke the assignment, revoke
  actor authority and withdraw consent. Check the anonymous and suspended cases too.
- Return an empty list for a visible resource without allowed actions. If a required dependency
  fails, return 503 without partial positives.
- Test Subject actions and configured TypeList rows as Subject, grant and history counts grow
  independently. Everything, private state and Zone membership are outside this resource advice
  matrix. Realm participation uses its own authority.

```sh
bun run --cwd services/kernel check test/access/viewer-actions-outcomes.test.ts \
  test/access/viewer-actions-surfaces-outcomes.test.ts test/access/growth-viewer-actions-surfaces.test.ts
```

## Agent identity

- Start an original book as a new user. Keep the default identity, then create a pen name and
  choose it again in another draft. Compare the signed-out opening, chapter, Library continuation
  and download. Only an explicitly published management link can lead from the name to the account.
- Claim an existing author and represent a director using the same account. Approve each exact
  request from another account. Only the author belongs in the byline picker. Revoke the author
  and try to republish an older draft. Keep prior published credits, the director and the
  primary account verification intact. See [claim coverage](../../../services/kernel/test/access/agent-verification.test.ts)
  and [reading coverage](../../../services/kernel/test/content/manuscript-journey-readers.test.ts).
- Submit from two enabled groups as one Telegram sender before signing in. Link the sender,
  confirm one post and disconnect. Check that the other post still belongs to the bot, the
  accepted post keeps its ID and an ordinary relay is absent. See
  [contribution coverage](../../../services/kernel/test/content/external-contribution.test.ts).

Follow [one public identity](../../capabilities/accounts/identity.md) as an anonymous reader, the operator and an
outsider. Use real account-agent identities and verified Subjects. Check
[agent profiles](../../../specs/agent-profile-outcomes.test.ts) and
[account lifecycle](../../../specs/account-lifecycle-outcomes.test.ts).

- Render the correct kind for a person, organization and software agent. Require operator attribution
  for software. Keep private fields hidden. Operator editing requires `account:manage`. Compare live,
  hidden and private agents and the controls for public Collections and Posts.
- A verified Person address resolves to the active account's handle. Suspension restores the Subject
  page. Check the Kernel address response on catalogue and routed pages, then observe the website's
  redirect and final page separately. A Subject survivor and a handle are different destinations.
- For a reviewed Person, Web and Semantic poll only an admitted HTTP 202 Location. Use the client
  `identityOperationLocation`, `identityOperationId` and `operationAt` contract. Keep the original
  identity source and reversal declarations on the same reader and settlement implementations.

### Publication and fixture isolation

Register humans through the lifecycle commands. Run the executor as a child with its own identity.
The parent registers queues on a dedicated WorkClient without `composeWork` or `setConfig`, keeping
the system-database lease and DBOS pool separate. Serialize cases waiting for publication and
bootstrap cases sharing one Global installation. Organizations and operated actors retain their
explicit starting rows.

After approval, join the original SDK workflow on the live identity executor. Enqueue only when
the effect has yet to admit the job. Never duplicate a pending record, association, merge or page
write alongside it. Each successful stage publishes the original job. Require an independent read
after completion. Include account-source mapping, eight original-source axes, same-pool Search
consumption, original-home and reversal costs and the distinct Work modules.

```sh
bun run --cwd services/kernel check test/access/account-lifecycle-outcome.test.ts \
  test/access/account-canonical-targets.test.ts test/presentation/agent-page-address.test.ts \
  test/access/account-agent-effect.test.ts test/access/agent-profile-outcomes.test.ts \
  test/access/agent-identity-recovery-retention.test.ts test/access/account-identity-source-work.test.ts
bun run --cwd services/kernel check test/access/shared-history-context.test.ts \
  test/access/shared-history-context-prepaid.test.ts test/access/shared-history-context-prepaid-foreign.test.ts \
  test/access/shared-history-context-prepaid-command.test.ts test/access/shared-history-context-delivery.test.ts \
  test/access/bootstrap-governance.test.ts test/access/bootstrap-governance-contract.test.ts \
  test/access/bootstrap-governance-diagnostics.test.ts
```

## Self profile

Exercise one HTTP PATCH, read the owner's state and inspect the public handle independently. Use
an unrelated reader, anonymous visitor, unscoped caller, revoked caller, automated operator and
delegated editor. Keep verification and preference changes on their own commands.

- People and organizations start with all public views enabled. Disable and restore each independently.
  Reject invalid view patches and cross-account edits. Set and clear links, omit unchanged fields
  and send null to clear. Invalid links and boundary violations leave the original state intact.
- Require current operator authority and consent, organization-only `speakersListed` and ownership
  of the completed avatar. Check display-name events, stable replay, OpenAPI, the generated client
  and bounded growth.
- Bind the delegated viewer to the selected target and encode exact retry keys. Keep a received
  acknowledgement visible after failed readback and retain bytes after uncertain avatar completion.
  A matching GET cannot acknowledge an uncertain write. Check which input failed, rejected-storage
  cleanup and bounded streaming.

```sh
bun run --cwd services/kernel check test/access/account-public-views.test.ts \
  test/access/account-profile-read.test.ts test/access/account-profile-http.test.ts \
  test/access/agent-profile-outcomes.test.ts
bun apps/web/scripts/focused.ts --private-network -- bun test tests/accounts-profile-editor.test.ts \
  tests/managed-profile-confirmation-presentation.test.tsx tests/upload-stream-lifetime.test.ts \
  tests/editable-profile-source.test.ts tests/upload-memory.test.ts
```

## Follow owner counts

Use the [follow outcomes](../../../specs/follow-counts-outcomes.test.ts) for eligible Subjects, account
agents, Realms and curated Collections. Use native fixtures for the target, its owner and explicit
edges. An edge grants no management authority.

- Only the follower reads their outgoing count. Bind signed continuation to the authenticated
  follower. Incoming counts require the existing target-management authority at both checks.
  Resolve the actual person, software operator or organization owner before management.
- Check a Realm manager's installed role, a revoked Collection manager, an unowned Subject and a
  hidden agent. Reject guesses about ownership. Conceal counts from strangers, anonymous, suspended,
  unscoped and closed-gate callers. Never use counts for listing, ordering or filtering.
- Follow, unfollow, replay the receipt and duplicate projection effects. Keep one source edge.
  An explicit unfollow wins over later implied follows until a new explicit follow. A delayed
  positive cannot overturn a newer negative, including on its first reverse application. Suspending
  and restoring an account must respect that choice.

```sh
bun run --cwd services/kernel check test/library/follow-counts-outcomes.test.ts
```

## Membership and ban protection

Use [membership policy](../../capabilities/accounts/memberships.md#realms-and-spaces-boundary) for public self-join,
direct manager admission, self-leave and ordinary resource roles. A follow or management role alone
grants no membership. A denied action alone cannot establish a ban.

1. Exercise [manager removal](../../../services/kernel/test/community/member-page.test.ts) against the
   exact reviewed roster and membership episode. Require a replayable receipt. Recheck authority and
   protection for direct owners and moderators. Removal preserves direct roles and a separate follow,
   creates no ban and permits ordinary rejoining.
2. In a protected Realm, settle membership without an independent read grant. Pause the real worker,
   commit the ban and verify the membership row is still present. Hide ordinary Realm, discussion,
   thread, Post, publication and list reads, including discovery. Deny participation, self-join and
   manager admission without writing anything. Keep the control for unrelated reads.
3. Resume bounded cleanup. Verify removal of membership and its implied follow in storage. Unban
   alone restores neither state nor protected access. Explicit readmission restores membership,
   follow and reads under the current rules.
4. Independently check direct, organization and delegated read grants, public visibility,
   unban restoration, suspended and revoked callers, concealed ban state and ordinary
   `not_found` or `forbidden` refusals. A ban overrides independent protected read grants.
5. Mount membership and ban controls with their own native advice. Preserve the reviewed intent
   on an uncertain result. Record persisted readback and phone and desktop behavior separately.

[Ban precedence](../../../specs/ban-precedence-outcomes.test.ts) and
[HTTP before cleanup](../../../services/kernel/test/community/ban-protected-http.test.ts) require
different fixture states.

```sh
bun run --cwd services/kernel check test/access/ban-precedence-outcomes.test.ts \
  test/access/viewer-actions-outcomes.test.ts test/community/ban-protected-http.test.ts \
  test/community/member-page.test.ts
```
