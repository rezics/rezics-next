# Provider review

The provider queue, its navigation and person resolution belong to the Imports workflow.
[File choice](file-field.tsx), [review rows](batch-list.tsx), [actions](controls.tsx),
[comparisons](comparison.tsx) and [departure](departure.tsx) are shared Web controls.
Library uses them for books and study cards without acquiring provider queue operations.

Web owns the complete private `/imports/review` journey, its Context-choice adapter, stories, caller fixtures and
localized wording. The first-scope audit found a raw Context UUID entry, generic scope labels and async work whose
subject-only lifetime could survive a session replacement. This surface replaces that entry with a real named
current Context and carries its human label through preparation, comparison, explicit consent and decision readback.
Semantic owns native Context and candidate authority; Imports owns registrations and acquisition. There is no
parallel Semantic UI implementation and this surface introduces no catalogue, grant, Context write or importer work.

## Choice and scope

The [choice contract](provider-context-contract.ts) limits queries to 256 UTF-16 code units and cursors to 4,096.
[Provider review](provider-context-native.ts) uses the [strict 20-row reader](../../kernel/context-directory.ts)
and resolves the exact selection independently with `GET /v1/contexts/:id/lifecycle`.
Directory reads always request `deleted:false`, one page per explicit search, page step or resume. Retain the
opaque next cursor even on sparse pages. A directory label never grants read or accept authority. Choosing Global is explicit and uses
the same independent lifecycle resolution. Missing labels get localized unnamed wording rather than requiring UUIDs.

The current choice stays visible while changing Context. Keep only the search text and up to five page addresses
across provider or status edits in this visit. Reopening the lookup reads the last visited page again. Search
starts from the beginning. Show compact, copyable references for matching or unnamed labels. The chosen Context retains
its own abbreviation when the other rows leave. Identify the current row by ID. Cancel or Escape retires the lookup and returns focus to Change Context without disturbing checked
suggestions. Selecting a replacement, including Global, retires the queue before the lifecycle read. A refused
current Context or a new reader discards the selection, lookup and previous results.

Present the registered provider names as persistent, mutually exclusive buttons. Start with no provider or
Context selected. Show the exact key in a separate code field on request and reopen it for a custom scope.
A missing preset never implies a missing registration. Pair Global with the named directory search. Keep
decision permissions and public selection consequences beside the matching proposals.
The form offers Bangumi (`bangumi`), VNDB (`vndb`), Open Library (`open-library`) and Wikidata (`wikidata`), from the
[importer registration contract](../../../../../services/importer/README.md). The CLI's `openlibrary` provider option
is distinct from the default registered `open-library` alias. Other syntactically valid configured keys remain
supported exactly; no provider-directory authority is invented. Labels never replace command keys.

A submitted scope has its own monotonically retired visit. Editing source/status or choosing another Context
invalidates it synchronously, before React commits. A Context is resolved again before queue/continuation/preparation
reads. Hidden/deleted/unreadable choices clear the previous queue and selection. Each native Subject refusal conceals
that Subject independently; other rows remain useful. Comparisons retain exact current Context statements, proposal
qualifiers/references/rank/provenance and independent links. Unavailable current comparisons cannot be selected.

## Comparison and return

Provider suggestions and cross-provider Person comparison use separate tabs in one authenticated visit.
Keep the forms mounted for a tab switch and retire both with their reader. Show the submitted provider,
Context and status above the comparison. Filters reopens the form and focuses the provider. Keep the
current and proposed statements together before selection. Pair one current date with its proposal when each side has at least 10rem. Stack narrower
comparisons and multi-value fields on phones. Use the reading date for statements and qualifiers, retaining
the shared reader’s explicit fallback for calendar, uncertainty and range limits. Keep qualifiers, exceptional
ranks and record and converter revisions visible. Each side exposes its own exact time data and citations.
Preview the first uncredentialed HTTP(S) citation host near its own value. Keep import identifiers
with the provider record below the pair. A single checked row exposes its decisions directly below it.
For several suggestions, Review selection moves focus to the batch controls without confirming anything.

Loading or finishing review returns focus to the queue scope. Returning from the subject editor rereads
the original scope and page. Mark and focus the review link only for the exact subject, property and
candidate. If it moved or no longer matches, explain the change without reconstructing a stale row.

Each visible suggestion shows its actual decision state under that shared scope. Summarize only decisions available
on selectable rows. The final dialog names the decision and repeats the current and proposed values from the
same prepared comparison for each selected row. An accepted, unselected suggestion can point to public selection review when the current
Context allows adoption. The page jump list follows the same row numbers and field names as the comparisons, skips
concealed subjects and closes when focus moves to the chosen subject link. Jumping preserves the checked rows
without reading another page. Hide the index while a decision or refresh owns the list. Previous page and
start over use the destination cursor, including the first page without a cursor.

An explicit refresh or continuation in the same scope keeps the old page readable while the new read is pending.
Retire old decision callbacks immediately, present the previous rows without write controls enabled and keep the
old cursor until the new result arrives. Scope or reader replacement drops those rows. A denied read replaces
the affected comparison and its actions together.

## Reader and command custody

