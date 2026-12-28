export type ReadingPassage = { href: string; index: number; total: number };

// A transferable citation has only Reader's ordered public coordinates.
// Reader still owns the chapter, language, visible block count and permission to open it.
const id = '([0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})';
const position = '([1-9][0-9]{0,6})';
const digest = '([a-f0-9]{64})';
const language = '([a-zA-Z0-9-]{2,64})';
const reference = new RegExp(
  '^' +
    position +
    '/' +
    position +
    '@/[a-zA-Z-]{2,16}/books/' +
    id +
    '/read[?]view=chapter&release=' +
    id +
    '&occurrence=' +
    id +
    '&body(Document|Post)=' +
    id +
    '&bodyRevision=' +
    id +
    '&bodySha256=' +
    digest +
    '(?:&bodyLanguage=' +
    language +
    ')?$',
);

export function readingPassage(value: string): ReadingPassage | undefined {
  const match = reference.exec(value);
  if (!match || Number(match[1]) > Number(match[2])) return;
  return { index: Number(match[1]), total: Number(match[2]), href: value.slice(value.indexOf('@') + 1) };
}

export function readingPassageKey({ index, total, href }: ReadingPassage) {
  const value = index + '/' + total + '@' + href;
  if (!readingPassage(value)) throw new Error('Invalid passage reference');
  return value;
}

// A private mark stores the coordinates, never a URL or the UI locale.
const coordinates = new RegExp(
  '^' + [position, position, id, id, id, '(Document|Post)', id, id, digest, language + '?'].join(':') + '$',
);
export function validPassageCoordinates(value: string) {
  const match = coordinates.exec(value);
  return !!match && Number(match[1]) <= Number(match[2]);
}

export function passageCoordinates(passage: ReadingPassage) {
  return reference.exec(readingPassageKey(passage))!.slice(1).join(':');
}
