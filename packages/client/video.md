# Video from a trusted host

Use `@rezics/client/video` for [video operations](../../services/kernel/src/content/video/operations.md)
through the Web media host. The [client](src/video.ts) implements the same
[`VideoClient`](../definitions/src/video.ts) for Studio, desktop producers and agent hosts.
Every call uses current server authority. Discovery and a successful upload grant no publication rights.

## Read one submission

The [status script](examples/video-status.ts) checks the expected account, then prints the submission
ID, revision, state, review and part counts as JSON. Configure `REZICS_WEB_ORIGIN`, `REZICS_ACCOUNT_ID`
and `REZICS_ACCESS_TOKEN` in the host environment. Use the Website's bare HTTPS origin, such as
`https://web.example`. Pass the submission ID as the sole argument from the repository root.

```sh
bun packages/client/examples/video-status.ts "$SUBMISSION_ID"
```

For a longer visit, the trusted host supplies an access token provider for one account. It can renew
the bearer between calls. A part transfer keeps its credential through reservation and recovery.

```ts
import { createVideoClient } from '@rezics/client/video';

const client = createVideoClient({ origin: webOrigin, token: getAccessToken });
const account = await client.capabilities({}, { signal });
if (account.accountId !== expectedAccountId) throw new Error('Unexpected account');
const current = await client.read({ id: submissionId }, { signal });
```

Alternatively, pass `{ origin: webOrigin, authorizedFetch }`. This fetch function receives an absolute
URL and a `RequestInit`. Attach the intended account's authorization only at that origin. Send once,
preserving the body, headers, abort signal, omitted cookies, disabled cache and rejected redirects.
Keep credentials, origins and fetch functions outside tool input. Abort outstanding work and replace the
client when the account changes. Keep private evidence and playback locations out of logs.

[Web](../../apps/web/src/video/client.ts) supplies `createBrowserVideoClient(sessionCsrfToken)`.
It uses relative paths, the mounted owner's CSRF token and same-origin cookies. A token change
discards the reply and stops any subsequent transfer request.

## Read and publish video comments

