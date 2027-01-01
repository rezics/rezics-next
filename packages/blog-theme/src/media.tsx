import { isBlogImage, isBlogUrl } from '@rezics/blog';
import type { DocumentImageRenderer, DocumentMediaRenderer } from '@rezics/editor/reader';

/**
 * Web resolves the native path on its own host. A deployed site supplies its REZICS Web origin
 * independently of the site's own root and any content supplied by the writer.
 */
export function blogImageSource(value: unknown, imageOrigin?: string): string | undefined {
  if (!isBlogImage(value)) return undefined;
  if (imageOrigin === undefined || !value.startsWith('/')) return value;
  const web = URL.parse(imageOrigin);
  if (!web || web.username || web.password) return undefined;
  const local = web.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(web.hostname);
  if (!local && web.protocol !== 'https:') return undefined;
  return new URL(value, web).href;
}

/** DocumentBody invokes the callback only after this particular image has been disclosed. */
export function blogImageRenderer(imageOrigin?: string): DocumentImageRenderer {
  return ({ src, alt, width, height }) => {
    const image = blogImageSource(src, imageOrigin);
    if (!image) return null;
    return (
      <img
        src={image}
        alt={alt}
        width={width ?? undefined}
        height={height ?? undefined}
        loading="lazy"
        referrerPolicy="no-referrer"
        style={{ maxWidth: '100%', height: 'auto' }}
      />
    );
  };
}

export const renderBlogImage = blogImageRenderer();

export const renderBlogMedia: DocumentMediaRenderer = ({ src, kind, caption }) => {
  if (!isBlogUrl(src)) return null;
  if (kind === 'audio') return <audio src={src} controls preload="none" aria-label={caption || undefined} />;
  return (
    <a href={src} rel="ugc nofollow noreferrer">
      {src}
    </a>
  );
};
