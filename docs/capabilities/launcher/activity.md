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
session, then reopen **Progress**. To record 120 minutes and 35% in the same playthrough, queue and
send 120 minutes, reopen the session at its new revision, then queue and send 35 percent. Each
[measure](../library/progress-measures.md#playing-a-game) retains its own value. Changing the game's
genre preserves the link and both values. A game release can support different measures.

Each choice is queued independently. Elapsed time never sets a status, progress amount, completion or
rating. Activity does not read a local journal, route checklist, note, screenshot, save or executable.
The service checks the Subject's supported Library profile. Choosing a different session or rating
requires a fresh review after delivery.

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
