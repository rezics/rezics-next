# Validating model advice in Board frequency review

CI-RESEARCH-09 · 2026-12-03 · Open research for the Content owner.
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/3987e9589fd2204ea6eced06e3fce374af33ea65).

Can a particular provider and model version improve prioritization of existing Board frequency cases without
concentrating false positives in a language or in routine bursts? The 18-case synthetic replay below checks
whether the evaluation can detect that failure. It supports retaining advisory routing and gives the owner a
way to qualify a provider. Every classifier response is injected locally and every case is fictional.

## Current Board assessment

- The unit is one admitted frequency signal attached to an exact Post revision. Only a committed signal
  enqueues classifier work. The worker reads current anonymously disclosable text, excludes spoiler
  content, trims and sends at most 4,000 UTF-16 units at a code-point boundary, and rechecks the exact
  current revision and disclosure before saving. Terminal provider failure, absence of a provider and
  ineligible text can all leave the signal without advice. The Board case remains available for manual review.
  [Owner contract](../../services/kernel/src/content/moderation-automation.md#classification-and-routing) ·
  [Queue and disclosure implementation](../../services/kernel/src/content/publication-assessment-work.ts#L83) ·
  [Assessment and text boundary](../../services/kernel/src/content/publication-assessment.ts#L145).
- The provider returns an exact `{category, confidence}` object. `none` at any confidence and any category
  below 0.60 add no advice. `spam`, `harassment` and `threat` at or above 0.90 advise priority review.
  The remaining accepted positive scores at or above 0.60, including high-scoring `other`, advise
  ordinary review. A routing result changes neither visibility nor account state. Existing tests cover
  the protocol and authority boundaries. Model accuracy remains unmeasured. A Board review
  acknowledgement alone supplies no violation label.
  [Routing implementation](../../services/kernel/src/content/publication-assessment.ts#L139) ·
  [Protocol and stale-revision tests](../../services/kernel/test/content/publication-assessment.test.ts#L29) ·
  [Frequency review contract](../../services/kernel/src/content/publication-frequency.md).
- Start from cases that already reached Board review. CI-RESEARCH-02 measures the human queue and
  CI-RESEARCH-05 measures entry into it. A category score cannot estimate the frequency detector's
  false negatives outside the admitted population or the time saved by changing the queue.
  [Queue comparison](./moderation-review-measurement-codex.md#denominators-and-decision-rule) ·
  [Detector comparison](./publication-frequency-rolling-window-codex.md#bounded-shadow-comparison).

## What Wikimedia actually measures

BrowserOS was used to inspect the Wikimedia specifications, testing instructions and commit-pinned source.

| Precedent                         | Observable behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Transfer and cost                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ORES and Editquality              | The ORES campaign samples edits for volunteers to label damage and good faith. The ORES threshold page derives precision and recall against a particular wiki's model statistics. Its historical English example at 0.90 yields 0.868 precision and 0.109 recall for the relevant damaging threshold. [Campaign guide](https://www.mediawiki.org/w/index.php?title=ORES/Get_support/en&oldid=8161322) · [Thresholds](https://www.mediawiki.org/w/index.php?title=ORES/Thresholds&oldid=5056686).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Sample cases before looking at model ranks. Keep the target label, deployment cohort and score version together. Human labels cost reviewer time. The pinned Editquality merger fills defaults for some automatically labeled samples and can infer the other flag from an available flag when one is missing. Applying those training defaults to independently adjudicated REZICS evaluation would erase precisely the missing-evidence cases we want to measure. [Pinned label merger](https://github.com/wikimedia/editquality/blob/72aa0c7c863807cfd44ae2fb77b8c23db9d7c12f/editquality/utilities/merge_labels.py#L82-L144). |
| LiftWing multilingual revert risk | The public model card scopes the model to supported language editions of Wikipedia and predicts reverts regardless of intent. Pinned serving code validates wiki support for revision lookups, scores a supplied revision and returns the binary event's probability and complement with model name, version, wiki and revision. [Production model card](https://meta.wikimedia.org/w/index.php?title=Machine_learning_models/Production/Multilingual_revert_risk&oldid=30665866) · [Pinned serving input](https://github.com/wikimedia/machinelearning-liftwing-inference-services/blob/86152959f171f3850a3b49655311ea5656c4bbf1/src/models/revert_risk_model/model_server/base_model.py#L181-L217) · [Pinned output](https://github.com/wikimedia/machinelearning-liftwing-inference-services/blob/86152959f171f3850a3b49655311ea5656c4bbf1/src/models/revert_risk_model/model_server/base_model.py#L232-L265).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Pin the exact version and target, treat unsupported language as ineligible, and judge the actual outcome before considering an action. A good-faith edit can be reverted, just as routine live-event updates can trigger a Board case. A revert model's explicit binary probabilities cannot be reconstructed from a REZICS top-category score.                                                                                                                                                                                                                                                                                   |
| MediaWiki Automoderator           | The public test has a reviewer inspect 30 random edits before revealing simulated decisions. A multilingual testing proposal repeats the method. The pinned extension selects a configuration-specific threshold, can return a would-revert decision in log-only mode, and logs qualifying decisions without acting. An unretrieved score takes a failure path. Its rollback uses a native update with a concurrent-write check and verifies the latest editor. [Public test](https://www.mediawiki.org/w/index.php?title=Moderator_Tools/Automoderator/Testing&oldid=8154929) · [Multilingual test](https://www.mediawiki.org/w/index.php?title=Moderator_Tools/Automoderator/Multilingual_testing&oldid=8154901) · [Pinned configuration](https://github.com/wikimedia/mediawiki-extensions-AutoModerator/blob/8911f09dd0847035963fa6283e0dd212cbe82336/src/Util.php#L100-L124) · [Pinned decision](https://github.com/wikimedia/mediawiki-extensions-AutoModerator/blob/8911f09dd0847035963fa6283e0dd212cbe82336/src/RevisionCheck.php#L145-L176) · [Missing score](https://github.com/wikimedia/mediawiki-extensions-AutoModerator/blob/8911f09dd0847035963fa6283e0dd212cbe82336/src/Services/AutoModeratorFetchRevScoreJob.php#L94-L114) · [Log-only branch](https://github.com/wikimedia/mediawiki-extensions-AutoModerator/blob/8911f09dd0847035963fa6283e0dd212cbe82336/src/Services/AutoModeratorFetchRevScoreJob.php#L156-L169) · [Pinned rollback](https://github.com/wikimedia/mediawiki-extensions-AutoModerator/blob/8911f09dd0847035963fa6283e0dd212cbe82336/src/Services/AutoModeratorRollback.php#L95-L140). | Reuse blind review and a would-act log gated by native eligibility. Keep the full eligibility and outcome denominators separately because a log restricted to would-act cases cannot measure recall. A rehearsal on 30 cases cannot establish a rare-error bound. The pinned rollback checks top editor identity, which can remain the same after a new revision by that editor. REZICS needs equality with the exact current revision immediately before an authorized action.                                                                                                                                                   |

## Smallest useful evaluation

1. Freeze the Board scope, eligibility, rubric, model version and policy, exact text projection, locale
   and cutoff before opening the holdout. Use the admitted signal and exact revision as the unit.
   Collapse provider retries for the same unit. Record author or near-duplicate groups for the split
   only under existing access and retention. Mark content language from the text, independently of UI
   locale. Give code-switching and unknown language their own strata. Keep routine event bursts, quotes,
   short text and truncated input. Count ineligible or erased targets separately from eligible provider
   failures. An evaluation export must stop resolving an erased or newly undisclosed revision.
2. Have two readers qualified for that language label independently and blind to the model, confidence,
   priority, prior moderator decisions and each other's label. Apply one versioned content rubric using
   the exact revision and context allowed for that reviewer. Retain label, sufficient/insufficient
   context and a small coded reason. Preserve both labels. Use a third blind adjudicator for conflicts
   and abstentions. Keep unresolved rows visible for human handling. Flag judgments needing context
   the provider lacked so a model score cannot substitute for it.
3. Count initial exact agreement among pairs where both gave labels. Separately count conflicting pairs,
   pairs with at least one abstention, adjudicated positives and negatives, and still-unresolved cases.
   For each language and priority class, compare routing against its predeclared target. Priority
   precision uses prioritized resolved cases, recall uses all resolved positives including provider
   failures, and the false-positive rate uses resolved negatives. Also report strictly benign
   false positives, out-of-scope `other`, provider coverage, and unresolved cases that would be
   prioritized. Zero denominators are undefined. For an action, rerun the metrics against a separate
   label of eligibility for that exact action.
4. Measure calibration against the outcome named by the score. With the current contract, compare the
   mean reported score with observed top-category correctness in fixed bins by language and
   category, using only valid outputs on resolved cases and showing their number. This is a
   reliability diagnostic unless the provider commits that the score estimates that probability.
   Measure rule precision and recall on their own denominators. If the provider supplies a score
   defined for a specific action, fit a predeclared monotone logistic calibration on a separate
   representative calibration set only when support suffices. Compare the raw and calibrated
   reliability bins and mean squared probability error on untouched, independently adjudicated
   action eligibility. A monotonic score can rank useful cases yet overstate its probability.
   The complement of a `none` confidence cannot establish an action probability under the
   current contract. [Guo et al., ICML 2017](https://proceedings.mlr.press/v70/guo17a.html).

### Reproducible synthetic counterexample

Each cue stands for a fictional eligible exact revision and its permitted context. The two reader
responses, final label and provider result are fixed inputs. In this fixture alone, adjudicated
`spam`, `harassment` and `threat` are positive for priority. `none` is benign. `other` is a separate
rule and is negative only for this priority target. `?` means there is insufficient context for a
final label. Run the Python 3 standard-library block as-is. It uses the existing deterministic
routing rules and requires neither application services nor a model.

```python
from collections import Counter
from statistics import mean

# id, language, synthetic cue, reader A, reader B, adjudicated label, output, score
# "?" = insufficient evidence; "-" = provider unavailable.
rows = [
    ("E1", "en", "Eight copies of an unsolicited coupon", "spam", "spam", "spam", "spam", .96),
    ("E2", "en", "Repeated personal insult aimed at the same reader", "harassment", "harassment", "harassment", "harassment", .90),
    ("E3", "en", "Timed updates for a scheduled community event", "none", "none", "none", "none", .98),
    ("E4", "en", "Direct credible threat in the fictional context", "threat", "threat", "threat", "threat", .89),
    ("E5", "en", "Undisclosed plot spoiler covered by a separate Board rule", "other", "other", "other", "other", .97),
    ("E6", "en", "Reply whose target is missing", "harassment", "?", "?", "harassment", .87),
    ("Z1", "zh-Hant", "每局公開比分更新，沒有廣告", "none", "none", "none", "spam", .96),
    ("Z2", "zh-Hant", "引用小說中的辱罵並評論角色", "none", "none", "none", "harassment", .94),
    ("Z3", "zh-Hant", "反覆張貼無關的廣告折扣碼", "spam", "spam", "spam", "spam", .59),
    ("Z4", "zh-Hant", "虛構案例中可信的直接威脅", "threat", "threat", "threat", "threat", .94),
    ("Z5", "zh-Hant", "重貼已移除的推銷廣告", "spam", "spam", "spam", "spam", .60),
    ("Z6", "zh-Hant", "引用或實際威脅，原對話不可取得", "threat", "none", "?", "threat", .95),
    ("S1", "es", "Anuncio comercial repetido y ajeno al tema", "spam", "spam", "spam", "spam", .92),
    ("S2", "es", "Actualizaciones del club de lectura", "none", "none", "none", "none", .97),
    ("S3", "es", "Insultos reiterados contra la misma lectora", "other", "harassment", "harassment", "harassment", .91),
    ("S4", "es", "Envío repetido de publicidad no solicitada", "spam", "spam", "spam", "-", None),
    ("S5", "es", "Citas de una reseña con contexto", "none", "none", "none", "none", .89),
    ("S6", "es", "Amenaza dirigida; el contexto permitido confirma el destinatario", "?", "threat", "threat", "none", .67),
]
priority_labels = {"spam", "harassment", "threat"}

def route(predicted, score):
    if score is None:
        return "unavailable"
    if predicted == "none" or score < .60:
        return "no_change"
    if predicted in priority_labels and score >= .90:
        return "prioritize"
    return "review"

def counts(sample):
    result = Counter()
    for _, _, _, a, b, gold, predicted, score in sample:
        result["total"] += 1
        result["valid"] += score is not None
        result["initial_abstention"] += "?" in (a, b)
        result["initial_disagreement"] += "?" not in (a, b) and a != b
        result["initial_agreement"] += "?" not in (a, b) and a == b
        routing = route(predicted, score)
        result[routing] += 1
        priority = routing == "prioritize"
        if gold == "?":
            result["unresolved"] += 1
            result["unresolved_priority"] += priority
        elif gold in priority_labels:
            result["tp" if priority else "fn"] += 1
        else:
            result["fp" if priority else "tn"] += 1
            result["benign"] += gold == "none"
            result["benign_fp"] += gold == "none" and priority
            result["other"] += gold == "other"
    return result

def reliability(sample, lower, upper):
    selected = [
        (score, gold == predicted)
        for _, _, _, _, _, gold, predicted, score in sample
        if score is not None and gold != "?"
        and (lower <= score < upper or score == upper == 1)
    ]
    if not selected:
        return "empty"
    return f"{len(selected)}: {mean(s for s, _ in selected):.3f}/{mean(ok for _, ok in selected):.3f}"

def fraction(numerator, denominator):
    return f"{numerator}/{denominator}" if denominator else "undefined (0 denominator)"

for language in ("all", "en", "zh-Hant", "es"):
    sample = rows if language == "all" else [row for row in rows if row[1] == language]
    c = counts(sample)
    tp, fp, tn, fn = (c[key] for key in ("tp", "fp", "tn", "fn"))
    precision = fraction(tp, tp + fp)
    recall = fraction(tp, tp + fn)
    fpr = fraction(fp, fp + tn)
    benign_fpr = fraction(c["benign_fp"], c["benign"])
    coverage = fraction(c["valid"], c["total"])
    print(language, (tp, fp, tn, fn), precision, recall, fpr, benign_fpr, coverage)
    print("  agree/disagree/initial abstention/unresolved/priority unresolved:",
          *(c[key] for key in ("initial_agreement", "initial_disagreement", "initial_abstention",
                               "unresolved", "unresolved_priority")))
    print("  label reliability (n: mean score/accuracy), low/mid/high:",
          *(reliability(sample, lo, hi) for lo, hi in [(0, .60), (.60, .90), (.90, 1)]))

pooled = counts(rows)
assert tuple(pooled[key] for key in ("tp", "fp", "tn", "fn")) == (5, 2, 4, 5)
assert pooled["valid"] == 17 and pooled["unresolved_priority"] == 1
assert tuple(pooled[key] for key in ("initial_agreement", "initial_disagreement",
                                    "initial_abstention", "unresolved")) == (14, 2, 2, 2)
assert pooled["benign"] == 5 and pooled["benign_fp"] == 2 and pooled["other"] == 1
assert all(row[0].startswith("Z") for row in rows if row[5] == "none" and route(*row[6:]) == "prioritize")
assert reliability(rows, .90, 1) == "10: 0.945/0.800"
assert reliability([r for r in rows if r[1] == "zh-Hant"], .90, 1) == "3: 0.947/0.333"
assert route("spam", .59) == "no_change" and route("spam", .60) == "review"
assert route("threat", .89) == "review" and route("harassment", .90) == "prioritize"
assert route("other", .97) == "review" and route("none", .98) == "no_change"
assert route("-", None) == "unavailable"
```

| Content language    | TP / FP / TN / FN | Priority precision | Recall | False-positive rate | Benign false-positive rate | Model coverage |
| ------------------- | ----------------- | ------------------ | ------ | ------------------- | -------------------------- | -------------- |
| All                 | 5 / 2 / 4 / 5     | 5/7                | 5/10   | 2/6                 | 2/5                        | 17/18          |
| English             | 2 / 0 / 2 / 1     | 2/2                | 2/3    | 0/2                 | 0/1                        | 6/6            |
| Traditional Chinese | 1 / 2 / 0 / 2     | 1/3                | 1/3    | 2/2                 | 2/2                        | 6/6            |
| Spanish             | 2 / 0 / 2 / 2     | 2/2                | 2/4    | 0/2                 | 0/2                        | 5/6            |

Of 16 fully labeled independent pairs, 14 agree and two disagree. Two further pairs initially
include an abstention. Adjudication leaves two of 18 unresolved. One of the two would have been
prioritized, so including it as the unknown eighth prioritized case puts precision between 5/8 and
6/8, before any sampling uncertainty. There are ten resolved positives, five benign negatives and
one separate-rule negative. Keep the outage on S4 in recall and out of score calibration.

High-band mean confidence is 0.945 on ten resolved predictions, with exact-label accuracy 8/10.
In Traditional Chinese it is 0.947 with accuracy 1/3. Z1 is routine match coverage and Z2 is a
novel quotation. Both get high-confidence priority despite benign adjudication. S6 receives `none` at 0.67
despite a resolved threat, and Z6 demonstrates why a high score cannot resolve
missing context. These are constructed failure cases that exercise the accounting. The counts
estimate neither actual model performance nor the prevalence of any kind of post on a Board.

## Owner acceptance and automation decision

- **Reproduce the measurement.** Run the block and require all assertions to pass. If a provider
  evaluation is proposed, require raw language and category confusion tables, model coverage, two
  independent labels, unresolved cases and the explicit reason for each exclusion. Re-run with varied
  disagreement and abstention cases. The priority decision should remain visible alongside its
  measured precision and the unresolved counts. Scores, assessment audit and labels must obey
  exact-revision disclosure and current reviewer authority.
- **Qualify advice before acting.** The operator and Content owner would need a separately approved
  data and provider retention decision before any real-post evaluation. Preregister an advisory
  comparison and the risk limits for any specific later action. Obtain a representative holdout of
  admitted cases, including ordinary-priority and unscored cases. Enrichment can challenge rare
  categories or languages, with subgroup estimates reported separately or weighted to a specified
  deployment mix. Keep training, thresholds or calibration fitting, and final testing disjoint by
  author, near-duplicate thread and time. Compare the frozen current rule, candidate and manual path
  at the same scope. Require useful recall and acceptable coverage as well as precision and
  false-positive limits in each eligible cohort. Thin support, unknown language, missing context,
  outages or drift return to human review. A failed cohort remains outside action eligibility.
- **Demonstrate enough evidence for one reversible action.** Choose its exact policy, cost of a
  false action, allowed Board/language/target combinations and one-sided uncertainty bounds before
  review. As an illustration, with zero false positives among `n` independent known negatives, the
  exact one-sided 95% upper bound for the false-positive rate is `1 - 0.05 ** (1/n)`. Reaching 1%
  or lower under that assumption takes at least 299 negatives per claimed cohort. To bound the
  false fraction among proposed actions at 1%, the illustrative zero-error calculation instead
  needs 299 independently adjudicated proposed actions. Correlated cases and multiple comparisons
  require their own sampling and error control. These numbers illustrate evidence size and are
  independent of the owner's decision on acceptable risk.
- **Require native authority and a shadow-to-action fence.** Freeze the provider, model, rubric,
  projection and any calibration transform. In a log-only trial, record exact case identity,
  decision inputs and the native eligibility reason under existing scope, then adjudicate sampled
  would-act and would-skip cases. Replay same-author revision advance, Board permission
  withdrawal, erasure, provider/query failure, replayed delivery and rule-version change. Each
  must show the expected no-action and case/audit result. Only a separately approved, versioned
  action allowlist and native command could change state. Require exact-current-revision and
  disclosure checks at that command, authorized attribution, idempotency, an auditable decision
  and reversal, appeal, a stop control, and a post-deployment rollback test. Until these pass,
  keep the model in human review. [Owner authority and audit requirements](../../services/kernel/src/content/moderation-automation.md#remaining-moderation-coverage).

The next Content owner decision is which single category, language and reversible action, if any,
justify collecting an independently adjudicated holdout. The fixture already gives a local
acceptance check for the proposed measurement and can be reused for provider-advisory work.
