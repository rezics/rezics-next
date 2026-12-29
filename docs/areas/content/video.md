# Video on demand

Use [one trailer](../../capabilities/creation/video.md) throughout. Keep the work, cut, package,
publication and placement IDs in the account authorized to inspect each one. Record the source
revision, audience, device, media profile and any simulated dependencies with the outcome.

Use the [gallery](../../../apps/web/.storybook/coverage/subjects.md#video-works-and-placements),
[Studio](../../../apps/web/.storybook/coverage/discovery.md#video-studio) and
[position](../../../apps/web/.storybook/coverage/library.md#video-positions) fixtures to isolate
a UI decision. For service behavior, follow the checks below against the selected revision.

## Start without hosting

1. Create a Video work with no playable source. Open it from a game and one other eligible gallery.
   Reuse it twice in one gallery with different roles. Remove the first occurrence. Return to the
   exact second occurrence and inspect the public appearances from the standalone work.
2. Add a cited external source. Confirm the destination stays usable with hosted access closed.
   Verify that opening the work and revealing its choices make no third-party requests.
   Decline the embed, then try the separate outbound action. Conflicting versions of a provider
   video must not inherit each other's timing.
3. Cite the work and one fixed source in a Post. Edit the Post and confirm a stale node and a
   withdrawn statement no longer open that source. A private discussion must not surface through
   a public appearance. [Post selection](../../../services/kernel/src/content/video/posts.md) ·
   [Post changes](../../../services/kernel/test/content/video-posts.test.ts)

## Release the same edit

Use a private bucket and the intended site host for delivery evidence. Keep local previews and
simulated storage results separate.

- [Produce](../../../apps/web/src/video/producer/README.md) one silent recording and one long
  recording with two renditions, alternate audio, captions, chapters and seek images. Check copy,
  re-encode and rejected inputs before transfer. Interrupt a write after storage commits. Reconcile
  the exact part. Lose a response after seal and read the result without submitting twice.
- [Verify](../../../services/kernel/src/content/video/verification/README.md) inventories across
  page boundaries. Interrupt a lease, remove the tail and test a mismatched init, a shifted
  keyframe and damaged media with a valid header. Check the decoded tracks independently.
  A partial inspection alone does not qualify untrusted producers.
- Have a second account compare the proposed cut and record the actual reason for acceptance or
  rejection. Exercise one appeal. Schedule the approved package for two audiences. Check the
  time, Context, Realm, territory and embedding restrictions with eligible and ineligible readers.
  Repeat selection and status readback through [the client](../../../packages/client/video.md).
- Cite 00:42 to 00:49. Save a different private position and resume on another device.
  Replace one release with an independently approved encode of that cut, then try a recut.
  The interval and private position stay with the original edit. A package pin stays with its
  exact bytes. Verify the second audience's choice and the previous release's recorded end.
  Try an older save after clearing the position on another device.
  [Position sync](../../../services/kernel/test/application-data/native.test.ts)

## Withdraw and recover

- On a warm cache withdraw a release, then issue a segment GET, Range, conditional request and
  HEAD. Confirm denial before storage or cache access. Check other releases, a separately admitted
  external link and a work restriction independently. Lifting a restriction must not revive retired
  handles. [Authority](../../../services/kernel/test/content/video-authority.test.ts) ·
  [Transport](../../../apps/web/tests/video-transport.test.ts)
- Revoke the uploader's original-retention grant and attempt recovery. Remove the account during
  verification, and cancel another upload with a writer still active. Check storage reclamation,
  quota, late writes and unrelated works across the full purge.
  [Retirement](../../../services/kernel/test/content/video-erasure.test.ts)
- Record start, seek, rebuffering, peak memory, pending bytes, transfer drain time, authorization
  latency and verification queue age. Include long GOP, rotation, variable frame rate, portrait
  video and unavailable codecs. Exercise keyboard and screen-reader use, Safari on iOS, Android
  and desktop browsers. Report the tested limits before widening the [grants](../../../services/kernel/src/content/video/operations.md).
