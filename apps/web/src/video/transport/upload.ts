import type { DigestStream } from '@cloudflare/workers-types';
import { dependencyUnavailable, MediaProblem, problem } from '../../media/kernel.ts';
import { checkAdmission, validEtag, videoDecision, type Slot } from './kernel.ts';
import { hex, type VideoStore } from './storage.ts';

const invalid = (status = 400) => problem(status, 'invalid_request', 'Invalid Request');
const conflict = () => problem(409, 'invalid_request', 'Video Object Conflict');

// A precondition failure can arrive before R2 consumes the body. Release both sides of the
// fixed-length stream even if a write is backpressured and the store has no reader left.
async function create(request: Request, store: VideoStore, slot: Slot) {
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) !== slot.byteCount))
    throw invalid(Number(length) > slot.byteCount ? 413 : 400);
  if (!request.body || request.headers.has('content-encoding') || request.headers.has('content-range')) throw invalid();
  if (request.headers.get('content-type')?.trim().toLowerCase() !== slot.mediaType) throw invalid(415);
  request.signal.throwIfAborted();
  const fixed = new FixedLengthStream(slot.byteCount);
  const stop = new AbortController();
  // Cleanup waits for admitted writers to drain. A stalled sender cannot keep an old slot alive indefinitely.
  const signal = AbortSignal.any([request.signal, stop.signal, AbortSignal.timeout(5 * 60_000)]);
  let size = 0;
  const pump = request.body
    .pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          size += chunk.byteLength;
          if (size > slot.byteCount) throw invalid(413);
          controller.enqueue(chunk);
        },
        flush() {
          if (size !== slot.byteCount) throw invalid();
        },
      }),
    )
    .pipeTo(fixed.writable, { signal });
  const pumping = pump.then(
    () => null,
    (error: unknown) => error,
  );
  const release = async () => {
    stop.abort();
    if (!fixed.readable.locked) await fixed.readable.cancel().catch(() => {});
    return pumping;
  };
  try {
    const created = await store.create(slot, fixed.readable);
    const failure = created ? await pumping : await release();
    request.signal.throwIfAborted();
    // The provider can cancel its reader before delivering the precondition result.
    if (failure instanceof MediaProblem || (created && failure !== null)) throw failure;
    return created;
  } catch (error) {
    const failure = await release();
    if (failure instanceof MediaProblem) throw failure;
    if (error instanceof MediaProblem) throw error;
    if (error instanceof Error && /checksum you specified did not match/i.test(error.message)) throw invalid();
    throw dependencyUnavailable();
  }
}

async function verifyExisting(store: VideoStore, slot: Slot, signal: AbortSignal) {
  const existing = await store.head(slot.key);
  if (!existing) throw dependencyUnavailable();
  if (existing.byteCount !== slot.byteCount || !validEtag(existing.etag)) throw conflict();
  if (existing.sha256 !== undefined) {
    if (existing.sha256 !== slot.sha256) throw conflict();
    return existing;
  }

  // An ETag alone cannot prove a lost upload succeeded. Hash this one pinned object if the
  // provider has no measured checksum. Never trust caller metadata or delete a concurrent winner.
  const body = await store.get({ key: slot.key, byteCount: slot.byteCount, etag: existing.etag });
  const digest = new (crypto as Crypto & { DigestStream: typeof DigestStream }).DigestStream('SHA-256');
  let size = 0;
  const checked = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > slot.byteCount) throw conflict();
        controller.enqueue(chunk);
      },
    }),
  );
  const [, checksum] = await Promise.all([checked.pipeTo(digest, { signal }), digest.digest]);
  if (size !== slot.byteCount || hex(checksum) !== slot.sha256) throw conflict();
  return existing;
}

export async function uploadVideo(
  request: Request,
  origin: string,
  store: VideoStore,
  packageRevisionId: string,
  name: string,
) {
  const target = { packageRevisionId, name };
  const slot = await videoDecision(request, origin, 'upload-admission', target);
  checkAdmission(slot, name, packageRevisionId);
  const written = await create(request, store, slot);
  const stored = written ?? (await verifyExisting(store, slot, request.signal));
  if (
    stored.byteCount !== slot.byteCount ||
    !validEtag(stored.etag) ||
    (stored.sha256 !== undefined && stored.sha256 !== slot.sha256)
  )
    throw conflict();
  const { byteCount, sha256 } = slot;
  const confirmation = await videoDecision(
    request,
    origin,
    'confirm',
    { ...target, byteCount, sha256, etag: stored.etag },
    JSON.stringify('confirm-' + packageRevisionId + '-' + name + '-' + sha256),
  );
  if (confirmation.confirmed !== true) throw dependencyUnavailable();
  return Response.json({ confirmed: true }, { headers: { 'cache-control': 'private, no-store' } });
}
