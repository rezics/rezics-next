import { previewUploads } from '@rezics/document';
import { knowledgeMediaSource } from '@rezics/definitions/knowledge-media';
import type { ZoneImagePurpose } from '@rezics/composition';
import type { FutureThreadUploadEpisode } from './thread-upload-episode/episode';
import { sessionCsrfToken } from '../reader/lifetime/index';
import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import type { UploadedImage } from '@rezics/editor';
import type { Media, ReservationInput } from '../media/kernel';
import { isPlatformClosedProblem } from '../kernel/platform-closed.ts';
import { retryAfterSeconds } from '../kernel/retry-after.ts';
import { UploadRefusal } from './upload-vocabulary';
import type {
  FutureThreadMediaTarget,
  MediaReservationIntent,
  UploadResponseWait,
  UploadStage,
  UploadStageUpdate,
} from './upload-vocabulary';

export { UploadRefusal } from './upload-vocabulary';
export type {
  MediaReservationIntent,
  UploadRefusalReason,
  UploadResponseWait,
  UploadStage,
  UploadStageUpdate,
} from './upload-vocabulary';

/** Kernel reservation accepts only these image types. */
const postImageTypes = ['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp'] as const;
type PostImageType = (typeof postImageTypes)[number];
const _typeListCoversContract: ReservationInput['mediaType'] extends PostImageType ? true : never = true;
const _contractCoversTypeList: PostImageType extends ReservationInput['mediaType'] ? true : never = true;

/** Kernel reservation rejects a byteCount above 20 MiB. */
const postImageByteLimit = 20 * 1024 * 1024;

const initialDelay = 250;
const maxDelay = 2_000;
const maxWait = 60_000;
const maxReads = 32;

type ReservedMedia = Pick<Media, 'id' | 'state' | 'mediaType' | 'byteCount' | 'containerId'>;
type PostReserveTarget = string | { containerId: string } | { newThread: FutureThreadMediaTarget };
type ReserveTarget = PostReserveTarget | { realmId: string } | { zoneId: string };
type ImagePurpose = MediaReservationIntent['body']['purpose'];

/** One attachment's original commands. A disclosed container gets its own immutable reservation command. */
export type ReplyImageReservation = {
  original: MediaReservationIntent;
  container?: MediaReservationIntent;
};
export type ReplyImageUploadOptions = {
  episode?: FutureThreadUploadEpisode;
  reservation: ReplyImageReservation;
  onStage?: UploadStageUpdate;
  onResponseWait?: UploadResponseWait;
};

function isPostImageType(value: string): value is PostImageType {
  return (postImageTypes as readonly string[]).includes(value);
}

function csrfToken(): string {
  return sessionCsrfToken() ?? '';
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw abortError(signal);
}

function abortError(signal: AbortSignal): DOMException {
  const reason = signal.reason;
  if (reason instanceof DOMException && reason.name === 'AbortError') return reason;
  return new DOMException('The operation was aborted.', 'AbortError');
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function attachRefusalMetadata(
  refusal: UploadRefusal,
  retryAfterHeader: string | undefined,
  responseTime: number,
): UploadRefusal {
  if (retryAfterHeader !== undefined) refusal.retryAfterHeader = retryAfterHeader;
  refusal.responseTime = responseTime;
  return refusal;
}

async function refusalFrom(response: Response, onResponseWait?: UploadResponseWait): Promise<UploadRefusal> {
  const responseTime = Date.now();
  const retryAfterHeader = response.headers.get('retry-after') ?? undefined;
  onResponseWait?.(response.status, retryAfterHeader, responseTime);
  if (response.status === 403) {
    const body = await response
      .clone()
      .json()
      .catch(() => undefined);
    if (isPlatformClosedProblem(response.status, body)) {
      await response.body?.cancel().catch(() => {});
      return attachRefusalMetadata(new UploadRefusal('closed'), retryAfterHeader, responseTime);
    }
  }
  await response.body?.cancel().catch(() => {});
  if (response.status === 415) return attachRefusalMetadata(new UploadRefusal('type'), retryAfterHeader, responseTime);
  if (response.status === 413)
    return attachRefusalMetadata(new UploadRefusal('too-large'), retryAfterHeader, responseTime);
  if (response.status === 429) {
    const retryAfter = retryAfterSeconds(retryAfterHeader ?? null, 3600, responseTime);
    return attachRefusalMetadata(
      retryAfter === undefined ? new UploadRefusal('rate-limited') : new UploadRefusal('rate-limited', retryAfter),
      retryAfterHeader,
      responseTime,
    );
  }
  return attachRefusalMetadata(new UploadRefusal('unavailable'), retryAfterHeader, responseTime);
}

function siteFetch(path: string, init: RequestInit & { method: string }, credential?: string): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.method !== 'GET' && init.method !== 'HEAD') headers.set('X-CSRF-Token', credential ?? csrfToken());
  return fetch(path, { ...init, credentials: 'same-origin', cache: 'no-store', headers });
}

