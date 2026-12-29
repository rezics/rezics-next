import { projectCoverMetadata, type PublicCardImage } from '../media/cover-metadata';
import { shareCardId, shareCardPath, shareCardSize, type ShareCardProjection } from '../media/share-card-projection';

/** Optional head boundary: consume only the same current anonymous projection as the public page. */
export function shareCardImage(projection?: ShareCardProjection): PublicCardImage {
  if (projection?.kind === 'ready' && shareCardId.test(projection.page.id)) {
    const page = projection.page;
    return (
      (!page.book && projectCoverMetadata(page.cover, { alt: page.title })?.image) || {
        url: shareCardPath(page),
        ...shareCardSize,
        alt: [page.title, page.book?.detail, page.book?.author].filter(Boolean).join(' · '),
      }
    );
  }
  return { url: '/cards/default.png', ...shareCardSize, alt: 'REZICS' };
}
