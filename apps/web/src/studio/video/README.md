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
   local unless an authorized uploader selects retention. If you lose that permission before
   transfer, edit the draft and clear **Keep a private source copy** to continue. You can
   also leave the saved draft unchanged while waiting for access.
   [Choose the cut](#choose-a-cut) before saving a draft linked to a work.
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

## Use a Library clip

In a private draft, choose the [.rezclip file from Library](../../../../../docs/capabilities/launcher/activity.md#make-a-local-clip)
under **Choose source video**. Open **Preview local clip** to see any spoiler warning,
game, build, optional package and release IDs, guide step and silent video. Check these
labels against your intended work and check the rights for this use.

**Use clip in this draft** selects only the rendered video locally. The notes stay on the device.
To include the game, version and guide step in a chapter, choose **Add game, version and guide
step as the first chapter**. This appears for an empty chapter list and a title of up to
160 characters. Otherwise copy the details you need and shorten them. The spoiler label in
the file is a local warning. Review the chapter text and any public description before transfer.

Check conversion and the proposed tracks. Transfer, retention, audience and publication
still follow the private package and independent review steps above. The original recording
and the saved file remain independent of the submission.

## Offer a game gallery copy

Open the specific trailer or gameplay entry in the game’s Global gallery.
Choose **More actions → Open in Studio**. The original tab keeps the selected appearance.
The title in Studio identifies the Video work. **Game gallery** links to the exact placement
and shows the space available for that purpose and the limit per package. Another appearance
of the same work can have a different holder. The estimate does not reserve space.

1. Leave the box empty for ordinary personal video storage. To offer a public copy, choose
   **Contribute a public copy to this game**. The package uses Global, allows embedding and keeps
   the source on your device. Give evidence that permits this use. You can change the choice in
   the draft before transfer. Starting transfer fixes the work and gallery entry for an offer.
2. Check **Pending gallery uploads** in Drive for the separate allowance used during transfer
   and review. A rejection or appeal keeps the package there. Studio shows when a ready package
   will move to Trash. Restoring it gives another review window. The package never moves into
   personal video storage automatically.
3. An independent reviewer verifies the exact work, gallery entry, rights and digest.
   Approval checks the current placement and capacity again. It transfers the package to the
   game’s storage. The contributor can no longer delete it from personal storage.
   Publication is still a separate action, limited to Global public playback without a Realm.
4. To remove the game’s copy, withdraw all active and scheduled releases. A moderator can then
   select **Retire gallery copy**, check the package and digest, give a reason and confirm.
   This permanently removes the hosted copy. The catalogue entry and gallery placement remain.

## Choose a cut

A cut identifies one edit of a work. Timed references and playback positions follow that
edit. Choose the work and Context first. Changing either clears a pending choice.

- Use **New cut** for a different edit, including added credits or a shifted opening.
  Studio requests a fresh ID even when editing an existing draft. **Keep current cut**
  preserves the draft’s saved ID when the edit is unchanged.
- Use **Find existing cuts** to compare current viewing sources. A work can have a cut
  with an external destination before its first upload. Check the edition or title, full
  cut ID, source or package, audio and subtitle information. Each source retains its own
  evidence. Studio displays provider information as text and never contacts the provider.
  Continue to the next page even when this one has no matching cuts.
- Choose **Select this cut** only after comparing the edit and its timings. A shared title
  or duration cannot establish that two edits line up. Confirm the match before saving.
  For a known private reference, **Enter a known cut ID** accepts a UUID. Check the same
  match. The server verifies that the ID belongs to this work and can be reused.

## Review and release

In **Review queue**, inspect the evidence, cut, tracks, digest and protected preview.
**Compare sources for this cut** reads the exact ID in the submission’s Context. For a
reused cut, compare the preview against the approved reference, including timing at edits
and the end. Record how you checked the match in **Reason**. If the evidence is missing,
request a correction through rejection. Approval applies to the reviewed digest and
leaves the work unpublished.

In **Manage releases**, review the audience, Realm, Context, featured selection and UTC
window before confirming. Members-only delivery and every non-Global Context require a
Realm. Studio checks the chosen Realm’s current Context for all audiences. A public release
in a Realm also requires public visibility. The work link keeps the selected Realm so the
catalogue can resolve its current reading. Schedule within the rights window. For a
replacement, choose an active or scheduled release on the same work. The confirmation
shows the previous release and the proposed package. Replacement preserves
the previous audience, Realm, Context and featured setting. After confirmation, check
**Previous release** and **New release**. For a scheduled switch, the previous active
release should end when the new one starts. Studio uses the destination readback and
one read of the previous package. Retry a failed read without publishing again. A new
release must be unique among additions in the same scope since review. Withdrawing one release leaves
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

## Recover a saved change

If Studio cannot confirm a change or the revision has changed, it checks the named submission
or work once and keeps the original form. Compare the current record before giving up your edits.
The current state alone cannot prove which request succeeded. **Retry the same operation** uses
the original input, expected revisions and idempotency key to recover an unknown result.
Studio never sends that request again on its own.

An acknowledged change without a record triggers a fresh read. If that read fails, **Retry**
reads only the record. A new submission without a returned ID opens **My videos**.
Keep the file in this tab after a saved transfer start. Conversion can continue only on
the same empty session with the expected revision, cut and plan. Submitting for verification
clears the upload checkpoint and starts checking progress.

## Work per visit

The [workspace](workspace.tsx) reads one account grant, then a queue page or a single
submission. A direct work visit reads one Subject preview and one policy without listing
submissions. A gallery intake reads one additional holder preview and checks the named placement
and its current limits once per selection. The queue never looks up individual gallery placements.
A work action from a submission reads the policy only when opened and refreshes
the submission on success. Queue and replacement pages scan up to 12 records each. Part
inventory pages hold up to 128 rows. A cut comparison includes disclosed external destinations
on the first page and up to 12 hosted releases per page. Studio groups by cut ID within that
page after resolving conflicting provider claims. These lists read up to four pages per turn
through empty results, including pages with no eligible replacement. They stop at the first
choice and retain eight prior visible positions and one page of results per list.
Each selected Realm uses the existing signed-in setup read, one Realm plus at most one
action batch. Verification checks one submission at ten-second intervals, up to five times.
The checks pause while hidden or offline and stop during a decision, on failure or when
verification ends. **Refresh** can start another bounded check after the limit.

A transfer keeps the [producer](../../video/producer/README.md) window of two parts.
A master download streams one authorized part at a time to a user-selected file.
Leaving the visit retires local work and preview requests. Only identifiers and queue
selection appear in the URL. A direct `?submissionId=…` always needs a fresh authorized read.

[Studio examples](../../stories/content/studio/studio-video.stories.tsx) provide local records
for eligible and full galleries, review, retirement, external and hosted cuts, transfer readback
failure, an interrupted transfer, a lost approval reply, a loss of retention permission,
release replacement and work restrictions after the last package is erased. Conversion uses
the browser worker. The examples discard output bytes and grant no protected playback.
