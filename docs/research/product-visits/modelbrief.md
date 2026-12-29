# Would the same release clear both requirements?

[Current contract](../../capabilities/benchmarks.md#decision-sheet)

Use the **Decision sheet** for two known releases when a reader needs to explain
which requirements matter and revisit the same published observations. Keep the
model card for intended use, licensing and limitations. Keep an evaluation viewer
when the question depends on inspecting individual failures. An aggregate report
cannot explain a particular answer.

## What changed when I switched tasks

On the public [Qwen2.5-7B-Instruct card](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct)
I found two LEXam values, 16.67 for open questions and 29.28 for four choices.
Both result links pointed to [the same submission](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct/discussions/34).
The source and leaderboard links had different destinations. Following the
[leaderboard link](https://huggingface.co/datasets/LEXam-Benchmark/LEXam?eval_result=Qwen/Qwen2.5-7B-Instruct)
opened the open-question table. I switched the task to
[Mcq 4 Choices](https://huggingface.co/datasets/LEXam-Benchmark/LEXam?leaderboard_task_id=mcq_4_choices).
The leading row changed. I could still find the model and 29.28, but the address
now identified the task and had lost the model parameter. The two values answer
different questions. Subtracting them would say little about a release change.

The Hub [evaluation format](https://huggingface.co/docs/hub/eval-results) puts
the score in a model repository and identifies the benchmark dataset and task.
Dataset revision, source and setup notes can be absent. A model release, benchmark
edition and report locator therefore need separate treatment. In REZICS the
method or version comes from the report. A publication date cannot fill in an
omitted edition.

## What an evaluation viewer can recover

The [Promptfoo viewer guide](https://www.promptfoo.dev/docs/usage/web-ui/)
describes metric filters, an evaluation diff and bookmarkable display state.
In [Promptfoo 0.120.0](https://github.com/promptfoo/promptfoo/blob/0.120.0/LICENSE)
(MIT), [CompareEvalMenuItem](https://github.com/promptfoo/promptfoo/blob/0.120.0/src/app/src/pages/eval/components/CompareEvalMenuItem.tsx)
rejects the current evaluation and asks the picker to filter by dataset.
[MetricFilterSelector](https://github.com/promptfoo/promptfoo/blob/0.120.0/src/app/src/pages/eval/components/MetricFilterSelector.tsx)
resets filters before applying one metric. Those components explain a narrower
interaction than the entire viewer. I would retain the explicit second choice.
Replacing one metric with another would lose the first constraint in this visit.

The [Inspect log viewer guide](https://inspect.aisi.org.uk/log-viewer.html)
shows how to filter incorrect samples and check whether answer extraction failed.
A reader who needs that diagnosis should use the original logs where available.
I inspected the guides and Promptfoo source. I did not run either system, sign in,
download models or submit evaluations.

## A choice that changes

Consider the fictional [railway reports](../../../apps/web/src/stories/discover/benchmark-fixture.ts).
For station names, require at most 7% translation errors. Station Lab gives A 8%
and B 6%. B alone qualifies there. Add a timetable extraction requirement of at
least 80% accuracy. A records 84.5% and B records zero. Neither release now meets
both requirements at that lab. A reader who looks only at translation would have
chosen B.

Harbour reports 7% and 9% translation errors. Taking Harbour as the applicable
source changes the choice to A against the original accuracy requirement.
Record why that source applies, or defer. Taking a mean would hide the source
disagreement. A separate latency report gives only A a measurement. No result
for B establishes either success or failure.

## Returning to the decision

1. Open **Reported scores**, choose a public report and use **Compare releases**.
   Start the sheet from the ordered pair. This fixes which release A means even
   if another report orders its results differently.
2. From either release on the sheet, browse its reports, including later pages.
   Open one or compare two and add a requirement. Use a pair to check disagreement
   about the same measure. Keep different methods in separate requirements.
   The [sheet](../../../apps/web/src/benchmarks/decision-sheet.tsx) reads each
   scope in full and applies the report comparison rules before offering a target.
3. Save limits and reasons locally. Return via **Reports → Decision sheet**.
   Follow a score back to the report and its locator. A changed observation needs
   review. An inaccessible pair leaves a gap even if one source remains public.
   A copied public comparison carries neither limits nor notes.
4. The [local record](../../../apps/web/src/benchmarks/decision-store.ts) has room
   for five requirements. At most five independent reads and eighty observations
   suffice to recheck them. This bounds work per visit, even if the directory
   grows. It cannot discover an unselected replacement report or provide a
   historical copy of a withdrawn result.
