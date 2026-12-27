# New thread caller lifetime

A new-thread page owns one caller for its original board, purpose, loader key, validated preset subject,
[classification return](authoring.md#classify-a-realm-discussion) and locale. The caller
also captures the existing session `QueryClient`, its observed session-cache revision, signed-in account and CSRF
token. It retires permanently when any of those inputs changes, when readiness is lost, or when its mounted
connection ends. Successful replacement of the existing session cache advances the revision even when the
replacement has the same account and token; observed away/back transitions cannot restore the old caller.

The lifetime observes only the existing `['session']` cache. It adds no session request, credential fallback or
retry. [ReviewRating](./review-rating.tsx) binds the fixed work to the current visit and the personal reader
lease. Only a confirmed score with a revision can receive consent. A stale result cannot publish a private
preview or citation. Discussion selections keep their existing
ordered zero-to-128 reference contract and are admitted only while the route visit is current and unlocked.
An unavailable rating offers a retry. An unrated work offers the rating dialog. Saving a new rating
always leaves it out of the review until the author selects it.

The departure owner decides before navigation to a different pathname or preset subject can commit. Stay preserves
the caller and any immutable uncertain intent; Leave unmounts the old editor and creates a fresh usable visit for the
selected board/subject with a fresh key even when loader data is reused. Confirming Leave retires the original caller
before awaiting replacement route reads. Display-title changes and refreshed loader
keys alone preserve the original visit and key.
A locale-only change leaves the original title and body visible in an inert composer while the same reader,
session revision, provider and publication scope remain admitted. Returning to the old locale cannot reactivate
the metadata or commands. Losing that admission clears the writing. Route submit and success callbacks use the
original caller. An obsolete success cannot write the draft cookie or navigate.

`tests/thread-creation-lifetime.test.tsx` covers the real route composition, private vote read, both metadata fields,
and `PostComposer` against the existing session cache and deferred server-function seams.
