import type { GalleryInspection } from '@rezics/ui/gallery';
import { createContext } from 'react';
import { documentImageSrc } from '../media/manuscript';
import type { DocumentImagePresentation } from './document-media';

export const DocumentImageGallery = createContext<GalleryInspection | undefined>(undefined);

/** Choose the narrowest derivative, keeping source order on ties and any manuscript selection. */
export function galleryThumbnailSrc(image: DocumentImagePresentation): string | undefined {
  const variant = image.variants.reduce<DocumentImagePresentation['variants'][number] | undefined>(
    (smallest, candidate) => (!smallest || candidate.width < smallest.width ? candidate : smallest),
    undefined,
  );
  return variant ? documentImageSrc(image, variant) : undefined;
}
