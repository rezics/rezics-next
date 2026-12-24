# Provider review

Web owns the complete private `/imports/review` journey, its Context-choice adapter, stories, caller fixtures and
localized wording. The first-scope audit found a raw Context UUID entry, generic scope labels and async work whose
subject-only lifetime could survive a session replacement. This surface replaces that entry with a real named
current Context and carries its human label through preparation, comparison, explicit consent and decision readback.
Semantic owns native Context and candidate authority; Imports owns registrations and acquisition. There is no
parallel Semantic UI implementation and this surface introduces no catalogue, grant, Context write or importer work.

## Choice and scope

`contexts/choice-native.ts` reuses `community/setup-context-native.ts`'s installed strict 20-row directory reader.
It adds query256/cursor4096 admission and independent generated `GET /v1/contexts/:id/lifecycle` resolution.
Directory reads always request `deleted:false`, one page per explicit search, page step or resume. Retain the
opaque next cursor even on sparse pages. A directory label never grants read or accept authority. Choosing Global is explicit and uses
the same independent lifecycle resolution. Missing labels get localized unnamed wording rather than requiring UUIDs.

The current choice stays visible while changing Context. Keep only the search text and up to five page addresses
across provider or status edits in this visit. Reopening the lookup reads the last visited page again. Search
starts from the beginning. Show exact references alongside matching or unnamed labels and identify the current
row by ID. Cancel or Escape retires the lookup and returns focus to Change Context without disturbing checked
suggestions. Selecting a replacement, including Global, retires the queue before the lifecycle read. A refused
current Context or a new reader discards the selection, lookup and previous results.

The empty provider field offers one-click choices and accepts a configured code directly.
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

Keep the submitted provider, Context and status beside the results. Show current and proposed statements together
before selection. Pair one current date with its proposal when each side has at least 10rem. Stack narrower
comparisons and multi-value fields on phones. Use the reading date for statements and qualifiers, retaining
the shared reader’s explicit fallback for calendar, uncertainty and range limits. Keep qualifiers, exceptional
ranks and record and converter revisions visible. Each side exposes its own exact time data and citations.
Keep import identifiers with the provider record below the pair.
Statement identifiers, citations and exact candidate references remain independently inspectable. Review selection
moves focus from a checked row to the batch controls without confirming anything. Loading or finishing review returns focus to the queue scope. A returned candidate
is marked only on the exact matching occurrence. Person comparison and the queue link to each other within the visit.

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

Number decisions in confirmation order and keep those numbers through refresh and attention filtering. Results
link each unresolved number to its original field, decision and evidence. A failed read can require attention
even when the decision succeeded. Such a decision stays out of every retry. In a mixed batch, a reviewer can
retry one visible uncertain or rate-limited decision with the same sealed command. Keep all other outcomes and
reread the whole original batch. List the affected numbers beside the existing group retry. Concealed rows retain
only their place and allowed outcome. A successful read alone cannot resolve an uncertain decision.

## Cross-provider Person comparison

Decision: retain the routed default; exact provider identifiers select the two records, while an independently cited human source and explicit reviewer confirmation establish the cross-provider identity.

The mounted journey compares exactly two original Person records, Bangumi `person:N`/`wdt:P6298` and VNDB `sN`/`wdt:P3180`, with current names, identifiers and independent statement citations. An explicit independent-evidence URL and reviewer consent precede confirmation. Neither names nor shared credits prove equivalence. Missing coherent native evidence or merge action availability keeps the comparison readable without enabling a write. The adopted Semantic producer remains responsible for atomic current authority, revision, claim and effective identifier checks; no application preread substitutes for it.

The independent URL is a local review aid. It is never part of the merge request. Changing either original
record, source or provider identifier clears the URL and consent. Editing the URL also clears consent.
A failed comparison or publication read can be retried separately.

An uncertain command retains its original body, ordered endpoints, idempotency key and reader-bound transport for exact retry. Definite refusal requires a fresh comparison before another decision. Admission is reported separately from publication, and acceptance/adoption remain separate editorial operations. Session replacement retires this surface through the existing mounted reader visit.

Decision: retain the strict asynchronous admission check. The official Client validates the HTTP 202 Location against
the admitted operation identity; the current visit retains that supplied location for explicit publication reads.
A missing or mismatched Location is unavailable admission. A synchronous HTTP 200 merge response remains a failure
and cannot unlock credit publication. Existing Client and Person identity tests pin these external response cases.

## Bounds and retained verification

One explicit directory action reads at most20; no auto-refill or enumeration. Existing queue limit20, selection20,
opaque native200/202 continuations and independent bounded exact Subject/Context reads remain intact. Native queue,
controller, parser, expected-head and decision transport bodies are unchanged. The original direct exports and typed
standalone recorded seams remain compatible; standalone initial results make no private SSR fetch.

The connected assertions in `tests/provider-context-choice.test.tsx`, the additive queue/action assertions and the
named journey stories are authored **UNRUN**. They cover actual mounted server adapters/session cache, delayed work,
same-subject equal success/token/sign-out/QueryClient/scope/visit replacement and ABA, original token writes, unknown
readback, sparse pages, bounded growth and eight locales at phone390/desktop1280. Native website acceptance is
`tests/native/catalogue-provider-review.host.test.ts`. Public/browser/growth, private-SSR and visual review remain
owed after integration; source delivery and workspace typing do not prove them.
