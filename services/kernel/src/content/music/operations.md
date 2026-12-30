# Hosted music

Use [the music client](../../../../../packages/client/src/music.ts) or the
[asset commands](../../../../../examples/assets/README.md) with the same signed-in account.
[Request and response types](../../../../../packages/operations/src/music.ts) are shared by Studio,
agents and the player. Send JSON via `POST /v1/music/{operation}`. For a write, pass one quoted
`Idempotency-Key` per intended change. Retain that key across retries with the same input.
An acknowledged retry returns current state under current authority.

## Access

The three [Global action and gate pairs](../../access/gates/README.md#hosted-music) start closed.
Every represented account needs the exact grants. A client uses the ordinary action scopes.
Shared queue and chunk reads also use `account:read`. Include `context:read` and `subject:read`
for catalogue disclosure. The caller and the public reader must both be able to see the exact
Global Subjects and the relevant statements. A redirect, concealed source relation, withdrawn file
or unavailable owner cannot supply the player. Source fences and current grants are checked on each
protected read. Music responses use `private, no-store`.

| Operation | Action | Result |
| --- | --- | --- |
| `create` | `music:upload` | Reserve an immutable submission including its rights declaration, digest and exact catalogue IDs. |
| `upload` | `music:upload` | Append the next part for that owner and delegating principal. |
| `submit` | `music:upload` | Check the file against the declared digest, measured audio properties and selected version. Queue it for review. |
| `review` | `music:review` | Publish or reject one pending file by ID and full SHA-256 digest. Rejection retains private chunks and prevents playback. |
| `withdraw` | `music:upload` | Stop delivery and move the submission to Trash, even if the version was hidden. |
| `list` | Depends on queue | Use `mine` with upload, `review` with review, or `published` with view. |
| `resolve` | `music:view` | Look up the latest published submission per recording or exact version. Duplicate file IDs collapse. |
| `read` | `music:view` or `music:review` | Get one published part. Set `preview: true` for a pending file under independent review. |

## Catalogue and rights

1. Create or reuse a visible `schema:MusicRecording` and a visible `rezics:AssetVersion`.
   On the version, select `rezics:assetKind = audio`, `rezics:assetSubtype = music` and
   `rezics:sourceRecording` pointing at this recording. The [selection](../../semantic/music.ts)
   seeks the exact target's association slot. An About Post or a cue label can help a listener
   find this recording. Neither authorizes a file.
2. Supply the recording ID, version ID, a title of up to 160 characters, a public credit and public
   source provenance of up to 512 characters each. Use trimmed, single-line text. Include origin,
   tools, upstream terms and attribution information that let a reviewer verify the release.
   Select `CC0-1.0` or `CC-BY-4.0` and explicitly confirm the rights with `rightsConfirmed: true`.
   A selected `rezics:licenseName` must match the identifier, and a selected `schema:license`
   must match the corresponding canonical URL in the request contract. Ambiguous claims fail closed.
3. Supply the file size, MIME type and lower-case SHA-256. A selected `schema:encodingFormat`
   must match the MIME type. Play the candidate through the reviewer preview
   and verify both rights evidence and playback before approving this digest. Neither the uploader
   nor its delegating principal can review that submission, including when acting through another
   account. A version has at most one published file. Withdraw it before approving a replacement.
   A revision needs a new submission and review.
4. A version may state tempo, sample rate, channels and loop settings. The frame interval starts
   at `loopStartFrame` and excludes `loopEndFrame`. Specify both or neither. Frames imply `loop`.
   An explicit `once` forbids them. A loop without endpoints repeats the entire file. A change to
   reviewed tempo or loop metadata stops delivery until the selection matches or a replacement
   is approved. Zero duration, sample rate and channel count denote an unverified upload.

## Transfer and recovery

- Accept a file up to 64 MiB. WAV supports mono or stereo, 8–192 kHz, 16/24/32-bit PCM
  or 32-bit IEEE float. MPEG audio uses mono or stereo Layer III. The verifier traverses bounded
  RIFF chunks or every MPEG frame and hashes the entire stream. Independent review covers decoded
  playback and the accuracy of the supplied credits.
- Split into consecutive 384 KiB chunks starting at zero, ending with the exact remainder. Send
  canonical base64. Creation spends one `music_upload` unit and each part spends one `music_part` unit.
  A chunk acknowledgment gives the next index. To resume, list `mine`, match ID
  and digest, and restart at that boundary using the original file. Withdraw a mismatched upload.
  An incomplete upload moves to Trash after seven days. Restoring it reopens the
  same transfer with seven days to finish. The default `music` policy enforces 128 files on the
  hosting account. Reserve one slot and the declared length on creation, settle it to owned bytes
  when verification admits the file for review and release it on rejection, withdrawal or expiry.
  Physical storage remains accounted for. Restoration checks current quota before resuming. Observing
  or warning preserves the same measurements. A delegated principal receives contribution credit.
  Referencing an existing file never charges the player or the catalogue editor.
- The [private object store](../../../docs/content.md#private-file-objects) holds immutable chunks.
  Verification reads eight at a time, outside metadata transactions, and checks each digest before
  inspecting the audio. Protected reads recheck visibility after retrieval. Each successful preview
  or playback part contributes its encoded audio length to admitted download traffic.
- Page through up to 20 entries. Echo `next` in `cursor` while it exists, even on an empty page.
  The cursor is bound to the caller, queue and partition generation for 15 minutes. Restart the
  queue on an invalid or stale cursor. Resolve at most 20 IDs in total. Match entries by identity.
- For each chunk, check the index, length and the **whole-file** digest. Verify the complete bytes
  again before playback or export. Use the public attribution, provenance, license and stable
  identities in exports. Withdrawal closes all audio reads. A restored publication goes back to
  independent review before it can play again. Clearing or expiring Trash retains the audio and
  its evidence. Already delivered copies remain outside server custody. [Account erasure](../erasure-contract.md#video-phase) purges
  owner files and scrubs reviewer links in bounded pages.
