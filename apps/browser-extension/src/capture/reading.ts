import { clip } from '@rezics/web-clipper';
import { draft, readingParts, type SavedClip } from './saved';

export function queuePlace(part = 0) {
  return { added: new Date().toISOString(), part };
}

export const passageFormat = 'rezics-passage-1';

export function passageFile(item: SavedClip) {
  const { title, url, author, site, published, captured } = item;
  const passage = item.quote!.exact;
  const part = item.reading!.part + 1;
  return JSON.stringify(
    { format: passageFormat, title, url, author, site, published, captured, passage, part },
    null,
    2,
  );
}

export async function readPassage(file: File) {
  const invalid = Error('Choose a valid Connect passage file (.json). For a private library, use Backups.');
  if (file.size > 300_000) throw invalid;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw invalid;
  }
  if (data?.format !== passageFormat) throw invalid;
  const { title, url, author, site, published, captured, passage, part } = data;
  if (
    ![title, author, site, published].every((value) => typeof value === 'string' && value.length <= 512) ||
    !title.trim() ||
    typeof url !== 'string' ||
    typeof captured !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(captured) ||
    !Number.isFinite(Date.parse(captured)) ||
    typeof passage !== 'string' ||
    !passage.trim() ||
    passage.length > 32_768 ||
    !Number.isInteger(part) ||
    part < 1 ||
    part > readingParts(passage).length
  )
    throw invalid;

  // Rebuild a fresh draft through the same address checks and literal Markdown writer as page capture.
  const item = draft(
    clip(
      {
        mode: 'selection',
        kind: 'reading',
        title,
        author,
        site,
        published,
        quote: { exact: passage, prefix: '', suffix: '' },
        parts: [],
        metadata: [],
      },
      url,
      captured,
    ),
  );
  if (item.url !== url) throw invalid;
  item.reading = queuePlace(part - 1);
  return item;
}
