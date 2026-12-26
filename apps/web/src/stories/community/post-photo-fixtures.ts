// Public-domain NPS photographs from https://www.nps.gov/grca/planyourvisit/desert-view.htm.
// Storybook serves resized derivatives through the same /media/{id}/{variant} URL as a real post.
export const photos = [
  { alt: 'Red cliffs above the Colorado River at Desert View', height: 397, photographer: 'Kristen M. Caldon' },
  { alt: 'The forested South Rim and Desert View from the air', height: 468, photographer: 'M. Quinn' },
  { alt: 'Stone pillars and the timber ceiling inside Desert View Watchtower', height: 345, photographer: 'M. Quinn' },
] as const;

export function storyPostPhotos(containerId: string) {
  return photos.map((photo, index) => ({
    alt: photo.alt,
    image: {
      id: `0193f000-0000-7000-8000-00000000000${index + 1}`,
      containerId,
      digest: String(index + 1).repeat(64),
      width: 960,
      height: photo.height,
      variants: [640, 960].map((width) => ({
        format: 'webp' as const,
        width,
        height: Math.round((photo.height * width) / 960),
      })),
      placeholder: null,
      focalPoint: null,
      credit: {
        rightsHolder: `NPS / ${photo.photographer}`,
        via: { name: 'Grand Canyon National Park', url: 'https://www.nps.gov/grca/planyourvisit/desert-view.htm' },
        license: 'LicenseRef-Public-Domain',
        obligations: [],
      },
    },
  }));
}

// The six square WebPs are the original Zone preview illustrations, served at Storybook media URLs.
export function storyPostcardPhotos(containerId: string) {
  return [
    'A red ferry passing the lighthouse at dusk',
    'Paper boats carrying letters beneath a riverside postbox',
    'A train reflected in the water beneath the wisteria',
    'Rain falling through the roof of a sunlit greenhouse',
    'Two lanterns lighting the stone steps into the woods',
    'A red signal station under golden clouds',
  ].map((alt, index) => ({
    alt,
    image: {
      id: `0193f000-0000-7000-8000-00000000002${index + 1}`,
      containerId,
      digest: String(index + 1).repeat(64),
      width: 512,
      height: 512,
      variants: [{ format: 'webp' as const, width: 512, height: 512 }],
      placeholder: null,
      focalPoint: null,
      credit: null,
    },
  }));
}
