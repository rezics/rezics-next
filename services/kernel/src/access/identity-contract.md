# Resolve public identities and profile links

Use [public identity](public-identity.ts) to distinguish a private, absent or pending record from a known
deletion. For directory indexing, follow the [Search source](account-discovery-contract.md).

## Handles

New claims and renames case-fold to lowercase, then match
`^[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]$`: 3–64 ASCII letters, digits, underscores or hyphens,
with a letter or digit at both ends. Whitespace is refused, never trimmed.
[`handle-policy.ts`](handle-policy.ts) defines claim and lookup validation separately. Lookups keep
`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`, so existing short or punctuation-ending handles
keep resolving to their owners. A rename's expected old handle uses lookup validation.

The version-controlled reserved registry in `handle-policy.ts` contains:

- `platform`: rezics, official, system, root, api, www, mail.
- `role`: admin, administrator, support, help, staff, team, moderator, mod, security, abuse, legal, privacy.
- `mention`: everyone, here, anonymous, deleted, null, undefined.

An addition needs a reason (`platform`, `role` or `mention`) and a reviewed change.
The one reservation command checks the case-folded name for every account kind and
workflow, with the same typed refusal as an occupied name. There is no public bypass flag.
An authenticated account with `account:assign_reserved_handle` on the Global Context
may use the ordinary workflow to reserve a name for itself or an account it currently
manages (`account:manage`). Authority and token scopes are checked on every command
attempt and receipt replay. The reservation and publication receipts record
`reservedHandleException: true` when this exception is used; their handle events carry
the same optional audit fact. Auth supplies the verified
workflow context only for protected operations; public sign-up cannot use the exception.

The registry check is an in-memory set lookup with fewer than 64 entries: constant
work and no additional relation or growth check. Existing claim storage bounds remain unchanged.

Identity test fixtures claim named handles only through the registration commands
([`test/support/identity-registration.ts`](../../test/support/identity-registration.ts)); raw account or claim rows emit no discovery events and stand only for
negative states, operated automated accounts and organizations.

## Public identity read

`GET /v1/accounts/{accountId}/profile` (`account.read_editable_profile`) returns the private editable
`{ profile, editing }` source by full account key, including handleless accounts. It requires `updateAccount`'s native
authority: `account:update` on an ordinary account, or `account:manage` on an operated actor's current operator.
Preparation releases foreign evidence before checkout; the operator check is separately released and the subject
snapshot confirms the exact binding. Current viewer, scope, principal, state and fences still apply. Unknown,
inactive, fenced and denied subjects return no profile (403); authentication failures retain 401. Normal platform
admission precedes the handler. This GET has no write-rate declaration or command receipt. Responses use
`private, no-store`. The closed `profile` contains `id`, `kind`, nullable current `handle`, `displayName`, `bio`, `links`,
Content's current `AvatarSummary` (or null), four `publicViews` flags and organization-only `speakersListed`.
Missing/malformed visibility values fail closed to false; no proof or stored avatar URL is returned. Former handles
are never read keys. Public identity and discovery projections are independent.

`editing` is a closed observation for this mounted viewer and target: `viewer.accountId`, `target.{accountId,kind}`
and field advice for `displayName`, `biography`, avatar reference, `links`, `publicViews` and organization-only
`speakersListed`. Limits are the command's UTF-16 text budget (4096), five links, 64-code-point labels and 2048-code-point
HTTPS URLs. The handle is omitted because it is immutable here. A successful GET still requires `account:update`;
advice is not a readable-but-noneditable grant, a second authorization engine or a durable capability.
Command-time checks remain mandatory. Avatar advice admits changing the stored reference; media upload stays with Content.

Fixed owned work, excluding reused Access preparation/formula: one pool checkout, begin/commit and reserved rollback
controls, one `account-profile` full-key statement, at most one bounded Content avatar-summary composition, and
closed serialization of `{profile,editing}`. Include failure rollback; no runtime-price dispatch is required. Unrelated account
populations do not change this bound.

- [Editable profile](account-edit-profile-read.sql) reads one `account_pkey(route, account_id)` candidate, one
  seek plus the statement point. Output is UUIDs, kind, nullable handle (64), display name and biography (4096),
  five closed links, avatar UUID, four view flags, organization speakers flag and operator UUID. Missing rows
  retain the candidate charge. No stored avatar URL is projected.

