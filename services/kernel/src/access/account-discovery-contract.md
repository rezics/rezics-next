# Account discovery

Access decides which Accounts and public fields can enter Search. Search combines those
records with other kinds, applies the query and rechecks current disclosure.
A profile can be reachable by ID and absent from discovery.

- [Search conditions](../../../../docs/capabilities/search/conditions.md) and [facets](../../../../docs/capabilities/search/facets.md)
  own the public query and counts.
- [Maintenance](account-discovery-maintenance.md) owns delivery, changes of authority, recovery
  and the evidence required for a full population.
- [Identity](identity-contract.md) owns attribution, redirects and profile disclosure.

## Population and text

Canonical discovery identity is `(kind='account', account_id)`, never a handle, operator ID or verified agent
Subject ID. The Account summary distinguishes `actor` and `organization`; automation remains an actor with an
operator. A catalogue Person/Organisation and its verified Account are independent hits and independently counted.
Do not create an Account Semantic type or deduplicate by label, claimed handle or verification link.

At authoritative evaluator T, native `access.account.state = 'active' AND NOT authn_fenced` is necessary for
**every** membership, text contribution, ordering key, summary and count witness. Pending, suspended, deleted,
physically erased and unknown rows cannot contribute. Recovery, credential reset, consent reduction, session
revocation, operator transfer/removal, suspension and deletion fences have the same undisclosed outcome from T.
The producer never sends fence reason, kind, receipt or floor to the public wire. A fence is effective on native
commit, before a worker processes it. Authentication eligibility of principal and client is independent of
candidate eligibility; endpoint admission and every referenced resource's ordinary Access check remain required.

Text comprises only current `handle` and `display_name`. Biography, links, avatar URL, operator handle, verified
Subject labels, email, controller, birth date, private preferences and prior handles are excluded. Match/rank uses
Search's adopted analyzer and grammar. No substring SQL, title-only fallback, private corpus ranking or aliases
from handle history. A non-null searchable/emitted handle requires the **exact** native claim key below, state
`active`, account ID equality and equality to the account's current handle. A former, pending, reserved, expired,
missing or foreign-owned claim cannot contribute text or navigation. This does not conceal an otherwise eligible
handleless account: displayName may match and its summary has `handle: null`; Web renders identity without a
handle link. A claim mismatch suppresses the handle, not evidence about the account's live display name.

Summary profile fields use the current owner allowlist and guards: current active/unfenced account, usable
avatar through Content's `readAvatarSummaries`, publication settings through Accounts, and current verification
on the account plus current Semantic target disclosure. `agent_page` is only a pointer, never proof of verification.
Missing/hidden/withdrawn targets omit the verification link; missing/removed media omits the avatar. Do not leak
profile fields through an indexed summary, sort key or count. ID attribution and deleted `{id,state,kind}`
tombstones remain a separate contract; discovery never obtains membership from `GET /v1/accounts?ids=...`.

## Read and hydrate

Access owns the [Account source and summary contract](contract/discovery.ts),
[native reads](account-discovery-source.ts) and [context checks](account-context-native.ts).
The [Search discovery interface](../search/discovery-api.ts) uses these same types and limits.
Each key includes an owner, kind, route and ID.
The [index writer](../search/account-discovery.ts) reads native bindings. A change to a public
Account or a handle claim can invalidate a previously selected hit.

- `accountDiscoverySource(pool)` exposes `read`, `page` and a generation census.
  Its native `readHomes` takes at most 16 distinct homes and 100 exact keys. The owner reads
  each requested home's position and write state even for an empty answer. The same statement
  reads eligible Accounts and looks up each current spelling on its own claim home. A missing
  or inactive owner fails the observation. An absent claim or a different claimant leaves the
  Account eligible without that handle. Check the claim route independently on return.
  Charge the requested keys, Account lookups, actual spelling homes and claim probes even
  when one submission transports them all.
  The factory needs no route key or caller policy. Text contains only current displayName and an exact active
  current handle claim. Each source call uses one database snapshot, including its foreign-key claim probes.
