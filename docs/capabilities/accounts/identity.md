# Identity and public profiles

[Account rules](README.md) · [Public profiles](../../products/platform/profiles.md) ·
[Account verification](../../../apps/web/src/account-verification/README.md)

Use the immutable account ID for sign-in, attribution, ownership and grants. Never reuse an ID.
A handle can change. A verified catalogue Subject identifies the person or group an account represents.
Neither supplies permission to act for that account.

## Accounts

The [account schema][schema] fixes two kinds. An `actor` can authenticate and act. An
`organization` holds resources and grants exercised by its members. Human and automated actors share
that structure. An [operator relationship](management.md#operators-and-automated-accounts)
marks automation. [Account reader][account-data]

| State | Authentication and public identity |
| --- | --- |
| `pending` | No authentication, public identity or discovery |
| `active` | Actors can authenticate only while unfenced and at or above their authentication floor |
| `suspended` | Private suspension reason, no discovery, existing live attribution still appears active |
| `deleted` | Terminal. Only the ID projection retains a minimal tombstone |

[Lifecycle commands][lifecycle] · [Authentication][authenticate] · [Public identity read][access-public]

Account state, private data, authentication floor and operator relation live on the account’s own
anchor. Organization membership lives on the organization, Realm membership on the Realm and grants on
the protected resource. Normalized spelling determines the separate handle uniqueness anchor. Commands
write one partition. Lifecycle changes across anchors use [durable work][membership-work].

## Handles

Actors and organizations share one case-insensitive namespace. [Handle policy][handle-policy] folds
new claims and renames to lowercase. Require 3–64 ASCII letters, digits, `_` or `-` with
alphanumeric ends. Reject whitespace without trimming. Lookup still accepts existing 1–64-character
handles, including earlier punctuation-ending names. Display names are independent.
[Native rules][access-handles] · [How services handle renames](../../research/membership-and-ownership/names.md)

Path resolves `u/name` and `@name` through the same public handle claim, including the forwarding window.
Both return the stable Account ID and its current handle. An independent [Realm address](../../../services/kernel/src/community/README.md)
or [Zone name](../zones/configuration.md#configuration-publication-and-access) can use the same spelling. Matching names imply no affiliation.

The reviewed [registry][handle-policy] reserves platform names, authority roles and special mentions
across every claim path. Registry changes require a reason. Ordinary signup cannot bypass it. Only
`account:assign_reserved_handle` on the Global Context permits an audited exception for the caller
or an account they currently manage. The [reservation command][lifecycle] checks both that action
and management authority, including on replay. [Exception receipts][access-handles]

A rename publishes the new claim and retires the old spelling to the same owner. Approval responses
retain sealed ASCII references at the HTTP boundary. An unsealed reference cannot dispatch execution,
even with a canonical future expiry.

For 30 days the former spelling redirects to the same account without alias chains.
[Internal resolution][lifecycle] and [public profile lookup][account-data] resolve a former claim
while `formerUntil` is in the future. The public result is available only for the same active account
and never for its current spelling. It supplies `movedTo` with the current handle. The
[website BFF][web-agent-actions] supplies fallback forwarding. Page routes canonicalize the current
spelling. Both preserve the view and query.

After forwarding expires, [reservation SQL][handle-reserve] still reserves the spelling for its owner.
Expiry or cleanup cannot transfer the handle to someone else. Only the owner can reclaim it through
the native handle transition. Privacy unlinking and dispute reassignment remain research proposals.

## Editable profile

Read editable source by immutable ID, including for a handleless account, with
`GET /v1/accounts/{accountId}/profile` (`account.read_editable_profile`). Authenticate and return
`private, no-store`. Match `updateAccount` authority. Require `account:update` on the subject or
`account:manage` on an operated actor’s exact current operator. Apply all actor, client-scope,
principal, current-state and fence checks. Unknown or denied subjects disclose nothing. Self, operator
and administrator identities cannot bypass these checks.

The closed `{ profile, editing }` contains `id`, `kind`, nullable `handle`, `displayName`, `bio`, `links`, Content's
current avatar summary or null, `publicViews` (`posts`, `reviews`, `collections`, `realms`), organization-only
`speakersListed`, and viewer/target advice from prepared authority, kind and command limits. Private choices
round-trip. Missing or malformed flags resolve to false. Credentials, email, verification evidence, operator proof
and stored avatar URLs are excluded. GET consumes no write and changes neither PATCH validation nor public lookup
or discovery. Advice is not a durable grant. See [Access][access-public] and the
[Web editor contract](../../../apps/web/src/accounts/profile-editor/README.md).

## Public identity

The public account page is `/@handle`, outside Realms and Zones. Live accounts are enumerable.
The projection protects private fields. `GET /v1/accounts` accepts exactly one selector.

| Selector | Disclosure |
| --- | --- |
| `ids` with up to 100 deduplicated IDs | Omit unknown and pending accounts. Preserve attribution tombstones. |
| One handle | Resolve the active current claim or the [forwarding result](#handles). Hide deleted accounts. |
| One verified catalogue agent ID | Omit unknown, pending and deleted accounts. |

The native observation entry accepts 1–100 routable IDs. Preserve input order and repeated results
while deduplicating seeks. Before and after Media composition, use bounded public references without
raw URLs or duplicate profile reads. Unadmitted sources remain unavailable.
[Routes][account-routes] · [Projection][account-data] · [Native bounds][access-public]

Live public identity exposes `id`, `kind`, `handle`, `displayName`, public state, `automated` and `operatorId`.
The handle profile can also expose biography, links, avatar, verification and the account's public-view choices.
It never selects email, credentials, sessions, consent, controller, birth date or private preferences. Activity
and organization speaker lists respect the account's publication settings. Hiding a list does not change
underlying content permissions. See [account-data.ts][account-data], [public-views.ts][public-views] and
[Public profile by handle][access-profile].
A fenced account exposes no biography or links.

### Attribution and discovery

The [deleted account record][account-data] is exactly `{ id, state, kind }`, without a
person or automation label. For retained contributions use the following projection.

- A live identity carries `{ id, kind, displayName }`. Keep organization kind and present suspended
  accounts as active, without disclosing suspension.
- An authoritative deletion produces only `{ displayName: "Deleted account" | "Deleted organization" }`.
  Omit the account link.
- An absent, pending or unavailable identity produces `null`. Absence cannot establish deletion.

Preserve those distinctions through enrichment. Apply current disclosure before sending contribution
bytes.

Search, [organization speaker lists][access-speakers] and other discovery surfaces require
`state = 'active' AND NOT authn_fenced`. From the fence’s committed instant T, exclude the account
from lists and counts. No field, reason or ordering can reveal which fence applied. Never discover
pending, deleted or erased accounts. Lifting the fence restores eligibility.

The [Account discovery source](../../../services/kernel/src/access/account-discovery-contract.md) owns
population keys, exact current handle claims, writer versions, custody, all-copy erasure and handoff.
Index only the current handle and display name. Catalogue people and Accounts remain independent hits.
Include eligible handleless accounts. Only an exact active claim can supply handle text or navigation.
Check current public avatar, profile and verified-agent restrictions at hydration.

One Accounts producer supplies the shared source, document, summary and count boundary. Search owns
mixed-kind integration under [universal search](../search/conditions.md) and [facet discovery](../search/facets.md).
Attribution reads by ID, former-handle forwarding and sitemap enumeration cannot establish search
availability. Keep a single search engine and permission boundary.

### Public Realm and Collection pages

Web public Realm pagination retains at most eight admitted preceding opaque coordinates plus the current one
in a narrow live router visit bound to canonical account identity, locale and the Realms view. Each movement
rereads anonymously and replaces the one native page. Only an admitted successful replacement commits history.
Previous uses a retained coordinate. Direct later entry has no predecessor. First removes only cursor fields,
keeping canonical profile, locale, unrelated query bytes and hash. Failed movement Retry repeats its exact target.
Source, account, locale, publication replacement and disposal retire coordinates and callbacks, including equal
address replacement and A/B/A. Only unavailable reads offer Retry. Invalid cursors offer deliberate First.
Keyboard focus transfers on admission only while the original action remains eligible.

Web public Collections keeps eight admitted preceding cursors plus current in the local named-view visit,
with one replacing BASIC window at the existing plan limit (at most 24 rows). Previous rereads an admitted
coordinate. Direct later entry invents none. First removes only cursor fields. Failed movement preserves its
exact retry target and history. Only admission commits movement, including an empty final window. Account,
view, locale, changed public profile projection, native denial/exposure loss and disposal retire the visit
permanently. Equivalent profile projections from rereads keep the visit. No predecessor bodies or persistent
storage are retained. The public publication and exposure gates remain required. See the
[receiver](../../../apps/web/src/accounts/public-profile/collection-windows/README.md).

Web public account reads use ten-second phase deadlines through body decoding (primary/overview together,
former-handle lookup, continuation, and Realm directory plus bounded hydration). Optional operator labels use two
seconds, caller cancellation composes with each deadline, and failures retain the existing unavailable/retry UI.

### Automation and profile presentation

The Web reader preserves the server’s automation marker even when operator hydration fails. An
unreadable operator gets the localized “Operator unavailable” label without an identifier or inferred
name. Link only a readable public identity with a real operator address. The profile editor must return
the actual Content avatar summary and every public-view choice without widening content access.
[Web reader][web-profile-reader] ·
[Profile header][web-profile-header]

## Controllers and catalogue identity

A controller is the private real person or legal entity behind an account. A person defaults to one
unoperated actor. Alternate human identities must declare the same controller. Undeclared alternates
are abuse. Public identity and tokens both omit this association.

Independent review excludes the proposer’s controller set, including an automated actor’s operator
and delegator. Organization managers act as their own controllers. Review approval binds controller
and current `authn_epoch`, lasts ten minutes and expires on a raised floor. There is no separate
`control_epoch`. The [schema][schema] has a private `controller_id`. The [operation approval service][approvals]
does not implement an independent-review or alternate-controller registry. That work remains open.

Controller-domain budgets and reservations require quota accounting. The [write limiter][rate] enforces
account-class limits. Access has no controller-domain quota ledger. [Rating counting][rating-counter]
uses a separate private counting key based on the operator at T, or the account itself when unoperated.
Relation history supports delayed votes. This does not consume `controller_id` or enforce declared
alternate human identities. [Rating counting key][access-rating] · [Voting rules][rating]

### Verify representation

Sign in to one REZICS account. Auth and Kernel Access share its immutable account ID. The
account holds the manuscript and permissions. Its primary Agent is the public catalogue
identity derived from that account. An indexed Person or Organization can exist before
anyone signs in. Author, director and translator are credits on a particular work.

| What the person wants | Relationship | Result |
| --- | --- | --- |
| Publish an original book under their usual name | Default account identity | Studio is ready on first use |
| Use a new pen name | Created pen name | New Person with a private management link |
| Use a pen name already in the catalogue | Reviewed pen name | An additional byline on the exact indexed Person |
| Join duplicate pages that identify the same person or organization | Reviewed self | One canonical page with a reversible redirect |
| Establish authority to represent a person or organization | Reviewed representative | A separate relationship, optionally shown to readers |

The author chooses which links to publish. Management of several names gives the account
no additional ratings, sign-in identities, publishing grants, editorial rights, or rights to
the indexed works. Releasing a relationship closes future use. Sourced facts retain their
own evidence and previous editions can retain their published byline. See
[Studio](../../products/creation/studio.md#choose-the-name-readers-see),
[claim operations][access-verification] and the [canonical workflow][verification-work].

[Claiming a Telegram post](../../products/community/posts.md#claim-a-telegram-post) uses
a [separate proof of control](../../../services/bot/README.md#allow-claims-across-groups).
A group defines the posting venue. A sender can claim an eligible post from any participating
group without creating another public identity. This proof cannot settle a catalogue claim.

### Publish a canonical identity change

Access records an immutable source intent for each self verification and reversal in the original
account-home command. Each workflow must confirm native publication of the exact job, including
its mapping and both fixed participants. A local merge or removal cannot establish that outcome.
Check publication before writing the page, completing verification and finishing the work. Check
again before removing the page and finishing a reversal.

When the coordinator or historical proof is unavailable, retry the same bounded work with the
original receipt. See the [Semantic source boundary](../../../services/kernel/src/semantic/docs/identity-accounts.md#accounts-source-intent-and-workflow-boundary)
for the verifier and the remaining native delivery, historical recovery and erasure-custody gaps.

Accounts declares its original-home reader in `ACCOUNT_IDENTITY_SOURCE_DECLARATION`. Admit it
at Source’s original, prepare, checkpoint and finish multiplicities. Runtime debits the reader
once. Source owns its reached-body declaration. History’s `selectedCommandCalls` and Library’s
original declaration compose as reached children. Admission for the whole original job also needs
Core’s event-callback prepare, checkpoint and finish operands and History’s Recovery/SDKPhysical
operands. The Accounts declaration alone is insufficient. Independent publication and readback
continue while those operands remain outstanding.

[Public identity acceptance](../../areas/accounts/authority.md#agent-identity) ·
[Profile editing acceptance](../../areas/accounts/authority.md#self-profile)

[schema]: ../../../services/kernel/db/access/schema.sql
[account-data]: ../../../services/kernel/src/access/account-data.ts
[lifecycle]: ../../../services/kernel/src/access/lifecycle.ts
[authenticate]: ../../../services/kernel/src/access/authenticate.ts
[membership-work]: ../../../services/kernel/src/access/membership-work.ts
[handle-policy]: ../../../services/kernel/src/access/handle-policy.ts
[handle-reserve]: ../../../services/kernel/src/access/lifecycle-handle-reserve.sql
[web-agent-actions]: ../../../apps/web/src/features/pages/agent-actions.ts
[web-profile-reader]: ../../../apps/web/src/features/pages/account-read.ts
[web-profile-header]: ../../../apps/web/src/features/pages/account.tsx
[account-routes]: ../../../services/kernel/src/access/routes.ts
[public-views]: ../../../services/kernel/src/access/public-views.ts
[approvals]: ../../../services/kernel/src/access/workflow-approvals.ts
[rating-counter]: ../../../services/kernel/src/access/rating-counter.ts
[rating]: ../../../services/kernel/src/rating/README.md
[verification]: ../../../services/kernel/src/access/agent-verification.ts
[verification-work]: ../../../services/kernel/src/access/agent-verification-work.ts
[rate]: ../../../services/kernel/src/access/write-rate.ts
[access-handles]: ../../../services/kernel/src/access/identity-contract.md#handles
[access-public]: ../../../services/kernel/src/access/identity-contract.md#public-identity-read
[access-speakers]: ../../../services/kernel/src/access/identity-contract.md#organization-speakers-page
[access-profile]: ../../../services/kernel/src/access/identity-contract.md#public-profile-by-handle
[access-rating]: ../../../services/kernel/src/access/management-contract.md#rating-counting-key
[access-verification]: ../../../services/kernel/src/access/agent-verification-contract.md#agent-verification-policy
