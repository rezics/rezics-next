# Can a colleague reconstruct a release decision?

[Current contract](../../capabilities/benchmarks.md#decision-sheet)

The [saved sheet](modelbrief.md) preserves a reader's requirements in one browser.
Copying its address to a colleague opens that colleague's own sheet. A public
comparison link solves a different part of the problem. It identifies two releases
and one scope but omits the other requirements, thresholds and the reader's reasons.
I would use a comparison link for a question about one score. For a release decision
I would share a dated record with a link back to each public scope.

## Which details travel with a result?

The [MLCommons Inference Datacenter results](https://mlcommons.org/benchmarks/inference-datacenter/)
opened with a round, division and availability selection. In the v6.1 Closed table
I could distinguish a result ID, system, accelerator and software. The page showed
an as-of date and offered raw results and a change log. Scenarios define both the
request pattern and the measure. Changing the division changes the rules for the
model itself. A row detached from the selected table can lose all of that context.

The [MLPerf results guidelines](https://github.com/mlcommons/policies/blob/a4520be877271064ceff8339b837edb67027537b/MLPerf_Results_Messaging_Guidelines.adoc)
also address attribution, result IDs, retrieval dates and the qualifications needed
when communicating results. Keep the official source for publication. REZICS cannot
supply missing submission details, certify a claim or grant permission to reuse a
publisher's material. Its check time records when the browser read the reports.
The dates on the reports record when each was submitted to REZICS. Neither establishes
when a model was evaluated.

The [English to French model card](https://huggingface.co/Helsinki-NLP/opus-mt-en-fr#benchmarks)
lists BLEU and chr-F against separate sets, including development and test data
for news discussion. Even with the same language pair and score name, dropping
the split would change the question. The [Hub evaluation format](https://huggingface.co/docs/hub/eval-results)
identifies the dataset and task, with further details such as a revision and setup
notes available when supplied. The source can change or disappear. A link helps
the recipient check the latest evidence, while a dated record explains an earlier
choice.

## Why preserve separate requirements?

In the [Open LLM Leaderboard](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/blob/0ca4edb66d48a3cc9ea8090bb09bd39d846ecc5d/README.md)
(Apache-2.0), [useProcessedData](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/blob/0ca4edb66d48a3cc9ea8090bb09bd39d846ecc5d/frontend/src/pages/LeaderboardPage/components/Leaderboard/hooks/useDataUtils.js)
can use the visible metric columns when computing an average, or include all of them.
The same module handles pinned rows separately during filtering. This is useful
for exploring a large field. A reader reproducing a ranking would need to know which
metrics counted. In a release decision, omitting a requirement could hide the very
failure that prevented adoption. I read the public pages and source without
submitting an evaluation, running a model or importing any third-party results.

Consider the [fictional railway reports](../../../apps/web/src/stories/discover/benchmark-fixture.ts).

- Station Lab and Harbour match on the recorded translation method, English to French
  test conditions, error measure, direction, unit and evidence type. At a maximum
  error rate of 7%, B passes at Station Lab with 6% and misses at Harbour with 9%.
  A misses with 8% and passes with exactly 7%. Agreement about the recorded method
  still leaves a disagreement about which release meets the requirement.
- Two timetable reports both say accuracy and Spring 2026. Station Lab gives A
  84.5% on a specified test split. Tern reports 0.85 as a ratio, supplies no
  conditions and declares its own result. Converting the ratio would leave both
  the provenance and the test conditions unresolved. Withhold the target and
  keep both reports identifiable.
- With latency left open, A's 175 ms has no pass criterion. B has no measurement.
  A target of zero would produce a different decision for A. B would still be unknown.

## What a recipient can recheck

In the Web sheet, save the choices and open **Export decision**. The preview reads
the selected reports again. When I reopened the same local selection against a
fixture where the first report ID now described translation, the preview showed
the current observations and withheld the former 80% accuracy minimum. In production
a replacement with a new identifier needs a new selection. Unavailable scopes leave
numbered gaps. A failed read cannot silently contribute cached scores.

Review the text and decide whether to include the private note. Copy it or keep a
plain text file. The recipient can follow the public links to inspect citations
and current access. The record contains selected observations and their reported
basis. It cannot restore withdrawn material, establish identical samples, show
statistical significance or reproduce a run. Stored copies remain with their holders
after a sheet is cleared.
