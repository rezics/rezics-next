# Configure reports, imports and media

An indexed Subject does not require media storage. Add each external dependency only when its workflow needs
it. [Content](../src/content/README.md) owns documents, publication and serving decisions.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Content work configuration

The HTTP service reads `CONTENT_TURNSTILE_SECRET` and `CONTENT_TURNSTILE_HOSTNAME` to verify anonymous report proofs
with Cloudflare Siteverify. Set both together; partial or malformed configuration fails startup without echoing the
secret. If both are absent, public reads and authenticated reports continue, while anonymous reports fail closed with
the same not-found response used for ineligible targets. `CONTENT_SOURCE_HOSTS` is an optional comma-separated list
of exact lowercase DNS hosts for URL-import requests. The API uses its existing `KERNEL_SESSION_KEYS` ring for content
cursors. Video confirmation also needs [object metadata](#video-object-storage) from the configured backend.
Content storage is optional and selects exactly one
complete backend: the strict production R2 group below, or the explicit development-only local root. The local root
is accepted only with `NODE_ENV=development`, must be the repository's `.temp/local-stack/content-media`, and is
limited to the same 20 MiB per image as R2. The local image adapter validates canonical
`m/<media UUID>/<original or normalized variant>` keys, writes by atomic replacement, and confines prefix deletion
to one media UUID. It never serves files directly; downloads still use native Media authorization and disclosure.
R2 and local storage cannot be configured together.

Manage [accepted answers](../src/content/reviews-contract.md#accepted-answers) separately in Global and each Realm.
For publication assessment, supply the HTTPS
`CONTENT_MODERATION_CLASSIFIER_URL`, `CONTENT_MODERATION_CLASSIFIER_TOKEN` and
`CONTENT_MODERATION_CLASSIFIER_MODEL` together. The
[classifier](../src/content/publication-assessment.ts) limits the assessment to 4,000 characters,
a 1,024-byte response and a five-second call. A Benchmark registry does not configure this classifier.

## Storage and sources

The content registration in `src/content/register.ts` uses the shared kernel worker and its
queues, database pool, enqueue client and shutdown. It does not start a separate process or relay.
Content owns the storage and sources groups; [Access](access.md#current-consent) owns the Auth consent group. Registration installs
the same workflows, queues, schedules and effects with or without them. An absent storage port or consent reader fails closed with
`dependency_unavailable` on every call, and an absent sources group leaves the source allowlist empty.
A partial group fails startup and names its first missing or invalid variable. Errors and logs name the
variable, never a value. Startup logs one line for each absent group.

| Variable                       | Value                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONTENT_R2_ENDPOINT`          | HTTPS account S3 origin, `https://<32-hex-account-id>.r2.cloudflarestorage.com` (optional `eu` or `fedramp` jurisdiction). No path, credentials, query or fragment. |
| `CONTENT_R2_BUCKET`            | Media bucket name, 3–63 lowercase letters, digits and hyphens.                                                                                                      |
| `CONTENT_R2_ACCESS_KEY_ID`     | Private host key for the operations of this process.                                                                                            |
| `CONTENT_R2_SECRET_ACCESS_KEY` | Corresponding private secret.                                                                                                                                       |
| `CONTENT_LOCAL_MEDIA_ROOT`     | Development only: exact repository path `.temp/local-stack/content-media`, with `NODE_ENV=development`; mutually exclusive with all R2 settings.                    |
| `CONTENT_SOURCE_HOSTS`         | Comma-separated exact lowercase DNS source hosts, at most 100, for trusted HTTPS source imports. No schemes, ports, wildcard suffixes, IP literals or whitespace.   |

The documented local stack selects a confined file-backed `MediaStorage` at `.temp/local-stack/content-media`
and adds only the selected Bangumi media host `lain.bgm.tv`; production continues to require the complete validated
R2 group.

## Private file objects

Music, private saves and Drive use the [same adapter](../src/content/files/object-store.ts).
Configure matching private storage on the API and maintenance worker. Give the API read and
conditional create access under `f/`. Give the worker delete access under that prefix. Keep this
prefix private and exclude it from blanket age-based deletion. A key contains only a server-generated
identifier. Access checks use current domain metadata on every read. The API validates byte length
and SHA-256 before disclosure. Download counters measure admitted payload bytes before HTTP delivery.

Each part is at most 1 MiB. A staging row commits before the provider write. A successful metadata
command claims the row. A lost request leaves a ten-minute window before collection. Metadata removal
queues collection in the same transaction. The [maintenance worker](../src/content/files/object-worker.ts)
runs every minute. It processes up to 32 pages of 64 objects, eight concurrent deletes, with two-minute
retry leases. An unavailable provider keeps the obligation and account proof pending. The same schedule
rotates through partition windows for incomplete transfers older than seven days. An active, unfinished
save transfer can expire in steps of up to 64 parts. Trashed saves and completed snapshots are excluded.
An unfinished music upload moves to Trash in a single transaction. All its claimed chunks remain held.
A restored upload resumes from the same checkpoint with a new seven-day window.

## Video object storage

See [video operations](../src/content/video/operations.md) for exact actions, grants and playback
authority. The [worker](../src/content/video/worker.ts) advances verification and retirement.
[Capacity and recovery](../src/content/video/operations.md#capacity-and-recovery) covers its
leases, page limits and retry behavior.

The [video port](../src/content/video/storage/index.ts) uses the same private bucket or development
root as images. Its keys always start with `v/<packageRevisionId>/`. Content owns that revision
for its entire lifetime. A new encode receives a new revision and never reuses a retired key.
Configure the four R2 variables in both the API and the job worker. Give the API read access for video metadata checks alongside its private file permissions. The job worker also needs list, range read, write and delete.
Both must address the same private bucket as the Website's environment-specific MEDIA binding.
Keep S3 credentials off the Website. Keep staging separate from production.

Only the [same-origin Worker](../../../apps/web/docs/media.md#transport-an-immutable-video-package)
admits browser parts. On confirmation, the API checks storage metadata against the reservation.
The Worker supplies the same SHA-256 as a write condition and as metadata for S3 HEAD.
ETags select exact versions for reads. They do not attest to the content digest.

The host uses [R2's S3 interface](https://developers.cloudflare.com/r2/api/s3/api/) for exact
conditional ranges, inventory and create-only server playlists. Each verification read is pinned
to an ETag. A whole-object response to a range request, a different span, an unexpected encoding or
a mismatched byte count fails the read. An API metadata check inherits the request deadline. The port caps each object and range at 16 MiB.
Local development publishes a checked file by an exclusive hard link after streaming its bytes.
The loopback route requires the development media token. Browser access still uses the Worker.

### Video storage cost

A point HEAD, conditional read or new playlist write costs one storage request. Replaying a
playlist write can add a HEAD and one pinned read. Inventory and purge consume one page of at
most 256 keys, default 64. S3 limits listing bodies to 2 MiB. A purge validates the whole page
before deleting its keys individually. Local traversal inspects at most 16 blocks of 256 sequence
numbers per step and resumes even after an empty block. A purge also collects interrupted local
writes. See [storage cases](../test/content/video-storage.test.ts).

Persist the returned cursor only after the step succeeds. Only a null cursor ends the walk.
After writers expire and retention and active references permit erasure, sweep the exact revision
and confirm emptiness from the beginning. A writer finishing after cancellation cannot authorize
publication. A failed provider operation leaves the last committed cursor available for retry.
Physical cache expiry and backup retention remain separate from request-time withdrawal.

## Queues and retention

Image processing uses the partitioned `media` queue. Object purges and author erasure use the
independently bounded governance queue. URL imports use the import queue. Content contributes its
shared effects through the kernel registration. The enqueue-only operation client reads committed
operation identities and native DBOS status without starting a runtime. Before the author erasure
progress event, it reads only the matching committed counters for an authorized request.

Image storage operations have a 30-second request deadline and a 20-MiB byte limit. Collection uses the
persistent `content.collection.hourly` DBOS schedule in UTC. The
[collection workflow](../src/content/work.ts) advances hosted publication retention and selects due
routes and media partitions in pages. The earlier execution path visits all 4,096 partitions when
replaying a workflow without the `content.collect.due-routes` patch. Each sweep runs up to eight
partition workflows at once. Media batches and deleted-post pages each cover at most 100 items.
Collection jobs obtain authoritative command time; the schedule timestamp cannot change the
24-hour retention cutoff. The shared worker owns draining work and closing resources on shutdown.

`CONTENT_TEST_COLLECTION_PARTITIONS` optionally restricts collection to a comma-separated list of distinct
partition numbers from 0 through 4095 for worker fixtures. Leave it unset in deployment so collection can visit
all partitions.

## Fixed publications

Books, Posts and fixed editions retain their shared exact-selection, current-use, retention and reclamation rules.
Content owns Book candidate storage and exact publication selection; current source and container eligibility still
flows through native Content and Access reads. Activation captures the fixed 4,096-home authority vector before
fresh observations, records only proved dependency homes and locks those homes in order on the catalogue client for
the final descriptor/root/publication CAS, receipt and event. The vector bounds topology work, not Book size; it adds
no common Book table, universal lock, global sweeper or reclamation path. The focused fixture revokes exact consent
after sealing and proves that currentness can resume against the same candidate while the previous publication stays selected.

See the [Access authority epochs](../src/access/publishing-contract.md#fixed-home-book-publication-authority)
and [hosted chapter selection](../src/content/hosted-reading.md#reading).