- `readAccountDiscoverySummaries(deps, ids, options?)`, using Semantic `SummaryReaderDependencies`,
  Content `readAvatarSummaries` and Semantic `readSubjectSummaries`. Account revision and exact claim are
  revalidated after foreign hydration; an intervening change withholds the whole candidate. Classified
  unavailability of an optional owner omits that owner's avatar/verification fields. Unexpected errors and
  the overall request deadline still fail the read, and native Account revalidation must succeed.
  Each context observation first checks the reciprocal agent link and any required verification receipt.
  Only matching candidates enter identity resolution. Native Search can declare `coLocatedHomes` when
  one physical pool serves all source and control homes. That declaration allows the identity owner to
  collect up to 100 originals per observation across homes. The second collection, hydration, closing
  observation and final Account read retain their separate checks. Other callers retain home-local reads.
  On this pool, full context, verified-agent Feed cards and plain summaries use the same bounded
  Account and exact-claim query on each side of foreign hydration. Only full context reads biography.
  Retain both observations, including claim revisions for another claimant. Callers with a separate
  work budget keep their existing reads. Neither summary mechanism adds authority to a Search candidate.
- `readAccountDiscoveryWitness(pool, partitions)` returns native `{epoch, revision, claimRevision}` heads for up to
  100 partitions, including empty/excluded populations. This remains a current writer witness; it does not bind
  a registered immutable whole-query capture. Its nonempty reads use the native reduction reader below.
- `readAccountDiscoveryBindings(pool, partition, ids)` returns native Account revision, the exact live claim's
  route/revision and consumed claim revision. A writer must match its snapshot's Account revision and consume
  at least that claim revision, otherwise redrive then resnapshot. These bindings are internal, not public wire.

`read` uses full keys, at most 100 accounts in a partition, in one repeatable-read snapshot per actual database.
Reject nonroutable/foreign-partition keys. Deduplicate input; unknown, erased or ineligible rows are omitted.
Read exact claims by grouped full keys on their actual databases with no cross-partition SQL join. The shared
whole-query observation must cover claim and Account authority together and revalidate before disclosure; a
per-database snapshot alone is insufficient across a rename. `page` is worker bootstrap, not a text result API:
partition-bounded partial-index keyset, limit 1..100, lookahead charged, next proves remaining eligible input.
If a candidate's claim is invalid it still contributes an eligible handleless row; do not lose the page frontier.
`count(partition)` supplies the Account census for [generation management](../search/generations.ts), read from the fixed native population row with `core.partition.position` in the same snapshot.
Native writers maintain +1/-1 only when active/unfenced membership changes; replay and rollback cannot double-apply.
Bootstrap initializes this finite census and catches up deltas before activation. It is not a general query count:
handle/displayName predicates require Search's separately certified population evidence. No discovery kind count
is `page.length`, `count(*)` over arbitrary text matches or `SubjectSource.count`.

Use [mixed discovery](../search/docs/mixed-discovery.md) for `representation: "discovery-v1"`.
Keep subject-only predicates inapplicable to Accounts even inside a negation. Neither
an absent account row nor a failed Account read can justify a larger complement.
The [Web results](../../../../apps/web/src/search/README.md) retain separate destinations
for a profile and a catalogue entry with the same name.

## Native key, partition and version inventory