## Edit a profile

`PATCH /v1/accounts/{accountId}` (`account.update`, action `account:update`) updates the public profile through
`updateAccount`. It accepts a nonempty partial patch of `displayName`, `biography`, `avatar`, `links`, `publicViews`
and organization-only `speakersListed`, preserves omitted values, clears nullable fields with null, merges view flags,
requires the account's own available avatar media and existing account or operator management authority, and uses the
ordinary account-command idempotency and problem responses; unknown fields and malformed values answer 400
`invalid_request`.
Automated profiles authorize the operator through the internal `account:manage` declaration. Mounting this route
does not add that scope to the mounted catalogue: the client's Auth composition must explicitly include it, and
the operator's session must consent to it.

## Read a batch of public identities

`GET /v1/accounts` accepts exactly one of `ids` (1–100 comma-separated account UUIDs, deduplicated in first-request
order), `handle` (one handle, normalized to lowercase using the lookup rules), or `agent` (one catalogue subject UUID).
Each form returns
`{ accounts: [...], next: null }`. The web builds an account's public page at `/@handle`, outside Realms and Zones.
The `handle` and `agent` forms hide deleted accounts exactly like unknown handles or subjects, returning the same
empty account list. The `ids` form retains deleted identities for attribution.

For a verified identity, the `agent` form resolves one `access.agent_page` pointer in the subject's route, then reads the named account by its
own `(route, account_id)` key. The account row remains authoritative: the read returns an empty account list unless
it is present, active, marked verified and still names the requested subject. Approval writes this pointer in its own
receipt-bound workflow step after Semantic's merge and before the account is marked verified. An exact replay confirms
the existing pointer; a subject already pointing at another account fails with a typed workflow problem. The page table
is backfilled from accounts already verified when the migration runs. Reversal owns pointer removal.

An active, unfenced account's unverified native agent resolves by handle and by its exact Subject ID.
The visible Subject and current native account link establish the association. A missing display label returns an empty
label, and the native account fence suppresses the association immediately.

