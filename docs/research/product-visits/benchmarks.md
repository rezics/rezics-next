# Which release would you choose for this translation task?

[Current contract](../../capabilities/benchmarks.md#comparing-releases)

**Use Reported scores to share a decision about two known releases on a named measure.**
Keep the original model card for intended use, limitations and files. Keep a suite leaderboard
for discovery across a fixed set of tasks. A report can support a narrower claim even when
neither the evaluation code nor the model is available.

## What a reader can recover

**Start at a model.** On the public [Helsinki English–French card](https://huggingface.co/Helsinki-NLP/opus-mt-en-fr#benchmarks)
I found language direction, preprocessing, dated links for weights, translations and scores,
and a table with BLEU and chr-F for each test set. The headline depends on the row. The card
shows BLEU 27.5 for news-test2008 and 50.5 for Tatoeba. Both describe the same model. Sending a
model name and the larger number loses the condition that explains the gap.

The Hub's [card guidance](https://huggingface.co/docs/hub/model-cards) covers model use and
limitations. Its [evaluation format](https://huggingface.co/docs/hub/eval-results) stores
results in the model repository. It requires a benchmark dataset and task ID. Dataset revision,
attribution and notes about the setup can be omitted. The dataset revision identifies a different
object from the model release. I would check both before attributing a difference to the model.

**Start at a ranking.** The public [Open LLM Leaderboard](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard)
identified itself as archived and displayed 4,576 entries, filters, column controls and links
from a row to the model and its detailed results. On the initial table, calme-3.2-instruct-78b
led calme-3.1-instruct-78b on Average, 52.08% to 51.29%. On IFEval the order reversed, 80.63%
to 81.36%. The [suite description](https://huggingface.co/docs/leaderboards/open_llm_leaderboard/about)
explains the six tasks. These displayed values illustrate a choice of scope. They say nothing
about translation quality.

The [Apache-2.0 project at 0ca4edb](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/blob/0ca4edb66d48a3cc9ea8090bb09bd39d846ecc5d/README.md)
describes pinning models. The [column descriptions](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/blob/0ca4edb66d48a3cc9ea8090bb09bd39d846ecc5d/frontend/src/pages/LeaderboardPage/components/Leaderboard/constants/tooltips.js)
explain score normalization. The [table hook](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/blob/0ca4edb66d48a3cc9ea8090bb09bd39d846ecc5d/frontend/src/pages/LeaderboardPage/components/Leaderboard/components/Table/hooks/useDataProcessing.js)
supplies average mode and visible columns to data processing and pinned models to filtering.
Those inputs belong to the meaning of a ranked view.

**Follow Compare models.** The separate [comparator](https://huggingface.co/spaces/open-llm-leaderboard/comparator)
returned a runtime error on this visit. Its [source at 19703ee](https://huggingface.co/spaces/open-llm-leaderboard/comparator/blob/19703eef3712d1f7feec039f7e28ae9d4722489c/app.py)
defines multiple model selection, task choices, configuration loading and subtask details.
The [Space metadata](https://huggingface.co/spaces/open-llm-leaderboard/comparator/blob/19703eef3712d1f7feec039f7e28ae9d4722489c/README.md)
gave no license. I could inspect the intended interaction but could not verify reopening a
selection. No account, evaluation or model invocation was involved.

## Follow the decision in REZICS

1. From **Browse by type → Reported scores**, open a measurement to anchor the first release.
   To add a second source, use **Compare** on a report, continue across directory pages and
   choose **Compare reports**. The [directory](../../../apps/web/src/benchmarks/reports.tsx)
   checks the first report again when it leaves the page. The reader can inspect a mismatch
   before committing to the second report.
2. Use **Compare releases** on the report or report pair. Check short references where names
   coincide. A and B now mean two exact releases. A row in the earlier report comparison asked
   how much two sources disagreed about one release. The [focused view](../../../apps/web/src/benchmarks/release-decision.tsx)
   asks which release scored better within each source. A missing score stays visible. A release
   can have observations in both reports without entering a pooled result.
3. Open a score, check its sample count and table, then return to the decision. Follow the
   publisher to see the full report. The [reader](../../../apps/web/src/benchmarks/api.ts)
   requires the requested reports in order and rejects duplicate release IDs. A public link
   carries the order and scope. It cannot preserve access after withdrawal.
4. Use **All model releases** to reconsider the selection. For a different method, return to
   Reports. The picker covers the complete selected reports. It cannot discover every release
   that might have been measured in a different publication.

## A choice that reverses

In the fictional [translation example](../../../apps/web/src/stories/discover/benchmark-fixture.ts),
Station Lab reports 8% error for Kestrel 3.2 and 6% for 3.3. Lower is better. B leads by two
percentage points. Harbour gives the same releases 7% and 9% under the same stated conditions.
The second report favors A. Even two counts of 400 do not identify the examples used. Check the
cited tables before choosing either release. If one instead measured accuracy or left the setup
blank, even a claim that two comparable evaluations disagree would go too far.

This is a useful replacement for emailing two table coordinates and a subtraction. It cannot
establish statistical significance, inspect undisclosed samples, certify a source, reconstruct a
leaderboard or establish that a release is suitable for a different task.
