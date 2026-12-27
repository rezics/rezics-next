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
cursors and does not need media storage credentials. Content worker storage is optional and selects exactly one
complete backend: the strict production R2 group below, or the explicit development-only local root. The local root
is accepted only with `NODE_ENV=development`, must be the repository's `.temp/local-stack/content-media`, and is
limited to the same 20 MiB per object as R2. The local adapter validates canonical
`m/<media UUID>/<original or normalized variant>` keys, writes by atomic replacement, and confines prefix deletion
to one media UUID. It never serves files directly; downloads still use native Media authorization and disclosure.
R2 and local storage cannot be configured together.

The [HTTP configuration](../src/content/config.ts) accepts a routed place UUID in
`CONTENT_ACCEPTED_ANSWER_PLACE_ID`. For publication assessment, supply the HTTPS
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
| `CONTENT_R2_ACCESS_KEY_ID`     | Private host-side R2 access key with media read/write/delete permission.                                                                                            |
| `CONTENT_R2_SECRET_ACCESS_KEY` | Corresponding private secret.                                                                                                                                       |
| `CONTENT_LOCAL_MEDIA_ROOT`     | Development only: exact repository path `.temp/local-stack/content-media`, with `NODE_ENV=development`; mutually exclusive with all R2 settings.                    |
| `CONTENT_SOURCE_HOSTS`         | Comma-separated exact lowercase DNS source hosts, at most 100, for trusted HTTPS source imports. No schemes, ports, wildcard suffixes, IP literals or whitespace.   |

The documented local stack selects a confined file-backed `MediaStorage` at `.temp/local-stack/content-media`
and adds only the selected Bangumi media host `lain.bgm.tv`; production continues to require the complete validated
R2 group.

## Queues and retention

Image processing uses the partitioned `media` queue. Object purges and author erasure use the
independently bounded governance queue. URL imports use the import queue. Content contributes its
shared effects through the kernel registration. The enqueue-only operation client reads committed
operation identities and native DBOS status without starting a runtime. Before the author erasure
progress event, it reads only the matching committed counters for an authorized request.

Storage operations have a 30-second request deadline and a 20-MiB byte limit. Collection uses the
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
