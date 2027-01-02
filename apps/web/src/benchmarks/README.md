# Benchmark workspace

[Product contract](../../../../docs/capabilities/benchmarks.md) · [Reports](../../../../packages/document/src/benchmark-reports.ts) · [Tasks](../../../../packages/document/src/benchmark-tasks.ts)

In **Browse by type**, choose **Benchmark methods** for indexed Subjects, **Reported scores**
for aggregate evidence or **Benchmarks** for task versions. **More → Benchmarks** also opens versions. The **Versions** scope in the site
header filters the current directory page by title, version, publisher or category. Remove the scope
to search the site. **Search · Benchmark subject / Model release** accepts a name, subject link or exact ID.
Choose a matching entry to open it. Model release fields restrict results to releases, including
when you paste a link. Changing the search clears the previous selection until you choose again.
A Benchmark Subject links to `/benchmarks?subjectId=…` and a model release to
`/benchmarks?releaseId=…`. Open a specific version at `/benchmarks?id=…`. The optional release
filter selects the evidence stream for that release. Kernel still returns the complete ranking, so Web
also scopes the displayed ranking and the directory index to the release. Arena comparisons always
use the unfiltered version.

- **Reports** opens aggregate evidence at `/benchmarks?view=reports`. Switch between **Reports**
  and **Versions** without losing the Subject or release filter. **Add a report** opens a private
  draft with that filter preselected. Record a score for each distinct release and include a
  citation or HTTPS link for an external claim. A saved report opens its sources and results.
  Only the contributing account can withdraw the report.
- Open a score in the directory, comparison or report to see its release above the method and
  source. Matching names have short references. **Copy score link** on a public report includes
  the selected release. Web strips `scoreFor` before the Kernel read and selects only a returned
  observation. **Reports for this release** opens the release directory.
- Use **Compare** to select A, then **Compare reports** to select B on this or a later page.
  A stays above the other reports with its method, conditions and source. Each candidate shows
  which fields prevent a difference or how the releases overlap. Check the sources in the comparison. Expand its scores
  to check multiple model releases. **Cancel** restores its original row if it is on this page.
  A public comparison link includes `id` and `against`. Both reports require fresh access.
  Each publisher heads a column of scores and sample counts. If the names match, use the
  citation, date or short report reference to tell the columns apart. Open a column heading
  for its report. The comparison keeps missing scores visible. Differences require matching
  methods and conditions. A percentage difference is expressed in percentage points.
  Reports sharing a source and locator flag repeated scores and identify conflicting scores
  or sample sizes. A shared publication with different table labels leaves the comparison open.
  If only one copy supplies the sample size, the comparison identifies which side omitted it.
  A citation consisting of an HTTPS address opens the cited location. Open either report
  under **Sources** and use **Copy link** to cite a public report. **Back to this comparison**
  restores the original pair at the link you followed. **Start a new comparison with this report**
  makes the open report A and lists reports for its benchmark. Returning from a comparison to
  the directory restores the selected report, page and comparison link.
- **My submissions** in Reports opens the contributor's private list. Match the report ID
  and time before confirming a withdrawal. An unavailable report can still be withdrawn
  from here. Never request Subject labels or substitute a partial set of results for it.
