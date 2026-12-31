# Producing a private video submission

[Studio](../../studio/README.md) owns the draft, consent, track selection and server state.
Use [the browser entry](index.ts) with the [current account client](../client.ts). Each submission has one
immutable package. Review, publication and withdrawal are independent operations.

1. Inspect a selected file locally. Offer available short-side sizes and supported audio IDs. An empty audio
   selection produces silent video. Embedded MP4 `chpl` chapters are optional and editable.
2. Run `planVideo` with the selected tracks, poster time, optional seek images, separate local-time WebVTT
   files and explicit retention choice. The worker tries one second with all chosen encoders before reservation.
   Use the returned plan in `start`. Studio can replace chapters before starting.
3. Call `produceVideo` with that plan, the same choices, account ID, submission ID and an abort signal.
   Supply `(part, bytes, signal) => videoClient.upload(id, part, bytes, signal)`. Only the caller has
   session access. The callback reconciles identical reservations and confirms the immutable object.
4. Seal with the returned counts after every confirmation. On a lost result read the submission first.
   For an uploading record use `recoverVideo` with the same account, ID and callback. Replay reuses the
   exact pending bytes. A `VideoRestartRequired` means the encode was interrupted or its receipt is unavailable.
   Start a new draft. Call `forgetVideo(id, accountId)` after seal or cancellation.

## Media and cost

[HLS output](media.ts) uses a four-second keyframe target and separate CMAF objects. A single video and
single audio share a playlist when packet inspection proves they can finish together. Encoded tracks,
uncertain cuts and unmatched AAC padding use independent playlists. Multiple variants share audio by
language. Input timing is preserved. Copy eligibility follows the muxer’s actual keyframe cuts and
rejects non-final segments shorter than one second.
The producer copies compatible AVC and AAC-LC, baking transformations into frames when encoding.
It rejects unsupported color, alpha or selected audio. It generates JPEGs in a worker, sampling at most
120 seek images. It uploads no playlist. Content constructs playlists after verification.

Mediabunny can finish different playlists concurrently. Each playlist waits for its own finalized target.
The shared inventory hashes and admits them in order. At most two writes totaling 16 MiB can be outstanding.
Each write normally uses one reservation and one PUT. Conversion progress alone cannot indicate completion.
The input cache is 8 MiB. One waiting object per active playlist, codec buffers, muxer metadata and network
copies cost additional memory. Input inspection follows keyframes to the end and processing scales with selected tracks,
duration and bytes. The shared package limits apply to every object, including private master chunks.

The server tracks confirmed objects. After encoding, IndexedDB can hold up to four account-scoped receipts
per browser origin, each with counts and at most one pending upload window. Subsequent access prunes receipts
older than 24 hours. No local encoder state survives a closed page. The optional retained master uses its own
grant and 16 MiB chunks. Never infer retention from permission to upload delivery tracks.

The browser and batch producer both [check the upload session](session.ts) before sending
bytes. The work, gallery occurrence, embedding and retention settings must still match
the selected draft. A [game gallery offer](../../studio/video/README.md#offer-a-game-gallery-copy)
uses an existing cleared draft without a master track.

## Headless batches

Use [the native entry](native.ts) in a host with disk-backed blobs and an authorized implementation of
`VideoClient`. Inspect with `inspectNativeVideo` first. Supply prepared AVC video, selected AAC-LC track IDs
and a JPEG poster. Each job names a draft linked to a work and its expected revision. The iterator processes one job
at a time, forces packet copy and yields the sealed submission before taking the next job.

```ts
import { submitVideoBatch } from './native';

const jobs = [{ draft, file, poster, audioIds: [2], retainSource: false }];
for await (const submission of submitVideoBatch(client, jobs, signal)) {
  await recordSubmission(submission.id, submission.revision, submission.state);
}
```

Inspect the draft after a lost acknowledgement. Cancel an incomplete import before starting a replacement.
The headless path never authorizes an account, installs codecs, or approves a release.

## Worker distribution

Use the pinned [Mediabunny HLS writer](https://mediabunny.dev/guide/writing-hls) and
[AAC extension](https://mediabunny.dev/guide/extensions/aac-encoder). Vite emits the nested encoder worker
as a same-origin asset. Its response must allow WebAssembly compilation. Keep the document worker policy
restricted to the site. The trial surfaces codec or policy failures before upload. The
[distributed notices](NOTICE.txt) identify the MPL sources, FFmpeg revision, LGPL terms and rebuild instructions.
The [MP4 chapter reader](chapters.ts) supports the bounded chapter table
[written by FFmpeg](https://github.com/FFmpeg/FFmpeg/blob/60a2818f76dcd1fee3155b1791304af104a0fc1b/libavformat/movenc.c).

[Regression cases](producer.test.ts) cover an audio-first source, concurrent playlist admission and interrupted transfers.
They give no evidence about a particular device, live storage, shipped headers or long-form performance.
