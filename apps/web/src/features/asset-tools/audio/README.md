# Audio inspection

The lazy player receives a local File or synthesizes an original four-second stereo chime for the
empty state. It reads no external URLs. Content, catalogue facts and claims of rights stay unchanged.

The waveform shows each decoded channel separately. Drag in either direction to select a passage,
or use the start and end fields in seconds. Clicking outside the passage restores the full range and
seeks there. The playhead slider seeks within the selection. Seeking or editing the passage pauses
playback. Play starts at the current position or returns to the start if the end was reached.
Loop repeats exactly the selected interval with Web Audio loop endpoints. Speed ranges from 0.25× to 2×
and changes pitch. Gain is independent. Playback requires an explicit action.

## Move to another passage

In [Set a later start before moving the end](../../../stories/catalogue/files-and-evidence/audio-channels.stories.tsx),
the selected notes run from 0.5 to 1.5 seconds. Start now reads 2.5. Set End to 3.5
and press Enter to hear just the last two notes on the next play. To go back, enter
1.5 in End first, then 0.5 in Start.

Each pane keeps both entries until they form a valid range. Typing pauses playback
and cancels a queued repeat. Press Enter or leave the field to apply both times.
While the pair is incomplete or invalid, Play stays unavailable. Press Escape in
either field to discard a pending edit. Drag a new range or choose **Select all**
to replace it. Loading another file clears that pane's selection and edits.

## Leave time to answer

Select one sentence or musical phrase, choose **Loop**, then check **Leave … after each play**.
The time shown is the full selection at the chosen speed. Choose **Play**. When the marker
reaches the end, **Your turn** holds it there for the same amount of time before the next pass.
For the [sample chime](../../../stories/catalogue/files-and-evidence/audio-channels.stories.tsx)
set End to 2. Listen to four notes, then repeat them in the two seconds of silence.
At half speed both intervals last four seconds and the pitch drops.

Uncheck the option to return to continuous playback. During the gap, **Pause** cancels the
next pass and **Play** starts at the beginning of the selection. Turning off **Loop** in
the gap stops playback and clears the option. A different selection, a seek or closing the
pane cancels pending playback. The player records nothing and never edits the file.

Only one source per pane is playing or queued. The player reuses the decoded clip.
At the end of each pass it schedules the next start on the audio clock, even if playback
began partway through the selection. A delayed browser event can lengthen a short gap.
Missed repeats never accumulate. Speed changes rescale the remaining gap.

## Compare channels

In **Audio player**, open a local clip and read **Full decoded clip** above the waveform.
Each pane compares its own left and right channels. Selecting a passage only changes playback.
The [example](../../../stories/catalogue/files-and-evidence/audio-channels.stories.tsx) uses
two one-second WAVs. In A the channels match exactly. In B only the last right sample changes.
The traces look alike, but B reports one unequal pair out of 48,000 even with the first half selected.

An exact match can be intentional dual mono. The count says nothing about the size or audibility
of a difference, the source recording or the equipment. Mono has no pair to compare. If every
decoded sample is zero, the player says so for either format. A quiet nonzero signal can also look flat.

## Compare two files

In [Two exports with the same name and the same channel counts](../../../stories/catalogue/files-and-evidence/audio-channels.stories.tsx),
each WAV has one unequal left/right pair. **A vs B** compares left with left and right with right.
The left channels agree. The right channels first differ in frame 48,000. Frames start at 1.
The time shows the start of the millisecond containing that frame. Rounding up to 1.000 s
would put this last difference outside the clip.

Choose **Select around 0.999 s** in B. The selection covers up to half a second on either side
of the earliest difference, bounded by that clip. Only B pauses and moves. Finish any pending
time edit or press Escape before using this action. Choose the side to hear and press **Play**.
Repeat in A. Neither selections nor playback settings affect the comparison.

