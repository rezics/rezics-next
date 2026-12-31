# Submit a report and inspect its outcome

Follow [a submitted report](reports.ts) into [private reporter history](reporter-history.ts). Withdrawal, staff
handling and the reporter’s current access to the target are independent facts.

## Report a Realm rule violation

For a Post or thread, `POST /v1/reports` accepts `reason: "realm_rule"` with one required
`ruleRef: { postId, revisionId, blockId }`. Other reasons omit the reference. The top-level
`revisionId` still identifies the reported content. Optional `evidence` is the reporter's own text.
The submitted reference identifies a named top-level H2 by its exact block ID in the selected Text
revision. [Document's section reader](../../../../packages/document/src/realm-rules.ts) defines eligibility.
A changed heading, position or matching title in another revision cannot redirect a filed report.

[Admission](reports.ts) derives the Realm from the target thread's publication place, checks
[the active Realm selection](read-report-rule.sql) and uses [ordinary exact Post disclosure](reads.ts)
for the source, its ancestors, publication, content restrictions and revision. It repeats the checks
on the report writer before receipt lookup, including retries. An edit to the source Post leaves the
pinned revision in force until a Realm change adopts another revision. Malformed references and
reason/target mismatches return 400. Missing, replaced, inaccessible, cross-Realm and nonselectable
references return 404. A different eligible clause under the same command key conflicts with the
original digest. Anonymous reports still need fresh proof per request.

The private reporter record, history and moderator cases retain the submitted reference even if the
selection changes later. They copy no rule title or body. To display a clause, a reader must obtain
the exact revision under current Post authority. Staff task summaries retain only the reason.
[Reporter erasure](erasure-contract.md) removes the reference and evidence together, preserving
the reason and outcome. An anonymous report retains its reference.

Each attempt adds two indexed Realm head checks, a target placement recheck and two native source
observations for one Post with at most 32 ancestors. Only the final accepted source loads one
document of at most 65,536 bytes. Report pages add no source lookup. The
[report journey](../../test/content/report-inspection-journey.test.ts) changes the selection during
a retry and follows a retained case through erasure. Independent source-growth measurements remain pending.

## Report a Subject or inspect a catalogue case

Subject reports use the same `POST /v1/reports` receipt, evidence, rate family, idempotency,
reporter locator, reporter status and erasure minimization as other report targets. Admission uses the
native `readSubjectReference` boundary and current `subject:read`; missing, hidden, taken-down,
redirected and denied identities return the same 404. A Subject has no reported post revision.

`GET /v1/subjects/{id}/reports` (`subject_report.list`) and `GET /v1/catalogue/reports`
(`catalogue_report.list`) require current `moderation:read_reports` on the seeded Global Context.
Both expose private moderator pages with the existing selection and sealed credential-bound cursor;
limit is 1–50, default 20. The catalogue contains only Subject reports. Its Global-partition candidate
projection stores report and Subject references and time, never evidence or reporter identity.
Each page seeks `(route, created_at, report_id)` through at most 51 candidates, hydrates at most 50,
and checks current Global authority and native Subject existence independently at disclosure.
Hidden Subjects remain inspectable. Existing report dismissal uses Global `moderation:takedown`
for a Subject. Reporting or owning a report grants no inspection permission.

Redirected Subjects are unavailable report targets; visibility reductions retain a text-free
Content action reference and resolve Subject reports without inventing a Content moderation decision.
The existing Subject visibility event resolves open reports created at or before its native source time,
using existing outcome pages, notices and checkpoints. Restoration does not reopen reports. The latest
reduction reference repairs late report projections even after restoration; a report submitted after
that reduction stays pending until a later reduction or dismissal. Replays preserve the first outcome.

Bounds: native Subject reference admission examines at most three relation rows and two data statements,
plus its existing bounded Access evidence. A catalogue page admits 51 candidate references and at most
50 report fills. Each candidate has four inspections, each comprising one Global snapshot and one exact
Subject snapshot, plus one report fill: `3 + 50 * (2 * 4 + 1) = 453` adapter snapshots. The constants
`CATALOGUE_REPORT_PAGE_LIMIT`, `SUBJECT_REPORT_INSPECTIONS_PER_CANDIDATE` and
`CATALOGUE_REPORT_SNAPSHOT_CEILING` record this composition; each Access invocation retains its
producer's existing finite evidence bounds. Subject outcome pages reuse `REPORT_OUTCOME_PAGE_SIZE = 100`,
at most 100 report-home commands and 100 reporter notice finalizations per page. Native source recovery
examines one existing outbox envelope (at most 1000 events), then one full-key source-time probe.
All owner checkouts release before the next home; no Subject, report-history or grant scan discovers work.

Board report queues include reports on the board and its descendant threads and posts. The registered
`content_report_target` effect consumes `report.created` references, releases the report source snapshot,
reads native post → thread → board keys, releases that snapshot, and writes the board's partition.
`content.board_report_candidate` stores only report and target references and creation time. Exact thread/post
lists continue to use `content.report_target`; the candidate projection is never report or disclosure authority.
No descendant, report-history, grant or account scan discovers a page. No report body copy is retained.

A board page admits at most `limit + 1` candidates from its board-leading keyset index. It hydrates at most `limit`,
checking each candidate's current target `moderation:read_reports` and exact native board placement independently,
including when the viewer is also the reporter. Report references must match the candidate. Denied or stale rows
contribute no identifiers, evidence, text or count to the response. The sealed cursor advances over the examined
candidates even when none can be returned. The board's current inspection check fences the whole response.
Each page costs O(limit) bounded current-authority and native ancestry checks, each O(log R); the fixed existing
post ancestry bound remains 33. Replays repair an interrupted board projection without duplicating candidates.

The board, thread and post report list routes accept singular optional `status=all|pending|resolved`,
`targetKind=all|board|thread|post` and `order=newest|oldest`. Defaults are all/all/newest, including omitted
selectors. These selectors belong only to Reports, never Appeals. Every selector intersects the exact route scope:
a thread or post scope cannot produce board reports. Target kind is the native report target discriminant.
Pending requires a null outcome. A [resolved report](reports.ts) has an actioned, dismissed or withdrawn outcome.
The candidate index has no outcome authority. Filters can leave a sparse or empty page with continuation;
continue with the same selection instead of interpreting that page as an empty queue.

Newest traverses `(created_at, report_id)` descending; oldest traverses the same index in reverse, ascending.
Each SQL branch uses a matching keyset inequality and its own bounded limit; only the chosen branch executes.
The outer order sorts at most that bounded candidate page to guarantee response order across the disjoint branches.
The v2 sealed cursor binds normalized selectors, order, limit, target, partition epoch and the current account,
client, scopes, requested-by identity and authentication epoch. Reject missing or changed bindings.
Restart explicitly with the current selection. On next, retry and refresh, Web forwards the selection,
discards older results and keeps private responses viewer-bound. Changing selection clears the cursor.
Switching to Appeals drops the Reports selection while retaining thread or Post scope.

The moderator interface labels submitted evidence, the reported revision and the readable current target separately.
It reads a reported revision only through the ordinary exact revision GET with an actually known post identity;
thread-only revision references and refused reads remain neutrally unavailable. Exact revision reads deduplicate
post/revision pairs within the bounded page. The decision form submits one reason of at most 1,024 characters,
with one command key for an unchanged action intent across retries. Editing the reason starts a new intent.

An authenticated report's exact reporter can read that report and its outcome through native `account:read` on
their own account. The closed reporter response contains `id`, the submitted `target` and `revisionId`,
`reason`, optional `ruleRef`, `evidence`, their own `reporterId`, `createdAt`, `resolvedAt`, native `outcome` and output-only
`targetAvailability: 'available' | 'unavailable'`. A null outcome is presented as pending; actioned remains the
report disposition even after an appeal. The original submission survives removal or loss of target access.
Availability uses the existing exact native target, container and Realm disclosure with the request deadline;
removed targets are unavailable. Infrastructure failures propagate rather than becoming unavailable. Reads release
each home before touching another, perform bounded point/ancestry checks and never enumerate descendants.
For an available Account only, the reporter can also receive `currentAccountHandle`. The same
[public Account observation](../access/public-identity.ts) checks the submitted Account ID and active handle
claim. A rename changes this label on the next read. The handle is never stored with the submission.
An unavailable Account retains its submitted ID without a handle. This adds no lookup or permission.
This owner read does not disclose target document bytes, titles, snippets, links, moderator notes or other reports.
Availability grants no subsequent target read. Report ownership is never moderation inspection authority; lists
retain their independently authorized moderator DTO with required partition and transaction metadata. Moderators retain the existing
`moderation:read_reports` path and target checks; anonymous reports have no owner reader, and unrelated or
otherwise private report reads return 404. The report GET advertises `account:read` and describes the moderator
alternative.

The current account can withdraw its own pending report with `POST /v1/reports/{id}:withdraw` and an idempotency
key. The command requires native `account:update` on that account and locks the one exact report owned by it
before checking for a replay. Withdrawal, moderator dismissal and action projection update the same report
outcome from null. The first terminal write wins. Withdrawal commits the `withdrawn` outcome, timestamp,
command receipt and `com.rezics.content.report.withdrawn.v1` audit event together. The submission and evidence
remain available under the existing retention and erasure rules. Exact receipt reads and My reports show the
current outcome. The report leaves pending queues and self-withdrawal emits no moderator decision notice.

## Own reporter history

`createReporterHistory(ReportDependencies).read({ actor, deadline }, { cursor?, reportId? })` supplies
`GET /v1/reports/me`. It exports `ReporterHistoryPage`, `ReporterHistoryEntry`, `ReporterHistoryQuery`,
`ReporterHistoryAction` and `ReporterTargetSummary`. The route is authenticated, private/no-store, and has
no account selector. `reportId` is one optional exact own selection; a concealed, missing or other reporter's
selection adds nothing. The response has the reporter's submitted target/revision, reason, optional rule reference, evidence, native
outcome and resolution time, current target summary and GET actions. It has no moderator evidence, decider,
other reporter identity, transaction metadata or moderation action. Open and follow both use the existing
exact case GET; follow is advice to revisit its current outcome, never a subscription.

My reports uses a fixed raw page of 20 and one optional exact own selection alongside it; selection never moves the raw frontier. Installation certifies a sealed migration cut; later creations use the registered native locator effect.

Realm target labels use the current native title and link to the Realm GET route.

The existing reporter-home inventory retains its primary key for account erasure. Its received-time index
adds chronological traversal with report ID as the raw tie-breaker; report IDs themselves are derived and
do not encode submission time. A page examines at most 21 locator keys, hydrates the first 20 and at most
one extra exact selection, and never refills suppressed cases. Selection is deduplicated in the response.
The cursor binds account, client, delegated principal, authentication epoch, exact scopes, selection, fixed
page size and reporter-home epoch. An outcome change during fill fails the whole page; a retry uses its
original cursor. Operational failures return no advanced frontier. `retry.cursor` also preserves that input
on a successful preparing response. Native account admission precedes retained-case fills and repeats after
hydration. The page retains its first bounded target observations, then checks the same target labels,
destinations, Community source revisions and Semantic disclosure after the final case fill. A changed target
retries the same request; hidden or removed targets return only `{ "state": "unavailable" }` and no target
action. Original submitted target identity remains retained under the existing reporter policy, independently
of present target readership.

## Install reporter locators

[`report-locator-installation.ts`](report-locator-installation.ts) supplies `installReportLocatorPage(pool, partition)` and
`createReportLocatorInstallationEffect(pool)`. Installation locks native command positions before report
insertion, seals per-source epoch/position/count cuts and a finite identity-only journal, and seeds the
corresponding zero-source certificates from those counted cuts. On startup the native service checks
at most 128 homes per turn. A home needs no installation page only when its active epoch covers the
notified zero cut, the exact control receipt agrees, and its journal is empty. Missing, stale, positive and
unavailable sources still enter the ordinary per-home path. Each delivery turn handles one home and at most
100 sources before acknowledging deletions and their applied count atomically in the source partition.
Failed and unfinished homes wait for the next pass so other partitions can progress. A restart repeats
the bounded window checks and resumes from the sealed journals. Once all homes finish, polling performs no
further database reads.

No reporter identity is copied into the journal. Crash replay repeats idempotent delivery. Live creation
after the cut uses its committed original event. Concurrent resolution changes no submitted identity or
time. Erasure is rechecked at the source and through the existing recipient-home fence/late-item protocol.
Only an applied count equal to the sealed expected count can certify a cut, never an empty runtime page.
The receiving effect uses the original event coordinates to verify that committed cut, releases its source
checkout and acknowledges it once in control partition zero. A single keyed control record supplies request
readiness. The default Content supervisor [starts the finite installation](report-locator-work.ts).
History reads do no installation work and do not scan old reports. `preparing` describes incomplete baseline
coverage, while ordinary live locator delivery remains asynchronous.

## Example responses

These are wire examples for the Web owner; each successful response has `Cache-Control: private, no-store`.
For a populated page (`GET /v1/reports/me`, 200):

```json
{
  "state": "ready",
  "entries": [
    {
      "id": "11111111-1111-8111-8111-123411111111",
      "target": {
        "kind": "thread",
        "id": "22222222-2222-7222-8222-234522222222"
      },
      "revisionId": null,
      "reason": "spam",
      "evidence": "My submission",
      "createdAt": "2026-11-03T10:00:00.000000Z",
      "outcome": "dismissed",
      "resolvedAt": "2026-11-03T11:00:00.000000Z",
      "targetSummary": {
        "state": "available",
        "label": "Discussion title",
        "href": "/v1/threads/22222222-2222-7222-8222-234522222222"
      },
      "viewer": { "ownsReport": true },
      "actions": {
        "open": {
          "method": "GET",
          "href": "/v1/reports/11111111-1111-8111-8111-123411111111"
        },
        "follow": {
          "method": "GET",
          "href": "/v1/reports/11111111-1111-8111-8111-123411111111"
        },
        "target": {
          "method": "GET",
          "href": "/v1/threads/22222222-2222-7222-8222-234522222222"
        }
      }
    }
  ],
  "selectedReportId": null,
  "nextCursor": null,
  "retry": { "cursor": null },
  "viewer": { "kind": "reporter" }
}
```

An empty page (200) is exactly:

```json
{
  "state": "ready",
  "entries": [],
  "selectedReportId": null,
  "nextCursor": null,
  "retry": { "cursor": null },
  "viewer": { "kind": "reporter" }
}
```

For a withheld target, the same retained entry replaces `targetSummary` with exactly
`{"state":"unavailable"}` and `actions.target` with `null`; it carries no stale label, snippet or link.
A signed-out or revoked-account request returns the existing authentication/availability problem (401 or 404)
without another reporter's receipt. A signed-out request returns 401 with the existing problem
`code: "authentication_required"`.
A changed-outcome page returns 503 with existing problem `code: "dependency_unavailable"` and
`Retry-After: 1`; the client repeats the same request, preserving its cursor and selection.
An incomplete cut returns the same page envelope with `state: "preparing"`, no raw entries or advanced
cursor, and an optional permitted exact selection. It must not be presented as a complete empty inventory.

The Web Reports route consumes this endpoint through the installed generated client, retains one replacement page,
confirms an exact selected report and returns through its fixed localized status link. The native page remains
bearer-authenticated, account-owned and private/no-store; no viewer operation grant is required. Realm summaries use
current Realm reads and link to `/v1/realms/{id}`. Post labels use the compact native header disclosure, including every readable reply ancestor,
without loading Post bodies solely for a label.

The installed Community target variants use the same closed entry shape as the populated example above:

```json
{
  "target": { "kind": "realm", "id": "11111111-1111-8111-8111-111111111111" },
  "targetSummary": {
    "state": "available",
    "label": "Public community",
    "href": "/v1/realms/11111111-1111-8111-8111-111111111111"
  },
  "actions": {
    "target": {
      "method": "GET",
      "href": "/v1/realms/11111111-1111-8111-8111-111111111111"
    }
  }
}
```

```json
{
  "target": { "kind": "realm", "id": "22222222-2222-8222-8222-222222222222" },
  "targetSummary": {
    "state": "available",
    "label": "Public Realm",
    "href": "/v1/realms/22222222-2222-8222-8222-222222222222"
  },
  "actions": {
    "target": {
      "method": "GET",
      "href": "/v1/realms/22222222-2222-8222-8222-222222222222"
    }
  }
}
```

### Cost own reporter page

- Touches: initial/final native account authority; one control-home coverage point; one reporter-home
  received-time/ID seek; two owning-case batch fills; two retained target observations. Each source-home
  fill admits through native account policy before accessing source bytes. Target fills group post locations
  and community source checks by native home, use compact post ancestry evidence, and re-evaluate Community
  and Semantic disclosure before serialization. Every checkout is released before another home's command
  or authorization preparation. No totals or outcome-history enumeration.
- Bound: raw L=20 plus one optional exact selection; at most L+1 locator rows and P<=21 distinct cases in
  H<=P source homes. Source SQL has H statements and P exact route/ID probes per fill, including ownership
  predicates. Target identities are deduplicated before native reads and grouped by represented home;
  Community fingerprints retain only the exact current head/lifecycle witnesses. Locator work is O(log N+L),
  case work O(P log R), plus the independently derived account, target and control terms below. Evidence is
  capped by the existing 4096-character report admission; all nested native payload reads count even though
  this DTO returns only labels and submitted fields.
- Growth check: [reporter history cases](../../test/content/reporter-history-http.test.ts) cover HTTP outcomes.
  Grow source, reporter, outcome and backlog populations independently at 256/1024/4096. Capture the physical
  prefix and byte counts.

### Cost retained reporter case batch

- Touches: native current account admission per source home; one independently anchored source snapshot per represented
  home; one lateral native report primary-key probe per supplied exact ID. Both submitted data and current
  outcomes come from `content.report`, never a second case index or a public case GET mapper.
- Bound: P<=21 unique keys, H<=P homes, P source rows per fill plus native account and snapshot work. No
  foreign SQL join, full case payload or moderator-only evidence is selected. Unrelated outcome history,
  other reporters and locator backlog add only indexed-tree depth, not candidate enumeration.
- Growth check: the focused HTTP suite pins source ownership, replay, selected-case deduplication and
  current native dismissed outcomes; nested physical-plan and three-scale measurements remain pending.

### Cost current reporter target summaries

- Touches: native `readBoards`, `discloseThreads`, `readCurrentSubjectSummaries` with final verification,
  and exact `readPost` for reported replies. Post locations use represented-home route/ID batches. Shared
  native producers retain Realm, board, subject, account, grant, ban and ancestry decisions.
- Bound: T<=21 distinct targets per round; at most T boards, T threads, T posts and T subjects, with
  redirect witnesses bounded by the native subject producer. Each post has the existing maximum 33-node
  ancestor chain. Native first-post/post document bytes and community/subject display dependencies count
  in full; small output labels do not reduce those reads. Two complete rounds add these native bounds.
- Growth check: the focused suite covers a current link and withheld title/link after target retirement;
  native post batching and independent three-scale nested authority/payload evidence remain pending.

### Cost locator installation source page

- Touches: one exact cut/source-head read, at most 100 source-journal entries, current native source
  ownership for each, recipient-home locator/erasure commands, and one source acknowledgement command.
  Each source-to-recipient handoff releases its checkout; late erasure uses the existing native protocol.
- Bound: J<=100 journal entries; O(J) exact source and recipient operations plus their native command,
  fence and erasure bounds. The source acknowledgement deletes at most J exact journal keys and advances
  its counter by actual deletions only. A crash before acknowledgement replays at most the same J entries.
- Growth check: installation crash/resume, counted-cut races, erasure and three-scale worker accounting
  remain pending; empty-runtime-page success is explicitly refused when the sealed count is incomplete.

### Cost locator installation certificate delivery

- Touches: one committed source cut/head read, then one control-partition command with an exact source
  certificate insert and at most one keyed coverage-counter increment. Duplicate delivery changes nothing.
- Bound: constant statements/rows plus the native command envelope; at most 4096 source certificates,
  with logarithmic indexed blocks. Requests read only the single keyed coverage record.
- Growth check: replay/certificate mismatch and all-pool three-scale measurements remain pending; the
  certificate requires matching original epoch/position/count and source acknowledgement, not a marker.

## Selected report pages

- Touches: one board-candidate or exact-target index range of at most `limit + 1` raw references; at most
  `limit` current native report inspections, target disclosure and exact board-placement checks, plus the
  initial/final target authority fence. Status comes from the actual report, with no outcome projection.
- Bound: API limit 1–100 (default 20 on HTTP, Web fixed at 20); O(limit) point reads and O(limit × log R)
  indexed work, using descending or reverse ascending traversal. Filtered rows consume the same bound and
  advance the last examined position. No refill, total, private allow-bit index or whole-queue scan.
- [`test/content/growth-report-candidate-queues.test.ts`](../../test/content/growth-report-candidate-queues.test.ts) grows unrelated candidates and retained history
  independently at 32, 256 and 2,048. It checks first, deep, resolved, sparse and terminal pages, initial
  denial and loss of authority before the response.

## Restricted originals

The ordinary case, reporter receipt, appeal, search and public reads continue to withhold restricted or
withdrawn text. `POST /v1/reports/{id}:inspectRestricted` accepts only `{}`. A direct human staff account
needs current permission to inspect that report and Global `moderation:inspect_restricted` authority.
The case must already identify an exact reported Post, thread opening or manuscript revision. The server
validates the binding and a current hold or withdrawal. Missing, disposed or unbound sources stay hidden.
It never substitutes the current head, an unpublished edit or a caller-supplied target.

Each explicit inspection commits an actor-attributed `com.rezics.content.report.restricted-inspected.v1`
event with the report and revision IDs. No response receipt or event stores the original text. The server
revalidates case access after the audit commit before returning private, uncached plain text. The workbench
keeps it in the active visit until closed. Inspection grants no restoration, moderation or takedown rights.
