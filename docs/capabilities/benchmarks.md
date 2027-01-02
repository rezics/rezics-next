# Benchmarks

A method, a measurement and an execution have different owners. A lab can publish a table,
a contributor can record two rows from it, and a reader can compare them with another lab’s
results. This path needs no task, prompt, answer key, provider account or REZICS run.

| Change | Owner and entry point | What survives without it |
| --- | --- | --- |
| Identify a method or a model release | [Catalogue definitions](../../packages/definitions/docs/software.md#benchmarks) and [editing](catalogue/create.md#benchmarks) | Existing private observations retain their provenance. Public disclosure still requires visible references. |
| Record a measurement | Content [report intake](../../services/kernel/src/content/benchmark-reports/ingestion.ts) and [storage](../../services/kernel/src/content/benchmark-reports/commands.ts) | An indexed method remains discoverable with no measurements. |
| Compare observations | [Report disclosure](../../services/kernel/src/content/benchmark-reports/disclosure.ts) and [comparison](../../packages/document/src/benchmark-reports.ts) | Each available report remains a separately citable claim. |
| Publish tasks, collect responses or vote | [Task contract](../../packages/document/src/benchmark-tasks.ts) | Aggregate reporting and comparison stay available. |
| Execute a model | [Worker](../../services/kernel/src/content/benchmarks/worker.ts) and [provider adapter](../../services/kernel/src/benchmarks/provider.ts) | A publisher can still define a task and contributors can supply answers. |

[Service boundaries](../architecture/services.md#comparing-models-when-nobody-can-run-them) ·
[Web implementation](../../apps/web/src/benchmarks/README.md) · [Acceptance](../areas/benchmarks.md) ·
[Product guide](../products/knowledge/benchmarks.md)

## From the index to a comparison

[Search](search/README.md) resolves indexed methods. Reports can start from a method, an
exact model release or the directory. A missing score leaves that pair unmeasured by this source.
The [analysis contract](catalogue/entity-analysis.md) applies to the visible reports and the exact releases.
The selected method or release survives switching between Reports and Versions. A release filter
selects matching reports. Opening a score preserves the exact release and the rest of its report.

A [score link](../research/index/model-reports.md) uses `/{locale}/benchmarks?view=reports&id=…&scoreFor=…`.
Web reads the report by ID under the recipient's access and matches the release ID only within
that response. An absent release has no selected score. The link never supplies a label, score
or extra permission. Follow **Reports for this release** to compare other claims about that model.

## Reports

A report associates one method or version, metric and unit with one to eight distinct model
releases under common conditions. Each release has a numeric score. Zero and negative values
are legitimate observations. A known sample count must be positive. Record direction, split,
settings and tools when disclosed. Different protocols require separate reports.

The contributor is the account that added the evidence. An HTTPS source or citation identifies
an external claim. The cited lab may have no REZICS account. A page or table helps a reader
verify a transcription. REZICS derives the origin from those fields. When both are absent,
the contributor reports their own result. A citation alone supplies no independent verification.

Web defaults publication to private. Only the contributor can inspect a private report or withdraw
the claim. A correction withdraws and replaces the report. Neither operation requires votes or charges.

### Comparison rules

When choosing a second report, check the [same fields](../../packages/document/src/benchmark-reports.ts)
used for comparison. The preview uses the selected report and this page's disclosed candidates,
each with at most eight observations. Shared releases count exact IDs. Matching conditions alone
cannot establish distinct sources. The paired read determines attribution and differences.

Where the same release appears in both, the difference is the second value minus the first in the
original unit. A change from 84% to 86% is two percentage points. With one distinct release in
each report the difference compares the two releases. A missing score stays missing. There is
no interpolation, rescaling, weighting or pooled sample count.

- Match the benchmark identity, method, metric, unit, direction, conditions and evidence origin.
  Names and conditions compare exactly after trimming and collapsing whitespace. Missing direction
  or conditions prevent subtraction. The original claims remain visible for inspection.
- Match an external publication by an HTTPS address in the source field or as the entire
  citation. Ignore the fragment for matching and retain it for reading. Free text such as
  “Table 2” locates evidence within a publication. Even identical text cannot establish a
  shared source. Neither distinct links nor a score difference proves independent replication.
  Match declarations by the contributor's account. Display names carry no authority.
- For a shared source and the same release, keep both observations without a difference.
  If the free-text citations differ after whitespace normalization or only one report
  gives a locator, leave the observation unresolved. A paper can contain several runs.
  When both omit that text or give the same locator, compare the reported values.
  A changed score or unequal known sample sizes signal a conflict. Equal scores with the same
  disclosed fields repeat a score. If only one copy supplies the sample size, leave the match
  unresolved. If both report 0% and only one mentions 400 examples, keep both zeros and
  the single disclosed sample size.
- Share a comparison link only when both reports are public. Every read rechecks the contributor
  and all referenced Subjects. If a release is hidden, withhold the whole report because the
  citation or conditions can also name it. An unavailable report prevents a partial comparison.
  Account erasure removes the contributor's reports.

### Comparing releases

[Compare releases](../research/product-visits/benchmarks.md) changes the question from agreement
about one release to the relative scores of two different releases. Use one report or a pair
selected across directory pages. Web accepts an ordered `releaseA` and `releaseB` together on the
report address. Both must occur in the freshly disclosed reports. A repeated or absent ID gives
no comparison. The [Web reader](../../apps/web/src/benchmarks/workspace.tsx) removes these keys
before the existing read. Selection inspects at most sixteen observations, with no directory
scan or extra service read per release.

- Apply the same comparison rules, including required conditions and direction, to the selected
  scope. For one report check those fields on that report. For two use the paired read. A
  conflicting transcription of a selected result also blocks the difference.
- In each complete report show B minus A and use its stated direction to interpret the sign.
  Flag a reversal. A partial report keeps its empty cell. When neither report contains both
  releases, use the one observation for each across compatible reports with a warning that the
  evaluations differ. Flag unknown or unequal sample counts. Even equal counts cannot establish
  identical test sets or statistical significance.
- Link the ordered pair only when all reports are public. The address includes no derived
  judgment. Opening a score and returning restores the pair under the reader's current access.

### Decision sheet

A [multi-requirement choice](../research/product-visits/modelbrief.md) keeps two ordered release IDs and
one to five requirements in Web. Start from a public release comparison. Add a complete public report
or report pair containing at least one candidate from any directory page. Use each report once.
A sixth requirement needs a removal. A directory window cannot establish absence across publications.

Each row keeps its own method or edition, citation, unit, direction and conditions. An optional
inclusive target applies separately to each reported score. Missing measurements stay blank.
A comparison mismatch, conflicting copy or unresolved shared observation prevents target judgments
for the row. Opposite results remain separate. There is no overall rating.

On entry, switch or refresh Web reads the active sheet’s exact scopes under current access. At most five reads inspect
ten reports with eight observations each, plus label lookup for up to twelve Subjects. An unavailable
pair withholds the entire row. A changed fingerprint blocks the old target until the reader reviews
the current observations and resets it. Corrections with new IDs need a new selection.

Keep up to four [named comparisons](../research/product-visits/modelsheets.md) per browser scope,
one per ordered release pair. **Copy and change B** chooses from the active reports, keeping A fixed.
Look up labels for at most 80 distinct releases on demand. Recheck every scope before copying.
Missing or changed evidence stops the copy. Recompute fingerprints for the new pair and carry over
only applicable targets. Keep gaps in coverage. Start the new note empty. A separate public
comparison can start its own sheet or open its existing pair. Never evict a saved pair.

Guest and account sheets have distinct local keys. One bounded record keeps the active pair first,
then the other pairs. Store only report and release IDs, fingerprints of selected facts and comparison
basis, numeric targets, a name (60 characters) and a reader note (1,200 characters) per sheet.
Anyone using that browser profile may be able to read them. The sheet address carries no choices.
Save or cancel a draft before changing sheets. Check for intervening writes before replacing the
record. Confirm removal of the active sheet separately. Clearing an unreadable record discards
the entire local set for that scope. Report access and publication remain independent.

**Account sync** starts automatically for sheets and notes saved here for this account.
Open **Reports → Decision sheet → Benchmark sheets** to pause or resume on this device.
Guest sheets and other profiles stay separate. Keep using the editor offline. Saved changes
and deletions can sync when you reconnect. A file added to a synced sheet collection follows
the same rules, including the separate choice to keep the file’s note.

Sync each ordered pair independently. Save the name, requirements, original evidence
fingerprints, targets and note together. Keep the active selection and list order on the
device. A new pair fills an open slot. Review competing edits to the same pair and make
room before accepting a fifth pair. Incoming sheets carry no report data or conclusions
about access. Read the public evidence again, even when a replacement uses the same IDs.
If another device changes a sheet during editing, copy the draft before cancelling.
The editor keeps it visible and rejects a stale save. Use **Review changes** to choose
between competing saved versions. **Stop on this device** keeps local sheets. **Clear
account copy** removes all synced sheets from the account and keeps the local copies.

**Compare sheets** opens a [two-sheet review](../research/product-visits/sheetdiff.md) for
the active sheet and one other with the identical release A ID. Read the union of their ordered
report scopes once per review, up to ten reads, twenty reports and 23 subject or release IDs for
labels. Align only the exact report or ordered pair. A different selection stays separate even
when it shares a report. Show missing measurements, scopes outside a sheet and unavailable
evidence separately. Recompute the fingerprint for each participating pair and apply that
sheet’s target rules independently. Show a target judgment for A only when both sheets apply
the same target. Keep disagreements visible. No cross-sheet rating or delta.

Review leaves notes in the editor and writes no selection. An intervening storage change
invalidates the review. Returning to the sheet rereads the current evidence.

**Sheet file** moves [one working comparison](../research/product-visits/sheetfile.md).
Web reads a UTF-8 JSON object of at most 16 KiB. The exact fields are `format`
(`rezics.benchmark-sheet.v1`), `pair` (ordered A and B), `rows` (one to five requirements)
and optional `note`. Each requirement has `id`, optional `against`, the original `stamp`
and a finite numeric or null `target`. Apply the local ID, uniqueness and length rules.
Exclude names, cached evidence, other sheets and reader state. Ask separately to include
the note when downloading and to keep it when adding. A fingerprint detects changes
in the reviewed basis. Anyone can edit the file, including its fingerprints.

Recheck up to five public scopes for preview and again on download or add. Preserve A/B
order and show the selected observations’ positions in each source. Require both releases
across the available evidence. A failed scope or one covering neither release can be left
out only by explicit choice. Drop the whole requirement, including its target. Retain the
original stamp on changed evidence so the editor still withholds judgment. A change in
admission, selected facts or displayed positions during review stops the operation.
Add only a new ordered pair in the current browser scope. Keep every previous sheet.

**Export decision** prepares a [reviewable record](../research/product-visits/modelrecord.md)
from the saved sheet. Recheck each public scope once under current access. Apply the same rules as
the editor. Keep a failed read as a numbered gap without its old facts or identifiers. If all reads
fail, offer no record. Keep current observations for a changed row and withhold its previous target.
Distinguish a missing target on an eligible row from a target that cannot be applied.

The review fixes the text at the time of the check. Include ordered releases, report identities,
publishers, evidence types, report dates, methods, conditions, observations, units, sample counts
when known, comparisons and Web links back to the selected scopes. Leave external references in
the linked reports. Names stay local. A note needs fresh opt-in on every review. Copy or download only on request.
A later evidence check with different facts starts a fresh preview in the open review and resets the
note choice. A concurrent local sheet change invalidates the review. Closing it reveals the latest sheet.
The browser keeps no export history in the sheet.
Links resolve under the next reader's access. A plain text copy may outlive access or withdrawal.

### Report operations

The [report contract](../../packages/document/src/benchmark-reports.ts) is available as
`@rezics/document/benchmark-reports`. The [public routes](../../services/kernel/src/content/benchmarks/routes.ts)
select this contract's operations using the same account authorization as versions.
Use `POST /v1/accounts/{accountId}/benchmarks` for publication and withdrawal.
Send `kind: "report"` with `subjectId`, `visibility`, `method`, `metric`, `unit` and `results`.
Each result has `releaseId`, `score` and optional `samples`. Optional report fields are
`lowerIsBetter`, `conditions`, `source` and `citation`. The server derives origin and contributor.
List with `GET /v1/benchmarks?view=reports` and optional `subjectId`, `releaseId` or `cursor`.
Use `view=reports&id=…` for one report and append `&against=…` for a second report. The response
orders `reports` as requested, followed by `comparison` with mismatches, shared provenance,
per-release rows and any supported difference. Withdrawal takes `kind: "withdrawReport"` and
the report ID. Retry uncertain commands with the original key and identical payload.

[Intake](../../services/kernel/src/content/benchmark-reports/ingestion.ts) rejects duplicate releases
and unusable source links. [Report writes](../../services/kernel/src/content/benchmark-reports/commands.ts)
verify the Benchmark and exact releases. [Report reads](../../services/kernel/src/content/benchmark-reports/reads.ts)
select only report rows and active contributors. [Disclosure](../../services/kernel/src/content/benchmark-reports/disclosure.ts)
checks the complete set of public references before comparing the requested reports in order.
The standalone page has `reports`, optional `comparison` and `nextCursor`. The HTTP response also
has empty `items` and `providers` arrays. Neither path loads task data or looks up a provider.
Only the contributor with account read access can use `view=reports&mine=1` with an optional
cursor. The [receipt list](../../services/kernel/src/content/benchmark-reports/receipts.sql)
seeks 13 active rows in the account partition and checks references for up to 12. Its cursor
belongs to this owner list. Return only report IDs, submission times and current availability
in `receipts`, with empty reports, items and providers. A hidden reference keeps its report out
of all evidence and comparison reads. Withdrawal checks ownership even when a reference has since been hidden. Versions, entries
and reports move to [account Trash](accounts/deletion.md). Withdrawing a version stops new
work and hides all its entries and judgments. Retracting an entry also hides its responses.
Clearing or expiry preserves the source, submissions, votes and evidence in custody. Restore
checks current references and the containing version. A public item may become public again.
A retracted entry stays hidden when its version returns. Account erasure
drains [report pages](../../services/kernel/src/content/benchmark-reports/erase.sql) independently
of task entries and votes.

## Catalogue and versions

Start at `/{locale}/benchmarks`, a [Benchmark Subject](../../packages/definitions/docs/software.md#benchmarks)
or a specific model release. Contribute [sourced facts](catalogue/create.md#benchmarks) about the
method independently of who runs it. A publication on that Subject identifies a publisher and a version
label. It does not make the publisher the creator of the method or endorse their measurements.

Choose a Subject and publish between 1 and 32 tasks in one request (1 MiB including metadata). Confirm
permission to use the inputs and consider what an external provider will receive. The version ID binds
the exact instructions, task order, contents, scoring mode and any judge. Editing a task or changing
the judge requires a new version. Withdraw the old version to remove its tasks, runs and responses.
A participant can retract an entry, including a pending request. Withdrawal cannot recall data already
delivered to a provider. Public versions accept contributions from other accounts. Private versions
are visible only to the publisher. Private runs remain private. A private prediction has no audience
score until a suitable public evaluation is conducted.

The [wire contract](../../packages/document/src/benchmarks.ts) provides `benchmark.read` and
`benchmark.change` with the [agent guide](../../apps/web/public/agents/skills/rezics-benchmarks/SKILL.md).
List with `GET /v1/benchmarks` and optional `subjectId` or `releaseId`. Select one version with
`id`. Continue using the same parameters and the returned `nextCursor` as `cursor`. A version page
contains a window of entries and rankings across all its disclosed entries. A release filter selects
evidence within that version. Arena excludes release filtering to prevent probing a match.
Use `POST /v1/accounts/{accountId}/benchmarks` for commands, authenticating as the account with
`account:update`. Send the same Idempotency-Key and body when retrying an uncertain command. Use
`account:read` for private results and personalized ballots. The index and details require current
Subject visibility. Removed accounts no longer supply results or votes.

## Continue a list

For Reports, Versions and a version’s entries, follow `nextCursor` until it is null. Send that opaque
value unchanged as `cursor` with the same viewer, list, version ID and filters. Start a new list after
changing any of them. One report or a comparison has no continuation.

Each directory inspects up to 12 candidates and one lookahead. An entry page loads at most 16 answer
bodies from the version’s bounded ranking set. A page can be empty and still have **Next page**.
The cursor advances past the last inspected candidate even if its release or another reference
prevented disclosure. It says nothing about that candidate’s identity or the visibility of later rows.

[Kernel’s list cursor](../../services/kernel/docs/http.md#opaque-list-cursors) protects this position.
[Benchmark reads](../../services/kernel/src/content/benchmark-shared/cursor.ts) bind the current account and
personal access, operation, filters and page size. They recheck the native partition generation and the
published mappings of the filters and version references. Every read checks account and Subject
visibility again. A withdrawal can change the next page.

Account cursors expire after 15 minutes. Anonymous cursors have no time expiry. An invalid or mismatched
token returns `400 invalid_cursor`. An expired cursor or changed source returns `409 stale_cursor`.
Discard earlier positions and restart by omitting `cursor` with the same filters. Web does this
once, including when a comparison’s other page has expired. Reports, Versions and My submissions
follow up to three additional empty windows per page within ten seconds. A remaining continuation
still offers **Next page**. Retry a temporary outage at the existing position.

## REZICS Judgment

Judgment asks a model to predict audience response from work content and one common instruction.
Associate predictions and reader ratings with the same revision. Process one work at a time,
before or after ratings arrive. Exclude rating history, author, popularity, reviewer information
and retrieval from the generated request.

Publish one or more texts with the work Subject and a revision label from the source. The publisher
attests to the association. The digest identifies the submitted UTF-8 text exactly. A title or
revision label alone does not prove that a public edition contains that text. Keep author notes,
attribution, reviews and other contextual clues out of the submitted text. Earlier publication may
also have exposed a work to model training. Use separate versions to study that effect.

Each request contains the [common instruction](../../packages/document/src/benchmark-tasks.ts) followed by
two line breaks and one text. It has no earlier turns or tools. For an external prediction submit
five probabilities in ascending star order as the answer, for example `[0.05,0.1,0.15,0.4,0.3]`.
The mean is 3.8 stars and the predicted share of four or five stars is 70%. The five probabilities
must sum to one within 0.000001. Models may predict after readers vote, one work at a time.
Only the platform execution path controls the request that reaches a provider.

One reader account may rate a public task once. No individual response is disclosed to another reader.
Below five active ratings, show neither the histogram nor the score. At five or more, normalize the
counts to proportions. For each of the first four rating cutoffs, compare the cumulative predicted
proportion with the cumulative observed proportion. Subtract the mean of the four squared differences
from one. A perfect distribution scores one. All predictions use the current audience for that version
and task. This lets later models reuse the same audience without a new round of recruitment.
The result estimates that audience's reactions, with no claim that it represents all readers.

## Execution and comparison

Arena presents two outputs for the same input. A voter can reveal their origins after voting.
Keep identified comparison separate from blind preference.

- **Exact** compares the literal output with the publisher's answer key. The key stays out of reads
  and provider input. A score can reveal a correct guess. Do not use secrets as answer keys.
- **AI assessment** runs a text judge separately on the prompt, answer and published rubric. Inspect its
  explanation, score and consumption separately from the evaluated model.
- **Reported metric** records a numeric observation for a specific task and its submitted answer
  in the publisher's stated units and direction. Use [Reports](#reports) for aggregate evidence. Cite the
  source using HTTPS. A cited submission is an external claim. An uncited one is a declaration.
  Neither can acquire the platform execution label by including timings or prices.
- **Arena** compares two answers to the same task. Publish a pair, run a named pair, or request
  a random pair from the configured providers. An author who knows the assignment can inspect
  their pair but cannot vote on it. Random matchmaking allows the requester to vote. Each voter
  has a stable presentation order. The server withholds the identity fields until the vote commits.
  Output content and external media hosts may themselves give clues. Ties give each side half
  a win and rejecting both gives neither side a win. Each pair contributes its mean preference
  to the task. Unvoted pairs contribute no measurements. While the viewer has unresolved blind
  assignments, including for anonymous visitors, show only aggregates for cohorts with at least
  five scored pairs. This threshold counts pairs, not distinct voters. Each vote reveals only that
  pair to the voter. The complete table is available after all of the viewer's decisions.
  A judgment of preference and a prediction of reader ratings measure different things.

Use the price frontier to identify the best available score for each budget. Apply the filters first.
Compare only complete task sets with cost recorded for every sample. Keep a model when no model of
the same origin is cheaper at the same score or better for the same or lower cost. Preserve exact ties.
A missing price makes the cohort cost unknown. Judge charges remain separate.

Keep release, provider, origin and generation settings separate. Compare cost in USD and latency in
milliseconds per run, and output tokens per elapsed second where known. Repeated runs first contribute
to a task mean. Each scored task has equal weight. Always read coverage beside a score. For a weighted
comparison, select up to five versions and assign positive weights. Only complete cohorts receive an
index. Per-task reported metrics and aggregate reports have independent scales and are excluded.
For a historical view inspect versions in date order and keep changes in method separate from
changes in model performance.

## Optional execution

[Reports](#reports), manual answers, pairs, reader judgments and per-task reported values can
all work without providers. Evaluations by rubric require a separate text judge. Web only offers publication of a
version with **AI assessment** when a judge can be selected. Publishing the task definition does not call the
judge. A submitted score keeps its source even if a runner later produces the same value.

For an authorized account the [model list](../../services/kernel/src/benchmarks/availability.ts)
projects the configured release, provider and output type. Version reads check release visibility.
Run and match requests check eligibility before queueing. The [worker](../../services/kernel/src/content/benchmarks/worker.ts)
checks the live request and references. Only it calls the [execution adapter](../../services/kernel/src/benchmarks/provider.ts),
which rechecks operator permission, model selection and spending limits. Both the list and the
runner read [operator settings](../../services/kernel/src/benchmarks/provider-config.ts). Provider
credentials and raw network replies stay outside public responses and durable results. The HTTP
route can load without constructing the runner. Only validated output can settle a successful claim.

Only an explicitly configured operator pays for platform calls. Your Wallet is never charged.
A run shares the task with the selected gateway. A match involves two calls and an AI assessment
sends the candidate output to a separate judge. Confirm the intended task and its visibility
before starting work. [Provider configuration](../../services/kernel/docs/benchmark-providers.md)
covers sponsorship, per-call ceilings, optional daily caps and staff recovery.
The Kernel queues an immutable request. The worker claims up to eight jobs per scheduled pass, runs
two concurrently and settles only a still-present claim. A lost claim becomes failed after five minutes.
A new attempt may incur another charge. Provider errors do not publish partial results. Each version
holds up to 1,024 entries including pending and failed requests. Retract an unwanted entry to free space.

Open **Benchmarks → My benchmark usage** while signed in, or use the private
`benchmark_usage` agent tool. The `benchmark.usage` operation at
`GET /v1/accounts/{accountId}/benchmarks/usage` requires self access with `account:read`.
Follow `nextBefore` as `before` for the next 30 UTC days with activity. The daily totals
include each admitted call once. `held` counts pending calls, including uncertain outcomes.
`released` counts calls confirmed to have no charge. Tokens cover verified text and code usage.
Media carries a fixed cost. `costPicoUsd` and `heldPicoUsd` are confirmed costs and outstanding
maxima in trillionths of a dollar. Counts and costs are decimal integer strings.

A failed run can still have a confirmed cost or outstanding call. Review usage and wait for
operator resolution before starting a new attempt. Withdrawing a result leaves any expense
intact. Private totals disclose no provider, model, prompt, response or match identity.