The [workspace](../workspace.tsx) needs two loaded local files. It shows one reading above
the pair on wide screens and beside each picker when the panes stack. Replacing either file,
even under the same name, withdraws the reading and cancels the scan. Cancelling the picker
retains the pair. A rejected file suppresses comparison until a valid replacement loads.
If comparison fails, both loaded clips remain playable.

The [scan](signal.ts) starts at the first frame of both decoded buffers. It reports each
channel's first unequal sample, earliest first. A match requires
equal lengths and exact equality throughout. Even a silent extra frame counts. When the shorter
clip matches throughout, the selection action points to its end. Mono and stereo have different
layouts and cannot be compared. The player never aligns the recordings or mixes them for this check.

Browser [decoding and resampling](https://www.w3.org/TR/webaudio-1.0/#dom-baseaudiocontext-decodeaudiodata)
can move the first difference. Equal decoded samples cannot establish file identity, origin
or removal of tags. Inspect metadata separately.

## Listen in mono

For a [short stereo insert](../../../../../../docs/products/creation/assets.md#listen-for-a-missing-part-in-mono),
switch the output while the selected passage repeats. The existing gain node uses the
[speaker downmix](https://www.w3.org/TR/webaudio-1.0/#down-mix) in explicit one-channel mode.
Each output sample is the mean of the pair. **Stereo** restores the source channels in max mode.
This changes neither the playback source nor its schedule. It needs no second decoded buffer
or waveform pass. The option belongs to this loaded stereo clip, including when paused.

In **Only the first two notes survive mono playback** in the [audio stories](../../../stories/catalogue/files-and-evidence/audio-channels.stories.tsx),
press Play. Both channels carry four notes. The right channel reverses polarity on the
last two. They cancel in mono even though the two traces have similar peaks.
Switch back to hear all four on a stereo output. A single changed sample in the other
story also breaks channel equality but can be inaudible.

## Play one side in both ears

In **The rising part changes sides in the second recording** in the
[audio stories](../../../stories/catalogue/files-and-evidence/audio-channels.stories.tsx),
play A and B separately. Both should rise. Switch A to **Right only** to hear
the falling notes. B should still rise. **Left only** on B now gives the falling notes.

One [splitter](https://developer.mozilla.org/en-US/docs/Web/API/ChannelSplitterNode)
per playing stereo file can send output 0 or 1 to the destination. The selected
mono signal reaches both sides of a stereo output through the
[speaker upmix](https://www.w3.org/TR/webaudio-1.0/#up-mix). Keep the gain in
max mode so the splitter receives both original channels. Only the output
connection changes. Speed, level, current source and the scheduled return after
a pause still belong to the player. A new file resets the choice.

## Input and analysis limits

The host offers WAV, MP3, Ogg, Opus, FLAC, M4A, AAC and WebM. Actual codec support depends on both the
browser media element and Web Audio. The reader checks a container signature and a 32 MiB byte limit.
A temporary local blob URL must provide a finite duration of up to five minutes within 15 seconds.
The reader revokes the URL and checks duration and mono or stereo channel count again after decoding.
A longer clip, a stream with no known duration or an unsupported encoding shows a local failure.

Analysis and playback share a buffer decoded at 48 kHz. The displayed rate describes this buffer.
The [waveform pass](signal.ts) compares at most 14,400,000 pairs of finite sample values for
exact equality before rounding for display. It keeps only the count. Replacing the file clears
the previous reading even when the names match.

Two maximum stereo buffers hold about 220 MiB of samples before browser overhead. Comparing
them takes at most 28,800,000 sample comparisons. The scan reuses two 16,384-sample arrays
(128 KiB total) through [copyFromChannel](https://www.w3.org/TR/webaudio-1.0/#dom-audiobuffer-copyfromchannel).
It checks elapsed time between blocks and yields after about 4 ms of work. Playback can acquire
the buffer between turns, so the scan holds no channel views across turns.

Peak is a sample peak relative to full scale. Up to 1200 bins per channel retain both polarities,
including short transients. Timing follows the playback context, with a periodic UI update independent
of the audio clock. Closing the player disconnects the source, closes the context, clears timers
and discards pending work.
