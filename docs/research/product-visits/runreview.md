# Which runs should go into my private history?

[Current contract](../../capabilities/library/footprint.md#local-game-capture)

One Launcher export can span several releases. A player wants the sessions for one card.
Between the first and last plays there is a damaged line, a Windows session and a copy of
an earlier entry. A file-level approval answers the wrong question. A successful read of
one line gives no permission to save it before the player sees the rest.

**Choose the exact title first, then the sessions.** Review the file locally, account for
skipped lines and show available targets. Never make an unavailable target selectable
by matching its name to another release. Keep correction and removal in Footprints.

## What other importers do

[Strava's manual upload guide](https://support.strava.com/en-us/articles/15402066-how-do-i-get-my-activities-to-strava)
describes an older workout still eligible for upload, accepted GPX, TCX and FIT data and
a 25 MB file limit. That is useful guidance about which file to bring. The unit of choice
here is smaller. A single JSON Lines export contains many unrelated sessions. Its file
timestamp says nothing about when any one of them happened.

[GoldenCheetah's RideImportWizard](https://github.com/GoldenCheetah/GoldenCheetah/blob/a0240cb57821655a468b0ec7e592f388069290c2/src/Gui/RideImportWizard.cpp#L1-L16)
is open source under GPL-2.0-or-later. In the
[interactive date review](https://github.com/GoldenCheetah/GoldenCheetah/blob/a0240cb57821655a468b0ec7e592f388069290c2/src/Gui/RideImportWizard.cpp#L757-L822)
the wizard can wait for changes to dates and times before Save. Its automatic mode can
proceed without that stop. The
[save loop](https://github.com/GoldenCheetah/GoldenCheetah/blob/a0240cb57821655a468b0ec7e592f388069290c2/src/Gui/RideImportWizard.cpp#L1017-L1053)
skips entries already marked as errors and checks for an existing activity at the same time.
Keep the ability to move past a bad record. For Launcher a wall-clock match cannot replace a
run identity. No date repair or automatic sending belongs in this file review.

These observations come from the public manual and pinned source. No outside account,
actual workout, game or external upload was involved.

## Follow one selection

The [producer](../../../packages/launcher-core/src/plugins/game-footprints.ts) emits a version
header and individual completed runs. Directory order carries no chronology. The
[Web reader](../../../apps/web/src/footprint/launcher-file.ts) checks the complete bounded
input before offering writes. It separates physical lines before decoding them. A broken
UTF-8 sequence cannot swallow the next line. It requires exact UTC endpoints and the
producer's whole elapsed seconds. A generic manually reported interval can contain a shorter
duration, so accepting every valid Footprint would also accept damaged Launcher logs.

Consider a six-line file after counting its header as line one.

| Line | Local evidence | Decision |
| --- | --- | --- |
| 2 | Switch card, run A, 20 min 1 s | Select for the private history. |
| 3 | Truncated JSON | Show the line and reason. Continue at the next newline. |
| 4 | Windows port, run B | Leave in its own group. |
| 5 | Switch card, run C, 20 min 3 s | Review independently of A. |
| 6 | Copy of C | Skip the copy. A different valid payload for C would disqualify both. |

A missing title on another line leaves that ID visible for inspection and another lookup.
The title chooser reviews a bounded set of IDs at once. For a long list, a catalogue
selection looks for that exact ID in all eligible runs, including unseen pages. A similar
name on another platform cannot substitute for it. Confirming only A sends no times
for B or C. A lost response leaves A available for an exact retry. A repeated confirmation
can receive an existing receipt. The [create operation](../../../services/kernel/src/footprint/routes.ts)
can return an earlier record for the same origin even across clients. The
[Web adapter](../../../apps/web/src/footprint/server.ts) reads that record back. If C was
already corrected to 30 seconds, report the difference and leave the online value intact.
A match establishes the current values and cannot distinguish an insertion from a replay.

## When to use another path

For thousands of runs requiring unattended transfer, choosing a dozen at a time is costly.
For an unreachable device, a file is useful. For repeated sends with an intact installation,
[Launcher Activity](../../capabilities/launcher/activity.md) has a durable queue. The Web selection lives
only for this visit. A file without stable run IDs needs its source repaired. Adopting a
same-time match would lose legitimate simultaneous sessions and could attach the wrong
device to a corrected record.