function containerIdFrom(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (typeof record.containerId === 'string' && record.containerId !== '') return record.containerId;
  const media = record.media;
  if (!media || typeof media !== 'object') return null;
  const containerId = (media as Record<string, unknown>).containerId;
  return typeof containerId === 'string' && containerId !== '' ? containerId : null;
}

function mediaOf(value: unknown): ReservedMedia | null {
  if (!value || typeof value !== 'object' || !('media' in value)) return null;
  const media = (value as { media: unknown }).media;
  if (!media || typeof media !== 'object') return null;
  const record = media as Record<string, unknown>;
  if (
    typeof record.id !== 'string' ||
    record.id === '' ||
    (record.state !== 'reserved' &&
      record.state !== 'uploaded' &&
      record.state !== 'available' &&
      record.state !== 'rejected') ||
    typeof record.mediaType !== 'string' ||
    typeof record.byteCount !== 'number' ||
    !Number.isSafeInteger(record.byteCount) ||
    typeof record.containerId !== 'string' ||
    record.containerId === ''
  )
    return null;
  return {
    id: record.id,
    state: record.state,
    mediaType: record.mediaType,
    byteCount: record.byteCount,
    containerId: record.containerId,
  };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function bitmapSize(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    return { width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

function elementSize(file: Blob, signal: AbortSignal): Promise<{ width: number; height: number }> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const onAbort = () => {
      image.src = '';
      URL.revokeObjectURL(url);
      reject(abortError(signal));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    image.onload = () => {
      signal.removeEventListener('abort', onAbort);
      const size = { width: image.naturalWidth, height: image.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(size);
    };
    image.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      URL.revokeObjectURL(url);
      reject(new UploadRefusal('unavailable'));
    };
    image.src = url;
  });
}

async function naturalSize(file: Blob, signal: AbortSignal): Promise<{ width: number; height: number }> {
  throwIfAborted(signal);
  let size: { width: number; height: number };
  if (typeof createImageBitmap === 'function') {
    try {
      size = await bitmapSize(file);
    } catch (error) {
      if (isAbort(error) || error instanceof UploadRefusal) throw error;
      size = await elementSize(file, signal);
    }
  } else size = await elementSize(file, signal);
  throwIfAborted(signal);
  if (!Number.isSafeInteger(size.width) || !Number.isSafeInteger(size.height) || size.width < 1 || size.height < 1)
    throw new UploadRefusal('unavailable');
  return size;
}

function reserveBody(target: ReserveTarget, file: File, purpose: ImagePurpose) {
  const image = { purpose, mediaType: file.type, byteCount: file.size };
  if (typeof target === 'string') return { containerId: target, ...image };
  if ('containerId' in target) return { containerId: target.containerId, ...image };
  if ('realmId' in target) return { realmId: target.realmId, ...image };
  if ('zoneId' in target) return { zoneId: target.zoneId, ...image };
  return { newThread: Object.freeze({ ...target.newThread }), ...image };
}

export function createMediaReservationIntent(
  target: ReserveTarget,
  file: File,
  purpose: ImagePurpose,
  viewer: string,
  credential = csrfToken(),
): MediaReservationIntent {
  return Object.freeze({
    key: crypto.randomUUID(),
    body: Object.freeze(reserveBody(target, file, purpose)),
    file,
    viewer,
    credential,
  });
}

async function reserve(
  target: ReserveTarget,
  file: File,
  signal: AbortSignal,
  purpose: ImagePurpose,
  intent?: MediaReservationIntent,
  options?: ReplyImageUploadOptions,
  credential = intent?.credential ?? csrfToken(),
  onResponseWait = options?.onResponseWait,
  key?: string,
): Promise<ReservedMedia> {
  throwIfAborted(signal);
  options?.episode?.assertCurrent();
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const idempotencyKey = intent?.key ?? key;
  if (idempotencyKey !== undefined) headers['idempotency-key'] = JSON.stringify(idempotencyKey);
  const response = await siteFetch(
    '/media',
    {
      method: 'POST',
      signal,
      headers,
      body: JSON.stringify(intent?.body ?? reserveBody(target, file, purpose)),
    },
    credential,
  );
  throwIfAborted(signal);
  options?.episode?.assertCurrent();
  if (response.status === 409 && typeof target !== 'string' && 'newThread' in target) {
    const disclosed = containerIdFrom(await response.json().catch(() => undefined));
    throwIfAborted(signal);
    options?.episode?.assertCurrent();
    const known = options?.episode?.containerId ?? disclosed;
    if (!known) throw new UploadRefusal('unavailable');
    options?.episode?.remember(known);
    // Recovery repeats this exact command even if its response is lost.
    const reservation = options?.reservation;
    if (reservation && !reservation.container)
      reservation.container = createMediaReservationIntent(
        { containerId: known },
        file,
        purpose,
        intent!.viewer,
        intent!.credential,
      );
    return reserve(
      { containerId: known },
      file,
      signal,
      purpose,
      reservation?.container,
      options,
      credential,
      onResponseWait,
    );
  }
  if (!response.ok) throw await refusalFrom(response, onResponseWait);
  const payload = await response.json();
  throwIfAborted(signal);
  options?.episode?.assertCurrent();
  const media = mediaOf(payload);
  if (!media) throw new UploadRefusal('unavailable');
  if (typeof target !== 'string' && 'newThread' in target) {
    options?.episode?.remember(media.containerId);
  } else if (options?.episode && typeof target !== 'string' && 'containerId' in target) {
    if (media.containerId !== target.containerId) throw new UploadRefusal('unavailable');
    options.episode.confirmExistingContainer(media.containerId);
  }
  return media;
}

async function putBytes(
  media: ReservedMedia,
  file: File,
  signal: AbortSignal,
  credential: string,
  onResponseWait?: UploadResponseWait,
): Promise<void> {
  throwIfAborted(signal);
  const response = await siteFetch(
    `/media/${encodeURIComponent(media.id)}`,
    {
      method: 'PUT',
      signal,
      headers: { 'content-type': media.mediaType },
      body: file.slice(0, file.size, media.mediaType),
    },
    credential,
  );
  if (!response.ok) throw await refusalFrom(response, onResponseWait);
  await response.body?.cancel().catch(() => {});
}

async function readReservation(
  id: string,
  signal: AbortSignal,
  credential: string,
  onResponseWait?: UploadResponseWait,
): Promise<ReservedMedia> {
  const response = await siteFetch(`/media/${encodeURIComponent(id)}`, { method: 'GET', signal }, credential);
  if (!response.ok) throw await refusalFrom(response, onResponseWait);
  const media = mediaOf(await response.json());
  if (!media || media.id !== id) throw new UploadRefusal('unavailable');
  return media;
}

async function poll(
  id: string,
  signal: AbortSignal,
  initial?: ReservedMedia,
  started = Date.now(),
  credential = csrfToken(),
  onResponseWait?: UploadResponseWait,
): Promise<ReservedMedia> {
  let delay = initialDelay;
  for (let read = 0; read < maxReads; read += 1) {
    throwIfAborted(signal);
    const media = read === 0 && initial ? initial : await readReservation(id, signal, credential, onResponseWait);
    throwIfAborted(signal);
    if (media.state === 'available' || media.state === 'rejected') return media;
    const wait = Math.min(delay, maxDelay);
    delay = Math.min(delay * 2, maxDelay);
    if (read === maxReads - 1 || Date.now() + wait - started > maxWait) break;
    await pause(wait, signal);
  }
  throw new UploadRefusal('unavailable');
}

async function readUploadedImage(
  mediaId: string,
  file: File,
  signal: AbortSignal,
  initial?: ReservedMedia,
  started?: number,
  credential = csrfToken(),
  onResponseWait?: UploadResponseWait,
): Promise<UploadedImage> {
  try {
    const settled = await poll(mediaId, signal, initial, started, credential, onResponseWait);
    if (settled.state !== 'available') throw new UploadRefusal('rejected');
    const size = await naturalSize(file, signal);
    return { src: mediaId, width: size.width, height: size.height };
  } catch (error) {
    throwIfAborted(signal);
    if (isAbort(error)) throw error;
    const failure = error instanceof UploadRefusal ? error : new UploadRefusal('unavailable');
    failure.mediaId = mediaId;
    throw failure;
  }
}

/** Reserve a post image on a thread or a future thread, upload its bytes, and resolve once content accepts it. */
async function uploadImage(
  target: ReserveTarget,
  file: File,
  signal: AbortSignal,
  purpose: ImagePurpose,
  intent?: MediaReservationIntent,
  onStage?: UploadStageUpdate,
  options?: ReplyImageUploadOptions,
  onResponseWait?: UploadResponseWait,
): Promise<UploadedImage> {
  let mediaId: string | undefined;
  const credential = intent?.credential ?? csrfToken();
  try {
    throwIfAborted(signal);
    if (!isPostImageType(file.type)) throw new UploadRefusal('type');
    if (!Number.isSafeInteger(file.size) || file.size < 1) throw new UploadRefusal('unavailable');
    if (file.size > postImageByteLimit) throw new UploadRefusal('too-large');
    if (
      intent &&
      (intent.file !== file ||
        intent.body.purpose !== purpose ||
        (purpose === 'avatar' && 'containerId' in intent.body && intent.body.containerId !== intent.viewer))
    )
      throw new UploadRefusal('unavailable');
    onStage?.('reservation');
    const reserved = await reserve(target, file, signal, purpose, intent, options, credential, onResponseWait);
    const expectedContainer =
      typeof target === 'string'
        ? target
        : 'containerId' in target
          ? target.containerId
          : 'realmId' in target
            ? target.realmId
            : null;
    if (
      reserved.mediaType !== file.type ||
      reserved.byteCount !== file.size ||
      (expectedContainer !== null && reserved.containerId !== expectedContainer)
    )
      throw new UploadRefusal('unavailable');
    mediaId = reserved.id;
    throwIfAborted(signal);
    if (reserved.state === 'rejected') throw new UploadRefusal('rejected');
    if (reserved.state === 'reserved') {
      onStage?.('transfer', mediaId);
      await putBytes(reserved, file, signal, credential, onResponseWait ?? options?.onResponseWait);
      throwIfAborted(signal);
    }
    onStage?.('processing', mediaId);
    return await readUploadedImage(
      mediaId,
      file,
      signal,
      undefined,
      undefined,
      credential,
      onResponseWait ?? options?.onResponseWait,
    );
  } catch (error) {
    throwIfAborted(signal);
    if (isAbort(error)) throw error;
    const failure = error instanceof UploadRefusal ? error : new UploadRefusal('unavailable');
    if (mediaId !== undefined) failure.mediaId = mediaId;
    throw failure;
  }
}

export function uploadReplyImage(
  target: PostReserveTarget,
  file: File,
  signal: AbortSignal,
  options?: ReplyImageUploadOptions,
): Promise<UploadedImage> {
  const command = options?.reservation.container ?? options?.reservation.original;
  const originalTarget = command?.body;
  const reservedTarget =
    originalTarget && 'containerId' in originalTarget ? { containerId: originalTarget.containerId! } : target;
  return uploadImage(
    reservedTarget,
    file,
    signal,
    'post-image',
    command,
    options?.onStage,
    options,
    options?.onResponseWait,
  );
}

/** Resume only missing bytes on the original reservation, then observe its native processing state. */
async function resumeImageUpload(
  mediaId: string,
  file: File,
  signal: AbortSignal,
  onStage?: UploadStageUpdate,
  intent?: MediaReservationIntent,
  onResponseWait?: UploadResponseWait,
): Promise<UploadedImage> {
  const started = Date.now();
  const credential = intent?.credential ?? csrfToken();
  try {
    throwIfAborted(signal);
    if (!isPostImageType(file.type)) throw new UploadRefusal('type');
    if (!Number.isSafeInteger(file.size) || file.size < 1) throw new UploadRefusal('unavailable');
    if (file.size > postImageByteLimit) throw new UploadRefusal('too-large');
    const expectedContainer = intent && 'containerId' in intent.body ? intent.body.containerId : null;
    if (intent && (intent.file !== file || expectedContainer === null)) throw new UploadRefusal('unavailable');
    onStage?.('processing', mediaId);
    const current = await readReservation(mediaId, signal, credential, onResponseWait);
    throwIfAborted(signal);
    if (
      current.mediaType !== file.type ||
      current.byteCount !== file.size ||
      (expectedContainer !== null && current.containerId !== expectedContainer)
    )
      throw new UploadRefusal('unavailable');
    if (current.state === 'rejected') throw new UploadRefusal('rejected');
    if (current.state === 'reserved') {
      onStage?.('transfer', mediaId);
      await putBytes(current, file, signal, credential, onResponseWait);
      throwIfAborted(signal);
      onStage?.('processing', mediaId);
    }
    return await readUploadedImage(mediaId, file, signal, current, started, credential, onResponseWait);
  } catch (error) {
    throwIfAborted(signal);
    if (isAbort(error)) throw error;
    const failure = error instanceof UploadRefusal ? error : new UploadRefusal('unavailable');
    failure.mediaId = mediaId;
    throw failure;
  }
}

/** Preserve the existing Post/avatar resume surface over the shared protocol. */
export function resumeReplyImageUpload(
  mediaId: string,
  file: File,
  signal: AbortSignal,
  onStage?: UploadStageUpdate,
  intent?: MediaReservationIntent,
  onResponseWait?: UploadResponseWait,
): Promise<UploadedImage> {
  return resumeImageUpload(mediaId, file, signal, onStage, intent, onResponseWait);
}

type DocumentImageUploadOptions = Readonly<{
  reservation: MediaReservationIntent;
  onStage?: UploadStageUpdate;
  onResponseWait?: UploadResponseWait;
}>;

export type KnowledgeImageUploadOptions = DocumentImageUploadOptions;
export type ManuscriptImageUploadOptions = DocumentImageUploadOptions;

function documentReservation(
  containerId: string,
  purpose: 'knowledge-image' | 'manuscript-image' | 'blog-image',
  options: DocumentImageUploadOptions,
) {
  const intent = options.reservation;
  if (intent.body.purpose !== purpose || !('containerId' in intent.body) || intent.body.containerId !== containerId)
    throw new UploadRefusal('unavailable');
  return intent;
}

export function uploadBlogImage(
  articleId: string,
  file: File,
  signal: AbortSignal,
  options: DocumentImageUploadOptions,
  mediaId?: string,
): Promise<UploadedImage> {
  const intent = documentReservation(articleId, 'blog-image', options);
  return mediaId
    ? resumeImageUpload(mediaId, file, signal, options.onStage, intent)
    : uploadImage({ containerId: articleId }, file, signal, 'blog-image', intent, options.onStage);
}

/** The book is selected before upload. Saving binds the returned UUID to one document. */
export async function uploadManuscriptImage(
  catalogueId: string,
  file: File,
  signal: AbortSignal,
  options: ManuscriptImageUploadOptions,
): Promise<UploadedImage> {
  const intent = documentReservation(catalogueId, 'manuscript-image', options);
  return uploadImage(
    { containerId: catalogueId },
    file,
    signal,
    'manuscript-image',
    intent,
    options.onStage,
    undefined,
    options.onResponseWait,
  );
}

export async function resumeManuscriptImageUpload(
  catalogueId: string,
  mediaId: string,
  file: File,
  signal: AbortSignal,
  options: ManuscriptImageUploadOptions,
): Promise<UploadedImage> {
  const intent = documentReservation(catalogueId, 'manuscript-image', options);
  return resumeImageUpload(mediaId, file, signal, options.onStage, intent, options.onResponseWait);
}

function knowledgeImage(image: UploadedImage): UploadedImage {
  try {
    return { ...image, src: knowledgeMediaSource(image.src) };
  } catch {
    throw new UploadRefusal('unavailable');
  }
}

/** The original immutable command, File and credential use ordinary Media transport.
 * The saved body receives a registered own-claim locator, never a public blob URL.
 */
export async function uploadKnowledgeImage(
  documentId: string,
  file: File,
  signal: AbortSignal,
  options: KnowledgeImageUploadOptions,
): Promise<UploadedImage> {
  const intent = documentReservation(documentId, 'knowledge-image', options);
  return knowledgeImage(
    await uploadImage(
      { containerId: documentId },
      file,
      signal,
      'knowledge-image',
      intent,
      options.onStage,
      undefined,
      options.onResponseWait,
    ),
  );
}

export async function resumeKnowledgeImageUpload(
  documentId: string,
  mediaId: string,
  file: File,
  signal: AbortSignal,
  options: KnowledgeImageUploadOptions,
): Promise<UploadedImage> {
  const intent = documentReservation(documentId, 'knowledge-image', options);
  return knowledgeImage(
    await resumeImageUpload(mediaId, file, signal, options.onStage, intent, options.onResponseWait),
  );
}

export function uploadAvatar(
  accountId: string,
  file: File,
  signal: AbortSignal,
  intent?: MediaReservationIntent,
  onStage?: UploadStageUpdate,
  onResponseWait?: UploadResponseWait,
): Promise<UploadedImage> {
  if (intent && intent.viewer !== accountId) return Promise.reject(new UploadRefusal('unavailable'));
  return uploadImage({ containerId: accountId }, file, signal, 'avatar', intent, onStage, undefined, onResponseWait);
}

export async function readSiteAvatarUploadAdvice(
  signal: AbortSignal,
  onResponseWait?: UploadResponseWait,
): Promise<{
  ok: true;
  body: unknown;
  retryAfter?: string;
  responseTime: number;
}> {
  const response = await siteFetch('/media/avatar-upload-advice', { method: 'GET', signal });
  const responseTime = Date.now();
  const retryAfter = response.headers.get('retry-after') ?? undefined;
  onResponseWait?.(response.status, retryAfter, responseTime);
  if (!response.ok) {
    const refusal = await refusalFrom(response);
    if (retryAfter !== undefined) refusal.retryAfterHeader = retryAfter;
    refusal.responseTime = responseTime;
    throw refusal;
  }
  try {
    return {
      ok: true,
      body: await response.json(),
      ...(retryAfter !== undefined ? { retryAfter } : {}),
      responseTime,
    };
  } catch {
    const refusal = new UploadRefusal('unavailable');
    if (retryAfter !== undefined) refusal.retryAfterHeader = retryAfter;
    refusal.responseTime = responseTime;
    throw refusal;
  }
}

/**
 * Realm uploads reuse the uploader-bound byte/digest/completion pipeline; previews need a native derivative summary.
 * The caller owns `key` and retains the file: after an uncertain reservation, repeating the same key and file
 * repeats the exact reservation command instead of creating another object.
 */
export async function uploadRealmImage(
  realmId: string,
  purpose: 'realm-icon' | 'realm-banner',
  file: File,
  signal: AbortSignal,
  key: string = crypto.randomUUID(),
): Promise<{ id: string }> {
  return uploadPresentationImage({ realmId }, purpose, file, signal, key);
}

export async function uploadZoneImage(
  zoneId: string,
  purpose: ZoneImagePurpose,
  file: File,
  signal: AbortSignal,
  key: string,
): Promise<{ id: string }> {
  return uploadPresentationImage({ zoneId }, purpose, file, signal, key);
}

async function uploadPresentationImage(
  target: ReserveTarget,
  purpose: ImagePurpose,
  file: File,
  signal: AbortSignal,
  key: string,
): Promise<{ id: string }> {
  let mediaId: string | undefined;
  const credential = csrfToken();
  try {
    throwIfAborted(signal);
    if (!isPostImageType(file.type)) throw new UploadRefusal('type');
    if (!Number.isSafeInteger(file.size) || file.size < 1) throw new UploadRefusal('unavailable');
    if (file.size > postImageByteLimit) throw new UploadRefusal('too-large');
    const reserved = await reserve(target, file, signal, purpose, undefined, undefined, credential, undefined, key);
    mediaId = reserved.id;
    throwIfAborted(signal);
    await putBytes(reserved, file, signal, credential);
    return await finishPresentationUpload(mediaId, signal, credential);
  } catch (error) {
    if (isAbort(error)) throw error;
    const failure = error instanceof UploadRefusal ? error : new UploadRefusal('unavailable');
    if (mediaId) failure.mediaId = mediaId;
    throw failure;
  }
}

async function finishPresentationUpload(
  mediaId: string,
  signal: AbortSignal,
  credential: string,
): Promise<{ id: string }> {
  const settled = await poll(mediaId, signal, undefined, Date.now(), credential);
  if (settled.state !== 'available') throw new UploadRefusal('rejected');
  return { id: mediaId };
}

/**
 * Re-read the original reservation before any byte transfer.
 * Purpose stays with the caller: this read has no purpose field.
 */
export async function resumeRealmImageUpload(
  mediaId: string,
  file: File,
  realmId: string,
  signal: AbortSignal,
): Promise<{ id: string }> {
  return resumePresentationImageUpload(mediaId, file, realmId, signal);
}

export async function resumeZoneImageUpload(
  mediaId: string,
  file: File,
  zoneId: string,
  signal: AbortSignal,
): Promise<{ id: string }> {
  return resumePresentationImageUpload(mediaId, file, zoneId, signal);
}

async function resumePresentationImageUpload(
  mediaId: string,
  file: File,
  containerId: string,
  signal: AbortSignal,
): Promise<{ id: string }> {
  const credential = csrfToken();
  try {
    throwIfAborted(signal);
    if (!isPostImageType(file.type)) throw new UploadRefusal('type');
    if (!Number.isSafeInteger(file.size) || file.size < 1) throw new UploadRefusal('unavailable');
    if (file.size > postImageByteLimit) throw new UploadRefusal('too-large');
    const current = await readReservation(mediaId, signal, credential);
    throwIfAborted(signal);
    if (current.containerId !== containerId || current.mediaType !== file.type || current.byteCount !== file.size)
      throw new UploadRefusal('unavailable');
    if (current.state === 'rejected') throw new UploadRefusal('rejected');
    throwIfAborted(signal);
    if (current.state === 'reserved') await putBytes(current, file, signal, credential);
    return await finishPresentationUpload(mediaId, signal, credential);
  } catch (error) {
    throwIfAborted(signal);
    if (isAbort(error)) throw error;
    const failure = error instanceof UploadRefusal ? error : new UploadRefusal('unavailable');
    failure.mediaId = mediaId;
    throw failure;
  }
}

/** Distinct image sources in document order. */
export function imageSources(snapshot: DocumentSnapshot): string[] {
  const sources: string[] = [];
  const visit = (node: DocumentNode): void => {
    for (const id of previewUploads(node)) if (!sources.includes(id)) sources.push(id);
    if (node.type === 'image') {
      const src = node.attrs?.src;
      if (typeof src === 'string' && src.length > 0 && !sources.includes(src)) sources.push(src);
    }
    for (const child of node.content ?? []) visit(child);
  };
  visit(snapshot.doc);
  return sources;
}
