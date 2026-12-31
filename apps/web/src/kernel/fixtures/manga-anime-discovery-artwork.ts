import type { SubjectRead } from '@rezics/client';
import { coverSrc } from '../../media/cover-src';

/** Published artwork for the Manga and Anime candidate works. */
export function discoveryArtwork(id: string, color: string): NonNullable<SubjectRead['summary']>['cover'] {
  return {
    media: id,
    width: 320,
    height: 480,
    placeholder: { thumbhash: '', color },
    variants: [{ format: 'webp', width: 320 }],
    focalPoint: null,
    credit: {
      rightsHolder: 'REZICS preview artwork',
      license: 'Unspecified',
      obligations: [],
      via: { name: 'Generated preview illustration', url: coverSrc(id, 'webp', 320) },
    },
  };
}
