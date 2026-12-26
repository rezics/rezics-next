import type { CoverSummary } from '@rezics/ui/cover';

function artwork(number: number, width: number, height: number): CoverSummary & { credit: null } {
  return {
    media: '0193d000-0000-7000-8000-' + String(number).padStart(12, '0'),
    width,
    height,
    placeholder: { color: '#29505a', thumbhash: '' },
    variants: (width === 320 ? [160, 320] : [320, 960]).map((width) => ({ format: 'webp', width })),
    focalPoint: null,
    credit: null,
  };
}

export const reviewerAvatar = artwork(71, 320, 320);
export const authorAvatar = artwork(70, 320, 320);
export const reviewerBanner = { ...artwork(2002, 960, 540), aspectRatio: 3, focalPoint: { x: 0.45, y: 0.38 } };
export const authorBanner = { ...artwork(2010, 960, 540), aspectRatio: 3 };
export const reviewerBio =
  'I draw street maps and read novels about cities. Always looking for a good ferry crossing, on the page or off it.';
export function profileArtwork(avatar: CoverSummary, banner: CoverSummary) {
  return [
    { role: 'avatar', cover: { ...avatar, statement: '0193d000-0000-7000-8000-000000057401', aspectRatio: 5 / 7 } },
    {
      role: 'banner',
      cover: {
        ...banner,
        statement: '0193d000-0000-7000-8000-000000057402',
        aspectRatio: 16 / 9,
        focalPoint: { x: 0.5, y: 0.8 },
        zoom: 125,
      },
    },
    { role: 'avatar', cover: { ...avatar, statement: '0193d000-0000-7000-8000-000000057403', aspectRatio: 1 } },
    { role: 'banner', cover: { ...banner, statement: '0193d000-0000-7000-8000-000000057404' } },
  ] as const;
}
