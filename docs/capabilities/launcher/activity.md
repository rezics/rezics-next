# Reviewing game activity

Open **Activity** in the connected Library. Choose the local installation and check the account and
Subject IDs. Installations linked to the same Subject share these online records. Switch to a different
Subject if the match is wrong. The queue remains accessible even when an installation is missing.

1. Open **Local runs** to review completed [Game Footprints](../library/footprint.md#local-game-capture) on
   this device. A local Library profile can contain runs by several people. Select only your own.
   Capture works without an account and requires a separate opt-in before launching.
2. **Queue private upload** saves the selected run for the displayed account. Check its start, end,
   elapsed seconds and stable run ID. Use **Send now** for that one change. Opening the panel, launching,
   logging in, reconnecting and enabling capture never start an upload.
3. **Private Footprints** reads one page of that account's history for the Subject. A reported duration
   and a measured run stay distinct. **Queue online deletion** followed by **Send now** removes the
   selected record at its reviewed revision. Local history and Library progress stay intact.

## Independent choices

| View | Review and effect |
| --- | --- |
| Library status | Read the current entry. Pick a status to create it or change the reviewed revision and incarnation. |
| Progress | Review a playthrough or start a new one. All games, including visual novels, can track minutes, percent or both. Completion and abandonment each require their own decision. |
| Global rating | Read your vote on the standard work question. Choose 0–10 in half steps or remove an existing vote. A zero is a real vote. Votes contribute to the public aggregate. |

For a new game session, choose **Minutes**, **Percent** or **Minutes and percent**. Send the queued
session and keep **Progress** open. To record 120 minutes and 35% in the same playthrough, queue and
send 120 minutes. Review the current session at its new revision, then queue and send 35 percent. Each
[measure](../library/progress-measures.md#playing-a-game) retains its own value. Changing the game's
genre preserves the link and both values. A game release can support different measures.

Each choice is queued independently. Elapsed time never sets a status, progress amount, completion or
rating. Activity does not read a local journal, route checklist, note, screenshot, save or executable.
The service checks the Subject's supported Library profile. Choosing a different session or rating
requires a fresh review after delivery. After acknowledgement, a version conflict or a lost connection,
the open matching online view reads its current page once. Bind it to the same account, installation,
Subject, view and original page position. The original review can no longer queue a change.
A failed check leaves the delivery outcome visible. A refusal or request to wait prevents that check.
Opening the queue alone never reads online history.

## Recovery and access

The Launcher stores at most 128 pending changes per API address and account in the local profile.
The private queue retains the local installation ID, Subject, selected fields, applicable versions and
request key. It contains no credentials. Run data uses the original capture ID for duplicate detection,
including an earlier Web import. The online history and pending changes of another account stay out of
view. Signing out, going offline or switching accounts invalidates the open review.

A network interruption can leave a request unconfirmed. **Retry** repeats the same request and key.
No changes are sent in the background. **Discard** cancels further attempts. If the service already
accepted an interrupted request, inspect the current online value before making another change.
A conflict holds the original choice. Review the latest value, discard the queued item and choose again.
A stale link never redirects a queued write to another game. A refused or revoked grant requires
renewed permission before delivery. Local play and export remain available.

Activity requests Subject disclosure and the scope of the chosen operation. Upload requires both
Footprint write and read for confirmation. Library uses entry read and update. Progress uses session
list, create and update. Rating uses the native [vote observation](../../../services/kernel/src/rating/README.md)
with the reviewed personal revision. Every send checks the active account. Platform exposure and native
service authorization still apply.

[Desktop behavior cases](../../../apps/library/src/main/activity-cloud.test.ts) cover restart, ambiguous
delivery, corrected runs, revocation, isolation, reviewed versions and link changes. The
[panel case](../../../apps/library/src/renderer/activity-cloud.test.tsx) follows a vote from review to
conflict and account switch. For packaged qualification, repeat with two devices and verify account
erasure in the native services independently of local files.

## Make a local clip

In Library open an installation and choose **Clips**. This works offline and is independent
of run recording and activity uploads. Only record a window you have permission to use.

1. Choose **Choose window to record**. In the native dialog, check the title and thumbnail.
   Use **Next window** to find the right one and **Use this window** to start silent capture.
   Cancel if it is unavailable. You can instead open an existing MP4 or WebM recording
   up to 4K, 256 MiB and one hour.
2. Choose **Mark moment** while recording. Choose **Stop and edit** soon after the event.
   After the first 15 seconds the rolling buffer holds about 15 to 30 seconds.
   Only the last 32 marks in the retained recording remain. Leaving Clips discards unsaved work.
3. Pick a mark or **Last 15 s**. Adjust the start and end for a cut between 0.25 and
   15 seconds. Choose **Cover private details** to position one fixed black rectangle.
   **Preview silent clip** renders fresh video frames with the mask baked in and no audio.
   Check the entire video, especially moving names and notifications. **Adjust cut** returns
   to the local recording.
4. **Save video only** writes a WebM. To keep notes, check the game and version, optionally
   include the selected installation's identifiers and enter a guide title and step.
   Leave **Contains spoilers** checked if the clip reveals a solution.
   Confirm the privacy review and choose **Save Studio clip**. Keep that file private.
   Reopen it in Clips or [select it in Studio](../../../apps/web/src/studio/video/README.md#use-a-library-clip).
   Withdrawing a publication leaves the saved file on your device.

Recording and Remote play use [one window at a time](../../../apps/library/src/renderer/window-capture.ts).
While a picker is open or a track is live, a second request leaves the first one alone.
Stop recording or cancel sharing before switching. A new request always needs a fresh choice.
An existing recording is never reused for sharing. You can still edit a file during a remote preview.

The [window picker](../../../apps/library/src/main/window-picker.ts) runs in the desktop process.
It restricts the display handler to the current Library main frame, a user gesture and
one selected window. There is no microphone or system audio. The [local editor](../../../apps/library/src/renderer/clips/)
overlaps two independently decodable 15-second starts and caps each at 32 MiB.
Excess size, a stalled rollover or unsupported capture can end a recording.
Exports use VP8 at 24 frames per second, up to 1280 pixels on the longest side.
The native picker and privacy review have no unattended command.