Use the [Kernel client](README.md) for [video comments](../../services/kernel/src/content/thread-reading-contract.md#video-comments).
Select the video work ID and its publication place. Follow `data.next` as `cursor` with the same viewer and sort.
The page returns the opening Posts in `data.threads` and publication advice in `data.entry.actions.createThread`.

```ts
const page = await kernel.subjects({ id: workId }).threads.get({
  query: { place: placeId, kind: 'discussion', comments: '1', sort: 'newest', limit: '20' },
});
```

On explicit submission, send the composed document, agreed licence and any required Realm classification.
Keep the original key when retrying the same publication.

```ts
const created = await kernel.threads.post({
  subjectId: workId, placeId, comment: true, title: null, visibility: 'published', body, licence,
}, { headers: { 'idempotency-key': JSON.stringify(key) } });
```

Use `thread.firstPost.id` for Post reactions. Expand replies with
`kernel.threads({ id: thread.id })['reading-page'].get()` and publish replies through that Thread's
`posts.post` call with the selected `parentId`.

## Offer a Game Gallery package

Keep the video work as `subjectId`. A separate occurrence identifies the exact `schema:VideoGame`
and its selected Gallery statement. A visual novel classification leaves this target unchanged.
Ask for a current estimate before offering storage.

```ts
const occurrence = { subjectId: gameId, statementId };
const offer = await client.eligibility({ subjectId: workId, occurrence }, { signal });
if (!offer.eligible || offer.availableFiles === 0 || offer.availableBytes === 0)
  throw new Error('No display space is available for this placement');
const proposal = { ...draft, subjectId: workId, galleryStorage: occurrence };
const approval = await approveAndRecord(proposal);
const candidate = await client.create(proposal, { signal, idempotencyKey: approval.idempotencyKey });
```

Use the Global Context, cleared embedding and no retained master. Confirm the exact holder and
public display terms before creating or editing the draft. The destination is fixed at `start`.
The smaller of `availableBytes` and `maxFileBytes` bounds the current estimate for one package.
The separate staging allowance covers pending transfers and review. Approval checks the current
placement and capacity again. A full holder leaves the proposal staged until a successful decision,
withdrawal to Trash or the review deadline in `expiresAt`.

An approved contribution stays with the holder if the uploader closes their account. Releasing it
for playback is a separate public action. To retire it, staff first withdraw all open releases,
read the submission again, check for `retire` in `actions`, and confirm
`{ id, revision, subjectId: workId, digest, reason }` with `client.retire`. Keep the returned
`{ id, revision, state: 'retired' }` receipt. Retirement removes the package permanently.

## Submit a prepared batch

Inspect the source locally with the [native producer](../../apps/web/src/video/producer/README.md#headless-batches).
Review the work, rights, retention, selected audio IDs and JPEG poster before transfer. Link the fresh
draft to its Subject. In a Bun host at the repository root, pass the client directly to the producer.
The prepared file must support AVC packet copy with the selected AAC-LC tracks.

```ts
import { inspectNativeVideo, submitVideoBatch } from './apps/web/src/video/producer/native.ts';

const file = Bun.file(sourcePath);
const inspection = await inspectNativeVideo(file);
if (!inspection.videoCopy || !inspection.audio.some(track => track.id === selectedAudioId && track.copy))
  throw new Error('Review the selected AVC and AAC tracks');
const jobs = [{
  draft: { id: current.id, revision: current.revision },
  file,
  poster: Bun.file(posterPath),
  audioIds: [selectedAudioId],
  retainSource: false,
}];
for await (const sealed of submitVideoBatch(client, jobs, signal)) {
  await recordStatus(sealed.id, sealed.revision, sealed.state);
}
```

This example selects one audio track and declines master retention. The producer checks the draft's
retention policy and revision before starting. It waits for confirmed uploads and seals each package.
Follow `read` for asynchronous verification. An interrupted batch requires checking the current
submission before deciding whether to resume or cancel.

For another producer, await `client.upload(id, part, bytes, signal)` for each immutable part.
Keep the exact `ArrayBuffer` unchanged until it settles. Supply the track ID, index, byte count and
lowercase SHA-256 in `part`. Use index zero for audio or video initialization. Segments and sidecars
start at one. Limit outstanding bytes as the [producer queue](../../apps/web/src/video/producer/transfer.ts)
does. Each part is at most 16 MiB. A lost reply can require up to three more reservation attempts
with the same key. A matching confirmation skips the PUT. Keep retries in this client alone. Follow
`inventory.nextCursor` to null when reconciling a larger transfer.

## Authorize and reconcile one change

Show the exact input to the person responsible for the change. Keep the approved payload and a
fresh unquoted `idempotencyKey` together until the outcome is known. The client quotes it on the wire
and generates a UUID if omitted. Direct command methods issue one request. For example, use a
work's current policy revision for a work-wide restriction, including revision zero.

```ts
const scope = { subjectId, context };
const before = await client.policy(scope, { signal });
const change = { ...scope, workRevision: before.workRevision, suspended: true, reason };
const { idempotencyKey } = await approveAndRecord(change);
const result = await client.restrict(change, { signal, idempotencyKey });
```

Use `moderate` for an individual package. Review and publish each require the exact digest and a
separate actor from the uploader. Read the returned publication revisions before withdrawal or
replacement. Check the actual actions on the current submission before each decision.

`VideoClientError` carries `code`, `status`, optional `retryAfter` in seconds and `effectStatus` when
a verified Kernel problem establishes it. Status zero means there was no HTTP reply. Honor the delay.
An applied change requires a current read. For an uncertain outcome, reconcile by ID or repeat the
same approved input and key. Stop on lost authority. A conflicting revision requires fresh review.
