import type { ReactNode } from 'react';
import { galleryCopy } from './copy';
import { projectSubjectGallery } from './model';
import { galleryItemHref } from './placement';
import { GalleryBoundary } from './view';

export { GalleryReturn, useGalleryOverviewHref } from './return';
export { VideoRecommendations } from './recommendations';
export { VideoDiscussion, VideoOverview, videoTools } from './video';
export { videoType } from './model';

type AssetPreview = Pick<
  Parameters<typeof GalleryBoundary>[0],
  'subject' | 'related' | 'definitions' | 'locale' | 'reader' | 'realm' | 'galleryHref'
>;

/** The overview uses its link for the section heading, without enabling Gallery page actions. */
export function assetGalleryPreview(
  { subject, related, definitions, locale, reader, realm, galleryHref }: AssetPreview,
  section: (href: string | undefined, gallery: ReactNode) => ReactNode,
) {
  const reading = { subject, related, definitions, locale, reader };
  const admitted = projectSubjectGallery(reading);
  if (!admitted.length) return null;
  return (
    <GalleryBoundary
      {...reading}
      realm={realm}
      admitted={admitted}
      messages={galleryCopy(locale)}
      previewSelectedImage
      carousel={admitted.every((item) => item.kind === 'image')}
      section={(id, gallery) => section(galleryHref ? galleryItemHref(galleryHref, id) : undefined, gallery)}
    />
  );
}
