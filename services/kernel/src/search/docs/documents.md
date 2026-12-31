# Public Knowledge selections and document text

[Kernel Search](../README.md)

The public Subject route lists current Knowledge publications. Full-text indexing requires a separate rights check and producer. The consumer alone exposes no search field.

## Search within selected About posts

`POST /v1/subjects:searchAbout` (`subject.search_about`) uses the Search gate and ordinary
`subject:read`. Statement conditions also need advanced Search. The [agent tool and typed client](../../../../../packages/client/README.md#find-subjects-by-about-text)
take the same operands. The response is private and uncached.

- `text` admits up to 512 UTF-16 units and 24 whitespace-separated alternatives. Matching is
  literal substring containment after Unicode NFKC, whitespace normalization and lowercasing.
  A spoiler, inline object or paragraph edge ends the visible run. A match quotes one run.
- `filter` accepts the public Discovery grammar and always applies. Omitting text requires a positive
  filter and lists matching Subjects. With text, `includeNames` optionally includes display titles,
  public aliases and short descriptions. `alternativeFilter` adds a second way to match within
  that same hard selection. These alternatives work on Subjects with no About post.
- `language` defaults to English. Semantic selects one current Global `rezics:aboutPost` in the
  requested language with ordinary original-language fallback. Content checks the exact Post,
  revision, Subject association, publication, ancestry, body digest and reader permissions.
  Both guest and caller must see that pin. A new head cannot silently replace it.
- `matchedBy` distinguishes About text, catalogue evidence, a soft condition and filter-only
  browsing. A cited excerpt has `postId`, `revisionId` and its actual language. A catalogue
  excerpt never implies a Post citation.

[About search](../about-search.ts) uses the [mixed traversal](../discovery-service.ts).
About-only searches use the indexed descending Global placement population. Name or condition
alternatives and filter-only requests use the ordinary indexed hard predicate in ascending ID
order. Search passes only currently disclosed Subject candidates to the [Content reader](../../content/adapters/about-text.ts)
before consuming each raw position. It revisits selected Subjects, both filters and exact
placements before native final disclosure. Body text stays in Content and is absent from
index documents, retained positions and query history. This is lexical matching over live
bodies. A complete visit may examine every indexed candidate of the chosen predicate.

Each request admits 1–12 output slots, at most three windows and at most `6 × limit + 3`
raw candidates. Body reads batch at most eight Subjects. Filter-only browsing opens prose
only on the selected page. A withdrawal can consume a slot. Continue through short or empty
windows with `nextCursor` until null. The authenticated Search cursor binds the reader, release,
native frontier, hard and alternative predicates, normalized terms, name option, language and limit.
A changed source can require a restart. No result count is inferred from this traversal.

## Current public Knowledge by Subject

`GET /v1/subjects/:id/knowledgeDocuments` (`knowledge_document.discover`) lists only the original
Subject's current public Knowledge publications. This fixed list uses public exposure and ordinary
`subject:read` admission on the requested Subject. Content independently requires anonymous disclosure of
the original Subject and each selection even for a notebook owner. The handler accepts only a limit and a
cursor. General Search, About text and advanced filters retain their own gates.

Search owns an append-only index of public selection identities, ordered by immutable publication time descending,
then document and publication UUID ascending. The installation migration seeds already selected publications;
`search_knowledge_publication` consumes the normal durable Content publication event and idempotently adds the
exact current selection through `createKnowledgeDiscoverySource`. Withdrawal needs no index acknowledgement:
Content's current pointer conceals the old candidate immediately. Receiving an older selection after withdrawal
or replacement cannot make it current. These are index observations, never coverage of undiscovered documents or
upstream event dispatch completion. New publications may remain absent until their effect is delivered.

Selecting A again after B can reuse A's publication ID. [Admission](../knowledge-discovery-admit.sql)
keeps one due row per document and publication, clears an outstanding claim and makes it due immediately.
An unclaimed row keeps its queue position. The [worker](../knowledge-discovery-native.ts) reads the current
selection outside the queue transaction. Its [completion](../knowledge-discovery-finish.sql) can remove
only the attempt it claimed, including when that read found no match. Replay costs one keyed admission
and at most one insertion per distinct Subject. Existing associations keep their receiving sequence.

The first request captures a committed per-Subject receiving sequence. Each insertion serializes that Subject's
counter through commit. Continuations preserve this cut for the whole visit. Two disjoint indexed seeks page
publication-time keys; at most 129 physical rows are read for 128 candidate examinations and one lookahead.
Post-cut inserts also spend candidate budget and are discarded in the application, preventing a SQL cut filter from
examining an unbounded population. Only originally observed identities can be returned. Under finite quiescent input,
retained steps advance to a full requested page (at most 20) or proved index exhaustion.

A ready page has `state: 'ready'`, `documents` and `next`, with no total. A sparse step returns
`202 {state: 'preparing', next}`. Missing producers or incomplete installation give a readiness error.
Responses use `private, no-store`.

The encrypted [Search cursor](../knowledge-discovery.ts) binds method, path, original Subject, limit and
viewer. Every continuation preserves the cut and last examined timestamp at database precision plus both
UUIDs. Only a sparse step carries up to 19 nominations, in groups of up to ten timestamp, document,
publication and revision tuples. They fit the existing 4,864-character profile. No title, body, private
ancestry, reader ID or Access decision enters the position. Content checks every nomination again on
continuation and at final disclosure.

Each successful continuation issues a fresh 15-minute cursor if more work remains. Retry a lost response
with the same input, including the request for a final page. A replay can lose withdrawn entries.
Expired cursors require a fresh visit (`409 search_restart_required`). Tampering or changing the viewer,
Subject or limit fails validation. A completed or abandoned visit holds no database slot. With 21 results
and a page size of 20, the 257th visitor incurs the same two indexed windows as the first.

Each continuation examines at most 128 candidate identities including retained nominations. Content probes one
full routed current-publication/revision key per candidate, checks at most 65 anonymous Subject identities through
its existing first-loop seam, then refreshes the exact selection and Subject authority. Final disclosure adds at
most 20 currentness probes. The SQL projection names only published title, language, licence, digest and public
selection identities/time; it never reads canonical body bytes, private notebook title, heads, author or grants.
The native direct reader remains the lifecycle authority; later lifecycle states must be admitted in that common
Content authority before they can be supported here.

For a stable index the visit advances past every examined row, with at most 19 rechecks and one
lookahead per step. A fully stale prefix costs linear candidate work across steps. The publication index
can retain withdrawn identities and timestamps, with no visit table, cleanup job or per-reader writes.

The focused cases pin useful sparse progress, empty exhaustion, fixed-cut ordering, late additions,
replacement/withdrawal during preparation and final disclosure, unavailable producers, confidential viewer/query
binding and expiry. Native receiving/replay, current Subject closure, paused-index withdrawal, exact navigation,
SQL growth at 256/1024/4096, generated-client and browser acceptance require their own evidence.
Content retains copy, export and the owned-document directory.

## Public document text consumer

Public document text uses the existing presentation reference selector and only native public text-profile
bodies; block/media recipes remain explicitly unsupported until their owner admits plain-text extraction.

`document-text.ts` supplies the bounded consumer and final excerpt verification seam. It does not activate a search
field, change a generation, or implement a Content publisher. A missing native public producer is `unavailable`.
`SubjectDocument` now has an optional nested `document_texts` projection, `document_text_coverage` and the selected
native `document_text_observation`; each value retains its own document and language. The current production source
does not populate or query these fields.
The producer must admit public text rights independently of Subject visibility; an authenticated document read alone
is insufficient. It must enforce the 2 MiB native source-byte ceiling before fetching/materializing, retain the
Subject observation/reference identity, and revalidate both native selection and document rights after assembly.
A false final fence discards the whole projection. Native document erasure never returns an indexed excerpt.

Configured properties use `pageDocumentReferences`, including its rank/language/candidate tie rules. At most eight
properties/references are admitted before body dispatch. Each independent body retains its actual language, exact
candidate/document/digest/revision and an extraction fingerprint; text is never concatenated across documents.
The extraction identity versions a Search transformation, not a new native document recipe. A UTF-8 prefix is
`partial`, not complete coverage. Unsupported, preparing and unavailable dependencies remain distinct from a complete
selection with no bodies. Only an engine-approved original-source window may enter final verification; this seam
does not implement query matching, normalize engine offsets or trust highlighted HTML.

Finite Cost: eight full-key native body reads at most, sequentially, each at most 2 MiB; at most 16 MiB source bytes
examined per projection, one bounded retained body at a time, 64 KiB extracted text per Subject and 96 KiB serialized
extraction metadata/text. Final disclosure re-reads one exact native reference (2 MiB), reproduces its prefix,
compares the extraction identity, assembles at most 240 Unicode code points and fences again. The owner supplies
both currentness probes at its declared indexed native bounds. These consumer limits establish no upstream SQL
bound or engine-growth proof by themselves. The native producer, generation/relay integration, shared field selector,
engine window receiver and mounted Web delivery remain required before advertising supported coverage. Destinations
are admitted Subject/document entries; no chapter, occurrence or fragment is inferred from offsets. Public DTOs
contain no reader state or full indexed text.
