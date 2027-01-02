import { blogImagePath } from '@rezics/blog';
import type { ImageUploader } from '@rezics/editor';
import { browserSessionOwner, cachedBrowserSession, sessionCsrfToken } from '../reader/lifetime/index';
import { createMediaReservationIntent, uploadBlogImage, type MediaReservationIntent } from './upload';

type Attempt = { reservation: MediaReservationIntent; mediaId?: string };

/** Pin retries to the original File, editor occurrence, article and signed-in session. */
export function createBlogImageUploader(articleId: string, accountId: string): ImageUploader {
  const files = new WeakMap<File, Map<string, Attempt>>();
  return async (file, signal, occurrence) => {
    signal.throwIfAborted();
    const owner = browserSessionOwner.getSnapshot();
    const credential = sessionCsrfToken();
    if (!owner.client || !credential || cachedBrowserSession(owner.client).subject !== accountId)
      throw new DOMException('The Blog upload visit ended', 'AbortError');
    const key = occurrence?.id ?? 'cover';
    const attempts = files.get(file) ?? new Map<string, Attempt>();
    files.set(file, attempts);
    const attempt: Attempt = attempts.get(key) ?? {
      reservation: createMediaReservationIntent({ containerId: articleId }, file, 'blog-image', accountId, credential),
    };
    if (attempt.reservation.credential !== credential)
      throw new DOMException('The Blog upload visit ended', 'AbortError');
    attempts.set(key, attempt);
    const image = await uploadBlogImage(
      articleId,
      file,
      signal,
      {
        reservation: attempt.reservation,
        onStage: (_, id) => {
          if (id) attempt.mediaId = id;
        },
      },
      attempt.mediaId,
    );
    signal.throwIfAborted();
    if (browserSessionOwner.getSnapshot() !== owner || sessionCsrfToken() !== credential)
      throw new DOMException('The Blog upload visit ended', 'AbortError');
    return { ...image, src: blogImagePath(image.src) };
  };
}
