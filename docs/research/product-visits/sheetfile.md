# Should I take my decision sheet or its results?

[Current contract](../../capabilities/benchmarks.md#decision-sheet)

For a second browser, take the working sheet and look up the reports again.
For a colleague who needs to read exactly what I saw, I would still use the
[text record](modelrecord.md). A file that always showed the original scores
would be a poor starting point for deciding whether to deploy today.

## What crosses the boundary

I read Grafana’s [dashboard import instructions](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/import-dashboards/).
After loading dashboard JSON, the reader can change the name, folder and UID,
select a data source when needed, then import. Grafana also documents
[sharing a snapshot](https://grafana.com/docs/grafana/latest/visualizations/dashboards/share-dashboards-panels/),
including publication, expiry and deletion. The distinction matters. I can take
a dashboard definition somewhere new and supply the data there. A snapshot
serves an audience that should see a particular view. I did not publish either.

I inspected the [evaluation tracker in EleutherAI’s harness v0.4.8](https://github.com/EleutherAI/lm-evaluation-harness/blob/v0.4.8/lm_eval/loggers/evaluation_tracker.py)
([MIT](https://github.com/EleutherAI/lm-evaluation-harness/blob/v0.4.8/LICENSE.md)).
It writes aggregate results separately from samples. The sample path handles
arguments, responses and targets. That separation lets someone share an aggregate
without all the individual interactions. For a reader comparing other publishers’
evidence I would go further. Even an aggregate can disappear from public view.
Keep the question, the identifiers and a way to notice that the evidence changed.

## Station pilot from another browser

In the Web example I saved two sheets with the same name. Both compared release
10 with a release called Kestrel 3.3. The timetable report gives 14 a zero and
13 an accuracy of 88%. A lookup by name could reverse an 80% threshold decision.
The selected A and B must travel in order even when the report lists intervening
releases. In the file review, B appeared beside 0% at position four and
beside 88% at position three. These positions tell me where to look in the
source table. They say nothing about quality.

Open **Reports → Decision sheet → Sheet file**. Review the active sheet before
downloading it. In a second browser choose the file from the same place. Compare
the current measurements with your requirements before adding the sheet. The
recipient can decline the writer’s note and choose a fresh local name. The two
sheets can now be [reviewed together](sheetdiff.md). I did this in separate
guest sessions with a keyboard and a phone-sized touch screen. A second attempt
to add the same pair left my first copy intact. The text download still showed
the observations that the working file left out.

A later report in the example gives 13 an accuracy of 79.5%. Treating the old
fingerprint as current on arrival would silently change a pass into a failure.
I would hold the decision until I had checked the correction and set a target
again. One translation report also allows a dictionary. Its error rate needs
separate consideration. The latency report is gone. If latency matters to my
deployment, I would stop here. If I only need extraction, I can explicitly
leave the missing requirement out and return to the changed evidence.

## Cost and limits

Web owns the file and uses the same public report reads as the editor. Preview
and confirmation each cost up to five scope reads. The extra round trip catches
a withdrawal while I read. It cannot promise access after I close the dialog.
No account, score, cached label or publication travels with the sheet. A note
is free text, so read it before sharing. An editable file cannot prove who
wrote a target. Keep the original if another browser lacks room or access.
