// Each number is a permanent media identity. Only the smaller WebP derivatives ship with the stories.
function print(
  number: number,
  accession: string | { name: string; url: string },
  artist: string,
  alt: string,
  width: 320 | 640,
  height: number,
  color: string,
) {
  const id = '0193f100-0000-7000-8000-' + String(number).padStart(12, '0');
  return {
    id,
    alt,
    width,
    height,
    color,
    src: `./media/${id}/webp-${width}`,
    credit: {
      rightsHolder: artist,
      license: 'CC0-1.0',
      obligations: [],
      via:
        typeof accession === 'string'
          ? { name: 'Cleveland Museum of Art', url: 'https://www.clevelandart.org/art/' + accession }
          : accession,
    },
  };
}

const hiroshige = 'Utagawa Hiroshige';
export const artwork = {
  portrait: print(1, '1999.173', 'Frans Hals', 'Tieleman Roosterman wearing a white collar', 640, 861, '#28241b'),
  square: print(2, '1952.95', 'John I Smart', 'A miniature self-portrait in an oval frame', 640, 640, '#82807f'),
  mountains: print(3, '1967.5', 'John Frederick Kensett', 'Autumn foliage in the White Mountains', 640, 415, '#897a6b'),
  moon: print(4, '1985.320', hiroshige, 'A moonlit bay seen from a veranda', 320, 470, '#8f8c79'),
  dragon: print(5, '1986.85', 'Unknown artist', 'A blue dragon on a white porcelain jar', 640, 841, '#9b9e9f'),
  bridge: print(6, '1921.318', hiroshige, 'People crossing a wooden bridge in the rain', 320, 476, '#8e8b82'),
  fireworks: print(7, '1940.986', hiroshige, 'Fireworks over the river at Ryōgoku', 320, 485, '#424f4f'),
  bay: print(8, '1924.967.c', hiroshige, 'Quiet islands in the water off Kanazawa', 320, 459, '#8a9185'),
  coast: print(9, '1930.183.c', hiroshige, 'Waves breaking on the Awa coast', 320, 476, '#a8a896'),
  island: print(10, '1992.73', hiroshige, 'Boats under a crescent moon at Eitai Bridge', 320, 471, '#676255'),
  road: print(
    11,
    '1930.180.a',
    hiroshige,
    'A river cutting through snowy mountains on the Kiso Road',
    320,
    461,
    '#b0a996',
  ),
  snow: print(12, '1924.971', hiroshige, 'Snow-covered trees beside Meguro Drum Bridge', 320, 491, '#a39d91'),
  bells: print(13, '1949.544', 'Charles Burchfield', 'Church bells on a rainy winter night', 320, 491, '#615d53'),
  lamp: print(
    14,
    '2018.288',
    'Tiffany Glass & Decorating Company',
    'A glowing mushroom-shaped night lamp',
    640,
    878,
    '#252113',
  ),
  garden: print(15, '2013.240', 'William Henry Millais', 'Stone steps under a canopy of branches', 640, 808, '#726954'),
  storm: print(
    16,
    '1969.52',
    'Frederic Edwin Church',
    'A broken tree beneath storm clouds in the mountains',
    640,
    770,
    '#594c41',
  ),
  wave: print(
    17,
    { name: 'The Metropolitan Museum of Art', url: 'https://www.metmuseum.org/art/collection/search/45434' },
    'Katsushika Hokusai',
    'A great wave above fishing boats off Kanagawa',
    640,
    430,
    '#c0c3b8',
  ),
};

export type ArtworkKey = keyof typeof artwork;

/** Only declare variants present on disk. Keep any authored crop separate from the source dimensions. */
export function illustratedCover(key: ArtworkKey) {
  const image = artwork[key];
  return {
    media: image.id,
    width: image.width,
    height: image.height,
    placeholder: { thumbhash: '', color: image.color },
    variants: (image.width === 640 ? [320, 640] : [320]).map((width) => ({ format: 'webp' as const, width })),
    aspectRatio: 5 / 7,
    focalPoint: key === 'wave' ? { x: 0.23, y: 0.5 } : null,
    credit: image.credit,
  };
}

// Keep both occurrences and the destination on the same illustration across cursor boundaries.
const archiveImages = [
  'bay',
  'bridge',
  'snow',
  'coast',
  'island',
  'road',
  'wave',
  'mountains',
  'storm',
  'moon',
] as const;
export function archiveCover(index: number) {
  return illustratedCover(archiveImages[index % archiveImages.length]!);
}
