# Where a module ends and a service begins

Start from [the product model](../products/model.md). Pick one operation, such as comparing two
observations, and remove a dependency. What can still be read, corrected or withdrawn? Now try a
different operation in the same screen. The answers tell you which contracts the screen needs.

## Which parts belong together?

| Decision | Authority | What consumers get |
| --- | --- | --- |
| Which object did someone mean? | [Shared index](scale.md#reusing-the-common-index) for Subjects, otherwise the [resource owner](scale.md#resource-identity) | Stable identity, relevant relationships and evidence that this viewer may inspect |
| Who recorded what? | The domain that accepts the record | An attributed observation, occurrence, revision or event with its own access rules |
| What can be inferred? | The domain that defines the measure, using [shared analysis principles](../capabilities/catalogue/entity-analysis.md) | A bounded result, coverage, exclusions and a way back to the input |
| Which action can a person take? | The product composing these contracts | A complete path through the main website, an app or an integration |
| Who performs optional work? | An adapter or worker | A result for one admitted request. Its caller decides whether that result can still be accepted |

A [module](README.md) gives one owner a public interface. A service adds another process, transport,
failure mode and release procedure. One service can run many modules. One product can span several
services and apps. Use [the module map](modules.json) for source ownership and [release scope](../products/scope.md)
for what can actually be used.

## Comparing models when nobody can run them

A lab publishes a table. A reader enters two scores, a metric, the protocol and a page citation.
A second reader enters a result from a different lab. No lab needs to be a REZICS user.

1. The [method and exact model releases](../../packages/definitions/README.md) can already be found
   in the index. Discovering a method should work before anyone reports a score.
2. [Content](../../services/kernel/src/content/benchmark-reports/commands.ts) accepts an attributed report.
   Its publisher, the cited lab, the release being measured and the person viewing it are separate.
   A correction can replace a claim without renaming a release or overwriting another lab's claim.
3. [Report reads](../../services/kernel/src/content/benchmark-reports/reads.ts) check visibility of
   the whole report, including every release mentioned. [Comparison](../../packages/document/src/benchmark-reports.ts)
   operates on the disclosed inputs. Changing a condition can make a difference meaningless even
   when the scores have the same units. Keep the evidence open to inspection.
4. [Web](../../apps/web/src/benchmarks/README.md) lets the reader move between the method, release,
   reports and comparison. A missing provider does not close this path. A private or withdrawn report
   must disappear from other readers' results, including comparisons.

A benchmark **version** adds a task set and rules for scoring or judging contributions.
[Platform execution](../capabilities/benchmarks.md#optional-execution) is one way to supply an answer. Published
answers and imported or manually entered observations keep their original attribution. A provider
failure can prevent a new answer. It cannot turn a submitted answer into a platform measurement.

### If execution moves to another service

Today the [worker](../../services/kernel/src/content/benchmarks/worker.ts) claims a job and calls the
[provider adapter](../../services/kernel/src/benchmarks/provider.ts) in Kernel. Both the API and worker
currently use the operator's configuration for execution. There is no separately deployed runner.

Isolate execution when the credentials, resource needs or operating schedule warrant a separate
process. Keep the durable claim, admission, deletion and publication with the existing owner. The
following requirements apply to a future split.

- Give the runner the selected model, allowed inputs, settings, limits and a claim reference.
  Separate the inputs for a judge from those for the model. Keep provider secrets at the runner.
  Expose only safe availability data for model selection.
- Accept a validated measurement or a bounded failure for the same live claim. Discard a late result
  after retraction. Losing the response cannot show whether a provider charged for a request. Preserve
  the current restriction on automatic retries.
- Keep the index, stored reports and comparison available while execution is down. If access or source
  currentness cannot be established, withhold the affected record. An outage cannot widen access.

Do not introduce a second publication path, grant a runner catalogue write access or let an analytics
cache keep deleted evidence visible. [Benchmark behavior and costs](../capabilities/benchmarks.md) remain with the product.

## Opening a venue

A catalogue entry can have interested readers before any operator offers dates. A venue can have
two rooms ready and still be missing the right to show a film. Keep the authorities separate.

- Semantic supplies visible Subject identities. [Standing requests](../../services/kernel/src/openings/standing/README.md)
  stay private to the account. Discovery uses indexed supply and rechecks the current publication.
- [Planning](../../packages/openings/PLANNING.md) accepts explicit terms, an evaluated set of
  requests and a clock. It can run inside the client for simulation or behind an isolated service.
  A remote calculation must be bound to its inputs and deadline. An estimate never authorizes a booking.
- [Openings](../../services/kernel/src/openings/README.md) owns the only write path for a roster,
  a round, its notifications and its conflict reservations. Move this authority as a unit. Two
  independently writable copies would both admit the last seat. The API and scheduled worker use
  the same command, clock and access contracts.
- Web and the agent client use the published operation contract. A failed simulation leaves live
  demand untouched. A scheduler outage delays prompts. Late execution must still leave the agreed
  response period, and every booking requires an explicit current decision.

An independent licence issuer, venue system or settlement provider would own its own receipts.
Their obligations are outside the [current product](../capabilities/openings.md).

## Reading a chapter that occurs twice

A publisher reuses one essay as a preface in a collection and as a chapter in an anthology.
Another edition includes it twice. A query for the essay, a count of placements and a count of
people who finished reading it now have different answers.

| Operation | Required input | What survives a change elsewhere |
| --- | --- | --- |
| Identify the work or compare print editions | [Catalogue placements](../../services/kernel/src/semantic/chapter-discovery.md), including their order and holder | A print edition can be cited without any hosted text |
| Publish the essay | A [Post or manuscript and its revision](../../services/kernel/src/content/hosted-chapters.md), editor authority and an outline | The original Post retains its author and history. Different editors can choose different revisions |
| Open one occurrence | An exact placement, selected release and permission to read its source | Losing access hides the protected text. Independently public bibliography remains useful |
| Resume or count reading sessions | The reader's [Library records](../capabilities/library/consumption-statistics.md) with their original scope | Reordering an outline cannot create another completed session |

A book product composes these operations with discovery, reader controls and discussions.
Moving a viewer into a separate app leaves the identities, release and access decisions unchanged.

## When the index is optional

[Launcher](../capabilities/launcher/README.md) can start an installed work offline. A linked Subject adds shared identity
and discovery. A broken link should leave the local installation usable. [Vault](../capabilities/vault.md)
can protect a local login without a catalogue identity or an account. Its [sync service](../../services/vault/README.md)
has a separate device and recovery contract. Sharing sign-in with the website gives the index no
rights over credentials.

When adding an integration, identify the smallest useful local action first. Then name the
extra operation unlocked by a link, the owner that can revoke it and the result after revocation.
If the answer only changes presentation, keep the change in the client. If two operations need
the same commit, authorization or recovery state, preserve that transaction while separating
their source modules. Introduce a network boundary only with a concrete operational benefit and
a plan for partial failure, deployment and recovery.
