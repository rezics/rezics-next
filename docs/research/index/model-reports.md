# Which release earned a reported score?

[Current contract](../../capabilities/benchmarks.md#comparison-rules)

A reader sees 84.5% in one report and 86% in another. The same display name might identify
different releases. Two links could lead to the same paper. Before citing a difference, the reader
needs to recover the release, method, test conditions and evidence for each observation.

## What the references expose

- Hugging Face [model cards](https://huggingface.co/docs/hub/model-cards#evaluation-results)
  illustrate the older model-index format with a task, dataset, metric and source.
  The [evaluation results guide](https://huggingface.co/docs/hub/eval-results) now describes
  per-model files with a benchmark dataset, task ID and value. Dataset revision, attribution
  and setup notes are optional. A link to logs and a verified evaluation have different meanings.
  The [leaderboard API guide](https://huggingface.co/docs/hub/leaderboard-data-guide) describes
  both a dataset ranking and a model's results across datasets. A dataset revision alone cannot
  identify the evaluated model release.
- The Apache-2.0 Open LLM Leaderboard's
  [display explanations](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/blob/0ca4edb66d48a3cc9ea8090bb09bd39d846ecc5d/frontend/src/pages/LeaderboardPage/components/Leaderboard/constants/tooltips.js)
  describe normalized averages across all benchmarks or just visible columns. Its
  [table processing](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard/blob/0ca4edb66d48a3cc9ea8090bb09bd39d846ecc5d/frontend/src/pages/LeaderboardPage/components/Leaderboard/components/Table/hooks/useDataProcessing.js)
  passes the selected averaging mode and visible columns into data preparation. Hiding a column
  can therefore change what an average means.
- EleutherAI's MIT-licensed evaluation harness
  [CLI guide](https://github.com/EleutherAI/lm-evaluation-harness/blob/65a25f43a712bceced763bcb2a1e31e16936253f/docs/interface.md)
  separates the few-shot setting, result destination and optional sample logging. The
  [tracker](https://github.com/EleutherAI/lm-evaluation-harness/blob/65a25f43a712bceced763bcb2a1e31e16936253f/lm_eval/loggers/evaluation_tracker.py)
  saves aggregate and sample results separately. The
  [evaluator](https://github.com/EleutherAI/lm-evaluation-harness/blob/65a25f43a712bceced763bcb2a1e31e16936253f/lm_eval/evaluator.py)
  records a code revision. That revision identifies the evaluation software.

These are documentation and source observations from 2026-12-27. They establish which
distinctions the products support. They do not measure how often contributors supply the
metadata or establish that a published evaluation is reproducible.

## Applying the evidence

Keep the report and its exact release together in the address of a score. Let the reader
inspect the cited table and other reports for that release without guessing the release from
a name. Show method mismatches before the second choice and retain the original values even
when subtraction is unsupported. Only the custodian can compare contributor accounts.

A normalized ranking would require a shared scale, task set and aggregation policy absent
from an arbitrary pair of reports. Keep reported units and sample counts. A citation can
locate an external claim without authenticating it. An aggregate can be useful even if
no one supplied sample logs or permission to run a model.
