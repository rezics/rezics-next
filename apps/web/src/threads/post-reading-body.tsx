import { useCallback, useMemo, type ComponentProps } from 'react';
import type { DocumentBody, DocumentMentions } from '../document-body';
import { PostLanguages, type TranslationWriter } from './post-languages';
import { PostReadingBody } from './reading-body';
import { PostImageSources } from './document-image-credit';
import { NativeDocumentImage } from './document-media';
import { documentImagesForPost, type ThreadDocumentMedia } from './document-media-read';
import type { ThreadPost } from './reads';
import { PreviewImages } from '../editor/preview-images';
import { BoardArrival } from './subject-boards/board-arrival';
import { parseBoardIntent } from './subject-boards/board-source';
import { renderSubjectExtension, type BoardSource } from './subject-boards/reader';
import { getLocale } from '../paraglide/runtime.js';

export { PostReadingBody };

/** One index per supplied disclosure, then constant-time admission for every image node. No new reads. */
export function ThreadPostReadingBody({
  post,
  reply,
  guestBoardHref,
  boardIntent,
  author,
  pageIndex = 0,
  documentMedia,
  mentions,
  locale = getLocale(),
  readerIdentity,
  isReaderCurrent,
  translationAuthor,
}: {
  post: ThreadPost;
  author?: string | undefined;
  reply?: BoardSource['reply'];
  guestBoardHref?: string | undefined;
  boardIntent?: string | undefined;
  pageIndex?: number;
  documentMedia?: ThreadDocumentMedia | undefined;
  mentions: DocumentMentions;
  locale?: string;
  readerIdentity?: unknown;
  isReaderCurrent?: () => boolean;
  translationAuthor?: TranslationWriter | undefined;
}) {
  const images = useMemo(() => documentImagesForPost(documentMedia, post, pageIndex), [documentMedia, post, pageIndex]);
  const renderImage = useCallback<NonNullable<ComponentProps<typeof DocumentBody>['renderImage']>>(
    (occurrence) => (
      <NativeDocumentImage
        image={images.get(occurrence.mediaId) ?? null}
        mediaId={occurrence.mediaId}
        occurrence={occurrence}
        alt={occurrence.alt}
        locale={locale}
      />
    ),
    [images, locale],
  );
  const renderExtension = useCallback<NonNullable<ComponentProps<typeof DocumentBody>['renderExtension']>>(
    (occurrence) =>
      renderSubjectExtension(
        occurrence,
        post.availability === 'available' && post.revisionId
          ? {
              postId: post.id,
              threadId: post.threadId,
              revisionId: post.revisionId,
              author,
              reply,
              guestBoardHref,
            }
          : undefined,
      ),
    [post, author, reply, guestBoardHref],
  );
  const videoHost = useMemo(
    () =>
      post.availability === 'available' &&
      post.revisionId &&
      (post.visibility === 'published' || post.visibility === 'protected')
        ? { threadId: post.threadId, postId: post.id, revisionId: post.revisionId }
        : false,
    [post],
  );
  if (post.availability !== 'available') return null;
  return (
    <PostLanguages post={post} locale={locale} author={translationAuthor} isCurrent={isReaderCurrent}>
      <PreviewImages.Provider value={(id) => images.get(id) ?? null}>
        <PostImageSources
          key={`${post.id}:${post.revisionId}:${post.sha256}`}
          locale={locale}
          enabled={images.size > 0}
        >
          <BoardArrival
            reader={readerIdentity}
            reply={reply}
            threadId={post.threadId}
            postId={post.id}
            revisionId={post.revisionId}
            intent={parseBoardIntent(post.id, boardIntent)}
          >
            <PostReadingBody
              readerIdentity={readerIdentity}
              {...(isReaderCurrent ? { isReaderCurrent } : {})}
              wideVisitKey={`current:${post.threadId}:${post.id}:${post.revisionId}:${post.sha256}`}
              documentLanguage={
                post.translations?.sourceLanguage ??
                (typeof post.body.doc.attrs?.lang === 'string' ? post.body.doc.attrs.lang : null)
              }
              linkedVideos={videoHost}
              document={post.body}
              mentions={mentions}
              locale={locale}
              renderImage={renderImage}
              renderExtension={renderExtension}
            />
          </BoardArrival>
        </PostImageSources>
      </PreviewImages.Provider>
    </PostLanguages>
  );
}
