# Read installed roles and their history

Compare a [point-in-time role](resource-role-held.ts) with the [current directory](current-resource-roles.ts). A
stale current key cannot establish authority.

## Direct resource role data

`resourceRoleHeld(client, { resource: { route, id }, role, accountId, at }): Promise<boolean>`, exported from
Access, reports whether the account has a direct identity `resource_role_grant` for that exact resource and role
whose temporal range contains the `AuthoritativeTime` at T, minted by a command attempt or `mintReadTime`.
The exact PostgreSQL timestamp text preserves microsecond precision. The start is inclusive and the end is exclusive; revocation
ends the range. Group-held grants (owner or member), `active_accounts` grants and account state are ignored, so
deletion consumers can read grants belonging to a tombstoned account.

This data-only port is not a permission check. The caller must already have authorized the read and must not
disclose the answer to anyone else. It uses the caller's open query client and snapshot, opening no connection or
transaction. Invalid resource routes, unroutable account UUIDs, malformed roles or roles longer than 128 characters,
and times that were not minted throw `TypeError` before any read. `Date` and string times are rejected.

The one statement seeks the latest exact-key grant starting on or before T through
`resource_role_grant_point_lookup`, using the maximal range starting at T as the upper seek key, then checks
that single interval with `valid @> at`. Native range ordering distinguishes unbounded lower bounds from the
timestamp value `-infinity`. The temporal primary key excludes overlaps and every finite start is inclusive. The lookup reads at most one candidate, using
logarithmic index blocks as grant history grows.
[`test/access/growth-resource-role-held.test.ts`](../../test/access/growth-resource-role-held.test.ts) checks this at three scales with unrelated grants on the same
resource, other resources and ended ranges for the same account.

## Current resource role keys

[`current-resource-roles.ts`](current-resource-roles.ts) is the internal Access directory consumed on the caller's authorized native writer
client. It enumerates role keys, including group and active-account subjects; it does not establish Account
liveness, permission, ownership or a successor. Its complete public declarations are:

```ts
type CurrentResourceRoleKey = Readonly<{
  grantRole: string;
  subjectKind: 'identity' | 'active_accounts';
  subjectId: string;
  subjectRole: '' | 'owner' | 'member';
  intervalKey: string; // decimal native resource_role_grant.erasure_key
}>;
type CurrentResourceRoleFrontier = Readonly<{
  resource: Readonly<{ route: number; id: string }>;
  version: string; // decimal native resource writer/transition version
  validFrom: string; // native timestamptz text, inclusive
  validUntil: string | null; // next native boundary, exclusive; null means no queued boundary
  roles: readonly string[]; // deduplicated, sorted requested role names
}>;
type CurrentResourceRoleAfter = Readonly<{
  frontier: CurrentResourceRoleFrontier;
  key: CurrentResourceRoleKey;
}>;
type CurrentResourceRoleUnavailable = Readonly<{ status: 'unavailable' }>;
type CurrentResourceRolePage = CurrentResourceRoleUnavailable | Readonly<{
  status: 'ready';
  rows: readonly Readonly<CurrentResourceRoleKey & { valid: string }>[];
  frontier: CurrentResourceRoleFrontier;
  after: CurrentResourceRoleAfter | null;
}>;
type CurrentResourceRolePageInput = Readonly<{
  resource: Resource; roles: readonly string[]; at: AuthoritativeTime;
  after: CurrentResourceRoleAfter | null; limit: number;
}>;
type CurrentResourceRoleVerificationInput = Readonly<{
  resource: Resource; frontier: CurrentResourceRoleFrontier; at: AuthoritativeTime;
}>;
type CurrentResourceRoleVerification = Readonly<{ status: 'ready' }> | CurrentResourceRoleUnavailable;
readCurrentResourceRolePage(client: AccessClient, input: CurrentResourceRolePageInput): Promise<CurrentResourceRolePage>;
verifyCurrentResourceRoleFrontier(client: AccessClient, input: CurrentResourceRoleVerificationInput): Promise<CurrentResourceRoleVerification>;
```

