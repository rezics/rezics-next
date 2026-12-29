# Which release has evidence for both jobs?

[Current contract](../../capabilities/benchmarks.md#decision-sheet)

For an editor choosing a timetable extractor that must also translate station names,
I would review two [saved sheets](modelsheets.md) together. Keep the same release A
and read both alternatives against each publication. A single score can give a good
answer to the wrong question.

## When the order changes

I opened the archived [Open LLM Leaderboard](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard).
The table showed an average beside IFEval, BBH, MATH, GPQA, MUSR and MMLU-PRO. In the
two MaziyarPanahi rows I inspected, calme-3.2-instruct-78b led calme-3.1-instruct-78b
on the displayed average (52.08% versus 51.29%). IFEval reversed that order
(80.63% versus 81.36%). The surrounding task columns make the reversal easy to spot.
Those were archived table values. I did not reproduce the evaluations.

On the [Qwen2.5-7B-Instruct model card](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct),
the evaluation results included separate LEXam open-question and four-choice rows.
A link to the same benchmark does not mean the question format was the same.
The card also linked to the source for each result. I would keep that route to
evidence beside the observation it explains.

I inspected [make_table in EleutherAI’s evaluation harness v0.4.8](https://github.com/EleutherAI/lm-evaluation-harness/blob/v0.4.8/lm_eval/utils.py)
([MIT](https://github.com/EleutherAI/lm-evaluation-harness/blob/v0.4.8/LICENSE.md)).
The writer carries version, filter, shot count, metric and direction alongside
the value, and attaches the corresponding standard error when available.
REZICS receives published results with varying amounts of context. Preserve
the supplied conditions and sample counts. A sample count alone cannot
establish identical examples or supply the missing uncertainty.

## One table, two decisions

In the Web example both sheets are called Station pilot. Both challengers
are called Kestrel 3.3. With release 10 as A, the timetable report gives
release 13 an accuracy of 88% and release 14 a real zero. If the sole requirement
is 80% accuracy, 13 clears it. Now require a translation error rate of at most
7% as well. Neither translation source measured 13. Station Lab reports 6%
for 14 and Harbour reports 9%. I would defer a combined rollout. Counting missing
errors as zero would turn an unanswered question into a pass.

From **Reports → Decision sheet**, choose **Compare sheets**. The shared baseline
needs an exact ID. B1 is the active sheet’s candidate. B2 is the other candidate.
Use the second selector when several sheets qualify. Follow the report ID and
source details under each requirement. Different ordered report selections
stay separate even if their metric names coincide. Reading two complete sheets
in parallel would force a reader on a phone to remember the first result while
scrolling to the second. Instead each publication has one short row of scores.

Rechecking a shared report once gives both columns the same evidence while
each sheet keeps its own target and fingerprint. In the changed example only
13’s accuracy is corrected to 79.5%. Its old judgment disappears. The unchanged
zero for 14 still misses the target. A dictionary-assisted translation test
needs its own conditions, and a withdrawn latency table leaves a gap.
Use **Back to sheet** to review a correction or edit a note. This review
does not merge notes, switch the saved pair or create a shareable comparison.
When the baselines differ, use the individual sheets. The extra reads buy
a fresh check of two decisions, bounded by ten distinct report selections.
