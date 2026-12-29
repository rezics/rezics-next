# Book publication evidence

The [Books lifecycle](../../../../docs/capabilities/catalogue/book-discovery.md#four-clocks-and-a-work-lifecycle) is a Global Work observation.
Keep the existing catalogue, Zone and Search gates. These owner reads do not authorize a list or a public response.

## Server bindings and editing

Create a native `skos:ConceptScheme` for Book publication and six distinct `skos:Concept` subjects through
ordinary Subject editing. Adopt a `skos:inScheme` statement on each Concept targeting that scheme.
After reviewing the native IDs, supply `KERNEL_BOOK_PUBLICATION_SCHEME` as a server-only JSON object.
The keys are `scheme`, `serialized`, `ongoing`, `paused`, `cancelled`, `completed` and `reopened`.
Each value is the exact corresponding Subject ID. Labels and translated terms can change independently.

At composition, use `resolveBookPublicationScheme(env)` from [book-lifecycle.ts](book-lifecycle.ts).
Pass the result as `dependencies.bookPublicationScheme` when defined. Missing or invalid configuration
leaves status-dependent orders unready. Never accept bindings from request parameters or Zone documents.

Use `bookPublicationStatements(bindings, { state, source, effectiveDate })` for the Work's initial
`statements`. For an import, submit each returned statement as a separate `facts` proposal on the Work,
with the source revision and digest. Accept and adopt the candidates through the usual Global slots.
Keep other applicable `wdt:P7937` forms in the selection. To change status, propose and adopt the new
`schema:creativeWorkStatus` assertion with replace mode. Preserve the earlier candidate in history.
Use the source's native time object on the same statement's optional `schema:startDate` qualifier.

## Current reads

[readBookLifecycle](book-lifecycle-reader.ts) takes `{ pool, access, routeKey, deadline }`, a canonical Work ID
and the trusted bindings. It uses the anonymous Global Subject reader for the Work, scheme and selected
Concepts. Current membership, type, release, rank and statement references are required. A competing
top-ranked assertion leaves status unknown. Reopening returns ongoing with `reopened` true. Only
`status === 'completed'` admits a completed-list candidate. Require a non-null `completionDay` for date order.
The source time and references remain on the selected assertion even when its calendar, uncertainty
or precision prevents day ordering. No Content update, Edition, Series or Library event changes the selection.

`readFirstBookListing({ pool, access, deadline }, work)` has no vocabulary dependency. The first committed
visible Book creation or identity correction retains its command UUID on the original Subject.
An import attempt that rolls back leaves no admission. Read the UUIDv7 time in UTC. The current released
identity directory supplies at most 4,096 originals, paged by 16 inside one repeatable-read snapshot.
Keep only the earliest visible admission, breaking ties by original ID. Withhold the result for a
nonterminal, incomplete, inaccessible or missing group. A split therefore selects from each resulting
group's own records. Reindexing, edits, restoration and Zone mounts never issue a new admission.

These point reads expose evidence for owner projections. Consumers must recheck current disclosure,
scope, identity and selected evidence before serving an ordered page.
