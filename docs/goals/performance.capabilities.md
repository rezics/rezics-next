# Performance capability acceptance

This manifest maps the [Performance Goal](performance.md) to user cases across [public scope](../scope.md).
The [acceptance-gap report](../research/api-acceptance-gaps.md#definitions-and-fixtures-the-missing-cases-require)
owns the fixture contract names; [filtered-list Cost](../filtered-lists.md#cost) owns list budgets and scales.
This file owns acceptance scenarios and evidence limits, not durable bounds or product recovery rules. See the
[Kernel performance contract](../../services/kernel/performance-contract.md),
[Library performance contract](../../services/kernel/src/library/performance-contract.md),
[architecture](../architecture.md#modules-and-boundaries) and
[verification](../development/verification.md#native-growth-evidence) for those authorities. The Settings, Inbox
and Profile owners are linked from the [Performance Goal](performance.md). This is an acceptance specification,
not evidence that the capabilities have passed.

## One Subject before and after community adoption

The [cross-owner measurements](../development/performance/shared-subject-journeys.md) cover forum, encyclopedia
and reading as three peer journeys, plus independent reaction traffic. Open a cited public Character without a
Realm, follow its work link, adopt the same Subject in two Realms, compare inherited and local selections, correct
an approved fact and withdraw each dependency separately. Keep the original direct URL and evidence, language,
visibility, historical revision and each person's private state. A Realm adoption confers no Global editing right.

[Mounted reuse](../../services/kernel/test/community/character-reuse-http.test.ts) and
[source withdrawal](../../services/kernel/test/community/character-reuse-source-http.test.ts) own the visible
checks. [Joint arrivals](../../services/kernel/test/performance/shared-subject-http.test.ts) replay fixed-rate
visits during a chapter release, a reply and an editorial decision. Keep atomically acknowledged writes,
subsequent eligible visits, dependent-page freshness and publication drain separate. OpenSearch, browser
interaction, large populations and the independent single-A capacity controls require their own evidence.

## Product mix

Performance owns the arrival schedule, complete journey score and interference comparison. Each API owner
checks the returned state. Web owns visible feedback and navigation. Treat these shares as a hypothesis to
recalibrate from observed use. One original can issue several HTTP requests.

| Share per 100 actions | Product family | First [diagnostic](../../scripts/performance/README.md#product-journeys) |
| ---: | --- | --- |
| 35 | Feeds, threads and replies | Signed reader opens the same discussion with twenty replies |
| 25 | Wiki, Character and work pages | [Cited Character Overview](../../scripts/performance/README.md#character-overview) with 9 Global, 8 inheriting and 8 locally pinned visits |
| 15 | Books and chapters | Specific published chapter, language, revision and canonical bytes |
| 10 | Search | Two ordered Book pages with current evidence, then the chosen Detail |
| 10 | Votes, saves and follows | Distinct voters change and read back a private choice |
| 4 | Posts and replies | Publish, read as author, read as another member and replay |
| 1 | Catalogue and Wiki changes | Create a Book, read as author and replay the same command |

Score the complete Overview once per visit, including each mounted child. Preserve the expected closed
Collections result by scope. A successful page status cannot erase an unavailable discussion or a lost
work credit. Keep direct Detail, correction propagation and withdrawal as separate W1 evidence.

Compare the same originals on restored populations with default workers. Report first usable results,
complete journeys, admission, background debt and [freshness](performance.md#product-experience-and-freshness)
separately. Include every skipped or failed original. Repeat with distinct targets, reversed order, a cold
start, concurrent withdrawal and a delayed worker. An initial hot-key block cannot establish site capacity,
independent index visibility, a browser percentile or full coverage of these families. Keep all
[journey gaps](../development/performance/journey-status.md) open until qualified.

## Existing capability decisions

Decision: Published Log public lifecycle acceptance stays on the seven existing Log operation/growth/retention/source
suites and the five retained Search scope/work-context suites, plus affected Web log tests. Public reads keep the
immutable snapshot without current Source; FULL withholds `subject: null` on a changed Source. Retract hides the
snapshot from the public list immediately; replaying the original create receipt does not restore it. Growth uses 64/512/4096
with `scale` rows per population and a fixed selected neighbourhood; publish resolves one real subject and retract
uses the stored CAS revision. restoreExpired CAS-sets `restore_until`;
restoreHistorical retires the private session. Empty and post-drain sweeps use the default worker. Back href is
cursor-free My Logs; ordinary click uses history.back() only for this captured My Logs visit, log and current session,
otherwise the href. Native Auth-persona walks, phone/desktop/locale keyboard evidence and rendered 720-hour browser
retention stay with the controller-owned driver after integration. Verification.md keeps general check policy; these
suites and the deferred native walk live here and in Library owners. Fewest tests: extend those suites, complete
native-published-log-responses, and pin captured/direct/replaced-session Back on the existing mounted return scenario. A retired completed session clears
`completedAt` (`progress_session_check3`). FULL publication keeps the current public-account and `targetFields`
unions, including deleted/pending curator/log-account cases; Accounts optional contribution-attribution producer is
not in this checkout.

Executable scenarios, user-case acceptance and promotion require separate evidence. A scenario name alone proves
nothing; it becomes frozen with its executable acceptance. Existing frozen tests remain unchanged. Promotion requires
every applicable cell and exact scenario execution, zero skips/todos, real native Access, production HTTP/default
workers where relevant, and recorded revision evidence.

Decision: Label unique-key points and FULL assignment pages keep MATERIALIZED input, Access ROW-bounded index
range and `OFFSET 0`; prefix/FULL growth allow only that `OFFSET 0` fence and still refuse `LIKE`. FULL entry tiles
and active-session seeks drive one integer step from the MATERIALIZED request row that carries the subject-id
array, then a MATERIALIZED one-row point CTE inside LATERAL with that same fence, so a custom plan cannot
hash-join unnest into a Seq Scan or Bitmap Heap Scan of `library.entry` or `progress_session`. Auth setup does
not copy the host-scope `catalogue_only` URL into `process.env`, so Reylo keeps cached analysis when a real
`DATABASE_URL` is already present. Seeded frontends wait until `/auth/sign-in` redirects before signed-in probes.

Decision: pin the 17 first-public journey path IDs in one focused walk-source test; add no extra stories. A row can
pass only when its source is integrated into current dev; candidate runs remain failures. Record full source/dev
revisions and a per-row evidence JSON reference. Native, browser and growth evidence is the sole Goal walk
`bun services/auth/scripts/dev-stack.ts walk -- bun apps/web/scripts/first-public-journeys-walk.ts`.
The walk records actual integrated-dev results in this file; typing, local units and source integration alone cannot
pass a row. Content ce33 integrated `ea7dc5fe59`: signed-in paths resume on a stack that contains it. Issuer, JWKS
and launcher failures are recorded causes; this walk does not repair startup. A missing or failed cross-media seed
does not fail-rest the 17 paths: mixed anonymous P02/P17 and other seed-free surfaces still run on the admitted
stack, and each signed-in row records its own first unreached cause. Semantic owns importer
`Import transport request failed`. Native Web sign-in is `/auth/sign-in` (302 to Auth); Kernel probes the stack-ready
`GET /v1/definitions/active` and `GET /health` (there is no `GET /v1/definitions`); public Log list GET requires `accountId`. The walk source pin does not start
shared Vite. Fewest tests: `apps/web/tests/first-public-journeys-walk.test.ts` plus the walk itself.

Current correction: the two candidate worker stacks exceeded the shared 6 GiB check limit before hydration. Semantic
owns the startup-memory repair. Keep all seventeen browser journeys pending and advance the independent native
repairs and Auth retention group already assigned to this handle; resume the integrated browser walk when startup
is repaired. Candidate stack outcomes do not update the current-dev table.

## First-public journey evidence

The walk's path inventory and executable assertions define the 17 scenarios. It records results in local Markdown
and JSON instead of editing this manifest. Compare results on the exact integrated revision; setup that prevents a
scenario from running is not a pass or a reached product failure.

### Candidate walk setup attempts

The integrated-dev table above remains the last actual dev observation; neither worker-stack attempt below ran a
journey or seed, so neither changes a row result. Task source `df0953bf308bed5b43e1b3acf79c29ccbe89c3cb` targeted
base/dev revision `100b66159886575f852ea9d819c5b6d0058f7f58`. The candidate stack never reached the walk executable;
P01–P17, all personas, both viewports and all seeds were unstarted. The second attempt failed after 907 remote CPU
seconds with `remote-check: check exceeded its memory limit (6 GiB) while running the check command`; the same
failure occurred on the preceding attempt. Owner: shared remote-check infrastructure. Evidence:
`.temp/check-logs/329fcf97-436d-4af2-8e18-bd90f9b0334a.log` and
`.temp/check-logs/580a377f-b3c2-493e-9d08-08d7e7d3a476.log`. The current-dev table remains 0/17; no current-dev
persona, seed, elapsed journey time or per-row evidence was produced by these candidate checks.

## composed-discovery-cost

**User job:** Anonymous and Alice find light novels tagged harem with more than 1,000,000 words, and vegetarian
recipes cooking in 30 minutes or less; Alice excludes recipes she has cooked. Alice also submits the report's bulk
query selecting long harem light novels, follows bounded outcome pages, retries and cancels. Useful discovery pages
and bulk progress stay within the native budgets as unrelated data grows.

**Personas:** Anonymous; Alice using her own state/history; Bob with unrelated owner history; hidden-subject,
hidden-source, denied, valid suspended-bearer and empty controls from the report. Revoked credentials remain distinct
from a valid suspended bearer (`403 account_suspended`). Public output never borrows private owner authority.

**Released fixtures:** `words`, `classification`, `books`, `diet`, `recipes`, `personal`, `sources`, `privacy`,
from the shared versioned released fixture builder, using deterministic logical names mapped to actual created IDs.
No test-only definitions, private labels standing in for diet, or title matches standing in for Concepts.
Words exclude equality, unknown values, characters and edition pages. The combined book set is `{B-long}`;
form/tag alone is `{B-long, B-edge, B-characters}`. Quick vegetarian recipes are
`{R-quick, R-edge, R-cooked, R-other-cooked}`; Alice's supported not-cooked set is
`{R-quick, R-edge, R-other-cooked}`. The not-cooked predicate uses the common current-owner completed-session
leaf under Boolean `NOT`; it is request-owned over admitted Library Sources. Clearing R-cooked's entry retains its
session history, R-edge remains eligible through supported no-entry facts, and Bob's completion of R-other-cooked
does not affect Alice. Public catalogue, mounted Zone and TypeList definitions keep their public meaning.

| Surface cell                     | Scope and reason                                                                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalogue: direct catalogue      | Public book/recipe predicates use native Search. Owner history has no admitted Catalogue Source here, so private predicates are not exposed.                                     |
| Catalogue: prepared public plans | Expensive public predicates finish preparation and yield the same useful public sets; preparation resume remains covered.                                                        |
| Curated Collection               | Canonical browsing of `C-public` intersects its population; Alice may add the admitted owner predicate per request without changing the stored public Source or duplicate notes. |
| Everything without state         | Alice's request-owned owner query runs over her support union, including label/holding-supported no-entry subjects.                                                              |
| Own state                        | Intersect Alice's accepted state population with the same owner query; Bob's facts do not affect the result, and state inequality remains separately tested.                     |
| Mounted Zone                     | `Z-public` unions overlapping public mounts/scopes; stored reads do not inspect Alice's history. One composed page remains 16 reads and 128 total slots.                         |
| TypeList                         | Released Book and Recipe definitions remain public and shared; viewer history is not written into either installed TypeList.                                                     |

The checked-in catalogue release `packages/definitions/release/rezics.json` includes Book and Recipe types and the
`schema:wordCount` and `schema:suitableForDiet` properties. It does not embed the configured Zone documents.
Existing TypeList configuration makes that cell required. The released predicates are available to the public jobs;
private completion/history is admitted only through the request's current Library Source. Subject detail factual
projection belongs to its owner; this capability measures the configured list consumer.

**Decision for this increment:** adopt completed-session absence as `NOT` of current-owner completed-session
existence over an admitted eligible population. Bind it through curated, Everything and own-state Collection
consumers. Keep catalogue direct/prepared, Zone and TypeList filters public, and keep filtered bulk selection sealed
by its existing captured Source/filter/order manifest.

**Reserved frozen scenario names:** each applicable public job/cell and Alice owner job/cell is a separately named
native case, using `<job>/<surface>/<scenario>`. Jobs are `long-harem-light-novels`, `quick-vegetarian-recipes`,
`quick-vegetarian-not-cooked`, and `bulk-long-harem-light-novels`; surfaces are the explicit cells above.
An anonymous private-history request is a denied control, not a public personalized result.

| Scenario suffix                                                          | Required observable result                                                                                                                                                                |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `first-page`, `deep-page`, `sparse-page`                                 | Each direct catalogue, prepared public, direct owner and prepared owner plan returns an ordered useful page or genuine exhaustion; sparse work cannot hide behind short output.           |
| `composed-page-at-limits`                                                | Native mounted page admits 16 reads and 128 slots and holds every summed counted-unit ceiling.                                                                                            |
| `aliases-and-duplicates`                                                 | Canonical browsing emits each eligible subject once and charges original/terminal and duplicate work.                                                                                     |
| `unrelated-owner-history`                                                | Bob's growing history does not expand Alice's selected neighbourhood or disclose private facts.                                                                                           |
| `privacy-reduction-served-share`                                         | Grow reductions with population, acknowledge after actual repair; public served share never falls between scales.                                                                         |
| `preparation-frontier-resume`                                            | Interrupt and resume retained progress; reread at most one step, finish useful pages, and keep total work linear in relevant input.                                                       |
| `foreign-dependency-revoked-midway`                                      | Reauthorize current dependencies before disclosure; no stale permission survives preparation or cursor continuation.                                                                      |
| `hidden-control`, `denied-control`, `suspended-control`, `empty-control` | Safe native disclosure/error envelopes and genuine empty exhaustion obey the same work bounds.                                                                                            |
| `bulk-captured-population`, `bulk-retry-cancel-revoke`                   | HTTP admission is `202` with operation ID/Location, status/outcomes are `200`; exactly captured eligible subjects change once with bounded continuation and safe cancellation/revocation. |

**Measurement:** use 64, 512 and 4,096 for each independent axis in
[Three-scale checks](../filtered-lists.md#three-scale-checks): catalogue population, matching population, sparse
nonmatches, unrelated history, owner pools, aliases/duplicates, cursor depth and privacy reductions. Keep the selected
neighbourhood fixed. These scales override the report/library's older 1,000/10,000/100,000 examples for this capability.
Capture actual candidates (including rejects/lookahead/rereads), Access/dependency points, index/engine work,
examined/removed rows, shared blocks, statements, connections per backend, bytes and output slots with no budget slack.
Rows/statements/bytes remain constant in population, blocks logarithmic and engine work constant or logarithmic.
Use the linked Budgets for each page and preparation step, including shared privacy observation and linear total
preparation; wall time and a small returned array are insufficient evidence.

**Native acceptance command:**

```sh
bun run --cwd services/kernel check test/performance/composed-discovery-user-cases.test.ts
```

This file runs user jobs end to end through production HTTP and holds counted units with the shared harness.
Search retains direct catalogue/prepared public checks; Library and Commerce exercise request-owned owner predicates
through admitted Collection Sources; the `POST /v1/zones/{id}:readPage` owner retains the per-plan composed-page
check. Reuse their native plans and evidence rather than duplicate their checks or implement benchmark-only matching.

**Scenario links:** reserved names live in
`services/kernel/test/performance/composed-discovery-user-cases.test.ts` and
`services/kernel/test/performance/support/composed-discovery-matrix.ts`. Public jobs
`long-harem-light-novels` and `quick-vegetarian-recipes` execute on catalogue-direct, catalogue-prepared,
curated-collection, everything-without-state, own-state, mounted-zone and configured-typelist. Named cases cover
first/deep/empty pages, sparse Catalogue and unrelated owner-history growth at 64/512/4096,
composed-page-at-limits (16 reads, 128 slots), aliases-and-duplicates, preparation-frontier-resume,
foreign-dependency-revoked-midway, and hidden/denied/suspended/empty controls. The not-cooked request-owned job
exercises curated, Everything and own-state Collections while public Catalogue/Zone/TypeList definitions retain
their released predicates. Bound derivation is
`services/kernel/test/performance/support/composed-discovery-bounds.ts` and is computed before repair.

**Test choice:** Fewest tests: one HTTP/native helper per admitted public cell covering first/deep/empty together,
one request-owned not-cooked job across curated, Everything and own-state Collections, and the same released book
filter captured through each of those Collection Sources. Sparse Catalogue and unrelated history/owner growth stay
independent axes; one composed 16-read page, one alias/duplicate, one resume, one revocation and named controls
remain separate pins. Existing Library operation cases own confirmation, retry, cancellation and per-target outcomes.
Isolated Auth's
fork installs the ordinary History composition and product event catalogue (bun test preloads do not apply there),
binds the parent Kernel receipt ring to its Access pool, reports the original Access error on the child stream, and
settles acquired fixture resources on setup failure as well as completion. Released classification, diet, books and
recipes share one promise each and run on one editor stream so concurrent composed setup cannot double-create
subjects. Empty classification-ballot cleanup after Access lifecycle still emits a command event; the follow-up
is no-effect, and exact replay is receipt-only. Charge command/outbox/relay and that terminal no-effect, including
empty and repeated-empty/replay, in Rating's lifecycle-cleanup Cost under the original actor and current request
deadline. Derive preparation, rereads, discarded candidates and nested Access/engine producer costs from the
published per-read ceilings before any page assertion. Accounts producer corrections arrive through ordinary
`account-discovery-source` integration. An in-flight discovery generation whose allocated review owner is later
omitted as preparing retires rather than looping as unsupported kinds.

**Remaining evidence limits:** Native public cells at 64/512/4096 execute through that isolated Auth/Access/History
composition and the installed released fixture. `quick-vegetarian-not-cooked` and `bulk-long-harem-light-novels`
use the adopted current-owner completed-session and captured Library owner-query/libraryOperations contracts;
revision-qualified native, mounted/browser and security receiving remains open.
Privacy-reduction served-share grows hidden unrelated subjects and checks a nondecreasing served share for the
selected public job; it does not yet prove a production acknowledgement delay `τ`. Original/terminal alias uses
native `POST /v1/subjects:merge`; if identity publication is still preparing, that cell reports the producer
failure rather than a local matcher. Owner direct/prepared plans stay with Commerce. Native/browser/root
acceptance after integration still owns promotion. Filtered-bulk outcome and all receiving checks remain unrun in
this attempt; implementation and fixture typing do not establish those deferred proofs.

## private-follow-edge

**User job:** A seeded member follows a supported target, reads the private Following list and current target, pages,
returns from the target to the original list frontier, removes the original edge, and recovers the acknowledged
result on command replay. Empty exhaustion and other-member/anonymous views use their own authority.

**Personas:** Alice on her own follows; Bob with an empty or unrelated list; anonymous without a private edge.

**Decision for this increment:** complete the served Following outcome around the existing typed list/point
transport, FULL changed-Source withhold, frozen command frame, and history-state return. The native fixture now
drives Auth sign-in, served follow controls, acknowledged replay, private FULL reload and deep continuation,
departure/return to the same cursor and focused row, desktop and zh-Hans phone keyboard removal, session
replacement, a hidden Collection tombstone, and genuine empty exhaustion. The bounded-growth case holds 102
selected Subject edges fixed while unrelated Follow rows and shared receipt/outbox/write-basis history grow in
separate 64/512/4096 passes. Its evidence emits the exact native page SQL, dispatcher-derived positional binds,
plans, rows, buffers, statements and request/response bytes and checks them against the declared page work.

The concrete correction is in point FULL recovery: a contribution-attribution lookup can no longer replace
target: null after the repeated current-Source check withheld that target. Native/browser promotion remains with
the post-integration controller check; this worker completes its fixture and measurement code but does not claim
unrun native evidence. Fewest added pins: one contribution/withhold regression, the fixed-neighborhood growth
paths, and the missing native return/empty/session journey.

## native-notice-consumption

**User job:** A signed-in member receives an ordinary `thread_watch` notice from Content, reads All/Unread and the
native badge, opens the admitted thread-post destination, returns to the exact original Inbox range, acknowledges the
selected notice and sees badge/page readback. Available, withheld and system actors, sparse continuation and a genuine
empty Inbox keep their admitted presentation. Browser work stays inside one 20-row body, eight prior addresses, one
return receipt and one coalesced count per viewer episode as unrelated notices and visits grow.

**Personas:** Alice on her own Inbox; Bob with an empty or unrelated Inbox; anonymous without a private page.

**Released fixtures:** Content ordinary `thread_watch` production, recorded `notifications-inbox-thread-watch` and
empty envelopes, installed Auth sessions.

**Decision for this increment:** bind Content's closed page/count/acknowledgement and Accounts preference delivery;
complete the native-notifications fixture/journey; pin causal recovery on the existing Inbox suites plus consumption
stories. Fewest tests: keep inbox-read/page/native-triage/notice-detail/session-authority/pagination,
notifications-inbox, recorded-responses and consumption stories; extend `native-notifications.host.test.ts`; add one
browser-work pin at 64/512/4096 linking Content `growth-notice-inbox`. Native, browser and root acceptance remain
with integration.

**Native acceptance command:**

```sh
bun apps/web/scripts/focused.ts --private-network -- bun test tests/native/native-notifications.host.test.ts
```

Scenario names: ordinary `thread_watch` production through actual Auth at phone/desktop and supported locales;
All/Unread; lower-bound badge; keyboard return to the exact range; one-item and admitted-range acknowledgement;
unknown-command exact original recovery; validated receipt then failed page/count readback; mounted viewer/credential
replacement; genuine empty and sparse continuation. Nested examined rows/buffers/statements stay on Content
`growth-notice-inbox` list, disclosure and unread cases at 256/1024/4096.

## growth-harness

**User job and persona:** an owner Goal contributor measures engine work at three seeded scales independently of
machine speed, growing unrelated data/history separately from the selected neighbourhood.
**Released fixtures:** none of the report's vertical fixtures is needed by test support; use the harness's
production-shaped seeded populations and isolated native resources. Composed consumers supply the released fixtures
listed above rather than replacing them with synthetic definitions.
**Surface cells:** catalogue, curated Collection, Everything without state, own state, mounted Zone and TypeList
are all not applicable: this is test support with no list surface.

**Frozen scenarios already present in `test/support/growth.test.ts`:**

- `a primary-key point read passes constant rows and logarithmic blocks as the table grows`
- `an unindexed payload filter fails logarithmic rows and reports the table evidence`
- `restricting an unindexed filter to the hot partition routes still exposes partition scans`
- `measure counts request statements through the production pool`
- `a linear-in-change operation passes linear and fails constant bounds`

Reserve `counted-unit-ceilings-at-three-scales` for `growth-counters.test.ts`: examined/removed rows, shared blocks,
statements, request/response bytes, connections per backend and native counted units must be captured, attributed
and asserted at every scale. Independent background work is reported separately, with its own bounded statements.
See [Measured native units](../../services/kernel/performance-contract.md#measured-native-units) for the authoritative
unit and counted-ceiling interpretation.

**Native acceptance command:**

```sh
bun run --cwd services/kernel check test/support/growth.test.ts test/support/growth-counters.test.ts
```

The complete capability requires the command above; a file's presence is not a pass. Existing supporting suites are
inventoried below, not treated as a substitute.

## hot-path-bounds

**User job and personas:** contributors and owner Goals can audit every merged read, write, Access, validation,
projection, cleanup and job operation against a derived bound and an existing growth check. API callers, including
hidden/denied/empty cases, receive bounded native work even on deep pages and resumable jobs.
**Released fixtures:** no additional report fixture contract is introduced for the audit; each operation uses its
owner's native fixtures, with the eight released contracts above required wherever the discovery jobs participate.
**Surface cells:** catalogue, curated Collection, Everything without state, own state, mounted Zone and TypeList
are all not applicable per operation: this audit covers hot paths rather than another list surface.

**Scenario obligations:** `read-bound`, `write-bound`, `access-bound`, `validation-bound`, `projection-bound`,
`cleanup-bound`, `job-progress-bound`. Each requires an operation Cost row (or the current equivalent operation
subsection) identifying touches/anchors, a derived constant/logarithmic/change-proportional bound and a check that
exists. Include denied/empty/deep paths, replay and bounded resumable progress. Existing native scenario titles in
the following files remain frozen; these obligation names do not rename or replace them.
The Cost-table verifier's frozen cases include `a Cost table whose every row cites an existing check passes` and
`a citation of a missing file or of a name the file does not contain is refused and named`.
Cost citations resolve only to active `test`/`it` declarations with literal or supported template-literal titles; comments, unrelated strings, skipped tests and unresolved dynamic titles do not count.

**Native acceptance commands:** run `bun run --cwd services/kernel check test/support/growth-cost-table.test.ts`
and `bun run --cwd services/kernel check test/content/cost-table.test.ts` for Cost citation and current Content
producer-map validation. For each inventory row below, join its directory and each filename to form
workspace-relative paths; substitute those paths into the workspace command in groups of at most twelve files. Kernel uses `bun run --cwd services/kernel check <files>`;
Auth uses `bun run --cwd services/auth check <files>`; importer uses
`bun run --cwd services/importer check <files>`; conversion uses
`bun run --cwd packages/conversion check <files>`. Connected Imports uses
`bun run --cwd services/kernel check test/imports/growth-outcomes.test.ts`; this entry resolves its sibling
`services/kernel/test/imports/growth-driver.ts` and passes the frozen suite an absolute driver path. Explicit
hermetic command argv retains `env IMPORT_GROWTH_DRIVER=services/kernel/test/imports/growth-driver.ts bun test specs/imports-growth.test.ts`:
check-run/stack-run retain the assignment and resolve its repo-relative path on the admitted remote checkout
before the frozen suite receives it. A missing-driver verifier is red evidence only. These are capability commands
for future verification, not a claim that they ran in this specification change.

Inventory presence alone cannot prove every operation has a sound derivation or that its native driver passes.

### Board mapping at the reconciled source revision

For source `1e1c663655e7855e89f40045567721808024bddf`, Content's Board Cost rows name the actual source effect,
candidate upsert, descending and ascending candidate pages, four list orders, raw deep/empty/withheld cases,
rank refresh, public/Realm point reads and listings, and Realm/Global creation. The row-to-title test consumes the
existing Cost parser and its declared-test scanner. Raw candidate preparation and nested Access/Realm work remain
charged before output filtering; Realm point/list and creation paths retain their reached Semantic work. Native
execution for these declarations remains open until the original integrated-dev selections record this revision.
The exact producer/caller map and work-unit derivation live in the [Kernel performance contract](../../services/kernel/performance-contract.md#content-publication-source-map).

### Imports and lifecycle operation coverage

These obligations refine Done when 1, 3 and 4. The inventory below is supporting coverage, not a substitute for
the operation's derivation or measured native scenario. Importer and conversion suites live in `tests/`, not `test/`.

Decision: retain separate evidence for pure conversion, SQLite coordination and native public writes; retain Rating's
existing repair owner and pending producer boundary rather than supplying another implementation.

| Operation and authority                                                                                                                                                                                                          | Existing check                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Remaining acceptance obligation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Four pure converters: [conversion Cost](../../packages/conversion/README.md#cost-derivation) and [importer operation bounds](../../services/importer/README.md#operation-bounds-and-growth-evidence)                                | `packages/conversion/tests/{bangumi,vndb,wikidata,open-library}-growth.test.ts` and `logical-growth.test.ts`; fixed-input I/O interception, actual unrelated conversions and whole-return UTF-8 byte slopes                                                                                                                                                                                                                                                                                  | Preserve all four actual exports, independent unrelated-input and payload axes, supported field/byte boundaries and complete returns. Logical bytes and zero external I/O do not measure CPU or heap allocation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Acquisition, reconciliation, retained run history and public dispatch: [importer Cost](../../services/importer/README.md#cost)                                                                                                   | `services/importer/tests/dumps-growth.test.ts`, `record-cpu-growth.test.ts`, `importer-reconciliation-growth.test.ts`, `run-store-growth.test.ts`, `run-store-empty-growth.test.ts`, `importer-growth.test.ts`, `import-fetch-growth.test.ts`                                                                                                                                                                                                                                                | SQLite statement/returned-row counts and bound query plans retain their own units. Transport fixtures do not establish native Auth, Access or PostgreSQL work. Prove the connected flow through the root native driver.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Connected conversion/import: `specs/imports-growth-driver.ts`, native fixture `services/kernel/test/imports/growth-driver.ts`                                                                                                    | Preferred `test/imports/growth-outcomes.test.ts` resolves its sibling driver and runs frozen `specs/imports-growth.test.ts` with an absolute binding; `specs/support/verify-import-growth.ts` validates missing-driver refusal only                                                                                                                                                                                                                                                          | Preserve independently seeded catalogue/history scales 32/128/512 and field scales 1/8/64, parser accounting, indexed SQLite evidence, canonical PostgreSQL capture, actual envelopes and independent background attribution. Keep real converter, importer, Auth, Access and public API paths, attempt-owned native resources and per-scenario population replacement/reset semantics. Native acceptance remains open.                                                                                                                                                                                                                                                                                                                                                                    |
| Work retention: [Work cleanup and replay](../../services/kernel/src/work/README.md#installed-queue-controls-and-cleanup-replay), [writer retirement](../../services/kernel/src/work/README.md#native-workflow-writer-retirement) | `test/work/growth-retention.test.ts`: empty/short/full at 64/512/4096, eligible backlog, operations fanout 1/8/64, per-family cascade, payload-byte, mixed-max, unrelated payload, sparse/deep, two-batch sweep; `test/work/retention.test.ts`: eight families, mixed-max bytes, empty reselection, cancellation, surviving child/nonterminal/foreign, registered recovery before/after durable checkpoints with frozen cutoff/application, owned row/byte/fence readback and repeated empty | Deletion rows follow owned payload, admitted bytes and FK cascades, not selected workflow count. Growth pins `Cost.statements + Cost.controlStatements` to 1/7/14. Already-passing operations fanout stays distinct from complete cascade series. Recovery uses the production selector, frozen start snapshot and attempt-owned cleanup. Bound revision `e06e70f8c26d1f3175633ca1ecf08507f0ccd5b0` passed empty 0/1, short 90/5+2, full/backlog 107304/5+2, operations fanout 90/160/720, sweep 41868/10+4; selector Index Only Scan; background 0.                                                                                                                                                                                                                                       |
| Workflow status and step reads: [Work native IDs](../../services/kernel/src/work/README.md#workflow-status-and-step-reads) | `test/work/growth-work-client.test.ts` reads exact status and both step pages at 64/512/4096 units of unrelated history. | The supported reader uses the actual workflow ID and existing SDK indexes. The removed alias cannot resolve historical parent inputs. Owner command: `bun run --cwd services/kernel check test/work/growth-work-client.test.ts`. |
| Rating job continuation: [Rating Cost](../../services/kernel/src/rating/README.md#cost)                                                                                                                                          | `test/rating/growth-segment-job.test.ts`: segment, eligibility and re-key pages; `test/rating/segment-job.test.ts`: registered workflow, cursor replay and join/leave reversal                                                                                                                                                                                                                                                                                                               | Measure each delivered page at three scales, including interruption, replay and empty completion. Existing outcome checks and page size caps do not replace examined-work evidence.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Rating identity repair: [owner contract](../../services/kernel/src/rating/README.md#identity-repair) and [Cost](../../services/kernel/src/rating/README.md#cost-identity-repair-commit)                                          | `test/rating/identity-repair.test.ts`: pending/resume/empty terminal, later votes past the upper key, pending-event continuation plus handoff rollback; `test/rating/identity-repair-native.test.ts`: installed 64-page/empty terminal, redirect/competing/clear, replay/cancel/withdrawal, later_vote trigger, foreign preparing continuation, repeated-empty receipts, membership cap; `test/rating/realm-rank-repair.test.ts` rank convergence uses the injected seam only                | Seam `test/rating/growth-identity-repair.test.ts` measures commit/replay/rollback/cancel/withdrawal/empty/unavailable pending at 256/1024/4096 with 64 votes and 100 memberships. Installed `checkGrowth` in the same file uses Content-style native host plus `createInstalledIdentityRepairCommands` and Semantic `createIdentityRatingRepairProducer`; injected hold/complete cannot reprice that work. Native/growth execution stays with the dev verifier.                                                                                                                                                                                                                                                                                                                            |

Decision: pin complete installed retention cleanup with the four named native suites only (compact selector/migration
pins including observed-statement, rollback/replay and engine-envelope, registered interrupt/resume, and growth
empty/short/full/backlog plus independent family-count, single-copy payload-byte, mixed-max and sparse/deep series).
Native evidence stays open after typing. Seed all eight SDK families at 64/512/4096, derive deletion rows from actual
payload/FK cascade counts and admitted bytes rather than selected workflow count, and give each growth series its own
application and seed identities. Growth checks use folded capture; raw nested auto_explain notices from a 1,000-id
SDK delete exceed the 32 MiB and 20,000 retained-entry telemetry caps. Selector-plan notices come from acquired pool
clients. Payload tables share the 32,768-row planner floor so fanout 1/8/64 stays an indexed equality delete.
Cascade inserts pack by parent. Measured nonempty batches are five application statements plus two control. Payload
bytes use harness scales 1/8/64 mapped to admitted 1,024/8,192/65,536 because a growth scale cannot exceed 4,096.
Owned inventory is read after the measured capture. The installed finite `retireWorkflow(id, invocation)` overload is available; Auth
composes it with supported one-shot deletion. Integrated recovery evidence remains open. Explicit
Imports driver bindings use repo-relative paths in command argv, resolved on admitted remote checkouts; the frozen
suite receives an absolute path.

Decision: independently grow unrelated voters, same-voter retained withdrawal receipts and voter input at
256/1,024/4,096 while fixing the other axes at 256 and the selected nonempty page at the owner limit of 64;
empty completion grows later input beyond the admitted upper key. Installed growth uses the bound Semantic
producer and Content-style native host; injected hold/complete seam results stay a separate evidence class.

The repair growth suite reuses the outcome fixtures and delivered admission/selection/commit/cancellation commands.
For each measured step, at most 64 votes and 100 capped memberships feed a fixed number of full-key vote/winner
probes, at most three effects per vote, and fixed account, command, frame and receipt operations. Cancellation and
receipt replay touch fixed control rows; empty completion writes its own receipt. Examined rows and statements
therefore remain constant in each independent axis, and index blocks grow logarithmically. `checkGrowth` captures
actual native examined rows, blocks and statements, retaining background work and per-statement diagnostics.
Preparation and outcome reads remain outside measured commands; interrupted handoff verifies rollback before
resumption, and withdrawal verifies that repeated cancellation retains the prior checkpoint.

Seam series inject a page producer and cannot prove Semantic hold/complete. Installed series bind
`createIdentityRatingRepairProducer` through `installIdentityRatingRepairProducer` /
`createInstalledIdentityRepairCommands` and grow the same axes plus later input past the captured upper key.
Unavailable-producer stays pending with unchanged selection/checkpoint and no effects or receipt; local withdrawal
uses no producer. Native/growth execution is deferred to the dev verifier; typing is the worker gate.

Decision: fewest tests: extend identity-repair, identity-repair-native, growth-identity-repair and
realm-rank-repair; pin later-vote and pending-event handoff in those suites; no new stories.

Use these explicit groups through their existing workspace runners; each group contains at most twelve files.
These commands specify future acceptance, with no execution or promotion claim:

```sh
bun run --cwd packages/conversion check tests/bangumi-growth.test.ts tests/vndb-growth.test.ts tests/wikidata-growth.test.ts tests/open-library-growth.test.ts tests/logical-growth.test.ts
bun run --cwd services/importer check tests/dumps-growth.test.ts tests/record-cpu-growth.test.ts tests/importer-reconciliation-growth.test.ts tests/run-store-growth.test.ts tests/run-store-empty-growth.test.ts tests/importer-growth.test.ts tests/import-fetch-growth.test.ts
bun run --cwd services/kernel check test/imports/growth-outcomes.test.ts
bun run --cwd services/kernel check test/work/growth-retention.test.ts test/work/retention.test.ts
bun run --cwd services/kernel check test/work/growth-work-client.test.ts
bun run --cwd services/kernel check test/rating/growth-segment-job.test.ts test/rating/growth-identity-repair.test.ts test/rating/identity-repair.test.ts test/rating/segment-job.test.ts
```

The connected Imports command remains a separate acceptance group and runs through the owner-native fixture.
Any additional scenario suite belongs in its narrow owner's group, rather than an omnibus benchmark. Reuse a clean
successful result only when it covers the bound revision and exact scenario; preparation errors remain unavailable,
and assertion failures retain their native diagnostics. Broader acceptance runs after integration under the current
worker validation policy.

Cost assertions exclude database-engine invisible MVCC versions; ordinary design-visible traversal still counts.

### Auth workflow retention

The [Auth owner derivation](../../services/auth/README.md#workflow-history-retention)
admits at most 1000 raw workflow keys through the supported SDK
`openWorkflowStatusScan` / `readWorkflowStatusScanPage` producer and persists that
continuation across native maintenance ticks. This permits O(H) complete sweeps while
bounding every page, including all rejected candidates and pending consumers.
Fewest tests: extend the two existing growth suites, retention causal cases and SDK
binding cases; use the existing genuine erasure fixture and consumable target helper.
Do not substitute returned counts or a callback stub for retirement-body work.
Pin shared-invocation funded close, `maintainWorkflowOnce` payload deletion, unavailable funded
admission and same-identity replay on the existing binding suite. Auth does not
query `auth_dbos.workflow_status`; producer inclusive `completed_at <= createdBefore`
eligibility is received as-is.

Frozen full/short, zero-eligible and drain/repeated-empty titles remain in the Auth
inventory. Each independently grows workflow rows, old-created/recent-completed
terminal history, request bindings and irrelevant accounts/custody roles at 256/1024/4096. The
full/short registered maintenance path consumes actual registration results and an
HTTP revoke request, closes native writers, deletes payload/FK families and verifies
raw absence. Missing consumer custody stays pending. Timestamp ties, late inserts
inside the captured upper key, 60-page continuation, original-cut recovery,
interruption and replay stay causal cases; old synthetic technical bindings have no
source proof and must be retained. Personal closure passes the same `AuthRetentionInvocation` to
`closeAuthSdkWriters` and the installed `retireWorkflow(id, invocation)` overload.
Default whole-operation lifetime is 60 seconds, at most one admitted SDK attempt per
closure (ceiling 8). Explicit caller deadlines/signals are preserved through every copy,
receipt reread and deletion. Retention admits raw slots before effects; actual examined
keys and SDK success/error attempts/failed-dispatch entries remain on its snapshot.
Failed reservations and outer replay retain their charges. Replays in the same operation
spend another admitted page; later ticks separately admit work at the persisted frontier.

Technical and personal deletion both compose the installed `maintainWorkflowOnce` capability
against the bound native pool and exact restore/fence identity. Add native FK, Auth recorder,
request-consumer/trigger work and the admitted 139-artifact/10 MiB, 16-role personal expansion.
After physical absence the native inventory is cleared atomically with its zero row/byte
counts; the original consumer commitment and permanent fence survive. The legacy one-argument
SDK overload is not the installed Auth maintenance path. Scan/state/fence pool acquisition
has no wall-clock bound; every reached statement remains in the owning capture.

Decision: extend the existing application, binding, fence, retention and two growth suites
only. The changed technical-deletion assertion now expects per-ID one-shot native work and
a lost first-ID reply leaves the second ID for replay. Existing custody, terminal and source
assertions remain. Full captures use folded native accounting to retain all rows, nested
statements, buffers, bytes and background attribution without raw telemetry truncation.
Worker source verification is Auth typing only; all named native/growth selections still
require integrated execution with source-revision-qualified evidence.

Run through the Auth owning runner:

```sh
bun run --cwd services/auth check test/retention-application.test.ts test/retention.test.ts test/growth-retention.test.ts test/growth-empty-retention.test.ts test/sdk-retirement-binding.test.ts test/sdk-retirement-fence.test.ts
```

Acceptance remains open until integrated native execution records its source revision,
exact command, independently seeded axes, foreground and background statements/plans,
examined rows, hits/reads and request/response bytes, including every consumer, closure,
FK and request trigger in the original operation context. Raw pages, not deletion
counts, price empty work. Test existence and clean typing provide no native pass.
Personal closure accounts failed funded attempts and resumes the original writer
identity after uncertain COMMIT; timeout never proves absence. The pinned scan producer
issues one query to open a sweep and one query for a nonempty captured upper key; a
null upper key issues none. The installed plain `pg.Pool` adds no application retry
loop. Charge failed dispatch and any outer Auth/DBOS re-execution to the real operation;
connection acquisition and elapsed time remain unbounded. Selection uses the received
scan producer; no Auth-owned SDK SQL or synthetic fence is supplied here.

### Control-plane operation coverage

[Delivery](../../tools/goal/README.md) retains implementation and process/container cleanup authority. Its current
Cost derivations approve the following mappings. Each operation keeps one Cost-compatible native mapping.
Do not infer a new runtime feature from missing measurement.

| Operation and owner derivation                                                                                                                                                                            | Exact existing check                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Evidence limit and required owner scenario                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Running-attempt count](../../tools/goal/README.md#cost-running-attempt-count): one indexed count, proportional to running entries rather than settled history                                            | `tools/goal/src/capacity-wait.test.ts`: `a start waiting for host capacity counts running attempts with one indexed query, without reading every attempt body`                                                                                                                                                                                                                                                                                                                     | Fixed running sets 0/1/10/100 cross settled histories 10/100/1000 and payloads 128/1024/8192 bytes. Captures actual store executions, aggregate counts, zero body decoding and index/schema evidence; native captured-SQL replay bounds VM steps and zero fullscan steps independently of history. Indexed rows examined and physical page/byte work are unavailable; aggregate rows are not examined rows. Delivery submits the integrated check through shared admission and reuses the exact successful result. |
| [Backlog run](../../tools/goal/README.md#cost-backlog-run): indexed active counts, stopped-task/latest-event reads and directory entries; at most four dispatches and twenty cancellations per Goal       | `tools/goal/src/backlog.test.ts`: `an uncommitted interrupted claim returns to the ready backlog and dispatches once`; `an interrupted claim whose dispatch already committed archives onto the existing task once`; `stopped tasks are cancelled at most twenty per Goal per run, oldest first, with one event per owner`. `tools/goal/src/backlog-growth.test.ts`: `backlog growth tracks indexed history, input-proportional directory entries, and dispatch/cancellation caps` | The native scenario scales settled task/event history at 100/1,000/5,000 with fixed selected work, stopped tasks at 1/10/30, and ready entries at 4/8/12. It records SQLite executions, returned rows, decoded JSON bytes, directory enumerations and returned entries; query plans and returned rows do not measure physical scans. Empty backlog and duplicate-free cap continuation are included. Stopped work follows stopped population; directory work follows returned entries.                             |
| [Manager-host reads](../../tools/goal/README.md#cost-active-reads-snapshots-and-orphan-recovery): active state ranges, full task/attempt event keys, versioned decoding and current-attempt orphan probes | `tools/goal/src/host-db-reads.test.ts`: host sweep, snapshot reuse/external invalidation and empty/repeated active reads; `tools/goal/src/orphan-sweep-growth.test.ts`: command/host growth and settled recovery replay                                                                                                                                                                                                                                                            | Adopted three-scale mappings retain byte/returned-row evidence separately from actual Bun SQLite statement runs, VM instructions, fullscan steps and sorts. Index-row visits remain explicitly unavailable. Raw engine/SQL diagnostics accompany the two-file owning group; successful bound-revision acceptance is still required through normal shared admission.                                                                                                                                                |
| [Attempt container cleanup](../../tools/goal/README.md#worker-container-cleanup): exact-label listing and removal of returned attempt-owned IDs                                                           | `tools/goal/src/worker-containers.test.ts`: exact-label fixture; `tools/goal/src/worker-containers-native-growth.test.ts`: native fixture and lifecycle observations                                                                                                                                                                                                                                                                                                               | Foreign attempts grow from 1/10/100 with two selected containers fixed; selected counts separately vary across 1/4/16. The scenario checks exact identities, empty and replayed cleanup, and partial removal resumed by the same attempt. It records Docker CLI requests and returned/removal IDs; daemon-internal examined work is unavailable, so the Cost bound covers selected removals and makes no daemon scan or index claim. Acceptance requires zero skips.                                               |

The host-read owning group also retains native diagnostics for an existing all-task host maintenance scan outside
the mapped candidate/event reads; Delivery owns that outstanding bound. Bounded mapped reads do not prove a
constant-work complete host sweep.

The existing supporting group is `bun test tools/goal/src/capacity-wait.test.ts tools/goal/src/backlog.test.ts
tools/goal/src/host-db-reads.test.ts tools/goal/src/orphan-sweep-growth.test.ts tools/goal/src/worker-containers.test.ts`.
Delivery must submit applicable evidence through its owning runner and normal shared admission. This group does not
establish a successful run. The owner must identify any conditional skips;
complete capability acceptance requires zero skips and honest unavailable-counter attribution.

### Existing tracked Cost-table and growth inventory

Discovered with `git ls-files '*cost-table.test.ts' '*growth*.test.ts'`; filenames below are relative to the named
workspace (root for `specs`). This includes growth suffixes as well as `growth-` prefixes and retains every existing
suite, including harness diagnostics. The tracked Cost-table checks are the Kernel support citation parser and the
Content producer-map verifier.

| Workspace / directory                   | Existing test filenames                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/conversion` / `tests`         | `bangumi-growth.test.ts`, `logical-growth.test.ts`, `open-library-growth.test.ts`, `vndb-growth.test.ts`, `wikidata-growth.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `services/auth` / `test`                | `growth-auth-rate.test.ts`, `growth-auth-schedules.test.ts`, `growth-barrier-proofs.test.ts`, `growth-bounded-sessions.test.ts`, `growth-client-reduction-natural.test.ts`, `growth-client-reduction.test.ts`, `growth-consent-erasure.test.ts`, `growth-consent-issuance.test.ts`, `growth-credential-effects.test.ts`, `growth-current-consent.test.ts`, `growth-erasure-indexes.test.ts`, `growth-pages-reads.test.ts`, `growth-passkeys.test.ts`, `growth-protocol.test.ts`, `growth-provisioning-evidence.test.ts`, `growth-recovery-delivery.test.ts`, `growth-recovery-establishment.test.ts`, `growth-registration-operator-workflows.test.ts`, `growth-retention.test.ts`, `growth-revoke-maintenance.test.ts`, `growth-session-proof-capability.test.ts`, `growth-sessions.test.ts`, `growth-signing-retention.test.ts`, `growth-verification.test.ts`, `growth-website-refresh.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `services/importer` / `tests`           | `bindings-growth.test.ts`, `dumps-growth.test.ts`, `import-fetch-growth.test.ts`, `importer-growth.test.ts`, `importer-reconciliation-growth.test.ts`, `record-caps-growth.test.ts`, `record-cpu-growth.test.ts`, `record-store-growth.test.ts`, `request-backing-growth.test.ts`, `run-store-empty-growth.test.ts`, `run-store-growth.test.ts`, `run-store-native-keys-growth.test.ts`, `sqlite-growth.test.ts`, `vndb-archive-limits-growth.test.ts`, `vndb-chunk-growth.test.ts`, `vndb-tables-growth.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `services/kernel` / `test/access/gates` | `growth-admission.test.ts`, `growth-discovery.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `services/kernel` / `test/access`       | `growth-account-agent-effect.test.ts`, `growth-account-handle-read.test.ts`, `growth-account-public-views.test.ts`, `growth-account-realms.test.ts`, `growth-active-account-page.test.ts`, `growth-agent-page-lookup.test.ts`, `growth-agent-pages.test.ts`, `growth-agent-verification.test.ts`, `growth-anonymous-resource-authorization.test.ts`, `growth-auth-barriers.test.ts`, `growth-auth-credential-capability.test.ts`, `growth-auth-session-capability.test.ts`, `growth-authenticate.test.ts`, `growth-bootstrap-governance.test.ts`, `growth-command-admission.test.ts`, `growth-commands.test.ts`, `growth-committed-continuation.test.ts`, `growth-creation-manifest.test.ts`, `growth-durable-initiator-capture.test.ts`, `growth-durable-initiator.test.ts`, `growth-evaluator.test.ts`, `growth-governance-reach.test.ts`, `growth-grant-routes.test.ts`, `growth-handle-retirement.test.ts`, `growth-membership-inverse-bootstrap.test.ts`, `growth-membership-inverse.test.ts`, `growth-native-account-bindings.test.ts`, `growth-native-membership-work.test.ts`, `growth-open-interval-history.test.ts`, `growth-operator-cursor.test.ts`, `growth-operator-fencing.test.ts`, `growth-operator-reinstatement.test.ts`, `growth-operator-transfer.test.ts`, `growth-organization-close.test.ts`, `growth-organization-creation.test.ts`, `growth-organization-speakers.test.ts`, `growth-permission.test.ts`, `growth-preferences.test.ts`, `growth-public-identity-read.test.ts`, `growth-rate-tier.test.ts`, `growth-rating-counter.test.ts`, `growth-recovery-completion.test.ts`, `growth-registration-proof.test.ts`, `growth-reinstatement.test.ts`, `growth-resource-authorization-page.test.ts`, `growth-resource-authorization.test.ts`, `growth-resource-role-held.test.ts`, `growth-revocation-lifecycle.test.ts`, `growth-share-reach-consent.test.ts`, `growth-suspension.test.ts`, `growth-workflow-approvals.test.ts`, `growth-write-rate-chunk.test.ts`, `growth-write-rate-route.test.ts`, `growth-write-rate.test.ts`, `membership-work-growth.test.ts` |
| `services/kernel` / `test`              | `anonymous-receipts-growth.test.ts`, `check-growth-rerun.test.ts`, `growth-command-wait.test.ts`, `growth-command.test.ts`, `growth-effects.test.ts`, `growth-events.test.ts`, `growth-projection.test.ts`, `growth-request.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `services/kernel` / `test/commerce`     | `growth-orders.test.ts`, `growth-payouts.test.ts`, `growth-transactions.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `services/kernel` / `test/community`    | `growth-ban.test.ts`, `growth-join.test.ts`, `growth-membership-history.test.ts`, `growth-membership.test.ts`, `growth-publication.test.ts`, `growth-realm.test.ts`, `growth-sitemap.test.ts`, `growth-space-address.test.ts`, `growth-space.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `services/kernel` / `test/content`      | `board-read-growth.test.ts`, `cost-table.test.ts`, `growth-board-sorts.test.ts`, `growth-lifecycle.test.ts`, `growth-media-erase.test.ts`, `growth-media.test.ts`, `growth-notice-inbox.test.ts`, `growth-notices.test.ts`, `growth-reactions.test.ts`, `growth-reports.test.ts`, `growth-sitemap.test.ts`, `growth-subject-threads.test.ts`, `growth-threads.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `services/kernel` / `test/imports`      | `growth-outcomes.test.ts`, `growth-warmups.test.ts`, `identity-growth.test.ts`, `media-boundary-growth.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `services/kernel` / `test/library`      | `collection-source-native-growth.test.ts`, `entry-due-store-growth.test.ts`, `growth-bulk-outcome-page.test.ts`, `growth-canonical-source.test.ts`, `growth-collections.test.ts`, `growth-curator-list.test.ts`, `growth-listing.test.ts`, `growth-maintenance-history-page.test.ts`, `growth-maintenance-session-page.test.ts`, `growth-members.test.ts`, `growth-personal-reads.test.ts`, `growth-personal-writes.test.ts`, `growth-preparation-native-reader.test.ts`, `growth-published-logs.test.ts`, `growth-sessions.test.ts`, `growth-sitemap-discovery.test.ts`, `growth-sitemap.test.ts`, `label-assignment-growth.test.ts`, `label-assignment-lifecycle-growth.test.ts`, `shelf-active-growth.test.ts`, `shelf-page-activity-asc-growth.test.ts`, `shelf-page-activity-desc-growth.test.ts`, `shelf-page-created-asc-growth.test.ts`, `shelf-page-finished-asc-growth.test.ts`, `shelf-page-finished-desc-growth.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `services/kernel` / `test/presentation` | `growth-pages.test.ts`, `growth-profile-routes.test.ts`, `growth-profiles.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `services/kernel` / `test/rating`       | `growth-aggregate-read.test.ts`, `growth-aggregate.test.ts`, `growth-figures-statistics.test.ts`, `growth-own-votes.test.ts`, `growth-prior-epoch.test.ts`, `growth-public-figure.test.ts`, `growth-segment-job.test.ts`, `growth-votes.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `services/kernel` / `test/search`       | `growth-facets.test.ts`, `growth-indexing.test.ts`, `growth-query.test.ts`, `growth-rating-query.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `services/kernel` / `test/semantic`     | `growth-aggregate-disclosure.test.ts`, `growth-definitions.test.ts`, `growth-deletion.test.ts`, `growth-identity-contract.test.ts`, `growth-inverse-pages.test.ts`, `growth-item-identity-version.test.ts`, `growth-key-reemit.test.ts`, `growth-lifecycle-state.test.ts`, `growth-private-statements.test.ts`, `growth-reads.test.ts`, `growth-relation-facet-rebuilds.test.ts`, `growth-relation-facet-source.test.ts`, `growth-relations.test.ts`, `growth-scope-leaf-evidence.test.ts`, `growth-search-source.test.ts`, `growth-sourced-writes.test.ts`, `growth-subject-page-candidates.test.ts`, `growth-subject-page-repair.test.ts`, `growth-subject-pages.test.ts`, `growth-subject-reference.test.ts`, `growth-subjects.test.ts`, `growth-terminal-identity.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `services/kernel` / `test/support`      | `growth-background.test.ts`, `growth-bound.test.ts`, `growth-bytes.test.ts`, `growth-calibration.test.ts`, `growth-capture.test.ts`, `growth-catalog.test.ts`, `growth-cost-table.test.ts`, `growth-cost.test.ts`, `growth-dbos-vacuum.test.ts`, `growth-determinism.test.ts`, `growth-load.test.ts`, `growth-model.test.ts`, `growth-nested-capture.test.ts`, `growth-plans.test.ts`, `growth-profile-read.test.ts`, `growth-profile.test.ts`, `growth-report.test.ts`, `growth-rule.test.ts`, `growth-scale-cap.test.ts`, `growth-schedule.test.ts`, `growth-seed.test.ts`, `growth-shadow.test.ts`, `growth-vacuum.test.ts`, `growth-warmup.test.ts`, `growth.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `services/kernel` / `test/work`         | `growth-retention.test.ts`, `growth-work-client.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `services/kernel` / `test/zones`        | `growth-membership.test.ts`, `resource-growth.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `.` / `specs`                           | `imports-growth.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
