# Measuring Board moderation review delay and recoverability

CI-RESEARCH-02 · 2026-12-03 · Open research for Community and Moderation.
[Improvement queue](https://github.com/rezics/rezics-next/blob/abd980fac7f0e36a12496a6684107f525eeeb6b2/docs/development/continuous-improvement.md#active-and-ready-increments) ·
[First study](continuous-improvement-precedents.md) ·
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/d3fa4a9f409d6309308e3b151d8cca1a0cc94efd).

Does displaying how long a Board signal has been pending and surfacing its retained disposition shorten time to a
first human review while preserving recovery of eligible pending cases? A shorter median among finished cases
can result from leaving older cases untouched. Measure a fixed cohort through a fixed deadline, give older cases a
recovery task, and require an authorized second reviewer to retrieve an exact disposition. Treat the study as
evidence for the owner after CI-MOD-01 lands. The experiment uses synthetic Board material and leaves publication,
enforcement and classifier rules with their owners.

## Open-source precedents

### MediaWiki FlaggedRevs

BrowserOS opened English Wikipedia's live **Pages with edits awaiting review** and **Review log**. The queue offered
a **Since** column, page links and a **Review** diff link. Following the Since link flipped the exposed sort
direction. Only one pending row was present at that observation, so direction was verified at the control level.
The separate public log showed dated review entries. This publication workflow provides a visible way to find older
work and separately inspect past actions. Its public disclosure reflects that wiki's content model.
[Live pending queue][wiki-queue] · [live review log][wiki-log] · [extension guide][wiki-guide].

At the pinned REL1_45 revision, the tracked page row retains the stable revision and the timestamp of the first
edit after it. A later edit is grouped under the same page and does not reset that timestamp while the first edit
remains pending. The pager selects non-null pending timestamps and lets the user sort on that field. The displayed
age derives from the stored timestamp. The diff link compares the stable revision with the current one, so its
destination can change between list read and inspection. The submit path checks current `review` authority on that
title, resolves the selected revision and can reject a conflict with the supplied prior review timestamp. In the
approval path, a known prior review with identical flags returns without adding a second entry. A changed review
logs the performer, target, selected revision and previous stable revision. That branch demonstrates a duplicate
disposition guard at its observed state, with transport and concurrent replay remaining separate concerns.
[Pending clock][wiki-age-source] · [pager query][wiki-pager] · [sort control][wiki-sort] ·
[diff and age rendering][wiki-row] · [current submit check][wiki-right] ·
[duplicate approval guard][wiki-duplicate] · [audit event][wiki-audit].

Adopt the distinction between an open item's age and the date of a later edit or processing attempt. Use a
stable tie-breaker, explicit sort semantics and a bounded continuation if the owner later tests oldest-first.
Repeated edits can be useful to group in a wiki's page-level diff. Grouping all reports by target in REZICS
could hide a second independent report or attach an old review to a new exact revision. Use the native signal
and its exact target as the experiment's identity. A timestamp alone provides no evidence that the correct
old item remains reachable after a cursor move.

### Mastodon

The pinned Mastodon v4.7.7 staff flow opens Reports (`/admin/reports`), defaults to unresolved, pages by
report ID descending, groups the current Web page by target account, and opens an exact report. The detail shows report creation time,
assignment or resolver, and action history. The Web action can resolve or reopen the same report and calls the audit
logger after the report update. The role policy uses `manage_reports` for both viewing and updating reports. API
tokens additionally distinguish read from write scopes. Resolving sets actor and time, reopening clears those
current-row fields, and the retained action log supplies earlier actions. The authenticated workflow was traced
through official documentation and source in BrowserOS.
[Reports API design][mastodon-docs] · [UI list and grouping][mastodon-list] · [status filter][mastodon-filter] ·
[page ordering and commands][mastodon-controller] · [creation time][mastodon-time] ·
[role policy][mastodon-role] · [API admission][mastodon-api] · [row state and history][mastodon-state] ·
[audit fields][mastodon-audit].

An inbound ActivityPub Flag can pass its same-host report URI through to ReportService. That service creates a
report for each call. If another unresolved report targets the same account, it suppresses staff notification for
the new report. The schema stores `uri` without a unique URI index in this pin. This path demonstrates notification
coalescing while preserving distinct report rows. It supplies no evidence of a transport-wide exactly-once guarantee.
[Inbound Flag handler][mastodon-flag] · [write and notification][mastodon-create] · [report schema][mastodon-schema].

