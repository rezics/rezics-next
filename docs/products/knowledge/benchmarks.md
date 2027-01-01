---
title: "Benchmarks"
description: "Find an evaluation method, compare published measurements, inspect model answers or contribute your own report."
---

A benchmark describes a repeatable way to evaluate something. A storage latency
test and a language exam can both have entries in the [Catalogue](catalogue.md).
The evaluation tools here focus on **AI model releases**. Their public availability
is still to be confirmed.

## Find the method

Open **Browse by type** and choose **Benchmark methods** to find a method or suite in
the Catalogue. Check what it measures, who designed it, which edition a paper cites
and which way the scale runs. A suite may include
one specific edition of another test. You can [add a missing method](wiki.md)
with sources before anyone publishes measurements here.

## Compare reports

Suppose a paper gives a model 92% and an independent lab reports 86%. You can
investigate the difference even when neither lab published its prompts or answers.

1. From **Browse by type**, choose **Reported scores**. You can also open **Reports** in Benchmarks
   or start from the method or a model release.
2. Choose **Compare** on one result. Each candidate shows missing or different fields,
   or how the releases overlap when the conditions match. Choose **Compare reports**.
   Check the sample sizes where the sources give them.
3. Follow each citation. An article quoting the original paper supplies another
   reference to the same experiment. A lab that changed the language or allowed
   tools may be answering a different question.

With matching conditions the gap is six percentage points, even if both labs call
their results “Table 2”. Include a link to each paper so readers can check the tables.
Two different tables in one paper may describe separate runs. Check the original
before treating them as copies. If conditions are unknown, keep the observations
separate. **Not reported** means the source provided no value for that field.
A reported zero is still a measurement.

Two people might copy the same table. If both record 88% but one gives 400
examples and the other gives 200, the comparison flags the sample sizes.
If one leaves the sample size blank, check the original table before deciding
whether both copied the same result.

Open a score to see the exact model release, method and source together. If two
releases share a name, compare the short references beside them. Choose **Copy score link**
to cite that release in a public report. **Reports for this release** finds other claims
about it, including results from different benchmarks.

### Choose between two releases

Open a score and expand **Compare releases**. Your release starts in A. Pick a different
release for B and follow **Compare releases**. You can also start from two reports to
check whether both sources favor the same release. The letters now identify releases.
The reports are numbered.

Suppose B makes 6% errors and A makes 8%. Lower is better, so B leads by two percentage
points. If the second report favors A, check both tables and their test sets. A missing
score in one table cannot fill a gap in another. A difference across separate reports
carries a warning. Open a score to check the citation and use **Back to this comparison**
to return. **Change releases** lets you replace or swap the pair. **Copy comparison link**
includes both releases and the selected public reports.

To cite a whole public report, open it under **Sources** and choose **Copy link**.
Return to the comparison to check the other report. You can copy a link to the
whole comparison when both reports are public.

### Check several requirements

In a public release comparison, choose **Start decision sheet**. Suppose you need at
least 80% accuracy and at most 7% errors on a different task. Enter 80 beside accuracy.
Write down why you chose that limit and **Save changes**. Follow **Reports for this release**
to the second measure. Open a report or compare two sources and choose **Add requirement**.
Enter 7 beside the error rate. Check the direction and method on each row. You can keep
up to five requirements. A missing score leaves the question open.

Return through **Reports → Decision sheet**. Sign in to the account that saved the sheet,
or stay signed out to open a guest sheet in this browser. Open a score to check its source. If the evidence changes,
review the new results before setting another target. Use **Refresh** to recheck availability.
Guest sheets stay in this browser. Anyone using this browser profile may be able to read
saved names and notes, even after you sign out.

