function photo(number: number, author: string, source: string, alt: string, color: string, height = 427) {
  return {
    id: '0193f200-0000-7000-8000-' + String(number).padStart(12, '0'),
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
export const photos = [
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

/** Only the reviewed photo ID and public dimensions go to Picsum. */
export function storyImage(key: string) {
  let index = 0;
  for (const char of key) index = (Math.imul(index, 31) + char.charCodeAt(0)) >>> 0;
  return photos[index % photos.length]!;
}

export function photoCover(image: (typeof photos)[number]) {
  return {
    media: image.id,
    width: image.width,
    height: image.height,
    placeholder: { thumbhash: '', color: image.color },
    variants: [{ format: 'webp' as const, width: image.width }],
    aspectRatio: 5 / 7,
    focalPoint: null,
    credit: image.credit,
  };
}

/** Use the same picture for a row and its destination across cursor boundaries. */
export function archiveCover(index: number) {
  return photoCover(photos[index % photos.length]!);
}
