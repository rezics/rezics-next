# Can I check a correction without losing the rest of my file?

[Current contract](../../capabilities/library/footprint.md#review-a-launcher-file-in-web)

A player confirms two sessions for one release. The first reply never arrives.
The second run stays selected. Before deciding whether to retry, the player wants to
see the time already recorded for that release. A different port has a similar name.

**Keep inspection inside the review.** Looking at an interval can inform the decision
to retry, but even an exact time match cannot settle the uncertain request. Only
the original command and its record read-back can do that.

## A preview beside a decision

[OpenRefine’s reconciliation manual](https://openrefine.org/docs/manual/reconciling)
describes inspecting suggested and accepted matches by hovering when the service
offers previews. The preview can also offer actions for matching. The manual warns
that sharing work in progress requires the corresponding services on the receiving
installation.

The [OpenRefine 3.9.3 renderer](https://github.com/OpenRefine/OpenRefine/blob/3.9.3/main/webapp/modules/core/scripts/views/data-table/cell-renderers/recon-renderer.js#L438-L517)
uses the candidate ID in a service-provided preview URL and attaches the preview
to a hover target. The [candidate call](https://github.com/OpenRefine/OpenRefine/blob/3.9.3/main/webapp/modules/core/scripts/views/data-table/cell-renderers/recon-renderer.js#L119-L127)
and the [matched cell](https://github.com/OpenRefine/OpenRefine/blob/3.9.3/main/webapp/modules/core/scripts/views/data-table/cell-renderers/recon-renderer.js#L30-L37)
differ in whether they request actions. This comparison uses the manual and
[BSD-3-Clause source](https://github.com/OpenRefine/OpenRefine/blob/3.9.3/LICENSE.txt).
It does not rely on a live reconciliation service.

Keep the decision in place and show evidence for the exact item. For private
Footprints a button works with a keyboard or a finger. The existing signed-in
timeline supplies the evidence. Inspection cannot approve, edit or retry anything.
There is no external preview and no saved review file.

## Follow the interruption

The [Footprints route](../../../apps/web/src/routes/my/footprints.tsx) keys the page by
reader, session token and filters. Changing the target to inspect a record can
therefore replace the file input and the review. A failed loader refresh can also
replace the page even if the save succeeded. Both resets make sense for a different
visit. Neither helps a person deciding what to do with their second run.

1. From the file, choose the Switch card and inspect **Timeline**. Read only
   that target, one server page at a time. The Windows release stays separate.
   Use the activity interval or day, measurement, duration and record ID.
   An entry date alone cannot stand in for an unknown activity date.
2. If the read fails, **Reload timeline** repeats the read. Closing returns to
   the same checked rows or confirmation. A run awaiting a reply cannot be sent
   again. After an uncertain reply, **Retry** reuses its original request.
3. If an older 20-minute interval now records 30 seconds, leave the owner’s
   correction intact. The file still shows the original duration. If refreshing
   the surrounding timeline fails, keep the review and mark that list as stale.
   The unsent run still needs its own confirmation.

The [departure decision](../../../apps/web/src/footprint/run-departure.tsx) follows
[film transfer](../../../apps/web/src/library/activity/private-diary/film-transfer/departure.tsx).
A pending save can change what would be lost. Wait for its response and require
a fresh departure decision. Leaving after an uncertain reply discards the local
retry, without confirming or reversing the online result.

## Where this stops helping

For a correction moved to a different target, the original target’s history
cannot prove deletion. Open the full timeline for that target in a separate tab,
then clear the filter to look for the moved record. Return to the original tab and
reopen the preview for a fresh read. The bounded preview costs another read each
time it opens. It cannot transfer private choices across sign-in, reload or devices.
