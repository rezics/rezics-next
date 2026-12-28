# Audio inspection

The lazy player receives a local File or synthesizes an original four-second stereo chime for the
empty state. It reads no external URLs. Content, catalogue facts and claims of rights stay unchanged.

The waveform shows each decoded channel separately. Drag in either direction to select a passage,
or use the start and end fields in seconds. Clicking outside the passage restores the full range and
seeks there. The playhead slider seeks within the selection. Seeking or editing the passage pauses
playback. Play starts at the current position or returns to the start if the end was reached.
Loop repeats exactly the selected interval with Web Audio loop endpoints. Speed ranges from 0.25× to 2×
and changes pitch. Gain is independent. Playback requires an explicit action.

## Compare channels

In **Audio player**, open a local clip and read **Full decoded clip** above the waveform.
Each pane compares its own left and right channels. Selecting a passage only changes playback.
The [example](../../../stories/catalogue/files-and-evidence/audio-channels.stories.tsx) uses
two one-second WAVs. In A the channels match exactly. In B only the last right sample changes.
The traces look alike, but B reports one unequal pair out of 48,000 even with the first half selected.

An exact match can be intentional dual mono. The count says nothing about the size or audibility
of a difference, the source recording or the equipment. Mono has no pair to compare. If every
decoded sample is zero, the player says so for either format. A quiet nonzero signal can also look flat.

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
Peak is a sample peak relative to full scale. Up to 1200 bins per channel retain both polarities,
including short transients. Timing follows the playback context, with a periodic UI update independent
of the audio clock. Closing the player disconnects the source, closes the context, clears timers
and discards pending work.
