# Audio inspection

The lazy player receives a local File or synthesizes an original four-second stereo chime for the
empty state. It reads no external URLs. Content, catalogue facts and claims of rights stay unchanged.

The waveform shows each decoded channel separately. Drag in either direction to select a passage,
or use the start and end fields in seconds. Clicking outside the passage restores the full range and
seeks there. The playhead slider seeks within the selection. Seeking or editing the passage pauses
playback. Play starts at the current position or returns to the start if the end was reached.
Loop repeats exactly the selected interval with Web Audio loop endpoints. Speed ranges from 0.25× to 2×
and changes pitch. Gain is independent. Playback requires an explicit action.

The host offers WAV, MP3, Ogg, Opus, FLAC, M4A, AAC and WebM. Actual codec support depends on both the
browser media element and Web Audio. The reader checks a container signature and a 32 MiB byte limit.
A temporary local blob URL must provide a finite duration of up to five minutes within 15 seconds.
The reader revokes the URL and checks duration and mono or stereo channel count again after decoding.
A longer clip, a stream with no known duration or an unsupported encoding shows a local failure.

Analysis and playback share a buffer decoded at 48 kHz. The displayed rate describes this buffer.
Peak is a sample peak relative to full scale. Up to 1200 bins per channel retain both polarities,
including short transients. Timing follows the playback context, with a periodic UI update independent
of the audio clock. Closing the player disconnects the source, closes the context, clears timers
and discards pending work.
