import { useContext, useEffect, useRef, useState } from 'react';
import { documentImageSrc } from '../../../media/manuscript';
import { ArtworkReaderContext } from '../subject-artwork/session';

/** Only a visible tile on an admitted, unblurred visit can request its smallest derivative. */
export function GalleryThumbnail({ mediaId }: { mediaId: string }) {
  const authority = useContext(ArtworkReaderContext);
  const marker = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const node = marker.current;
    const { read, current } = authority;
    if (!node || !read || typeof IntersectionObserver === 'undefined') return;
    let active = true;
    const observer = new IntersectionObserver(
      ([tile]) => {
        if (!tile?.isIntersecting) return;
        observer.disconnect();
        if (current?.() === false) return;
        void read(mediaId).then(
          (result) => {
            if (!active || current?.() === false || result.kind !== 'ready' || result.image.id !== mediaId) return;
            const variant = result.image.variants.reduce<(typeof result.image.variants)[number] | undefined>(
              (smallest, candidate) => (!smallest || candidate.width < smallest.width ? candidate : smallest),
              undefined,
            );
            if (variant) setSrc(documentImageSrc(result.image, variant));
          },
          () => {
            if (active) setSrc(undefined);
          },
        );
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [mediaId, authority.read]);
  return (
    <span ref={marker} className="block size-full">
      {src && <img src={src} alt="" decoding="async" onError={() => setSrc(undefined)} />}
    </span>
  );
}
