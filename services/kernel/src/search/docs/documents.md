# Public Knowledge selections and document text

[Kernel Search](../README.md)

The gated Subject route lists current public Knowledge selections. Full-text indexing requires a separate rights check and producer. The consumer alone exposes no search field.

## Current public Knowledge by Subject

`GET /v1/subjects/:id/knowledgeDocuments` (`knowledge_document.discover`) lists only the original
Subject's deliberate current public Knowledge selections. It uses `gate:search`, ordinary Subject admission and
anonymous Content publication/Subject checks even when the caller owns the notebook. It does not open general
Search exposure or add a mixed-index kind, text query, count or document-transfer operation.

Search's route composer owns the app transport type; Knowledge discovery reuses its lazy 4,864-character token schema while request cursors stay nonnullable and terminal `next` stays nullable.

Search owns an append-only index of public selection identities, ordered by immutable publication time descending,
then document and publication UUID ascending. The installation migration seeds already selected publications;
`search_knowledge_publication` consumes the normal durable Content publication event and idempotently adds the
exact current selection through `createKnowledgeDiscoverySource`. Withdrawal needs no index acknowledgement:
Content's current pointer conceals the old candidate immediately. Receiving an older selection after withdrawal
or replacement cannot make it current. These are index observations, never coverage of undiscovered documents or
upstream event dispatch completion. New publications may remain absent until their effect is delivered.

The first request captures a committed per-Subject receiving sequence. Each insertion serializes that Subject's
counter through commit. Continuations preserve this cut for the whole visit. Two disjoint indexed seeks page
publication-time keys; at most 129 physical rows are read for 128 candidate examinations and one lookahead.
Post-cut inserts also spend candidate budget and are discarded in the application, preventing a SQL cut filter from
examining an unbounded population. Only originally observed identities can be returned. Under finite quiescent input,
retained steps advance to a full requested page (at most 20) or proved index exhaustion.

A sparse step returns `202 {state: 'preparing', next}` without a short successful page. The encrypted existing Search
cursor binds method/path, original Subject, limit and current viewer; it carries only a preparation locator and
revision. PostgreSQL retains the fixed cut, last examined key and at most 19 nominations. Nominations are reread
on every continuation and again at final disclosure; no summary, private ancestry, body or Access decision is stored.
Concurrent use of an old preparation revision restarts with `409 search_restart_required`. A ready page has
`state: 'ready'`, `documents` and `next`; it has no total. Missing producers or incomplete installation are readiness,
never successful empty results. Responses use `private, no-store`.

Each continuation examines at most 128 candidate identities including retained nominations. Content probes one
full routed current-publication/revision key per candidate, checks at most 65 anonymous Subject identities through
its existing first-loop seam, then refreshes the exact selection and Subject authority. Final disclosure adds at
most 20 currentness probes. The SQL projection names only published title, language, licence, digest and public
selection identities/time; it never reads canonical body bytes, private notebook title, heads, author or grants.
The native direct reader remains the lifecycle authority; later lifecycle states must be admitted in that common
Content authority before they can be supported here.

Derived preparation expires 15 minutes after initial capture, with no sliding extension; at most 256 live chains
per Subject are admitted under the counter lock. New retained chains reclaim at most 100 expired records through
the expiry index. No timer or new worker is installed. Index rows retain only once-public selection identities/time;
withdrawn/replaced rows can remain stale nominations, never public metadata or retained public bodies. Preparation
contains only these public identities and no account locator, reader state or reusable permission result.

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
