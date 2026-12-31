# Candidate decisions and external updates

[Kernel Semantic](../README.md)

A proposal, an editorial decision and the current selection are separate actions. [Catalogue editing](../../../../../docs/capabilities/catalogue/catalogue-editing.md) describes the author journey.

`candidate-proposal.ts`, `candidate-decision.ts`, `candidate-adoption.ts` and `candidate-read.ts` own proposal writes, acceptance/rejection, adoption, and paged current readback. `candidate-contract.ts`, `candidate-command.ts`, `candidate-authored.ts` and `candidate-pagination.ts` own shared contracts and collaborators. HTTP and bulk bind directly to these owners; `candidates.ts` remains a re-export compatibility facade.

A sourced correction enters through the bulk receipt, receives Context-local acceptance or rejection, and is adopted independently; stale adoption is rebuilt from current selected readback, while imported summary bodies remain Content-owned immutable documents and both forward and inverse reads report current freshness.

## External source update reports

`POST /v1/subjects/:id/source-updates` records a contributor's report that an external record was modified on a
given day. Supply the existing Subject ID, an exact public HTTP(S) evidence URL in `evidenceUrl`, a calendar-valid
`sourceModifiedOn` in `YYYY-MM-DD` format, and the ordinary quoted `Idempotency-Key`. Kernel stores the URL
as supplied and returns `201 {id, recordedAt}` with the server command time. The native write basis records the
verified actor, client and any delegated requester. The existing Global `statement:propose` grant and current
`subject:read` eligibility both apply before receipt lookup. The ordinary account-agent write restriction also
applies. An authorized exact retry returns the original acknowledgement.

`GET /v1/subjects/:id/source-updates` returns `{reports: [{id, evidenceUrl, sourceModifiedOn, recordedAt}]}` to a
current `subject:read` reader. It examines up to 20 latest submissions in recorded-time and ID order and omits
those whose reporter is fenced or inactive. Reporter identity stays in native authorship. The exact original Subject
must remain visible and unredirected. Receipt, event and write basis use native account-erasure custody, and removal
of the write basis removes the report. The response contains no freshness verdict and the report causes no
catalogue revision, proposal, selection, polling or automatic action. A reader can use the evidence in an
independent ordinary proposal.

The report insertion and read address the Subject's home. The read uses one indexed Subject window and at most
20 exact write-basis and Account probes, with one bounded snapshot. The write uses one native command, exact
Subject authorization and one report, receipt and event. The mounted test exercises independent reporter and editor
sessions, replay, revocation, withholding and rejection of invalid input.

## Subject revision history, disclosure and current correction actions

The public revision-history route reads the first page and a deep cursor page at a fixed page size. Rows and statements
stay constant for both pages; indexed blocks grow logarithmically with the selected subject's revision history and are
independent of other subjects' histories. Statement disclosure measures one candidate mutation with fixed fanout;
rows and statements stay constant and indexed blocks grow logarithmically with unrelated candidate history.

### Revision-history pages

`GET /v1/subjects/{id}/revisions` also accepts `beforeRevision` for a fresh authorized read
strictly below a processed revision. Supply an integer from 1 to 2147483647 and omit `cursor`.
Combining both positions returns `400 invalid_request`. The numeric position uses the same
descending revision index, one lookahead and current disclosure checks as a cursor page.
The signed `next` still has its ordinary lifetime. Durable readers keep the original high
revision and the last processed number so later writes stay in the next visit.

- Touches: One requested fixed-size page, its keyed Subject revision range and current `subject:read` authorization.
- Bound: The native page size and signed cursor remain fixed; indexed work grows logarithmically with the selected Subject history and does not scan other Subjects.
- Growth check: `test/semantic/revision-history-growth.test.ts` reads first and deep pages at scales `[1, 8, 64]`, asserting constant rows/statements and logarithmic blocks.

### Statement disclosure change

- Touches: One affected candidate and its bounded disclosure dependencies, including refused and failed native reads.
- Bound: One candidate mutation with fixed fanout; unrelated candidate history is not hydrated.
- Growth check: `test/semantic/revision-history-growth.test.ts` measures one-candidate disclosure at scales `[1, 8, 64]`, asserting constant rows/statements and logarithmic blocks.

### Current Book and Edition counts

`PATCH /v1/subjects/:id/counts` (`subject.edit_count`) edits one Global Wiki field on an existing
`schema:Book` or `bf:Instance`. The required body has `property` (one of `rezics:characterCount`,
`schema:wordCount`, `rezics:chapterCount`), `expectedCandidate` and `statement`. Use the selected
statement ID from the current reading, or null for an empty selection. A quantity assertion for that
property uses an exact nonnegative integer and unit `1`. References are optional. Supplying a null
statement with the selected ID clears that field. Zero is a value.

