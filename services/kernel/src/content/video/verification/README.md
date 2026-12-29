# Verify a frozen video package

[Content](../../README.md) verifies the proposed output before review. A package can pass this stage
with damage beyond a segment prefix or a different scene in another rendition. Review the exact
immutable revision separately. Header inspection cannot establish decode success, editorial equivalence
or permission to publish.

## Resume verification

1. Call [startVideoVerification](index.ts) with the admitted plan and sealed counts. Media counts exclude
   the init object at index zero. Walk the frozen slots in ascending `(index, trackId)` order.
2. Match each object's trusted length, checksum and ETag to the slot. Ask `videoVerificationReadSize`
   for the read length. For a segment, pass the initial prefix back once and extend it to the returned
   total using the same ETag. For an archived master chunk, verify storage metadata and pass empty bytes.
3. Call `verifyVideoPart`. Commit the returned JSON state and segment duration in seconds with the slot
   frontier. A retry starts at the last committed frontier. A failed read cannot advance the cursor.
   A `VideoVerificationError` rejects the package. Preserve other errors for the caller's retry policy.
4. Call [finishVideoVerification](timeline.ts) at the end of inventory. Write the
   [master and media playlists](playlist.ts) from the result and each track's persisted durations in
   ascending segment order. All URIs resolve under the same playback handle. Serve WebVTT in local
   playback time and JPEGs as separately authorized resources. Keep master chunks private.

## Accepted media

The [init reader](init.ts) admits self-contained progressive AVC with four-byte NAL lengths and optional
mono or stereo AAC-LC. A single rendition may mux both. Multiple renditions use separate video and shared
audio tracks. The [fragment reader](fragment.ts) requires one `moof` followed by one `mdat`, with every
byte accounted for. It checks the first AVC slice for an IDR header and bounds AAC pre-roll to samples
within that fragment. See [ISO BMFF byte streams](https://www.w3.org/TR/mse-byte-stream-format-isobmff/),
[AVC key frames](https://www.w3.org/TR/webcodecs-avc-codec-registration/#encodedvideochunk-type) and
[HLS fragmented MP4](https://www.rfc-editor.org/rfc/rfc8216.html#section-3.3).

Track clocks can start away from zero. AAC decode times must be contiguous. Separate video fragments
can round the final sample duration and next decode timestamp independently. Allow one video tick under
1 ms only when the decode and presentation gaps agree. Derive segment durations from successive verified
presentation endpoints and round the cumulative playlist time to avoid drift. Composition offsets place
B frames on the presentation timeline. Compare video switch points within 2 ms and allow 100 ms at audio edges for
priming and padding. Audio segment counts can differ. The sealed count catches an omitted tail. Comparing
the measured video span with the planned duration within 50 ms also catches a shortened count when the
missing interval exceeds that tolerance. Use the measured video duration in milliseconds for the cut.

## Cost

A large fragment header is the first case beyond the initial 4 KiB read. One extension covers the parsed
`moof`, `mdat` header and up to 2 KiB for the IDR check, capped at 64 KiB total. Reject larger requirements.
Read the entire init up to 256 KiB, WebVTT up to 2 MiB and JPEG up to 4 MiB. Full reads also check SHA-256.
Each MP4 traversal follows a fixed hierarchy with up to 512 boxes. Sorting presentation timestamps costs
O(S log S) per elementary stream with S at most 2,048 samples per segment.

Each step examines at most 64 tracks. The checkpoint holds one boundary across renditions, the clocks
and up to nine seconds of recent segment sizes and durations per track. Segments span one to six seconds
with a shorter tail allowed. This bounds [peak bandwidth calculation](https://www.rfc-editor.org/rfc/rfc8216.html#section-4.1)
while the common target duration is still unknown. Store one duration per segment separately. Playlist
generation is linear in the selected track's segment count, within the package limit of 32,768 objects.
The [regression cases](../../../../test/content/video-verification.test.ts) cover split checkpoints,
alternate clocks, malformed fragments and missing tails. Storage throughput and queue capacity require
separate measurement.