Recent-first intake can surface active cases quickly and bury low-volume older cases beyond the first page. Target
grouping reduces notification load while reviewers still need to recover individual evidence. Measure items by unique signal and count delivery attempts separately. Its Board read and command permissions must
remain independent in the trial. Borrow a searchable exact disposition, while retaining the existing Board and
target disclosure rules for history and replay. A muted notification or a closed item alone cannot stand in for
an auditable human decision. The Mastodon controller shows separate update and log calls. Verify REZICS's
pair of state and audit records after retry before counting a durable disposition.

## Smallest useful REZICS comparison

At this revision, the normal `/boards/{id}/moderation/signals` page shows an absolute time and calls the Board
signal endpoint. Kernel stores `detectedAt` from the source publication event that completed the threshold,
pages newest first on `(detected_at, signal_id)`, and rechecks Board authority and exact Post disclosure.
Six distinct first publications in the same Board/account/minute create a signal. A replay of an already counted
Post has no second contribution. Signals currently expire at seven days. A late delivery can therefore produce an
old source time on a newly admitted case. Measure **source age** from `detectedAt`, and record **queue-ready time**
from the first fixture observation of durable eligibility of that exact signal. The trial uses a shared staffed
start after all timed signals are ready. Repeated deliveries and classification updates leave that start fixed.
[Signal contract](../../services/kernel/src/content/publication-frequency.md) ·
[source and deduplication](../../services/kernel/src/content/publication-frequency.ts#L124) ·
[bounded queue and visibility](../../services/kernel/src/content/publication-frequency-list.ts#L99) ·
[Board queue UI](../../apps/web/src/moderation/publication-signals/view.tsx#L34).

Run two paired fixture blocks after CI-MOD-01 is available. Each arm within a block has 8 timed signals, one
for every combination of English or Traditional Chinese, independently labelled actionable abuse or ordinary
high-frequency posting, and older or recent start age. Use analogous but different text and signal IDs across
blocks. Benign signals use six normal publications at the same volume as abuse, for example chapter
announcements or club-event replies. In block 1, one language-capable moderator uses A and a second uses B on
isolated copies of the same queue. Swap arms for block 2 with new cases. Record denominators per block and arm.
Hold staffing, time budget, Board permissions, arrival shape, order/tie-breaker, priority advice and commands
fixed. Use explicit labels agreed by two independent readers before the trial, blinded to queue treatment and
classifier output. Retain disagreements and abstentions as counts outside the labelled truth denominators.

- **A** uses the absolute timestamp and the ordinary disposition receipt path. **B** adds localized elapsed
  time from the fixture's queue-ready time, the same absolute source time, and a visible route to exact
  retained disposition history. Use the fixture timestamp for this trial. A surface with only detectedAt can
  label relative source age as detection age. Both arms use the same persisted decisions, authorization and
  idempotency. Keep queue order identical to test the combined interface change. A later comparison with one
  change at a time can attribute an observed difference.
- **Pending recovery** uses two extra older sentinel signals, one per language, held pending in both arms.
  Add one visible and one concealed control ahead of them. With the eight timed cases, this supplies ten
  candidates before the sentinels at the current page size, while one concealed candidate makes that page sparse.
  In a reset snapshot before dispositions, give the authorized reviewer the same retrieval task and time budget
  in each arm. Count exact Board/signal/revision recovered through the normal queue or its authorized recovery path. Separately task a second authorized reviewer
  with recovering an exact reviewed sentinel and its actor, time, result and audited revision after refresh. Do
  this within the owner-approved retention window. A pending sentinel discovered only by an operator query is a
  miss in the user journey.
- **Delivery and authority controls** replay an identical source delivery before and after disposition and retry
  an authorized disposition with its original key. Check one signal, unchanged source time, one result and one
  audit effect. An independent supported signal stays independently visible. Open the same window as a read-only
  moderator, as a moderator of another Board and before revoking command authority. Submit from a stale page
  and replay after revocation. Expect denied operations with zero state/audit mutation and zero protected
  projection for viewers whose read access is denied. With read access held, revoke only the command grant to
  show why list read success is insufficient. Test a fresh authorized session after cursor expiry. Keep these
  control attempts outside the reviewer latency denominators.
  [Existing native signal fixture](../../services/kernel/test/content/publication-frequency.test.ts) ·
  [Web cursor and reader fixture](../../apps/web/tests/moderation-publication-signals.test.ts).

### Denominators and decision rule

| Measure                      | Observation and denominator                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First human review by H      | An explicit authorized inspection of the exact evidence, excluding list impressions, prefetch, classifier results, duplicate reads and automatic jobs. Count first such review by H over all initially eligible unique timed signals.                                                                                                                                                                                                                                                       |
| Review delay                 | Minutes from the common staffed start to first review, capped at H for every timed case. Report the arithmetic mean of those capped waits, untouched cases, and review-by-H coverage. Log source age and queue-ready time separately. Use H = 20 minutes as a trial cutoff.                                                                                                                                                                                                                 |
| Durable disposition delay    | Same start and denominator, stopping at the first committed authorized disposition on that signal and exact revision. Record completion by H and capped wait. An acknowledgment without a judgement may finish review and disposition while leaving the policy label unknown.                                                                                                                                                                                                               |
| Pending and history recovery | Exact successes over the two preassigned pending retrieval tasks and the preassigned reviewed retrieval task, with a two-minute budget each. Report the oldest eligible pending age at the end of the timed block from the fixture oracle. Record expiry and withdrawal separately from completion.                                                                                                                                                                                         |
| False positives and misses   | Count an independent human judgement of actionable abuse on an adjudicated benign signal as a false positive. Use all adjudicated benign timed signals as the denominator and show evaluated-negative coverage, including unresolved or abstained cases. Report adverse judgements over evaluated negatives as a companion rate. Count actionable cases uncovered or unclassified at H separately from reviewed actionable cases judged benign. Break out language and normal-burst counts. |
| Delivery and authorization   | Count source deliveries, unique committed signals, idempotent retries, and durable audit entries per exact success. Denied attempts, cross-Board/withdrawn disclosures and unauthorized effects each have their own explicit attempt count.                                                                                                                                                                                                                                                 |

A harmless frequency window still satisfies the detector's structural condition. A human or, in a separate
analysis, the optional classifier can misclassify that case. Do not use the number of flagged windows as the
false-positive denominator. This sample conditions on an emitted signal and can estimate neither site-wide
abuse recall nor the rate of detector misses. Report unresolved labels explicitly so incomplete coverage cannot
appear as improved quality. Keep classifier false positives over independently labelled benign signals with a
classifier result, and report classifier result coverage over all eligible signals. Do not mix those rates with
human judgements. [Classifier advice and disclosure](../../services/kernel/src/content/moderation-automation.md).

Advance a candidate to a larger trial only if the capped first-review and disposition waits improve, review
coverage holds, both older pending cases and the exact historical record are recoverable, and access/replay
controls pass. Inspect per-language errors and disagreement even if the pooled metric improves. The small fixture
can reject a misleading improvement. A causal effect size requires repeated counterbalanced blocks and enough cases
in each language. Keep only synthetic identifiers, event and decision time, stage, outcome, authority result and
fixture label in the local observations. Raw bodies, operator identities and Board evidence remain in their owners'
existing surfaces.

## Executable metric counterexample

This Python 3 standard-library block uses artificial observations for the eight-cell design. Times are minutes
after staffed start. It exercises faster complete cases hiding a stalled old cohort, a false positive concentrated
in one language, a duplicate that must not replace the original observation, and an unauthorized write leaking
into audit. The data is a measurement check. It does not exercise a REZICS route or estimate moderator performance.

```python
from statistics import mean, median

H = 20
cases = [
    (language, age, truth)
    for language in ("en", "zh-Hant")
    for age in ("older", "recent")
    for truth in ("abuse", "ordinary")
]
pending_tasks = {"older-en", "older-zh"}
history_tasks = {"reviewed-revision"}

def summarize(review, decision, called_abuse, recovered, history):
    def timing(values):
        finished = [minute for minute in values.values() if minute <= H]
        capped = [min(H, values.get(case, H)) for case in cases]
        finished_median = median(finished) if finished else None
        return finished_median, mean(capped), (len(finished), len(cases))

    false_positives = {}
    for language in ("en", "zh-Hant"):
        negatives = {case for case in cases if case[0] == language and case[2] == "ordinary"}
        judged = {case for case in called_abuse if decision.get(case, H + 1) <= H}
        false_positives[language] = (
            sum(called_abuse[case] for case in negatives & judged),
            len(negatives),
            len(negatives & judged),
        )
    return (
        timing(review), timing(decision),
        (len(pending_tasks & recovered), len(pending_tasks)),
        (len(history_tasks & history), len(history_tasks)),
        false_positives,
    )

def observation(minutes, false_positive=None):
    reviewed = {case: minute for case, minute in zip(cases, minutes) if minute is not None}
    decided = {case: minute + 1 for case, minute in reviewed.items()}
    called_abuse = {case: case[2] == "abuse" or case == false_positive for case in decided}
    return reviewed, decided, called_abuse

baseline = summarize(*observation([5, 6, 8, 9, 10, 11, 13, 14]), pending_tasks, history_tasks)
improved = summarize(*observation([3, 4, 5, 6, 7, 8, 9, 10]), pending_tasks, history_tasks)
misleading = summarize(
    *observation([None, None, 2, 3, None, None, 4, 5], ("zh-Hant", "recent", "ordinary")),
    set(), set(),
)
assert summarize({}, {}, {}, set(), set())[0] == (None, H, (0, 8))
assert improved[0] == (6.5, 6.5, (8, 8))
assert improved[1] == (7.5, 7.5, (8, 8))
assert misleading[0][0] < baseline[0][0] < misleading[0][1]
assert misleading[0][2] == (4, 8) and misleading[1][2] == (4, 8)
assert misleading[2:4] == ((0, 2), (0, 1))
assert misleading[4] == {"en": (0, 2, 1), "zh-Hant": (1, 2, 1)}

deliveries = [("board-a", "signal-1", 0), ("board-a", "signal-1", 8), ("board-a", "signal-2", 1)]
first_seen = {}
for board, signal, minute in deliveries:
    first_seen.setdefault((board, signal), minute)
assert len(deliveries) == 3 and len(first_seen) == 2 and first_seen[("board-a", "signal-1")] == 0

def audit_passes(receipts):
    return receipts.count(("authorized-first", "audit-1")) == 1 and len(receipts) == 1

assert audit_passes([("authorized-first", "audit-1")])
assert not audit_passes([("authorized-first", "audit-1"), ("revoked-replay", "audit-2")])

for name, result in (("baseline", baseline), ("improved", improved), ("misleading", misleading)):
    print(name, result)
print("duplicate and revoked audit controls passed")
```

The misleading fixture's completed-only first-review median is **3.5 min** versus **9.5 min** at baseline. Its
all-case capped wait is **11.75 min** versus **9.5 min** and first-review coverage is **4/8** versus **8/8**.
It recovers **0/2** old pending tasks and **0/1** history tasks. The one false positive appears in the
Traditional Chinese cohort (**1/2** adjudicated negatives, with **1/2** judgement coverage), and the pooled
count is **1/4**. The improved fixture moves the capped mean to **6.5 min** at **8/8** coverage and preserves both
recovery checks. These are synthetic results.

## Handoff

Community and Moderation can run the paired fixture once CI-MOD-01 has a stable pending/history path and native
authority and replay evidence. The first eligibility and audit identifiers must be observable on the candidate
before recording any human time. Keep CI-MOD-01 delivery independent. This report leaves adoption with that
owner and the research registry entry open. After the paired run, test an age-based ordering change only if
accessible older cases still take longer to find with the same retained history.

[wiki-queue]: https://en.wikipedia.org/wiki/Special%3APendingChanges
[wiki-log]: https://en.wikipedia.org/wiki/Special%3ALog/review
[wiki-guide]: https://www.mediawiki.org/wiki/Help%3AExtension%3AFlaggedRevs
[wiki-age-source]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/backend/FlaggableWikiPage.php#L473-L508
[wiki-pager]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/frontend/specialpages/reports/PendingChangesPager.php#L93-L177
[wiki-sort]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/frontend/specialpages/reports/PendingChangesPager.php#L333-L364
[wiki-row]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/frontend/specialpages/reports/PendingChanges.php#L404-L443
[wiki-right]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/business/RevisionReviewForm.php#L274-L315
[wiki-duplicate]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/business/RevisionReviewForm.php#L461-L502
[wiki-audit]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/backend/FlaggedRevsLog.php#L56-L71
[mastodon-docs]: https://docs.joinmastodon.org/methods/admin/reports/
[mastodon-list]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/views/admin/reports/index.html.haml#L4-L38
[mastodon-filter]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/models/report_filter.rb#L41-L49
[mastodon-controller]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/controllers/admin/reports_controller.rb#L7-L55
[mastodon-time]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/views/admin/reports/_header_details.html.haml#L1-L59
[mastodon-role]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/policies/report_policy.rb#L3-L14
[mastodon-api]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/controllers/api/v1/admin/reports_controller.rb#L8-L40
[mastodon-state]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/models/report.rb#L102-L160
[mastodon-audit]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/db/schema.rb#L231-L245
[mastodon-flag]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/lib/activitypub/activity/flag.rb#L6-L43
[mastodon-create]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/services/report_service.rb#L32-L53
[mastodon-schema]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/db/schema.rb#L1076-L1095
