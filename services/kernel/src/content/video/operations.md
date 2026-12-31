# Video operations

Start with a Subject and a Context. A work may have zero or more external and hosted choices.
[Resolve](resolution.ts) combines [disclosed watch statements](../../semantic/video.ts) with current
publications. Use the same decision for Studio, viewers and trusted integrations. Follow the
[video guide](../../../../../docs/capabilities/creation/video.md) to choose the reference.

## Find the current operation

Ask `rezics_operations({"query":"video.","method":"POST"})` and follow `nextOffset` as `offset`.
Inspect one result with `rezics_operation({"operationId":"video.resolve"})`.
These [discovery tools](../../../../../apps/web/public/agents/skills/rezics-api/SKILL.md) read the installed
catalogue. An integration can ask the same Kernel for `GET /v1/openapi.json?view=index` and then
`GET /v1/openapi.json?operationId=video.resolve` with the same credentials. Empty paths mean the
operation is unknown or unavailable to this caller.

Use [the portable video client](../../../../../packages/client/video.md) for Web transport,
including reservations and binary transfers. A direct [Kernel client](../../../../../packages/client/README.md)
can call `client.videos.resolve.post(target)` or send a JSON object to `POST /v1/videos/resolve`.
Keep the host, account, access token and any delegation in trusted configuration.
[Requests and responses](schemas.ts) use the [shared video types](../../../../../packages/definitions/src/video.ts).
Each body is limited to 128 KiB. Responses, including errors, are private and uncached.

Guests can resolve a work and read eligible appearances. For signed-in Studio work, send `{}` to `capabilities` and check the
account, actions and queues. Choose an available queue for `list` and pass a submission ID to `read`
for current actions. These operations require `account:read`. The [authority checks](authority.ts)
also depend on the selected queue, record and current video grants. A visible schema grants no access.

| Purpose | Verbs under `video.` | Authority and readback |
| --- | --- | --- |
| Find citations | `appearances` | Public or reader-admitted work and current published Post. Keep its exact node and pin. |
| Choose a source | `summaries`, `resolve`, `begin` | Check current Subject disclosure. Hosted playback requires `video:view` and an eligible publication. |
| Check display capacity | `eligibility` | `video:upload`. Send the video work ID and the exact Global Gallery occurrence. Read the purpose, remaining allowance and file limits. |
| Prepare or stop a submission | `create`, `edit`, `start`, `reserve`, `inventory`, `seal`, `cancel`, `trash` | `video:upload` and authority over the submission. Reopen by ID to check progress or terminal state. |
| Inspect the frozen package | `preview`, `review` | `video:review` on the exact digest. Verify the decision, reviewer, time and reason. |
| Appeal a rejection | `appeal` | Submit the reason with `video:upload`. A reviewer can decide the appealed revision. |
| Change availability | `publish`, `withdraw` | `video:publish`. Pass `subjectId` and the package ID and revision. Read each affected publication ID, revision, audience, dates and state. |
| Suspend a package | `moderate` | `video:moderate`. Use the work ID and package revision. Suspension withdraws active and scheduled releases. Restoring the package leaves them withdrawn. |
| Retire a Gallery package | `retire` | `video:moderate`. Confirm the work ID, package ID, revision, digest and reason after every open release closes. |
| Restrict a work | `policy`, `restrict` | `video:moderate`. Read the work in its Context. Pass the returned `workRevision`, requested state and reason. This also works with no package. |
| Retrieve a retained original | `master` | `video:master`, ownership and the package digest. The owner receives a short-lived chunk location and count. |

Each `video:*` action above also needs its corresponding individual Global grant, such as
`gate:video_review` for `video:review`. Check the exact operation and applicable authority again
after a role change, including on replay. Retaining a master requires the separate master grant.

## Browse without starting playback

Send up to eight visible targets to `video.summaries` under `video:view`. Items follow request order.
Keep concealed and inactive selections out of this request. A summary gives the selected edition,
duration and any protected poster. Only readers with `account:read` and automatic media enabled
can receive passive images. A poster location is valid for at most fifteen minutes and
cannot read a playlist, seek image, subtitle, master or stream. A null summary with a cursor means
this window had no authorized choice. Continue with `video.resolve` on the same target if needed.
A failed read provides no evidence about availability.

A full `watch` resolution can include the selected cut’s chapters before playback. Summaries,
embeds and bounded clips omit the index. With passive images enabled, `chapterPreview` grants
up to fifteen minutes of access to images at chapter starts only. Resolve the part name with
[`videoPreviewName`](../../../../../packages/definitions/src/video.ts). Opening a chapter or a
transcript still needs a current playback grant.

