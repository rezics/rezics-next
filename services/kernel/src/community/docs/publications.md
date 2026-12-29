# Curate a Realm publication shelf

[Kernel Community](../README.md)

Use [preparation](../publication-preparation.ts) before a curation command. [Shelf reads](../realm-home-publications.ts) disclose currently adopted heads. [Book placements](book-placements.md) and [related Realms](subject-discussions.md) consume that decision.

## Realm home shelf

[Realm home](home.md#realm-home-page) shows a preview of three discussions. The full list at
`GET /v1/publication-places/{realmId}/threads?kind=discussion` has its own cursor. Configured Realms
also have a [publication shelf](#realm-home-publication-shelf). An empty window with a continuation
may have more results. Continuation denial, dependency failure and expired cursors have distinct
visible states. Only an explicit reload restarts a list. Cursors retain their original credential
mode and native viewer binding.

A transient read failure retains the admitted window and cursor. Retry repeats the failed request, including a
first-page refresh when the retained window is exhausted; only its successful response replaces that window.
Denial clears the old disclosure, and Realm or session retirement hides it.

Curation in a configured Realm uses `POST /v1/realms/{realmId}/publications` with `{subjectId}`,
or the existing `:withdraw` and `:reject` commands. Native `realm:publish` and Subject readability
authorize each command, including receipt replay.
Membership, `realm:manage`, ownership elsewhere and Context editorial authority never substitute for that check.
Loaded publication IDs supply current-head CAS; returned decision heads permit an explicit republish during the
visit. An uncertain reply retains the exact action, subject, expected head and request key for retry. A native
409/412 reads that subject's currently adopted head once and requires an explicit decision before retry with a new
key. A withdrawn, rejected or unreadable head is not exposed by the existing point read; the interface offers a
truthful reload state instead of inventing a head or silently overwriting another curator's decision.

A confirmed decision updates the same subject on this Realm shelf. It never changes Global identity, ownership,
facts or Context grants. A selected Subject page follows the
[Realm Context rules](../../../../../docs/capabilities/catalogue/context.md#realm-context).

## Exact publication preparation

`GET /v1/realms/:realmId/publications/:subjectId/preparation` is private operational inspection for an existing
publisher. It returns `{preparation}` with the selected Realm/host titles and identities, the disclosed original
and current terminal Subject references, the exact native current decision or `null`, supported command destinations
and their expected head/quoted `If-Match`, and the current account/client/authentication epoch. Its operation is
`publication.prepare`, its action is actual `realm:publish`, and its resource type is `community.realm`.
Anonymous, denied and unknown selections use the same `not_found` response. Management, Context editorial power,
membership and public-read success confer no publication authority. Both ordinary Realm and host disclosure remain
required. Orphaned, removed, erased or unreadable sources cannot supply preparation.

A Realm must have a selected Context before it can adopt, withdraw or reject a Subject. Both preparation
observations require that choice. Without it, preparation returns `not_found` before Subject inspection.
Viewer actions omit `realm:publish` while the choice is absent or governance is read-only. The existing
batched Realm and head lookup supplies that restriction. Commands and cross-home intents require a
configured active Realm at authorization, including replay. They still enforce the governance lock,
current publication grant, Subject readability and exact decision head.

The resource never consults receipts, creates keys, writes state or repairs projections. `current:null` means the
selected native slot has no decision; an unavailable partition or required Subject reference is an error instead.
An existing head returns only `publicationId`, actual `adopt|withdraw|reject` and `decidedAt`, without its author,
private grants or predecessor chain. Any existing head supplies publish/replacement, withdrawal and rejection
destinations; no head supplies only creation. These are advice for the ordinary mounted commands, which still
reauthorize and enforce their existing preconditions and exact replay rules. A changed head is never a receipt.
`recovery:{requestIdentity:"unknown",replay:"original-command"}` remains explicit even when the observed verdict
matches a lost request. Preserve that request's original method, body, key and expected head for an explicit replay.

Cap the serialized and retained selected publication review at 128 KiB UTF-8, project original and terminal Semantic summaries in one observation, and independently report an optional label or complete cover as unavailable when its full meaning cannot fit; never truncate attribution or legal text.

The resource keeps the selected original Subject for the native publication slot and every command, and discloses its independently readable terminal reference separately. It projects both selected identities from one bounded Semantic summary observation and returns independent label and cover outcomes for each. A hidden, rejected, erased or fenced cover never contributes its media identifier or rights metadata. Realm and host titles also use explicit available/unavailable outcomes. This is not a Subject picker, history, public shelf or a complete rendered publisher interface.

Preparation releases the Realm snapshot before Semantic's reference owner runs. The latter independently checks at
most the original and one terminal reference, then repeats those exact references with newly prepared Access
evidence. A second redirect is unsettled. Final Realm observation freshly checks publication authority, disclosure,
the exact source identities/heads/lifecycle/ownership, the selected publication decision and native home
epoch/position. Any changed binding withholds the result without retry. Each reference has its own native home
component; these are independent observations, never a global atomic snapshot. Successful reads record those actual
components through the existing session-token mechanism, without inventing a command result. Operational responses
use `Cache-Control: private, no-store` and no ETag. Public adopted-publication GET, its representation and ETag stay
unchanged; terminal decisions remain absent there.

### Operation: publication.prepare

- **Touches:** One normal registered HTTP admission and two read-only RR Realm snapshots, each with BEGIN, SET LOCAL
  statement_timeout, one native partition probe, authoritative read time, current Access verification, one exact
  preparation query and COMMIT (or ROLLBACK). Initial checks prepare `realm:publish` and `realm:read`; final checks repeat them. Each original/terminal reference round prepares `subject:read` outside
  checkout and uses Semantic's RR reference owner. The unique original/terminal Subject keys receive one released
  Semantic summary observation: active release, representative selection and summary reads by addressed home,
  Content cover metadata reads by media home, and exact source-tuple fences in chunks of 100. A changed representative
  plan releases its snapshot, prepares the newly selected key and retries under the same deadline; at most three
  summary snapshots run.
  Final summary verification repeats Access preparation and checks actual partition epoch/position observations in a
  new RR snapshot. No receipt, mutation, publication writer, HTTP subrequest or list cursor is used.
- **Bound:** Realm and publication SQL touch one Realm, its exact revision, and zero or
  one selected publication head. Reference reads probe at most two exact `(route,subject_id)` keys and their latest
  redirect rows. The presentation observation admits at most 64 requested/fallback language keys plus each unique
  Subject's original language, at most 12 representative locators and one selected edition per unique key; each
  complete cover summary uses Semantic's `CoverSummaryValueSchema` and Content's existing import contract. Each
  available title or label admits at most 4096 characters and 25 KiB encoded JSON; each complete selected cover is
  at most 12 KiB. The complete `{preparation}` response is capped at 128 KiB serialized UTF-8, including fixed
  decision/command fields. If aggregate optional details exceed that cap, the producer marks whole optional label
  or cover outcomes unavailable and preserves every remaining complete value. Summary SQL may inspect current
  selected fact rows and each metadata read batches by physical home; returned-row counts do not prove a physical
  scan bound. Access, Auth, source-fence, transaction and serialized JSON costs remain charged to their owners and
  repeated final checks.
- **Growth check:** `test/community/publication-preparation.test.ts` covers current label plus empty cover, optional
  presentation unavailability, source change during hydration, absent/adopted/terminal heads, exact replay after a
  discarded response, stale head, non-publisher management/membership, hidden/unknown Subjects and failed reference
  dependencies. `test/community/publication-preparation-projection.test.ts` covers indexed unique-id projection at
  1/10/20 supplied summaries, multibyte labels and complete credit, and whole-cover fallback. The installed receiver
  covers the same supplied populations and response byte ceiling. Also verify
  populated/concealed media cases, Realm/caller revocation, exact
  media-source replacement races, strict full-prefix plans and connected 256/1024/4096 growth. It must independently
  grow unrelated and selected source/identity/authority histories with fixed keys, homes and admitted byte caps, and
  capture physical rows, UTF-8/serialized bytes, transactions, preparations/evaluations, pools and registered runner
  phases for empty, denied, revoked, retry, cold-release and withheld paths. A fixture failure is zero native evidence.

## Realm home publication shelf

`GET /v1/realms/:realmId/publicationShelf` continues a window of twelve adopted heads.
A configured [Realm home](home.md#realm-home-page) uses the same reader for its first window.

`createRealmHomePublicationReader` in `realm-home-publications.ts` composes one ordinary publication raw window
with Semantic's actual `readSubjectSummaryObservation`. Each item keeps its exact `publication` alongside its
current `summary`, including the native language choice and cover reference. The optional query fields are
`cursor`, `languages` (at most sixteen preferences) and `category`. The window size is fixed.

Without a category the response is `{items,next}`. This form accepts ordinary publication cursors issued
for the same Realm, viewer, limit of twelve and placement epoch. With a category the response is
`{category: {id,key},items,next}`. The key selects a rule on the disclosed Semantic summary.

- `characters` requires `type === 'wd:Q95074'`.
- `works` requires `type === 'schema:CreativeWork'` or `types.includes('schema:CreativeWork')`.
- `concepts` requires `type === 'skos:Concept'`.

Only current adoptions by this Realm are eligible. The released type hierarchy includes Books and
Story Arcs under Works. A Concept's scheme does not qualify as a Concept. References from a discussion,
a shared Context or adoption by a different Realm cannot put a Subject on this shelf. Reading a shelf
confers no right to follow, publish or manage. A client can show the three choices for a configured
Realm without fetching the shelves. There are no category totals or additional reads for a menu.

The reader applies the match within the selected window in publication order. An empty page can have a
continuation. The encrypted category cursor advances past the last examined head, including a concealed
Subject. It binds the exact key, Realm, viewer, limit and placement epoch. Changing the category or
switching between ordinary and category pages requires a fresh start. Discussion lists use separate cursors.
Responses use `Cache-Control: private, no-store`.

Publication selects once and releases its connection before Semantic runs. `preparePublicationPage` retains the
original Realm lifecycle/head binding and the exact selected publication heads. Its final `current()`
reprepares native Realm and Subject decisions outside the origin connection and checks those exact keys and the
original container binding. A replacement publication of the same Subject invalidates the earlier selection.
Semantic retains independent native `(partition,epoch,position)` components for every home actually read: release,
Subjects, representative editions, media and source fences. Its final check compares each component in its native
domain and rechecks disclosure. Components are neither combined into a global version nor compared across homes.
Changed evidence produces a retryable failure with the caller's original cursor; it cannot certify stale text/media.

Concealed/missing Subjects are omitted with the raw frontier retained, without refill or an unavailable-row count.
Failed hydration propagates its native failure rather than a successful empty page. An absent active Semantic
release fails preparation when summaries are needed. A window with no admitted Subjects skips Semantic
entirely and still rechecks the original Realm binding. A readable Realm without a Context returns
`{items: [], next: null}` for the ordinary list and shelf without seeking publication heads. A recognized
category requires a readable, configured Realm and its stored identity. A missing identity or inaccessible
Realm returns 404. Unknown keys and cursors for a different selection return 400. A configured shelf keeps
its identity and followers even when empty. Shelf exhaustion never certifies the complete Realm population.

### Cost

- **Touches:** One publication raw seek of at most 13 heads, up to 12 initial exact head/disclosure reads, and one
  released container observation; finalization prepares fresh native Realm/Subject Access checks, reads up to 12
  exact heads and rechecks the original container. A category request reads its one routed identity at
  selection and again at finalization. Semantic deduplicates selected identities, groups each native
  batch by home, and uses its existing maximum three representative-plan attempts. Each attempt resolves the active
  release, exact Subject/current labels, image/original-language slots, representative-edition selection, native
  media references and source fences. Preparation executes before snapshots. Final Semantic equality performs both metadata batches (`partitionReadClients` and `readPartitions`) for
  participating homes and rechecks admitted Subject/edition disclosure. Charge preparation and all three possible
  representative-plan attempts, including unsuccessful dispatched statements and failed rollback attempts. All these operations use
  the supplied Kernel pool, including Access preparation/verification and partition dispatch; there is no HTTP or
  direct membership, ban, member-count, board or presentation reader in this shelf. Nested Access membership/ban
  work remains chargeable. Native executor/Access
  retries retain their own controls and the original deadline. Empty selection skips both Semantic rounds.
  Denial conceals the source. Missing preparation, failed dependencies and changed sources propagate
  failure without another raw selection.
- **Bound:** Twelve limits selected keys, not examined rows or bytes. Publication seeks use
  `(route,realm_id,published_at,subject_id)` and exact heads `(route,realm_id,subject_id)`; Semantic uses its native
  per-home requested full keys and slot/source protocols. Source-specific histories, label-language aggregation,
  representative selection, media variants/credit and nested Access work retain their producer bounds. In
  particular the current summary port aggregates every current label language for each selected Subject: no fixed
  response/source byte or retained-memory ceiling follows from twelve keys. Source strings, JSON escaping,
  materialized rows, maps and serialization copies must be included before certifying the full home bound.
  The Semantic owner extension needed for that certification is a bounded current display-label/reference read
  with admitted UTF-8 payload/dependency limits, preserving the existing language choice and cover fields.
- **Growth check:** Focused shelf scenarios cover actual mounted native empty/populated reads, raw continuation,
  disclosure, exact-head replacement, changed source witnesses and dependency failure/retry. Physical-prefix
  evidence, all participating pool/runner costs at256/1024/4096, independent history/label/media growth and nested
  Performance review remain required for the complete home. No measured constant-work or byte ceiling is claimed
  by a small emitted page.
