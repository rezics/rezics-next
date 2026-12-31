import { artwork, type ArtworkKey } from '../../fixtures/storybook/artwork.ts';
import { photoCover, photos, storyImage } from '../../fixtures/storybook/photos.ts';

export { storyImage };

/** A component that needs a specific shape, focal point or credit names that artwork. */
export function storyMedia(key: ArtworkKey) {
  const image = artwork[key];
  const picture = {
    media: image.id,
    width: image.width,
    height: image.height,
    placeholder: { thumbhash: '', color: image.color },
    variants: [{ format: 'webp' as const, width: image.width }],
  };
  return { picture, src: () => image.src, alt: image.alt, credit: image.credit };
}

export function artworkCover(key: ArtworkKey) {
  const { picture, src, credit } = storyMedia(key);
  return { cover: { ...picture, focalPoint: null, credit }, src };
}

/** Interchangeable examples use a stable record key, independent of order and rendering. */
export function storyCover(key: string) {
  const image = storyImage(key);
  return { cover: photoCover(image), src: () => image.src };
}

const sources = new Map([...Object.values(artwork), ...photos].map(({ id, src }) => [id, src]));
export const coverSrc = (media: string) => sources.get(media) ?? '';
