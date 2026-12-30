# Subject page feed

[Kernel Semantic](../README.md)

[Implementation](../subject-pages-design.md) and [publication hooks](../subject-pages-slices.md) describe the native feed. A short technical feed page has different semantics from a filtered Search result.

The public `GET /v1/subject-pages` contract accepts an optional cursor and a limit from 1 to 1,000 (default 20).
Its response contains `subjectPages` with `id`, public display `labels` (`language` and `value`), and optional
`lastModified` and `originalLanguage`, plus `next` (a cursor or null). A present `lastModified` is a UTC ISO 8601 date-time, never null.
Legacy rows whose original public effective time was never stored omit it until their next proven meaningful public
change; web omits XML `lastmod` when it is absent. A known time records the last meaningful change to what the
page shows.

The feed lists only readable, visible, nonclosed, nonremoved, nonmerged Global subjects with a public fact
beyond the title. Title-only pages are `noindex`. Every returned subject must be readable now. A candidate may be
temporarily omitted when it cannot be proved listable, and known `lastModified` values may lag while foreign-change
relays catch up. Finite relay convergence and the next completed repair pass correct omissions and times. Processing
or rebuild time and private activity never determine freshness. Merged subject reads retain the API 308 and web 301;
removed and unreadable subjects retain an indistinguishable 404.

This technical unfiltered feed is outside the [filtered-list useful-page contract](../../../../../docs/capabilities/search/filtered-lists.md).
It consumes a raw limit+1 candidate window in one home; short or empty 200 responses and cursor advancement remain
valid, with current disclosure for every returned entry. This exception does not apply to Zone, TypeList,
Collection or library filters.