For an account, **Benchmark sheets** syncs saved names, requirements, notes and deletions
by default. Open that control and choose **Stop on this device** to keep working here
without syncing. Both copies stay in place. Changes made while paused or offline can sync
when you resume or reconnect. **Clear account copy** removes all synced sheets from
the account and keeps this browser’s copies. [Review sync choices](../../capabilities/benchmarks.md#decision-sheet).

### Try another candidate

Use **Rename** to label the first sheet. Save or cancel edits, then choose **Copy and change B**.
Pick a release from the reports on this sheet. Check the IDs if two names match.
Give the new sheet a name and choose **Start decision sheet**. You keep A, the requirements
and the targets that still apply. The new note starts empty. Check for missing scores before
deciding. If a report has changed or cannot be read, review it or retry before copying.

To change both releases or use different reports, start from another public comparison.
Use **Saved sheets** to switch back. You can keep four sheets, one per ordered pair.
**Clear sheet** asks you to confirm which sheet to remove. When sync is on, this deletion also reaches your account. Other sheets stay intact.
Clearing browser storage removes local copies.

### Compare two saved sheets

Save or cancel edits, then choose **Compare sheets**. The two sheets must start with
the same release A. B1 belongs to your open sheet. B2 belongs to the second sheet.
When several sheets share A, choose the second one by name and release ID.

Read one publisher at a time. **Not reported** means the report lacks a measurement.
**Outside this sheet** means you chose that report or pair only on the other sheet.
Check the targets under each score. The sheets may ask for different minimums.
Expand **Source** for the citation. **Refresh** checks the reports again.
Use **Back to sheet** to edit your decision or switch sheets. Comparing leaves
both notes and the active selection intact.

### Continue in another browser

For the same account, save your changes, wait for sync to finish and open **Reports →
Decision sheet → Saved sheets** in the other browser. Choose your pair there. The active
selection stays on each device.

To transfer one sheet with a file, follow these steps. Excluding a note from the file
leaves account sync unchanged. Importing into a synced collection also syncs the note
if you choose to keep it.

1. Save edits and open **Sheet file → Review current sheet**. Check A and B by ID.
   The number after # is a result’s position in the report, independent of your selection.
2. Choose **Download .json**. The file keeps one pair, its report IDs, evidence fingerprints
   and targets. Leave **Include my private note** off unless anyone with the file may read it.
   Keep your copy private. The file omits the sheet name.
3. In the destination browser and profile, open **Reports → Decision sheet → Sheet file**.
   Use **Choose a file** and review the current results. If a note is present, select
   **Save the note from this file** to inspect it. Clear that option to leave it behind.
4. Choose **Add sheet to this browser**. Give it a name with **Rename**.
   You need a free slot and a pair you haven’t saved here. An existing pair stays intact.

If a report changed, review it in the editor and reset the target before judging the new
result. If a report is unavailable, retry later or explicitly leave that requirement out.
Both releases must still appear in the remaining public evidence. Keep the original file
to retry. Use a text record below when your colleague only needs to read the decision.

### Explain the choice to a colleague

**Save changes**, then choose **Export decision**. Check the release order and the time
at the top. Read each requirement separately. For example, two reports can use the same
translation test and still disagree about which release clears 7%. If one reports accuracy
as a percentage and another as a ratio with no test conditions, the record identifies
the differences and leaves the target unapplied. **No target set** means you left the
limit open. **Not reported** means a measurement or sample count is missing.

If a report changed, close the preview and review its new values before resetting your
target. If a report is unavailable, you can retry later. A partial record marks the gap.
Choose **Include my private note** only if you want the recipient to see your reasons.
Review the text, then **Copy text** or **Download .txt**. Clearing your sheet leaves
copies intact. The links open current reports. Check their original citations and terms
before redistributing results.

See [Index & Analytics](analytics.md) for comparisons across other kinds of records.

## Contribute a measurement

Choose **Add a report**. Identify the benchmark and release, record the measurement
in its original units and cite the source as precisely as possible. Include the
table or page when available. Leave unknown details open. You can report a
published total without providing task answers or sending anything to a model.

Include up to eight releases measured under the same conditions. Add the sample size
for each release when known. A citation lets others check the claim. Keep your own
declaration distinct from published evidence and from measurements made through REZICS.

Choose **Private** to keep the report to yourself or **Public** to let others inspect it.
Choose **Save report**. To correct a score, open your report, choose **Withdraw report**
and submit the corrected values. Withdrawing a report also removes it from comparisons.

If a method or model release becomes unavailable, **Reports → My submissions** still
shows your receipt. Check the submission time and report ID, then choose **Withdraw report**
and confirm. This moves the report to Trash even when you can no longer open its scores.

## Inspect individual answers

In **Versions**, choose a publisher and a version of their tasks. In **Rankings**,
open **Evidence** for a result or choose **Compare** and pick a second result.
Choose a task both models answered. Check provider, settings, origin, coverage
and any separate judge cost before interpreting a score.

- In **Arena**, pick a winner, call a tie or reject both. In a blind comparison,
  the model names appear after you vote.
- In **REZICS Judgment**, rate the supplied text once. Models predict how readers
  distribute ratings across five stars. At least five active ratings are needed
  to show the distribution and score. Your response stays private and separate
  from a [book review](../community/reviews.md).

## Publish tasks or run a model

Choose **Publish a version** to set the visibility, tasks and scoring method.
Changing the tasks or judge requires a new version. **AI assessment** needs a configured text
judge. Other methods can accept contributions without running a model here. Running a
model needs separate provider access. Check what text would leave REZICS before running a task.
Withdrawing a version cannot recall material already sent to a provider.