The transport requires `account:read` for every media admission, including posters, reviewer previews
and master recovery. Keep the matching video action, any current publication, Subject and Context
authority in effect throughout the visit. Preview and master locations bind the current submission
revision. Request a fresh location after a change, including suspension and restoration.
Copy neither the media handle nor credentials between hosts.

## Play a cited interval

Send the same target to `resolve` and `begin`. For example, a gallery cites seven seconds of one cut.

```json
{
  "context": "00000000-0000-8000-8000-000000000000",
  "reference": {
    "subjectId": "01960000-0000-7000-8000-000000000001",
    "timelineId": "01960000-0000-7000-8000-000000000002",
    "startMs": 42000,
    "endMs": 49000
  },
  "occurrence": {
    "subjectId": "01960000-0000-7000-8000-000000000003",
    "statementId": "01960000-0000-7000-8000-000000000004"
  },
  "use": "embed"
}
```

Use real IDs from the selected work and host. The end is exclusive. For an untimed editorial choice
send just the work ID inside `reference`. A package pin additionally names `packageRevisionId`.
Use `watch` for a standalone work. A current Post uses an exclusive post locator with threadId, postId, revisionId and the video
nodeId in place of a gallery occurrence. An independent citation names the work and optional cut. Include the
current `realmId` when applicable.

Stop on `blocked: true`. A failed read needs a retry. A successful empty hosted result can
coexist with independently disclosed external choices. Read both fields.

- The first `resolve` page includes up to 32 public destinations in `watch` with statement ID,
  HTTPS URL and the admitted optional edition, status, language and timeline evidence. The
  optional `spoilerLevel` is 0 by default. Pass the reader's chosen ceiling of 0, 1 or 2.
  Check a destination again on activation. Ask before loading a provider or opening a link.
  Use [the player resolver](../../../../../apps/web/src/video/resolve.ts) for supported actions.
- Each page can supply up to 12 eligible publications in `sources`. Choose one and add its
  `publicationId` and `revision` to the original target for `begin`. Omit `cursor` and
  `spoilerLevel`. Use the returned same-origin manifest and sidecars in the authorized host.
  Resolve again on expiry or a changed selection.
- Set `reference.sourceId` to a watch statement ID or a publication ID to require that source.
  A cut, package and source constrain each other. An unavailable pin stays unavailable. An
  external time can exceed the six-hour hosted limit. Only seekable destinations with matching
  timeline evidence can satisfy a timed reference. The player warns about approximate starts.

Keep handles, watch positions and private evidence out of citations and logs.

## Produce and release

1. Obtain consent for the file, rights evidence, retention and target. Keep the submission ID returned
   by `create`. It also identifies the package revision. Link the admitted Subject with `edit` if needed.
   Use the current `revision` for competing changes. Omit `timelineId` for a new cut, including on
   `edit`. Send the current ID to preserve the cut. A different existing ID must belong to a cut
   published on this work or a disclosed, unambiguous external edition of it. The first release
   fixes the verified duration on the work. Review and publication reject a conflicting duration.
2. Send the track plan to `start`. Include one private master track exactly when `rights.retainMaster`
   is true. The retention choice is fixed for the transfer. Observe `expiresAt`. Reserve 1–32 parts
   at a time with exact track, index, byte count and SHA-256. Index 0 is a media init object.
   Segments, captions, images and retained chunks start at 1. Match each returned slot to its part
   and skip confirmed parts.
3. Call `videoClient.upload` with each exact part. It handles reservation, PUT and reconciliation.
   The [browser adapter](../../../../../apps/web/src/video/client.ts) includes the current session
   and CSRF token. A trusted host can use an access token bound to its HTTPS Website origin.
   After an uncertain PUT, consult the slot again or page through `inventory` before resending.
4. Send `seal` with each track's count excluding init. Follow `read` through verification, including
   confirmed and verified part counts and any failure. Cancellation cannot recall in-flight bytes.
   Use `cancel` for an unfinished transfer or `trash` for a personally owned package after all releases close.
   Both return the ID, revision and `trashed` acknowledgement. Remove the draft from private views.
   Restore through account Trash. Recovery renews the draft or transfer deadline and resumes an
   interrupted verification at its checkpoint. It never publishes a release.