`ProviderQueueJourney` observes the actual session Query and QueryClient, successful update count, Query identity,
subject and token facts. Equal successful writes, removal, sign-out, token changes, QueryClient/adapter replacement,
scope changes and unmount retire old callbacks. Ordinary invalidation/fetch/error notifications with healthy retained
data preserve useful work. Synchronous observations prevent A-B-A restoration from reviving old rendered actions.
There is no claim about unobserved credential history or a change to private first-render/SSR admission.

Mounted server adapters prepare exactly one actual Request per call and return its actual subject/token reader
envelope with private no-store. Expected headers only compare; they never authenticate or stamp provenance. Null-CSRF
healthy readers can browse. Prepare/decision/readback POSTs retain original explicit-token native authority. A reader
mismatch retires the admission and exposes explicit recovery; new work needs new private responses.

Confirmation captures the existing native immutable batch and original transport, reader/token closure, labels,
source/status, Subject, candidate, Context, operation, expected head, structured idempotency key and native session.
Current queue labels cannot rebind it. Unknown decisions reread their original exact Subject/Context/session before
queue refresh. A failed reread remains uncertain; no automatic retry, no new key and no inferred durable rollback.
Explicit retries keep the original command; native controller success classification skips confirmed successes.
Losing authority suppresses later effects without pretending to cancel an already admitted durable write. Readback
and execution finally blocks cannot unlock a replacement visit. Focus and navigation callbacks check the same visit.

Replace the pending list with a receipt while reviewing results. Keep the confirmed decision separate from
selection. Compare current statements from the exact subject and Context reread with the original proposal.
Only a normal or preferred statement with the exact candidate ID establishes selection. An unavailable
reread retains the proposal without displaying an old current value. A refusal conceals the comparison.
When the batch is resolved, an admitted editor can open an accepted, unselected proposal directly from
the receipt. The editor reads its own authority and collects separate confirmation.

Number decisions in confirmation order and keep those numbers through refresh and attention filtering. Results
link each unresolved number to its original field, decision and evidence. A failed read can require attention
even when the decision succeeded. Such a decision stays out of every retry. In a mixed batch, a reviewer can
retry one visible uncertain or rate-limited decision with the same sealed command. Keep all other outcomes and
reread the whole original batch. List the affected numbers beside the existing group retry. Concealed rows retain
only their place and allowed outcome. A successful read alone cannot resolve an uncertain decision.

## Cross-provider Person comparison

Find each Person by name, link or full ID. Use **Enter exact references** to compare an original
address that no longer appears in search. The pasted original stays distinct from any current redirect.
The source's registered key and external record ID remain part of the comparison. Check the independent
evidence and confirm the pair. **Change records** restores the form and clears consent and evidence.

The mounted journey compares exactly two original Person records, Bangumi `person:N`/`wdt:P6298` and VNDB `sN`/`wdt:P3180`, with current names, identifiers and independent statement citations. An explicit independent-evidence URL and reviewer consent precede confirmation. Neither names nor shared credits prove equivalence. Missing coherent native evidence or merge action availability keeps the comparison readable without enabling a write. The adopted Semantic producer remains responsible for atomic current authority, revision, claim and effective identifier checks; no application preread substitutes for it.

The independent URL is a local review aid. It is never part of the merge request. Changing either original
record, source or provider identifier clears the URL and consent. Editing the URL also clears consent.
A failed comparison or publication read can be retried separately.

An uncertain command retains its original body, ordered endpoints, idempotency key and reader-bound transport for exact retry. Definite refusal requires a fresh comparison before another decision. Admission is reported separately from publication, and acceptance/adoption remain separate editorial operations. Session replacement retires this surface through the existing mounted reader visit.

Decision: retain the strict asynchronous admission check. The official Client validates the HTTP 202 Location against
the admitted operation identity. The active tab follows only that supplied location, up to eight reads with
backoff and Retry-After. Switching tabs, going offline or hiding the page suspends further checks.
After publication, independently read the two public originals without credentials and verify both identifiers.
An unconfirmed result or read failure offers a separate recheck. Never repeat the merge to check publication.
A missing or mismatched Location is unavailable admission. A synchronous HTTP 200 merge response remains a failure
and cannot unlock credit publication. Existing Client and Person identity tests pin these external response cases.

## Bounds and retained verification

One explicit directory action reads at most 20 entries. Queue pages and selections have a limit of 20.
An unfinished queue read follows at most 16 distinct continuations or pages filtered down to no visible rows.
After explicit preparation, check its accepted receipt up to eight times and back off on the named busy response.
Pause hidden or offline, honor Retry-After, and keep Stop and Resume on that exact scope. Refusals and ordinary
failures stop. Never issue preparation from an unsuccessful GET. Read each distinct disclosed subject once per
Context in a batch.

The mounted route examples in `stories/staff/imports/review-queue.stories.tsx` share a recorded decision
and independent selection with the actual subject editor through `kernel/fake/provider-review-visit.ts`.
Use **Compare a publication date** for comparison and selection, **Accepted suggestion with a failed
selection check** for read-only recovery and **Return from the exact date proposal** for return focus.
Session replacement and command custody are covered in `tests/provider-context-choice.test.tsx`.
Native website coverage lives in `tests/native/catalogue-provider-review.host.test.ts` and
`tests/native/provider-queue-return.test.ts`.
