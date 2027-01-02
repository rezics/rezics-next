import type { DocumentSnapshot } from '@rezics/document/snapshot';
import { DocumentBody } from '@rezics/editor/reader';
import { blogImageRenderer, renderBlogMedia } from '@rezics/blog-theme';

export type BodyProps = { body: DocumentSnapshot; locale: string; imageOrigin: string };

export function ArticleBody({ body, locale, imageOrigin }: BodyProps) {
  return (
    <DocumentBody
      document={body}
      locale={locale}
      allowRehide
      renderImage={blogImageRenderer(imageOrigin)}
      renderMedia={renderBlogMedia}
    />
  );
}