- Returns per live visible account: `id`, `kind` (`actor` or `organization`), `handle`, `displayName`, `state`
  (`active`), `automated` and `operatorId`. An operated account has `automated: true`. Platform
  names the operator. The restricted [Main projection](accounts-contract.md#account-graph-agents) carries
  only the flag and returns a null operator ID. Other live accounts have `automated: false` with `operatorId: null`. A deleted identity's contract is exactly
  `{ id, kind, state: 'deleted' }` for both actors and organizations, without profile fields or an automation label.
  Deleted rows return before Subject, avatar or operator hydration. Pending accounts are absent and no private
  field is selected.
- Touches: one statement ([`public-identity-page.sql`](public-identity-page.sql)); at most 100 `account_pkey(route, account_id)` probes on `access.account`.
- Bound: the sum of at most k independently indexed `account_pkey` probes, O(k log N) for k <= 100 requested ids and N accounts, with discrete index-depth transitions; constant statements; rows at most k.
- Growth check: [`growth-public-identity-read.test.ts`](../../test/access/growth-public-identity-read.test.ts) with `checkGrowth` at [1, 8, 64], growing unrelated accounts with
  the 100 requested ids fixed (seed thousands of accounts before scale 1 and analyze); constant rows and statements,
  logarithmic buffers.

## Followed account attribution

`readFollowAgentAttributions` accepts at most 100 terminal Subject IDs admitted by Library. It checks the
Semantic backlink and deterministic account agent ID. A verified catalogue Subject also requires the exact
verification receipt on both the agent page and the account. Only an active, unfenced account supplies the
current ID, kind, display name and available handle. Missing, suspended, fenced or deleted bindings supply no live attribution.

The read groups graph probes by partition and account probes by route. Each input needs at most one link,
one verification page and one keyed account read under the caller's deadline. Library owns the
[private follow selector and FULL disclosure](../library/cost-follows.md#follow-page).

## Bounded public identity/avatar observation

The internal observation reader preserves request order and emits one result per admitted duplicate while
deduplicating native seeks; `GET /v1/accounts?ids=...` remains first-request stable-unique.

`readPublicIdentityObservations(client: Queryable, accountIds: readonly string[])` accepts 1–100 canonical routable
account UUIDs. It validates the full input before SQL, derives each route from the UUID, and performs one bounded
full-key batch per requested route. Results follow input order, including repeated results for duplicate IDs; missing
and pending accounts are absent. Deleted accounts return only `{ id, kind, state: 'deleted' }`, matching the safe
tombstone from the thin reader.

Each live result retains the installed thin `PublicIdentityFields` (`id`, kind, handle, display name, public active
state, automation and operator ID), plus `avatarMediaId`, `nativeState` and `authnFenced`. The latter two are local
currentness facts: they detect suspended or newly fenced rows even when the thin public identity and absent avatar
would otherwise compare equal. Deleted observations contain no additional lifecycle or media fields. The SQL reads
the native `avatar` reference only when `state = 'active' AND NOT authn_fenced`, matching
[`account-public-read.sql`](account-public-read.sql); it never selects `avatar_url`, biography, links, Subject rows or media summaries.

Content composes this source in two observations: batch-read the selected actor IDs; admit only their non-null native
media references with `readAvatarSummaries`; then batch-read those same IDs again. Compare the complete returned
observation for each ID, including all public identity fields, `avatarMediaId`, `nativeState` and `authnFenced`; an
ID-only comparison is insufficient. Keep an actor only when that complete observation is unchanged. A missing second
row or deleted tombstone drops the prior actor. A changed identity, lifecycle, fence or avatar reference also drops
it. Media summaries are independently admitted and may be retained, but cannot be attached to a changed actor. A
concealed, missing or unavailable summary stays unavailable; raw `avatarUrl` is never a fallback. An unavailable or
deadline-failed second read fails closed instead of reusing the first observation. These separate owner reads do not
claim cross-owner atomicity or create a stored protocol. Comparing the selected local facts needs no migration,
account epoch or persisted observation.

The caller supplies the `Queryable` and owns connection and deadline lifetime; the source opens no pool and retries
no query. For N requested IDs (N ≤ 100), R distinct routes (R ≤ N), and U distinct IDs (U ≤ N), one observation uses
at most R statements and U account rows. Both observations use at most 2R statements and 2U account rows in total.
Content's current actor cap of 50 therefore costs at most 100 account statements and 100 account rows across both
observations, even if every actor uses a different route. Its separate `readAvatarSummaries` composition admits at
most 50 unique media IDs in at most 50 partition statements and 50 media rows. Content's candidate and final
source/target reobservations remain its own separately bounded work (up to 200 candidates); none of these bounds
introduces one profile query per actor, an unbounded scan, runtime price dispatch, or atomicity across owners. The
native account probes cost O(U log A) blocks per observation and O(2U log A) across both, for A accounts.

## Agent page lookup

- Touches: one `agent_page` primary-key point read in the subject's route and one anchored `account_pkey(route,
  account_id)` point read; the account row must still verify the subject.
- Bound: rows and statements constant; blocks logarithmic in verified agents.
- Growth check: [`test/access/growth-agent-page-lookup.test.ts`](../../test/access/growth-agent-page-lookup.test.ts), `agent page lookup stays within its bound as unrelated
  verified subjects grow`, scales [256, 1024, 4096], seeded in `grow`, with one warm-up.

## Agent page pointer write

- Touches: one insert or primary-key probe in the subject's partition inside the approval workflow.
- Bound: rows and statements constant per approval.
- Growth check: `test/access/growth-agent-page-lookup.test.ts`, `agent page pointer write stays within its bound as
  subject pointers grow`, scales [256, 1024, 4096], seeded in `grow`, with one warm-up.

## Organization speakers page

`GET /v1/accounts/:accountId/speakers` is public and uses `account:read_public_identity`. It accepts an opaque
`cursor` and `limit` from 1 to 100 (default 20), returning `{ speakers: [...], next: string | null }`.
Each speaker is exactly the ids read's public identity item. Only active, unfenced accounts with a principal
assignment current at the request's kernel-clock T appear, once per account regardless of assignment count.
Membership history is not a substitute for a current principal assignment.

An organization must be active, unfenced and have `speakersListed: true`. Otherwise, including actor and unknown ids,
every caller receives `{ speakers: [], next: null }`. This gate precedes cursor decoding, so an old cursor cannot
reveal a hidden organization's speakers. Revoked assignments, expired or future validity, and inactive or fenced
speakers do not appear.

Pages order by assigned actor UUID. `next` and `cursor` use opaque `encodeListCursor` and `decodeListCursor` tokens
from [`tokens/list-cursor.ts`](../tokens/list-cursor.ts), bound to this route, the acting viewer (including anonymous), organization, ordering and
page size, with format epoch 1 and the shared 15-minute lifetime. The cursor records the last scanned actor, so
filtering hidden identities may yield a short or empty page with a non-null `next`; clients continue until `next` is
null. This avoids an unbounded search to fill a page. Each request evaluates live facts at its own T; a cursor does not
freeze assignments or public identity state.

- Touches: one organization `account_pkey(route, account_id)` point read; one bounded distinct-actor range on the
  principal's own partition via the partial `principal_assignment_speakers` index; one statement projecting public
  identities for at most `limit` account keys. The assignment query seeks past each actor's remaining assignments,
  admits at most `limit + 1` distinct current actors, excludes revoked rows from the index, and constrains validity's
  lower bound in the index. Public identities are read together, with each account's route and key, independently of
  the organization's partition.
- Cost: rows O(limit + E), constant statements (three for a listed organization, one otherwise), blocks
  O(limit + E + log N) for the capped page size. E is this organization's expired but unrevoked assignments inside
  the scanned range, this read's one unbounded term; other organizations' assignments and revoked assignments do
  not add scanned rows. Distinct-actor seeks also skip duplicate current assignments.
- Growth check: [`test/access/growth-organization-speakers.test.ts`](../../test/access/growth-organization-speakers.test.ts),
  `organization speakers page stays bounded as unrelated and revoked assignments grow`, scales `[256, 1024, 4096]`,
  page size 20 and one warm-up per scale. It also grows duplicate current assignments for one listed speaker.

## Public profile by handle

- Returns the identity fields above plus `bio` (the stored biography or null), `links` (an array of `{ label, url }`),
  `avatar`, `publicViews`, `subject` and `verified`. `avatar` is null or the [Content cover summary](../content/media-contract.md#the-cover-summary)
  with `credit: null`. `subject` is the derived account agent until verification, then the verified catalogue subject;
  both include `{ id, label, type }` from Semantic. A former handle returns the same current account profile as its
  current handle, with optional `movedTo` while forwarding is live. `movedTo` always names the account's current
  handle. After 30 days it is absent and the former handle returns an empty list. Unknown and ordinary pending handles
  also return an empty list. A deleted account's current and former handles return exactly that empty list; an ids read
  still returns only its identity tombstone.
- A former handle keeps three independent facts: its allocation row records the owning account, its `former_until`
  timestamp bounds public forwarding, and the owning account row determines whether that account still exists and is
  active. Another account can never claim the former handle. Its own active account can take it back through an
  ordinary rename, which applies the same rename limit. Forwarding reads the owner's current account row, so a handle
  renamed more than once points straight to the current handle.
- Path selects the same public profile by handle or by immutable Account ID. Each lookup reads one handle
  claim and one Account. A lookup by ID confirms that the current spelling still has an active claim for
  that same Account. Only the public display name, ID and current handle can leave this reader.
- An account may change its handle at most five times in any rolling 30-day period. The account row keeps the latest
  five change times; initial handle publication is not a change. Deleting an account retires its current handle under
  the same allocation rule but never forwards it, because the account no longer exists. Former-handle rows are
  retained to prevent impersonation; they contain allocation and timing data, not profile data. No work releases or
  deletes a former-handle row. Until a reviewed command exists for forced renames or reassignment, impersonation is
  contained through suspension.
- The existing account profile patch accepts `links` alongside `displayName` and `biography`; `[]` clears links.
  There are at most 5 links, with labels of 1–64 characters and absolute `https:` URLs of at most 2048 characters,
  without credentials.
- `avatar: <media id> | null` sets or clears the reference. Content's `claimAvatarMedia` claims available avatar media
  uploaded by that account, by primary key in the account partition, inside the same command. Invalid media answers
  `invalid_request` and the whole patch writes nothing. Clearing the reference does not erase Content's media object.
- `publicViews: { posts?: boolean, reviews?: boolean, collections?: boolean, realms?: boolean }` merges only the
  supplied flags. Posts, reviews and collections default to true for actors and organizations; `realms` defaults to
  false. The handle read always returns all four keys. The three activity flags hide only the lists on the agent's
  subject page; individual items retain their own visibility. The Realm flag controls the public account Realms page.
- An organization's patch also accepts `speakersListed: boolean`, default false. Only organization handle profiles
  return this field. Principal assignments still determine who speaks for the organization; this flag controls listing.
- Presentation follows the existing profile authorization: the account itself (including an organization's acting
  principals) or its operator's managers. Manager authority follows the current operator, rechecked under the account lock.
  There is no new action. Fencing or deletion clears avatar, biography and links, sets every view off and clears speaker
  listing. Fenced or inactive profiles expose no public views even if stale presentation values remain stored.
- Touches: one `handle_claim_pkey(route, normalized_handle)` point read on the handle's route, then one
  `account_pkey(route, account_id)` point read on the account's route for an active or currently forwarding claim.
  A missing, expired or ordinarily pending claim stops after the first read.
  An active profile reads the selected subject's label and type through Semantic's bounded one-id batch reads. An avatar
  adds one `readAvatarSummaries` statement in the account's partition. An avatar patch adds one
  `claimAvatarMedia` primary key claim to the existing patch statements. A first claim also records the file and its derivatives.
- Bound: constant rows and statements; logarithmic blocks in accounts, handle claims and media.
- Growth checks: [`test/access/growth-account-handle-read.test.ts`](../../test/access/growth-account-handle-read.test.ts) covers current profiles;
  [`test/access/growth-handle-retirement.test.ts`](../../test/access/growth-handle-retirement.test.ts) covers former-handle reads, rename and deletion at
  [256, 1024, 4096], with one warm-up per scale.
- Rename publication also checks the bounded account-local history and refuses a sixth change when the fifth-latest
  change is less than 30 days old. Forwarding lasts until the former row's `former_until`; expiring forwarding never
  releases that row. An active owner may reclaim it through the ordinary rename workflow, while deleted accounts and
  other accounts cannot. The same growth check covers this forwarding and retirement path.

## Public Account canonical targets

The [Account discovery contract](account-discovery-contract.md) owns native discovery production and
[`account-discovery-reduction.ts:readAccountDiscoveryReductionBinding`](account-discovery-reduction.ts). Its immutable sorted heads observe
Account and exact-claim counters plus current ownership epochs for every requested native home, including
empty and excluded populations, in one released native snapshot. The shared registered Source must enumerate
the complete configured Account **and** hashed claim domain in bounded pages and retain these heads in its
original immutable capture. Current writer witnesses and later repair ACKs cannot revalidate an old capture
after a changed head. Root/order/read definition, whole owner-domain closure and actual physical incarnation
remain the Source owner's independent obligations; kernel ownership epoch is not restore activation.

[`account-canonical-targets.ts`](account-canonical-targets.ts) exports `PublicAccountCanonicalView = 'overview' | 'posts' | 'reviews' | 'collections'`
and `PublicAccountCanonicalTarget` with
`{accountId, accountKind: 'actor' | 'organization', handle: string | null, canonicalPath: string | null,
views: readonly PublicAccountCanonicalView[]}` and
`readPublicAccountCanonicalTargets(deps: SummaryReaderDependencies, subjectIds)` returning a map with explicit
nulls. It validates and deduplicates at most 100 full routed input keys before I/O, groups native pointer and
Account reads by home, and always hydrates through the actual anonymous Account discovery summary reader.
Semantic retains ordinary Subject discovery/listability and its feed constructor; null proves neither.

A positive requires reciprocal current Account, page-pointer and Semantic account-agent links with the same
verification receipt and the Semantic publication guard
[`readIdentityMappings`](../semantic/identity-adapters/identity-epoch-read.ts) for both the derived agent
and the requested terminal. Flags or redirects alone cannot establish publication. Missing, pending or
unavailable publication authority returns typed unavailability. Semantic owns verification publication.

Native source revisions, exact claim revisions, reciprocal links and publication epochs are collected again
after released foreign hydration; a changed candidate is withheld. Active unfenced Accounts with former,
pending, missing or foreign claims remain valid identities with null handle/navigation. Only an exact current
active claim supplies `/@${encodeURIComponent(handle)}`. A handleless identity has no public URL. These are
readonly facts, with no writer, disclosure-policy, catalogue-identity or operator-identity substitution.
Native Account and exact-claim reads also require current active partition homes; missing, fenced or moved
homes retain typed unavailability instead of supplying absent rows or apparently missing claims.

A navigable target includes `overview` for its proven canonical root and only enabled native activity names from
`readPublicViews`. Handleless targets have no view names. Flags share each initial/final native Account and claim
snapshot and are compared directly, independently of discovery revision; a change withholds the candidate.
No Subject template, Realm or agent-feed view is inferred. These are current presentation opt-ins, never permission
to read Content/Library items, whole-query excluded/order/restore authority or future permission. Native anonymous
routes, formulas, exposure metadata and final list readers remain authoritative; consumers intersect template views
with this list and call the same original batch for final revalidation.

- Touches: at most 100 exact Subject pointers and Account bindings per observation, reciprocal links and at most
  200 identity mapping keys in batches of 100; native flags add one full-key statement per Account home to each
  initial/final binding snapshot. Anonymous summary hydration remains bounded by the existing reader.
- Bound: existing input and hydration bounds remain unchanged; flags add O(ids) rows, O(partitions among ids)
  statements and O(ids log N) indexed work, with no per-account HTTP or leaf-list reads.
- Growth check: the existing [`test/access/growth-account-public-views.test.ts`](../../test/access/growth-account-public-views.test.ts) native flag bound applies;
  [`test/access/account-canonical-targets.test.ts`](../../test/access/account-canonical-targets.test.ts) covers bounded input and current view admission.

## Public activity view port

- Access exports `readPublicViews(client, accountIds): Promise<Map<string, PublicViews>>` for Content and Commerce.
  A batch accepts at most 100 ids; an empty batch returns an empty map without querying. Duplicate ids collapse.
  Malformed and unknown ids, deleted, fenced and other inactive accounts return all three flags false. Active accounts
  that never chose return all three true, including organizations.
- Consumers answer an empty per-account page for a private view unless the viewer is that account or acts for that
  organization. Access serves only the flags, not the activity lists or their item visibility rules.
- Touches: one statement per partition among valid ids, with a primary key probe for each id.
- Bound: at most 100 ids; O(ids) rows, O(partitions among ids) statements, O(ids log N) blocks.
- Growth check: `test/access/growth-account-public-views.test.ts`,
  `public view flags for 20 accounts across 4 partitions stay bounded as accounts grow`, uses scales [256, 1024, 4096],
  seeding in `grow` and using the default warm-up.

## Public account Realms page

`GET /v1/accounts/:accountId/realms?cursor=&limit=` returns `{ realms: [{ id, role }], next }`, with `role` set to
`owner` or `member`, a default limit of 20 and a maximum of 100. The page is public under the account identity read
action. An account must opt in through its existing profile patch with `publicViews.realms: true`; the new flag
defaults to false. Fenced, deleted and incomplete-inverse accounts answer an empty page. Each candidate from the
account's Realm membership inverse is confirmed at T by the registered Realm role reader, then checked for
`realm:read` at the same T, in that order. A stale membership or unreadable Realm is skipped. The opaque cursor from
`tokens/list-cursor.ts` is bound to `GET /v1/accounts/:accountId/realms`, the viewer and the account/limit query; it
uses the kernel clock and continues after the last scanned inverse row without revealing its id. The page does not
refill after skips, so it may return fewer than `limit` items.

- Touches: one account primary-key probe for the opt-in and inverse-completeness gate; one `membership_inverse_pkey`
  range of at most `limit + 1` Realm rows in the account's partition; then, for each scanned candidate, one registered
  Realm role read and one `realm:read` authorization, each anchored in that Realm's partition. Checks run in sequence.
- Bound: rows and statements O(limit); blocks are the sum of one indexed inverse range seek and each candidate's
  indexed role and authorization probes, O((1 + 2 × limit) log R) with discrete index-depth transitions. This remains independent of other accounts' memberships and of
  this account's Realms beyond the page.
- Growth check: [`test/access/growth-account-realms.test.ts`](../../test/access/growth-account-realms.test.ts),
  `account Realm pages stay bounded as this and other accounts' memberships grow at a fixed limit`, seeded in `grow`
  with at least one warm-up.

## Attribution after deletion

Retained-contribution consumers import `readContributionAttributions`, `contributionAttribution`,
`contributionDeleted` and their schema/types through `access/public-identity.ts`. The native reader deduplicates
anchors, reads batches of at most 100 and preserves absent/pending identity as null. Only explicit deleted state
produces an id-free Deleted account/organization label; missing IDs alone never establish deletion.
