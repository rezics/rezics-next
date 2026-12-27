import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';

export type DownloadReviewPort = {
  previewExactChapter?(input: { href: string }): Promise<unknown>;
  exportExactChapterInfo?(input: { previewId: string }): Promise<unknown>;
  cancelExactChapterPreview?(input: { previewId: string }): unknown;
};

export const downloadedChapterSchema = v.strictObject({
  href: v.pipe(v.string(), v.minLength(1), v.maxLength(1024)),
  publicationTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(512)),
  chapterTitle: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
});
export type DownloadedChapter = v.InferOutput<typeof downloadedChapterSchema>;

const failure = v.strictObject({ state: v.picklist(['unavailable', 'expired', 'changed']) });
const preview = v.union([
  failure,
  v.strictObject({
    state: v.literal('ready'),
    previewId: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
    chapter: downloadedChapterSchema,
  }),
]);
const delivery = v.union([failure, v.strictObject({ state: v.literal('exported'), chapter: downloadedChapterSchema })]);

/** Keep the native ticket local. Only the trusted host can approve disclosing the download reference. */
export async function exportDownloadedChapterInfo(
  bridge: DownloadReviewPort | undefined,
  href: string,
  approve: (chapter: Readonly<DownloadedChapter>, signal: AbortSignal) => boolean | Promise<boolean>,
  signal?: AbortSignal,
): Promise<v.InferOutput<typeof delivery> | { state: 'cancelled' }> {
  if (!bridge?.previewExactChapter || !bridge.exportExactChapterInfo || !href || href.length > 1024)
    return { state: 'unavailable' };
  const start = bridge.previewExactChapter.bind(bridge);
  const deliver = bridge.exportExactChapterInfo.bind(bridge);
  let pending: string | undefined;
  function cancel() {
    if (!pending) return;
    const previewId = pending;
    pending = undefined;
    void Promise.resolve()
      .then(() => bridge?.cancelExactChapterPreview?.({ previewId }))
      .catch(() => {});
  }
  try {
    return await readWithin(
      async (lifetime) => {
        const review = v.parse(preview, await start({ href }));
        if (review.state !== 'ready') return review;
        pending = review.previewId;
        if (lifetime.aborted) cancel();
        lifetime.throwIfAborted();
        const chapter = Object.freeze(review.chapter);
        if (chapter.href !== href) return { state: 'changed' } as const;
        if ((await approve(chapter, lifetime)) !== true) return { state: 'cancelled' } as const;
        lifetime.throwIfAborted();
        const result = v.parse(delivery, await deliver({ previewId: review.previewId }));
        lifetime.throwIfAborted();
        if (result.state !== 'exported') return result;
        if (
          result.chapter.href !== href ||
          result.chapter.publicationTitle !== chapter.publicationTitle ||
          result.chapter.chapterTitle !== chapter.chapterTitle
        )
          return { state: 'changed' } as const;
        pending = undefined;
        return result;
      },
      signal,
      60_000,
    );
  } catch (error) {
    if (signal?.aborted) return { state: 'cancelled' };
    return { state: error instanceof DOMException && error.name === 'TimeoutError' ? 'expired' : 'unavailable' };
  } finally {
    cancel();
  }
}
