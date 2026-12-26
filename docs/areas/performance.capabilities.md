# Performance capability acceptance

Start with the outcome a person needs. Choose a diagnostic that reaches the
right state, then obtain the owner’s evidence for the complete result and
measure the native work. The [Performance brief](performance.md) defines
capacity and freshness. [Public scope](../scope.md) controls exposure.
This page describes what to verify. It does not declare a release pass.

| Question | Where to look |
| --- | --- |
| Can the same Character be used in several communities? | [Shared Subject](#one-subject-before-and-after-community-adoption) |
| Do simultaneous readers and authors still finish? | [Product mix](#product-mix) and [journey ledger](../development/performance/journey-status.md) |
| What happened in a signed-in visit? | [Seventeen diagnostic paths](#first-public-journey-evidence) and [owner acceptance](#existing-capability-decisions) |
| Does the query preserve the user’s private state? | [Discovery cases](performance/discovery.md), [Following](#private-follow-edge) and [Inbox](#native-notice-consumption) |
| What happens as unrelated data or retained history grows? | [Growth harness](#growth-harness), [operation coverage](performance/operations.md) and [lifecycle work](performance/lifecycle.md) |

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

Score the complete Character Overview once per visit, including each mounted child. Preserve the expected closed
Collections result by scope. A successful page status cannot erase an unavailable discussion or a lost
work credit. Keep direct Detail, correction propagation and withdrawal separate in the journey ledger.

Compare the same originals on restored populations with default workers. Report first usable results,
complete journeys, admission, background debt and [freshness](performance.md#product-experience-and-freshness)
separately. Include every skipped or failed original. Repeat with distinct targets, reversed order, a cold
start, concurrent withdrawal and a delayed worker. An initial hot-key block cannot establish site capacity,
independent index visibility, a browser percentile or full coverage of these families. Keep all
[journey gaps](../development/performance/journey-status.md) open until qualified.

## First-public journey evidence

The [path catalogue](../../apps/web/scripts/first-public-journeys-paths.ts)
and [browser walk](../../apps/web/scripts/first-public-journeys-walk.ts)
diagnose Settings, Accounts, Inbox and Library. The P01–P17 paths below
are separate from the runtime ledger’s product and capacity decisions.
A path can reach a page without changing the intended record.

Use the [seeded stack](../development/stack/walks.md#seeded-journey-walks)
with the required native and browser admission. Run from the repository root.

```sh
bun services/auth/scripts/dev-stack.ts walk -- bun apps/web/scripts/first-public-journeys-walk.ts
```

1. Record the full tested source, integrated `dev` revision and common
   ancestor. Only three present, identical values can supply a current-dev
   observation. A branch tip or earlier ancestor does not qualify.
2. Check stack startup, issuer, Kernel health, `GET /v1/definitions/active`,
   the Web `/auth/sign-in` redirect, seed and public `/en` hydration separately.
   Keep the first actual failure. An unavailable seed may still allow
   independent visits and anonymous portions of P02 or P17. The public Log
   list requires a known `accountId`.
3. Inspect the local JSON and Markdown reports under `.temp/performance-walk/`.
   Keep credentials, account data, private URLs and raw outputs out of Git.
   Retain the revision, path ID, tested persona, actual actions and readback,
   desktop and phone evidence, elapsed time and first wrong result. The
   [table formatter](../../apps/web/scripts/first-public-journeys-table.ts)
   summarizes a run without rewriting this page.
4. `OBSERVED` means both screens completed the diagnostic on current dev.
   Confirm the actual controls and assertions in that revision. A failed
   action on either screen blocks the observation. `FAIL-unreached` marks
   a missing prerequisite or unstarted path. For `FAIL`, distinguish the
   revision check from a reached product failure. A missing row supplies
   no positive evidence. A row duration may include both devices and setup.
   Use separate workload timings for percentiles.

### What completes each journey

The following are the required results, including checks beyond the walk.
Use separate authenticated contexts for distinct people. Verify reader
identity directly, including a genuinely signed-out context. A persona label
or a public URL opened in a signed-in browser cannot prove anonymity.

| ID | Owner | Required user outcome |
| --- | --- | --- |
| P01 | Settings | Edit Profile, save and read back the private value. Leave and return with the right draft and focus. |
| P02 | Accounts | Save public fields and view flags. Read the same profile as owner, another member and anonymous under current disclosure. |
| P03 | Accounts | Page the managed-account directory, open an admitted account and return to the exact range and focused row. |
| P04 | Accounts | From Settings reach trusted Auth security controls and return with the current session. |
| P05 | Accounts | Complete the admitted rename through Auth and return to the current identity. Reaching the form is only a navigation check. |
| P06 | Accounts | Complete the authorized deletion and recovery scenario on an isolated test identity. Opening the deletion route alone leaves the result unresolved. |
| P07 | Accounts | Sign out, verify the destination and loss of private access, then resolve an uncertain response from the current session read. |
| P08 | Accounts | Choose an eligible verification subject, submit, revisit and withdraw that exact request. Return to Safety with current status. |
| P09 | Inbox | Change notification preferences, save, verify, reset and reread compulsory kinds and current admission. |
| P10 | Settings | Save spoiler and suitability choices, reread them, reset and verify native defaults. |
| P11 | Settings | Save a per-Type layout override, reread it, remove it and verify the resulting default. |
| P12 | Settings | Change an admitted Collection’s privacy, reread it and recover a version conflict on that same row. |
| P13 | Inbox | Visit an admitted notice destination, return to the exact range, acknowledge it and verify the unread badge. |
| P14 | Accounts | Follow, page, visit and return to the captured frontier. Remove the same edge and recover the acknowledged replay. |
| P15 | Library | Create or choose a label, assign it, read the FULL assignment and shelf, then remove that assignment and verify. |
| P16 | Library | Page the active shelf, visit a session target and return. Complete or retire the session and verify the updated shelf. |
| P17 | Library | Publish a Log, read the snapshot as owner, member and anonymous, retract, undo an eligible retraction and return to the private My Logs frontier. |

### Candidate walk setup attempts

Two earlier candidate attempts at `df0953bf308bed5b43e1b3acf79c29ccbe89c3cb`
against `100b66159886575f852ea9d819c5b6d0058f7f58` exceeded a 6 GiB check
limit before the walk began. The second consumed 907 remote CPU seconds.
Neither reached a seed, persona or device. There was no elapsed journey
time or revision-qualified row to carry forward. The historical resource
limit does not set current placement.

## Existing capability decisions

Use the owner’s native HTTP and mounted assertions for every applicable
scenario, including real Access, the normal worker and actual Auth where
required. Record the integrated revision, command, fixture, effects, omissions
and failures. Qualifying a scenario requires its exact assertions without
skips or todos. Keep functional, growth, browser and capacity results
independent. The [walk tests](../../apps/web/tests/first-public-journeys-walk.test.ts)
check the diagnostic itself.

### Labels and the active shelf

For P15 and P16, follow [Labels](../library/labels.md) and
[Continue](../library/continue.md). Check unique-key resolution, FULL
assignment pages and the active session seek. Keep submitted keys in
materialized input. Bound the Access index range. The
[prefix](../../services/kernel/test/library/label-prefix-growth.test.ts)
and [FULL](../../services/kernel/test/library/label-full-growth.test.ts)
plan checks allow the `OFFSET 0` fence and reject `LIKE`. Follow one
integer step through the materialized request and a one-row lateral point
lookup. Verify that the selected pages avoid a broad hash join or scan of
`library.entry` or `progress_session`.

### Published Log recovery

For P17 use the [Library contract](../../services/kernel/src/library/performance-contract.md)
and [mounted response checks](../../apps/web/tests/native/native-published-log-responses.host.test.ts).
A public snapshot remains immutable even when the current Source changes.
In FULL disclosure the changed subject is withheld as `subject: null`.
Respect the current public account and target fields, including pending
or deleted accounts. Retraction hides the Log immediately. Replaying its
creation receipt cannot republish it.

Capture the original My Logs visit, Log and session. Use history Back only
for that matching return. Keep the fallback URL free of the private
cursor. Check direct entry, session replacement, supported locales,
keyboard, both screen sizes and the 720-hour retention boundary separately.

For [native bounds](../../services/kernel/test/library/published-log-operation-bounds.test.ts)
include reached Source, Semantic, Follow summary and public-account work,
actual and maximum Subject IDs, aborted attempts and the original remaining
deadline. SQL leaves contribute zero engine requests and witness keys.
At [64, 512 and 4,096](../../services/kernel/test/library/growth-published-logs.test.ts),
fix the selected neighborhood, publish a real Subject and retract with the
stored revision. Check expired and historical restore cases separately.
Retiring a completed session clears its completion time. Include empty and
post-drain [retention sweeps](../../services/kernel/test/library/published-log-retention-growth.test.ts)
with the default worker.

## Private Follow edge

For P14 verify Alice’s own list and point read, Bob’s unrelated or empty
list and refusal of anonymous private reads. Use the supported Follow
command, capture the exact edge, reload FULL and continue beyond the
first page. A changed Source withholds the target while retaining the
edge. Contribution attribution cannot restore a withheld `target: null`.
Check the Web list and point bindings independently.

The [mounted journey](../../apps/web/tests/native/native-following.host.test.ts)
covers sign-in, served controls, replay, departure and return to the same
cursor and focused row, keyboard removal on desktop and a Simplified
Chinese phone, session replacement, a hidden Collection tombstone and
genuine exhaustion. The [native growth case](../../services/kernel/test/library/following-kind-growth.test.ts)
holds 102 selected Subject edges fixed while separately growing unrelated
follows and receipt, outbox and write history at 64, 512 and 4,096.
Retain actual SQL, positional bindings, plans, examined rows, buffers,
statements and bytes against the [operation budget](../../services/kernel/src/library/performance-contract.md#follow-operation-composition).

## Native notice consumption

For P13 use ordinary Content `thread_watch` delivery, Accounts preferences,
real Auth, the recorded `notifications-inbox-thread-watch` envelope and
a genuinely empty Inbox. Alice reads All, Unread and the native lower-bound
badge. Open an admitted thread post and return by keyboard to the exact
range. Acknowledge one item or an admitted range. Verify the page and
badge after the receipt, including a lost command response or failed
follow-up read. Bob’s unrelated Inbox and anonymous denial stay independent.

Check available, withheld and system actors, sparse continuation, replaced
credentials, both devices and supported locales. Keep browser work to one
20-row body, eight previous addresses, one return receipt and one coalesced
count per viewer episode as unrelated notices and visits grow at 64, 512
and 4,096. The [Content growth cases](../../services/kernel/test/content/growth-notice-inbox.test.ts)
measure list, disclosure and unread work at 256, 1,024 and 4,096.

```sh
cd apps/web && bun scripts/focused.ts --private-network -- bun test tests/native/native-notifications.host.test.ts
```

## Composed discovery cost

A reader’s long-Book filter should work across catalogue, a configured
TypeList, a Zone and Collections. A private completed-session predicate
must remain owner-scoped. Use the [discovery matrix and bulk checks](performance/discovery.md)
for the exact fixtures, eligible sets, preparation, privacy controls,
continuation and evidence limits.

## Growth harness

Use [the shared native API](../../services/kernel/test/support/growth.ts)
and [growth contract](../../services/kernel/performance-contract.md#growth-checks)
on an isolated migrated database. Declare bounds before running. Grow
unrelated population, retained history and a hot partition independently of
the selected neighborhood. Use three to five scales with a maximum of 4,096.
A general example is 1, 8, 64. Named operation scales take precedence.

Retain one folded capture for the whole measured operation and all
its nested native work. Record plans, examined and removed rows, shared
blocks, statements, request and response bytes, connections per backend
and operation-specific [counted units](../../services/kernel/performance-contract.md#measured-native-units).
Check every repetition against hard ceilings, including when the median
passes. Attribute independent background work separately. A failed
capture retains its cause and [incomplete diagnostics](../development/checks/native-growth.md#native-growth-evidence).
Never enter incomplete data into a calibration series.

The [core checks](../../services/kernel/test/support/growth.test.ts)
include these named controls.

- `a primary-key point read passes constant rows and logarithmic blocks as the table grows`
- `an unindexed payload filter fails logarithmic rows and reports the table evidence`
- `restricting an unindexed filter to the hot partition routes still exposes partition scans`
- `measure counts request statements through the production pool`
- `a linear-in-change operation passes linear and fails constant bounds`

The [counter checks](../../services/kernel/test/support/growth-counters.test.ts)
exercise `counted-unit-ceilings-at-three-scales` through multiple assertions.
Include missing counters, one excessive repetition, distinct backend counts
and counted growth even when rows, blocks and statements pass.

```sh
bun run --cwd services/kernel check test/support/growth.test.ts test/support/growth-counters.test.ts
```

## Hot-path bounds

Use [operation coverage](performance/operations.md) to audit Cost citations,
trace installed work and find the revision’s actual test inventory. For
long-running work use [Imports and maintenance](performance/lifecycle.md)
and [Auth workflow retention](performance/lifecycle.md#auth-workflow-retention).
Check both an individual bounded page and the resumed job’s complete
effect. Empty output still requires measured work.
