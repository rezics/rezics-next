# Benchmark workspace

[Product contract](../../../../docs/benchmarks.md) · [Shared data](../../../../packages/document/src/benchmarks.ts)

Open **More → Benchmarks** for the directory. A Benchmark Subject links to `/benchmarks?subjectId=…`
and a model release to `/benchmarks?releaseId=…`. Search or use an exact catalogue ID. Open a specific
version at `/benchmarks?id=…`. An optional release filter on this address selects the evidence stream
for that release. Arena comparisons always use the unfiltered version.

- **Publish a version** opens an independent form. The Subject is preselected when opened from the
  Subject directory. Choose the scoring method, visibility and tasks. A successful submission opens
  the immutable version. Withdrawal returns to its Subject directory.
- **Tasks** shows the selected input, applicable revision and digest. Submit or run one case. The
  workspace refreshes the version while jobs are pending. A signed-in reader can rate a public
  Judgment revision once. Private Judgment versions collect predictions only.
- **Rankings** leads to **Evidence**. Choose a task from the current page and compare its answers side
  by side. Follow the source for an external claim. Page through older evidence separately from the
  ranking rows. **Arena** hides attribution until Kernel supplies a reveal. External media opens only
  after an explicit link disclosure. Its host or content can give away the source.
- **Compare** in the directory retains up to five selected versions across pages of that directory.
  Each selection loads one detail page. The weighted index uses complete task coverage and keeps
  model release, provider, origin and settings together. Scores in publication order link back to
  the evidence. Deltas describe adjacent versions of one publisher, Subject and scoring method.
  Choose **Copy link** for a public comparison. The link carries only the selected version IDs and
  integer weights from 1 to 100. Each recipient sees current results under their own access grants.
  Withdrawn or inaccessible versions prevent a partial index from replacing the requested one.

The workspace reads through session-bound server functions. A command with an uncertain result keeps
the same payload and request key for retry. Changing account, locale or address retires the local
workspace. No tasks or reader responses are persisted in browser storage.

Sort rankings by score, coverage, mean cost, duration or throughput. Filter by evidence origin and
set a cost or latency ceiling to exclude unmeasured rows. These controls affect only the visible
table. **Best value by budget** filters to the price frontier within each evidence source.
The weighted index always uses the underlying version data.

Use **Export JSON** on selected answers or a revealed pair. The [Conversation](../../../../docs/conversations.md)
file preserves the common input as a parent turn, each reply's release and available token and time
measurements. Review the import in Studio before sharing it. Ballots, reader responses, answer keys
and private execution settings stay out of the file.