The input accepts 1..1000 role names and a page limit of 1..100. An initial page passes `after: null`. Order is
`grantRole, subjectKind, subjectId, subjectRole, intervalKey`, using native database ordering. A non-null `after`
carries the last returned key and original frontier; null ends traversal. A writer-version, role-set or temporal
horizon change returns unavailable: discard the old traversal and restart. Invalid input throws TypeError.
An absent resource frontier, incomplete installation, T before its processed frontier or a boundary due by T
returns unavailable, including an unknown resource with no source roles. A known initialized resource whose roles
were all removed can return a ready empty page. Readiness is for the role directory only. Every page row is checked
against its exact authoritative source interval at T; missing/mismatched source rows return unavailable.

## Apply explicit intervals

Explicit intervals use `access.resource_role_grant`. Certified Subject initialization stores the initial
`semantic.subject.classification_ballot_standing` interval with its exact resource, birth time and grant-order key.
The original interval stays independent of erasable creator attribution. It only contributes the configured
`classification_ballot:set` and `classification_ballot:read_own` role actions. The ordinary permission decision
still checks account standing, client scope, principal authority and denials. Rating still verifies the current
association at the operation boundary. Grant management lists the original interval in normal interval-key order.
Changing or revoking that exact interval retires its initialization entry, and a later explicit grant has its own
interval. Explicit intervals for the same standing key cannot overlap an active initial interval.

The source installation captures a finite erasure-key high water and installation time before releasing its writer
barrier. Native source hooks serialize the resource frontier, increment its version, install just the interval valid
at the processed time and queue actual later start/end boundaries. The directory and temporal queue retain exact
source interval keys. Explicit references use foreign-key cleanup, and the initial Subject interval retires its own
current and due references in the same writer transaction. Each role mutation advances the home's publication
authority in that transaction.

Default Accounts work always registers [`current-resource-roles-work.ts`](current-resource-roles-work.ts). Each atomic maintenance call processes at
most 100 source rows during finite installation, then at most 100 due boundaries through the due-time B-tree.
The [native worker](../../db/access/migrations/20261225185257_shared_access_baseline.sql) prefers
indexed plans for its ordered queue and exact resource and interval lookups. Plans chosen when the directory
is small can otherwise read unrelated resources again at every boundary before statistics catch up. This
preference ends when the function returns. The [cold growth check](../../test/access/current-resource-role-subjects.test.ts)
opens an initial ballot and expires an adjacent grant on the same resource with 256 later peers present.
Installation alone traverses the captured history by unique erasure-key cursor; requests never traverse it. All
resources stay unavailable until that cut is complete. New writes are captured throughout installation. Afterward
the directory is complete at `processed_at`; the first queued resource boundary is its exclusive validity horizon.
A due boundary invalidates readiness immediately even if maintenance is late. Bounded default catch-up removes
one exact boundary, checks the source, updates its current reference and advances the resource version/time in the
same transaction. Other boundaries at the same time still block readiness until processed. Work resumes from the
durable cursor/queue after restart. No installer option, membership coordinator or acknowledgement is added.

## Bound one role page

One page is one statement/snapshot: two exact frontier/install reads, two resource due-key probes (next horizon and
T readiness), at most R*(limit+1) indexed current keys before the bounded merge and at most limit+1 unique source
interval seeks. It returns at most limit rows plus one bounded lookahead. Cost is O(R*(limit+1)*log D +
(limit+1)*log N), independent of expired role history except the source B-tree height; D is directory size and N is
native source size. Verification is one exact resource frontier lock/read plus the same readiness probes. Upkeep
is separate measured native work: source hooks touch a single resource version, one current reference and at most
two boundary references per inserted interval; each maintenance call performs at most 100 such indexed units.
Native trigger/nested statements and index maintenance remain part of measured Cost, never a free allowance.

Realm continuity must hold its own actual Realm writer serialization, verify the frontier on that same writer
transaction before concluding traversal/applying a choice, and restart after invalidation. Verification holds the
native resource frontier `FOR SHARE` through commit, fencing role mutation and temporal upkeep. A selected direct
identity candidate must additionally pass the existing [`account-share.ts`](account-share.ts) `shareAccount(real CommandTransaction,id)`
or `fenceOperationalAccount(real OperationalTransaction,id)` on that same native writer client. Its Account
`FOR SHARE` is held through commit. A denied/unknown Account admission remains pending; it does not prove structural
no-candidate. No separate snapshot or mutable transaction-id surrogate is provided by this directory.