The transport uses the mounted native publication service, and the default Semantic worker registers durable
repair and Relay delivery. Independent native acceptance is documented in
[transport, Relay and default composition](page-acceptance.md#transport-relay-and-default-composition).
Valid empty/default requests return 200 with the closed envelope; malformed cursors use the existing 400
`invalid_request` contract. The original full API, growth, foreign catch-up and default composition tests remain
necessary to establish currentness and convergence.

## Native subject page publication

`createSubjectPagePublicationStore({ pool, access, clock, routeKey })` reads persisted publication points and proves
current inclusion through the original public Access and subject gates. It uses the canonical kernel route key,
the public statement audience, current Global selection and moderation, consent disclosure, relation target gates
and imported tuple fences. At most eight stored identities are attempted. Labels alone confer no inclusion.
Unknown historical time remains absent; original command time is retained across meaningful removals and replay.
Subject page publication envelopes classify as non-personal public page state; command identity stays independent.
Target Access evidence is prepared from bounded witness hints before the final read acquires a connection.
The final snapshot rechecks current selection, target state and authorization; hints confer no inclusion.
`readCurrent` also produces optional `originalLanguage` from currently public selected `schema:name` facts,
preferring preferred rank when present, otherwise normal rank, in native page order. The first valid monolingual
language wins; otherwise the same rank/order rule applies to `schema:inLanguage`. Tag admission matches
`apps/web/src/subject/language.ts`. Unknown language is omitted. Labels, locale and source kind cannot supply it;
this display metadata adds neither inclusion evidence nor a publication clock and does not reorder labels.

### Current native navigation projection

`readPublicSubjectPageCandidates(deps: SummaryReaderDependencies & SubjectPageAccountPort, subjectIds: readonly string[])` in
`subject-page-navigation.ts` accepts at most 100 raw keys and returns
`Promise<Map<string, PublicSubjectPageCandidate | null>>`. Its closed data declaration is:

```ts
type PublicSubjectPageCandidate = {
  id: string;
  target: { family: 'subject'; subjectId: string } | { family: 'account'; accountId: string; canonicalPath: string };
  views: readonly string[];
};
```

The existing native feed factory uses this projection in batches of at most 100 within its original raw window
of at most 1,000 candidates plus the unchanged key-only lookahead. It brackets the existing `store.readCurrent`
proof with released native page observations. Every emitted entry has `target` and `views`; these fields are
optional in the HTTP wire schema for compatibility. The wire remains `{ subjectPages, next }`, with unchanged
`id`, sorted `labels`, optional `originalLanguage` and optional `lastModified`. No readiness or revision is exposed.
Native missing-time evidence still omits `lastModified`; navigation supplies no time or inclusion evidence.

Presentation's constructed page application shares `semanticPageView` with ordinary `pages.read`. It resolves actual offered
views through the current active production profile and definitions after fresh anonymous native Subject and
presentation Access. Semantic's public character-document producer is bound at Kernel composition; Presentation does not import that private reading implementation. It does not render documents or dispatch a request per row. Missing profile/release readiness,
changed native source state, redirects, hidden originals and denied Access withhold the projection. Original keys
never borrow a terminal's eligibility. Source homes are read and released separately, and current home, revision,
security, type, Account-association and profile/release guards are rechecked after dependencies. Equality rejects
changed data; it never grants permission. Missing or moved native home authority remains an error. All work,
including rejected keys and failed native work, shares the caller deadline and original raw window; this adds no
scan, free native-work allowance, raised SQL/row/point/byte/time budget or new physical-cost claim.

The HTTP composition root supplies the [Access reader](../../access/adapters/index.ts)
`readPublicAccountCanonicalTargets` for Account family and canonical navigation. It checks
current reciprocal verification, publication mappings, Account
and exact handle-claim guards. Preparation and finish each call that same native reader with the same at-most-100
original keys and caller deadline, bracketing dependent publication work. Finish withholds missing or changed
Account identity, canonical path or admitted views, then performs the final original Subject/profile/release and
current disclosure checks. Both actual native owners must admit the current result; matching snapshots cannot
supply permission. Both Account batches, their internal initial/final native checks, failures and the final Subject
checks belong in actual Cost evidence under all existing lower native SQL/point/byte/time limits.
A valid Account whose `canonicalPath` is null is omitted;
no immutable profile URL or handle is invented. An Account association without a proven current canonical target
also withholds independent Subject fallback. An ordinary unassociated Subject uses its own native page destination.
No family is inferred from labels, types, key shape or the legacy verification flag. These are navigation data,
not permission/custody, whole-query Account exclusion or ordering authority.

Subject template offerings and Account view admission are separate native facts. Only `family: 'account'` intersects
the offered Subject template names with the Accounts-owned `PublicAccountCanonicalView` admission:
`overview | posts | reviews | collections`. Root overview semantics remain with Accounts; activity flags do not
grant it. Unassociated Subject destinations retain every actually offered view. Neither templates nor labels/types
grant an Account activity view, and navigation adds no agents/realms family or view outside the closed owner union.

[Web’s sitemap](../../../../../apps/web/src/sitemap/feeds/subjects.ts) consumes `target` as the canonical
family and address and `views` as the currently offered names, intersected with current Account admission
for Account destinations. Preserve the original ID and metadata. A bare ID or label cannot supply an address.
The feed passes its composed native Access and route key to the reader. Verify the current destination in
`test/semantic/subject-page-feed-targets.test.ts` and publication with the production presentation profile
in `subject-page-http.test.ts`.

Native creation, identity labels, Global selection and selected rank changes, selected moderation, bulk retraction,
consent disclosure, account-agent labels, verification reversal and merge gates record bounded component deltas.
Proposals, unselected decisions, private Context activity, unchanged imports and physical expansion add no public
clock. Derived link moves carry original evidence through durable continuation metadata and request bounded repair.
The store owns all publication persistence and route-local CAS, claim, bootstrap, dependency and fanout ports.
Forward dependencies live with the source subject; reverse memberships and tombstones live with their owners.
Dependency producer events join the command's ordinary event array and commit with the native command, ledger and
forward deltas. The store's autonomous missing-proof request emits the registered local `repair_queued.v1` marker
through the ordinary command result. It carries no public transition time. Repair and Relay runners remain separate
integrations.

### Native publication transition cost

- Touches: affected component/dependency points, the subject publication point and immutable subject-local ledger;
  bounded source continuation metadata and the existing command outbox envelope.
- Bound: O(changed components × log N), within the native 512-fact cap and bounded selected slot. No subject-degree,
  history or dependent enumeration is added to native commands.
- Growth check: `test/semantic/subject-page-local-publication.test.ts`: `native publication transition and current proof cost excludes unrelated components and history`.
- Native outcomes: `test/semantic/publication-native-hooks.test.ts`: `every native public mutation records only its actual shown component transitions`.

### Current publication proof cost

- Touches: original gates and bounded descriptive labels, the two bounded current name/language slots and their
  candidate provenance and tuple fences, at most eight keyed current witness checks and public target gates.
  Each candidate check reads its latest statement identity through the indexed route/subject/candidate key; it
  does not fold the subject's relation degree or candidate history. Missing proof coalesces into one durable
  subject-home repair point.
- Bound: fixed per-witness work independent of subject degree and history, owner batches at most 256 and Content
  fence batches at most 100. A settled empty projection and missing time alone do not restart repair.
- Growth check: `test/semantic/subject-page-local-publication.test.ts`: `native publication transition and current proof cost excludes unrelated components and history`; `test/semantic/publication-native-hooks.test.ts`: `native publication cost diagnostics identify any degree-wide statement`.
- Metadata outcomes: `test/semantic/subject-page-local-publication.test.ts`: `publication original language follows current public names ranks fallback and unknown omission`;
  `test/semantic/publication-native-hooks.test.ts`: `publication language admission and rank priority use only currently disclosed selections`.

### Durable publication store cost

The first transition from zero visible Subjects checks for a complete original at the deferred source fence.
Only the affected home is read. Seek at most two physical keys in bootstrap order, including hidden Subjects.
A sole visible original must share the writer transaction with its create revision, erasure source commitment
and a completed generation-one Page with known evidence and a positive change position. This adds three
point probes and avoids a bootstrap command and the two fixed home-map reads around that command.
Dependencies and holder deliveries keep their ordinary ordering and current checks. A second birth on a
visible home never enters this trigger. Existing pending work and leases stay untouched.

A hidden neighbour, an early check or incomplete evidence keeps the normal bootstrap. The
[bootstrap checks](../../../test/semantic/subject-page-bootstrap.test.ts) exercise the mounted Book writer twice
on one home, its keyword dependency, legacy discovery, incomplete publication and serializable predicate locks.

- Touches: one route-led publication/lease/checkpoint range and at most 32 supplied repair or owner fanout keys.
- Bound: home-checked transactions, generation/version CAS and idempotent identities; no cross-home write or global
  reverse range. Live component dependency ranges lead with `(route, subject_id, component_key)`; live reverse
  ranges lead with `(route, owner_kind, owner_key)`. Both exclude retained removal tombstones. Committing an unfinished
  page releases its lease and makes the next page runnable immediately.
- Integration checks belong to the independent repair runner acceptance:
  `test/semantic/subject-page-repair.test.ts`: `durable publication repair advances a fixed combined key budget and settles`;
  `test/semantic/growth-subject-page-repair.test.ts`: `repair store and current witness reads remain bounded as unrelated state grows`.

Source original enrollment uses the delivered `identity_epoch_prearm_inverse` directory and locks its
native bridge before taking the Source bridge. The same released-home receipt covers the Source
forward ticket and admission inverse; Source readiness requires both. Retirement removes both under
the same open-bridge fence. The native admission ticket reader replaces the provisional declaration
on integration; Source PREPARATION receiving remains Source-owned. Existing original tickets are
re-enrolled before their summary can become clean after this directory binding is installed.