The command checks Global `statement:propose`, current Subject read access and selection disclosure
before consulting the receipt. A linked Studio original, author credit or source URL confers no
authority over this Wiki address. Each assertion creates a candidate, acceptance and Global replacement
in one native revision. Explicitly asserting the same value also records a new candidate. Clearing
records an empty replacement with a new head and preserves the previous contribution and decisions.
A service cannot infer an untouched slot from an empty selection. Separate proposals and review,
including batch proposals, retain their existing permissions and selection semantics.

On 200 the receipt contains `subject`, `property`, `candidate` (null on clear) and `revision`. Replay
with the same idempotency key returns that edit. Read the Subject again with the session token for
its current selection. A changed candidate gives 412. Compare against a fresh reading before submitting
another edit. The server may rebuild its own revision declaration after an unrelated change but keeps
the caller's expected ID. A concealed selection gives 404 even when the caller supplies null.

Work is bounded to one selected slot, one previous candidate and at most one new candidate, with the
existing 512 current fact limit and normal statement and reference bounds. The native cases in
`test/semantic/ordinary-count-correction.test.ts` cover compact and expanded slots, simultaneous
corrections, visibility, revocation and replay. No scan of other fields or revision history is needed.

### Maintaining a sourced Book word count

`POST /v1/subjects/:id/counts:maintain` (`subject.maintain_word_count`) takes `action`,
the Wikidata facts `source`, a cited `statement` and `expected`. It requires Global
`subject:batch_write` and `statement:propose`, readable ordinary Book, live source and the
original automation account and client. The creation transaction and its write basis establish
the exact binding. Resolving an existing claim gives no control. Claims lack an operator snapshot,
so an operator transfer ends eligibility even if the former operator returns.

- `start` uses null `expected` and fills an untouched field. Prior assertions, clears and
  explicit Global review decisions prevent activation. An undecided proposal may remain.
- `update` uses the receipt's `candidate`, `head` and `sourceRevision` in `expected`.
  The next source revision must be newer. The current source proposal, acceptance and
  selection must still be the same edit, with no later decision on the slot.
- `stop` supplies that same expectation and last source with null `statement`. It records
  a new selection of the existing candidate and ends maintenance. A manual correction,
  same-value assertion, reselection or clear also prevents further updates.

The receipt adds `head`, `sourceRevision` and `active` to the ordinary count result.
Authorization precedes idempotent replay. On 412 preserve the current selection.
Managed assertions carry source provenance independently of ordinary bulk candidates.
Only ordinary import candidates can be withdrawn by whole-row word count reconciliation.
See the [importer instructions](../../../../importer/docs/providers.md#refresh-one-wikidata-word-count).

The count editor requests `GET /v1/subjects/:id?includeCountMaintenance=true`. The optional
top-level `maintainedWordCount` is the UUID of the disclosed, automatically selected Global
word count on this Book. It describes the current selection, without identifying its operator
or promising a future update. The editor and writer use the same binding, proposal, acceptance,
latest slot decision and selection evidence. Only the writer checks the live caller and grants.
A citation can outlive maintenance. Stop, a subsequent decision or a manual selection removes
the marker even if the number and citation stay unchanged.

The editor read is private and uncached. It adds at most one indexed lookup on the holder
snapshot for a sourced word count. Ordinary detail and listing reads do not request it.

### Current correction-action projection

`readSubjectCorrectionActions` uses the mounted `subject.propose` and `subject.terms` references, plus
`subject.edit_count` for Books and Editions, with the shared
`readViewerActions` reader. It checks current public Subject visibility, type and revision against the exact Global
Context authority read. A stale revision, concealed Subject or failed authority read produces no positive operation.

- Touches: One current Subject state, one current revision point and the deduplicated mounted Global Context action references, including native Access and failed, stale or concealed branches.
- Bound: One Subject and one Global Context per request, with at most three correction operation identities. It does not hydrate actions for historical revisions, scan revision history or enumerate an actor's grants.
- Growth check: `test/semantic/viewer-actions.test.ts` exercises the mounted proposal and terms operations against current Global Access, including revocation. `test/semantic/revision-history-growth.test.ts` retains the three-scale history/disclosure captures; also measure strict plans and examined rows for the action point reader as unrelated history and grants grow.

## Adopted contribution evidence

The private Achievement receiver resolves one exact Global adoption revision. It compares the
candidate IDs with the immediately preceding slot head and checks that each new candidate remains
in the latest Global selection. Rank-only edits contribute no new candidate. A missing or suppressed
predecessor at a later head withholds evidence.

Only an ordinary proposal with its original account write basis and authorship enrollment can
qualify. Imported candidates and concealed, retracted or inactive contributions are withheld. The
reader uses one snapshot, the keyed current and preceding heads, and at most 32 candidate probes.
Achievement owns replay and retention of committed awards.
