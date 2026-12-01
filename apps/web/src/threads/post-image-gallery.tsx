import { createIsomorphicFn } from '@tanstack/react-start';
import { lazy, Suspense, type CSSProperties } from 'react';
import type { DocumentImagePresentation } from './document-media';
import { NativeDocumentImage } from './document-media-image';
import { PhotoCarousel as ServerPhotoCarousel } from './post-photo-carousel';

const PhotoCarousel = createIsomorphicFn()
  .server(() => ServerPhotoCarousel)
  .client(() => lazy(async () => ({ default: (await import('./post-photo-carousel')).PhotoCarousel })))();

export type PostPhoto = Readonly<{ image: DocumentImagePresentation; alt: string }>;
export type GalleryProps = { images: readonly PostPhoto[]; href: string; locale: string };

function PhotoPreview({ images, href, locale }: GalleryProps) {
  return (
    <div className="flex overflow-hidden">
      {images.map((photo, index) => (
        <div
          key={photo.image.id}
          className="min-w-0 flex-none basis-full"
          inert={index !== 0}
          aria-hidden={index !== 0}
        >
          <NativeDocumentImage {...photo} locale={locale} feedHref={href} inspectable={false} />
        </div>
      ))}
    </div>
  );
}

export function PostImageGallery(props: GalleryProps) {
  const first = props.images[0];
  if (!first) return null;
  const style = {
    '--feed-image-ratio': Math.min(3, Math.max(0.85, first.image.width / first.image.height)),
  } as CSSProperties;
  return (
    <div data-slot="post-image-gallery" className="relative isolate z-20 w-full min-w-0" style={style}>
      {props.images.length === 1 ? (
        <NativeDocumentImage {...first} locale={props.locale} feedHref={props.href} inspectable={false} />
      ) : (
        <Suspense fallback={<PhotoPreview {...props} />}>
          <PhotoCarousel
            key={JSON.stringify([props.href, props.images.map(({ image }) => [image.id, image.digest])])}
            {...props}
          />
        </Suspense>
      )}
    </div>
  );
}
