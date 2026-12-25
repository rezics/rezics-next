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
export const reviewerBanner = artwork(2002, 960, 540);
export const authorBanner = artwork(2010, 960, 540);
export const reviewerBio =
  'I draw street maps and read novels about cities. Always looking for a good ferry crossing, on the page or off it.';
export function profileArtwork(avatar: CoverSummary, banner: CoverSummary) {
  return [
    { role: 'avatar', cover: avatar },
    { role: 'banner', cover: banner },
  ];
}
