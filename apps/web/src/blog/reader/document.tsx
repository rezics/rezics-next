import { renderBlogImage, renderBlogMedia } from '@rezics/blog-theme';
import type { ComponentProps } from 'react';
import { DocumentBody } from '../../document-body';

export function BlogDocument(props: Pick<ComponentProps<typeof DocumentBody>, 'document' | 'locale' | 'visitKey'>) {
  return <DocumentBody {...props} linkedVideos renderImage={renderBlogImage} renderMedia={renderBlogMedia} />;
}
