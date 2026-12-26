# Benchmarks

A Benchmark Subject describes a method independently of any particular implementation or score.
A contributor can record the results in a paper, compare published scores or share their own evaluation
without sending any data to a model. A task-based version lets a publisher specify the exact inputs
and scoring rules. These paths share the benchmark and model release identities.

REZICS Judgment asks a model to predict audience response using only work content and a common instruction. Associate predictions and reader ratings with the same revision. Allow one work at a time, before or after ratings arrive. Never include rating history, author, popularity, reviewer information or retrieval in the generated request.

Arena lets a voter compare two outputs on the same input and reveal their origins after voting. Identified comparisons are separate from blind preferences. A published score should lead back to its conditions, sample sizes and available evidence.

## From the index to a comparison

- **Benchmark methods** in Browse by type opens [Search](search/README.md) for indexed methods.
  A method can have a Subject and provenance with no contributed reports or runnable tasks.
- **Reported scores** opens the report directory. A missing score leaves that model and method
  pair unmeasured by this source. The [analysis contract](entity-analysis.md) applies to the
  admitted reports and the exact compared releases.
- **Benchmarks** opens Versions. Providers can supply additional answers to published tasks.
  The directory and report intake do not require provider configuration.

## Reports

From **Benchmarks**, a Benchmark Subject or a model release, choose **Reports**. Switching to
**Versions** keeps the chosen Subject or release. A release filter finds reports containing that
release. The directory highlights its score. Open the report to see the complete table.

Use **Add a report** for aggregate results. A report ties one method or version, metric and unit
to one to eight distinct model releases under common conditions. Enter the actual numeric value,
including zero or a negative value where applicable. Record a positive sample count per release
only when known. Specify whether higher or lower values are better when the method defines it.
Describe the data split, settings and any tools used. Leave undisclosed conditions blank. Use
separate reports for different protocols. No task, prompt, model answer, provider or run is needed.

A publication citation, an HTTPS source or both identify an external claim. Include the page or
table so someone else can check the transcription. The contributor is the account that added it.
A citation conveys no verification by REZICS. Leave both fields empty for a self-reported result.
**Save report** defaults to private. Only the contributing account can read a private report or
withdraw its own report. Withdraw and replace a mistaken report. No votes or charges are involved.

Choose **Compare** on a report, then **Compare reports** on a second one, including on another
directory page. Open either report for its source. Use **Copy link** on a public report to cite it
on its own. Return to the comparison to inspect the other report.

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

The [report contract](../packages/document/src/benchmark-reports.ts) is available as
`@rezics/document/benchmark-reports`. The [public routes](../services/kernel/src/content/benchmarks/routes.ts)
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

[Intake](../services/kernel/src/content/benchmark-reports/ingestion.ts) rejects duplicate releases
and unusable source links. [Report writes](../services/kernel/src/content/benchmark-reports/commands.ts)
verify the Benchmark and exact releases. [Report reads](../services/kernel/src/content/benchmark-reports/reads.ts)
select only report rows and active contributors. [Disclosure](../services/kernel/src/content/benchmark-reports/disclosure.ts)
checks the complete set of public references before comparing the requested reports in order.
The standalone page has `reports`, optional `comparison` and `nextCursor`. The HTTP response also
has empty `items` and `providers` arrays. Neither path loads task data or looks up a provider.
Withdrawal checks ownership even when a reference has since been hidden. Account erasure
drains [report pages](../services/kernel/src/content/benchmark-reports/erase.sql) independently
of task entries and votes.

## Catalogue and versions

Start at `/{locale}/benchmarks`, a [Benchmark Subject](../packages/definitions/docs/software.md#benchmarks)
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

The [wire contract](../packages/document/src/benchmarks.ts) provides `benchmark.read` and
`benchmark.change` with the [agent guide](../apps/web/public/agents/skills/rezics-benchmarks/SKILL.md).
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

[Kernel’s list cursor](../services/kernel/docs/http.md#opaque-list-cursors) protects this position.
[Benchmark reads](../services/kernel/src/content/benchmark-shared/cursor.ts) bind the current account and
personal access, operation, filters and page size. They recheck the native partition generation and the
published mappings of the filters and version references. Every read checks account and Subject
visibility again. A withdrawal can change the next page.

Account cursors expire after 15 minutes. Anonymous cursors have no time expiry. An invalid or mismatched
token returns `400 invalid_cursor`. An expired cursor or changed source returns `409 stale_cursor`.
Use **Back to the first page** with the same filters. API clients restart by omitting `cursor` and
discarding earlier page positions. Retry a temporary outage at the existing position.

## REZICS Judgment

Publish one or more texts with the work Subject and a revision label from the source. The publisher
attests to the association. The digest identifies the submitted UTF-8 text exactly. A title or
revision label alone does not prove that a public edition contains that text. Keep author notes,
attribution, reviews and other contextual clues out of the submitted text. Earlier publication may
also have exposed a work to model training. Use separate versions to study that effect.

Each request contains the [common instruction](../packages/document/src/benchmark-tasks.ts) followed by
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

For an authorized account the [model list](../services/kernel/src/benchmarks/availability.ts)
projects the configured release, provider and output type. Version reads check release visibility.
Run and match requests check eligibility before queueing. The [worker](../services/kernel/src/content/benchmarks/worker.ts)
checks the live request and references. Only it calls the [execution adapter](../services/kernel/src/benchmarks/provider.ts),
which rechecks operator permission, model selection and spending limits. Both the list and the
runner read [operator settings](../services/kernel/src/benchmarks/provider-config.ts). Provider
credentials and raw network replies stay outside public responses and durable results. The HTTP
route can load without constructing the runner. Only validated output can settle a successful claim.

Use [provider configuration](../services/kernel/README.md#benchmark-providers) to authorize spending.
The Kernel queues an immutable request. The worker claims up to eight jobs per scheduled pass, runs
two concurrently and settles only a still-present claim. A lost claim becomes failed after five minutes.
A new attempt may incur another charge. Provider errors do not publish partial results. Each version
holds up to 1,024 entries including pending and failed requests. Retract an unwanted entry to free space.