- **Compare releases** on a report or report pair opens two choices from the disclosed results.
  A selected score starts in A. Apply the ordered pair to open a dedicated comparison.
  The Web-only `releaseA` and `releaseB` keys retain the choice. **Change releases** edits
  it and **All model releases** restores the full report scope. Follow a score or report
  and return to the same decision. [Rules](../../../../docs/capabilities/benchmarks.md#comparing-releases)
- **Start decision sheet** saves the public release pair and its first requirement. Add public
  report scopes from other pages. **Reports → Decision sheet** opens the local editor at
  `?view=reports&sheet=1`. This address bypasses the directory read. Each row reuses the session-bound
  report read. [Sheet actions](sheet-actions.tsx) select the active pair by ID and copy requirements
  after a fresh read. [Local storage](decision-store.ts) keeps all pairs in one bounded write.
  Save the active pair with an explicit `others` list, empty when there is only one sheet.
  The [sync adapter](decision-sync.ts) uses the lowercased ordered release UUIDs joined by
  an underscore. The signed-in editor owns sync and conflict controls. Report and release
  entry points register the same adapter so a save can sync before the editor opens.
  The [HTML storage specification](https://html.spec.whatwg.org/multipage/webstorage.html#introduction)
  warns against assuming that browser storage serializes a read followed by a write.
  Use one exclusive [Web Lock](https://www.w3.org/TR/web-locks/) per collection across tabs.
  Recheck the local snapshot or the expected pair inside it. Browsers without Web Locks
  can still save locally. Incoming changes require the lock. Refresh the active evidence
  after receiving changes, waiting for open drafts, dialogs and comparisons to close.
  [Storage and limits](../../../../docs/capabilities/benchmarks.md#decision-sheet)
- **Compare sheets** opens a [read-only comparison](sheet-comparison.tsx) for the same A.
  One read per distinct report selection feeds both sets of requirement facts. The editor
  remounts on return. Keep the two sheet names and the temporary choice out of URLs.
- **Sheet file** opens [single-sheet transfer](sheet-file.tsx) from the empty state or saved
  sheet actions. Validate with the [sheet schema](decision-data.ts) before querying a file’s IDs.
  Use fresh [report reads](requirement.ts) again for the final action. The file carries the
  original fingerprints. Only the editor can accept changes and reset targets.
- **Export decision** rechecks every saved row and opens a read-only text preview.
  [Requirement facts](requirement.ts) drive both the editor and [record](decision-text.ts).
  [Review and export](decision-record.tsx) owns the note choice, copy recovery and local file.
  New evidence for the same sheet replaces the preview from the completed checks. Leave private
  notes out until chosen again. A change to the saved sheet retires the preview until it closes.

- **Publish a version** opens an independent form. The Subject is preselected when opened from the
  Subject directory. Choose the scoring method, visibility and tasks. A successful submission opens
  the immutable version. Withdrawal returns to its Subject directory.
- **Tasks** shows the selected input, applicable revision and digest. Submit or run one case. The
  workspace refreshes the version while jobs are pending. A signed-in reader can rate a public
  Judgment revision once. Private Judgment versions collect predictions only.
  Guests can choose public actions before signing in. A task link such as `#task-3-submit` identifies
  the immutable task and requested form. The account determines available providers. No answer, rating
  or ballot choice travels in the link or submits automatically.
  A manual answer opens its evidence when the refreshed page contains one newly seen matching owned
  sample. The version receipt alone cannot identify a sample.
- The operator pays for provider runs and blind matches. Your Wallet stays unchanged. Open
  **My benchmark usage** above the versions or a task to see your signed-in account's totals
  across all benchmarks, up to 30 active UTC days at a time. A run may call an opponent or judge.
  Each provider call counts separately, including pending calls and those released without charge.
  Confirmed USD costs retain sub-cent precision. Amounts held for operator review appear separately.
  Only verified calls contribute token counts, and media calls have no token counts. Choose
  **Older days** or **Latest days** without changing the task link. Closing the panel or changing
  accounts clears the displayed history. The panel never identifies a model or provider.
- In **Rankings**, open **Evidence** for one result or select **Compare** and choose a second result.
  Jump to a numbered range above the results or choose a page below them. Each number gives the
  position in the current order, including ties and incomplete results. Match the release, provider,
  origin, temperature and token limit of each selected result. On long rankings use A or B above
  the rows to return to either condition across pages. The picker
  offers tasks with answers from both selections. When only one side appears, the workspace rereads
  the last page visited for the other side and identifies both pages. A missing match keeps
  the selection while paging or retrying. Each sample keeps its own score, time and source. If a
  chosen answer disappears, pick another explicitly. **Rankings** returns to the opener when present.
  Use the **Evidence** tab with an empty selection to pick individual answers from matching results.
  Page through older evidence separately from the ranking rows. **Arena** hides attribution until
  Kernel supplies a reveal. External media opens only after an explicit link disclosure. Its host
  or content can give away the source.
- The directory groups visible versions by benchmark Subject, title, publisher and scoring method.
  **Compare** pairs the first two versions shown in a group at equal weight. **Add** builds a custom
  selection of two to five versions across directory pages. Reported metrics have independent scales
  and cannot enter the weighted index. Remove an incompatible version to choose another.
  Each selection loads one detail page. The weighted index uses complete task coverage and keeps
  model release, provider, origin and settings together. Scores in publication order link back to
  the release, with a same-tab selection for the clicked result. Deltas require complete scores on
  adjacent versions of one publisher, Subject and scoring method. **Copy link** is available for a
  public comparison of all releases. The link carries only the selected version IDs and
  integer weights from 1 to 100. Each recipient sees current results under their own access grants.
  Withdrawn or inaccessible versions prevent a partial index from replacing the requested one.
  On a long index, **Versions** next to the range picker jumps to the directory. Submitting a
  scoped header search brings the matching versions into view. Opening a score and returning
  follows its condition and version even when the model name and score repeat.

The workspace reads through session-bound server functions. A command with an uncertain result keeps
the same payload and request key for retry. Before retrying a report or version, check the submitted
name and visibility above the locked form. Before confirming a withdrawal, match the version or
report and, for an entry, the task and run details. A blind pair keeps both model identities hidden.
Changing account, locale or address retires the local workspace. Repeated returns to the last directory
entry in the same locale and session restore the page, query, versions, weights and opener.
A version has its own in-memory position when following
an internal link. Returning to the same entry, viewer, session and locale restores its panel, ranking
order, page, filters, conditions, task and selected sample IDs for each visited evidence page.
A sibling version or a fresh address starts independently. A missing answer needs another explicit
choice. All results require fresh reads. No tasks or reader
responses are persisted in browser storage.

Sort rankings by score, coverage, mean cost, duration or throughput. Filter by evidence origin and
set a cost or latency ceiling to exclude unmeasured rows. Score sorting puts complete coverage first.
Filters apply to rankings and their identified evidence. A new ranking order or filter follows
the selected condition if still present. Filtered-out conditions leave the comparison. With
no selection, a new order or filter starts with its first result. Changing pages alone keeps
both selections. Only the complete ranking and index support numbered jumps.

Reports, Versions and entry evidence keep [opaque page positions](../../../../docs/capabilities/benchmarks.md#continue-a-list)
in memory for the current reader and query. When Reports, Versions or My submissions returns no
visible rows, Web follows up to three more windows under the same ten-second deadline. A longer gap
keeps **Next page**. Evidence uses exact page positions to pair results.

An expired or invalid position discards old positions and reads page one once under the same visit,
URL and filters. This also covers the other page of a comparison. The selected conditions stay
selected. A pinned report retains only its ID and needs a fresh read. An outage offers retry
at the current position. A second expiry offers **Back to the first page**.
A conflicting action on an open item or in My submissions rereads that view once unless the server
requests a wait. These reads cannot confirm or resend a pending command.

**Best value by budget** filters to the price frontier within each evidence source.
The weighted index always uses the underlying version data.
The second selection brings the comparison into view. Use **Edit versions and weights** to change
weights. Each column shows the applied multiplier. Follow a version score to inspect its evidence.
Each answer identifies its condition and score. Overall score, task coverage and sample count come
from that condition’s ranking across the version. HTTPS claims show their destination before opening.

Use **Export JSON** on selected answers or a revealed pair. The [Conversation](../../../../docs/capabilities/knowledge/conversations.md)
file preserves the common input as a parent turn, each reply's release and available token and time
measurements. Review the import in Studio before sharing it. Ballots, reader responses, answer keys
and private execution settings stay out of the file.

Storybook **Pages / Discover / Benchmarks** uses fictional examples.
In **Review sponsored calls by day**, compare May 31's confirmed cost with the amount still
under review. Choose **Older days** for May 1, then return to the latest window. Close the panel
and check the sponsorship notice on Task 1. The example cannot start a provider run.
In **Reports**, select Station Lab’s **Service disruption notices** on page two. Return to
page one and compare it with the same publisher’s **Timetable extraction**. Both use accuracy
in percent. Check the conditions, table references and releases before choosing the second report.
**Compared Reports** shows two sources with
partial overlap. **Same Release Names** has two Kestrel 3.2 releases. Open the zero,
check its short reference against the other release, then return to that score.
**Translation Releases** opens two tables with opposite conclusions about error rate.
Swap the releases and check which one has fewer errors in each source.
**Same Publisher** pairs two tables with close scores and sample counts
under one long publisher name. **Compared Releases** pairs two single-release reports. **Repeated Evidence**
uses a link and a URL citation from the same paper. Inspect the repeated score, the score and sample
size conflicts and the zero with one missing sample size. **Missing Conditions** shows incompatible measures.
**Retry Report** lets you save, retry an uncertain receipt and withdraw the saved report locally.
**Retry Version** interrupts publication after you choose a scoring method and visibility.
In **Withdrawals**, compare the two Cloud Nine answers to Task 1 and check the temperature
before retracting either one. **Blind Withdrawal** shows both answers without attribution.
**Expired Reports** asks you to restart after **Next page**. **Sparse Reports** leads through an
empty page to another result.
**Choose releases across requirements** starts signed out. Compare Kestrel 3.2 and 3.3 on the first
timetable report. Start a sheet, then compare the translation reports on page two and add them.
Check an 80% accuracy minimum and a 7% error maximum. Save a note, reopen the sheet and follow
the 6% score. The latency report has no observation for B.
Leave latency without a target. **Export decision** should retain both translation outcomes
and mark the missing measurement. Copy without the note, opt in for a download, then reopen.
Visit **Check a release choice when two sources disagree** in the same guest session and
return to the sheet. The first report ID now describes a different task.
Check that the old accuracy minimum no longer applies.

**Keep comparisons with matching release names** gives releases ending in 13 and 14 the same
name. On the sheet for 10 and 14, use **Copy and change B** to compare 10 and 13. Give both sheets
the same name. Check 88% and the missing translation observations. Switch back by ID and check
the original note and zero. In **Compare sheets**, check both scores and both translation
sources, then return. Open **Review saved sheets after reports change** in the same guest
session. Compare again. Only release 13 changed on the extraction test. The second translation
source now permits a dictionary and the latency report is unavailable. Return to the first
story. Try clearing the sheet, cancel, then confirm and revisit the survivor.

**Submitted Answer** accepts
a local fixture response only and returns to the matching owned answer.
**Measured Answers** opens a version from Browse and compares the same release under two temperatures.
**Long Rankings** and **Long Index** show 76 conditions over seven pages. Compare the last
self-reported result with the first measured result under the same release name.
**Split Evidence** brings measured runs and an external report together from different pages.
**Retry Evidence** follows an external claim across a failed page read. **Weighted Versions** opens a
shared comparison in which one perfect claim covers only a single task.
