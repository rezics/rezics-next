# Video submissions

Open **Studio → Videos** at `/{locale}/studio/video`. The signed-in account sees the queues in
its current grant. Opening a submission reads its actions again. The server rechecks every
operation. Review and publication require an actor independent of the uploader.

## Prepare a private package

1. Use **New video**. Look up a video work, film or episode by title, catalogue link or ID.
   The **Studio** link on a work supplies its Subject ID. Uploaders with moderation access
   choose **New video** on the selected work to open intake. If needed, open Catalogue in
   a new tab to create the work separately. You can save privately and link the work later.
2. Enter the working title, private rights evidence and any viewer credit. Specify territories,
   track languages, the UTC licence window and whether embedding is allowed. An empty list
   allows all values. Language aliases such as `eng` and `en` match. Regions and scripts
   remain distinct, so clearing `fr-CA` does not admit every French track. The source stays
   local unless an authorized uploader selects retention.
   Keep the cut ID blank for a new edit. Reuse a cut only for an equivalent timeline.
3. Select the source and inspect the warnings before transfer. Pick output sizes and audio,
   add WebVTT files with their languages and caption roles, then set the poster and seek
   previews. Enter one chapter per line, such as `00:42.250 The first horn`. **Check conversion**
   runs the [producer](../../video/producer/README.md) on this device. Review the proposed
   tracks and chapters, then start transfer explicitly.
4. If transfer stops, open **My videos** on the same device. Compare confirmed parts with the
   server inventory. **Resume transfer** recovers a completed conversion by account and
   submission. If conversion did not finish or the checkpoint is gone, start another draft
   and cancel the old one. Bytes from different conversions cannot share an upload.
5. Link a work and choose **Submit for verification** after all parts arrive. This freezes
   the package. A changed cut, subtitle or source requires a new package. Check verification
   separately from the editorial decision. After rejection, read the reason before appealing.

## Review and release

In **Review queue**, inspect the evidence, cut, tracks, digest and protected preview. Record a
reason to approve or reject that exact revision. Approval leaves the work unpublished.

In **Manage releases**, review the audience, Realm, Context, featured selection and UTC
window before confirming. Members-only delivery and every non-Global Context require a
Realm. Studio checks the chosen Realm’s current Context for all audiences. A public release
in a Realm also requires public visibility. The work link keeps the selected Realm so the
catalogue can resolve its current reading. Schedule within the rights window. For a
replacement, choose an active or scheduled release on the same work. The confirmation shows the previous release and the proposed package. Replacement preserves
the previous audience, Realm, Context and featured setting. Withdrawing one release leaves
other releases intact. Restoring it creates a new release subject to current rights.

## Restrict a work or a package

A moderator can open **Work restrictions** in **Videos** and search by title, link or ID.
The **Studio** link on a video work opens the same controls with `?subjectId=…`. A work
needs no hosted packages. The controls also appear on a ready submission.

1. Check the work ID, restriction and revision. Give the reason and confirm the action.
   Suspending the work blocks playback and external viewing links across all Contexts.
   Erasing the last package leaves the restriction in place.
2. To lift it, select the work again and confirm **Restore** with the reason. Release windows and
   viewer permissions still apply. Withdrawn releases stay withdrawn.
3. For a single edition, choose **Suspend delivery · Package** on the submission.
   This withdraws its active and scheduled releases. After restoring the package, make a
   new release to resume delivery. Erasure requires the package to have no open releases.

Studio reads work policy separately. The work revision guards a restriction across all
Contexts. Package moderation checks the selected Subject and submission revision. Publication
also checks the approved digest. A withdrawal or replacement pins the exact release revision.

If a write loses its response, keep the visit open and retry the same operation. Studio
retains the request, expected revisions and idempotency key together. After a revision
conflict, reload and inspect the current state before acting.

## Work per visit

The [workspace](workspace.tsx) reads one account grant, then a queue page or a single
submission. A direct work visit reads one Subject preview and one policy without listing
submissions. A work action from a submission reads the policy only when opened and refreshes
the submission on success. Queue and replacement pages scan up to 12 records. The part
inventory reads up to 128 rows. Paging retains eight prior cursor positions and one page of results per
list. Follow the next page even when the current page has no eligible replacement.
Each selected Realm uses the existing signed-in setup read, one Realm plus at most one
action batch. A visible verifying submission refreshes after ten seconds. No background list polling runs.

A transfer keeps the [producer](../../video/producer/README.md) window of two parts.
A master download streams one authorized part at a time to a user-selected file.
Leaving the visit retires local work and preview requests. Only identifiers and queue
selection appear in the URL. A direct `?submissionId=…` always needs a fresh authorized read.

[Studio examples](../../stories/content/studio/studio-video.stories.tsx) provide local records
for intake, interrupted transfer, a lost approval reply, release replacement and work
restrictions before and after the last package is erased. Conversion uses the browser
worker. The examples discard output bytes and grant no protected playback.