| Authority / use                                                              | Full key and native anchor                                                                                                                             | Current version / required custody                                                                                              |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Account live population, display name, automation, publication, verification | `access.account(route, account_id)`; route from UUID bytes 10–11, partition `route >>> 4`, 4096 partitions                                             | `transaction_id`, native state/fence/floor; `public_changed_at` is presentation time, not an ordered security revision          |
| Exact current handle                                                         | `access.handle_claim(route, normalized_handle)`; route is first 16 bits SHA-256 UTF-8 spelling; its partition may differ                               | native state, account_id, transaction_id; lifecycle reservation/hold operation binds cross-anchor publication                   |
| Verification pointer / approval                                              | `access.agent_page(route, subject_id)` on Subject anchor; account's `agent_subject_id`, `agent_verification_receipt_id`; request `(route, request_id)` | pointer is checked against current account/receipt and currently disclosed Subject; reverse/unverify invalidates dependents     |
| Avatar                                                                       | account's `avatar`, same account route enforced by schema; Content media full key and avatar guards                                                    | current media lifecycle/version, not stored URL; derived image variants share erasure custody                                   |
| Public activity flags                                                        | account's `public_views`, `speakers_listed`; `account-views-read.sql` point batches                                                                    | current native row, never a permission mirror; underlying content still checks its own Access                                   |
| Attribution                                                                  | account full key; requested-ID `public-identity-page.sql`                                                                                              | independent allowlist; no discovery/count authority                                                                             |
| Source progress                                                              | `core.partition(partition_no)` position; command/event position and account anchor                                                                     | same-snapshot position and rows; transaction UUID and wall time cannot order deliveries                                         |
| Proposed Account row version                                                 | account full key plus new Accounts-owned monotone `discovery_revision`                                                                                 | advance on relevant Account-anchor mutations and foreign-dependency re-projection commands; never reuse after purge/restore     |
| Proposed native generation census                                            | `access.account_discovery_population(partition_no)` on the same native partition                                                                       | exact active/unfenced count; delta and Account mutation commit together, read with partition position; not a text-query counter |
| Proposed dependent work                                                      | owner source key `(owner, partition, route, id)` plus physical generation/incarnation and revision                                                     | durable indexed frontier/locator; bounded resumable work, not scanning receipts or account history                              |

The new row revision, generation census and dependency custody are **required native additions**, not columns supplied by this SPEC.
`account_active_pages(route,account_id)` admits active/unfenced enumeration at limit 100; `account_agent_pages`
also requires non-null handle but does not prove claim validity. Neither is a text index or an exact query counter.
Source must validate route/partition and owner before I/O. Unknown owner/kind is an admission error, never routed
by trying Semantic then Accounts or interpreted as zero. Missing/unknown full keys are omitted uniformly.

## Follow a change

| Change | Evidence needed before disclosure |
| --- | --- |
| Registration, rename or redirection | [Lifecycle](lifecycle.ts) and the current spelling claim agree on the account and handle. Redirects can still resolve a profile without contributing text. |
| Suspension, removal, recovery or consent change | The current authentication fence and native state admit the account. The request principal and client qualify independently. |
| Publication preferences, avatar or verification | Revalidate both the Account revision and each optional source after hydration. An agent link alone proves no permission. |
| Restore, late writer or partition move | [Recheck the registered population](account-discovery-maintenance.md#native-public-filter-maintenance) and physical generation. A restored sequence alone cannot prove readiness. |
| Change to ranking or counts | Check the whole mixed query. Retain a separate catalogue Person, a handleless organization, an absent claim and a denied viewer in the sample. |

## Verification

- [Lifecycle](../../test/access/account-discovery-contract.test.ts) covers new accounts,
  authentication fences and renames through the public primitives and the native source.
  [Source reads](../../test/access/account-discovery-source.test.ts) exercise missing or
  foreign handle claims, rollback, restoration and redelivery.
- [Reduction](../../test/access/account-discovery-reduction.test.ts) checks exclusion,
  order and claim progress. [Worker scheduling](../../test/access/account-discovery-work.test.ts)
  covers idle recovery, pool pressure and shutdown.
- [Native population](../../test/search/account-population-native.test.ts) exercises
  handleless identities, catalogue people and a current fence.
  [Mixed requests](../../test/search/mixed-discovery.test.ts) check cross-kind results and
  continuations. [Admission](../../test/search/discovery-current-account-admission.test.ts)
  covers malformed and changing evidence. Check the [physical work](account-discovery-maintenance.md#physical-growth-and-all-copy-custody)
  separately. A small response alone cannot establish the cost of finding it.
