import { artwork } from '../../fixtures/storybook/artwork.ts';

export const mediaToolbar = {
  description: 'Sample images in media examples',
  toolbar: {
    title: 'Images',
    items: [
      { value: 'pinned', title: 'Original examples' },
      { value: 'alternate', title: 'Alternate artwork' },
      { value: 'online', title: 'Online photos (Picsum)' },
    ],
  },
};

function photo(number: number, author: string, source: string, alt: string, color: string, height = 427) {
  return {
    id: 'picsum-' + number,
    alt,
    color,
    width: 640,
    height,
    src: `https://picsum.photos/id/${number}/640/${height}.webp`,
    credit: {
      rightsHolder: author,
      license: 'Unsplash License',
      obligations: [] as string[],
      via: { name: 'Unsplash', url: 'https://unsplash.com/photos/' + source },
    },
  };
}

// Reviewed photos. No application identifiers or search strings leave the preview.
const photos = [
  photo(10, 'Paul Jarvis', '6J--NXulQCs', 'A forest overlooking a blue lake', '#2e6572'),
  photo(15, 'Paul Jarvis', 'NYDo21ssGao', 'A waterfall flowing into a rocky creek', '#435951'),
  photo(29, 'Go Wild', 'V0yAek6BgGk', 'Snow-covered mountains above a rocky valley', '#727c87'),
  photo(42, 'Luke Chesser', 'KR2mdHJ5qMg', 'Coffee on a wooden table by a café window', '#a57756'),
  photo(237, 'André Spieker', '8wTPqxlnKM4', 'A black puppy looking up from a wooden floor', '#574331', 383),
  photo(1015, 'Alexey Topolyanskiy', '-oWyJoSqBRM', 'A blue fjord between steep cliffs', '#466a89'),
  photo(1025, 'Matthew Wiebe', 'U5rMrSI7Pn4', 'A pug wrapped in a blanket', '#86876c'),
  photo(1039, 'Andrew Coelho', 'VB-w_3dnyvI', 'Water falling into a green gorge', '#346629'),
  photo(1043, 'Christian Joudrey', 'mWRR1xj95hg', 'A river winding past pines and granite cliffs', '#735940'),
  photo(1067, 'Kevin Young', '-icmOdYWXuQ', 'Sunset over the city and waterfront', '#90694f'),
];

const prints = Object.values(artwork);
const names = Object.keys(artwork);

/** Use a named print for specific content or a stable fixture key for interchangeable illustrations. */
export function storyImage(key: string, mode?: unknown) {
  let index = names.indexOf(key);
  if (index < 0) {
    index = 0;
    for (const char of key) index = (Math.imul(index, 31) + char.charCodeAt(0)) >>> 0;
  }
  if (mode === 'online') return photos[index % photos.length]!;
  return prints[(index + (mode === 'alternate' ? 5 : 0)) % prints.length]!;
}

/** The advertised variant, credit and alt text always describe the selected file. */
export function storyMedia(key: string, mode?: unknown) {
  const image = storyImage(key, mode);
  const picture = {
    media: image.id,
    width: image.width,
    height: image.height,
    placeholder: { thumbhash: '', color: image.color },
    variants: [{ format: 'webp' as const, width: image.width }],
  };
  return { picture, src: () => image.src, alt: image.alt, credit: image.credit };
}

export function storyCover(key: string, mode?: unknown) {
  const { picture, src, credit } = storyMedia(key, mode);
  return { cover: { ...picture, focalPoint: null, credit }, src };
}