5. The uploader cannot review or publish their own submission. Review the exact digest, rights
   and tracks before deciding. Confirm the chosen publication scope,
   schedule and featured status before release. A replacement includes the prior publication's
   `id` and `revision` in `replace`. A future switch shortens the current release at the switch time.
   Read both affected submissions again. Withdraw only active or scheduled releases with their
   current publication revision and a reason. An expired release keeps its original end and state.
   Restoring an eligible release requires a fresh publish. For a work-wide moderation decision,
   include `workRevision` even when it is zero.

Follow `nextCursor` as `cursor` with the same viewer and selection until null, even after an empty
page. The first omitted submission or source can be the thirteenth. The first omitted reserved part
can be number 129. Never infer completion from one page or from a local upload count.

## Reconcile a write

Send a fresh quoted `Idempotency-Key` for each change, including `reserve`. Keep the exact input
and key together until the outcome is known. The Web client's option takes the unquoted value.
`start` spends one `video_upload` unit. Reservations and transport confirmations each spend one
`video_part` unit. Other changes spend one write unit. Honor `Retry-After` on rate or availability errors.

Use the [Kernel problem contract](../../../docs/http.md#http-contract). On a lost response or
unknown effect, reconcile by ID or repeat the same input and key. On an applied effect with failed
readback, reread current state. A conflict or failed precondition needs another read and review.
Stop on denied authority. Restart a stale cursor from the first page.

## Choose display custody

A Gallery citation has two independent identities. `subjectId` names the video work for playback,
cuts and publications. The optional `galleryStorage: { subjectId, statementId }` on a draft names
one display holder and its exact statement. Leaving it out keeps the upload in ordinary Studio
storage, including a studio's trailer that already appears in several galleries.

Call `video.eligibility({ subjectId, occurrence })` before offering this destination. A false result
discloses no holder details. An eligible result gives the holder's total `limitBytes`, the normalized
purpose, `availableFiles`, `availableBytes` and `maxFileBytes`. The available amount respects both
the shared balance and the selected purpose, including reservations. A package must also fit the
single-file ceiling. A read reserves no bytes.

| Stage | Capacity and authority |
| --- | --- |
| Select | An independently readable `rezics:VideoWork` must be the exact target of a public, selected Global `rezics:galleryVideo` on a `schema:VideoGame` work. Trailer, teaser and promo share the trailer limit. Gameplay, demo and showcase share the gameplay limit. The cleared package must allow embedding and exclude master tracks. |
| Transfer | Choose the placement before `start`. Starting freezes the choice and, for a Gallery proposal, the work and occurrence. Each reserved part counts once against the uploader's separate `gallery_pending` allowance. This staging area grants no contribution credit. |
| Review | Verification converts reservations to staged bytes and opens a seven-day review window shown in `expiresAt`. Rejection and appeal retain the original deadline. Expiry moves the proposal to Trash. Restoring a ready proposal opens a new seven-day window with its prior decision intact. Active bytes and slots are released in Trash. A separate ceiling on retained physical bytes limits new reservations. |
| Accept | An independent reviewer approves one verified digest. The same transaction moves the measured package from staging to the holder's `video` usage, accounts for the contributor and cancels the expiry job. A full allowance rejects the decision with `content_too_large` and leaves the proposal staged. |
| Publish | A publisher checks the exact placement again. Only a public Global release without a Realm is allowed. Other gallery statements, standalone watches and later releases create no new storage charges. |
| Retire | A contributor cannot move an approved Gallery package to personal Trash. Staff withdraw active and scheduled releases, read the latest revision and call `retire` with a reason. It returns the ID, revision and `retired` state, releases the display balance and queues physical cleanup. |

Selection, transfer start, seal, approval and publication check current disclosure for both the
caller and a public viewer. [Gallery admission](gallery.ts) locks just the named work and holder
before checking the exact [semantic placement](../../semantic/video.ts) again. Per-part transfers
do not scan the Gallery. Losing or hiding this placement blocks fresh approval and publication.
Playback through the removed occurrence fails its own selection check. A separately valid citation
or standalone publication can continue. No background search chooses another payer. The original
holder remains charged until staff explicitly retire the package. Authorized staff can find the
package by its resource ID under the holder's `video` usage even if the placement has disappeared.

## Capacity and recovery

For ordinary submissions each reserved part counts once on the owner's account. Confirmation measures physical
bytes. Reaching ready converts the reservation to owned bytes. Generated playlists contribute only
to physical storage. Publications, references and repeated playback leave the package charge unchanged.
A delegated creator receives contribution credit. Review and publication require an account and a
principal independent of both the owner and that creator. A warning or observation policy keeps these
measurements without blocking a reservation. Pending-work limits and package bounds remain active.
Playback admission counts the full encoded size of each authorized playlist or part, including preview,
poster and private master access. This estimates authorized traffic. Subsequent edge checks, ranges,
cache hits or an interrupted response can change the number of bytes actually transferred.

| Operation | Bounds and continuation |
| --- | --- |
| Draft and transfer | At most eight pending submissions per owner. Drafts expire after seven days. Starting production opens a one-day transfer window. Each submission has at most 64 tracks, six hours, 32,768 parts and 64 GiB. Each part is at most 16 MiB. The default `video` policy enforces 512 GiB of owned plus reserved bytes per account. |
| Inventory | Seek at most 129 rows after the saved part index and track. Return 128 and a cursor when more remain. |
| Studio | The owner's queue uses their account home. Staff reads require complete placement coverage. Seek 13 rows and check 12. Each package has at most 64 historical publications. The upper bound on one page is 768 releases. |
| Source selection | Seek the current featured release once per audience on the first page. Add up to 13 ordinary releases by descending ID. Check at most 12 across both groups. Read and close against current work authority. Summaries admit eight distinct target positions per call, processed two at a time. |
| Scheduled work | The maintenance workflow `content.video.process` runs every minute for up to 32 pages of eight due jobs. Each worker admits one pair at a time during the first 45 seconds of the scheduled minute. An admitted pair may finish later. A busy worker skips overlapping runs. |
| Closed partitions | When the entire due prefix is blocked, each step checks up to 128 homes with an indexed seek for eight jobs per home and selects at most eight. The first window rotates each scheduled minute. |
| Inspection | Read up to 24 parts per step, three in flight. [Verification](verification/README.md) inspects bounded conditional ranges, records timing and checkpoints the inventory digest. One playlist step reads at most one track of up to 32,768 durations or builds the master. |
| Terminal account erasure or Gallery retirement | Purge up to 16 objects at a time. A later sweep checks for late writes before closing storage custody. Retire up to 256 part records and 128 decision records per step. |

Queue and release readers close the original twelve keys after disclosure, retaining the original
continuation even if the page changes. An unserved custody home returns a retryable failure. A closed
hosted viewing grant still permits independently disclosed external choices.

The work home owns publication, restrictions and cut duration. The original upload route stores
submission, inventory and private decisions. The current ledger binding determines who pays.
Where these records interact, establish current co-location under the topology lock.
Stop on uncertainty. A release change
increments the work-side counter for each affected package. Studio combines that counter with the
custody revision. A work hold has its own revision even if the last package has been erased.

A [job](worker.ts) holds a ten-minute lease. Storage I/O takes place outside the database transaction.
A retry uses the last committed cursor. Verification rechecks ownership and the lease at commit.
Invalid structure or changed bytes move the submission to failed. Repeated storage failure while
verifying can also fail it. Failed submissions expire after seven days. Expiry, cancellation and
moving to Trash immediately stop reads, pause the job and release logical quota. Physical bytes
remain accounted for. Restoration checks current quotas before resuming the transfer or verification.
Clearing or expiring the Trash item keeps the objects, draft and evidence. Erasing the uploader
detaches an approved Gallery contribution and removes its private evidence and credit. The reviewed
package, release restrictions, display charge and work identity remain. For private and pending
submissions, terminal erasure closes custody. Storage cleanup requires an erased, detached submission
and either a terminal account obligation or an explicit Gallery retirement. It retries with backoff
up to an hour and checks from the start
after the writer window. Never mark a storage purge complete on a listing error. Follow the
[storage contract](../../../docs/content.md#video-object-storage) for private bucket configuration.

## Media transport

Only the media host needs `video.upload_admission`, `video.confirm` and `video.playback_admission`
at `upload-admission`, `confirm` and `playback-admission`. The first two use upload authority.
Confirmation requires its own quoted key and checks storage. Playback admission requires a signed-in
`account:read` caller and rechecks the exact viewing, review or master authority for every resource.
The Website uses its request's host-provided country for restricted offers and passes it to Kernel
as the internal `x-rezics-video-country` selection hint. It ignores any viewer-supplied value. Missing
or unknown countries omit restricted offers, including poster summaries. A new country needs a new
source traversal. The hint grants no access to storage. The Worker checks the actual country against
the current territory list again before every object or cache read. Never expose private storage
keys to a player or substitute these endpoints for a user action.
