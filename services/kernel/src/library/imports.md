# Import recovery and Copy references

[Library](README.md)

Resolve each accepted source, target and receipt independently. An exact replay cannot grant permission for a new effect.

## Private upload lifetime

AniList, Bangumi, MyAnimeList and VNDB store the original private upload and its review decisions together.
An explicit removal, including Web replacement, withdraws only the owner header and registers the exact episode
in [Trash](../command/trash.ts). The source views exclude it from reads, exports, labels and new admission.
Clearing Trash or passing its deadline ends self-service access. The original evidence and decisions stay private.
Only terminal account erasure disposes of these records.

Recovery checks current ownership, Library portability and review permissions. It serializes with upload admission
and rechecks active limits of five AniList, three MyAnimeList and four VNDB uploads. Restoration preserves the
source identity and accepted native facts. It renews the normal readable window, preserving cancellation and
marking a source that expired while in Trash as cancelled. Recovery never dispatches a saved choice.

A source window ends by a time predicate. MyAnimeList and Bangumi allow seven days, VNDB allows 24 hours,
and AniList has no source deadline. Expiry excludes uploads from normal reads and frees the active slot.
Bangumi and VNDB allow another 24 hours for exact receipt reconciliation. No expiry worker, subsequent upload
or receipt retry erases the stored source.

## VNDB retained-source admission and retry

VNDB, Bangumi, MAL and AniList share `list-import-metadata-core.ts` for immutable selection, first-phase eligibility, monotone progress and expiry/receipt recovery, and `list-import-metadata-coordinator.ts` for review identity, history limits, field selection,
confirmation phases and uncertain results. Their adapters retain the native storage boundaries: VNDB locks and saves
its bounded upload document with the same-home source fence, while Bangumi locks its header and addressed row and
keeps its own cancellation and expiry behavior. All four dispatch through the existing annotation and source-observation
command owners. Bangumi metadata admission repeats the live source fence at the native write boundary; the shared
Library runner's receipt-only mode reads an exact existing native receipt without executing a command body.

The [VNDB owner contract](../../../../docs/capabilities/library/import-vndb.md) binds each explicit state, metadata, label and
occurrence-date choice to its retained source review. Refreshed metadata tokens do not follow corrected matches;
new label operands include the observed match digest. Notes and partial-date raw spelling survive native review.

VNDB state, metadata and date reconciliation retries the original native operands and receipts after cancellation or
expiry. Its native source fence rejects fresh effects; private reads independently require retained, unexpired source.
Bangumi metadata confirmation retries use only the original receipt identity after its seven-day evidence deadline.
Only the bounded confirmation fields and native receipt identities are projected for an expired retry.
Each started command phase is checked through
receipt-only authorization while the root and row locks are held; a started checkpoint cannot create a first effect.
Personal annotation/observation commands reuse the trusted admission preparation/callback protocol after receipt
lookup, preserving other callers' digests. Original in-flight VNDB metadata digests remain unchanged.

MAL carries its original deadline in a request-scoped coordinator adapter and keeps whole-document mutation receipts
and the 48 MiB JSON constraint. AniList retains one addressed row, the 4 MiB row constraint and live matching, candidate,
Subject, epoch, accepting pin and incarnation checks. Both supply their original `{sourceReviewToken,key}` review
digest, preserve confirmation/progress mutation operands and merge delayed checkpoints without replacing terminal
results. Fresh native commands fence their retained source and entry incarnation through deferred admission with no
new native receipt operand; already admitted receipts remain replayable. Notes, the explicit MAL priority mapping and
provenance field meaning remain owned by [the metadata contract](../../../../docs/capabilities/library/import-entry-metadata.md).

Expired label-preview reconciliation is still unavailable. Canonical Library export retains its private inert parsed evidence contract;
native recovery consumers still refuse it. Focused HTTP cases cover actual lost native acknowledgements, expiry,
interrupted dispatch, corrected target/independent consent and source spelling. The inclusive caller derivation counts
whole retained-document decoding, each repeated source observation/dispatch, SQL work and cleanup. Frozen, independent
all-pool 64/512/4096, canonical export composition and terminal acceptance remain integration work.

After Bangumi evidence expiry, metadata recovery replays only the exact started annotation or provenance
receipt, and score recovery reconciles only the retained Rating receipt before an independent current Rating read.
Both paths refuse new effects after source expiry. An unstarted metadata intent stays unattempted. Native fixtures
bind their addressed ordinal as SQL `integer`, reuse Access command receipts for unchanged grant intents, and establish
a current Rating review before injecting lost score delivery.

## Semantic observation capability

Library consumes one supplied `LibrarySemanticObservationCapability` for canonical identity, Follow
hydration and shelf identity/type reads; Semantic owns their SQL, projections, decoding and finite work declarations.
Library composes those declarations into its existing reservations and charges reached work to the original caller
frame. A declaration funds no work and grants no authority. Production composition installs one instance and passes it
through presentation, canonical repair, Follow activity and shelf maintenance.

## Platform references on Copies

`POST /v1/copies` and revisioned `PATCH /v1/copies/:copyId` accept optional nullable `platformId`,
`externalItemId` and `platformAccount`. Before the owner transaction, two current readable Subject observations
must agree on the platform identity and exact `rezics:Platform` type. Store the terminal ID. A refusal aborts a
fresh command without invalidating an authorized exact receipt. Each reference string is a trimmed, nonempty
single line up to 200 Unicode characters. Both require a platform. A change of platform clears omitted references.
Ordinary metadata patches preserve all omitted values. No field is a credential or an authorization source.

The owner row and its revision, retained deletion episode, exact Undo, account purge and private archive cover
these fields together. Events contain only the existing copy ID. The filter engine reads only the platform UUID
beside existing accepted meaning. The private list accepts `platformId` and binds it in the cursor. Its live owner
and platform index supplies one raw window in created-at and copy-ID order. Additional location, Subject, kind
and status criteria apply to that window. Follow `next` even after an empty window. FULL reads request labels
for at most 100 distinct platform IDs in one reader-authorized summary batch before the final owner recheck.
