# Website media transport

Reserve and upload through the website. A reservation identifier allows the uploader to check its state
under the current credential. Only the owning service can authorize a claim or download.
See [authentication](auth.md#session-and-credential-boundaries) and [reply image recovery](discussions.md#reply-image).

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Select the store

A complete local media origin/token pair selects the native loopback store even if a `MEDIA` binding is also supplied; production uses the configured `MEDIA`/R2 binding when the local pair is absent.

Local media transport uses Worker-compatible manual redirects; 3xx responses retain the existing non-success error path and never forward the transport credential to another destination.

Media bytes use the `MEDIA` R2 binding for the `rezics-media` bucket. Development simulates this bucket locally.
`POST /media` reserves a website upload; `GET /media/<id>` reads its state; `PUT /media/<id>` transports the bytes; `GET` and `HEAD /media/<id>/<variant>` ask content for permission on every request.

## Deliver an interactive Post

Send JSON POSTs to `/media/interactive/<operation>` for the [public operation set](../../../packages/operations/src/interactive-post.ts).
Cookie-backed requests require the exact site origin and `X-CSRF-Token`. Changes also require a
quoted `Idempotency-Key`. Each operation costs one credential prelude and one Kernel call. The
append limit accommodates one 1 MiB chunk as base64. Private admission has no Web proxy route.

Reviewers POST `{approvalId, expectedVersion}` to `/media/interactive/cover` for one exact private WebP.
After one Kernel decision, Web reads at most one derivative of up to 16 MiB and verifies its length and
SHA-256. It returns the bytes with the ordinary media sandbox and private no-store policy. Missing,
stale or refused reviews cannot fetch the original or recover an object locator from the browser route.

An explicit `launch` uses the current Website session and exact read, author or review target.
The two [read limits](public-pages.md#read-rate-limits-gethead) apply to a separate per-account launch key.
An allowed request spends one Kernel admission, creates one 30-second ticket in the existing session namespace
and returns only the ticket and destination. Post the ticket as the sole form field to the
[isolated renderer](../interactive-renderer/README.md) in a fresh sandboxed frame. Never retry a
ticket or include it in a URL. A fresh ticket is required after any failure.

The isolated Worker limits framed launches to 100 per client IP per ten seconds at the serving
location. Its service binding consumes the ticket atomically and reads the issuing session again.
A second Kernel decision must still approve the identical package and digest. Only then does Web
read at most one private R2 object of up to 16 MiB. An exact provider SHA-256 permits streaming.
Without one, Web buffers that bounded object and verifies every byte before delivery. A storage or
authorization failure leaves the text in place. No ticket or output enters the page or object cache.
See the [transport cases](../tests/interactive-transport.test.ts).

## Transport an immutable video package

[Video operations](../src/video/transport/kernel.ts) use JSON POSTs to `/media/video/api/<operation>`.
The Worker forwards only the public operations, the current credential and a quoted
`Idempotency-Key` for changes. Send `X-CSRF-Token` for all cookie-backed POSTs and PUTs.
A guest can request a resolution. Access to each hosted object is decided separately.

Upload each finalized part once to the exact `/media/video/upload/<packageRevisionId>/<name>`
returned by reservation. Send its declared content type and the complete body. The Worker admits
one exact slot, bounds the stream to the reserved size and asks [R2](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
to check SHA-256 during a create-only write. On a lost response, retry the same reservation.
An existing object must match the size and measured checksum. Without a measured checksum the
Worker hashes the pinned object. A failed confirmation leaves custody with
[Content](../../../services/kernel/docs/content.md#video-object-storage) for reconciliation or cleanup.
The uploader can never write a playlist.

Every `GET` and `HEAD` under `/media/video/play/<handle>/<name>` requires a fresh Kernel decision.
The Worker checks country restrictions against trusted request metadata before evaluating validators,
ranges or the [named byte cache](https://developers.cloudflare.com/workers/runtime-apis/cache/).
This covers playlist-relative resources, posters, captions, seek previews and reviewer reads.
Only the separately admitted master handle can retrieve original chunks. Those chunks bypass
the cache. Public page caching never handles this route. The viewer receives a private, no-store
response. Withdrawing a release stops the next request, including on a warm cache.

### Video transport cost

- Each public operation costs one credential prelude and one Kernel request with up to 128 KiB of input.
- Each PUT adds at most two Kernel requests, one conditional object write and, on collision, one HEAD
  and at most one pinned read. Confirmation separately checks storage metadata. Each part is at most
  16 MiB. The Worker stops feeding bytes after five minutes. Neither transport loads the complete work.
- Each playback request adds one Kernel decision, including a 304 or a denied request. HEAD uses one
  storage metadata read. GET uses at most one conditional object read, with one range for a seek.
  A named cache hit saves that storage read. Only complete objects up to 4 MiB are duplicated into
  this cache, for up to five minutes. Its key uses the package, object and verified version.
- [Transport cases](../tests/video-transport.test.ts) cover lost upload responses, withdrawal,
  country restrictions and conditional reads. Throughput at audience scale requires separate measurement.

## Reserve and upload a post image

Use [the reservation route](../src/media/reservation.ts) to `POST /media` with at most 4 KiB of JSON.
For `post-image` include `purpose`, `mediaType`, `byteCount`, optional `sha256` and one target.

- Use `containerId` for an existing thread.
- For a future thread use `newThread` with `placeId`, `idempotencyKey` and optionally `subjectId`.
  If a 409 discloses a container, or this attempt already knows its current container, reserve against
  that exact container. Without a known ID keep recovery unavailable. Never manufacture the identifier.

The 201 response includes `Location: /media/<id>` and
`{ media: { id, state, mediaType, byteCount, sha256, containerId } }`.
Upload to that site address with `PUT /media/<id>`, giving the reserved `Content-Type` and exact `Content-Length`.
Read `GET /media/<id>` until the state is `available` or `rejected`; it returns the same metadata shape to the uploader
only. A `401` means the session has ended. Reservation responses use `Cache-Control: private, no-store`.
This transport is for website uploads; imported covers use content's own server-side fetch command.

## Resume a known reservation

The [upload client](../src/threads/upload.ts) retains a known reservation ID in `UploadRefusal.mediaId`.
Keep the original target and `File` locally. An uncertain reservation with no ID requires the exact
original command and key. An abort remains an abort.

For a known ID, `resumeReplyImageUpload` reads the original `/media/<id>` first. Validate the type,
byte count and any expected container. Send the original bytes only if the current state is `reserved`.
An accepted upload needs no further PUT. Count the first resumed observation toward 32 reads in 60 seconds,
with delays doubling from 250 ms to 2 seconds. Only `available` supplies `{src, width, height}` from the
same media ID and original file dimensions.

Rejected, missing, expired and unavailable reservations remain distinct failures. Retain the known ID.
Native uploader and container checks still govern reads and claims. See [composer recovery](../src/threads/writing-recovery.md#authoring-departure-and-caller-lifetime)
for attachment lifetime and [upload cases](../tests/thread-upload.test.ts) for retry behavior.

## Credential resolution (media prelude)

- **Touches:** Explicit Authorization bypasses D; otherwise valid configured cookie → D `credential` → media handler
- **Bound:** ≤1 D per request, including malformed media paths; O(t) record/token bytes; no extra K/R; fresh access
  token means 0 A; add the refresh row when due
- **Growth check:** `tests/request-cost.test.ts`: `credential resolution stays within its bound as s grows`

## Reserve (`POST /media`)

- **Touches:** Credential prelude → K reserve on the named container
- **Bound:** ≤1 D by unguessable session id, exactly 1 K for a valid reservation; 0 R; body bounded at 4 KiB; constant
  in N media objects and U × t uploads over time, no lists or scans; add credential A; kernel work follows content's
  reserve bound
- **Growth check:** `tests/media-reserve.test.ts`:
  `a signed-in uploader reserves through the site and uploads to the address it returns` records the reserve call;
  shared performance harness growth check pending

## Reservation state (`GET /media/<id>`)

- **Touches:** Credential prelude → K read of the named reservation
- **Bound:** ≤1 D by unguessable session id, exactly 1 K; 0 R; constant in N media objects and U × t uploads over time,
  no lists or scans; add credential A; kernel work follows content's read bound
- **Growth check:** `tests/media-reserve.test.ts`: `reservations are read through the site by their uploader only`
  records every read call; shared performance harness growth check pending

## Upload (`PUT /media/<id>`)

- **Touches:** Credential → K reservation read/permission → count/hash → R `put` → K `:complete`;
  failed transfer → R `delete`; unknown completion retains bytes
- **Bound:** ≤2 K, ≤1 put + ≤1 cleanup delete; add credential D/A; constant buffering per stage, independent of M; O(M)
  bytes streamed and hashed once, bounded by reserved byteCount
- **Growth check:** `tests/upload-memory.test.ts`:
  `an upload holds a bounded number of bytes ahead of storage as the file grows` bounds read-ahead at 1 MiB for 1, 8 and
  64 MiB uploads

## Download (`GET`/`HEAD /media/<id>/<variant>`)

- **Touches:** Credential prelude → K `:authorizeDownload` every request, including conditional → R `head` → R `get` for
  GET only → stream body directly
- **Bound:** ≤1 K; ≤1 head + ≤1 get; add credential D/A; 304/denial uses 0 R, HEAD/416 uses no get; constant media
  buffering, ≤M bytes streamed (0 for HEAD/304), no arrayBuffer/blob read
- **Growth check:** `tests/media.test.ts`:
  `a download asks the kernel on every request and serves ranges, validators and the decided cache policy` asserts one
  decision for 304 and zero for invalid variant; `tests/request-cost.test.ts`:
  `download stays within its bound as s grows` for R
